import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { isPostgres } from "./db/connection.js";
import { runSeed } from "./db/seed.js";

async function start() {
  await runSeed();
  const app = createApp();
  app.listen(env.port, () => {
    const dbKind = isPostgres() ? "PostgreSQL" : "SQLite fallback";
    console.log(
      `[StudyNotes] API running at http://localhost:${env.port} (${env.nodeEnv} • DB: ${dbKind})`
    );
  });
}

start().catch((err) => {
  console.error("[StudyNotes] Startup failed:", err);
  process.exit(1);
});
