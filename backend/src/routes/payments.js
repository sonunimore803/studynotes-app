import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { getDb, withTransaction } from "../db/connection.js";
import { VALID_CLASSES } from "../db/schema.js";
import { authenticate, getUserEnrollments } from "../middleware/auth.js";
import { sendPurchaseConfirmationEmail } from "../services/emailService.js";
import { evaluatePromoCode, getClassPrice } from "../services/pricingService.js";
import {
  createGatewayOrder,
  isRazorpayConfigured,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from "../services/razorpayService.js";

const router = Router();

async function fulfillPaidOrder({ orderId, paymentId, signature, gateway }) {
  const orderPre = await getDb().get("SELECT class_name FROM orders WHERE id = ?", [orderId]);
  if (!orderPre) {
    throw Object.assign(new Error("Order not found"), { statusCode: 404 });
  }
  const priceInfo = await getClassPrice(orderPre.class_name);
  const validityDays = priceInfo.validity_days || 365;

  return withTransaction(async (db) => {
    const order = await db.get("SELECT * FROM orders WHERE id = ?", [orderId]);
    if (!order) {
      throw Object.assign(new Error("Order not found"), { statusCode: 404 });
    }

    const now = new Date();
    const nowIso = now.toISOString();

    if (order.status !== "paid") {
      await db.run(
        `UPDATE orders
         SET status = 'paid',
             razorpay_payment_id = ?,
             razorpay_signature = ?,
             gateway = ?,
             paid_at = ?
         WHERE id = ?`,
        [
          paymentId || order.razorpay_payment_id || null,
          signature || order.razorpay_signature || null,
          gateway || order.gateway,
          nowIso,
          order.id,
        ]
      );

      if (order.promo_code) {
        await db.run("UPDATE promo_codes SET used_count = used_count + 1 WHERE UPPER(code) = ?", [
          order.promo_code.toUpperCase(),
        ]);

        const uRow = await db.get("SELECT referral_code_used FROM users WHERE id = ?", [order.user_id]);
        if (uRow && !uRow.referral_code_used) {
          await db.run("UPDATE users SET referral_code_used = ? WHERE id = ?", [
            order.promo_code.toUpperCase(),
            order.user_id,
          ]);
        }
      }
    }

    const existingEnrollment = await db.get(
      "SELECT * FROM enrollments WHERE user_id = ? AND class_name = ?",
      [order.user_id, order.class_name]
    );

    const nowMs = now.getTime();
    const existingExpMs = existingEnrollment ? new Date(existingEnrollment.expires_at).getTime() : 0;
    const baseMs =
      existingEnrollment && !existingEnrollment.is_revoked && existingExpMs > nowMs
        ? existingExpMs
        : nowMs;
    const expiresAt = new Date(baseMs + validityDays * 86400000).toISOString();

    if (existingEnrollment) {
      await db.run(
        `UPDATE enrollments
         SET order_id = ?, purchased_at = ?, expires_at = ?, is_revoked = 0
         WHERE id = ?`,
        [order.id, nowIso, expiresAt, existingEnrollment.id]
      );
    } else {
      await db.run(
        `INSERT INTO enrollments (user_id, class_name, order_id, purchased_at, expires_at, is_revoked, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
        [order.user_id, order.class_name, order.id, nowIso, expiresAt, nowIso]
      );
    }

    const updatedOrder = await db.get("SELECT * FROM orders WHERE id = ?", [order.id]);
    const updatedEnrollment = await db.get(
      "SELECT * FROM enrollments WHERE user_id = ? AND class_name = ?",
      [order.user_id, order.class_name]
    );
    const user = await db.get("SELECT * FROM users WHERE id = ?", [order.user_id]);

    return { order: updatedOrder, enrollment: updatedEnrollment, user };
  });
}

// Razorpay server-to-server webhook
router.post("/webhook", async (req, res) => {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : JSON.stringify(req.body);

    if (env.razorpayWebhookSecret) {
      const valid = verifyWebhookSignature({ rawBody, signature });
      if (!valid) {
        return res.status(400).json({ error: "Invalid webhook signature" });
      }
    } else if (env.isProd) {
      return res.status(503).json({ error: "Razorpay webhook secret not configured" });
    }

    const payload = Buffer.isBuffer(req.body) ? JSON.parse(rawBody) : req.body;
    const event = payload?.event;

    if (event === "payment.captured" || event === "order.paid") {
      const paymentEntity = payload?.payload?.payment?.entity;
      const rzpOrderId = paymentEntity?.order_id || payload?.payload?.order?.entity?.id;
      const rzpPaymentId = paymentEntity?.id || null;

      if (rzpOrderId) {
        const orderRow = await getDb().get("SELECT id FROM orders WHERE razorpay_order_id = ?", [
          rzpOrderId,
        ]);

        if (orderRow) {
          const fulfilled = await fulfillPaidOrder({
            orderId: orderRow.id,
            paymentId: rzpPaymentId,
            signature: signature || null,
            gateway: "razorpay_webhook",
          });

          await sendPurchaseConfirmationEmail({
            to: fulfilled.user.email,
            fullName: fulfilled.user.full_name,
            className: fulfilled.order.class_name,
            amountInr: fulfilled.order.final_amount_inr,
            orderId: fulfilled.order.razorpay_order_id || String(fulfilled.order.id),
            paymentId: fulfilled.order.razorpay_payment_id,
            expiresAt: fulfilled.enrollment.expires_at,
          });
        }
      }
    }

    return res.json({ status: "ok" });
  } catch (err) {
    console.error("[Webhook Error]", err);
    return res.status(500).json({ error: "Webhook processing failed" });
  }
});

const createOrderSchema = z.object({
  class_name: z.enum(VALID_CLASSES, { message: "Select a valid class (5th to 12th)" }),
  promo_code: z.string().trim().max(40).optional().nullable(),
});

router.post("/create-order", authenticate, async (req, res, next) => {
  try {
    const parsed = createOrderSchema.parse(req.body);
    const db = getDb();
    const priceInfo = await getClassPrice(parsed.class_name);

    const baseAmount = priceInfo.price_inr;
    let discountAmount = 0;
    let finalAmount = baseAmount;
    let appliedPromoCode = null;

    if (parsed.promo_code) {
      const promoEval = await evaluatePromoCode({
        code: parsed.promo_code,
        className: parsed.class_name,
        baseAmount,
      });
      if (!promoEval.valid) {
        return res.status(400).json({ error: promoEval.error });
      }
      discountAmount = promoEval.discountAmount;
      finalAmount = promoEval.finalAmount;
      appliedPromoCode = promoEval.promo.code;
    }

    const nowIso = new Date().toISOString();

    if (finalAmount <= 0) {
      const freeOrderId = `order_free_${crypto.randomBytes(6).toString("hex")}`;
      const freePayId = `pay_free_${crypto.randomBytes(6).toString("hex")}`;

      const inserted = await db.get(
        `INSERT INTO orders (user_id, class_name, base_amount_inr, discount_amount_inr, final_amount_inr, promo_code, gateway, razorpay_order_id, razorpay_payment_id, status, created_at)
         VALUES (?, ?, ?, ?, 0, ?, 'promo_free', ?, ?, 'created', ?)
         RETURNING id`,
        [
          req.user.id,
          parsed.class_name,
          baseAmount,
          discountAmount,
          appliedPromoCode,
          freeOrderId,
          freePayId,
          nowIso,
        ]
      );

      const fulfilled = await fulfillPaidOrder({
        orderId: inserted.id,
        paymentId: freePayId,
        gateway: "promo_free",
      });

      await sendPurchaseConfirmationEmail({
        to: fulfilled.user.email,
        fullName: fulfilled.user.full_name,
        className: parsed.class_name,
        amountInr: 0,
        orderId: freeOrderId,
        paymentId: freePayId,
        expiresAt: fulfilled.enrollment.expires_at,
      });

      return res.json({
        unlocked_immediately: true,
        order: fulfilled.order,
        enrollment: fulfilled.enrollment,
        enrollments: await getUserEnrollments(req.user.id),
      });
    }

    const receipt = `SN-${req.user.id}-${parsed.class_name}-${Date.now()}`;
    const gwOrder = await createGatewayOrder({
      amountInr: finalAmount,
      receipt,
      notes: {
        user_id: String(req.user.id),
        class_name: parsed.class_name,
        email: req.user.email,
        promo_code: appliedPromoCode || "",
      },
    });

    const inserted = await db.get(
      `INSERT INTO orders (user_id, class_name, base_amount_inr, discount_amount_inr, final_amount_inr, promo_code, gateway, razorpay_order_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'created', ?)
       RETURNING id`,
      [
        req.user.id,
        parsed.class_name,
        baseAmount,
        discountAmount,
        finalAmount,
        appliedPromoCode,
        gwOrder.mode,
        gwOrder.orderId,
        nowIso,
      ]
    );

    return res.json({
      unlocked_immediately: false,
      mode: gwOrder.mode,
      key_id: gwOrder.keyId,
      local_order_id: inserted.id,
      razorpay_order_id: gwOrder.orderId,
      amount_inr: finalAmount,
      base_amount_inr: baseAmount,
      discount_amount_inr: discountAmount,
      promo_code: appliedPromoCode,
      amount_paise: gwOrder.amountPaise,
      currency: gwOrder.currency,
      class_name: parsed.class_name,
      validity_days: priceInfo.validity_days,
      prefill: {
        name: req.user.full_name,
        email: req.user.email,
        contact: req.user.phone || "",
      },
    });
  } catch (err) {
    return next(err);
  }
});

const verifySchema = z.object({
  razorpay_order_id: z.string().trim().min(4),
  razorpay_payment_id: z.string().trim().min(4).optional(),
  razorpay_signature: z.string().trim().optional(),
  sandbox_method: z.string().trim().optional(),
});

router.post("/verify", authenticate, async (req, res, next) => {
  try {
    const parsed = verifySchema.parse(req.body);
    const db = getDb();

    const order = await db.get(
      "SELECT * FROM orders WHERE razorpay_order_id = ? AND user_id = ?",
      [parsed.razorpay_order_id, req.user.id]
    );

    if (!order) {
      return res.status(404).json({ error: "Order not found for this account" });
    }

    if (order.status === "paid") {
      return res.json({
        message: "Class already unlocked",
        order,
        enrollments: await getUserEnrollments(req.user.id),
      });
    }

    if (order.gateway === "razorpay" && isRazorpayConfigured()) {
      const valid = verifyPaymentSignature({
        orderId: parsed.razorpay_order_id,
        paymentId: parsed.razorpay_payment_id,
        signature: parsed.razorpay_signature,
      });
      if (!valid) {
        return res.status(400).json({ error: "Razorpay payment signature verification failed" });
      }
    } else if (order.gateway === "sandbox") {
      if (env.isProd) {
        return res.status(503).json({
          error: "Razorpay live keys must be configured in production before accepting payments.",
        });
      }
    } else {
      return res.status(400).json({ error: "Unsupported payment verification state" });
    }

    const paymentId =
      parsed.razorpay_payment_id || `pay_sim_${crypto.randomBytes(6).toString("hex")}`;

    const fulfilled = await fulfillPaidOrder({
      orderId: order.id,
      paymentId,
      signature: parsed.razorpay_signature || "sandbox_verified",
      gateway: order.gateway,
    });

    await sendPurchaseConfirmationEmail({
      to: fulfilled.user.email,
      fullName: fulfilled.user.full_name,
      className: fulfilled.order.class_name,
      amountInr: fulfilled.order.final_amount_inr,
      orderId: fulfilled.order.razorpay_order_id || String(fulfilled.order.id),
      paymentId: fulfilled.order.razorpay_payment_id,
      expiresAt: fulfilled.enrollment.expires_at,
    });

    return res.json({
      message: `Class ${fulfilled.order.class_name} unlocked for 365 days!`,
      order: fulfilled.order,
      enrollment: fulfilled.enrollment,
      enrollments: await getUserEnrollments(req.user.id),
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/my-orders", authenticate, async (req, res, next) => {
  try {
    const orders = await getDb().all(
      `SELECT id, class_name, base_amount_inr, discount_amount_inr, final_amount_inr, promo_code,
              gateway, razorpay_order_id, razorpay_payment_id, status, paid_at, created_at
       FROM orders
       WHERE user_id = ?
       ORDER BY id DESC`,
      [req.user.id]
    );
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

export default router;
