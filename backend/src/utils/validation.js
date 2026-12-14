import { z } from "zod";

export function sanitizePlainText(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isStrongPassword(value) {
  return (
    typeof value === "string" &&
    value.length >= 12 &&
    value.length <= 100 &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /[0-9]/.test(value) &&
    /[^A-Za-z0-9]/.test(value)
  );
}

export const personNameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(100, "Name must be at most 100 characters")
  .refine((value) => !/[<>]/.test(value), "Name contains invalid characters")
  .transform((value) => sanitizePlainText(value));

export const strongPasswordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters")
  .max(100, "Password must be at most 100 characters")
  .regex(/[a-z]/, "Password must include a lowercase letter")
  .regex(/[A-Z]/, "Password must include an uppercase letter")
  .regex(/[0-9]/, "Password must include a number")
  .regex(/[^A-Za-z0-9]/, "Password must include a symbol");
