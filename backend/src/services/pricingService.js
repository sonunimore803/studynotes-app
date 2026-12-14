import { getDb } from "../db/connection.js";
import { VALID_CLASSES } from "../db/schema.js";

export async function getAppSettingsMap() {
  const db = getDb();
  const rows = await db.all("SELECT key, value FROM app_settings");
  const map = {
    brand_name: "StudyNotes",
    domain: "studynotes.space",
    academic_session: "SESSION 2026-27",
    default_class_price: "49",
    validity_days: "365",
    support_phone: "+91 98765 43210",
    support_whatsapp: "919876543210",
    support_email: "support@studynotes.space",
    support_hours: "Mon–Sat, 9:00 AM – 8:00 PM IST",
    hero_tagline: "Board-Ready Notes & High-Yield Questions for Classes 5th to 12th",
  };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

export async function getClassPricingCatalog() {
  const db = getDb();
  const settings = await getAppSettingsMap();
  const defaultPrice = Math.max(0, Number(settings.default_class_price || 49));
  const defaultValidity = Math.max(1, Number(settings.validity_days || 365));

  const [rows, noteCounts, testCounts] = await Promise.all([
    db.all("SELECT * FROM class_pricing"),
    db.all("SELECT class_name, COUNT(*) AS cnt FROM notes WHERE is_published = 1 GROUP BY class_name"),
    db.all("SELECT class_name, COUNT(*) AS cnt FROM tests WHERE is_published = 1 GROUP BY class_name"),
  ]);

  const byClass = new Map(rows.map((r) => [r.class_name, r]));
  const noteCountMap = new Map(noteCounts.map((r) => [r.class_name, Number(r.cnt)]));
  const testCountMap = new Map(testCounts.map((r) => [r.class_name, Number(r.cnt)]));

  return VALID_CLASSES.map((cls) => {
    const row = byClass.get(cls);
    const effectivePrice =
      row && row.custom_price_inr !== null && row.custom_price_inr !== undefined
        ? Number(row.custom_price_inr)
        : defaultPrice;

    return {
      class_name: cls,
      label: `Class ${cls}`,
      price_inr: effectivePrice,
      custom_price_inr: row?.custom_price_inr ?? null,
      default_price_inr: defaultPrice,
      validity_days: row?.validity_days || defaultValidity,
      description:
        row?.description ||
        `All Subjects Chapter Notes, Important Board Questions & Mock Tests for Class ${cls}`,
      is_active: row ? Boolean(row.is_active) : true,
      notes_count: noteCountMap.get(cls) || 0,
      tests_count: testCountMap.get(cls) || 0,
    };
  });
}

export async function getClassPrice(className) {
  const catalog = await getClassPricingCatalog();
  const found = catalog.find((c) => c.class_name === className);
  if (!found) {
    throw Object.assign(new Error(`Invalid class: ${className}`), { statusCode: 400 });
  }
  return found;
}

export async function evaluatePromoCode({ code, className, baseAmount }) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) {
    return {
      valid: false,
      error: "Please enter an offer or referral code",
      baseAmount,
      discountAmount: 0,
      finalAmount: baseAmount,
    };
  }

  const db = getDb();
  const promo = await db.get("SELECT * FROM promo_codes WHERE UPPER(code) = ?", [normalized]);

  if (!promo || !promo.is_active) {
    return {
      valid: false,
      error: "Offer / referral code is invalid or inactive",
      baseAmount,
      discountAmount: 0,
      finalAmount: baseAmount,
    };
  }

  if (promo.expires_at && new Date(promo.expires_at).getTime() <= Date.now()) {
    return {
      valid: false,
      error: "This offer code has expired",
      baseAmount,
      discountAmount: 0,
      finalAmount: baseAmount,
    };
  }

  if (promo.max_uses !== null && promo.max_uses !== undefined && promo.used_count >= promo.max_uses) {
    return {
      valid: false,
      error: "This offer code has reached its maximum usage limit",
      baseAmount,
      discountAmount: 0,
      finalAmount: baseAmount,
    };
  }

  if (promo.applicable_class && className && promo.applicable_class !== className) {
    return {
      valid: false,
      error: `This code is only valid for Class ${promo.applicable_class}`,
      baseAmount,
      discountAmount: 0,
      finalAmount: baseAmount,
    };
  }

  let discountAmount = 0;
  if (promo.discount_type === "percent") {
    discountAmount = Math.round((baseAmount * promo.discount_value) / 100);
  } else {
    discountAmount = Number(promo.discount_value);
  }
  discountAmount = Math.max(0, Math.min(baseAmount, discountAmount));
  const finalAmount = Math.max(0, baseAmount - discountAmount);

  return {
    valid: true,
    promo: {
      id: promo.id,
      code: promo.code,
      description: promo.description,
      discount_type: promo.discount_type,
      discount_value: promo.discount_value,
    },
    baseAmount,
    discountAmount,
    finalAmount,
  };
}
