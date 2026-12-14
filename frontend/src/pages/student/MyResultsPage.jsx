import { useCallback, useEffect, useState } from "react";
import { Award, Clock, Crown, Medal, ShieldCheck, Trophy } from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";

function formatDuration(secs) {
  if (!secs) return "—";
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function MyResultsPage() {
  const { user } = useAuth();
  const { publicSettings } = usePublicSettings();

  const [selectedClass, setSelectedClass] = useState(user?.target_class || "10th");
  const [selectedSubject, setSelectedSubject] = useState("ALL");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadResults = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        class_name: selectedClass,
        subject: selectedSubject,
      });
      const res = await apiRequest(`/api/tests/results/my?${params.toString()}`);
      setData(res);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [selectedClass, selectedSubject]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  const summary = data?.summary || {};
  const leaderboard = data?.leaderboard;

  return (
    <DashboardLayout
      title="My Results & Class Leaderboard"
      subtitle="Score History & Live Class-Wise Student Ranking"
      headerRight={
        <select
          value={selectedClass}
          onChange={(e) => {
            setSelectedClass(e.target.value);
            setSelectedSubject("ALL");
          }}
          className="rounded-xl bg-[#171512] border border-[#D4AF37]/35 px-3 py-1.5 text-xs font-bold text-[#E6C25A]"
          aria-label="Filter Leaderboard Class"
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
        {/* Top Summary Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
          <div className="sn-card p-4 sm:p-5">
            <div className="text-xs text-[#A8A29E]">Tests Attempted</div>
            <div className="text-xl sm:text-2xl font-extrabold text-[#F5F3EF] mt-1">
              {summary.total_attempts || 0}
            </div>
          </div>
          <div className="sn-card p-4 sm:p-5">
            <div className="text-xs text-[#A8A29E]">Average Score</div>
            <div className="text-xl sm:text-2xl font-extrabold text-[#E6C25A] mt-1">
              {summary.avg_percentage || 0}%
            </div>
          </div>
          <div className="sn-card p-4 sm:p-5">
            <div className="text-xs text-[#A8A29E]">Best Score</div>
            <div className="text-xl sm:text-2xl font-extrabold text-emerald-400 mt-1">
              {summary.best_percentage || 0}%
            </div>
          </div>
          <div className="sn-card p-4 sm:p-5 border-[#D4AF37]/45">
            <div className="flex items-center justify-between text-xs text-[#E6C25A]">
              <span>Class {selectedClass} Rank</span>
              <Trophy className="h-4 w-4" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-[#E6C25A] mt-1">
              {summary.my_class_rank ? `#${summary.my_class_rank}` : "—"}
            </div>
            <div className="text-[11px] text-[#A8A29E]">
              {summary.total_ranked_students
                ? `out of ${summary.total_ranked_students} student(s)`
                : "Attempt a test to rank"}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
          {/* Class-Wise Student Rank & Leaderboard */}
          <div className="lg:col-span-6 sn-card p-5 sm:p-6 space-y-4 h-fit">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm sm:text-base">
                <Crown className="h-4 w-4" />
                <span>Class {selectedClass} Leaderboard</span>
              </div>
              {data?.leaderboard_subjects?.length > 0 && (
                <select
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  className="rounded-xl bg-[#12110E] border border-[#D4AF37]/30 px-2.5 py-1 text-xs text-[#F5F3EF]"
                >
                  <option value="ALL">All Subjects</option>
                  {data.leaderboard_subjects.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {loading ? (
              <div className="h-40 rounded-xl bg-[#12110E] animate-pulse" />
            ) : leaderboard?.leaderboard?.length ? (
              <div className="space-y-2.5">
                {leaderboard.leaderboard.map((entry) => {
                  const isTop3 = entry.rank <= 3;
                  return (
                    <div
                      key={entry.student_id}
                      className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                        entry.is_me
                          ? "bg-[#D4AF37]/15 border-[#E6C25A]/60"
                          : "bg-[#12110E] border-[#D4AF37]/20"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-8 w-8 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                            entry.rank === 1
                              ? "bg-[#E6C25A] text-[#0B0A08]"
                              : entry.rank === 2
                              ? "bg-stone-300 text-[#0B0A08]"
                              : entry.rank === 3
                              ? "bg-amber-700 text-[#F5F3EF]"
                              : "bg-[#171512] border border-[#D4AF37]/25 text-[#A8A29E]"
                          }`}
                        >
                          {isTop3 ? <Medal className="h-4 w-4" /> : `#${entry.rank}`}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-[#F5F3EF] truncate">
                              {entry.student_name}
                            </span>
                            {entry.is_me && (
                              <span className="rounded-full bg-[#D4AF37]/25 border border-[#E6C25A]/50 px-2 py-0.5 text-[10px] font-bold text-[#E6C25A]">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#A8A29E]">
                            Rank #{entry.rank} • {entry.tests_attempted} test(s) •{" "}
                            {entry.total_score}/{entry.total_marks} pts
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-[#E6C25A]">
                          {entry.avg_percentage}%
                        </div>
                        <div className="text-[10px] text-[#A8A29E]">
                          Best {entry.best_percentage}%
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="sn-card-inset p-6 text-center text-xs text-[#A8A29E]">
                No ranked students in Class {selectedClass} yet. Complete a test to claim Rank #1!
              </div>
            )}
          </div>

          {/* Lightweight Score History */}
          <div className="lg:col-span-6 sn-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm sm:text-base">
                <Award className="h-4 w-4" />
                <span>My Score History</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#A8A29E]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
                Q&amp;A auto-purged
              </span>
            </div>

            {loading ? (
              <div className="h-40 rounded-xl bg-[#12110E] animate-pulse" />
            ) : data?.results?.length ? (
              <div className="space-y-3">
                {data.results.map((r) => (
                  <div key={r.id} className="sn-card-inset p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-[#E6C25A] uppercase">
                          Class {r.class_name} • {r.subject} • {r.mode}
                        </div>
                        <h3 className="text-sm sm:text-base font-bold text-[#F5F3EF] truncate mt-0.5">
                          {r.test_title}
                        </h3>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-base font-extrabold text-[#E6C25A]">
                          {r.score}/{r.max_score}
                        </div>
                        <div className="text-xs font-bold text-[#F5F3EF]">{r.percentage}%</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#D4AF37]/15 text-xs text-[#A8A29E]">
                      <div className="flex items-center gap-3">
                        <span className="text-emerald-400 font-semibold">
                          ✓ {r.correct_count}
                        </span>
                        <span className="text-[#F87171] font-semibold">✕ {r.wrong_count}</span>
                        <span>{r.unanswered_count} skipped</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#D4AF37]" />
                          {formatDuration(r.time_taken_seconds)}
                        </span>
                        <span>
                          {new Date(r.submitted_at).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="sn-card-inset p-8 text-center space-y-2">
                <Award className="h-8 w-8 text-[#D4AF37] mx-auto" />
                <h3 className="font-bold text-[#F5F3EF]">No Test Attempts Yet</h3>
                <p className="text-xs text-[#A8A29E]">
                  Generate a mock test in My Tests to see your scores and climb the Class{" "}
                  {selectedClass} Leaderboard.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
