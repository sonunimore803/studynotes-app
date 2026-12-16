import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  BookOpen,
  Eye,
  FileQuestion,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { RazorpayPayModal } from "../../components/common/RazorpayPayModal";
import { SecurePdfViewer } from "../../components/common/SecurePdfViewer";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";

export function MyNotesPage() {
  const [searchParams] = useSearchParams();
  const { user, enrollments } = useAuth();
  const { publicSettings } = usePublicSettings();

  const initialClass = searchParams.get("class") || user?.target_class || "10th";
  const initialSubject = searchParams.get("subject") || "";

  const [selectedClass, setSelectedClass] = useState(initialClass);
  const [selectedSubject, setSelectedSubject] = useState(initialSubject);
  const [activeTab, setActiveTab] = useState("chapter_notes"); // 'chapter_notes' | 'board_questions'
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activePdfNote, setActivePdfNote] = useState(null);
  const [payOpen, setPayOpen] = useState(false);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/api/notes?class_name=${encodeURIComponent(selectedClass)}`);
      setData(res);
      if (res.subjects?.length) {
        setSelectedSubject((prev) => {
          if (prev && res.subjects.some((s) => s.subject === prev)) return prev;
          return res.subjects[0].subject;
        });
      } else {
        setSelectedSubject("");
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [selectedClass]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes, enrollments.length]);

  const activeSubjectObj = data?.subjects?.find((s) => s.subject === selectedSubject);
  const access = data?.access;

  return (
    <DashboardLayout
      title="My Notes"
      subtitle="Handwritten Notes & Important Board Questions (Protected Anti-Piracy Viewer)"
      headerRight={
        <select
          value={selectedClass}
          onChange={(e) => {
            setSelectedClass(e.target.value);
            setSelectedSubject("");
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
        {/* Access / Expiry Status Banner */}
        {!loading && access && !access.unlocked && (
          <div
            className={`sn-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              access.isExpired ? "border-[#F87171]/50 bg-[#2A1215]/40" : "border-[#D4AF37]/45"
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                  access.isExpired
                    ? "bg-[#2A1215] text-[#F87171] border border-[#F87171]/40"
                    : "bg-[#D4AF37]/15 text-[#E6C25A] border border-[#D4AF37]/35"
                }`}
              >
                {access.isExpired ? (
                  <AlertTriangle className="h-5 w-5" />
                ) : (
                  <Lock className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="font-bold text-[#F5F3EF] text-sm sm:text-base">
                  {access.isExpired
                    ? `Class ${selectedClass} Access Expired`
                    : `Unlock Class ${selectedClass} (All Subjects)`}
                </h2>
                <p className="text-xs text-[#A8A29E] mt-0.5">
                  {access.message}
                  {data?.free_sample_count > 0 &&
                    ` • ${data.free_sample_count} Free Sample chapter(s) unlocked below so you can preview handwriting quality first!`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPayOpen(true)}
              className="sn-btn-gold text-xs sm:text-sm shrink-0"
            >
              <Sparkles className="h-4 w-4" />
              {access.isExpired
                ? `Renew Class ${selectedClass} — ₹${access.price_inr}`
                : `Unlock for ₹${access.price_inr} (365 Days)`}
            </button>
          </div>
        )}

        {!loading && access?.unlocked && (
          <div className="rounded-xl bg-[#171512] border border-[#D4AF37]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#E6C25A] font-semibold">
              <ShieldCheck className="h-4 w-4" />
              <span>
                Class {selectedClass} Active • {access.remainingDays} days remaining
              </span>
            </div>
            <span className="text-[#A8A29E]">
              Watermarked for <strong className="text-[#F5F3EF]">{user?.email}</strong>
            </span>
          </div>
        )}

        {/* Subject Tabs */}
        {!loading && data?.subjects?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {data.subjects.map((sub) => (
              <button
                key={sub.subject}
                type="button"
                onClick={() => setSelectedSubject(sub.subject)}
                className={`rounded-xl px-4 py-2 text-xs sm:text-sm font-bold border transition ${
                  selectedSubject === sub.subject
                    ? "bg-gradient-to-r from-[#D4AF37] to-[#E6C25A] text-[#0B0A08] border-[#E6C25A]"
                    : "bg-[#171512] text-[#A8A29E] border-[#D4AF37]/25 hover:text-[#F5F3EF]"
                }`}
              >
                {sub.subject}
              </button>
            ))}
          </div>
        )}

        {/* Two Clear Content Tabs: Handwritten Notes | Important Board Questions */}
        <div className="inline-flex rounded-xl bg-[#171512] border border-[#D4AF37]/25 p-1">
          <button
            type="button"
            onClick={() => setActiveTab("chapter_notes")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-bold transition ${
              activeTab === "chapter_notes"
                ? "bg-[#D4AF37]/20 text-[#E6C25A] border border-[#D4AF37]/45"
                : "text-[#A8A29E] hover:text-[#F5F3EF]"
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Handwritten Notes
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("board_questions")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-bold transition ${
              activeTab === "board_questions"
                ? "bg-[#D4AF37]/20 text-[#E6C25A] border border-[#D4AF37]/45"
                : "text-[#A8A29E] hover:text-[#F5F3EF]"
            }`}
          >
            <FileQuestion className="h-4 w-4" />
            Important Board Questions
          </button>
        </div>

        {/* Chapters List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="sn-card p-6 h-32 animate-pulse" />
            ))}
          </div>
        ) : activeSubjectObj ? (
          <div className="space-y-4">
            {activeSubjectObj.chapters.map((ch) => {
              const items =
                activeTab === "board_questions" ? ch.board_questions : ch.chapter_notes;

              return (
                <div
                  key={`${ch.chapter_number}-${ch.chapter_title}`}
                  className="sn-card p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4AF37]/15 pb-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#E6C25A]">
                        Chapter {ch.chapter_number}
                      </span>
                      <h3 className="text-base sm:text-lg font-bold text-[#F5F3EF]">
                        {ch.chapter_title}
                      </h3>
                    </div>
                    <span className="text-xs text-[#A8A29E]">
                      {items.length}{" "}
                      {activeTab === "board_questions" ? "Question Set(s)" : "Note PDF(s)"}
                    </span>
                  </div>

                  {items.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {items.map((item) => {
                        const canRead = !item.locked;
                        return (
                          <div
                            key={item.id}
                            className={`sn-card-inset p-4 flex flex-col justify-between gap-3 ${
                              item.is_free_sample ? "border-[#E6C25A]/55" : ""
                            }`}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <div className="font-bold text-sm text-[#F5F3EF]">
                                  {item.title}
                                </div>
                                {item.is_free_sample && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#D4AF37]/20 border border-[#E6C25A]/60 px-2 py-0.5 text-[10px] font-extrabold text-[#E6C25A] shrink-0">
                                    <Sparkles className="h-2.5 w-2.5" />
                                    FREE SAMPLE
                                  </span>
                                )}
                              </div>
                              {item.description && (
                                <p className="text-xs text-[#A8A29E] mt-1 line-clamp-2">
                                  {item.description}
                                </p>
                              )}
                              <div className="text-[11px] text-[#A8A29E] mt-2">
                                {item.source_format === "google_drive"
                                  ? "Google Drive PDF"
                                  : `${item.page_count} page(s) • ${
                                      item.source_format === "images_combined"
                                        ? "Handwritten Scan"
                                        : "Protected PDF"
                                    }`}
                              </div>
                            </div>

                            {canRead ? (
                              <button
                                type="button"
                                onClick={() => setActivePdfNote(item)}
                                className="sn-btn-gold text-xs py-2 w-full"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                {item.is_free_sample && !access?.unlocked
                                  ? "Preview Free Sample (Zoomable)"
                                  : item.source_format === "google_drive"
                                  ? "Open Protected Drive Reader"
                                  : "Open Protected Viewer"}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPayOpen(true)}
                                className="sn-btn-outline text-xs py-2 w-full text-[#E6C25A]"
                              >
                                <Lock className="h-3.5 w-3.5" />
                                {access?.isExpired ? "Renew to Read" : "Unlock Class to Read"}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-[#A8A29E] py-1">
                      No{" "}
                      {activeTab === "board_questions"
                        ? "Important Board Questions"
                        : "Handwritten Notes"}{" "}
                      uploaded for this chapter yet.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="sn-card p-8 text-center space-y-2">
            <BookOpen className="h-8 w-8 text-[#D4AF37] mx-auto" />
            <h3 className="font-bold text-[#F5F3EF]">No Content Uploaded Yet</h3>
            <p className="text-xs text-[#A8A29E]">
              Notes for Class {selectedClass} will appear here once published by Admin.
            </p>
          </div>
        )}
      </div>

      {activePdfNote && (
        <SecurePdfViewer note={activePdfNote} onClose={() => setActivePdfNote(null)} />
      )}

      <RazorpayPayModal
        isOpen={payOpen}
        onClose={() => setPayOpen(false)}
        className={selectedClass}
        basePriceInr={access?.price_inr || 49}
        validityDays={access?.validity_days || 365}
        isRenewal={Boolean(access?.isExpired)}
        onSuccess={loadNotes}
      />
    </DashboardLayout>
  );
}
