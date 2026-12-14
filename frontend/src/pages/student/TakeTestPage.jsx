import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  Infinity as InfinityIcon,
  Send,
  ShieldCheck,
  Trophy,
  XCircle,
} from "lucide-react";
import { apiRequest, getAuthToken } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useToast } from "../../context/ToastContext";

export function TakeTestPage() {
  const { testId, sessionId } = useParams();
  const isEphemeral = Boolean(sessionId);
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const requestedMode = searchParams.get("mode") || "timed";
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [test, setTest] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [flagged, setFlagged] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [mode, setMode] = useState("timed");
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resultData, setResultData] = useState(null);
  const [purging, setPurging] = useState(false);

  const submittedRef = useRef(false);
  const cleanedUpRef = useRef(false);

  useEffect(() => {
    const preloaded = location.state?.preloadedSession;
    if (isEphemeral && preloaded && preloaded.session_id === sessionId) {
      setTest(preloaded.test);
      setQuestions(preloaded.questions || []);
      const effective = preloaded.test.mode === "untimed" || preloaded.test.duration_minutes === 0
        ? "untimed"
        : "timed";
      setMode(effective);
      if (effective === "timed") {
        setSecondsLeft(preloaded.test.duration_minutes * 60);
      }
      setLoading(false);
      return;
    }

    setLoading(true);
    const url = isEphemeral
      ? `/api/tests/session/${sessionId}/start`
      : `/api/tests/${testId}/start`;

    apiRequest(url)
      .then((data) => {
        setTest(data.test);
        setQuestions(data.questions || []);
        const effective =
          data.test.duration_minutes === 0
            ? "untimed"
            : requestedMode === "untimed" && data.test.allow_untimed_mode
            ? "untimed"
            : data.test.mode === "untimed"
            ? "untimed"
            : "timed";
        setMode(effective);
        if (effective === "timed") {
          setSecondsLeft(data.test.duration_minutes * 60);
        }
      })
      .catch((err) => {
        showToast(err.message, "error");
        navigate("/my-tests");
      })
      .finally(() => setLoading(false));
  }, [isEphemeral, sessionId, testId, requestedMode, location.state, navigate, showToast]);

  const purgeEphemeralFromDb = useCallback(
    (useKeepalive = false) => {
      if (!isEphemeral || !sessionId || cleanedUpRef.current || !submittedRef.current) return;
      cleanedUpRef.current = true;
      const token = getAuthToken();
      const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
      if (useKeepalive) {
        fetch(`${apiBase}/api/tests/session/${sessionId}/cleanup`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          keepalive: true,
        }).catch(() => {});
      } else {
        return apiRequest(`/api/tests/session/${sessionId}/cleanup`, {
          method: "POST",
        }).catch(() => {});
      }
    },
    [isEphemeral, sessionId]
  );

  // Auto-Cleanup Rule: Purge temporary Q&A if student leaves the review page or closes tab
  useEffect(() => {
    const onPageHide = () => {
      if (submittedRef.current && isEphemeral) {
        purgeEphemeralFromDb(true);
      }
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      if (submittedRef.current && isEphemeral) {
        purgeEphemeralFromDb(true);
      }
    };
  }, [isEphemeral, purgeEphemeralFromDb]);

  const handleSubmit = useCallback(
    async (isAutoTimeout = false) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      try {
        const endpoint = isEphemeral
          ? `/api/tests/session/${sessionId}/submit`
          : `/api/tests/${testId}/submit`;
        const res = await apiRequest(endpoint, {
          method: "POST",
          body: {
            mode,
            time_taken_seconds: elapsedSeconds,
            answers,
          },
        });
        setResultData(res);
        showToast(
          isAutoTimeout
            ? "Time up! Test graded & score saved to Leaderboard."
            : "Test submitted! Review your Answer Key below.",
          "success"
        );
      } catch (err) {
        submittedRef.current = false;
        showToast(err.message, "error");
      } finally {
        setSubmitting(false);
      }
    },
    [isEphemeral, sessionId, testId, mode, elapsedSeconds, answers, showToast]
  );

  useEffect(() => {
    if (loading || resultData || !test) return;
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
      if (mode === "timed") {
        setSecondsLeft((prev) => {
          if (prev === null) return null;
          if (prev <= 1) {
            clearInterval(timer);
            handleSubmit(true);
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [loading, resultData, test, mode, handleSubmit]);

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const handleDoneAndPurge = async (destination) => {
    setPurging(true);
    try {
      await purgeEphemeralFromDb(false);
      if (isEphemeral) {
        showToast("Temporary Q&A cleaned up! Score & Rank retained in My Results.", "info");
      }
    } finally {
      setPurging(false);
      navigate(destination);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Preparing Your Test..." subtitle="Loading syllabus-aligned MCQs">
        <div className="sn-card p-8 h-64 animate-pulse" />
      </DashboardLayout>
    );
  }

  // Instant Graded Result + Full Answer Key Review Screen
  if (resultData) {
    const { attempt, answer_key, class_rank, total_ranked_students } = resultData;
    const accuracy =
      attempt.accuracy !== undefined
        ? attempt.accuracy
        : attempt.correct_count + attempt.wrong_count > 0
        ? Math.round((attempt.correct_count / (attempt.correct_count + attempt.wrong_count)) * 1000) / 10
        : 0;

    return (
      <DashboardLayout
        title="Test Submitted — Instant Result & Answer Key"
        subtitle={`${attempt.test_title} • Class ${attempt.class_name}`}
      >
        <div className="space-y-6">
          <div className="sn-card p-6 border-[#D4AF37]/45 shadow-gold space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 w-full">
              <div className="sn-card-inset p-4 text-center">
                <div className="text-xs text-[#A8A29E]">Total Score</div>
                <div className="text-xl sm:text-2xl font-extrabold text-[#E6C25A] mt-1">
                  {attempt.score} / {attempt.max_score}
                </div>
                <div className="text-[11px] text-[#A8A29E]">{attempt.percentage}%</div>
              </div>
              <div className="sn-card-inset p-4 text-center">
                <div className="text-xs text-[#A8A29E]">Accuracy</div>
                <div className="text-xl sm:text-2xl font-extrabold text-[#F5F3EF] mt-1">
                  {accuracy}%
                </div>
                <div className="text-[11px] text-emerald-400">
                  {attempt.correct_count} Right • {attempt.wrong_count} Wrong
                </div>
              </div>
              <div className="sn-card-inset p-4 text-center">
                <div className="text-xs text-[#A8A29E]">Time Taken</div>
                <div className="text-xl sm:text-2xl font-extrabold text-[#F5F3EF] mt-1">
                  {formatTimer(attempt.time_taken_seconds || 0)}
                </div>
                <div className="text-[11px] text-[#A8A29E] uppercase">{attempt.mode}</div>
              </div>
              <div className="sn-card-inset p-4 text-center">
                <div className="text-xs text-[#A8A29E]">Skipped</div>
                <div className="text-xl sm:text-2xl font-extrabold text-[#A8A29E] mt-1">
                  {attempt.unanswered_count}
                </div>
                <div className="text-[11px] text-[#A8A29E]">
                  of {attempt.total_questions} Qs
                </div>
              </div>
              <div className="sn-card-inset p-4 text-center col-span-2 sm:col-span-1 border-[#D4AF37]/40">
                <div className="text-xs text-[#E6C25A] flex items-center justify-center gap-1">
                  <Trophy className="h-3.5 w-3.5" />
                  Class Rank
                </div>
                <div className="text-xl sm:text-2xl font-extrabold text-[#E6C25A] mt-1">
                  #{class_rank || 1}
                </div>
                <div className="text-[11px] text-[#A8A29E]">
                  of {total_ranked_students || 1} in Class {attempt.class_name}
                </div>
              </div>
            </div>

            {isEphemeral && (
              <div className="rounded-xl bg-[#12110E] border border-[#D4AF37]/25 px-4 py-3 flex items-center gap-2.5 text-xs text-[#A8A29E]">
                <ShieldCheck className="h-4 w-4 text-[#D4AF37] shrink-0" />
                <span>
                  Review your Answer Key below. Clicking{" "}
                  <strong className="text-[#F5F3EF]">Done / Close Review</strong> permanently
                  purges temporary questions &amp; answers from the database while keeping your
                  Score &amp; Class Rank.
                </span>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={purging}
                onClick={() => handleDoneAndPurge("/my-results")}
                className="sn-btn-gold text-xs sm:text-sm"
              >
                <CheckCircle2 className="h-4 w-4" />
                {purging ? "Closing Review..." : "Done / Close Review & View Leaderboard"}
              </button>
              <button
                type="button"
                disabled={purging}
                onClick={() => handleDoneAndPurge("/my-tests")}
                className="sn-btn-outline text-xs sm:text-sm"
              >
                Take Another Test
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-bold text-[#F5F3EF]">
              Answer Key &amp; Explanations (Review Before Closing)
            </h2>
            {answer_key.map((item, idx) => (
              <div key={item.id} className="sn-card p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="text-sm sm:text-base font-bold text-[#F5F3EF]">
                    Q{idx + 1}. {item.question_text}
                  </div>
                  {item.is_correct ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-1 text-xs font-bold text-emerald-300 shrink-0">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Correct
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#2A1215] border border-[#F87171]/45 px-2.5 py-1 text-xs font-bold text-[#F87171] shrink-0">
                      <XCircle className="h-3.5 w-3.5" />
                      {item.selected_option ? "Wrong" : "Skipped"}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                  {["A", "B", "C", "D"].map((optKey) => {
                    const isRight = item.correct_option === optKey;
                    const isPicked = item.selected_option === optKey;
                    const cls = isRight
                      ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-200"
                      : isPicked && !isRight
                      ? "bg-[#2A1215] border-[#F87171]/50 text-[#F87171]"
                      : "bg-[#12110E] border-[#D4AF37]/20 text-[#A8A29E]";
                    return (
                      <div key={optKey} className={`rounded-xl border px-3.5 py-2.5 ${cls}`}>
                        <span className="font-bold mr-2">{optKey}.</span>
                        {item.options[optKey]}
                      </div>
                    );
                  })}
                </div>

                {item.explanation && (
                  <div className="rounded-xl bg-[#12110E] border border-[#D4AF37]/25 p-3 text-xs text-[#A8A29E]">
                    <span className="font-bold text-[#E6C25A]">Explanation: </span>
                    {item.explanation}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const q = questions[currentIndex];
  const answeredCount = Object.values(answers).filter(Boolean).length;

  return (
    <DashboardLayout
      title={test?.title || "Mock Test"}
      subtitle={`${test?.subject} • Class ${test?.class_name} • ${answeredCount}/${questions.length} Answered`}
      headerRight={
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#171512] border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-bold text-[#E6C25A]">
            {mode === "timed" ? (
              <>
                <Clock className="h-3.5 w-3.5" />
                <span>{formatTimer(secondsLeft ?? 0)}</span>
              </>
            ) : (
              <>
                <InfinityIcon className="h-3.5 w-3.5" />
                <span>Untimed ({formatTimer(elapsedSeconds)})</span>
              </>
            )}
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
        <div className="lg:col-span-8 sn-card p-5 sm:p-7 flex flex-col justify-between space-y-6">
          {q ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E6C25A]">
                  Question {currentIndex + 1} of {questions.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFlagged((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold border ${
                    flagged[q.id]
                      ? "bg-[#D4AF37]/20 border-[#D4AF37] text-[#E6C25A]"
                      : "bg-[#12110E] border-[#D4AF37]/20 text-[#A8A29E]"
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  {flagged[q.id] ? "Flagged" : "Flag for Review"}
                </button>
              </div>

              <h2 className="text-base sm:text-xl font-bold text-[#F5F3EF] leading-snug">
                {q.question_text}
              </h2>

              <div className="space-y-3">
                {[
                  { key: "A", text: q.option_a },
                  { key: "B", text: q.option_b },
                  { key: "C", text: q.option_c },
                  { key: "D", text: q.option_d },
                ].map((opt) => {
                  const selected = answers[String(q.id)] === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({ ...prev, [String(q.id)]: opt.key }))
                      }
                      className={`w-full flex items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left text-sm transition ${
                        selected
                          ? "bg-[#D4AF37]/20 border-[#E6C25A] text-[#F5F3EF] shadow-gold"
                          : "bg-[#12110E] border-[#D4AF37]/20 text-[#A8A29E] hover:border-[#D4AF37]/50 hover:text-[#F5F3EF]"
                      }`}
                    >
                      <span
                        className={`h-7 w-7 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                          selected
                            ? "bg-[#E6C25A] text-[#0B0A08]"
                            : "bg-[#171512] border border-[#D4AF37]/25 text-[#E6C25A]"
                        }`}
                      >
                        {opt.key}
                      </span>
                      <span className="font-medium">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="pt-4 border-t border-[#D4AF37]/20 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="sn-btn-outline text-xs py-2 px-3.5 disabled:opacity-40"
              >
                <ArrowLeft className="h-4 w-4" />
                Previous
              </button>
              <button
                type="button"
                disabled={currentIndex >= questions.length - 1}
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                className="sn-btn-outline text-xs py-2 px-3.5 disabled:opacity-40"
              >
                Next
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit(false)}
              className="sn-btn-gold text-xs sm:text-sm py-2.5 px-5"
            >
              <Send className="h-4 w-4" />
              {submitting ? "Grading..." : "Submit Test"}
            </button>
          </div>
        </div>

        {/* Question Navigator Palette */}
        <div className="lg:col-span-4 sn-card p-5 space-y-4 h-fit">
          <h3 className="text-sm font-bold text-[#F5F3EF]">Question Palette</h3>
          <div className="grid grid-cols-5 sm:grid-cols-5 gap-2 w-full">
            {questions.map((item, idx) => {
              const isCurrent = idx === currentIndex;
              const isAnswered = Boolean(answers[String(item.id)]);
              const isFlagged = Boolean(flagged[item.id]);

              let btnCls = "bg-[#12110E] border-[#D4AF37]/20 text-[#A8A29E]";
              if (isAnswered) btnCls = "bg-[#D4AF37]/25 border-[#D4AF37] text-[#E6C25A]";
              if (isFlagged) btnCls = "bg-amber-500/20 border-amber-400 text-amber-300";
              if (isCurrent) btnCls += " ring-2 ring-[#E6C25A]";

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-10 rounded-xl border text-xs font-bold transition ${btnCls}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] text-[#A8A29E] space-y-1 pt-2 border-t border-[#D4AF37]/15">
            <div>Marks per question: +{test?.marks_per_question || 1}</div>
            <div>Negative marks: {test?.negative_marks || 0}</div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
