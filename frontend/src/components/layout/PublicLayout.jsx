import { Link, useLocation } from "react-router-dom";
import { ArrowRight, Download, ShieldCheck } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";
import { usePwaInstall } from "../../hooks/usePwaInstall";
import { BrandLogo } from "../common/BrandLogo";
import { ThemeToggle } from "../common/ThemeToggle";

export function PublicLayout({ children }) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { publicSettings } = usePublicSettings();
  const { showToast } = useToast();
  const { isInstalled, promptInstall } = usePwaInstall();
  const isAuthPage = pathname === "/login" || pathname === "/register";

  const handleInstall = async () => {
    const ok = await promptInstall();
    if (!ok) {
      showToast(
        "Tap your browser menu (⋮ or Share) and choose 'Install App' / 'Add to Home Screen'.",
        "info",
        5500
      );
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0A08] text-[#F5F3EF]">
      <header className="sticky top-0 z-40 border-b border-[#D4AF37]/20 bg-[#0B0A08]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto w-full min-w-0 px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex-1 min-w-0 overflow-hidden">
            <BrandLogo
              size="sm"
              showText
              to="/"
              brandName={publicSettings.brand_name}
              domainLabel={publicSettings.domain}
              sessionLabel={null}
            />
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="shrink-0">
              <ThemeToggle />
            </div>
            {!isInstalled && (
              <button
                type="button"
                onClick={handleInstall}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/30 bg-[#171512] px-3 py-2 text-xs font-semibold text-[#E6C25A] hover:bg-[#D4AF37]/15 transition"
              >
                <Download className="h-3.5 w-3.5" />
                Install App
              </button>
            )}

            {user ? (
              <Link
                to={user.role === "admin" ? "/admin" : "/portal"}
                className="sn-btn-gold text-[10px] sm:text-sm py-2 px-2.5 sm:px-4 whitespace-nowrap shrink-0"
              >
                {user.role === "admin" ? "Admin Console" : "Open My Portal"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                {!isAuthPage && (
                  <Link
                    to="/login"
                    className="sn-btn-outline text-[10px] sm:text-sm py-2 px-2.5 sm:px-3.5 whitespace-nowrap shrink-0"
                  >
                    Sign In
                  </Link>
                )}
                <Link
                  to="/register"
                  className="sn-btn-gold text-[10px] sm:text-sm py-2 px-2.5 sm:px-4 whitespace-nowrap shrink-0"
                >
                  Start @ ₹{publicSettings.default_class_price}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#D4AF37]/20 bg-[#12110E] py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <BrandLogo
              size="sm"
              showText
              to="/"
              brandName={publicSettings.brand_name}
              domainLabel="https://studynotes.space"
              sessionLabel={publicSettings.academic_session}
            />
            <p className="mt-2.5 text-xs text-[#A8A29E] max-w-md">
              Protected study notes, important board questions & mock tests for Classes 5th to 12th.
            </p>
          </div>
          <div className="text-xs text-[#A8A29E] space-y-1">
            <div className="flex items-center gap-1.5 text-[#E6C25A] font-semibold">
              <ShieldCheck className="h-3.5 w-3.5" />
              Support: {publicSettings.support_email} • {publicSettings.support_phone}
            </div>
            <div>© {new Date().getFullYear()} StudyNotes (studynotes.space). All rights reserved.</div>
          </div>
        </div>
      </footer>
    </div>
  );
}
