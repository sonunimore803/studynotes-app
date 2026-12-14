import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { getDb } from "../db/connection.js";

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      email: user.email,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn, algorithm: "HS256" }
  );
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    target_class: row.target_class,
    medium: row.medium || "English",
    heard_from: row.heard_from,
    referral_code_used: row.referral_code_used,
    onboarding_completed: Boolean(row.onboarding_completed),
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
  };
}

export async function getEnrollmentStatus(userId, className) {
  const db = getDb();
  const enrollment = await db.get(
    `SELECT id, user_id, class_name, order_id, purchased_at, expires_at, is_revoked
     FROM enrollments
     WHERE user_id = ? AND class_name = ?`,
    [userId, className]
  );

  if (!enrollment || enrollment.is_revoked) {
    return {
      hasEnrollment: false,
      isActive: false,
      isExpired: false,
      remainingDays: 0,
      purchasedAt: null,
      expiresAt: null,
    };
  }

  const nowMs = Date.now();
  const expiresMs = new Date(enrollment.expires_at).getTime();
  const diffMs = expiresMs - nowMs;
  const isActive = diffMs > 0;
  const remainingDays = isActive ? Math.max(1, Math.ceil(diffMs / 86400000)) : 0;

  return {
    hasEnrollment: true,
    isActive,
    isExpired: !isActive,
    remainingDays,
    purchasedAt: enrollment.purchased_at,
    expiresAt: enrollment.expires_at,
  };
}

export async function getUserEnrollments(userId) {
  const db = getDb();
  const rows = await db.all(
    `SELECT id, class_name, order_id, purchased_at, expires_at, is_revoked
     FROM enrollments
     WHERE user_id = ? AND is_revoked = 0
     ORDER BY purchased_at DESC`,
    [userId]
  );

  const nowMs = Date.now();
  return rows.map((row) => {
    const expiresMs = new Date(row.expires_at).getTime();
    const diffMs = expiresMs - nowMs;
    const isActive = diffMs > 0;
    return {
      id: row.id,
      class_name: row.class_name,
      order_id: row.order_id,
      purchased_at: row.purchased_at,
      expires_at: row.expires_at,
      is_active: isActive,
      is_expired: !isActive,
      remaining_days: isActive ? Math.max(1, Math.ceil(diffMs / 86400000)) : 0,
    };
  });
}

export async function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] });
    const user = await getDb().get("SELECT * FROM users WHERE id = ?", [decoded.sub]);

    if (!user || !user.is_active) {
      return res.status(401).json({ error: "Account not found or disabled" });
    }
    if (decoded.role !== user.role) {
      return res.status(401).json({ error: "Session role has changed. Please sign in again." });
    }
    if (decoded.role !== "admin" && decoded.role !== "student") {
      return res.status(401).json({ error: "Invalid session role" });
    }

    req.user = user;
    req.auth = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired session token" });
  }
}

export function requireAdmin(req, res, next) {
  if (req.auth?.role !== "admin" || req.user?.role !== "admin") {
    return res.status(403).json({ error: "Admin privileges required" });
  }
  return next();
}

export async function ensureClassAccess(user, className) {
  if (user.role === "admin") {
    return { ok: true };
  }
  const status = await getEnrollmentStatus(user.id, className);
  if (status.isActive) {
    return { ok: true, status };
  }
  if (status.isExpired) {
    return {
      ok: false,
      code: "SUBSCRIPTION_EXPIRED",
      message: `Your 365-day access for Class ${className} has expired. Please renew to regain instant access.`,
      expiresAt: status.expiresAt,
    };
  }
  return {
    ok: false,
    code: "CLASS_LOCKED",
    message: `Unlock Class ${className} to access Chapter Notes, Important Board Questions, and Mock Tests.`,
  };
}
