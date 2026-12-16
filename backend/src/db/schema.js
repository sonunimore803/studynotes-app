import { getDb } from "./connection.js";

export const VALID_CLASSES = ["5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"];

export const MARKETING_SOURCES = [
  "Instagram",
  "YouTube",
  "Friend/Teacher",
  "Google",
  "Other",
];

async function initPostgresSchema(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student' CHECK(role IN ('student', 'admin')),
      target_class TEXT NOT NULL DEFAULT '10th',
      medium TEXT NOT NULL DEFAULT 'English' CHECK(medium IN ('English', 'Hindi')),
      heard_from TEXT NOT NULL DEFAULT 'Other',
      referral_code_used TEXT,
      onboarding_completed INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_otps (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      otp_hash TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'email',
      expires_at TEXT NOT NULL,
      used_at TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS class_pricing (
      class_name TEXT PRIMARY KEY,
      custom_price_inr INTEGER,
      validity_days INTEGER NOT NULL DEFAULT 365,
      description TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      id SERIAL PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      description TEXT,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'flat')),
      discount_value INTEGER NOT NULL,
      max_uses INTEGER,
      used_count INTEGER NOT NULL DEFAULT 0,
      applicable_class TEXT,
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_name TEXT NOT NULL,
      base_amount_inr INTEGER NOT NULL,
      discount_amount_inr INTEGER NOT NULL DEFAULT 0,
      final_amount_inr INTEGER NOT NULL,
      promo_code TEXT,
      gateway TEXT NOT NULL DEFAULT 'razorpay',
      razorpay_order_id TEXT UNIQUE,
      razorpay_payment_id TEXT,
      razorpay_signature TEXT,
      status TEXT NOT NULL DEFAULT 'created' CHECK(status IN ('created', 'paid', 'failed')),
      paid_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_name TEXT NOT NULL,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      purchased_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      is_revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, class_name)
    );

    CREATE TABLE IF NOT EXISTS notes (
      id SERIAL PRIMARY KEY,
      class_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      chapter_number INTEGER NOT NULL DEFAULT 1,
      chapter_title TEXT NOT NULL,
      content_type TEXT NOT NULL CHECK(content_type IN ('chapter_notes', 'board_questions')),
      title TEXT NOT NULL,
      description TEXT,
      file_name TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      page_count INTEGER NOT NULL DEFAULT 1,
      is_free_sample INTEGER NOT NULL DEFAULT 0,
      medium TEXT NOT NULL DEFAULT 'English' CHECK(medium IN ('English', 'Hindi')),
      source_format TEXT NOT NULL DEFAULT 'pdf',
      storage_provider TEXT NOT NULL DEFAULT 'database_blob',
      cloud_key TEXT,
      drive_url TEXT,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS note_blobs (
      note_id INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL DEFAULT 'application/pdf',
      data BYTEA NOT NULL,
      sha256 TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tests (
      id SERIAL PRIMARY KEY,
      class_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      allow_untimed_mode INTEGER NOT NULL DEFAULT 1,
      marks_per_question INTEGER NOT NULL DEFAULT 1,
      negative_marks DOUBLE PRECISION NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS test_questions (
      id SERIAL PRIMARY KEY,
      test_id INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
      question_order INTEGER NOT NULL DEFAULT 1,
      question_text TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_option TEXT NOT NULL CHECK(correct_option IN ('A', 'B', 'C', 'D')),
      explanation TEXT
    );

    CREATE TABLE IF NOT EXISTS ephemeral_test_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      chapter_topic TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'timed' CHECK(mode IN ('timed', 'untimed')),
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      marks_per_question INTEGER NOT NULL DEFAULT 1,
      generator_source TEXT NOT NULL DEFAULT 'syllabus_engine',
      questions_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress', 'reviewing')),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS test_attempts (
      id SERIAL PRIMARY KEY,
      test_id INTEGER REFERENCES tests(id) ON DELETE SET NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_name TEXT NOT NULL DEFAULT '',
      class_name TEXT NOT NULL DEFAULT '10th',
      subject TEXT NOT NULL DEFAULT 'General',
      chapter_topic TEXT NOT NULL DEFAULT '',
      test_title TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL DEFAULT 'auto',
      mode TEXT NOT NULL DEFAULT 'timed' CHECK(mode IN ('timed', 'untimed')),
      total_questions INTEGER NOT NULL,
      correct_count INTEGER NOT NULL,
      wrong_count INTEGER NOT NULL,
      unanswered_count INTEGER NOT NULL,
      score DOUBLE PRECISION NOT NULL,
      max_score DOUBLE PRECISION NOT NULL,
      percentage DOUBLE PRECISION NOT NULL,
      time_taken_seconds INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id SERIAL PRIMARY KEY,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      template_name TEXT NOT NULL,
      status TEXT NOT NULL,
      preview_text TEXT,
      created_at TEXT NOT NULL
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS medium TEXT NOT NULL DEFAULT 'English';
    ALTER TABLE notes ADD COLUMN IF NOT EXISTS medium TEXT NOT NULL DEFAULT 'English';
    ALTER TABLE notes ADD COLUMN IF NOT EXISTS drive_url TEXT;
    UPDATE users SET medium = 'English' WHERE medium IS NULL OR medium NOT IN ('English', 'Hindi');
    UPDATE notes SET medium = 'English' WHERE medium IS NULL OR medium NOT IN ('English', 'Hindi');
    CREATE INDEX IF NOT EXISTS idx_notes_class_subject ON notes(class_name, subject, content_type);
    CREATE INDEX IF NOT EXISTS idx_notes_class_medium ON notes(class_name, medium, content_type);
    CREATE INDEX IF NOT EXISTS idx_tests_class_subject ON tests(class_name, subject);
    CREATE INDEX IF NOT EXISTS idx_enrollments_user_class ON enrollments(user_id, class_name);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_attempts_user ON test_attempts(user_id, submitted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_attempts_class ON test_attempts(class_name, subject);
    CREATE INDEX IF NOT EXISTS idx_ephemeral_expires ON ephemeral_test_sessions(expires_at);
  `);
}

async function initSqliteSchema(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student' CHECK(role IN ('student', 'admin')),
      target_class TEXT NOT NULL DEFAULT '10th',
      medium TEXT NOT NULL DEFAULT 'English' CHECK(medium IN ('English', 'Hindi')),
      heard_from TEXT NOT NULL DEFAULT 'Other',
      referral_code_used TEXT,
      onboarding_completed INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_otps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      otp_hash TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'email',
      expires_at TEXT NOT NULL,
      used_at TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS class_pricing (
      class_name TEXT PRIMARY KEY,
      custom_price_inr INTEGER,
      validity_days INTEGER NOT NULL DEFAULT 365,
      description TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      description TEXT,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'flat')),
      discount_value INTEGER NOT NULL,
      max_uses INTEGER,
      used_count INTEGER NOT NULL DEFAULT 0,
      applicable_class TEXT,
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_name TEXT NOT NULL,
      base_amount_inr INTEGER NOT NULL,
      discount_amount_inr INTEGER NOT NULL DEFAULT 0,
      final_amount_inr INTEGER NOT NULL,
      promo_code TEXT,
      gateway TEXT NOT NULL DEFAULT 'razorpay',
      razorpay_order_id TEXT UNIQUE,
      razorpay_payment_id TEXT,
      razorpay_signature TEXT,
      status TEXT NOT NULL DEFAULT 'created' CHECK(status IN ('created', 'paid', 'failed')),
      paid_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_name TEXT NOT NULL,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      purchased_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      is_revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, class_name)
    );

    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      chapter_number INTEGER NOT NULL DEFAULT 1,
      chapter_title TEXT NOT NULL,
      content_type TEXT NOT NULL CHECK(content_type IN ('chapter_notes', 'board_questions')),
      title TEXT NOT NULL,
      description TEXT,
      file_name TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      page_count INTEGER NOT NULL DEFAULT 1,
      is_free_sample INTEGER NOT NULL DEFAULT 0,
      medium TEXT NOT NULL DEFAULT 'English' CHECK(medium IN ('English', 'Hindi')),
      source_format TEXT NOT NULL DEFAULT 'pdf',
      storage_provider TEXT NOT NULL DEFAULT 'database_blob',
      cloud_key TEXT,
      drive_url TEXT,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS note_blobs (
      note_id INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL DEFAULT 'application/pdf',
      data BLOB NOT NULL,
      sha256 TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      allow_untimed_mode INTEGER NOT NULL DEFAULT 1,
      marks_per_question INTEGER NOT NULL DEFAULT 1,
      negative_marks REAL NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS test_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_id INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
      question_order INTEGER NOT NULL DEFAULT 1,
      question_text TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_option TEXT NOT NULL CHECK(correct_option IN ('A', 'B', 'C', 'D')),
      explanation TEXT
    );

    CREATE TABLE IF NOT EXISTS ephemeral_test_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      chapter_topic TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'timed' CHECK(mode IN ('timed', 'untimed')),
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      marks_per_question INTEGER NOT NULL DEFAULT 1,
      generator_source TEXT NOT NULL DEFAULT 'syllabus_engine',
      questions_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress', 'reviewing')),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS test_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_id INTEGER REFERENCES tests(id) ON DELETE SET NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_name TEXT NOT NULL DEFAULT '',
      class_name TEXT NOT NULL DEFAULT '10th',
      subject TEXT NOT NULL DEFAULT 'General',
      chapter_topic TEXT NOT NULL DEFAULT '',
      test_title TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL DEFAULT 'auto',
      mode TEXT NOT NULL DEFAULT 'timed' CHECK(mode IN ('timed', 'untimed')),
      total_questions INTEGER NOT NULL,
      correct_count INTEGER NOT NULL,
      wrong_count INTEGER NOT NULL,
      unanswered_count INTEGER NOT NULL,
      score REAL NOT NULL,
      max_score REAL NOT NULL,
      percentage REAL NOT NULL,
      time_taken_seconds INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      template_name TEXT NOT NULL,
      status TEXT NOT NULL,
      preview_text TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_notes_class_subject ON notes(class_name, subject, content_type);
    CREATE INDEX IF NOT EXISTS idx_tests_class_subject ON tests(class_name, subject);
    CREATE INDEX IF NOT EXISTS idx_enrollments_user_class ON enrollments(user_id, class_name);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_attempts_user ON test_attempts(user_id, submitted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ephemeral_expires ON ephemeral_test_sessions(expires_at);
  `);

  const noteColsInfo = await db.all("PRAGMA table_info(notes)");
  const existingCols = new Set(noteColsInfo.map((c) => c.name));
  const migrations = [
    ["is_free_sample", "INTEGER NOT NULL DEFAULT 0"],
    ["source_format", "TEXT NOT NULL DEFAULT 'pdf'"],
    ["storage_provider", "TEXT NOT NULL DEFAULT 'database_blob'"],
    ["cloud_key", "TEXT"],
    ["drive_url", "TEXT"],
    ["medium", "TEXT NOT NULL DEFAULT 'English'"],
  ];
  for (const [col, def] of migrations) {
    if (!existingCols.has(col)) {
      await db.exec(`ALTER TABLE notes ADD COLUMN ${col} ${def}`);
    }
    await db.run("UPDATE users SET medium = 'English' WHERE medium IS NULL OR medium NOT IN ('English', 'Hindi')");
    await db.run("UPDATE notes SET medium = 'English' WHERE medium IS NULL OR medium NOT IN ('English', 'Hindi')");
  }

  const attemptColsInfo = await db.all("PRAGMA table_info(test_attempts)");
  const attemptCols = new Set(attemptColsInfo.map((c) => c.name));
  if (attemptCols.has("answers_json") || !attemptCols.has("student_name")) {
    await db.exec("PRAGMA foreign_keys = OFF; BEGIN;");
    try {
      await db.exec(`
        CREATE TABLE test_attempts_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          test_id INTEGER REFERENCES tests(id) ON DELETE SET NULL,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          student_name TEXT NOT NULL DEFAULT '',
          class_name TEXT NOT NULL DEFAULT '10th',
          subject TEXT NOT NULL DEFAULT 'General',
          chapter_topic TEXT NOT NULL DEFAULT '',
          test_title TEXT NOT NULL DEFAULT '',
          source_type TEXT NOT NULL DEFAULT 'auto',
          mode TEXT NOT NULL DEFAULT 'timed' CHECK(mode IN ('timed', 'untimed')),
          total_questions INTEGER NOT NULL,
          correct_count INTEGER NOT NULL,
          wrong_count INTEGER NOT NULL,
          unanswered_count INTEGER NOT NULL,
          score REAL NOT NULL,
          max_score REAL NOT NULL,
          percentage REAL NOT NULL,
          time_taken_seconds INTEGER NOT NULL DEFAULT 0,
          submitted_at TEXT NOT NULL
        );

        INSERT INTO test_attempts_migrated (
          id, test_id, user_id, student_name, class_name, subject, chapter_topic, test_title,
          source_type, mode, total_questions, correct_count, wrong_count, unanswered_count,
          score, max_score, percentage, time_taken_seconds, submitted_at
        )
        SELECT
          ta.id,
          ta.test_id,
          ta.user_id,
          COALESCE(u.full_name, 'Student'),
          COALESCE(t.class_name, u.target_class, '10th'),
          COALESCE(t.subject, 'General'),
          '',
          COALESCE(t.title, 'Mock Test'),
          CASE WHEN ta.test_id IS NOT NULL THEN 'manual' ELSE 'auto' END,
          ta.mode,
          ta.total_questions,
          ta.correct_count,
          ta.wrong_count,
          ta.unanswered_count,
          ta.score,
          ta.max_score,
          ta.percentage,
          ta.time_taken_seconds,
          ta.submitted_at
        FROM test_attempts ta
        LEFT JOIN users u ON u.id = ta.user_id
        LEFT JOIN tests t ON t.id = ta.test_id;

        DROP TABLE test_attempts;
        ALTER TABLE test_attempts_migrated RENAME TO test_attempts;
        CREATE INDEX IF NOT EXISTS idx_attempts_user ON test_attempts(user_id, submitted_at DESC);
      `);
      await db.exec("COMMIT");
    } catch (err) {
      await db.exec("ROLLBACK");
      throw err;
    } finally {
      await db.exec("PRAGMA foreign_keys = ON;");
    }
  }

  const userColsInfo = await db.all("PRAGMA table_info(users)");
  const existingUserCols = new Set(userColsInfo.map((c) => c.name));
  if (!existingUserCols.has("medium")) {
    await db.exec("ALTER TABLE users ADD COLUMN medium TEXT NOT NULL DEFAULT 'English'");
  }
  await db.exec("CREATE INDEX IF NOT EXISTS idx_notes_class_medium ON notes(class_name, medium, content_type);");
  await db.exec("CREATE INDEX IF NOT EXISTS idx_attempts_class ON test_attempts(class_name, subject);");
}

export async function initSchema() {
  const db = getDb();
  if (db.isPostgres) {
    await initPostgresSchema(db);
  } else {
    await initSqliteSchema(db);
  }
}

