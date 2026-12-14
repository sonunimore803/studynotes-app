import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import pg from "pg";
import { env } from "../config/env.js";

const require = createRequire(import.meta.url);

// Ensure PostgreSQL COUNT(*)/SUM()/AVG() return JS numbers rather than strings
pg.types.setTypeParser(20, (val) => (val === null ? null : parseInt(val, 10)));
pg.types.setTypeParser(1700, (val) => (val === null ? null : parseFloat(val)));

let pgPool = null;
let sqliteInstance = null;

export function isPostgres() {
  return Boolean(env.databaseUrl);
}

function convertPlaceholders(sql) {
  let idx = 0;
  let inSingleQuote = false;
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i += 1;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === "?" && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function createPgQueryable(executor) {
  return {
    isPostgres: true,
    async get(sql, params = []) {
      const res = await executor.query(convertPlaceholders(sql), params);
      return res.rows[0];
    },
    async all(sql, params = []) {
      const res = await executor.query(convertPlaceholders(sql), params);
      return res.rows;
    },
    async run(sql, params = []) {
      const res = await executor.query(convertPlaceholders(sql), params);
      return {
        changes: res.rowCount || 0,
        lastInsertRowid: res.rows?.[0]?.id ?? null,
      };
    },
    async exec(sql) {
      await executor.query(sql);
    },
  };
}

function createSqliteQueryable(db) {
  return {
    isPostgres: false,
    async get(sql, params = []) {
      return db.prepare(sql).get(...params);
    },
    async all(sql, params = []) {
      return db.prepare(sql).all(...params);
    },
    async run(sql, params = []) {
      const res = db.prepare(sql).run(...params);
      return {
        changes: Number(res.changes || 0),
        lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : null,
      };
    },
    async exec(sql) {
      db.exec(sql);
    },
  };
}

export function getDb() {
  if (isPostgres()) {
    if (!pgPool) {
      const needsSsl =
        env.databaseUrl.includes("sslmode=require") ||
        env.databaseUrl.includes("neon.tech") ||
        env.isProd;
      pgPool = new pg.Pool({
        connectionString: env.databaseUrl,
        ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
      });
    }
    return createPgQueryable(pgPool);
  }

  if (!sqliteInstance) {
    const { DatabaseSync } = require("node:sqlite");
    if (env.paths.dbFile !== ":memory:") {
      fs.mkdirSync(path.dirname(env.paths.dbFile), { recursive: true });
    }
    fs.mkdirSync(env.paths.pdfDir, { recursive: true });
    sqliteInstance = new DatabaseSync(env.paths.dbFile);
    sqliteInstance.exec("PRAGMA foreign_keys = ON;");
    if (env.paths.dbFile !== ":memory:") {
      sqliteInstance.exec("PRAGMA journal_mode = WAL;");
    }
  }
  return createSqliteQueryable(sqliteInstance);
}

export async function withTransaction(fn) {
  if (isPostgres()) {
    getDb();
    const client = await pgPool.connect();
    const tx = createPgQueryable(client);
    try {
      await client.query("BEGIN");
      const result = await fn(tx);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      client.release();
    }
  }

  const db = getDb();
  await db.exec("BEGIN");
  try {
    const result = await fn(db);
    await db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      await db.exec("ROLLBACK");
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export async function closeDb() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (sqliteInstance) {
    sqliteInstance.close();
    sqliteInstance = null;
  }
}
