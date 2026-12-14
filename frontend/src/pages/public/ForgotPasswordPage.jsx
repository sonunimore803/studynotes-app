import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, KeyRound, Lock, Mail } from "lucide-react";
import { apiRequest } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { PublicLayout } from "../../components/layout/PublicLayout";

export function ForgotPasswordPage() {
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [devPreviewOtp, setDevPreviewOtp] = useState(null);
  const [infoMessage, setInfoMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiRequest("/api/auth/forgot-password", {
        method: "POST",
        body: { identifier },
      });
      setInfoMessage(data.message);
      setDevPreviewOtp(data.dev_preview_otp || null);
      setStep(2);
      showToast("OTP generated! Check your registered email.", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiRequest("/api/auth/reset-password", {
        method: "POST",
        body: { identifier, otp, new_password: newPassword },
      });
      showToast(data.message, "success");
      navigate("/login");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-12 sm:py-16">
        <div className="sn-card p-6 sm:p-8 shadow-gold">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A8A29E] hover:text-[#E6C25A] mb-4"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </Link>

          <h1 className="text-2xl font-bold text-[#F5F3EF]">
            {step === 1 ? "Forgot Password" : "Enter OTP & New Password"}
          </h1>
          <p className="text-xs text-[#A8A29E] mt-1 mb-6">
            {step === 1
              ? "We will send a 6-digit verification OTP to your registered email address."
              : infoMessage}
          </p>

          {devPreviewOtp && step === 2 && (
            <div className="mb-4 rounded-xl bg-[#12110E] border border-[#D4AF37]/45 p-3.5 text-xs">
              <div className="font-bold text-[#E6C25A] flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                Local Email Preview (SMTP not configured)
              </div>
              <div className="text-[#A8A29E] mt-1">
                Your 6-digit verification OTP is:{" "}
                <strong className="text-[#F5F3EF] tracking-widest text-sm">{devPreviewOtp}</strong>
              </div>
            </div>
          )}

          {step === 1 ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Registered Email or Phone Number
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
              <button type="submit" disabled={loading} className="w-full sn-btn-gold py-3 text-sm">
                {loading ? "Sending OTP..." : "Send 6-Digit OTP"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  6-Digit OTP
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder="Enter 6-digit OTP"
                    className="sn-input pl-10 tracking-[0.25em] font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  New Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="sn-input pl-10"
                  />
                </div>
              </div>

              <button type="submit" disabled={loading} className="w-full sn-btn-gold py-3 text-sm">
                {loading ? "Resetting..." : "Verify OTP & Update Password"}
              </button>

              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-full sn-btn-outline text-xs py-2.5"
              >
                Use Different Email / Resend OTP
              </button>
            </form>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
