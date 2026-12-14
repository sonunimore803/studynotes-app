import { getDb } from "../db/connection.js";

/**
 * Computes class-wise student leaderboard ranked by average percentage, then total score.
 */
export async function getClassLeaderboard({
  className,
  subject = "ALL",
  currentUserId = null,
  limit = 50,
}) {
  const db = getDb();
  const hasSubjectFilter = subject && subject !== "ALL";

  let sql = `
    SELECT ta.user_id AS student_id,
           MAX(COALESCE(NULLIF(ta.student_name, ''), u.full_name, 'Student')) AS student_name,
           MAX(ta.class_name) AS class_name,
           COUNT(*) AS tests_attempted,
           ROUND(CAST(SUM(ta.score) AS NUMERIC), 2) AS total_score,
           ROUND(CAST(SUM(ta.max_score) AS NUMERIC), 2) AS total_marks,
           ROUND(CAST(AVG(ta.percentage) AS NUMERIC), 1) AS avg_percentage,
           ROUND(CAST(MAX(ta.percentage) AS NUMERIC), 1) AS best_percentage,
           MAX(ta.submitted_at) AS last_attempt_at
    FROM test_attempts ta
    LEFT JOIN users u ON u.id = ta.user_id
    WHERE ta.class_name = ?
  `;
  const params = [className];

  if (hasSubjectFilter) {
    sql += " AND LOWER(ta.subject) = LOWER(?)";
    params.push(subject);
  }

  sql += `
    GROUP BY ta.user_id
    ORDER BY avg_percentage DESC, total_score DESC, tests_attempted DESC, last_attempt_at ASC
  `;

  const rows = await db.all(sql, params);

  const ranked = rows.map((row, idx) => ({
    rank: idx + 1,
    student_id: row.student_id,
    student_name: row.student_name,
    class_name: row.class_name,
    tests_attempted: Number(row.tests_attempted),
    total_score: Number(row.total_score),
    total_marks: Number(row.total_marks),
    avg_percentage: Number(row.avg_percentage),
    best_percentage: Number(row.best_percentage),
    last_attempt_at: row.last_attempt_at,
    is_me: currentUserId ? row.student_id === currentUserId : false,
  }));

  const myEntry = currentUserId
    ? ranked.find((r) => r.student_id === currentUserId) || null
    : null;

  return {
    class_name: className,
    subject: hasSubjectFilter ? subject : "ALL",
    total_students: ranked.length,
    my_rank: myEntry ? myEntry.rank : null,
    my_entry: myEntry,
    leaderboard: ranked.slice(0, limit),
  };
}
