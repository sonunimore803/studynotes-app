import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import bcrypt from "bcryptjs";
import multer from "multer";
import { z } from "zod";
import { env } from "../config/env.js";
import { getDb, withTransaction } from "../db/connection.js";
import { MARKETING_SOURCES, VALID_CLASSES } from "../db/schema.js";
import { authenticate, requireAdmin, sanitizeUser } from "../middleware/auth.js";
import { combineImagesToPdfBuffer } from "../services/imageToPdfService.js";
import { getAppSettingsMap, getClassPricingCatalog } from "../services/pricingService.js";
import { isRazorpayConfigured } from "../services/razorpayService.js";
import { getGoogleDriveFileId, normalizeGoogleDriveUrl } from "../utils/googleDrive.js";
import {
  isS3Configured,
  removePermanentPdf,
  savePermanentPdf,
} from "../services/storageService.js";
import { personNameSchema, strongPasswordSchema } from "../utils/validation.js";

const router = Router();
router.use(authenticate, requireAdmin);

try {
  fs.mkdirSync(env.paths.pdfDir, { recursive: true });
} catch {
  // non-fatal
}

const ALLOWED_IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 60 * 1024 * 1024, files: 50 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const isPdf = file.mimetype === "application/pdf" || ext === ".pdf";
    const isImg = ALLOWED_IMAGE_MIMES.has(file.mimetype) || ALLOWED_IMAGE_EXTS.has(ext);
    if (isPdf || isImg) {
      cb(null, true);
    } else {
      cb(
        Object.assign(
          new Error("Only PDF (.pdf) or scanned image files (JPG, PNG, WEBP) are allowed"),
          { statusCode: 400 }
        )
      );
    }
  },
});

const uploadContentFiles = upload.fields([
  { name: "files", maxCount: 50 },
  { name: "pdf", maxCount: 1 },
]);

function extractUploadedFiles(req) {
  const fromFiles = Array.isArray(req.files?.files) ? req.files.files : [];
  const fromPdf = Array.isArray(req.files?.pdf) ? req.files.pdf : [];
  return [...fromFiles, ...fromPdf];
}

function isPdfBuffer(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF";
}

function estimatePdfPageCount(buf) {
  try {
    const text = buf.toString("latin1");
    const matches = text.match(/\/Type\s*\/Page\b/g);
    return matches && matches.length > 0 ? matches.length : 1;
  } catch {
    return 1;
  }
}

async function buildFinalPdfFromUpload({ files, meta }) {
  const pdfFiles = files.filter(
    (f) => f.mimetype === "application/pdf" || path.extname(f.originalname || "").toLowerCase() === ".pdf"
  );
  const imageFiles = files.filter((f) => !pdfFiles.includes(f));

  if (pdfFiles.length > 0 && imageFiles.length > 0) {
    throw Object.assign(
      new Error("Upload either a single PDF file OR multiple JPG/PNG page images per chapter"),
      { statusCode: 400 }
    );
  }

  if (pdfFiles.length > 1) {
    throw Object.assign(new Error("Please upload only 1 PDF file per note entry"), {
      statusCode: 400,
    });
  }

  if (pdfFiles.length === 1) {
    const file = pdfFiles[0];
    if (!isPdfBuffer(file.buffer)) {
      throw Object.assign(new Error("Uploaded file is not a valid PDF document"), {
        statusCode: 400,
      });
    }
    const detectedPages = estimatePdfPageCount(file.buffer);
    return {
      pdfBuffer: file.buffer,
      pageCount: Math.max(detectedPages, Number(meta.page_count || 1)),
      originalFilename: file.originalname || "handwritten-notes.pdf",
      sourceFormat: "pdf",
    };
  }

  const { pdfBuffer, pageCount } = await combineImagesToPdfBuffer({
    imageBuffers: imageFiles.map((f) => f.buffer),
    title: meta.title,
    className: meta.class_name,
    subject: meta.subject,
    chapterNumber: meta.chapter_number,
    chapterTitle: meta.chapter_title,
  });

  const baseTitle = String(meta.title || "Handwritten_Notes").replace(/[^a-zA-Z0-9]+/g, "_");
  return {
    pdfBuffer,
    pageCount,
    originalFilename: `${baseTitle}_scanned_${pageCount}pages.pdf`,
    sourceFormat: "images_combined",
  };
}

async function enforceSingleFreeSamplePerSubject(db, { className, subject, chapterNumber, medium }) {
  await db.run(
    `UPDATE notes
     SET is_free_sample = 0
     WHERE class_name = ? AND medium = ? AND LOWER(TRIM(subject)) = LOWER(TRIM(?)) AND chapter_number != ?`,
    [className, medium, subject, chapterNumber]
  );
}

// 1. Admin Overview & Analytics
router.get("/analytics", async (req, res, next) => {
  try {
    const db = getDb();
    const nowIso = new Date().toISOString();

    const [
      salesSummary,
      totalStudentsRow,
      activeStudentsRow,
      activeEnrollmentsRow,
      expiredEnrollmentsRow,
      sourceRows,
      promoBreakdown,
      classBreakdown,
      recentOrders,
      contentCounts,
    ] = await Promise.all([
      db.get(
        `SELECT COUNT(*) AS paid_orders_count,
                COALESCE(SUM(final_amount_inr), 0) AS total_revenue_inr,
                COALESCE(SUM(discount_amount_inr), 0) AS total_discounts_inr
         FROM orders
         WHERE status = 'paid'`
      ),
      db.get("SELECT COUNT(*) AS cnt FROM users WHERE role = 'student'"),
      db.get(
        `SELECT COUNT(DISTINCT user_id) AS cnt
         FROM enrollments
         WHERE is_revoked = 0 AND expires_at > ?`,
        [nowIso]
      ),
      db.get(
        `SELECT COUNT(*) AS cnt
         FROM enrollments
         WHERE is_revoked = 0 AND expires_at > ?`,
        [nowIso]
      ),
      db.get(
        `SELECT COUNT(*) AS cnt
         FROM enrollments
         WHERE is_revoked = 0 AND expires_at <= ?`,
        [nowIso]
      ),
      db.all(
        `SELECT u.heard_from,
                COUNT(DISTINCT u.id) AS student_count,
                COUNT(DISTINCT CASE WHEN o.status = 'paid' THEN o.id END) AS paid_orders,
                COALESCE(SUM(CASE WHEN o.status = 'paid' THEN o.final_amount_inr ELSE 0 END), 0) AS revenue_inr
         FROM users u
         LEFT JOIN orders o ON o.user_id = u.id
         WHERE u.role = 'student'
         GROUP BY u.heard_from`
      ),
      db.all(
        `SELECT p.code, p.discount_type, p.discount_value, p.used_count, p.is_active,
                COUNT(CASE WHEN o.status = 'paid' THEN 1 END) AS paid_uses,
                COALESCE(SUM(CASE WHEN o.status = 'paid' THEN o.final_amount_inr ELSE 0 END), 0) AS revenue_inr,
                COALESCE(SUM(CASE WHEN o.status = 'paid' THEN o.discount_amount_inr ELSE 0 END), 0) AS discount_inr
         FROM promo_codes p
         LEFT JOIN orders o ON UPPER(o.promo_code) = UPPER(p.code)
         GROUP BY p.id, p.code, p.discount_type, p.discount_value, p.used_count, p.is_active
         ORDER BY paid_uses DESC, p.used_count DESC`
      ),
      db.all(
        `SELECT class_name,
                SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid_orders,
                COALESCE(SUM(CASE WHEN status = 'paid' THEN final_amount_inr ELSE 0 END), 0) AS revenue_inr
         FROM orders
         GROUP BY class_name`
      ),
      db.all(
        `SELECT o.*, u.full_name, u.email, u.phone, u.heard_from
         FROM orders o
         JOIN users u ON u.id = o.user_id
         ORDER BY o.id DESC
         LIMIT 15`
      ),
      db.get(
        `SELECT
          (SELECT COUNT(*) FROM notes WHERE content_type = 'chapter_notes') AS chapter_notes_count,
          (SELECT COUNT(*) FROM notes WHERE content_type = 'board_questions') AS board_questions_count,
          (SELECT COUNT(*) FROM tests) AS tests_count`
      ),
    ]);

    const sourceMap = new Map(sourceRows.map((r) => [r.heard_from, r]));
    const marketingBreakdown = MARKETING_SOURCES.map((source) => {
      const r = sourceMap.get(source);
      return {
        source,
        student_count: Number(r?.student_count || 0),
        paid_orders: Number(r?.paid_orders || 0),
        revenue_inr: Number(r?.revenue_inr || 0),
      };
    });

    res.json({
      kpis: {
        total_revenue_inr: Number(salesSummary?.total_revenue_inr || 0),
        paid_orders_count: Number(salesSummary?.paid_orders_count || 0),
        total_discounts_inr: Number(salesSummary?.total_discounts_inr || 0),
        total_students: Number(totalStudentsRow?.cnt || 0),
        active_students: Number(activeStudentsRow?.cnt || 0),
        active_enrollments: Number(activeEnrollmentsRow?.cnt || 0),
        expired_enrollments: Number(expiredEnrollmentsRow?.cnt || 0),
        chapter_notes_count: Number(contentCounts?.chapter_notes_count || 0),
        board_questions_count: Number(contentCounts?.board_questions_count || 0),
        tests_count: Number(contentCounts?.tests_count || 0),
      },
      marketing_breakdown: marketingBreakdown,
      promo_breakdown: promoBreakdown,
      class_breakdown: classBreakdown,
      recent_orders: recentOrders,
    });
  } catch (err) {
    next(err);
  }
});

// 2. Pricing Management
router.get("/pricing", async (req, res, next) => {
  try {
    const [settings, classes] = await Promise.all([getAppSettingsMap(), getClassPricingCatalog()]);
    res.json({
      default_class_price: Number(settings.default_class_price || 49),
      validity_days: Number(settings.validity_days || 365),
      classes,
    });
  } catch (err) {
    next(err);
  }
});

const pricingUpdateSchema = z.object({
  default_class_price: z.number().int().min(0).max(50000).optional(),
  validity_days: z.number().int().min(1).max(3650).optional(),
  class_overrides: z
    .array(
      z.object({
        class_name: z.enum(VALID_CLASSES),
        custom_price_inr: z.number().int().min(0).max(50000).nullable(),
        description: z.string().trim().max(300).optional(),
        is_active: z.boolean().optional(),
      })
    )
    .optional(),
});

router.put("/pricing", async (req, res, next) => {
  try {
    const parsed = pricingUpdateSchema.parse(req.body);
    const now = new Date().toISOString();

    await withTransaction(async (db) => {
      if (parsed.default_class_price !== undefined) {
        await db.run(
          `INSERT INTO app_settings (key, value, updated_at) VALUES ('default_class_price', ?, ?)
           ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          [String(parsed.default_class_price), now]
        );
      }
      if (parsed.validity_days !== undefined) {
        await db.run(
          `INSERT INTO app_settings (key, value, updated_at) VALUES ('validity_days', ?, ?)
           ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          [String(parsed.validity_days), now]
        );
        await db.run("UPDATE class_pricing SET validity_days = ?, updated_at = ?", [
          parsed.validity_days,
          now,
        ]);
      }
      if (parsed.class_overrides) {
        for (const item of parsed.class_overrides) {
          const existing = await db.get(
            "SELECT description, is_active FROM class_pricing WHERE class_name = ?",
            [item.class_name]
          );
          await db.run(
            `UPDATE class_pricing
             SET custom_price_inr = ?,
                 description = ?,
                 is_active = ?,
                 updated_at = ?
             WHERE class_name = ?`,
            [
              item.custom_price_inr,
              item.description ?? existing?.description ?? "",
              item.is_active === undefined ? existing?.is_active ?? 1 : item.is_active ? 1 : 0,
              now,
              item.class_name,
            ]
          );
        }
      }
    });

    const [settings, classes] = await Promise.all([getAppSettingsMap(), getClassPricingCatalog()]);
    return res.json({
      message: "Pricing updated successfully",
      default_class_price: Number(settings.default_class_price || 49),
      validity_days: Number(settings.validity_days || 365),
      classes,
    });
  } catch (err) {
    return next(err);
  }
});

// 3. Promo / Offer Codes CRUD
router.get("/promos", async (req, res, next) => {
  try {
    const promos = await getDb().all("SELECT * FROM promo_codes ORDER BY id DESC");
    res.json({ promos });
  } catch (err) {
    next(err);
  }
});

const promoSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Code must be at least 2 characters")
    .max(30)
    .transform((s) => s.toUpperCase().replace(/\s+/g, "")),
  description: z.string().trim().max(200).optional().default(""),
  discount_type: z.enum(["percent", "flat"]),
  discount_value: z.number().int().min(1).max(10000),
  max_uses: z.number().int().min(1).nullable().optional().default(null),
  applicable_class: z.enum(VALID_CLASSES).nullable().optional().default(null),
  expires_at: z.string().nullable().optional().default(null),
  is_active: z.boolean().optional().default(true),
});

router.post("/promos", async (req, res, next) => {
  try {
    const parsed = promoSchema.parse(req.body);
    if (parsed.discount_type === "percent" && parsed.discount_value > 100) {
      return res.status(400).json({ error: "Percentage discount cannot exceed 100%" });
    }
    const db = getDb();
    const exists = await db.get("SELECT id FROM promo_codes WHERE UPPER(code) = ?", [parsed.code]);
    if (exists) {
      return res.status(409).json({ error: `Offer code '${parsed.code}' already exists` });
    }

    const now = new Date().toISOString();
    const inserted = await db.get(
      `INSERT INTO promo_codes (code, description, discount_type, discount_value, max_uses, used_count, applicable_class, expires_at, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
       RETURNING id`,
      [
        parsed.code,
        parsed.description,
        parsed.discount_type,
        parsed.discount_value,
        parsed.max_uses,
        parsed.applicable_class,
        parsed.expires_at,
        parsed.is_active ? 1 : 0,
        now,
      ]
    );

    const promo = await db.get("SELECT * FROM promo_codes WHERE id = ?", [inserted.id]);
    return res.status(201).json({ promo });
  } catch (err) {
    return next(err);
  }
});

router.put("/promos/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const parsed = promoSchema.partial().parse(req.body);
    const db = getDb();
    const existing = await db.get("SELECT * FROM promo_codes WHERE id = ?", [id]);
    if (!existing) return res.status(404).json({ error: "Promo code not found" });

    const nextType = parsed.discount_type || existing.discount_type;
    const nextVal = parsed.discount_value ?? existing.discount_value;
    if (nextType === "percent" && nextVal > 100) {
      return res.status(400).json({ error: "Percentage discount cannot exceed 100%" });
    }

    await db.run(
      `UPDATE promo_codes
       SET code = ?,
           description = ?,
           discount_type = ?,
           discount_value = ?,
           max_uses = ?,
           applicable_class = ?,
           expires_at = ?,
           is_active = ?
       WHERE id = ?`,
      [
        parsed.code ?? existing.code,
        parsed.description ?? existing.description,
        nextType,
        nextVal,
        parsed.max_uses !== undefined ? parsed.max_uses : existing.max_uses,
        parsed.applicable_class !== undefined ? parsed.applicable_class : existing.applicable_class,
        parsed.expires_at !== undefined ? parsed.expires_at : existing.expires_at,
        parsed.is_active === undefined ? existing.is_active : parsed.is_active ? 1 : 0,
        id,
      ]
    );

    const promo = await db.get("SELECT * FROM promo_codes WHERE id = ?", [id]);
    return res.json({ promo });
  } catch (err) {
    return next(err);
  }
});

router.delete("/promos/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const info = await getDb().run("DELETE FROM promo_codes WHERE id = ?", [id]);
    if (info.changes === 0) return res.status(404).json({ error: "Promo code not found" });
    return res.json({ message: "Offer code deleted" });
  } catch (err) {
    return next(err);
  }
});

// 4. Content Management
router.get("/notes", async (req, res, next) => {
  try {
    const { class_name, subject, content_type, medium } = req.query;
    let query = "SELECT * FROM notes WHERE 1=1";
    const params = [];
    if (class_name && class_name !== "ALL") {
      query += " AND class_name = ?";
      params.push(class_name);
    }
    if (subject && subject !== "ALL") {
      query += " AND subject = ?";
      params.push(subject);
    }
    if (medium && medium !== "ALL") {
      query += " AND medium = ?";
      params.push(medium);
    }
    if (content_type && content_type !== "ALL") {
      const normalizedType = content_type === "handwritten_notes" ? "chapter_notes" : content_type;
      query += " AND content_type = ?";
      params.push(normalizedType);
    }
    query += " ORDER BY class_name ASC, subject ASC, chapter_number ASC, id DESC";
    const notes = await getDb().all(query, params);
    res.json({
      storage_mode: isS3Configured() ? "cloud_s3_and_db" : "permanent_database_blob",
      notes: notes.map((n) => ({
        ...n,
        is_free_sample: Boolean(n.is_free_sample),
        is_published: Boolean(n.is_published),
      })),
    });
  } catch (err) {
    next(err);
  }
});

const noteMetaSchema = z.object({
  class_name: z.enum(VALID_CLASSES),
  medium: z.enum(["English", "Hindi"]).optional().default("English"),
  subject: z.string().trim().min(2).max(80),
  chapter_number: z.coerce.number().int().min(1).max(100),
  chapter_title: z.string().trim().min(2).max(150),
  content_type: z
    .enum(["chapter_notes", "handwritten_notes", "board_questions"])
    .transform((v) => (v === "handwritten_notes" ? "chapter_notes" : v)),
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(500).optional().default(""),
  page_count: z.coerce.number().int().min(1).max(2000).optional().default(1),
  drive_url: z
    .string()
    .trim()
    .max(2048)
    .optional()
    .transform((value) => value || null)
    .refine((value) => !value || Boolean(getGoogleDriveFileId(value)), {
      message: "Enter a valid HTTPS Google Drive file link",
    })
    .transform((value) => (value ? normalizeGoogleDriveUrl(value) : null)),
  is_free_sample: z
    .union([z.boolean(), z.string(), z.number()])
    .optional()
    .transform((v) => (v === true || v === "true" || v === "1" || v === 1 ? 1 : 0)),
  is_published: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => (v === false || v === "false" || v === "0" ? 0 : 1)),
});

router.post("/notes", uploadContentFiles, async (req, res, next) => {
  try {
    const files = extractUploadedFiles(req);
    const parsed = noteMetaSchema.parse({
      ...req.body,
      drive_url: req.body?.drive_url ?? req.body?.pdf_url,
    });
    const driveUrl = parsed.drive_url || null;
    if (files.length > 0 && driveUrl) {
      return res.status(400).json({ error: "Choose either a local PDF/photo upload or a Google Drive link" });
    }
    if (files.length === 0 && !driveUrl) {
      return res.status(400).json({
        error: "Please upload a PDF/photo file or provide a Google Drive PDF link",
      });
    }

    const built = files.length ? await buildFinalPdfFromUpload({ files, meta: parsed }) : null;
    const fileName = driveUrl
      ? `drive_${Date.now()}_${crypto.randomBytes(6).toString("hex")}.pdf`
      : `sn_${Date.now()}_${crypto.randomBytes(6).toString("hex")}.pdf`;
    const now = new Date().toISOString();
    const db = getDb();

    if (parsed.is_free_sample === 1) {
      await enforceSingleFreeSamplePerSubject(db, {
        className: parsed.class_name,
        subject: parsed.subject,
        chapterNumber: parsed.chapter_number,
        medium: parsed.medium,
      });
    }

    const inserted = await db.get(
      `INSERT INTO notes (class_name, medium, subject, chapter_number, chapter_title, content_type, title, description, file_name, original_filename, file_size_bytes, page_count, is_free_sample, source_format, storage_provider, drive_url, is_published, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id`,
      [
        parsed.class_name,
        parsed.medium,
        parsed.subject,
        parsed.chapter_number,
        parsed.chapter_title,
        parsed.content_type,
        parsed.title,
        parsed.description,
        fileName,
        driveUrl ? "Google Drive PDF" : built.originalFilename,
        built ? built.pdfBuffer.length : 0,
        built ? built.pageCount : parsed.page_count,
        parsed.is_free_sample ?? 0,
        driveUrl ? "google_drive" : built.sourceFormat,
        driveUrl ? "google_drive" : "database_blob",
        driveUrl,
        parsed.is_published,
        req.user.id,
        now,
        now,
      ]
    );

    const noteId = inserted.id;
    if (built) {
      await savePermanentPdf({ noteId, fileName, buffer: built.pdfBuffer });
    }

    const note = await db.get("SELECT * FROM notes WHERE id = ?", [noteId]);
    return res.status(201).json({
      note: {
        ...note,
        is_free_sample: Boolean(note.is_free_sample),
        is_published: Boolean(note.is_published),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.put("/notes/:id", uploadContentFiles, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = await db.get("SELECT * FROM notes WHERE id = ?", [id]);
    if (!existing) {
      return res.status(404).json({ error: "Note not found" });
    }

    const hasDriveUrlInput =
      Object.prototype.hasOwnProperty.call(req.body || {}, "drive_url") ||
      Object.prototype.hasOwnProperty.call(req.body || {}, "pdf_url");
    const parsed = noteMetaSchema.partial().parse({
      ...req.body,
      drive_url: req.body?.drive_url ?? req.body?.pdf_url,
    });
    const files = extractUploadedFiles(req);
    const submittedDriveUrl = hasDriveUrlInput ? parsed.drive_url || null : existing.drive_url || null;
    if (files.length > 0 && submittedDriveUrl) {
      return res.status(400).json({ error: "Choose either a local PDF/photo upload or a Google Drive link" });
    }
    if (
      files.length === 0 &&
      hasDriveUrlInput &&
      !submittedDriveUrl &&
      existing.source_format === "google_drive"
    ) {
      return res.status(400).json({
        error: "A Google Drive link or a replacement local PDF/photo upload is required",
      });
    }
    const now = new Date().toISOString();

    let nextFileName = existing.file_name;
    let nextOrigName = existing.original_filename;
    let nextSize = existing.file_size_bytes;
    let nextPageCount = parsed.page_count ?? existing.page_count;
    let nextSourceFormat = existing.source_format || "pdf";
    let nextStorageProvider = existing.storage_provider || "database_blob";
    let nextDriveUrl = files.length > 0 ? null : submittedDriveUrl;
    let newPdfBuffer = null;
    let removeExistingPdf = false;

    if (files.length > 0) {
      const built = await buildFinalPdfFromUpload({
        files,
        meta: {
          ...existing,
          ...parsed,
        },
      });
      nextFileName = `sn_${Date.now()}_${crypto.randomBytes(6).toString("hex")}.pdf`;
      nextOrigName = built.originalFilename;
      nextSize = built.pdfBuffer.length;
      nextPageCount = built.pageCount;
      nextSourceFormat = built.sourceFormat;
      nextStorageProvider = "database_blob";
      newPdfBuffer = built.pdfBuffer;
      removeExistingPdf = existing.source_format !== "google_drive";
    } else if (nextDriveUrl) {
      nextSourceFormat = "google_drive";
      nextStorageProvider = "google_drive";
      nextFileName = `drive_${Date.now()}_${crypto.randomBytes(6).toString("hex")}.pdf`;
      nextOrigName = "Google Drive PDF";
      nextSize = 0;
      removeExistingPdf = existing.source_format !== "google_drive";
    } else if (hasDriveUrlInput && !nextDriveUrl && existing.source_format === "google_drive") {
      return res.status(400).json({
        error: "A Google Drive link or a replacement local PDF/photo upload is required",
      });
    }

    const effectiveClass = parsed.class_name ?? existing.class_name;
    const effectiveSubject = parsed.subject ?? existing.subject;
    const effectiveChapter = parsed.chapter_number ?? existing.chapter_number;
    const effectiveFreeSample =
      parsed.is_free_sample !== undefined ? parsed.is_free_sample : existing.is_free_sample;

    if (effectiveFreeSample === 1) {
      await enforceSingleFreeSamplePerSubject(db, {
        className: effectiveClass,
        subject: effectiveSubject,
        chapterNumber: effectiveChapter,
        medium: parsed.medium ?? existing.medium ?? "English",
      });
    }

    await db.run(
      `UPDATE notes
       SET class_name = ?,
       medium = ?,
           subject = ?,
           chapter_number = ?,
           chapter_title = ?,
           content_type = ?,
           title = ?,
           description = ?,
           page_count = ?,
           is_free_sample = ?,
           source_format = ?,
           is_published = ?,
           file_name = ?,
           original_filename = ?,
           file_size_bytes = ?,
           storage_provider = ?,
           cloud_key = ?,
           drive_url = ?,
           updated_at = ?
       WHERE id = ?`,
      [
        effectiveClass,
        parsed.medium ?? existing.medium ?? "English",
        effectiveSubject,
        effectiveChapter,
        parsed.chapter_title ?? existing.chapter_title,
        parsed.content_type ?? existing.content_type,
        parsed.title ?? existing.title,
        parsed.description ?? existing.description,
        nextPageCount,
        effectiveFreeSample,
        nextSourceFormat,
        parsed.is_published ?? existing.is_published,
        nextFileName,
        nextOrigName,
        nextSize,
        nextStorageProvider,
        nextDriveUrl ? null : existing.cloud_key,
        nextDriveUrl,
        now,
        id,
      ]
    );

    if (removeExistingPdf) {
      await removePermanentPdf({ id, file_name: existing.file_name, cloud_key: existing.cloud_key });
    }
    if (newPdfBuffer) {
      await savePermanentPdf({ noteId: id, fileName: nextFileName, buffer: newPdfBuffer });
    }

    const note = await db.get("SELECT * FROM notes WHERE id = ?", [id]);
    return res.json({
      note: {
        ...note,
        is_free_sample: Boolean(note.is_free_sample),
        is_published: Boolean(note.is_published),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.put("/notes/:id/free-sample", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = await db.get("SELECT * FROM notes WHERE id = ?", [id]);
    if (!existing) return res.status(404).json({ error: "Note not found" });

    const nextValue =
      req.body?.is_free_sample !== undefined
        ? req.body.is_free_sample
          ? 1
          : 0
        : existing.is_free_sample
        ? 0
        : 1;

    if (nextValue === 1) {
      await enforceSingleFreeSamplePerSubject(db, {
        className: existing.class_name,
        subject: existing.subject,
        chapterNumber: existing.chapter_number,
        medium: existing.medium || "English",
      });
    }

    await db.run("UPDATE notes SET is_free_sample = ?, updated_at = ? WHERE id = ?", [
      nextValue,
      new Date().toISOString(),
      id,
    ]);

    const note = await db.get("SELECT * FROM notes WHERE id = ?", [id]);
    return res.json({
      message: nextValue
        ? `Chapter ${note.chapter_number} marked as Free Sample for Class ${note.class_name} ${note.subject}`
        : "Free Sample status removed",
      note: {
        ...note,
        is_free_sample: Boolean(note.is_free_sample),
        is_published: Boolean(note.is_published),
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.delete("/notes/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = await db.get("SELECT * FROM notes WHERE id = ?", [id]);
    if (!existing) return res.status(404).json({ error: "Note not found" });

    await removePermanentPdf(existing);
    await db.run("DELETE FROM notes WHERE id = ?", [id]);
    return res.json({ message: "Study material permanently deleted" });
  } catch (err) {
    return next(err);
  }
});

// 5. Test Builder CRUD
router.get("/tests", async (req, res, next) => {
  try {
    const { class_name } = req.query;
    let query = `
      SELECT t.*,
             (SELECT COUNT(*) FROM test_questions q WHERE q.test_id = t.id) AS question_count,
             (SELECT COUNT(*) FROM test_attempts a WHERE a.test_id = t.id) AS attempt_count
      FROM tests t
      WHERE 1=1
    `;
    const params = [];
    if (class_name && class_name !== "ALL") {
      query += " AND t.class_name = ?";
      params.push(class_name);
    }
    query += " ORDER BY t.id DESC";
    const tests = await getDb().all(query, params);
    res.json({ tests });
  } catch (err) {
    next(err);
  }
});

router.get("/tests/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const db = getDb();
    const test = await db.get("SELECT * FROM tests WHERE id = ?", [id]);
    if (!test) return res.status(404).json({ error: "Test not found" });
    const questions = await db.all(
      "SELECT * FROM test_questions WHERE test_id = ? ORDER BY question_order ASC, id ASC",
      [id]
    );
    return res.json({ test, questions });
  } catch (err) {
    return next(err);
  }
});

const questionInputSchema = z.object({
  question_text: z.string().trim().min(3, "Question text is required"),
  option_a: z.string().trim().min(1, "Option A is required"),
  option_b: z.string().trim().min(1, "Option B is required"),
  option_c: z.string().trim().min(1, "Option C is required"),
  option_d: z.string().trim().min(1, "Option D is required"),
  correct_option: z.enum(["A", "B", "C", "D"]),
  explanation: z.string().trim().optional().default(""),
});

const testBuilderSchema = z.object({
  class_name: z.enum(VALID_CLASSES),
  subject: z.string().trim().min(2).max(80),
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(500).optional().default(""),
  duration_minutes: z.coerce.number().int().min(0).max(240).default(15),
  allow_untimed_mode: z.boolean().optional().default(true),
  marks_per_question: z.coerce.number().int().min(1).max(20).default(1),
  negative_marks: z.coerce.number().min(0).max(10).default(0),
  is_published: z.boolean().optional().default(true),
  questions: z.array(questionInputSchema).min(1, "Add at least one MCQ question"),
});

router.post("/tests", async (req, res, next) => {
  try {
    const parsed = testBuilderSchema.parse(req.body);
    const now = new Date().toISOString();

    const createdId = await withTransaction(async (db) => {
      const tRes = await db.get(
        `INSERT INTO tests (class_name, subject, title, description, duration_minutes, allow_untimed_mode, marks_per_question, negative_marks, is_published, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id`,
        [
          parsed.class_name,
          parsed.subject,
          parsed.title,
          parsed.description,
          parsed.duration_minutes,
          parsed.allow_untimed_mode ? 1 : 0,
          parsed.marks_per_question,
          parsed.negative_marks,
          parsed.is_published ? 1 : 0,
          req.user.id,
          now,
          now,
        ]
      );
      const testId = tRes.id;

      for (let idx = 0; idx < parsed.questions.length; idx++) {
        const q = parsed.questions[idx];
        await db.run(
          `INSERT INTO test_questions (test_id, question_order, question_text, option_a, option_b, option_c, option_d, correct_option, explanation)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            testId,
            idx + 1,
            q.question_text,
            q.option_a,
            q.option_b,
            q.option_c,
            q.option_d,
            q.correct_option,
            q.explanation || "",
          ]
        );
      }

      return testId;
    });

    const db = getDb();
    const [test, questions] = await Promise.all([
      db.get("SELECT * FROM tests WHERE id = ?", [createdId]),
      db.all("SELECT * FROM test_questions WHERE test_id = ? ORDER BY question_order ASC", [createdId]),
    ]);
    return res.status(201).json({ test, questions });
  } catch (err) {
    return next(err);
  }
});

router.put("/tests/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const parsed = testBuilderSchema.parse(req.body);
    const db = getDb();
    const existing = await db.get("SELECT * FROM tests WHERE id = ?", [id]);
    if (!existing) return res.status(404).json({ error: "Test not found" });

    const now = new Date().toISOString();
    await withTransaction(async (tx) => {
      await tx.run(
        `UPDATE tests
         SET class_name = ?, subject = ?, title = ?, description = ?, duration_minutes = ?,
             allow_untimed_mode = ?, marks_per_question = ?, negative_marks = ?, is_published = ?, updated_at = ?
         WHERE id = ?`,
        [
          parsed.class_name,
          parsed.subject,
          parsed.title,
          parsed.description,
          parsed.duration_minutes,
          parsed.allow_untimed_mode ? 1 : 0,
          parsed.marks_per_question,
          parsed.negative_marks,
          parsed.is_published ? 1 : 0,
          now,
          id,
        ]
      );

      await tx.run("DELETE FROM test_questions WHERE test_id = ?", [id]);
      for (let idx = 0; idx < parsed.questions.length; idx++) {
        const q = parsed.questions[idx];
        await tx.run(
          `INSERT INTO test_questions (test_id, question_order, question_text, option_a, option_b, option_c, option_d, correct_option, explanation)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            idx + 1,
            q.question_text,
            q.option_a,
            q.option_b,
            q.option_c,
            q.option_d,
            q.correct_option,
            q.explanation || "",
          ]
        );
      }
    });

    const [test, questions] = await Promise.all([
      db.get("SELECT * FROM tests WHERE id = ?", [id]),
      db.all("SELECT * FROM test_questions WHERE test_id = ? ORDER BY question_order ASC", [id]),
    ]);
    return res.json({ test, questions });
  } catch (err) {
    return next(err);
  }
});

router.delete("/tests/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const info = await getDb().run("DELETE FROM tests WHERE id = ?", [id]);
    if (info.changes === 0) return res.status(404).json({ error: "Test not found" });
    return res.json({ message: "Test deleted" });
  } catch (err) {
    return next(err);
  }
});

// 6. Students & Manual Enrollment Access Management
router.get("/students", async (req, res, next) => {
  try {
    const db = getDb();
    const q = String(req.query.q || "").trim().toLowerCase();
    const classFilter = req.query.class_name;

    let sql = `
      SELECT id, full_name, email, phone, target_class, medium, heard_from, referral_code_used, is_active, created_at
      FROM users
      WHERE role = 'student'
    `;
    const params = [];
    if (classFilter && classFilter !== "ALL") {
      sql += " AND target_class = ?";
      params.push(classFilter);
    }
    if (q) {
      sql += " AND (LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR COALESCE(phone, '') LIKE ?)";
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    sql += " ORDER BY id DESC";

    const [students, allEnrollments] = await Promise.all([
      db.all(sql, params),
      db.all("SELECT * FROM enrollments WHERE is_revoked = 0"),
    ]);

    const enrollByUser = new Map();
    const nowMs = Date.now();

    for (const e of allEnrollments) {
      const expMs = new Date(e.expires_at).getTime();
      const active = expMs > nowMs;
      const item = {
        id: e.id,
        class_name: e.class_name,
        purchased_at: e.purchased_at,
        expires_at: e.expires_at,
        is_active: active,
        remaining_days: active ? Math.max(1, Math.ceil((expMs - nowMs) / 86400000)) : 0,
      };
      if (!enrollByUser.has(e.user_id)) enrollByUser.set(e.user_id, []);
      enrollByUser.get(e.user_id).push(item);
    }

    res.json({
      students: students.map((s) => ({
        ...s,
        is_active: Boolean(s.is_active),
        enrollments: enrollByUser.get(s.id) || [],
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/students/:id/grant-access", async (req, res, next) => {
  try {
    const studentId = Number(req.params.id);
    const schema = z.object({
      class_name: z.enum(VALID_CLASSES),
      days: z.coerce.number().int().min(1).max(1825).default(365),
    });
    const parsed = schema.parse(req.body);
    const db = getDb();
    const student = await db.get("SELECT id FROM users WHERE id = ? AND role = 'student'", [
      studentId,
    ]);
    if (!student) return res.status(404).json({ error: "Student not found" });

    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + parsed.days * 86400000).toISOString();

    await withTransaction(async (tx) => {
      const orderRes = await tx.get(
        `INSERT INTO orders (user_id, class_name, base_amount_inr, discount_amount_inr, final_amount_inr, gateway, status, paid_at, created_at)
         VALUES (?, ?, 0, 0, 0, 'admin_grant', 'paid', ?, ?)
         RETURNING id`,
        [studentId, parsed.class_name, nowIso, nowIso]
      );
      const orderId = orderRes.id;

      const existing = await tx.get(
        "SELECT id FROM enrollments WHERE user_id = ? AND class_name = ?",
        [studentId, parsed.class_name]
      );

      if (existing) {
        await tx.run(
          "UPDATE enrollments SET order_id = ?, purchased_at = ?, expires_at = ?, is_revoked = 0 WHERE id = ?",
          [orderId, nowIso, expiresAt, existing.id]
        );
      } else {
        await tx.run(
          `INSERT INTO enrollments (user_id, class_name, order_id, purchased_at, expires_at, is_revoked, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?)`,
          [studentId, parsed.class_name, orderId, nowIso, expiresAt, nowIso]
        );
      }
    });

    return res.json({
      message: `Granted ${parsed.days}-day access for Class ${parsed.class_name}`,
    });
  } catch (err) {
    return next(err);
  }
});

// 7. App Settings & Admin Password Change
const adminProfileSchema = z.object({
  full_name: personNameSchema,
});

router.put("/profile", async (req, res, next) => {
  try {
    const parsed = adminProfileSchema.parse(req.body);
    const now = new Date().toISOString();
    const db = getDb();
    await db.run("UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?", [
      parsed.full_name,
      now,
      req.user.id,
    ]);
    const updated = await db.get("SELECT * FROM users WHERE id = ?", [req.user.id]);
    return res.json({
      message: "Admin profile updated successfully",
      user: sanitizeUser(updated),
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/settings", async (req, res, next) => {
  try {
    const settings = await getAppSettingsMap();
    res.json({
      settings,
      deployment: {
        app_url: env.appUrl,
        razorpay_webhook_url: `${env.appUrl}/api/payments/webhook`,
        razorpay_configured: isRazorpayConfigured(),
        smtp_configured: Boolean(env.smtpHost && env.smtpUser),
        s3_configured: isS3Configured(),
        database_mode: getDb().isPostgres ? "PostgreSQL (Production)" : "SQLite (Local Fallback)",
        storage_mode: isS3Configured()
          ? "Cloud S3/R2 + Database BLOB"
          : getDb().isPostgres
          ? "Permanent PostgreSQL BYTEA Storage"
          : "Permanent Database BLOB Storage",
      },
    });
  } catch (err) {
    next(err);
  }
});

const settingsSchema = z.object({
  academic_session: z.string().trim().min(2).max(50).optional(),
  support_phone: z.string().trim().min(5).max(30).optional(),
  support_whatsapp: z.string().trim().min(5).max(30).optional(),
  support_email: z.string().trim().email().optional(),
  support_hours: z.string().trim().min(2).max(80).optional(),
  hero_tagline: z.string().trim().min(5).max(200).optional(),
});

router.put("/settings", async (req, res, next) => {
  try {
    const parsed = settingsSchema.parse(req.body);
    const now = new Date().toISOString();
    const db = getDb();
    for (const [k, v] of Object.entries(parsed)) {
      if (v !== undefined) {
        await db.run(
          `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          [k, String(v), now]
        );
      }
    }
    return res.json({
      message: "App settings updated successfully",
      settings: await getAppSettingsMap(),
    });
  } catch (err) {
    return next(err);
  }
});

const adminPasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: strongPasswordSchema,
});

router.put("/password", async (req, res, next) => {
  try {
    const parsed = adminPasswordSchema.parse(req.body);
    if (!bcrypt.compareSync(parsed.current_password, req.user.password_hash)) {
      return res.status(400).json({ error: "Current admin password is incorrect" });
    }
    const nextHash = bcrypt.hashSync(parsed.new_password, 10);
    await getDb().run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [
      nextHash,
      new Date().toISOString(),
      req.user.id,
    ]);

    return res.json({ message: "Admin password updated successfully" });
  } catch (err) {
    return next(err);
  }
});

export default router;
