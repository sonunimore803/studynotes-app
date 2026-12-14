import nodemailer from "nodemailer";
import { env } from "../config/env.js";
import { getDb } from "../db/connection.js";

async function getSetting(key, fallback) {
  try {
    const row = await getDb().get("SELECT value FROM app_settings WHERE key = ?", [key]);
    return row?.value || fallback;
  } catch {
    return fallback;
  }
}

function buildEmailLayout({ title, preheader, bodyHtml, supportEmail, sessionLabel }) {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background:#0B0A08;color:#F5F3EF;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0B0A08;padding:32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#171512;border:1px solid rgba(212,175,55,0.3);border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px;border-bottom:1px solid rgba(212,175,55,0.2);background:#12110E;">
              <div style="font-size:20px;font-weight:800;letter-spacing:0.5px;color:#E6C25A;">StudyNotes</div>
              <div style="font-size:11px;letter-spacing:2px;color:#A8A29E;margin-top:4px;">STUDYN0TES.SPACE • ${sessionLabel}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;color:#F5F3EF;font-size:15px;line-height:1.65;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;border-top:1px solid rgba(212,175,55,0.18);background:#12110E;color:#A8A29E;font-size:12px;line-height:1.5;">
              Need help? Reply to <a href="mailto:${supportEmail}" style="color:#E6C25A;text-decoration:none;">${supportEmail}</a> or visit <a href="${env.appUrl}" style="color:#E6C25A;text-decoration:none;">${env.appUrl}</a>.<br/>
              © ${new Date().getFullYear()} StudyNotes (${env.appUrl}). All rights reserved.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.replace("STUDYN0TES.SPACE", "STUDYNOTES.SPACE");
}

function getTransporter() {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    return null;
  }
  return nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass,
    },
  });
}

async function logEmail({ to, subject, templateName, status, previewText }) {
  try {
    await getDb().run(
      `INSERT INTO email_logs (recipient_email, subject, template_name, status, preview_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [to, subject, templateName, status, previewText || "", new Date().toISOString()]
    );
  } catch {
    // ignore logging failure
  }
}

export async function sendTransactionalEmail({ to, subject, templateName, html, text }) {
  const transporter = getTransporter();
  const supportEmail = await getSetting("support_email", env.supportEmail);
  const fromHeader = env.emailFrom || `StudyNotes <${supportEmail}>`;

  if (!transporter) {
    await logEmail({ to, subject, templateName, status: "logged_dev", previewText: text });
    return { sent: false, mode: "dev_log" };
  }

  try {
    await transporter.sendMail({
      from: fromHeader,
      replyTo: supportEmail,
      to,
      subject,
      text,
      html,
    });
    await logEmail({ to, subject, templateName, status: "sent", previewText: text });
    return { sent: true, mode: "smtp" };
  } catch (err) {
    await logEmail({ to, subject, templateName, status: `failed:${err.message}`, previewText: text });
    return { sent: false, mode: "error", error: err.message };
  }
}

export async function sendWelcomeEmail({ to, fullName, targetClass }) {
  const supportEmail = await getSetting("support_email", env.supportEmail);
  const sessionLabel = await getSetting("academic_session", "SESSION 2026-27");
  const subject = `Welcome to StudyNotes — Class ${targetClass} Portal Ready`;
  const text = `Hi ${fullName}, welcome to StudyNotes (${env.appUrl}). Your target class is Class ${targetClass}. Unlock all subjects & important board questions for 365 days from your student portal.`;
  const html = buildEmailLayout({
    title: subject,
    preheader: `Your StudyNotes account for Class ${targetClass} is active.`,
    supportEmail,
    sessionLabel,
    bodyHtml: `
      <h2 style="margin:0 0 12px;color:#E6C25A;font-size:20px;">Welcome, ${fullName}!</h2>
      <p style="margin:0 0 14px;">Your <strong>StudyNotes</strong> student account is now active for <strong>Class ${targetClass}</strong>.</p>
      <p style="margin:0 0 18px;color:#A8A29E;">Access curated chapter notes, high-yield board questions, and instant-grading mock tests anytime on web or mobile PWA.</p>
      <a href="${env.appUrl}/portal" style="display:inline-block;background:linear-gradient(135deg,#E6C25A,#D4AF37);color:#0B0A08;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px;">Open My Portal</a>
    `,
  });
  return sendTransactionalEmail({ to, subject, templateName: "welcome", html, text });
}

export async function sendPasswordResetOtpEmail({ to, fullName, otp }) {
  const supportEmail = await getSetting("support_email", env.supportEmail);
  const sessionLabel = await getSetting("academic_session", "SESSION 2026-27");
  const subject = `${otp} is your StudyNotes Password Reset OTP`;
  const text = `Hi ${fullName}, your StudyNotes password reset OTP is ${otp}. It is valid for 10 minutes. Never share this code with anyone.`;
  const html = buildEmailLayout({
    title: subject,
    preheader: `Use OTP ${otp} to reset your StudyNotes password.`,
    supportEmail,
    sessionLabel,
    bodyHtml: `
      <h2 style="margin:0 0 12px;color:#E6C25A;font-size:20px;">Password Reset Verification</h2>
      <p style="margin:0 0 12px;">Hi ${fullName}, we received a request to reset your StudyNotes password.</p>
      <div style="margin:18px 0;padding:18px;text-align:center;background:#0B0A08;border:1px solid rgba(212,175,55,0.45);border-radius:12px;">
        <div style="font-size:12px;letter-spacing:2px;color:#A8A29E;margin-bottom:6px;">ONE-TIME PASSCODE</div>
        <div style="font-size:32px;font-weight:800;letter-spacing:8px;color:#E6C25A;">${otp}</div>
      </div>
      <p style="margin:0;color:#A8A29E;font-size:13px;">This OTP expires in <strong>10 minutes</strong>. If you did not request a reset, you can safely ignore this email.</p>
    `,
  });
  return sendTransactionalEmail({ to, subject, templateName: "password_reset_otp", html, text });
}

export async function sendPurchaseConfirmationEmail({
  to,
  fullName,
  className,
  amountInr,
  orderId,
  paymentId,
  expiresAt,
}) {
  const supportEmail = await getSetting("support_email", env.supportEmail);
  const sessionLabel = await getSetting("academic_session", "SESSION 2026-27");
  const expiryFormatted = new Date(expiresAt).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const subject = `Unlocked: Class ${className} Full Access (365 Days) — StudyNotes`;
  const text = `Hi ${fullName}, payment of Rs.${amountInr} confirmed! Class ${className} (All Subjects Notes, Board Questions & Tests) is unlocked until ${expiryFormatted}. Order ID: ${orderId}.`;
  const html = buildEmailLayout({
    title: subject,
    preheader: `Class ${className} unlocked for 365 days until ${expiryFormatted}.`,
    supportEmail,
    sessionLabel,
    bodyHtml: `
      <h2 style="margin:0 0 12px;color:#E6C25A;font-size:20px;">Class ${className} Unlocked for 365 Days!</h2>
      <p style="margin:0 0 16px;">Hi ${fullName}, thank you for upgrading with <strong>StudyNotes</strong>. All subjects, chapter notes, important board questions, and mock tests for <strong>Class ${className}</strong> are now unlocked.</p>
      <table width="100%" cellpadding="8" cellspacing="0" style="background:#0B0A08;border:1px solid rgba(212,175,55,0.25);border-radius:10px;font-size:13px;margin-bottom:18px;">
        <tr><td style="color:#A8A29E;">Class Unlocked</td><td align="right" style="font-weight:700;color:#F5F3EF;">Class ${className} (All Subjects)</td></tr>
        <tr><td style="color:#A8A29E;">Amount Paid</td><td align="right" style="font-weight:700;color:#E6C25A;">₹${amountInr}</td></tr>
        <tr><td style="color:#A8A29E;">Valid Until</td><td align="right" style="font-weight:700;color:#F5F3EF;">${expiryFormatted} (365 Days)</td></tr>
        <tr><td style="color:#A8A29E;">Order / Payment Ref</td><td align="right" style="color:#A8A29E;">${paymentId || orderId}</td></tr>
      </table>
      <a href="${env.appUrl}/my-notes" style="display:inline-block;background:linear-gradient(135deg,#E6C25A,#D4AF37);color:#0B0A08;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px;">Start Studying Now</a>
    `,
  });
  return sendTransactionalEmail({ to, subject, templateName: "purchase_confirmation", html, text });
}
