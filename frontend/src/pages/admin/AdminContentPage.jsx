import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Cloud,
  Database,
  Eye,
  FileText,
  FileUp,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { apiRequest, uploadWithProgress } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { SecurePdfViewer } from "../../components/common/SecurePdfViewer";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";

const SUBJECT_PRESETS = {
  "5th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "6th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "7th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "8th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "9th": ["Mathematics", "Science", "English", "Social Science", "Hindi"],
  "10th": ["Mathematics", "Science", "English", "Social Science", "Hindi", "IT"],
  "11th": ["Physics", "Chemistry", "Mathematics", "Biology", "English", "Accountancy", "Economics"],
  "12th": ["Physics", "Chemistry", "Mathematics", "Biology", "English", "Accountancy", "Economics"],
};

function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function AdminContentPage() {
  const { publicSettings } = usePublicSettings();
  const { showToast } = useToast();

  const [notes, setNotes] = useState([]);
  const [storageMode, setStorageMode] = useState("permanent_database_blob");
  const [filterClass, setFilterClass] = useState("ALL");
  const [filterMedium, setFilterMedium] = useState("ALL");
  const [filterType, setFilterType] = useState("ALL");
  const [editingId, setEditingId] = useState(null);
  const [previewNote, setPreviewNote] = useState(null);

  const [form, setForm] = useState({
    class_name: "10th",
    medium: "English",
    subject: "Mathematics",
    chapter_number: 1,
    chapter_title: "",
    content_type: "chapter_notes",
    title: "",
    description: "",
    drive_url: "",
    page_count: 1,
    is_free_sample: false,
  });

  // Upload queue: either 1 PDF file OR 1..50 JPG/PNG page images
  const [selectedFiles, setSelectedFiles] = useState([]); // Array<{ id, file, isImage, previewUrl }>
  const [uploadProgress, setUploadProgress] = useState(null); // { percent, loadedBytes, totalBytes, stage }
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef(null);
  const appendImagesInputRef = useRef(null);

  const loadNotes = useCallback(async () => {
    const params = new URLSearchParams();
    if (filterClass !== "ALL") params.set("class_name", filterClass);
    if (filterMedium !== "ALL") params.set("medium", filterMedium);
    if (filterType !== "ALL") params.set("content_type", filterType);
    const data = await apiRequest(`/api/admin/notes?${params.toString()}`);
    setNotes(data.notes || []);
    if (data.storage_mode) setStorageMode(data.storage_mode);
  }, [filterClass, filterMedium, filterType]);

  useEffect(() => {
    loadNotes().catch(() => {});
  }, [loadNotes]);

  const clearSelectedFiles = useCallback(() => {
    setSelectedFiles((prev) => {
      prev.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      return [];
    });
  }, []);

  const resetForm = () => {
    setEditingId(null);
    clearSelectedFiles();
    setUploadProgress(null);
    setForm({
      class_name: "10th",
      medium: "English",
      subject: "Mathematics",
      chapter_number: 1,
      chapter_title: "",
      content_type: "chapter_notes",
      title: "",
      description: "",
      drive_url: "",
      page_count: 1,
      is_free_sample: false,
    });
  };

  const handleFilesSelected = (fileList, appendImages = false) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const incomingPdfs = incoming.filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    const incomingImages = incoming.filter((f) => !incomingPdfs.includes(f));

    if (incomingPdfs.length > 0 && incomingImages.length > 0) {
      showToast("Please upload either 1 PDF file OR multiple JPG/PNG page images at once.", "error");
      return;
    }

    if (incomingPdfs.length > 0) {
      clearSelectedFiles();
      setForm((current) => ({ ...current, drive_url: "" }));
      const pdf = incomingPdfs[0];
      setSelectedFiles([
        {
          id: `${Date.now()}_pdf`,
          file: pdf,
          isImage: false,
          previewUrl: null,
        },
      ]);
      return;
    }

    setForm((current) => ({ ...current, drive_url: "" }));
    const mappedImages = incomingImages.map((file, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      isImage: true,
      previewUrl: URL.createObjectURL(file),
    }));

    setSelectedFiles((prev) => {
      const base = appendImages ? prev.filter((item) => item.isImage) : [];
      if (!appendImages) {
        prev.forEach((item) => {
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        });
      }
      const next = [...base, ...mappedImages].slice(0, 50);
      setForm((f) => ({ ...f, page_count: next.length }));
      return next;
    });
  };

  const moveImage = (index, direction) => {
    setSelectedFiles((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const removeSelectedFile = (id) => {
    setSelectedFiles((prev) => {
      const removed = prev.find((i) => i.id === id);
      if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      const next = prev.filter((i) => i.id !== id);
      if (next.some((i) => i.isImage)) {
        setForm((f) => ({ ...f, page_count: next.length }));
      }
      return next;
    });
  };

  const totalUploadBytes = useMemo(
    () => selectedFiles.reduce((sum, item) => sum + (item.file?.size || 0), 0),
    [selectedFiles]
  );
  const isImageBatch = selectedFiles.length > 0 && selectedFiles[0].isImage;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const driveUrl = form.drive_url.trim();
    const editingNote = notes.find((note) => note.id === editingId);
    if (selectedFiles.length > 0 && driveUrl) {
      showToast("Choose either local PDF/photos or a Google Drive PDF link, not both.", "error");
      return;
    }
    if (!editingId && selectedFiles.length === 0 && !driveUrl) {
      showToast("Please select a PDF/photos or enter a Google Drive PDF link.", "error");
      return;
    }
    if (
      editingId &&
      editingNote?.source_format === "google_drive" &&
      selectedFiles.length === 0 &&
      !driveUrl
    ) {
      showToast("Keep the Google Drive link or choose a replacement local PDF/photo upload.", "error");
      return;
    }

    setSaving(true);
    setUploadProgress(
      selectedFiles.length > 0
        ? { percent: 0, loadedBytes: 0, totalBytes: totalUploadBytes, stage: "uploading" }
        : { percent: 100, loadedBytes: 0, totalBytes: 0, stage: "processing" }
    );

    try {
      const fd = new FormData();
      fd.append("class_name", form.class_name);
      fd.append("medium", form.medium);
      fd.append("subject", form.subject);
      fd.append("chapter_number", String(form.chapter_number));
      fd.append("chapter_title", form.chapter_title);
      fd.append("content_type", form.content_type);
      fd.append("title", form.title);
      fd.append("description", form.description || "");
      fd.append("drive_url", driveUrl);
      fd.append("page_count", String(isImageBatch ? selectedFiles.length : form.page_count));
      fd.append("is_free_sample", form.is_free_sample ? "true" : "false");

      selectedFiles.forEach((item) => {
        fd.append("files", item.file);
      });

      const endpoint = editingId ? `/api/admin/notes/${editingId}` : "/api/admin/notes";
      const method = editingId ? "PUT" : "POST";

      await uploadWithProgress(endpoint, {
        method,
        formData: fd,
        onProgress: ({ percent, loadedBytes, totalBytes }) => {
          setUploadProgress({
            percent,
            loadedBytes,
            totalBytes,
            stage: percent >= 100 ? "processing" : "uploading",
          });
        },
      });

      showToast(
        editingId
          ? "Study notes updated & saved permanently!"
          : driveUrl
          ? "Google Drive PDF link saved and published!"
          : isImageBatch
          ? `Combined ${selectedFiles.length} handwritten pages into a high-clarity PDF!`
          : "Study notes uploaded & stored permanently!",
        "success"
      );
      resetForm();
      await loadNotes();
    } catch (err) {
      showToast(err.message, "error");
      setUploadProgress(null);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (n) => {
    setEditingId(n.id);
    clearSelectedFiles();
    setUploadProgress(null);
    setForm({
      class_name: n.class_name,
      medium: n.medium || "English",
      subject: n.subject,
      chapter_number: n.chapter_number,
      chapter_title: n.chapter_title,
      content_type: n.content_type,
      title: n.title,
      description: n.description || "",
      drive_url: n.drive_url || "",
      page_count: n.page_count || 1,
      is_free_sample: Boolean(n.is_free_sample),
    });
  };

  const handleToggleFreeSample = async (n) => {
    try {
      const res = await apiRequest(`/api/admin/notes/${n.id}/free-sample`, {
        method: "PUT",
        body: { is_free_sample: !n.is_free_sample },
      });
      showToast(res.message, "success");
      await loadNotes();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiRequest(`/api/admin/notes/${id}`, { method: "DELETE" });
      showToast("Study material removed from permanent storage", "info");
      await loadNotes();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const subjectChips = SUBJECT_PRESETS[form.class_name] || SUBJECT_PRESETS["10th"];

  return (
    <DashboardLayout
      title="Content Management — Handwritten Notes & PDFs"
      subtitle="Upload local PDFs/photos or add a Google Drive PDF link; local files remain in permanent storage"
      headerRight={
        <div className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#171512] border border-[#D4AF37]/30 px-3 py-1.5 text-[11px] font-semibold text-[#E6C25A]">
          {storageMode === "cloud_s3_and_db" ? (
            <>
              <Cloud className="h-3.5 w-3.5" />
              <span>Cloud S3 + DB Active</span>
            </>
          ) : (
            <>
              <Database className="h-3.5 w-3.5" />
              <span>Permanent DB Storage Active</span>
            </>
          )}
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
        {/* Organized Handwritten Notes & Board Questions Upload Form */}
        <form onSubmit={handleSubmit} className="lg:col-span-5 sn-card p-5 sm:p-6 space-y-4 h-fit">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
              <FileUp className="h-4 w-4" />
              <span>
                {editingId ? "Edit Uploaded Chapter" : "Upload Handwritten Notes / Questions"}
              </span>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-[#A8A29E] hover:text-[#F5F3EF]"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {/* Step 1: Class & Content Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                1. Select Class (5th-12th) *
              </label>
              <select
                value={form.class_name}
                onChange={(e) => setForm({ ...form, class_name: e.target.value })}
                className="sn-input"
              >
                {(publicSettings.valid_classes || []).map((cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                2. Content Type *
              </label>
              <select
                value={form.content_type}
                onChange={(e) => setForm({ ...form, content_type: e.target.value })}
                className="sn-input"
              >
                <option value="chapter_notes">Handwritten Notes</option>
                <option value="board_questions">Important Board Questions</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Study Medium *
              </label>
              <select
                value={form.medium}
                onChange={(e) => setForm({ ...form, medium: e.target.value })}
                className="sn-input"
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
              </select>
            </div>
          </div>

          {/* Step 2: Subject with 1-Tap Quick Chips */}
          <div>
            <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
              3. Subject *
            </label>
            <input
              type="text"
              required
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              placeholder="e.g., Mathematics, Science, Physics"
              className="sn-input"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {subjectChips.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setForm({ ...form, subject: sub })}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition ${
                    form.subject === sub
                      ? "bg-[#D4AF37]/20 border-[#E6C25A] text-[#E6C25A]"
                      : "bg-[#12110E] border-[#D4AF37]/20 text-[#A8A29E] hover:text-[#F5F3EF]"
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </div>

          {/* Step 3: Chapter Number & Title */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Ch. No *
              </label>
              <input
                type="number"
                min={1}
                required
                value={form.chapter_number}
                onChange={(e) => setForm({ ...form, chapter_number: e.target.value })}
                className="sn-input"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                4. Chapter Title *
              </label>
              <input
                type="text"
                required
                value={form.chapter_title}
                onChange={(e) => setForm({ ...form, chapter_title: e.target.value })}
                placeholder="e.g., Quadratic Equations"
                className="sn-input"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
              5. Notes / Set Title *
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Ch.2 Handwritten Formula & Revision Notes"
              className="sn-input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
              Short Summary (Optional)
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Topics covered or board exam tips"
              className="sn-input"
            />
          </div>

          {/* Free Sample / Demo Toggle (1 chapter per subject) */}
          <label className="flex items-start gap-3 rounded-xl bg-[#12110E] border border-[#D4AF37]/30 p-3.5 cursor-pointer hover:border-[#D4AF37]/60 transition">
            <input
              type="checkbox"
              checked={form.is_free_sample}
              onChange={(e) => setForm({ ...form, is_free_sample: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-[#D4AF37] rounded"
            />
            <div className="text-xs leading-relaxed">
              <div className="font-bold text-[#E6C25A] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                Mark as Free Sample / Demo Chapter
              </div>
              <p className="text-[#A8A29E] mt-0.5">
                Lets unpaid students preview your handwriting quality before paying ₹49 (strictly
                1 demo chapter per subject; automatically replaces any older demo in{" "}
                <strong className="text-[#F5F3EF]">{form.subject || "this subject"}</strong>).
              </p>
            </div>
          </label>

          {/* Local file upload and optional Google Drive PDF link */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-[#A8A29E]">
              {editingId
                ? "Replace File (Optional — Scanned PDF or JPG/PNG Photos)"
                : "6. Add a PDF source — upload a file or enter a Google Drive link *"}
            </label>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
              onChange={(e) => {
                handleFilesSelected(e.target.files, false);
                e.target.value = "";
              }}
              className="hidden"
            />
            <input
              ref={appendImagesInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={(e) => {
                handleFilesSelected(e.target.files, true);
                e.target.value = "";
              }}
              className="hidden"
            />

            <div className="rounded-xl border border-dashed border-[#D4AF37]/45 bg-[#12110E] p-4 text-center space-y-2.5">
              <div className="flex items-center justify-center gap-2 text-[#E6C25A]">
                <Camera className="h-5 w-5" />
                <FileText className="h-5 w-5" />
              </div>
              <p className="text-xs text-[#F5F3EF] font-semibold">
                Select a Scanned PDF OR Multiple Handwritten Photos (up to 50 pages)
              </p>
              <p className="text-[11px] text-[#A8A29E]">
                JPG/PNG photos from your phone automatically combine into a crisp, zoomable PDF.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="sn-btn-outline text-xs py-2 px-3.5"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#E6C25A]" />
                  {selectedFiles.length > 0 ? "Change File(s)" : "Choose PDF or Photos"}
                </button>
                {isImageBatch && selectedFiles.length < 50 && (
                  <button
                    type="button"
                    onClick={() => appendImagesInputRef.current?.click()}
                    className="sn-btn-outline text-xs py-2 px-3.5"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#E6C25A]" />
                    Add More Photos
                  </button>
                )}
              </div>
            </div>

            <div className="text-center text-[11px] font-semibold text-[#A8A29E]">OR</div>
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Google Drive PDF Link
              </label>
              <input
                type="url"
                value={form.drive_url}
                onChange={(e) => {
                  const driveUrl = e.target.value;
                  if (driveUrl.trim()) clearSelectedFiles();
                  setForm((current) => ({ ...current, drive_url: driveUrl }));
                }}
                placeholder="https://drive.google.com/file/d/…/view"
                className="sn-input"
              />
              <p className="mt-1 text-[11px] text-[#A8A29E]">
                Allow “Anyone with the link” to preview, and disable viewer download/print/copy in
                Drive sharing settings. Choose a link or local file, not both.
              </p>
            </div>

            {/* Selected File / Image Page Order Preview */}
            {selectedFiles.length > 0 && !isImageBatch && (
              <div className="sn-card-inset p-3 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-[#E6C25A] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold text-[#F5F3EF] truncate">
                      {selectedFiles[0].file.name}
                    </div>
                    <div className="text-[11px] text-[#A8A29E]">
                      {formatBytes(selectedFiles[0].file.size)} • Scanned PDF
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearSelectedFiles}
                  className="p-1 text-[#F87171] hover:bg-[#2A1215] rounded-lg"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {isImageBatch && (
              <div className="sn-card-inset p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#E6C25A]">
                    {selectedFiles.length} Handwritten Page(s) • {formatBytes(totalUploadBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={clearSelectedFiles}
                    className="text-[11px] text-[#F87171] hover:underline"
                  >
                    Clear All
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 max-h-60 overflow-y-auto pr-1">
                  {selectedFiles.map((item, idx) => (
                    <div
                      key={item.id}
                      className="relative rounded-lg overflow-hidden border border-[#D4AF37]/30 bg-[#0B0A08]"
                    >
                      <img
                        src={item.previewUrl}
                        alt={`Page ${idx + 1}`}
                        className="h-24 w-full object-cover"
                      />
                      <div className="absolute top-1 left-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-[#E6C25A]">
                        P{idx + 1}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSelectedFile(item.id)}
                        className="absolute top-1 right-1 rounded bg-[#2A1215]/90 p-0.5 text-[#F87171]"
                        aria-label="Remove page"
                      >
                        <X className="h-3 w-3" />
                      </button>
                      <div className="flex justify-between bg-[#12110E] px-1 py-0.5 border-t border-[#D4AF37]/20">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveImage(idx, -1)}
                          className="p-0.5 text-[#A8A29E] hover:text-[#E6C25A] disabled:opacity-25"
                          title="Move earlier"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === selectedFiles.length - 1}
                          onClick={() => moveImage(idx, 1)}
                          className="p-0.5 text-[#A8A29E] hover:text-[#E6C25A] disabled:opacity-25"
                          title="Move later"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Live Upload Progress Bar */}
          {uploadProgress && (
            <div className="rounded-xl bg-[#12110E] border border-[#D4AF37]/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#E6C25A] flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {uploadProgress.stage === "processing"
                    ? isImageBatch
                      ? "Combining pages into high-clarity PDF..."
                      : "Saving to permanent storage..."
                    : `Uploading (${formatBytes(uploadProgress.loadedBytes)} / ${formatBytes(
                        uploadProgress.totalBytes
                      )})`}
                </span>
                <span className="text-[#F5F3EF]">{uploadProgress.percent}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-[#0B0A08] border border-[#D4AF37]/25 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D4AF37] to-[#E6C25A] transition-all duration-200"
                  style={{ width: `${uploadProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          <button type="submit" disabled={saving} className="w-full sn-btn-gold text-xs sm:text-sm py-3">
            <Plus className="h-4 w-4" />
            {saving
              ? "Uploading & Saving..."
              : editingId
              ? "Update Study Chapter"
              : isImageBatch
              ? `Combine ${selectedFiles.length} Photos & Publish`
              : "Upload & Publish Notes"}
          </button>
        </form>

        {/* Published Library */}
        <div className="lg:col-span-7 sn-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#F5F3EF]">
                Published Library ({notes.length})
              </h3>
              <p className="text-[11px] text-[#A8A29E]">
                All PDFs are persisted in permanent storage and survive server restarts.
              </p>
            </div>
            <div className="flex gap-2">
              <select
                value={filterClass}
                onChange={(e) => setFilterClass(e.target.value)}
                className="rounded-xl bg-[#12110E] border border-[#D4AF37]/30 px-2.5 py-1.5 text-xs text-[#F5F3EF]"
              >
                <option value="ALL">All Classes</option>
                {(publicSettings.valid_classes || []).map((cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ))}
              </select>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="rounded-xl bg-[#12110E] border border-[#D4AF37]/30 px-2.5 py-1.5 text-xs text-[#F5F3EF]"
              >
                <option value="ALL">All Types</option>
                <option value="chapter_notes">Handwritten Notes</option>
                <option value="board_questions">Board Questions</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={filterMedium}
              onChange={(e) => setFilterMedium(e.target.value)}
              className="sn-input w-auto"
              aria-label="Filter notes by medium"
            >
              <option value="ALL">All mediums</option>
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
            </select>
          </div>
          <div className="space-y-3 max-h-[760px] overflow-y-auto pr-1">
            {notes.map((n) => (
              <div
                key={n.id}
                className={`sn-card-inset p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  n.is_free_sample ? "border-[#E6C25A]/55" : ""
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <span className="text-[#E6C25A]">
                      Class {n.class_name} • {n.medium || "English"} • {n.subject}
                    </span>
                    <span className="rounded bg-[#171512] border border-[#D4AF37]/25 px-1.5 py-0.5 text-[#A8A29E]">
                      {n.content_type === "board_questions"
                        ? "Board Questions"
                        : "Handwritten Notes"}
                    </span>
                    {n.source_format === "images_combined" && (
                      <span className="rounded bg-[#171512] border border-[#D4AF37]/25 px-1.5 py-0.5 text-[#A8A29E]">
                        Scanned Photos
                      </span>
                    )}
                    {n.is_free_sample && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#D4AF37]/20 border border-[#E6C25A]/60 px-2 py-0.5 text-[10px] font-extrabold text-[#E6C25A]">
                        <Sparkles className="h-2.5 w-2.5" />
                        FREE SAMPLE
                      </span>
                    )}
                  </div>
                  <div className="font-bold text-sm text-[#F5F3EF] truncate">
                    Ch.{n.chapter_number}: {n.title}
                  </div>
                  <div className="text-[11px] text-[#A8A29E] truncate">
                    {n.chapter_title} •{" "}
                    {n.source_format === "google_drive"
                      ? "Google Drive PDF"
                      : `${n.page_count} page(s) • ${formatBytes(n.file_size_bytes)} • ${
                          n.storage_provider === "s3" ? "Cloud S3" : "Permanent DB"
                        }`}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleFreeSample(n)}
                    className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1 transition ${
                      n.is_free_sample
                        ? "bg-[#D4AF37]/20 border-[#E6C25A] text-[#E6C25A]"
                        : "bg-[#171512] border-[#D4AF37]/25 text-[#A8A29E] hover:text-[#E6C25A]"
                    }`}
                    title={
                      n.is_free_sample
                        ? "Remove Free Sample status"
                        : "Mark this chapter as Free Sample / Demo"
                    }
                  >
                    <Star className={`h-3.5 w-3.5 ${n.is_free_sample ? "fill-[#E6C25A]" : ""}`} />
                    <span className="hidden sm:inline">
                      {n.is_free_sample ? "Demo" : "Set Demo"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewNote(n)}
                    className="sn-btn-outline text-xs py-1.5 px-2.5"
                    title="Preview in Secure Viewer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(n)}
                    className="sn-btn-outline text-xs py-1.5 px-2.5"
                    title="Edit Notes"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(n.id)}
                    className="rounded-xl bg-[#2A1215] border border-[#F87171]/35 p-1.5 text-[#F87171]"
                    title="Delete Notes"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {previewNote && (
        <SecurePdfViewer note={previewNote} onClose={() => setPreviewNote(null)} />
      )}
    </DashboardLayout>
  );
}

