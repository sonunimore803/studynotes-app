import crypto from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { getDb } from "../db/connection.js";
import { VALID_CLASSES } from "../db/schema.js";
import {
  authenticate,
  ensureClassAccess,
  getEnrollmentStatus,
} from "../middleware/auth.js";
import { getClassLeaderboard } from "../services/leaderboardService.js";
import { getClassPrice } from "../services/pricingService.js";
import { generateDynamicQuiz } from "../services/quizGeneratorService.js";

const router = Router();
const testsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many test requests. Please try again later." },
});
const generateTestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many test generations. Please wait 15 minutes." },
});
router.use(authenticate, testsLimiter);

const SUBJECT_SUGGESTIONS = {
  "5th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "6th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "7th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "8th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "9th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "10th": ["Mathematics", "Science", "Social Science", "English", "Hindi", "Information Technology"],
  "11th": ["Physics", "Chemistry", "Mathematics", "Biology", "English", "Accountancy", "Economics"],
  "12th": ["Physics", "Chemistry", "Mathematics", "Biology", "English", "Accountancy", "Economics"],
};

async function purgeExpiredEphemeralSessions() {
  try {
    await getDb().run("DELETE FROM ephemeral_test_sessions WHERE expires_at <= ?", [
      new Date().toISOString(),
    ]);
  } catch {
    // non-fatal
  }
}

router.get("/", async (req, res, next) => {
  try {
    const requestedClass = String(req.query.class_name || req.user.target_class || "10th");
    const className = VALID_CLASSES.includes(requestedClass) ? requestedClass : req.user.target_class;
    const subjectFilter = req.query.subject ? String(req.query.subject).trim() : null;

    const db = getDb();
    let query = `
      SELECT t.*,
             (SELECT COUNT(*) FROM test_questions q WHERE q.test_id = t.id) AS question_count
      FROM tests t
      WHERE t.class_name = ? AND t.is_published = 1
    `;
    const params = [className];
    if (subjectFilter && subjectFilter !== "ALL") {
      query += " AND t.subject = ?";
      params.push(subjectFilter);
    }
    query += " ORDER BY t.subject ASC, t.id DESC";

    const [access, enrollmentStatus, priceInfo, tests, userAttempts, noteChapters, testSubjectsRows] =
      await Promise.all([
        ensureClassAccess(req.user, className),
        req.user.role === "admin"
          ? Promise.resolve({ hasEnrollment: true, isActive: true, isExpired: false, remainingDays: 365 })
          : getEnrollmentStatus(req.user.id, className),
        getClassPrice(className),
        db.all(query, params),
        db.all(
          `SELECT test_id, MAX(percentage) AS best_percentage, COUNT(*) AS attempt_count,
                  MAX(submitted_at) AS last_attempted_at
           FROM test_attempts
           WHERE user_id = ? AND test_id IS NOT NULL
           GROUP BY test_id`,
          [req.user.id]
        ),
        db.all(
          `SELECT DISTINCT subject, chapter_number, chapter_title
           FROM notes
          WHERE class_name = ? AND medium = ? AND is_published = 1
           ORDER BY subject ASC, chapter_number ASC`,
          [className, req.user.medium || "English"]
        ),
        db.all("SELECT DISTINCT subject FROM tests WHERE class_name = ? AND is_published = 1", [
          className,
        ]),
      ]);

    const attemptMap = new Map(userAttempts.map((a) => [a.test_id, a]));

    const topicsBySubject = {};
    for (const row of noteChapters) {
      if (!topicsBySubject[row.subject]) topicsBySubject[row.subject] = [];
      const label = `Ch.${row.chapter_number}: ${row.chapter_title}`;
      if (!topicsBySubject[row.subject].includes(label)) {
        topicsBySubject[row.subject].push(label);
      }
    }

    const testSubjects = testSubjectsRows.map((r) => r.subject);
    const mergedSubjects = Array.from(
      new Set([
        ...(SUBJECT_SUGGESTIONS[className] || []),
        ...Object.keys(topicsBySubject),
        ...testSubjects,
      ])
    );

    res.json({
      class_name: className,
      subjects: mergedSubjects,
      topics_by_subject: topicsBySubject,
      access: {
        unlocked: access.ok,
        code: access.ok ? "ACTIVE" : access.code,
        message: access.ok ? null : access.message,
        ...enrollmentStatus,
        price_inr: priceInfo.price_inr,
      },
      tests: tests.map((t) => {
        const att = attemptMap.get(t.id);
        return {
          ...t,
          allow_untimed_mode: Boolean(t.allow_untimed_mode),
          question_count: Number(t.question_count),
          max_score: Number(t.question_count) * t.marks_per_question,
          locked: !access.ok,
          my_best_percentage: att ? Math.round(Number(att.best_percentage) * 10) / 10 : null,
          my_attempt_count: att ? Number(att.attempt_count) : 0,
          last_attempted_at: att ? att.last_attempted_at : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

const generateSchema = z.object({
  class_name: z.enum(VALID_CLASSES, { message: "Select a valid class (5th to 12th)" }),
  subject: z.string().trim().min(2, "Subject is required").max(80),
  chapter_topic: z.string().trim().min(2, "Chapter or topic is required").max(160),
  question_count: z.coerce.number().int().min(10).max(20).default(10),
  mode: z.enum(["timed", "untimed"]).default("timed"),
});

router.post("/generate", generateTestLimiter, async (req, res, next) => {
  try {
    await purgeExpiredEphemeralSessions();
    const parsed = generateSchema.parse(req.body || {});
    const access = await ensureClassAccess(req.user, parsed.class_name);
    if (!access.ok) {
      return res.status(403).json({
        error: access.message,
        code: access.code,
        expiresAt: access.expiresAt || null,
      });
    }

    const generated = await generateDynamicQuiz({
      className: parsed.class_name,
      subject: parsed.subject,
      chapterTopic: parsed.chapter_topic,
      medium: req.user.medium || "English",
      count: parsed.question_count,
    });

    const sessionId = crypto.randomUUID();
    const durationMinutes = parsed.mode === "timed" ? parsed.question_count : 0;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();

    await getDb().run(
      `INSERT INTO ephemeral_test_sessions (
        id, user_id, class_name, subject, chapter_topic, mode,
        duration_minutes, marks_per_question, generator_source, questions_json,
        status, created_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'in_progress', ?, ?)`,
      [
        sessionId,
        req.user.id,
        parsed.class_name,
        parsed.subject,
        parsed.chapter_topic,
        parsed.mode,
        durationMinutes,
        generated.generator_source,
        JSON.stringify(generated.questions),
        now.toISOString(),
        expiresAt,
      ]
    );

    const safeQuestions = generated.questions.map((q) => ({
      id: q.id,
      question_order: q.question_order,
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
    }));

    return res.status(201).json({
      session_id: sessionId,
      test: {
        id: sessionId,
        is_ephemeral: true,
        class_name: parsed.class_name,
        subject: parsed.subject,
        chapter_topic: parsed.chapter_topic,
        medium: req.user.medium || "English",
        title:
          (req.user.medium || "English") === "Hindi"
            ? "अध्याय आधारित बहुविकल्पीय परीक्षा"
            : `${parsed.subject} â€” ${parsed.chapter_topic}`,
        mode: parsed.mode,
        duration_minutes: durationMinutes,
        allow_untimed_mode: true,
        marks_per_question: 1,
        negative_marks: 0,
        question_count: safeQuestions.length,
        max_score: safeQuestions.length,
        generator_source: generated.generator_source,
      },
      questions: safeQuestions,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/session/:sessionId/start", async (req, res, next) => {
  try {
    await purgeExpiredEphemeralSessions();
    const session = await getDb().get(
      "SELECT * FROM ephemeral_test_sessions WHERE id = ? AND user_id = ?",
      [req.params.sessionId, req.user.id]
    );

    if (!session) {
      return res.status(404).json({ error: "Generated test session expired or already cleaned up" });
    }
    if (session.status !== "in_progress") {
      return res.status(409).json({ error: "This generated test has already been submitted" });
    }

    const rawQuestions = JSON.parse(session.questions_json || "[]");
    const safeQuestions = rawQuestions.map((q) => ({
      id: q.id,
      question_order: q.question_order,
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
    }));

    return res.json({
      session_id: session.id,
      test: {
        id: session.id,
        is_ephemeral: true,
        class_name: session.class_name,
        subject: session.subject,
        chapter_topic: session.chapter_topic,
        title: `${session.subject} â€” ${session.chapter_topic}`,
        mode: session.mode,
        duration_minutes: session.duration_minutes,
        allow_untimed_mode: true,
        marks_per_question: session.marks_per_question,
        negative_marks: 0,
        question_count: safeQuestions.length,
        max_score: safeQuestions.length * session.marks_per_question,
        generator_source: session.generator_source,
      },
      questions: safeQuestions,
    });
  } catch (err) {
    return next(err);
  }
});

const submitSchema = z.object({
  mode: z.enum(["timed", "untimed"]).optional().default("timed"),
  time_taken_seconds: z.number().int().min(0).max(86400).optional().default(0),
  answers: z.record(z.string(), z.enum(["A", "B", "C", "D"]).nullable()).default({}),
});

router.post("/session/:sessionId/submit", async (req, res, next) => {
  try {
    const parsed = submitSchema.parse(req.body || {});
    const db = getDb();
    const session = await db.get(
      "SELECT * FROM ephemeral_test_sessions WHERE id = ? AND user_id = ?",
      [req.params.sessionId, req.user.id]
    );

    if (!session) {
      return res.status(404).json({ error: "Generated test session not found or expired" });
    }
    if (session.status !== "in_progress") {
      return res.status(409).json({ error: "Test session has already been graded" });
    }

    const questions = JSON.parse(session.questions_json || "[]");
    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;

    const answerKey = questions.map((q) => {
      const selected = parsed.answers[String(q.id)] || null;
      const isCorrect = selected ? selected === q.correct_option : false;
      if (selected) {
        if (isCorrect) correctCount += 1;
        else wrongCount += 1;
      } else {
        unansweredCount += 1;
      }

      return {
        id: q.id,
        question_order: q.question_order,
        question_text: q.question_text,
        options: {
          A: q.option_a,
          B: q.option_b,
          C: q.option_c,
          D: q.option_d,
        },
        selected_option: selected,
        correct_option: q.correct_option,
        is_correct: isCorrect,
        explanation: q.explanation || "",
      };
    });

    const marksPerQ = session.marks_per_question || 1;
    const score = Math.round(correctCount * marksPerQ * 100) / 100;
    const maxScore = questions.length * marksPerQ;
    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 0;
    const attemptedCount = correctCount + wrongCount;
    const accuracy = attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 1000) / 10 : 0;
    const nowIso = new Date().toISOString();
    const title = `${session.subject} â€” ${session.chapter_topic}`;

    const inserted = await db.get(
      `INSERT INTO test_attempts (
        test_id, user_id, student_name, class_name, subject, chapter_topic, test_title,
        source_type, mode, total_questions, correct_count, wrong_count, unanswered_count,
        score, max_score, percentage, time_taken_seconds, submitted_at
      ) VALUES (NULL, ?, ?, ?, ?, ?, ?, 'auto', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING id`,
      [
        req.user.id,
        req.user.full_name,
        session.class_name,
        session.subject,
        session.chapter_topic,
        title,
        parsed.mode || session.mode,
        questions.length,
        correctCount,
        wrongCount,
        unansweredCount,
        score,
        maxScore,
        percentage,
        parsed.time_taken_seconds,
        nowIso,
      ]
    );

    const shortExpiry = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await db.run(
      "UPDATE ephemeral_test_sessions SET status = 'reviewing', expires_at = ? WHERE id = ?",
      [shortExpiry, session.id]
    );

    const attempt = await db.get("SELECT * FROM test_attempts WHERE id = ?", [inserted.id]);

    const leaderboardInfo = await getClassLeaderboard({
      className: session.class_name,
      currentUserId: req.user.id,
      limit: 10,
    });

    return res.status(201).json({
      session_id: session.id,
      attempt: {
        ...attempt,
        accuracy,
      },
      answer_key: answerKey,
      class_rank: leaderboardInfo.my_rank,
      total_ranked_students: leaderboardInfo.total_students,
    });
  } catch (err) {
    return next(err);
  }
});

async function cleanupEphemeralSession(req, res, next) {
  try {
    const info = await getDb().run(
      "DELETE FROM ephemeral_test_sessions WHERE id = ? AND user_id = ?",
      [req.params.sessionId, req.user.id]
    );

    return res.json({
      purged: info.changes > 0,
      message: "Temporary test questions and answers permanently purged from database.",
    });
  } catch (err) {
    return next(err);
  }
}

router.post("/session/:sessionId/cleanup", cleanupEphemeralSession);
router.delete("/session/:sessionId", cleanupEphemeralSession);

router.get("/leaderboard", async (req, res, next) => {
  try {
    const requestedClass = String(req.query.class_name || req.user.target_class || "10th");
    const className = VALID_CLASSES.includes(requestedClass) ? requestedClass : req.user.target_class;
    const subject = req.query.subject ? String(req.query.subject).trim() : "ALL";

    const data = await getClassLeaderboard({
      className,
      subject,
      currentUserId: req.user.id,
      limit: 50,
    });

    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get("/results/my", async (req, res, next) => {
  try {
    const db = getDb();
    const requestedClass = String(req.query.class_name || req.user.target_class || "10th");
    const className = VALID_CLASSES.includes(requestedClass) ? requestedClass : req.user.target_class;
    const subjectFilter = req.query.subject ? String(req.query.subject).trim() : "ALL";

    const [attempts, leaderboardData, subjectsRows] = await Promise.all([
      db.all(
        `SELECT ta.id, ta.test_id, ta.user_id,
                COALESCE(NULLIF(ta.student_name, ''), ?) AS student_name,
                COALESCE(NULLIF(ta.class_name, ''), t.class_name, ?) AS class_name,
                COALESCE(NULLIF(ta.subject, ''), t.subject, 'General') AS subject,
                ta.chapter_topic,
                COALESCE(NULLIF(ta.test_title, ''), t.title, 'Mock Test') AS test_title,
                ta.source_type, ta.mode, ta.total_questions, ta.correct_count, ta.wrong_count,
                ta.unanswered_count, ta.score, ta.max_score, ta.percentage,
                ta.time_taken_seconds, ta.submitted_at
         FROM test_attempts ta
         LEFT JOIN tests t ON t.id = ta.test_id
         WHERE ta.user_id = ?
         ORDER BY ta.submitted_at DESC`,
        [req.user.full_name, req.user.target_class, req.user.id]
      ),
      getClassLeaderboard({
        className,
        subject: subjectFilter,
        currentUserId: req.user.id,
        limit: 30,
      }),
      db.all("SELECT DISTINCT subject FROM test_attempts WHERE class_name = ? ORDER BY subject ASC", [
        className,
      ]),
    ]);

    const totalAttempts = attempts.length;
    const avgPercentage =
      totalAttempts > 0
        ? Math.round((attempts.reduce((s, a) => s + Number(a.percentage), 0) / totalAttempts) * 10) /
          10
        : 0;
    const bestPercentage =
      totalAttempts > 0
        ? Math.round(Math.max(...attempts.map((a) => Number(a.percentage))) * 10) / 10
        : 0;

    res.json({
      summary: {
        total_attempts: totalAttempts,
        avg_percentage: avgPercentage,
        best_percentage: bestPercentage,
        my_class_rank: leaderboardData.my_rank,
        total_ranked_students: leaderboardData.total_students,
      },
      results: attempts,
      leaderboard: leaderboardData,
      leaderboard_subjects: subjectsRows.map((r) => r.subject),
    });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/start", async (req, res, next) => {
  try {
    const testId = Number(req.params.id);
    if (!Number.isInteger(testId) || testId <= 0) {
      return res.status(400).json({ error: "Invalid test ID" });
    }

    const db = getDb();
    const test = await db.get("SELECT * FROM tests WHERE id = ?", [testId]);
    if (!test || (!test.is_published && req.user.role !== "admin")) {
      return res.status(404).json({ error: "Mock test not found" });
    }

    const access = await ensureClassAccess(req.user, test.class_name);
    if (!access.ok) {
      return res.status(403).json({
        error: access.message,
        code: access.code,
        expiresAt: access.expiresAt || null,
      });
    }

    const questions = await db.all(
      `SELECT id, question_order, question_text, option_a, option_b, option_c, option_d
       FROM test_questions
       WHERE test_id = ?
       ORDER BY question_order ASC, id ASC`,
      [test.id]
    );

    return res.json({
      test: {
        ...test,
        is_ephemeral: false,
        allow_untimed_mode: Boolean(test.allow_untimed_mode),
        question_count: questions.length,
        max_score: questions.length * test.marks_per_question,
      },
      questions,
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/:id/submit", async (req, res, next) => {
  try {
    const testId = Number(req.params.id);
    if (!Number.isInteger(testId) || testId <= 0) {
      return res.status(400).json({ error: "Invalid test ID" });
    }

    const parsed = submitSchema.parse(req.body || {});
    const db = getDb();
    const test = await db.get("SELECT * FROM tests WHERE id = ?", [testId]);
    if (!test || (!test.is_published && req.user.role !== "admin")) {
      return res.status(404).json({ error: "Mock test not found" });
    }

    const access = await ensureClassAccess(req.user, test.class_name);
    if (!access.ok) {
      return res.status(403).json({ error: access.message, code: access.code });
    }

    const questions = await db.all(
      `SELECT id, question_order, question_text, option_a, option_b, option_c, option_d,
              correct_option, explanation
       FROM test_questions
       WHERE test_id = ?
       ORDER BY question_order ASC, id ASC`,
      [test.id]
    );

    if (questions.length === 0) {
      return res.status(400).json({ error: "This test has no questions yet" });
    }

    const effectiveMode =
      test.duration_minutes === 0
        ? "untimed"
        : parsed.mode === "untimed" && test.allow_untimed_mode
        ? "untimed"
        : "timed";

    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;

    const answerKey = questions.map((q) => {
      const sel = parsed.answers[String(q.id)] || null;
      const isCorrect = sel ? sel === q.correct_option : false;
      if (sel) {
        if (isCorrect) correctCount += 1;
        else wrongCount += 1;
      } else {
        unansweredCount += 1;
      }
      return {
        id: q.id,
        question_order: q.question_order,
        question_text: q.question_text,
        options: {
          A: q.option_a,
          B: q.option_b,
          C: q.option_c,
          D: q.option_d,
        },
        selected_option: sel,
        correct_option: q.correct_option,
        is_correct: isCorrect,
        explanation: q.explanation || "",
      };
    });

    const rawScore =
      correctCount * test.marks_per_question - wrongCount * Number(test.negative_marks || 0);
    const score = Math.round(Math.max(0, rawScore) * 100) / 100;
    const maxScore = questions.length * test.marks_per_question;
    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 0;
    const attemptedCount = correctCount + wrongCount;
    const accuracy = attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 1000) / 10 : 0;
    const nowIso = new Date().toISOString();

    const inserted = await db.get(
      `INSERT INTO test_attempts (
        test_id, user_id, student_name, class_name, subject, chapter_topic, test_title,
        source_type, mode, total_questions, correct_count, wrong_count, unanswered_count,
        score, max_score, percentage, time_taken_seconds, submitted_at
      ) VALUES (?, ?, ?, ?, ?, '', ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING id`,
      [
        test.id,
        req.user.id,
        req.user.full_name,
        test.class_name,
        test.subject,
        test.title,
        effectiveMode,
        questions.length,
        correctCount,
        wrongCount,
        unansweredCount,
        score,
        maxScore,
        percentage,
        parsed.time_taken_seconds,
        nowIso,
      ]
    );

    const attempt = await db.get("SELECT * FROM test_attempts WHERE id = ?", [inserted.id]);

    const leaderboardInfo = await getClassLeaderboard({
      className: test.class_name,
      currentUserId: req.user.id,
      limit: 10,
    });

    return res.status(201).json({
      attempt: {
        ...attempt,
        accuracy,
      },
      answer_key: answerKey,
      class_rank: leaderboardInfo.my_rank,
      total_ranked_students: leaderboardInfo.total_students,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;

