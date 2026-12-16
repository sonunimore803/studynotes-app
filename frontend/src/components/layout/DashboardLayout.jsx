import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Award,
  BookOpen,
  ClipboardCheck,
  Download,
  GraduationCap,
  HelpCircle,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";
import { usePwaInstall } from "../../hooks/usePwaInstall";
import { BrandLogo } from "../common/BrandLogo";
import { ThemeToggle } from "../common/ThemeToggle";

export function DashboardLayout({ children, title, subtitle, headerRight }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout } = useAuth();
  const { publicSettings } = usePublicSettings();
  const { showToast } = useToast();
  const { isInstalled, promptInstall } = usePwaInstall();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const handleInstallClick = async () => {
    const accepted = await promptInstall();
    if (!accepted) {
      showToast(
        "To install StudyNotes App, tap your browser menu (⋮ or Share) and choose 'Add to Home Screen' / 'Install App'.",
        "info",
        6000
      );
    }
  };

  const navItems =
    user?.role === "admin"
      ? [
          { label: "Overview & Analytics", to: "/admin", icon: LayoutDashboard, end: true },
          { label: "Pricing & Offer Codes", to: "/admin/pricing", icon: IndianRupee },
          { label: "Content & PDFs", to: "/admin/content", icon: BookOpen },
          { label: "Test Builder", to: "/admin/tests", icon: ClipboardCheck },
          { label: "Students & Orders", to: "/admin/students", icon: Users },
          { label: "App Settings", to: "/admin/settings", icon: Settings },
        ]
      : [
          { label: "My Portal & Performance", to: "/portal", icon: GraduationCap },
          { label: "My Notes", to: "/my-notes", icon: BookOpen },
          { label: "My Tests", to: "/my-tests", icon: ClipboardCheck },
          { label: "My Results", to: "/my-results", icon: Award },
          { label: "Help & Support", to: "/support", icon: HelpCircle },
          { label: "Account & Security", to: "/account", icon: Settings },
        ];

  const roleBadge =
    user?.role === "admin"
      ? "Administrator • studynotes.space"
      : `Student • Class ${user?.target_class || "10th"}`;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#171512] text-[#F5F3EF] border-r border-[#D4AF37]/25">
      {/* Header */}
      <div className="p-5 border-b border-[#D4AF37]/20 bg-[#12110E]">
        <BrandLogo
          size="md"
          showText
          to={user?.role === "admin" ? "/admin" : "/portal"}
          brandName={publicSettings?.brand_name || "StudyNotes"}
          domainLabel={publicSettings?.domain || "studynotes.space"}
          sessionLabel={publicSettings?.academic_session || "SESSION 2026-27"}
        />
      </div>

      {/* Student Profile Card */}
      <div className="px-4 py-4 border-b border-[#D4AF37]/20">
        <div className="rounded-xl bg-[#12110E] border border-[#D4AF37]/25 p-3.5 shadow-inner">
          <div className="text-sm font-bold text-[#F5F3EF] truncate">
            {user?.full_name || "Student"}
          </div>
          <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#E6C25A]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
            <span className="truncate">{roleBadge}</span>
          </div>
        </div>
      </div>

      {/* Menu Items */}
      <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={Boolean(item.end)}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  isActive
                    ? "bg-gradient-to-r from-[#D4AF37]/20 to-[#E6C25A]/5 text-[#E6C25A] border border-[#D4AF37]/45 shadow-sm"
                    : "text-[#A8A29E] hover:text-[#F5F3EF] hover:bg-white/[0.04] border border-transparent"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom Action */}
      <div className="p-4 border-t border-[#D4AF37]/20 space-y-2.5 bg-[#12110E]">
        {!isInstalled && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-semibold text-[#E6C25A] hover:bg-[#D4AF37]/20 transition"
          >
            <Download className="h-3.5 w-3.5" />
            Install StudyNotes PWA
          </button>
        )}
        <button type="button" onClick={handleLogout} className="sn-btn-signout text-sm">
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#0B0A08] text-[#F5F3EF] w-full max-w-[100vw] overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Navigation Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute top-4 right-4 z-20 rounded-lg bg-[#12110E] border border-[#D4AF37]/30 text-[#A8A29E] hover:text-[#F5F3EF] p-1.5"
              aria-label="Close Navigation Drawer"
            >
              <X className="h-4 w-4" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-x-hidden">
        <header className="sticky top-0 z-30 border-b border-[#D4AF37]/20 bg-[#0B0A08]/90 backdrop-blur-md px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-3 w-full">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-xl bg-[#171512] border border-[#D4AF37]/30 p-2 text-[#E6C25A] hover:bg-[#1E1B16] shrink-0"
              aria-label="Open navigation menu"
            >
              <span className="sr-only">Open menu</span>
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-xl font-bold text-[#F5F3EF] truncate">{title}</h1>
              {subtitle && (
                <p className="text-[10px] sm:text-xs text-[#A8A29E] truncate">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <ThemeToggle />
          </div>
        </header>

        <main className="dashboard-content flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-4 sm:py-6 max-w-7xl w-full mx-auto overflow-x-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}
