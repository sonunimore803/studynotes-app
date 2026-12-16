import { Router } from "express";
import { getDb } from "../db/connection.js";
import { VALID_CLASSES } from "../db/schema.js";
import {
  authenticate,
  ensureClassAccess,
  getEnrollmentStatus,
  getUserEnrollments,
} from "../middleware/auth.js";
import { getClassPrice } from "../services/pricingService.js";
import { loadPermanentPdf } from "../services/storageService.js";
import { getGoogleDriveFileId } from "../utils/googleDrive.js";

const router = Router();
router.use(authenticate);

router.get("/", async (req, res, next) => {
  try {
    const requestedClass = String(req.query.class_name || req.user.target_class || "10th");
    const className = VALID_CLASSES.includes(requestedClass) ? requestedClass : req.user.target_class;

    const [access, enrollmentStatus, priceInfo, rows, enrollments] = await Promise.all([
      ensureClassAccess(req.user, className),
      req.user.role === "admin"
        ? Promise.resolve({ hasEnrollment: true, isActive: true, isExpired: false, remainingDays: 365 })
        : getEnrollmentStatus(req.user.id, className),
      getClassPrice(className),
      getDb().all(
        `SELECT id, class_name, subject, chapter_number, chapter_title, content_type,
                title, description, file_size_bytes, page_count, is_free_sample, medium,
                source_format, storage_provider, created_at, updated_at
         FROM notes
         WHERE class_name = ? AND medium = ? AND is_published = 1
         ORDER BY subject ASC, chapter_number ASC, content_type ASC, id ASC`,
        [className, req.user.medium || "English"]
      ),
      getUserEnrollments(req.user.id),
    ]);

    let freeSampleCount = 0;

    const subjectMap = new Map();
    for (const row of rows) {
      if (!subjectMap.has(row.subject)) {
        subjectMap.set(row.subject, new Map());
      }
      const chaptersMap = subjectMap.get(row.subject);
      const chapterKey = `${row.chapter_number}::${row.chapter_title}`;
      if (!chaptersMap.has(chapterKey)) {
        chaptersMap.set(chapterKey, {
          chapter_number: row.chapter_number,
          chapter_title: row.chapter_title,
          chapter_notes: [],
          board_questions: [],
        });
      }
      const chapterObj = chaptersMap.get(chapterKey);
      const isFreeSample = Boolean(row.is_free_sample);
      if (isFreeSample) freeSampleCount += 1;

      const item = {
        id: row.id,
        title: row.title,
        description: row.description,
        content_type: row.content_type,
        medium: row.medium || "English",
        page_count: row.page_count,
        file_size_bytes: row.file_size_bytes,
        is_free_sample: isFreeSample,
        source_format: row.source_format || "pdf",
        updated_at: row.updated_at,
        locked: !access.ok && !isFreeSample,
      };
      if (row.content_type === "board_questions") {
        chapterObj.board_questions.push(item);
      } else {
        chapterObj.chapter_notes.push(item);
      }
    }

    const subjects = Array.from(subjectMap.entries()).map(([subject, chaptersMap]) => ({
      subject,
      chapters: Array.from(chaptersMap.values()),
    }));

    res.json({
      class_name: className,
      free_sample_count: freeSampleCount,
      access: {
        unlocked: access.ok,
        code: access.ok ? "ACTIVE" : access.code,
        message: access.ok ? null : access.message,
        ...enrollmentStatus,
        price_inr: priceInfo.price_inr,
        validity_days: priceInfo.validity_days,
      },
      enrollments,
      subjects,
    });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/stream", async (req, res, next) => {
  try {
    const noteId = Number(req.params.id);
    if (!Number.isInteger(noteId) || noteId <= 0) {
      return res.status(400).json({ error: "Invalid note ID" });
    }

    const note = await getDb().get("SELECT * FROM notes WHERE id = ?", [noteId]);

    if (!note || (!note.is_published && req.user.role !== "admin")) {
      return res.status(404).json({ error: "Study material not found" });
    }
    if (req.user.role !== "admin" && (note.medium || "English") !== (req.user.medium || "English")) {
      return res.status(404).json({ error: "Study material not found" });
    }
    if (note.source_format === "google_drive") {
      return res.status(404).json({ error: "This PDF is available in the protected Drive reader" });
    }

    const isFreeSample = Boolean(note.is_free_sample);
    if (!isFreeSample) {
      const access = await ensureClassAccess(req.user, note.class_name);
      if (!access.ok) {
        return res.status(403).json({
          error: access.message,
          code: access.code,
          expiresAt: access.expiresAt || null,
        });
      }
    }

    const pdfBuffer = await loadPermanentPdf(note);
    if (!pdfBuffer) {
      return res.status(404).json({ error: "PDF file not found in permanent storage" });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", String(pdfBuffer.length));
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");

    return res.end(pdfBuffer);
  } catch (err) {
    return next(err);
  }
});

router.get("/:id/drive-preview", async (req, res, next) => {
  try {
    const noteId = Number(req.params.id);
    if (!Number.isInteger(noteId) || noteId <= 0) {
      return res.status(400).json({ error: "Invalid note ID" });
    }

    const note = await getDb().get("SELECT * FROM notes WHERE id = ?", [noteId]);
    if (
      !note ||
      note.source_format !== "google_drive" ||
      !note.drive_url ||
      (!note.is_published && req.user.role !== "admin")
    ) {
      return res.status(404).json({ error: "Study material not found" });
    }
    if (req.user.role !== "admin" && (note.medium || "English") !== (req.user.medium || "English")) {
      return res.status(404).json({ error: "Study material not found" });
    }

    if (!note.is_free_sample) {
      const access = await ensureClassAccess(req.user, note.class_name);
      if (!access.ok) {
        return res.status(403).json({
          error: access.message,
          code: access.code,
          expiresAt: access.expiresAt || null,
        });
      }
    }

    const fileId = getGoogleDriveFileId(note.drive_url);
    if (!fileId) {
      return res.status(404).json({ error: "Google Drive PDF link is invalid" });
    }

    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    return res.json({ file_id: fileId });
  } catch (err) {
    return next(err);
  }
});

export default router;
