import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, KeyRound, Lock, Mail } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { PublicLayout } from "../../components/layout/PublicLayout";
import { BrandLogo } from "../../components/common/BrandLogo";

export function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const data = await login({ identifier, password });
      showToast(`Welcome back, ${data.user.full_name}!`, "success");
      navigate(data.user.role === "admin" ? "/admin" : "/portal");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (id, pass) => {
    setIdentifier(id);
    setPassword(pass);
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-10 sm:py-16">
        <div className="sn-card p-6 sm:p-8 shadow-gold">
          <div className="flex justify-center mb-5">
            <BrandLogo size="lg" showText={false} to={null} />
          </div>
          <h1 className="text-2xl font-bold text-center text-[#F5F3EF]">
            Sign In to StudyNotes
          </h1>
          <p className="text-xs text-center text-[#A8A29E] mt-1 mb-6">
            Login with your Email or Phone Number &amp; Password
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Email Address or Phone Number
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="student@example.com or 9811223344"
                  className="sn-input pl-10"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[#A8A29E]">Password</label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-[#E6C25A] hover:underline"
                >
                  Forgot Password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="h-4 w-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPass ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="sn-input pl-10 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A8A29E] hover:text-[#F5F3EF]"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sn-btn-gold py-3 text-sm"
            >
              {submitting ? "Signing In..." : "Sign In"}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#A8A29E]">
            New to StudyNotes?{" "}
            <Link to="/register" className="text-[#E6C25A] font-semibold hover:underline">
              Create your student account
            </Link>
          </p>

          {/* Quick Demo Helper */}
          <div className="mt-6 pt-5 border-t border-[#D4AF37]/20">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#E6C25A] mb-2.5">
              <KeyRound className="h-3.5 w-3.5" />
              <span>Quick Demo Accounts (One-Tap Fill)</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => quickFill("aarav@studynotes.space", "Student@123")}
                className="rounded-lg bg-[#12110E] border border-[#D4AF37]/25 px-2.5 py-2 text-left hover:border-[#D4AF37]/60 transition"
              >
                <div className="font-bold text-[#F5F3EF]">Active Student</div>
                <div className="text-[#A8A29E] truncate">Class 10th (353d left)</div>
              </button>
              <button
                type="button"
                onClick={() => quickFill("rohan@studynotes.space", "Student@123")}
                className="rounded-lg bg-[#12110E] border border-[#D4AF37]/25 px-2.5 py-2 text-left hover:border-[#D4AF37]/60 transition"
              >
                <div className="font-bold text-[#F5F3EF]">Expired Renewal</div>
                <div className="text-[#A8A29E] truncate">365-Day Lock Demo</div>
              </button>
              <button
                type="button"
                onClick={() => quickFill("meera@studynotes.space", "Student@123")}
                className="rounded-lg bg-[#12110E] border border-[#D4AF37]/25 px-2.5 py-2 text-left hover:border-[#D4AF37]/60 transition"
              >
                <div className="font-bold text-[#F5F3EF]">Unpaid Student</div>
                <div className="text-[#A8A29E] truncate">Class 8th (Checkout)</div>
              </button>
              <button
                type="button"
                onClick={() => quickFill("admin@studynotes.space", "Admin@StudyNotes2026")}
                className="rounded-lg bg-[#12110E] border border-[#D4AF37]/25 px-2.5 py-2 text-left hover:border-[#D4AF37]/60 transition"
              >
                <div className="font-bold text-[#E6C25A]">Admin Panel</div>
                <div className="text-[#A8A29E] truncate">Full Control</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
