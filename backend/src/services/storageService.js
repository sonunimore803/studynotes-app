import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";
import { getDb } from "../db/connection.js";

export function isS3Configured() {
  const s = env.storage;
  return Boolean(
    s.provider === "s3" &&
      s.s3Endpoint &&
      s.s3Bucket &&
      s.s3AccessKeyId &&
      s.s3SecretAccessKey
  );
}

function hmacSha256(key, data) {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function sha256Hex(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function signS3Request({ method, key, payloadBuffer = Buffer.alloc(0), contentType = "application/pdf" }) {
  const s = env.storage;
  const endpointUrl = new URL(s.s3Endpoint);
  const cleanKey = key.replace(/^\/+/, "");
  const objectPath = `/${s.s3Bucket}/${cleanKey}`;
  const fullUrl = `${endpointUrl.origin}${objectPath}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = s.s3Region || "auto";
  const service = "s3";

  const payloadHash = sha256Hex(payloadBuffer);
  const headersMap = {
    host: endpointUrl.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (method === "PUT") {
    headersMap["content-type"] = contentType;
  }

  const sortedKeys = Object.keys(headersMap).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headersMap[k]}\n`).join("");
  const signedHeaders = sortedKeys.join(";");

  const canonicalRequest = [
    method,
    objectPath,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${s.s3SecretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${s.s3AccessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: fullUrl,
    headers: {
      ...headersMap,
      Authorization: authorization,
    },
  };
}

async function uploadToS3(key, buffer) {
  const signed = signS3Request({ method: "PUT", key, payloadBuffer: buffer });
  const res = await fetch(signed.url, {
    method: "PUT",
    headers: signed.headers,
    body: buffer,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Cloud S3 upload failed (${res.status}): ${errText}`);
  }
}

async function downloadFromS3(key) {
  const signed = signS3Request({ method: "GET", key });
  const res = await fetch(signed.url, {
    method: "GET",
    headers: signed.headers,
  });
  if (!res.ok) {
    throw new Error(`Cloud S3 fetch failed (${res.status})`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function deleteFromS3(key) {
  if (!key) return;
  const signed = signS3Request({ method: "DELETE", key });
  await fetch(signed.url, {
    method: "DELETE",
    headers: signed.headers,
  }).catch(() => {});
}

export function getDiskCachePath(fileName) {
  const safeName = path.basename(fileName);
  return path.resolve(env.paths.pdfDir, safeName);
}

/**
 * Persists PDF permanently to Database BLOB/BYTEA storage (+ optional S3/R2 cloud bucket)
 * and keeps a local disk cache for fast streaming.
 */
export async function savePermanentPdf({ noteId, fileName, buffer }) {
  const db = getDb();
  const safeName = path.basename(fileName);
  const diskPath = getDiskCachePath(safeName);
  try {
    fs.mkdirSync(env.paths.pdfDir, { recursive: true });
    fs.writeFileSync(diskPath, buffer);
  } catch {
    // non-fatal on read-only containers
  }

  const hash = sha256Hex(buffer);
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO note_blobs (note_id, mime_type, data, sha256, size_bytes, created_at)
     VALUES (?, 'application/pdf', ?, ?, ?, ?)
     ON CONFLICT (note_id) DO UPDATE SET
       mime_type = excluded.mime_type,
       data = excluded.data,
       sha256 = excluded.sha256,
       size_bytes = excluded.size_bytes,
       created_at = excluded.created_at`,
    [noteId, buffer, hash, buffer.length, now]
  );

  let storageProvider = "database_blob";
  let cloudKey = null;

  if (isS3Configured()) {
    cloudKey = `studynotes-pdfs/${safeName}`;
    await uploadToS3(cloudKey, buffer);
    storageProvider = "s3";
  }

  await db.run("UPDATE notes SET storage_provider = ?, cloud_key = ? WHERE id = ?", [
    storageProvider,
    cloudKey,
    noteId,
  ]);

  return { storageProvider, cloudKey, sha256: hash, sizeBytes: buffer.length };
}

/**
 * Reads PDF buffer reliably:
 * 1) Fast local disk cache -> 2) Permanent database BLOB/BYTEA (auto-restores cache) -> 3) S3/R2 Cloud bucket
 */
export async function loadPermanentPdf(note) {
  const diskPath = getDiskCachePath(note.file_name);
  if (
    diskPath.startsWith(path.resolve(env.paths.pdfDir)) &&
    fs.existsSync(diskPath)
  ) {
    return fs.readFileSync(diskPath);
  }

  const db = getDb();
  const blobRow = await db.get("SELECT data FROM note_blobs WHERE note_id = ?", [note.id]);

  if (blobRow?.data) {
    const buf = Buffer.from(blobRow.data);
    try {
      fs.mkdirSync(env.paths.pdfDir, { recursive: true });
      fs.writeFileSync(diskPath, buf);
    } catch {
      // non-fatal
    }
    return buf;
  }

  if (note.cloud_key && isS3Configured()) {
    const cloudBuf = await downloadFromS3(note.cloud_key);
    try {
      fs.mkdirSync(env.paths.pdfDir, { recursive: true });
      fs.writeFileSync(diskPath, cloudBuf);
      await db.run(
        `INSERT INTO note_blobs (note_id, mime_type, data, sha256, size_bytes, created_at)
         VALUES (?, 'application/pdf', ?, ?, ?, ?)
         ON CONFLICT (note_id) DO UPDATE SET
           data = excluded.data,
           sha256 = excluded.sha256,
           size_bytes = excluded.size_bytes`,
        [note.id, cloudBuf, sha256Hex(cloudBuf), cloudBuf.length, new Date().toISOString()]
      );
    } catch {
      // ignore cache write issues
    }
    return cloudBuf;
  }

  return null;
}

export async function removePermanentPdf(note) {
  if (!note) return;
  const diskPath = getDiskCachePath(note.file_name);
  if (
    diskPath.startsWith(path.resolve(env.paths.pdfDir)) &&
    fs.existsSync(diskPath)
  ) {
    fs.unlinkSync(diskPath);
  }
  await getDb().run("DELETE FROM note_blobs WHERE note_id = ?", [note.id]);
  if (note.cloud_key && isS3Configured()) {
    await deleteFromS3(note.cloud_key);
  }
}

export async function backfillDiskPdfsToDatabase() {
  const db = getDb();
  const missing = await db.all(
    `SELECT n.id, n.file_name
     FROM notes n
     LEFT JOIN note_blobs b ON b.note_id = n.id
     WHERE b.note_id IS NULL`
  );

  for (const row of missing) {
    const diskPath = getDiskCachePath(row.file_name);
    if (fs.existsSync(diskPath)) {
      const buf = fs.readFileSync(diskPath);
      await db.run(
        `INSERT INTO note_blobs (note_id, mime_type, data, sha256, size_bytes, created_at)
         VALUES (?, 'application/pdf', ?, ?, ?, ?)
         ON CONFLICT (note_id) DO NOTHING`,
        [row.id, buf, sha256Hex(buf), buf.length, new Date().toISOString()]
      );
    }
  }
}
