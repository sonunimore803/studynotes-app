import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
import { getDb } from "../db/connection.js";
import { MARKETING_SOURCES, VALID_CLASSES } from "../db/schema.js";
import {
  authenticate,
  getUserEnrollments,
  sanitizeUser,
  signAuthToken,
} from "../middleware/auth.js";
import { sendPasswordResetOtpEmail, sendWelcomeEmail } from "../services/emailService.js";
import { evaluatePromoCode, getClassPrice } from "../services/pricingService.js";
import { personNameSchema, strongPasswordSchema } from "../utils/validation.js";

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many failed sign-in attempts. Please wait 15 minutes." },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many account creation attempts. Please try again later." },
});

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many OTP requests. Please try again later." },
});

function normalizePhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return digits;
}

function hashOtp(otp) {
  return crypto
    .createHmac("sha256", env.jwtSecret)
    .update(String(otp).trim())
    .digest("hex");
}

async function findUserByIdentifier(identifier) {
  const raw = String(identifier || "").trim();
  const db = getDb();
  if (raw.includes("@")) {
    return db.get("SELECT * FROM users WHERE LOWER(email) = ?", [raw.toLowerCase()]);
  }
  const normalizedPhone = normalizePhone(raw);
  if (normalizedPhone) {
    const byPhone = await db.get("SELECT * FROM users WHERE phone = ?", [normalizedPhone]);
    if (byPhone) return byPhone;
  }
  return db.get("SELECT * FROM users WHERE LOWER(email) = ?", [raw.toLowerCase()]);
}

const registerSchema = z.object({
  full_name: personNameSchema,
  email: z.string().trim().email("Please enter a valid email address").max(254).toLowerCase(),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((v) => normalizePhone(v))
    .refine((v) => !v || (v.length >= 10 && v.length <= 15), {
      message: "Phone number must be 10 to 15 digits",
    }),
  password: strongPasswordSchema,
  target_class: z.enum(VALID_CLASSES, { message: "Please select a class from 5th to 12th" }),
  medium: z.enum(["English", "Hindi"]).optional().default("English"),
  heard_from: z.enum(MARKETING_SOURCES).optional().default("Other"),
  referral_code: z.string().trim().max(40).optional().nullable(),
  defer_onboarding: z.boolean().optional().default(false),
});

router.post("/register", registerLimiter, async (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const db = getDb();

    const existingEmail = await db.get("SELECT id FROM users WHERE LOWER(email) = ?", [parsed.email]);
    if (existingEmail) {
      return res.status(409).json({ error: "An account with this email already exists" });
    }

    if (parsed.phone) {
      const existingPhone = await db.get("SELECT id FROM users WHERE phone = ?", [parsed.phone]);
      if (existingPhone) {
        return res.status(409).json({ error: "An account with this phone number already exists" });
      }
    }

    const normalizedReferral = parsed.referral_code ? parsed.referral_code.toUpperCase() : null;
    if (normalizedReferral) {
      const priceInfo = await getClassPrice(parsed.target_class);
      const promoCheck = await evaluatePromoCode({
        code: normalizedReferral,
        className: parsed.target_class,
        baseAmount: priceInfo.price_inr,
      });
      if (!promoCheck.valid && req.body?.strict_promo) {
        return res.status(400).json({ error: promoCheck.error });
      }
    }

    const now = new Date().toISOString();
    const passwordHash = bcrypt.hashSync(parsed.password, 10);
    const onboardingDone = parsed.defer_onboarding ? 0 : 1;

    const inserted = await db.get(
      `INSERT INTO users (full_name, email, phone, password_hash, role, target_class, medium, heard_from, referral_code_used, onboarding_completed, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'student', ?, ?, ?, ?, ?, 1, ?, ?)
       RETURNING id`,
      [
        parsed.full_name,
        parsed.email,
        parsed.phone || null,
        passwordHash,
        parsed.target_class,
        parsed.medium,
        parsed.heard_from,
        normalizedReferral,
        onboardingDone,
        now,
        now,
      ]
    );

    const user = await db.get("SELECT * FROM users WHERE id = ?", [inserted.id]);
    const token = signAuthToken(user);

    await sendWelcomeEmail({
      to: user.email,
      fullName: user.full_name,
      targetClass: user.target_class,
    });

    return res.status(201).json({
      token,
      user: sanitizeUser(user),
      enrollments: [],
    });
  } catch (err) {
    return next(err);
  }
});

const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Email or phone is required")
    .max(254)
    .refine((value) => !/[\u0000-\u001F\u007F]/.test(value), "Email or phone contains invalid characters"),
  password: z.string().min(1, "Password is required"),
});

router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const body = {
      identifier: req.body?.identifier || req.body?.email || req.body?.phone || "",
      password: req.body?.password || "",
    };
    const parsed = loginSchema.parse(body);

    const user = await findUserByIdentifier(parsed.identifier);
    if (!user || !bcrypt.compareSync(parsed.password, user.password_hash)) {
      return res.status(401).json({ error: "Invalid email/phone or password" });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: "Account is deactivated. Contact support@studynotes.space" });
    }

    const token = signAuthToken(user);
    const enrollments = await getUserEnrollments(user.id);

    return res.json({
      token,
      user: sanitizeUser(user),
      enrollments,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/me", authenticate, async (req, res, next) => {
  try {
    const enrollments = await getUserEnrollments(req.user.id);
    res.json({
      user: sanitizeUser(req.user),
      enrollments,
    });
  } catch (err) {
    next(err);
  }
});

const onboardingSchema = z.object({
  full_name: personNameSchema,
  target_class: z.enum(VALID_CLASSES),
  medium: z.enum(["English", "Hindi"]).optional(),
  heard_from: z.enum(MARKETING_SOURCES),
  referral_code: z.string().trim().max(40).optional().nullable(),
});

router.post("/complete-onboarding", authenticate, async (req, res, next) => {
  try {
    const parsed = onboardingSchema.parse(req.body);
    const now = new Date().toISOString();
    const normalizedRef = parsed.referral_code ? parsed.referral_code.toUpperCase() : null;
    const db = getDb();

    await db.run(
      `UPDATE users
       SET full_name = ?, target_class = ?, medium = ?, heard_from = ?, referral_code_used = ?, onboarding_completed = 1, updated_at = ?
       WHERE id = ?`,
      [
        parsed.full_name,
        parsed.target_class,
        parsed.medium ?? req.user.medium ?? "English",
        parsed.heard_from,
        normalizedRef ?? req.user.referral_code_used ?? null,
        now,
        req.user.id,
      ]
    );

    const updated = await db.get("SELECT * FROM users WHERE id = ?", [req.user.id]);
    return res.json({
      user: sanitizeUser(updated),
      enrollments: await getUserEnrollments(updated.id),
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/forgot-password", otpLimiter, async (req, res, next) => {
  try {
    const identifier = String(req.body?.identifier || req.body?.email || "").trim();
    if (!identifier) {
      return res.status(400).json({ error: "Please enter your registered email or phone number" });
    }

    const user = await findUserByIdentifier(identifier);
    if (!user) {
      return res.json({
        message: "If an account exists for those details, a 6-digit OTP has been sent to the registered email.",
      });
    }

    const db = getDb();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
    const otp = String(crypto.randomInt(100000, 999999));

    await db.run(
      "UPDATE password_reset_otps SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
      [now.toISOString(), user.id]
    );

    await db.run(
      `INSERT INTO password_reset_otps (user_id, otp_hash, channel, expires_at, attempts, created_at)
       VALUES (?, ?, 'email', ?, 0, ?)`,
      [user.id, hashOtp(otp), expiresAt, now.toISOString()]
    );

    const emailRes = await sendPasswordResetOtpEmail({
      to: user.email,
      fullName: user.full_name,
      otp,
    });

    const maskedEmail = user.email.replace(
      /^(.)(.*)(@.*)$/,
      (_, a, b, c) => `${a}${"*".repeat(Math.min(5, b.length))}${c}`
    );

    const payload = {
      message: `A 6-digit password reset OTP has been sent to ${maskedEmail}. Valid for 10 minutes.`,
      masked_email: maskedEmail,
    };

    if (!env.isProd && !env.smtpHost && emailRes.mode === "dev_log") {
      payload.dev_preview_otp = otp;
    }

    return res.json(payload);
  } catch (err) {
    return next(err);
  }
});

const resetPasswordSchema = z.object({
  identifier: z.string().trim().min(3, "Email or phone is required"),
  otp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit OTP"),
  new_password: strongPasswordSchema,
});

router.post("/reset-password", otpLimiter, async (req, res, next) => {
  try {
    const parsed = resetPasswordSchema.parse({
      identifier: req.body?.identifier || req.body?.email || "",
      otp: req.body?.otp || "",
      new_password: req.body?.new_password || "",
    });

    const user = await findUserByIdentifier(parsed.identifier);
    if (!user) {
      return res.status(400).json({ error: "Invalid OTP or account details" });
    }

    const db = getDb();
    const record = await db.get(
      `SELECT * FROM password_reset_otps
       WHERE user_id = ? AND used_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [user.id]
    );

    if (!record) {
      return res.status(400).json({ error: "No active OTP found. Please request a new OTP." });
    }

    if (record.attempts >= 5) {
      return res.status(400).json({ error: "Too many wrong OTP attempts. Please request a new OTP." });
    }

    if (new Date(record.expires_at).getTime() <= Date.now()) {
      return res.status(400).json({ error: "OTP has expired. Please request a new OTP." });
    }

    const candidateHash = Buffer.from(hashOtp(parsed.otp), "utf8");
    const storedHash = Buffer.from(record.otp_hash, "utf8");
    const matches =
      candidateHash.length === storedHash.length &&
      crypto.timingSafeEqual(candidateHash, storedHash);

    if (!matches) {
      await db.run("UPDATE password_reset_otps SET attempts = attempts + 1 WHERE id = ?", [record.id]);
      return res.status(400).json({ error: "Incorrect OTP. Please double check and try again." });
    }

    const now = new Date().toISOString();
    const newPasswordHash = bcrypt.hashSync(parsed.new_password, 10);

    await db.run("UPDATE password_reset_otps SET used_at = ? WHERE id = ?", [now, record.id]);
    await db.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [
      newPasswordHash,
      now,
      user.id,
    ]);

    return res.json({
      message: "Password reset successfully! You can now sign in with your new password.",
    });
  } catch (err) {
    return next(err);
  }
});

export default router;

