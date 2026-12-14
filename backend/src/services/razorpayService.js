import crypto from "node:crypto";
import { env } from "../config/env.js";

export function isRazorpayConfigured() {
  return Boolean(env.razorpayKeyId && env.razorpayKeySecret);
}

export async function createGatewayOrder({ amountInr, receipt, notes = {} }) {
  const amountPaise = Math.max(1, Math.round(Number(amountInr) * 100));

  if (!isRazorpayConfigured()) {
    const simId = `order_sim_${crypto.randomBytes(8).toString("hex")}`;
    return {
      mode: "sandbox",
      keyId: "rzp_test_studynotes_sandbox",
      orderId: simId,
      amountPaise,
      currency: "INR",
    };
  }

  const authHeader = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString("base64");
  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt,
      notes,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Razorpay order creation failed (${response.status}): ${errText}`);
  }

  const data = await response.json();
  return {
    mode: "razorpay",
    keyId: env.razorpayKeyId,
    orderId: data.id,
    amountPaise: data.amount,
    currency: data.currency || "INR",
  };
}

export function verifyPaymentSignature({ orderId, paymentId, signature }) {
  if (!isRazorpayConfigured()) {
    return false;
  }
  const payload = `${orderId}|${paymentId}`;
  const expected = crypto
    .createHmac("sha256", env.razorpayKeySecret)
    .update(payload)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(signature || ""), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyWebhookSignature({ rawBody, signature }) {
  if (!env.razorpayWebhookSecret || !signature) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", env.razorpayWebhookSecret)
    .update(rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(signature || ""), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
