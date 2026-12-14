import { Router } from "express";
import { getDb } from "../db/connection.js";
import { MARKETING_SOURCES, VALID_CLASSES } from "../db/schema.js";
import { isRazorpayConfigured } from "../services/razorpayService.js";
import {
  evaluatePromoCode,
  getAppSettingsMap,
  getClassPrice,
  getClassPricingCatalog,
} from "../services/pricingService.js";

const router = Router();

router.get("/settings", async (req, res, next) => {
  try {
    const settings = await getAppSettingsMap();
    res.json({
      brand_name: settings.brand_name,
      domain: settings.domain,
      academic_session: settings.academic_session,
      default_class_price: Number(settings.default_class_price || 49),
      validity_days: Number(settings.validity_days || 365),
      support_phone: settings.support_phone,
      support_whatsapp: settings.support_whatsapp,
      support_email: settings.support_email,
      support_hours: settings.support_hours,
      hero_tagline: settings.hero_tagline,
      razorpay_configured: isRazorpayConfigured(),
      valid_classes: VALID_CLASSES,
      marketing_sources: MARKETING_SOURCES,
    });
  } catch (err) {
    next(err);
  }
});

router.get("/classes", async (req, res, next) => {
  try {
    const db = getDb();
    const [catalog, subjectsByClassRows] = await Promise.all([
      getClassPricingCatalog(),
      db.all(
        `SELECT class_name, subject,
                SUM(CASE WHEN content_type = 'chapter_notes' THEN 1 ELSE 0 END) AS notes_count,
                SUM(CASE WHEN content_type = 'board_questions' THEN 1 ELSE 0 END) AS board_questions_count,
                SUM(CASE WHEN is_free_sample = 1 THEN 1 ELSE 0 END) AS free_samples_count
         FROM notes
         WHERE is_published = 1
         GROUP BY class_name, subject`
      ),
    ]);

    const subjectsMap = new Map();
    for (const row of subjectsByClassRows) {
      if (!subjectsMap.has(row.class_name)) subjectsMap.set(row.class_name, []);
      subjectsMap.get(row.class_name).push({
        subject: row.subject,
        notes_count: Number(row.notes_count),
        board_questions_count: Number(row.board_questions_count),
        free_samples_count: Number(row.free_samples_count),
      });
    }

    const enriched = catalog.map((cls) => ({
      ...cls,
      subjects: subjectsMap.get(cls.class_name) || [],
    }));

    res.json({ classes: enriched });
  } catch (err) {
    next(err);
  }
});

router.post("/validate-promo", async (req, res, next) => {
  try {
    const { code, class_name } = req.body || {};
    const targetClass = VALID_CLASSES.includes(class_name) ? class_name : "10th";
    const priceInfo = await getClassPrice(targetClass);
    const result = await evaluatePromoCode({
      code,
      className: targetClass,
      baseAmount: priceInfo.price_inr,
    });
    if (!result.valid) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

export default router;
