import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Lock,
  Phone,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";
import { PublicLayout } from "../../components/layout/PublicLayout";

export function LandingPage() {
  const { user } = useAuth();
  const { publicSettings, classesCatalog } = usePublicSettings();
  const [selectedClass, setSelectedClass] = useState("10th");

  const activeClassObj =
    classesCatalog.find((c) => c.class_name === selectedClass) ||
    classesCatalog[0] || {
      class_name: "10th",
      label: "Class 10th",
      price_inr: publicSettings.default_class_price || 49,
      validity_days: publicSettings.validity_days || 365,
      notes_count: 8,
      tests_count: 2,
      subjects: [],
      description: "Complete Board Exam Chapter Notes, PYQs & Mock Tests for Class 10th",
    };

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="relative overflow-hidden px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:pt-16 sm:pb-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 h-80 w-full md:w-[44rem] rounded-full bg-[#D4AF37]/10 blur-[110px]"
        />
        <div className="max-w-6xl mx-auto grid lg:grid-cols-12 gap-10 items-center relative">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/35 bg-[#171512] px-3.5 py-1.5 text-xs font-semibold text-[#E6C25A]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{publicSettings.academic_session} • Classes 5th to 12th</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#F5F3EF] leading-[1.12]">
              Board-Focused{" "}
              <span className="bg-gradient-to-r from-[#E6C25A] via-[#D4AF37] to-[#FAF0C8] bg-clip-text text-transparent">
                Study Notes &amp; Important Questions
              </span>{" "}
              for Every Class.
            </h1>

            <p className="text-base sm:text-lg text-[#A8A29E] max-w-2xl leading-relaxed">
              {publicSettings.hero_tagline}. Unlock all subjects, chapter-wise revision PDFs,
              top repeated board questions, and instant-scoring MCQ mock tests for{" "}
              <strong className="text-[#F5F3EF]">
                {publicSettings.validity_days} days
              </strong>{" "}
              starting at just{" "}
              <strong className="text-[#E6C25A]">
                ₹{publicSettings.default_class_price} per class
              </strong>
              .
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <Link
                to={user ? (user.role === "admin" ? "/admin" : "/portal") : "/register"}
                className="sn-btn-gold py-3.5 px-6 text-sm sm:text-base"
              >
                {user
                  ? "Open My Student Portal"
                  : `Get Full Class Access — ₹${publicSettings.default_class_price}/yr`}
                <ArrowRight className="h-4 w-4" />
              </Link>
              {!user && (
                <Link
                  to="/login"
                  className="sn-btn-outline py-3.5 px-6 text-sm sm:text-base"
                >
                  Existing Student Sign In
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 max-w-lg w-full">
              <div className="sn-card-inset p-3 text-center">
                <div className="text-lg sm:text-xl font-extrabold text-[#E6C25A]">5th–12th</div>
                <div className="text-[11px] text-[#A8A29E]">All Classes</div>
              </div>
              <div className="sn-card-inset p-3 text-center">
                <div className="text-lg sm:text-xl font-extrabold text-[#E6C25A]">
                  ₹{publicSettings.default_class_price}
                </div>
                <div className="text-[11px] text-[#A8A29E]">All Subjects</div>
              </div>
              <div className="sn-card-inset p-3 text-center">
                <div className="text-lg sm:text-xl font-extrabold text-[#E6C25A]">
                  {publicSettings.validity_days} Days
                </div>
                <div className="text-[11px] text-[#A8A29E]">Full Validity</div>
              </div>
            </div>
          </div>

          {/* Right Highlight Card */}
          <div className="lg:col-span-5">
            <div className="sn-card p-6 sm:p-7 shadow-gold border-[#D4AF37]/35">
              <div className="flex items-center gap-4 pb-5 border-b border-[#D4AF37]/20">
                <img
                  src="/logo.png"
                  alt="StudyNotes Emblem"
                  className="h-14 w-14 rounded-full ring-1 ring-[#D4AF37]/60 bg-[#0B0A08]"
                />
                <div>
                  <div className="font-display font-bold text-lg text-[#E6C25A]">
                    StudyNotes Pass
                  </div>
                  <div className="text-xs text-[#A8A29E]">
                    studynotes.space • Instant Razorpay Unlock
                  </div>
                </div>
              </div>

              <ul className="mt-5 space-y-3 text-sm text-[#F5F3EF]">
                {[
                  "All Subjects Chapter Notes (PDF)",
                  "Important Board Questions & PYQs",
                  "Timed & Untimed MCQ Mock Tests",
                  "Instant Answer Key & Detailed Explanations",
                  "Protected Anti-Piracy In-App Reader & PWA",
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-[#E6C25A] shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 rounded-xl bg-[#12110E] border border-[#D4AF37]/25 p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs text-[#A8A29E]">Single Class All-Subject Plan</div>
                  <div className="text-2xl font-extrabold text-[#E6C25A]">
                    ₹{publicSettings.default_class_price}{" "}
                    <span className="text-xs font-medium text-[#A8A29E]">
                      / {publicSettings.validity_days} days
                    </span>
                  </div>
                </div>
                <Link to="/register" className="sn-btn-gold text-xs py-2.5 px-4">
                  Join Now
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Class Explorer (5th to 12th) */}
      <section className="px-4 sm:px-6 lg:px-8 py-14 border-t border-[#D4AF37]/15 bg-[#12110E]/60">
        <div className="max-w-6xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#F5F3EF]">
              Explore Curriculum — Classes 5th to 12th
            </h2>
            <p className="mt-2 text-sm text-[#A8A29E]">
              Tap any class to inspect included subjects, notes, board questions, and mock tests.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2 mb-8">
            {(classesCatalog.length
              ? classesCatalog.map((c) => c.class_name)
              : ["5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"]
            ).map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setSelectedClass(cls)}
                className={`rounded-xl px-4 py-2 text-sm font-bold transition border ${
                  selectedClass === cls
                    ? "bg-gradient-to-r from-[#E6C25A] to-[#D4AF37] text-[#0B0A08] border-[#E6C25A] shadow-gold"
                    : "bg-[#171512] text-[#A8A29E] border-[#D4AF37]/25 hover:text-[#F5F3EF] hover:border-[#D4AF37]/50"
                }`}
              >
                Class {cls}
              </button>
            ))}
          </div>

          <div className="sn-card p-6 sm:p-8 grid md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-8 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#E6C25A]">
                <GraduationCap className="h-4 w-4" />
                <span>Class {activeClassObj.class_name} Complete Bundle</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-[#F5F3EF]">
                {activeClassObj.description}
              </h3>

              <div className="flex flex-wrap gap-2 pt-2">
                {activeClassObj.subjects?.length ? (
                  activeClassObj.subjects.map((sub) => (
                    <span
                      key={sub.subject}
                      className="rounded-lg bg-[#12110E] border border-[#D4AF37]/25 px-3 py-1.5 text-xs font-semibold text-[#F5F3EF]"
                    >
                      {sub.subject} ({sub.notes_count + sub.board_questions_count} PDFs)
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-[#A8A29E]">
                    All Core Board Subjects • Chapter Notes &amp; Important Questions
                  </span>
                )}
              </div>
            </div>

            <div className="md:col-span-4 sn-card-inset p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="text-xs text-[#A8A29E]">
                  365-Day All-Subject Access
                </div>
                <div className="text-3xl font-extrabold text-[#E6C25A] mt-1">
                  ₹{activeClassObj.price_inr}
                </div>
                <div className="text-xs text-[#A8A29E] mt-1">
                  {activeClassObj.notes_count} Study PDFs • {activeClassObj.tests_count} Mock Tests
                </div>
              </div>
              <Link
                to={`/register?class=${activeClassObj.class_name}`}
                className="sn-btn-gold w-full text-sm"
              >
                Unlock Class {activeClassObj.class_name}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Pillars */}
      <section className="px-4 sm:px-6 lg:px-8 py-14">
        <div className="max-w-6xl mx-auto grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: BookOpen,
              title: "Chapter Notes & PYQs",
              desc: "Every chapter cleanly organized into Chapter Notes and Important Board Questions tabs.",
            },
            {
              icon: Lock,
              title: "Anti-Piracy Reader",
              desc: "Custom canvas PDF viewer with disabled download/print, focus blur shield, and moving student watermarks.",
            },
            {
              icon: ClipboardCheck,
              title: "Timed & Untimed Tests",
              desc: "Practice MCQs at your own pace or simulate exam pressure with instant answer keys & explanations.",
            },
            {
              icon: Smartphone,
              title: "Installable Mobile PWA",
              desc: "Built mobile-first for Android, iOS & Desktop with lightning-fast navigation.",
            },
          ].map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="sn-card p-5 space-y-3">
                <div className="h-10 w-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center text-[#E6C25A]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-[#F5F3EF]">{f.title}</h3>
                <p className="text-xs sm:text-sm text-[#A8A29E] leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Support Strip */}
      <section className="px-4 sm:px-6 lg:px-8 pb-14">
        <div className="max-w-6xl mx-auto sn-card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-11 w-11 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center text-[#E6C25A] shrink-0">
              <Phone className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#F5F3EF]">
                Have questions before unlocking?
              </div>
              <div className="text-xs text-[#A8A29E]">
                Call or WhatsApp {publicSettings.support_phone} • {publicSettings.support_email}
              </div>
            </div>
          </div>
          <div className="flex gap-2.5">
            <a
              href={`https://wa.me/${publicSettings.support_whatsapp}`}
              target="_blank"
              rel="noreferrer"
              className="sn-btn-outline text-xs py-2.5 px-4"
            >
              WhatsApp Support
            </a>
            <Link to="/register" className="sn-btn-gold text-xs py-2.5 px-4">
              Create Student Account
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
