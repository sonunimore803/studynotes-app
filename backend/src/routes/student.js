import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getDb } from "../db/connection.js";
import { VALID_CLASSES } from "../db/schema.js";
import {
  authenticate,
  getEnrollmentStatus,
  getUserEnrollments,
  sanitizeUser,
} from "../middleware/auth.js";
import { getAppSettingsMap, getClassPricingCatalog } from "../services/pricingService.js";
import { getClassLeaderboard } from "../services/leaderboardService.js";
import { personNameSchema, strongPasswordSchema } from "../utils/validation.js";

const router = Router();
router.use(authenticate);

function normalizePhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return digits;
}

router.get("/portal", async (req, res, next) => {
  try {
    const db = getDb();
    const user = req.user;
    const [
      enrollments,
      catalog,
      settings,
      targetEnrollment,
      attemptStats,
      recentAttempts,
      classStats,
      subjectsForTarget,
      leaderboard,
    ] = await Promise.all([
      getUserEnrollments(user.id),
      getClassPricingCatalog(),
      getAppSettingsMap(),
      getEnrollmentStatus(user.id, user.target_class),
      db.get(
        `SELECT COUNT(*) AS attempts_count,
                COALESCE(AVG(percentage), 0) AS avg_percentage,
                COALESCE(MAX(percentage), 0) AS best_percentage
         FROM test_attempts
         WHERE user_id = ?`,
        [user.id]
      ),
      db.all(
        `SELECT ta.id, ta.test_id, ta.score, ta.max_score, ta.percentage, ta.mode, ta.submitted_at,
                ta.source_type, ta.chapter_topic,
                COALESCE(NULLIF(ta.test_title, ''), t.title, 'Mock Test') AS test_title,
                COALESCE(NULLIF(ta.subject, ''), t.subject, 'General') AS subject,
                COALESCE(NULLIF(ta.class_name, ''), t.class_name, ?) AS class_name
         FROM test_attempts ta
         LEFT JOIN tests t ON t.id = ta.test_id
         WHERE ta.user_id = ?
         ORDER BY ta.submitted_at DESC
         LIMIT 5`,
        [user.target_class, user.id]
      ),
      db.get(
        `SELECT
          (SELECT COUNT(*) FROM notes WHERE class_name = ? AND medium = ? AND content_type = 'chapter_notes' AND is_published = 1) AS chapter_notes_count,
          (SELECT COUNT(*) FROM notes WHERE class_name = ? AND medium = ? AND content_type = 'board_questions' AND is_published = 1) AS board_questions_count,
          (SELECT COUNT(*) FROM notes WHERE class_name = ? AND medium = ? AND is_free_sample = 1 AND is_published = 1) AS free_sample_count,
          (SELECT COUNT(*) FROM tests WHERE class_name = ? AND is_published = 1) AS tests_count`,
        [
          user.target_class, user.medium || "English",
          user.target_class, user.medium || "English",
          user.target_class, user.medium || "English",
          user.target_class,
        ]
      ),
      db.all(
        `SELECT subject,
                SUM(CASE WHEN content_type = 'chapter_notes' THEN 1 ELSE 0 END) AS chapter_notes,
                SUM(CASE WHEN content_type = 'board_questions' THEN 1 ELSE 0 END) AS board_questions,
                SUM(CASE WHEN is_free_sample = 1 THEN 1 ELSE 0 END) AS free_samples
         FROM notes
         WHERE class_name = ? AND medium = ? AND is_published = 1
         GROUP BY subject
         ORDER BY subject ASC`,
        [user.target_class, user.medium || "English"]
      ),
      getClassLeaderboard({
        className: user.target_class,
        currentUserId: user.id,
        limit: 8,
      }),
    ]);

    const targetPriceInfo = catalog.find((c) => c.class_name === user.target_class) || catalog[0];

    res.json({
      user: sanitizeUser(user),
      target_class: user.target_class,
      target_subscription: {
        ...targetEnrollment,
        price_inr: targetPriceInfo.price_inr,
        validity_days: targetPriceInfo.validity_days,
      },
      enrollments,
      catalog,
      stats: {
        tests_attempted: Number(attemptStats?.attempts_count || 0),
        avg_percentage: Math.round(Number(attemptStats?.avg_percentage || 0) * 10) / 10,
        best_percentage: Math.round(Number(attemptStats?.best_percentage || 0) * 10) / 10,
        chapter_notes_count: Number(classStats?.chapter_notes_count || 0),
        board_questions_count: Number(classStats?.board_questions_count || 0),
        free_sample_count: Number(classStats?.free_sample_count || 0),
        tests_count: Number(classStats?.tests_count || 0),
      },
      subjects_summary: subjectsForTarget.map((s) => ({
        subject: s.subject,
        chapter_notes: Number(s.chapter_notes),
        board_questions: Number(s.board_questions),
        free_samples: Number(s.free_samples),
      })),
      recent_attempts: recentAttempts,
      leaderboard,
      support: {
        phone: settings.support_phone,
        whatsapp: settings.support_whatsapp,
        email: settings.support_email,
        hours: settings.support_hours,
      },
    });
  } catch (err) {
    next(err);
  }
});

const updateProfileSchema = z.object({
  full_name: personNameSchema,
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  phone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => normalizePhone(v))
    .refine((v) => !v || (v.length >= 10 && v.length <= 15), {
      message: "Phone number must be 10 to 15 digits",
    }),
  target_class: z.enum(VALID_CLASSES, { message: "Select a valid class (5th to 12th)" }),
  medium: z.enum(["English", "Hindi"]).optional(),
});

router.put("/profile", async (req, res, next) => {
  try {
    const parsed = updateProfileSchema.parse(req.body);
    const db = getDb();

    const dupEmail = await db.get("SELECT id FROM users WHERE LOWER(email) = ? AND id != ?", [
      parsed.email,
      req.user.id,
    ]);
    if (dupEmail) {
      return res.status(409).json({ error: "That email is already linked to another account" });
    }

    if (parsed.phone) {
      const dupPhone = await db.get("SELECT id FROM users WHERE phone = ? AND id != ?", [
        parsed.phone,
        req.user.id,
      ]);
      if (dupPhone) {
        return res.status(409).json({ error: "That phone number is already linked to another account" });
      }
    }

    const now = new Date().toISOString();
    await db.run(
      `UPDATE users
       SET full_name = ?, email = ?, phone = ?, target_class = ?, medium = ?, updated_at = ?
       WHERE id = ?`,
      [
        parsed.full_name,
        parsed.email,
        parsed.phone || null,
        parsed.target_class,
        parsed.medium ?? req.user.medium ?? "English",
        now,
        req.user.id,
      ]
    );

    const updated = await db.get("SELECT * FROM users WHERE id = ?", [req.user.id]);
    return res.json({
      message: "Profile updated successfully",
      user: sanitizeUser(updated),
      enrollments: await getUserEnrollments(updated.id),
    });
  } catch (err) {
    return next(err);
  }
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1, "Current password is required"),
  new_password: strongPasswordSchema,
});

router.put("/password", async (req, res, next) => {
  try {
    const parsed = changePasswordSchema.parse(req.body);
    if (!bcrypt.compareSync(parsed.current_password, req.user.password_hash)) {
      return res.status(400).json({ error: "Current password is incorrect" });
    }

    const newHash = bcrypt.hashSync(parsed.new_password, 10);
    const now = new Date().toISOString();
    await getDb().run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [
      newHash,
      now,
      req.user.id,
    ]);

    return res.json({ message: "Password changed successfully" });
  } catch (err) {
    return next(err);
  }
});

export default router;
