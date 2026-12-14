import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileQuestion,
  Lock,
  Sparkles,
  Trophy,
} from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { OnboardingModal } from "../../components/common/OnboardingModal";
import { RazorpayPayModal } from "../../components/common/RazorpayPayModal";
import { useAuth } from "../../context/AuthContext";

export function PortalPage() {
  const { user, enrollments } = useAuth();
  const [portal, setPortal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [payModal, setPayModal] = useState({
    open: false,
    className: "10th",
    priceInr: 49,
    validityDays: 365,
    isRenewal: false,
  });

  const loadPortal = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest("/api/student/portal");
      setPortal(data);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPortal();
  }, [loadPortal, enrollments.length, user?.target_class]);

  const sub = portal?.target_subscription;
  const stats = portal?.stats || {};
  const validityDaysTotal = sub?.validity_days || 365;
  const remainingPct = sub?.isActive
    ? Math.min(100, Math.max(4, Math.round((sub.remainingDays / validityDaysTotal) * 100)))
    : 0;

  const openCheckout = (cls, price, validity, isRenewal) => {
    setPayModal({
      open: true,
      className: cls,
      priceInr: price,
      validityDays: validity || 365,
      isRenewal: Boolean(isRenewal),
    });
  };

  return (
    <DashboardLayout
      title="My Portal & Performance"
      subtitle={`Target Class ${user?.target_class || ""} • 365-Day Academic Overview`}
    >
      <OnboardingModal />

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="sn-card p-5 h-28 animate-pulse bg-[#171512]" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* 365-Day Subscription Validity Banner */}
          <div className="sn-card p-5 sm:p-6 border-[#D4AF37]/40 shadow-gold">
            {sub?.isActive ? (
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-2 flex-1">
                  <div className="inline-flex items-center gap-2 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-xs font-bold text-[#E6C25A]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Class {portal.target_class} Unlocked • Active 365-Day Pass
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#F5F3EF]">
                    {sub.remainingDays} Days Remaining
                  </h2>
                  <p className="text-xs sm:text-sm text-[#A8A29E]">
                    Unlocked on{" "}
                    <span className="text-[#F5F3EF] font-medium">
                      {new Date(sub.purchasedAt).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>{" "}
                    • Valid until{" "}
                    <span className="text-[#E6C25A] font-semibold">
                      {new Date(sub.expiresAt).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </p>
                  <div className="max-w-md pt-1">
                    <div className="h-2 rounded-full bg-[#12110E] border border-[#D4AF37]/20 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#D4AF37] to-[#E6C25A]"
                        style={{ width: `${remainingPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Link to="/my-notes" className="sn-btn-gold text-sm">
                    <BookOpen className="h-4 w-4" />
                    Read Chapter Notes
                  </Link>
                  <Link to="/my-tests" className="sn-btn-outline text-sm">
                    <ClipboardCheck className="h-4 w-4" />
                    Take Mock Test
                  </Link>
                </div>
              </div>
            ) : sub?.isExpired ? (
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 rounded-full bg-[#2A1215] border border-[#F87171]/45 px-3 py-1 text-xs font-bold text-[#F87171]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    365-Day Access Expired — Locked
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#F5F3EF]">
                    Renew Class {portal.target_class} to Restore Access
                  </h2>
                  <p className="text-xs sm:text-sm text-[#A8A29E]">
                    Your 365-day pass expired on{" "}
                    <strong className="text-[#F87171]">
                      {new Date(sub.expiresAt).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </strong>
                    . Renew now for another full 365 days at ₹{sub.price_inr}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openCheckout(portal.target_class, sub.price_inr, sub.validity_days, true)
                  }
                  className="sn-btn-gold text-sm shrink-0"
                >
                  Renew Now — ₹{sub.price_inr} / 365 Days
                </button>
              </div>
            ) : (
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-xs font-bold text-[#E6C25A]">
                    <Lock className="h-3.5 w-3.5" />
                    Class {portal?.target_class} Not Yet Unlocked
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#F5F3EF]">
                    Unlock All Subjects for ₹{sub?.price_inr || 49} (365 Days)
                  </h2>
                  <p className="text-xs sm:text-sm text-[#A8A29E]">
                    Get instant access to all Handwritten Notes, Important Board Questions, and Mock
                    Tests for Class {portal?.target_class} valid for 365 full days.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5 shrink-0">
                  {stats.free_sample_count > 0 && (
                    <Link to="/my-notes" className="sn-btn-outline text-sm">
                      <BookOpen className="h-4 w-4 text-[#E6C25A]" />
                      Try Free Sample ({stats.free_sample_count})
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      openCheckout(
                        portal?.target_class || "10th",
                        sub?.price_inr || 49,
                        sub?.validity_days || 365,
                        false
                      )
                    }
                    className="sn-btn-gold text-sm"
                  >
                    <Sparkles className="h-4 w-4" />
                    Unlock Class {portal?.target_class} — ₹{sub?.price_inr || 49}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
            <div className="sn-card p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-[#A8A29E]">
                <span>Validity Left</span>
                <CalendarClock className="h-4 w-4 text-[#D4AF37]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#E6C25A]">
                {sub?.isActive ? `${sub.remainingDays}d` : "0d"}
              </div>
              <div className="text-[11px] text-[#A8A29E] mt-0.5">
                {sub?.isActive ? "Active subscription" : "Locked / Expired"}
              </div>
            </div>

            <div className="sn-card p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-[#A8A29E]">
                <span>Study PDFs</span>
                <FileQuestion className="h-4 w-4 text-[#D4AF37]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#F5F3EF]">
                {(stats.chapter_notes_count || 0) + (stats.board_questions_count || 0)}
              </div>
              <div className="text-[11px] text-[#A8A29E] mt-0.5">
                {stats.chapter_notes_count || 0} Notes • {stats.board_questions_count || 0} Board Qs
              </div>
            </div>

            <div className="sn-card p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-[#A8A29E]">
                <span>Tests Attempted</span>
                <ClipboardCheck className="h-4 w-4 text-[#D4AF37]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#F5F3EF]">
                {stats.tests_attempted || 0}
              </div>
              <div className="text-[11px] text-[#A8A29E] mt-0.5">
                {stats.tests_count || 0} tests in Class {portal?.target_class}
              </div>
            </div>

            <div className="sn-card p-4 sm:p-5">
              <div className="flex items-center justify-between text-xs text-[#A8A29E]">
                <span>Class Rank &amp; Avg</span>
                <Trophy className="h-4 w-4 text-[#D4AF37]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#E6C25A]">
                {portal?.leaderboard?.my_rank ? `#${portal.leaderboard.my_rank}` : `${stats.avg_percentage || 0}%`}
              </div>
              <div className="text-[11px] text-[#A8A29E] mt-0.5">
                {portal?.leaderboard?.my_rank
                  ? `of ${portal.leaderboard.total_students} • Avg ${stats.avg_percentage || 0}%`
                  : `Best: ${stats.best_percentage || 0}%`}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
            {/* Subject Overview */}
            <div className="lg:col-span-7 sn-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#F5F3EF]">
                  Class {portal?.target_class} Subjects &amp; Modules
                </h3>
                <Link
                  to="/my-notes"
                  className="text-xs font-semibold text-[#E6C25A] inline-flex items-center gap-1 hover:underline"
                >
                  Open My Notes <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {portal?.subjects_summary?.length ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {portal.subjects_summary.map((s) => (
                    <Link
                      key={s.subject}
                      to={`/my-notes?subject=${encodeURIComponent(s.subject)}`}
                      className="sn-card-inset p-4 hover:border-[#D4AF37]/50 transition block"
                    >
                      <div className="font-bold text-sm text-[#F5F3EF]">{s.subject}</div>
                      <div className="mt-1.5 flex items-center gap-3 text-xs text-[#A8A29E]">
                        <span>{s.chapter_notes} Chapter Notes</span>
                        <span>•</span>
                        <span className="text-[#E6C25A]">
                          {s.board_questions} Board Qs
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#A8A29E]">
                  Study materials for Class {portal?.target_class} are being updated.
                </p>
              )}
            </div>

            {/* Class-wise Leaderboard & Recent Test Results */}
            <div className="lg:col-span-5 space-y-6">
              <div className="sn-card p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#F5F3EF] flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-[#E6C25A]" />
                    Class {portal?.target_class} Leaderboard
                  </h3>
                  <Link
                    to="/my-results"
                    className="text-xs font-semibold text-[#E6C25A] inline-flex items-center gap-1 hover:underline"
                  >
                    Full Ranks <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {portal?.leaderboard?.leaderboard?.length ? (
                  <div className="space-y-2">
                    {portal.leaderboard.leaderboard.slice(0, 5).map((entry) => (
                      <div
                        key={entry.student_id}
                        className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                          entry.is_me
                            ? "bg-[#D4AF37]/15 border-[#E6C25A]/55"
                            : "bg-[#12110E] border-[#D4AF37]/20"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="h-6 w-6 rounded-md bg-[#171512] border border-[#D4AF37]/30 flex items-center justify-center text-[11px] font-extrabold text-[#E6C25A] shrink-0">
                            #{entry.rank}
                          </span>
                          <span className="text-xs sm:text-sm font-bold text-[#F5F3EF] truncate">
                            {entry.student_name}
                            {entry.is_me ? " (You)" : ""}
                          </span>
                        </div>
                        <span className="text-xs font-extrabold text-[#E6C25A] shrink-0">
                          {entry.avg_percentage}% ({entry.total_score} pts)
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#A8A29E]">
                    Attempt a mock test to rank on the Class {portal?.target_class} Leaderboard.
                  </p>
                )}
              </div>

              <div className="sn-card p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#F5F3EF]">Recent Test Results</h3>
                  <Link
                    to="/my-results"
                    className="text-xs font-semibold text-[#E6C25A] inline-flex items-center gap-1 hover:underline"
                  >
                    All Results <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {portal?.recent_attempts?.length ? (
                  <div className="space-y-2.5">
                    {portal.recent_attempts.map((a) => (
                      <Link
                        key={a.id}
                        to="/my-results"
                        className="sn-card-inset p-3.5 flex items-center justify-between gap-3 hover:border-[#D4AF37]/45 transition"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#F5F3EF] truncate">
                            {a.test_title}
                          </div>
                          <div className="text-[11px] text-[#A8A29E]">
                            {a.subject} • Score {a.score}/{a.max_score}
                          </div>
                        </div>
                        <span className="rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-2.5 py-1 text-xs font-bold text-[#E6C25A] shrink-0">
                          {a.percentage}%
                        </span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="sn-card-inset p-5 text-center space-y-2">
                    <p className="text-xs text-[#A8A29E]">No mock tests attempted yet.</p>
                    <Link to="/my-tests" className="sn-btn-outline text-xs py-2 px-4">
                      Generate &amp; Start Test
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* All Classes Quick Unlock Strip */}
          <div className="sn-card p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#F5F3EF]">
                All Classes (5th to 12th) — Subscription Status
              </h3>
              <p className="text-xs text-[#A8A29E]">
                Unlock additional classes anytime (365-day validity per class).
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {(portal?.catalog || []).map((c) => {
                const match = enrollments.find((e) => e.class_name === c.class_name);
                const isActive = match?.is_active;
                const isExpired = match && !match.is_active;
                return (
                  <div key={c.class_name} className="sn-card-inset p-3.5 flex flex-col justify-between gap-2.5">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-[#F5F3EF]">Class {c.class_name}</span>
                        <span className="text-xs font-bold text-[#E6C25A]">₹{c.price_inr}</span>
                      </div>
                      <div className="text-[11px] text-[#A8A29E] mt-0.5">
                        {c.notes_count} PDFs • {c.tests_count} Tests
                      </div>
                    </div>

                    {isActive ? (
                      <Link
                        to={`/my-notes?class=${c.class_name}`}
                        className="rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 py-1.5 text-center text-[11px] font-bold text-[#E6C25A]"
                      >
                        Active ({match.remaining_days}d left)
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openCheckout(c.class_name, c.price_inr, c.validity_days, isExpired)}
                        className="rounded-lg bg-[#1E1B16] border border-[#D4AF37]/30 hover:border-[#E6C25A] py-1.5 text-[11px] font-bold text-[#F5F3EF] transition"
                      >
                        {isExpired ? `Renew ₹${c.price_inr}` : `Unlock ₹${c.price_inr}`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <RazorpayPayModal
        isOpen={payModal.open}
        onClose={() => setPayModal((p) => ({ ...p, open: false }))}
        className={payModal.className}
        basePriceInr={payModal.priceInr}
        validityDays={payModal.validityDays}
        isRenewal={payModal.isRenewal}
        onSuccess={loadPortal}
      />
    </DashboardLayout>
  );
}
