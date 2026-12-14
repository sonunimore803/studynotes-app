import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Award,
  BookOpen,
  ClipboardCheck,
  Clock,
  Infinity as InfinityIcon,
  Loader2,
  Lock,
  Play,
  Sparkles,
  Wand2,
} from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { RazorpayPayModal } from "../../components/common/RazorpayPayModal";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";

export function MyTestsPage() {
  const { user, enrollments } = useAuth();
  const { publicSettings } = usePublicSettings();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [selectedClass, setSelectedClass] = useState(user?.target_class || "10th");
  const [selectedSubject, setSelectedSubject] = useState("ALL");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [payOpen, setPayOpen] = useState(false);

  // Auto-Generate Quiz Builder state
  const [genSubject, setGenSubject] = useState("");
  const [genTopic, setGenTopic] = useState("");
  const [genCount, setGenCount] = useState(10);
  const [genMode, setGenMode] = useState("timed");
  const [generating, setGenerating] = useState(false);

  const loadTests = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ class_name: selectedClass });
      if (selectedSubject !== "ALL") params.set("subject", selectedSubject);
      const res = await apiRequest(`/api/tests?${params.toString()}`);
      setData(res);

      const firstSub = res.subjects?.[0] || "Mathematics";
      setGenSubject((prev) => (prev && res.subjects?.includes(prev) ? prev : firstSub));
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [selectedClass, selectedSubject]);

  useEffect(() => {
    loadTests();
  }, [loadTests, enrollments.length]);

  // Suggest default chapter/topic when genSubject changes
  useEffect(() => {
    const topics = data?.topics_by_subject?.[genSubject] || [];
    if (topics.length > 0) {
      setGenTopic(topics[0]);
    } else if (genSubject) {
      setGenTopic(`${genSubject} Core Chapter Revision`);
    }
  }, [genSubject, data?.topics_by_subject]);

  const access = data?.access;
  const topicSuggestions = data?.topics_by_subject?.[genSubject] || [];

  const handleGenerateAndStart = async (e) => {
    e.preventDefault();
    if (!access?.unlocked) {
      setPayOpen(true);
      return;
    }
    if (!genSubject.trim() || !genTopic.trim()) {
      showToast("Please select a Subject and Chapter/Topic", "error");
      return;
    }
    setGenerating(true);
    try {
      const generated = await apiRequest("/api/tests/generate", {
        method: "POST",
        body: {
          class_name: selectedClass,
          subject: genSubject.trim(),
          chapter_topic: genTopic.trim(),
          question_count: Number(genCount),
          mode: genMode,
        },
      });
      navigate(`/my-tests/session/${generated.session_id}`, {
        state: { preloadedSession: generated },
      });
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <DashboardLayout
      title="My Tests"
      subtitle="Auto-Generate Syllabus-Aligned MCQ Tests Instantly (No Manual Waiting)"
      headerRight={
        <select
          value={selectedClass}
          onChange={(e) => {
            setSelectedClass(e.target.value);
            setSelectedSubject("ALL");
            setGenSubject("");
          }}
          className="rounded-xl bg-[#171512] border border-[#D4AF37]/35 px-3 py-1.5 text-xs font-bold text-[#E6C25A]"
          aria-label="Select Class"
        >
          {(publicSettings.valid_classes || []).map((cls) => (
            <option key={cls} value={cls}>
              Class {cls}
            </option>
          ))}
        </select>
      }
    >
      <div className="space-y-6">
        {!loading && access && !access.unlocked && (
          <div
            className={`sn-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              access.isExpired ? "border-[#F87171]/50 bg-[#2A1215]/40" : "border-[#D4AF37]/45"
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center text-[#E6C25A] shrink-0">
                {access.isExpired ? (
                  <AlertTriangle className="h-5 w-5 text-[#F87171]" />
                ) : (
                  <Lock className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="font-bold text-[#F5F3EF] text-sm sm:text-base">
                  {access.isExpired
                    ? `Class ${selectedClass} Access Expired`
                    : `Unlock Class ${selectedClass} Mock Tests`}
                </h2>
                <p className="text-xs text-[#A8A29E] mt-0.5">{access.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPayOpen(true)}
              className="sn-btn-gold text-xs sm:text-sm shrink-0"
            >
              <Sparkles className="h-4 w-4" />
              {access.isExpired ? `Renew — ₹${access.price_inr}` : `Unlock — ₹${access.price_inr}`}
            </button>
          </div>
        )}

        {/* Primary Feature: Dynamic Auto-Generate Test Builder */}
        <form
          onSubmit={handleGenerateAndStart}
          className="sn-card p-5 sm:p-7 border-[#D4AF37]/45 shadow-gold space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-[11px] font-bold text-[#E6C25A]">
                <Wand2 className="h-3.5 w-3.5" />
                Instant AI / Syllabus Test Generator
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-[#F5F3EF]">
                Generate &amp; Start Custom Mock Test (Class {selectedClass})
              </h2>
              <p className="text-xs text-[#A8A29E]">
                Pick any Subject &amp; Chapter/Topic for 10–20 syllabus-aligned MCQs with instant
                explanations. Temporary Q&amp;A are auto-purged after review.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
            {/* Class */}
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                1. Class (5th–12th)
              </label>
              <select
                value={selectedClass}
                onChange={(e) => {
                  setSelectedClass(e.target.value);
                  setGenSubject("");
                }}
                className="sn-input"
              >
                {(publicSettings.valid_classes || []).map((cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ))}
              </select>
            </div>

            {/* Subject */}
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                2. Subject
              </label>
              <select
                value={genSubject}
                onChange={(e) => setGenSubject(e.target.value)}
                className="sn-input"
              >
                {(data?.subjects || ["Mathematics", "Science", "English", "Social Science"]).map(
                  (sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  )
                )}
              </select>
            </div>

            {/* Question Count */}
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                3. Number of MCQs
              </label>
              <select
                value={genCount}
                onChange={(e) => setGenCount(Number(e.target.value))}
                className="sn-input"
              >
                <option value={10}>10 Questions (10 mins)</option>
                <option value={15}>15 Questions (15 mins)</option>
                <option value={20}>20 Questions (20 mins)</option>
              </select>
            </div>

            {/* Mode */}
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                4. Test Mode
              </label>
              <select
                value={genMode}
                onChange={(e) => setGenMode(e.target.value)}
                className="sn-input"
              >
                <option value="timed">Timed Exam Mode</option>
                <option value="untimed">Untimed Practice Mode</option>
              </select>
            </div>
          </div>

          {/* Chapter / Topic Input + Syllabus Quick-Pick Chips */}
          <div>
            <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
              5. Chapter or Topic Name
            </label>
            <input
              type="text"
              required
              value={genTopic}
              onChange={(e) => setGenTopic(e.target.value)}
              placeholder="e.g., Quadratic Equations, Chemical Reactions, Gauss Law..."
              className="sn-input"
            />
            {topicSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <span className="text-[11px] text-[#A8A29E] mr-1">Syllabus Chapters:</span>
                {topicSuggestions.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setGenTopic(t)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                      genTopic === t
                        ? "bg-[#D4AF37]/20 border-[#E6C25A] text-[#E6C25A]"
                        : "bg-[#12110E] border-[#D4AF37]/20 text-[#A8A29E] hover:text-[#F5F3EF]"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="text-xs text-[#A8A29E] flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#D4AF37]" />
              <span>
                Only your final Score &amp; Class Rank are saved — Q&amp;A auto-delete after review.
              </span>
            </div>

            {access?.unlocked ? (
              <button
                type="submit"
                disabled={generating}
                className="sn-btn-gold py-3 px-6 text-sm shrink-0"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating {genCount} MCQs...
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" />
                    Generate &amp; Start Test
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPayOpen(true)}
                className="sn-btn-gold py-3 px-6 text-sm shrink-0"
              >
                <Lock className="h-4 w-4" />
                Unlock Class {selectedClass} (₹{access?.price_inr || 49})
              </button>
            )}
          </div>
        </form>

        {/* Optional Admin Custom Tests Section */}
        {!loading && data?.tests?.length > 0 && (
          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#F5F3EF] flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-[#D4AF37]" />
                  Featured Educator Tests (Class {selectedClass})
                </h3>
                <p className="text-xs text-[#A8A29E]">
                  Optional custom tests curated directly by Admin
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.tests.map((test) => (
                <div key={test.id} className="sn-card p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-2.5 py-0.5 text-[11px] font-bold text-[#E6C25A]">
                        {test.subject} • Class {test.class_name}
                      </span>
                      {test.my_best_percentage !== null && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#E6C25A]">
                          <Award className="h-3.5 w-3.5" />
                          Best: {test.my_best_percentage}%
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-[#F5F3EF]">{test.title}</h3>
                    {test.description && (
                      <p className="text-xs text-[#A8A29E] leading-relaxed">{test.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#A8A29E]">
                      <span>{test.question_count} Questions</span>
                      <span>•</span>
                      <span>{test.max_score} Marks</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1 text-[#F5F3EF]">
                        {test.duration_minutes > 0 ? (
                          <>
                            <Clock className="h-3.5 w-3.5 text-[#D4AF37]" />
                            {test.duration_minutes} mins
                          </>
                        ) : (
                          <>
                            <InfinityIcon className="h-3.5 w-3.5 text-[#D4AF37]" />
                            Untimed Practice
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  {access?.unlocked ? (
                    <div className="flex flex-wrap gap-2.5 pt-2 border-t border-[#D4AF37]/15">
                      {test.duration_minutes > 0 && (
                        <button
                          type="button"
                          onClick={() => navigate(`/my-tests/${test.id}?mode=timed`)}
                          className="flex-1 sn-btn-outline text-xs py-2"
                        >
                          <Play className="h-3.5 w-3.5 text-[#E6C25A]" />
                          Timed ({test.duration_minutes}m)
                        </button>
                      )}
                      {(test.duration_minutes === 0 || test.allow_untimed_mode) && (
                        <button
                          type="button"
                          onClick={() => navigate(`/my-tests/${test.id}?mode=untimed`)}
                          className="flex-1 sn-btn-outline text-xs py-2"
                        >
                          <InfinityIcon className="h-3.5 w-3.5 text-[#E6C25A]" />
                          Untimed Practice
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPayOpen(true)}
                      className="sn-btn-outline text-xs py-2 w-full text-[#E6C25A]"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      {access?.isExpired ? "Renew Class to Attempt" : "Unlock Class to Attempt"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <RazorpayPayModal
        isOpen={payOpen}
        onClose={() => setPayOpen(false)}
        className={selectedClass}
        basePriceInr={access?.price_inr || 49}
        validityDays={access?.validity_days || 365}
        isRenewal={Boolean(access?.isExpired)}
        onSuccess={loadTests}
      />
    </DashboardLayout>
  );
}
