import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "studynotes-test-"));
process.env.DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.PDF_STORAGE_DIR = path.join(tmpDir, "pdfs");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-studynotes";
process.env.ENABLE_EXTERNAL_QUIZ_API = "false";
process.env.GEMINI_API_KEY = "";
process.env.OPENAI_API_KEY = "";
process.env.DATABASE_URL = "";

const { createApp } = await import("../src/app.js");
const { runSeed } = await import("../src/db/seed.js");
const { closeDb } = await import("../src/db/connection.js");

let server;
let baseUrl;

async function api(route, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return { status: res.status, headers: res.headers, data: await res.json() };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buffer: buf };
}

before(async () => {
  await runSeed();
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("StudyNotes Full-Stack API Verification", () => {
  let studentToken;
  let adminToken;
  let class10NoteId;
  let class10TestId;

  it("exposes public settings and Class 5th-12th pricing starting at ₹49", async () => {
    const s = await api("/api/public/settings");
    assert.equal(s.status, 200);
    assert.equal(s.data.brand_name, "StudyNotes");
    assert.equal(s.data.default_class_price, 49);
    assert.equal(s.data.validity_days, 365);

    const c = await api("/api/public/classes");
    assert.equal(c.status, 200);
    assert.equal(c.data.classes.length, 8);
    assert.equal(c.data.classes[0].class_name, "5th");
    assert.equal(c.data.classes[7].class_name, "12th");
  });

  it("supports registration with marketing source & login via email or phone", async () => {
    const reg = await api("/api/auth/register", {
      method: "POST",
      body: {
        full_name: "Kabir Singh",
        email: "kabir@example.com",
        phone: "9876501234",
        password: "Password@123",
        target_class: "10th",
        medium: "English",
        heard_from: "YouTube",
        referral_code: "WELCOME10",
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.user.heard_from, "YouTube");
    assert.equal(reg.data.user.medium, "English");

    const hindiReg = await api("/api/auth/register", {
      method: "POST",
      body: {
        full_name: "Aditi Verma",
        email: "aditi@example.com",
        password: "Password@123",
        target_class: "9th",
        medium: "Hindi",
      },
    });
    assert.equal(hindiReg.status, 201);
    assert.equal(hindiReg.data.user.medium, "Hindi");

    const loginByPhone = await api("/api/auth/login", {
      method: "POST",
      body: { identifier: "9876501234", password: "Password@123" },
    });
    assert.equal(loginByPhone.status, 200);
    assert.equal(loginByPhone.data.user.email, "kabir@example.com");
    studentToken = loginByPhone.data.token;

    const updatedProfile = await api("/api/student/profile", {
      method: "PUT",
      token: studentToken,
      body: {
        full_name: "Kabir Updated",
        email: "kabir@example.com",
        phone: "9876501234",
        target_class: "10th",
        medium: "English",
      },
    });
    assert.equal(updatedProfile.status, 200);
    assert.equal(updatedProfile.data.user.full_name, "Kabir Updated");
    const studentMe = await api("/api/auth/me", { token: studentToken });
    assert.equal(studentMe.data.user.full_name, "Kabir Updated");
  });

  it("completes Forgot Password OTP -> Reset Password flow", async () => {
    const forgot = await api("/api/auth/forgot-password", {
      method: "POST",
      body: { identifier: "kabir@example.com" },
    });
    assert.equal(forgot.status, 200);
    assert.ok(forgot.data.dev_preview_otp);

    const reset = await api("/api/auth/reset-password", {
      method: "POST",
      body: {
        identifier: "kabir@example.com",
        otp: forgot.data.dev_preview_otp,
        new_password: "NewPassword@999",
      },
    });
    assert.equal(reset.status, 200);

    const relogin = await api("/api/auth/login", {
      method: "POST",
      body: { identifier: "kabir@example.com", password: "NewPassword@999" },
    });
    assert.equal(relogin.status, 200);
    studentToken = relogin.data.token;
  });

  it("allows Free Sample chapter preview while locking paid chapters until 365-day payment", async () => {
    const notesList = await api("/api/notes?class_name=10th", { token: studentToken });
    assert.equal(notesList.status, 200);
    assert.equal(notesList.data.access.unlocked, false);

    // Find a paid (non-free-sample) note and a free-sample note
    const allChapters = notesList.data.subjects.flatMap((s) => s.chapters);
    const freeSampleNote = allChapters
      .flatMap((c) => c.chapter_notes)
      .find((n) => n.is_free_sample);
    const paidNote = allChapters
      .flatMap((c) => [...c.chapter_notes, ...c.board_questions])
      .find((n) => !n.is_free_sample);

    assert.ok(freeSampleNote, "Expected a seeded Free Sample note");
    assert.ok(paidNote, "Expected a paid non-sample note");
    class10NoteId = paidNote.id;

    // Unpaid student can preview Free Sample note
    const sampleStream = await api(`/api/notes/${freeSampleNote.id}/stream`, { token: studentToken });
    assert.equal(sampleStream.status, 200);
    assert.equal(sampleStream.buffer.toString("ascii", 0, 4), "%PDF");

    // Locked student gets 403 on paid note
    const blockedStream = await api(`/api/notes/${class10NoteId}/stream`, { token: studentToken });
    assert.equal(blockedStream.status, 403);
    assert.equal(blockedStream.data.code, "CLASS_LOCKED");

    // Expired seeded student (rohan) gets SUBSCRIPTION_EXPIRED on paid note
    const rohanLogin = await api("/api/auth/login", {
      method: "POST",
      body: { identifier: "rohan@studynotes.space", password: "Student@123" },
    });
    const expiredStream = await api(`/api/notes/${class10NoteId}/stream`, {
      token: rohanLogin.data.token,
    });
    assert.equal(expiredStream.status, 403);
    assert.equal(expiredStream.data.code, "SUBSCRIPTION_EXPIRED");

    // Unlock Kabir via sandbox Razorpay order + verify
    const orderRes = await api("/api/payments/create-order", {
      method: "POST",
      token: studentToken,
      body: { class_name: "10th", promo_code: "WELCOME10" },
    });
    assert.equal(orderRes.status, 200);
    assert.equal(orderRes.data.amount_inr, 39);

    const verifyRes = await api("/api/payments/verify", {
      method: "POST",
      token: studentToken,
      body: {
        razorpay_order_id: orderRes.data.razorpay_order_id,
        sandbox_method: "UPI",
      },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.enrollments[0].remaining_days, 365);

    // Now protected PDF stream succeeds with anti-download headers!
    const okStream = await api(`/api/notes/${class10NoteId}/stream`, { token: studentToken });
    assert.equal(okStream.status, 200);
    assert.equal(okStream.headers.get("content-type"), "application/pdf");
    assert.ok(okStream.headers.get("cache-control").includes("no-store"));
    assert.equal(okStream.buffer.toString("ascii", 0, 4), "%PDF");
  });

  it("supports 100% promo unlock and instant MCQ test grading without answer leaks", async () => {
    const freeOrder = await api("/api/payments/create-order", {
      method: "POST",
      token: studentToken,
      body: { class_name: "12th", promo_code: "SCHOLAR100" },
    });
    assert.equal(freeOrder.status, 200);
    assert.equal(freeOrder.data.unlocked_immediately, true);

    const testsRes = await api("/api/tests?class_name=10th", { token: studentToken });
    assert.equal(testsRes.status, 200);
    class10TestId = testsRes.data.tests[0].id;

    const startRes = await api(`/api/tests/${class10TestId}/start`, { token: studentToken });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.data.questions[0].correct_option, undefined);
    assert.equal(startRes.data.questions[0].explanation, undefined);

    const answers = {};
    for (const q of startRes.data.questions) {
      answers[String(q.id)] = "A";
    }

    const submitRes = await api(`/api/tests/${class10TestId}/submit`, {
      method: "POST",
      token: studentToken,
      body: { mode: "timed", time_taken_seconds: 95, answers },
    });
    assert.equal(submitRes.status, 201);
    assert.ok(submitRes.data.attempt.score >= 0);
    assert.ok(submitRes.data.answer_key.length === startRes.data.questions.length);
    assert.ok(submitRes.data.answer_key[0].correct_option);
  });

  it("enforces admin RBAC and supports dynamic pricing, promos & analytics", async () => {
    const forbidden = await api("/api/admin/analytics", { token: studentToken });
    assert.equal(forbidden.status, 403);

    const adminLogin = await api("/api/auth/login", {
      method: "POST",
      body: { identifier: "admin@studynotes.space", password: "Admin@StudyNotes2026" },
    });
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.data.token;

    const analytics = await api("/api/admin/analytics", { token: adminToken });
    assert.equal(analytics.status, 200);
    assert.ok(analytics.data.kpis.total_revenue_inr > 0);
    assert.ok(analytics.data.marketing_breakdown.some((m) => m.source === "YouTube"));

    const profileUpdate = await api("/api/admin/profile", {
      method: "PUT",
      token: adminToken,
      body: { full_name: "StudyNotes Administrator" },
    });
    assert.equal(profileUpdate.status, 200);
    assert.equal(profileUpdate.data.user.full_name, "StudyNotes Administrator");
    const adminMe = await api("/api/auth/me", { token: adminToken });
    assert.equal(adminMe.data.user.full_name, "StudyNotes Administrator");

    const priceUpdate = await api("/api/admin/pricing", {
      method: "PUT",
      token: adminToken,
      body: { default_class_price: 79 },
    });
    assert.equal(priceUpdate.status, 200);
    assert.equal(priceUpdate.data.default_class_price, 79);

    const pubCheck = await api("/api/public/settings");
    assert.equal(pubCheck.data.default_class_price, 79);
  });

  it("supports admin PDF upload/delete, MCQ test builder, and Razorpay webhook signature verification", async () => {
    const crypto = await import("node:crypto");

    // 1. Admin creates a new MCQ Test via Test Builder
    const newTest = await api("/api/admin/tests", {
      method: "POST",
      token: adminToken,
      body: {
        class_name: "9th",
        subject: "Science",
        title: "Motion & Laws Rapid Check",
        duration_minutes: 0,
        allow_untimed_mode: true,
        marks_per_question: 1,
        negative_marks: 0,
        questions: [
          {
            question_text: "SI unit of acceleration is:",
            option_a: "m/s",
            option_b: "m/s^2",
            option_c: "kg*m/s",
            option_d: "N",
            correct_option: "B",
            explanation: "Acceleration is rate of change of velocity per second: m/s^2.",
          },
        ],
      },
    });
    assert.equal(newTest.status, 201);
    const createdTestId = newTest.data.test.id;

    const delTest = await api(`/api/admin/tests/${createdTestId}`, {
      method: "DELETE",
      token: adminToken,
    });
    assert.equal(delTest.status, 200);

    // 2. Admin uploads a real PDF via FormData
    const samplePdfBytes = Buffer.from(
      "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\n%%EOF",
      "ascii"
    );
    const formData = new FormData();
    formData.append("class_name", "11th");
    formData.append("subject", "Chemistry");
    formData.append("chapter_number", "1");
    formData.append("chapter_title", "Some Basic Concepts");
    formData.append("content_type", "board_questions");
    formData.append("title", "Mole Concept Important Questions");
    formData.append("medium", "Hindi");
    formData.append("page_count", "1");
    formData.append("pdf", new Blob([samplePdfBytes], { type: "application/pdf" }), "mole-qs.pdf");

    const uploadRes = await fetch(`${baseUrl}/api/admin/notes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: formData,
    });
    assert.equal(uploadRes.status, 201);
    const uploadJson = await uploadRes.json();
    assert.equal(uploadJson.note.content_type, "board_questions");
    assert.equal(uploadJson.note.medium, "Hindi");

    const delNote = await api(`/api/admin/notes/${uploadJson.note.id}`, {
      method: "DELETE",
      token: adminToken,
    });
    assert.equal(delNote.status, 200);

    // 3. Razorpay Webhook verification check
    const rawWebhookPayload = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_wh_test_1", order_id: "order_nonexistent" } } },
    });
    const whRes = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Razorpay-Signature": crypto.createHmac("sha256", "whsec_test").update(rawWebhookPayload).digest("hex"),
      },
      body: rawWebhookPayload,
    });
    assert.equal(whRes.status, 200);
  });

  it("supports Google Drive note links with authorized in-app previews", async () => {
    const makeDriveNote = ({ subject, freeSample, driveUrl }) => {
      const formData = new FormData();
      formData.append("class_name", "7th");
      formData.append("medium", "English");
      formData.append("subject", subject);
      formData.append("chapter_number", "1");
      formData.append("chapter_title", `${subject} Basics`);
      formData.append("content_type", "chapter_notes");
      formData.append("title", `${subject} Drive Notes`);
      formData.append("page_count", "8");
      formData.append("is_free_sample", String(freeSample));
      formData.append("drive_url", driveUrl);
      return formData;
    };

    const freeSampleRes = await fetch(`${baseUrl}/api/admin/notes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: makeDriveNote({
        subject: "Biology",
        freeSample: true,
        driveUrl: "https://drive.google.com/open?id=Test_drive-id123&usp=sharing",
      }),
    });
    assert.equal(freeSampleRes.status, 201);
    const freeSampleNote = (await freeSampleRes.json()).note;
    assert.equal(freeSampleNote.source_format, "google_drive");
    assert.equal(freeSampleNote.medium, "English");
    assert.equal(freeSampleNote.is_free_sample, true);
    assert.equal(freeSampleNote.drive_url, "https://drive.google.com/file/d/Test_drive-id123/view");

    const updateDriveForm = new FormData();
    updateDriveForm.append("pdf_url", "https://drive.google.com/file/d/Updated_drive-file456/view");
    const updateDriveRes = await fetch(`${baseUrl}/api/admin/notes/${freeSampleNote.id}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: updateDriveForm,
    });
    assert.equal(updateDriveRes.status, 200);
    const updatedDriveNote = (await updateDriveRes.json()).note;
    assert.equal(updatedDriveNote.drive_url, "https://drive.google.com/file/d/Updated_drive-file456/view");

    const allowedPreview = await api(`/api/notes/${freeSampleNote.id}/drive-preview`, {
      token: studentToken,
    });
    assert.equal(allowedPreview.status, 200);
    assert.equal(allowedPreview.data.file_id, "Updated_drive-file456");

    const studentNotes = await api("/api/notes?class_name=7th", { token: studentToken });
    const visibleDriveNote = studentNotes.data.subjects
      .flatMap((subject) => subject.chapters)
      .flatMap((chapter) => chapter.chapter_notes)
      .find((note) => note.id === freeSampleNote.id);
    assert.equal(visibleDriveNote.source_format, "google_drive");
    assert.equal(Object.hasOwn(visibleDriveNote, "drive_url"), false);

    const lockedRes = await fetch(`${baseUrl}/api/admin/notes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: makeDriveNote({
        subject: "Physics",
        freeSample: false,
        driveUrl: "https://drive.google.com/file/d/LockedDriveFile/view",
      }),
    });
    assert.equal(lockedRes.status, 201);
    const lockedNote = (await lockedRes.json()).note;
    const deniedPreview = await api(`/api/notes/${lockedNote.id}/drive-preview`, {
      token: studentToken,
    });
    assert.equal(deniedPreview.status, 403);

    const invalidLinkRes = await fetch(`${baseUrl}/api/admin/notes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: makeDriveNote({
        subject: "History",
        freeSample: false,
        driveUrl: "https://drive.google.com.evil.example/file/d/NotDrive/view",
      }),
    });
    assert.equal(invalidLinkRes.status, 400);

    for (const note of [freeSampleNote, lockedNote]) {
      const deleted = await api(`/api/admin/notes/${note.id}`, {
        method: "DELETE",
        token: adminToken,
      });
      assert.equal(deleted.status, 200);
    }
  });

  it("combines multiple JPG/PNG handwritten images into PDF, enforces 1 Free Sample per subject & survives disk wipe", async () => {
    const { Jimp } = await import("jimp");
    const page1 = await new Jimp({ width: 400, height: 600, color: 0xfffdf5ff }).getBuffer("image/png");
    const page2 = await new Jimp({ width: 400, height: 600, color: 0xf8f8f8ff }).getBuffer("image/jpeg");

    // 1. Upload Ch.3 as Free Sample via 2 handwritten images
    const fd1 = new FormData();
    fd1.append("class_name", "7th");
    fd1.append("subject", "Mathematics");
    fd1.append("chapter_number", "3");
    fd1.append("chapter_title", "Data Handling");
    fd1.append("content_type", "handwritten_notes");
    fd1.append("title", "Data Handling Handwritten Notes");
    fd1.append("is_free_sample", "true");
    fd1.append("files", new Blob([page1], { type: "image/png" }), "page1.png");
    fd1.append("files", new Blob([page2], { type: "image/jpeg" }), "page2.jpg");

    const res1 = await fetch(`${baseUrl}/api/admin/notes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: fd1,
    });
    assert.equal(res1.status, 201);
    const json1 = await res1.json();
    assert.equal(json1.note.content_type, "chapter_notes");
    assert.equal(json1.note.source_format, "images_combined");
    assert.equal(json1.note.page_count, 2);
    assert.equal(json1.note.is_free_sample, true);

    // 2. Upload Ch.4 in the SAME subject & class as Free Sample -> should automatically clear Ch.3's Free Sample flag!
    const fd2 = new FormData();
    fd2.append("class_name", "7th");
    fd2.append("subject", "Mathematics");
    fd2.append("chapter_number", "4");
    fd2.append("chapter_title", "Simple Equations");
    fd2.append("content_type", "handwritten_notes");
    fd2.append("title", "Simple Equations Handwritten Notes");
    fd2.append("is_free_sample", "true");
    fd2.append("files", new Blob([page1], { type: "image/png" }), "eq1.png");

    const res2 = await fetch(`${baseUrl}/api/admin/notes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: fd2,
    });
    assert.equal(res2.status, 201);
    const json2 = await res2.json();
    assert.equal(json2.note.is_free_sample, true);

    const fdHindi = new FormData();
    fdHindi.append("class_name", "7th");
    fdHindi.append("medium", "Hindi");
    fdHindi.append("subject", "Mathematics");
    fdHindi.append("chapter_number", "5");
    fdHindi.append("chapter_title", "Fractions");
    fdHindi.append("content_type", "chapter_notes");
    fdHindi.append("title", "Hindi Medium Fractions");
    fdHindi.append("files", new Blob([page1], { type: "image/png" }), "hindi-page.png");
    const hindiUpload = await fetch(`${baseUrl}/api/admin/notes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: fdHindi,
    });
    assert.equal(hindiUpload.status, 201);
    const hindiNote = (await hindiUpload.json()).note;
    assert.equal(hindiNote.medium, "Hindi");

    const adminList = await api("/api/admin/notes?class_name=7th", { token: adminToken });
    const mathNotes = adminList.data.notes.filter((n) => n.subject === "Mathematics");
    const sampleNotes = mathNotes.filter((n) => n.is_free_sample);
    assert.equal(sampleNotes.length, 1);
    assert.equal(sampleNotes[0].id, json2.note.id);
    const hindiAdminList = await api("/api/admin/notes?class_name=7th&medium=Hindi", {
      token: adminToken,
    });
    assert.ok(hindiAdminList.data.notes.some((n) => n.id === hindiNote.id));
    const englishStudentNotes = await api("/api/notes?class_name=7th", { token: studentToken });
    assert.ok(
      !englishStudentNotes.data.subjects
        .flatMap((s) => s.chapters)
        .some((chapter) => chapter.chapter_title === "Fractions")
    );
    const hiddenHindiStream = await api(`/api/notes/${hindiNote.id}/stream`, { token: studentToken });
    assert.equal(hiddenHindiStream.status, 404);

    // 3. Simulate ephemeral container restart wiping local disk PDF cache -> stream must STILL return 200 OK from permanent DB BLOB!
    const diskCachedFile = path.join(process.env.PDF_STORAGE_DIR, path.basename(json2.note.file_name));
    if (fs.existsSync(diskCachedFile)) {
      fs.unlinkSync(diskCachedFile);
    }
    assert.equal(fs.existsSync(diskCachedFile), false);

    // Unpaid student (studentToken is only enrolled in 10th & 12th, NOT 7th!) can still stream 7th Free Sample from DB BLOB!
    const streamAfterWipe = await api(`/api/notes/${json2.note.id}/stream`, { token: studentToken });
    assert.equal(streamAfterWipe.status, 200);
    assert.equal(streamAfterWipe.buffer.toString("ascii", 0, 4), "%PDF");
  });

  it("auto-generates dynamic MCQs, purges temporary Q&A after review, and ranks students on class leaderboard", async () => {
    const mediumUpdate = await api("/api/student/profile", {
      method: "PUT",
      token: studentToken,
      body: {
        full_name: "Kabir Updated",
        email: "kabir@example.com",
        phone: "9876501234",
        target_class: "10th",
        medium: "Hindi",
      },
    });
    assert.equal(mediumUpdate.status, 200);
    assert.equal(mediumUpdate.data.user.medium, "Hindi");

    const gen = await api("/api/tests/generate", {
      method: "POST",
      token: studentToken,
      body: {
        class_name: "10th",
        subject: "Mathematics",
        chapter_topic: "Quadratic Equations",
        question_count: 10,
        mode: "timed",
      },
    });
    assert.equal(gen.status, 201);
    assert.ok(gen.data.session_id);
    assert.equal(gen.data.questions.length, 10);
    assert.equal(gen.data.questions[0].correct_option, undefined);
    assert.equal(gen.data.questions[0].explanation, undefined);
    assert.equal(gen.data.test.medium, "Hindi");
    for (const q of gen.data.questions) {
      assert.match(q.question_text, /[\u0900-\u097F]/);
      assert.doesNotMatch(q.question_text, /19\s*\+\s*26|Class 1/i);
      for (const text of [
        q.question_text,
        q.option_a,
        q.option_b,
        q.option_c,
        q.option_d,
      ]) {
        assert.doesNotMatch(text, /[०-९]/);
        assert.doesNotMatch(
          text,
          /\b(?:the|is|are|was|were|what|which|when|where|why|how|because|therefore|answer|correct)\b/i
        );
      }
      for (const option of [q.option_a, q.option_b, q.option_c, q.option_d]) {
        assert.ok(
          /[\u0900-\u097F]/.test(option) ||
            /^[A-Za-z0-9\s()[\]{}_^.+*/=×÷%°Ω-]+$/.test(option),
          `Expected Hindi text or a technical expression, received: ${option}`
        );
      }
    }

    const answers = {};
    for (const q of gen.data.questions) {
      answers[String(q.id)] = "A";
    }

    const submit = await api(`/api/tests/session/${gen.data.session_id}/submit`, {
      method: "POST",
      token: studentToken,
      body: { mode: "timed", time_taken_seconds: 185, answers },
    });
    assert.equal(submit.status, 201);
    assert.equal(submit.data.answer_key.length, 10);
    assert.ok(submit.data.answer_key[0].correct_option);
    assert.ok(submit.data.class_rank >= 1);
    for (const answer of submit.data.answer_key) {
      assert.match(answer.explanation, /[\u0900-\u097F]/);
      assert.doesNotMatch(answer.explanation, /[०-९]/);
    }

    // Purge temporary questions & submitted answers after student finishes reviewing
    const cleanup = await api(`/api/tests/session/${gen.data.session_id}/cleanup`, {
      method: "POST",
      token: studentToken,
    });
    assert.equal(cleanup.status, 200);
    assert.equal(cleanup.data.purged, true);

    // Verify session no longer exists in DB
    const afterPurge = await api(`/api/tests/session/${gen.data.session_id}/start`, {
      token: studentToken,
    });
    assert.equal(afterPurge.status, 404);

    // Verify lightweight score summary & Class 10th Leaderboard work cleanly
    const results = await api("/api/tests/results/my?class_name=10th", { token: studentToken });
    assert.equal(results.status, 200);
    assert.ok(results.data.results.some((r) => r.source_type === "auto"));
    assert.ok(results.data.leaderboard.leaderboard.length >= 2);
    assert.equal(results.data.leaderboard.leaderboard[0].rank, 1);

    const { getDb } = await import("../src/db/connection.js");
    const pragmaRows = await getDb().all("PRAGMA table_info(test_attempts)");
    const cols = pragmaRows.map((c) => c.name);
    assert.equal(cols.includes("answers_json"), false);
  });

  it("enforces security headers, strict CORS, password policy, JWT roles, and request limits", async () => {
    const sameOrigin = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "https://studynotes.space" },
    });
    assert.equal(sameOrigin.status, 200);
    assert.equal(
      sameOrigin.headers.get("access-control-allow-origin"),
      "https://studynotes.space"
    );
    assert.ok(sameOrigin.headers.get("content-security-policy"));
    assert.equal(sameOrigin.headers.get("x-powered-by"), null);

    const wwwOrigin = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "https://www.studynotes.space" },
    });
    assert.equal(wwwOrigin.status, 200);
    assert.equal(
      wwwOrigin.headers.get("access-control-allow-origin"),
      "https://www.studynotes.space"
    );

    const localOrigin = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "http://localhost:5173" },
    });
    assert.equal(localOrigin.status, 200);
    assert.equal(localOrigin.headers.get("access-control-allow-origin"), "http://localhost:5173");

    const rejectedOrigin = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "https://attacker.example" },
    });
    assert.equal(rejectedOrigin.status, 403);
    assert.equal(rejectedOrigin.headers.get("access-control-allow-origin"), null);

    const weakPassword = await api("/api/auth/register", {
      method: "POST",
      body: {
        full_name: "Weak Password",
        email: "weak@example.com",
        password: "weak123",
        target_class: "10th",
      },
    });
    assert.equal(weakPassword.status, 400);

    const unsafeName = await api("/api/auth/register", {
      method: "POST",
      body: {
        full_name: "<script>alert(1)</script>",
        email: "unsafe@example.com",
        password: "StrongPassword@123",
        target_class: "10th",
      },
    });
    assert.equal(unsafeName.status, 400);

    for (let i = 0; i < 4; i += 1) {
      const rejectedRegistration = await api("/api/auth/register", {
        method: "POST",
        body: {
          full_name: "Rejected Registration",
          email: `rejected-${i}@example.com`,
          password: "weak123",
          target_class: "10th",
        },
      });
      assert.equal(rejectedRegistration.status, 400);
    }
    const limitedRegistration = await api("/api/auth/register", {
      method: "POST",
      body: {
        full_name: "Rate Limited Registration",
        email: "limited@example.com",
        password: "StrongPassword@123",
        target_class: "10th",
      },
    });
    assert.equal(limitedRegistration.status, 429);

    const { default: jwt } = await import("jsonwebtoken");
    const adminMe = await api("/api/auth/me", { token: adminToken });
    const mismatchedRoleToken = jwt.sign(
      { sub: adminMe.data.user.id, role: "student", email: adminMe.data.user.email },
      process.env.JWT_SECRET,
      { expiresIn: "1h", algorithm: "HS256" }
    );
    const mismatchedRoleRequest = await api("/api/admin/analytics", {
      token: mismatchedRoleToken,
    });
    assert.equal(mismatchedRoleRequest.status, 401);

    for (let i = 0; i < 10; i += 1) {
      const failedLogin = await api("/api/auth/login", {
        method: "POST",
        body: { identifier: `missing-${i}@example.com`, password: "InvalidPassword@123" },
      });
      assert.equal(failedLogin.status, 401);
    }
    const limitedLogin = await api("/api/auth/login", {
      method: "POST",
      body: { identifier: "another-missing@example.com", password: "InvalidPassword@123" },
    });
    assert.equal(limitedLogin.status, 429);

    const generatedSessions = [];
    for (let i = 0; i < 4; i += 1) {
      const generated = await api("/api/tests/generate", {
        method: "POST",
        token: studentToken,
        body: {
          class_name: "10th",
          subject: "Mathematics",
          chapter_topic: "Quadratic Equations",
          question_count: 10,
          mode: "untimed",
        },
      });
      assert.equal(generated.status, 201);
      generatedSessions.push(generated.data.session_id);
    }
    const limitedGeneration = await api("/api/tests/generate", {
      method: "POST",
      token: studentToken,
      body: {
        class_name: "10th",
        subject: "Mathematics",
        chapter_topic: "Quadratic Equations",
        question_count: 10,
        mode: "untimed",
      },
    });
    assert.equal(limitedGeneration.status, 429);

    for (const sessionId of generatedSessions) {
      await api(`/api/tests/session/${sessionId}/cleanup`, {
        method: "POST",
        token: studentToken,
      });
    }
  });
});
