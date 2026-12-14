import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, "..", "..");

dotenv.config({ path: path.join(backendRoot, ".env") });

const isProd = process.env.NODE_ENV === "production";

const defaultOrigins = isProd
  ? ["https://studynotes.space", "https://www.studynotes.space"]
  : ["https://studynotes.space", "http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5000"];

const parsedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)
  : defaultOrigins;

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProd,
  port: Number(process.env.PORT || 5000),
  databaseUrl: (process.env.DATABASE_URL || "").trim(),
  appName: process.env.APP_NAME || "StudyNotes",
  appUrl: (process.env.APP_URL || "https://studynotes.space").replace(/\/+$/, ""),
  wwwUrl: (process.env.WWW_URL || "https://www.studynotes.space").replace(/\/+$/, ""),
  allowedOrigins: parsedOrigins,
  jwtSecret: process.env.JWT_SECRET || "studynotes-dev-secret-change-in-production-2026",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  razorpayKeyId: (process.env.RAZORPAY_KEY_ID || "").trim(),
  razorpayKeySecret: (process.env.RAZORPAY_KEY_SECRET || "").trim(),
  razorpayWebhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim(),
  emailFrom: process.env.EMAIL_FROM || "StudyNotes <support@studynotes.space>",
  supportEmail: process.env.SUPPORT_EMAIL || "support@studynotes.space",
  smtpHost: (process.env.SMTP_HOST || "").trim(),
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: String(process.env.SMTP_SECURE || "false") === "true",
  smtpUser: (process.env.SMTP_USER || "").trim(),
  smtpPass: (process.env.SMTP_PASS || "").trim(),
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL || "admin@studynotes.space",
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || "Admin@StudyNotes2026",
  quizAi: {
    geminiApiKey: (process.env.GEMINI_API_KEY || "").trim(),
    openaiApiKey: (process.env.OPENAI_API_KEY || "").trim(),
    enableExternalQuizApi: String(process.env.ENABLE_EXTERNAL_QUIZ_API || "true") !== "false",
  },
  storage: {
    provider: (process.env.STORAGE_PROVIDER || "database_blob").trim(),
    s3Endpoint: (process.env.S3_ENDPOINT || "").trim(),
    s3Bucket: (process.env.S3_BUCKET || "").trim(),
    s3Region: (process.env.S3_REGION || "auto").trim(),
    s3AccessKeyId: (process.env.S3_ACCESS_KEY_ID || "").trim(),
    s3SecretAccessKey: (process.env.S3_SECRET_ACCESS_KEY || "").trim(),
  },
  paths: {
    backendRoot,
    dbDir: path.join(backendRoot, "storage", "db"),
    dbFile: process.env.DB_PATH || path.join(backendRoot, "storage", "db", "studynotes.sqlite"),
    pdfDir: process.env.PDF_STORAGE_DIR || path.join(backendRoot, "storage", "pdfs"),
    frontendDist: path.resolve(backendRoot, "..", "frontend", "dist"),
  },
};
