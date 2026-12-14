import { useCallback, useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Loader2,
  Lock,
  Maximize2,
  ShieldAlert,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { fetchProtectedPdfBytes } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const ZOOM_PRESETS = [1.0, 1.5, 2.0, 2.5, 3.0];

export function SecurePdfViewer({ note, onClose }) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState("");
  const [isShieldActive, setIsShieldActive] = useState(false);

  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const renderTaskRef = useRef(null);

  const watermarkText = `${user?.email || "student"} • ${user?.phone || "Verified"} • studynotes.space`;

  const fitToContainerWidth = useCallback(async (doc, pageNum) => {
    if (!doc || !containerRef.current) return;
    try {
      const page = await doc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const availableWidth = Math.max(280, containerRef.current.clientWidth - 40);
      const fitScale = Math.min(2.0, Math.max(0.75, Number((availableWidth / baseViewport.width).toFixed(2))));
      setScale(fitScale);
    } catch {
      // keep existing scale
    }
  }, []);

  // Load PDF bytes cleanly via authorized memory buffer (never expose direct URL)
  useEffect(() => {
    if (!note?.id) return;
    let cancelled = false;
    let loadedDoc = null;

    setLoading(true);
    setError("");
    setPdfDoc(null);
    setCurrentPage(1);

    fetchProtectedPdfBytes(note.id)
      .then(async (arrayBuffer) => {
        if (cancelled) return;
        const task = pdfjsLib.getDocument({ data: arrayBuffer });
        loadedDoc = await task.promise;
        if (cancelled) {
          loadedDoc.destroy();
          return;
        }
        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages);
        await fitToContainerWidth(loadedDoc, 1);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || "Failed to load protected PDF");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (loadedDoc) {
        loadedDoc.destroy();
      }
    };
  }, [note?.id, fitToContainerWidth]);

  // Render active page at high DPI onto HTML5 canvas + bake subtle watermark directly on canvas pixels
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    const renderPage = async () => {
      setRendering(true);
      try {
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore
          }
        }
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        // Higher pixel ratio cap (2.5) for ultra-crisp handwritten strokes even at 200%-300% zoom
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const renderTask = page.render({ canvasContext: ctx, viewport });
        renderTaskRef.current = renderTask;
        await renderTask.promise;

        if (cancelled) return;

        // Bake student identity watermark directly onto rendered canvas pixels
        ctx.save();
        ctx.font = "600 13px Plus Jakarta Sans, sans-serif";
        ctx.fillStyle = "rgba(180, 134, 30, 0.2)";
        ctx.textAlign = "center";
        for (let y = 110; y < viewport.height; y += 220) {
          for (let x = 160; x < viewport.width; x += 350) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate((-24 * Math.PI) / 180);
            ctx.fillText(watermarkText, 0, 0);
            ctx.restore();
          }
        }
        ctx.restore();
      } catch (err) {
        if (err?.name !== "RenderingCancelledException") {
          console.error("PDF page render error:", err);
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage, scale, watermarkText]);

  // Anti-piracy: blur on focus loss / visibility change + block save/print/copy/screenshot shortcuts
  useEffect(() => {
    const activateShield = (reason) => {
      setIsShieldActive(true);
      if (reason) {
        showToast(reason, "error", 3000);
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        setIsShieldActive(true);
      } else if (document.hasFocus()) {
        setIsShieldActive(false);
      }
    };

    const handleBlur = () => setIsShieldActive(true);
    const handleFocus = () => {
      if (!document.hidden) setIsShieldActive(false);
    };

    const handleKeyDown = (e) => {
      const key = e.key?.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      if (e.key === "PrintScreen") {
        e.preventDefault();
        activateShield("Screenshot attempt detected — Content shielded.");
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText("").catch(() => {});
        }
        return;
      }

      if (
        e.key === "F12" ||
        (ctrlOrMeta && ["s", "p", "c", "u", "x"].includes(key)) ||
        (ctrlOrMeta && e.shiftKey && ["i", "j", "c", "s"].includes(key)) ||
        (e.metaKey && e.shiftKey && ["3", "4", "5"].includes(key))
      ) {
        e.preventDefault();
        e.stopPropagation();
        activateShield("Download, print & copy shortcuts are disabled in Protected Mode.");
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [showToast]);

  if (!note) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex flex-col bg-[#0B0A08] sn-protected-surface"
      onContextMenu={(e) => e.preventDefault()}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* Top Protected Reader Header */}
      <div className="shrink-0 border-b border-[#D4AF37]/25 bg-[#12110E] px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex items-center gap-2.5 flex-1">
          <div className="h-8 w-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#E6C25A] shrink-0">
            <Lock className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[#F5F3EF] truncate">
                {note.title}
              </h2>
              {note.is_free_sample && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/50 px-2 py-0.5 text-[10px] font-bold text-[#E6C25A] shrink-0">
                  <Sparkles className="h-3 w-3" />
                  FREE SAMPLE
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#A8A29E] truncate">
              High-Clarity Anti-Piracy Reader • Zoom up to 300% • {user?.email}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick High-Clarity Zoom Controls for Handwritten Text */}
          <div className="flex items-center rounded-xl bg-[#171512] border border-[#D4AF37]/25 p-1">
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.25).toFixed(2))))}
              className="p-1.5 text-[#A8A29E] hover:text-[#E6C25A]"
              aria-label="Zoom Out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="px-2 text-xs font-bold text-[#F5F3EF] min-w-[3.2rem] text-center">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(3.0, Number((s + 0.25).toFixed(2))))}
              className="p-1.5 text-[#A8A29E] hover:text-[#E6C25A]"
              aria-label="Zoom In"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => fitToContainerWidth(pdfDoc, currentPage)}
              className="ml-1 px-2 py-1 rounded-lg bg-[#12110E] text-[11px] font-semibold text-[#E6C25A] hover:bg-[#D4AF37]/15 flex items-center gap-1"
              title="Fit page width"
            >
              <Maximize2 className="h-3 w-3" />
              Fit
            </button>
          </div>

          <div className="hidden md:flex items-center gap-1">
            {ZOOM_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setScale(preset)}
                className={`rounded-lg px-2 py-1 text-[11px] font-bold border transition ${
                  Math.abs(scale - preset) < 0.08
                    ? "bg-[#D4AF37]/25 border-[#E6C25A] text-[#E6C25A]"
                    : "bg-[#171512] border-[#D4AF37]/20 text-[#A8A29E] hover:text-[#F5F3EF]"
                }`}
              >
                {Math.round(preset * 100)}%
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#2A1215] border border-[#F87171]/40 px-3 py-1.5 text-xs font-semibold text-[#F87171] hover:bg-[#3A171B] flex items-center gap-1.5"
          >
            <X className="h-4 w-4" />
            Close
          </button>
        </div>
      </div>

      {/* Viewer Canvas Area (supports panning horizontally & vertically when zoomed in) */}
      <div
        ref={containerRef}
        className="relative flex-1 overflow-auto p-3 sm:p-6 flex flex-col items-center bg-[#0B0A08]"
      >
        {loading && (
          <div className="my-auto flex flex-col items-center gap-3 text-[#E6C25A]">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="text-sm font-medium text-[#A8A29E]">
              Loading high-clarity protected pages...
            </p>
          </div>
        )}

        {error && !loading && (
          <div className="my-auto max-w-md sn-card p-6 text-center space-y-3 border-[#F87171]/40">
            <ShieldAlert className="h-8 w-8 text-[#F87171] mx-auto" />
            <h3 className="font-bold text-[#F5F3EF]">Unable to Open Document</h3>
            <p className="text-xs text-[#A8A29E]">{error}</p>
          </div>
        )}

        {!loading && !error && pdfDoc && (
          <div
            className={`relative inline-block rounded-xl overflow-hidden shadow-2xl border border-[#D4AF37]/30 transition-all duration-200 shrink-0 ${
              isShieldActive ? "blur-2xl opacity-10 scale-[0.98]" : ""
            }`}
          >
            <canvas ref={canvasRef} className="block bg-white" />

            {/* Moving Dynamic Student Watermark Layer */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden z-20 flex flex-col justify-around items-center sn-watermark-drift"
            >
              {[0, 1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="whitespace-nowrap text-[11px] sm:text-xs font-bold tracking-wider text-[#B3871E]/25 px-4 py-1 rounded-full bg-black/[0.03]"
                >
                  {watermarkText}
                </div>
              ))}
            </div>

            {rendering && (
              <div className="absolute top-3 right-3 z-30 rounded-full bg-[#0B0A08]/80 px-2.5 py-1 text-[11px] text-[#E6C25A]">
                Sharpening...
              </div>
            )}
          </div>
        )}

        {/* Focus-Loss / Screen-Capture Shield Overlay */}
        {isShieldActive && (
          <div className="fixed inset-0 z-[100] bg-[#0B0A08]/90 backdrop-blur-xl flex items-center justify-center p-6">
            <div className="max-w-sm sn-card p-6 text-center space-y-4 border-[#D4AF37]/50">
              <div className="h-12 w-12 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#E6C25A] mx-auto">
                <EyeOff className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-[#F5F3EF]">
                Protected Content Shielded
              </h3>
              <p className="text-xs text-[#A8A29E] leading-relaxed">
                StudyNotes automatically hides PDF pages whenever the window loses focus or a
                screen-capture shortcut is detected.
              </p>
              <button
                type="button"
                onClick={() => setIsShieldActive(false)}
                className="w-full sn-btn-gold text-xs py-2.5"
              >
                Resume Reading
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Pagination Controls */}
      {!loading && !error && numPages > 0 && (
        <div className="shrink-0 border-t border-[#D4AF37]/25 bg-[#12110E] px-4 py-2.5 flex items-center justify-center gap-4">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="sn-btn-outline text-xs py-1.5 px-3 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </button>
          <span className="text-xs font-bold text-[#F5F3EF]">
            Page <span className="text-[#E6C25A]">{currentPage}</span> of {numPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= numPages}
            onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
            className="sn-btn-outline text-xs py-1.5 px-3 disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
