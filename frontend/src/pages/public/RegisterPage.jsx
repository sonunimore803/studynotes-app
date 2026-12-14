import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Phone, Tag, User } from "lucide-react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";
import { PublicLayout } from "../../components/layout/PublicLayout";
import { BrandLogo } from "../../components/common/BrandLogo";

export function RegisterPage() {
  const [searchParams] = useSearchParams();
  const initialClass = searchParams.get("class") || "10th";

  const { register } = useAuth();
  const { publicSettings } = usePublicSettings();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    password: "",
    medium: "English",
    target_class: (publicSettings.valid_classes || []).includes(initialClass)
      ? initialClass
      : "10th",
    heard_from: "Instagram",
    referral_code: "",
  });

  const [promoStatus, setPromoStatus] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleVerifyReferral = async () => {
    if (!form.referral_code.trim()) return;
    try {
      const data = await apiRequest("/api/public/validate-promo", {
        method: "POST",
        body: { code: form.referral_code, class_name: form.target_class },
      });
      setPromoStatus({
        ok: true,
        text: `Valid code! Save â‚¹${data.discountAmount} on Class ${form.target_class} (Final: â‚¹${data.finalAmount})`,
      });
    } catch (err) {
      setPromoStatus({ ok: false, text: err.message });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await register({
        full_name: form.full_name,
        email: form.email,
        phone: form.phone,
        password: form.password,
        target_class: form.target_class,
        medium: form.medium,
        heard_from: form.heard_from,
        referral_code: form.referral_code.trim() || null,
      });
      showToast("Welcome to StudyNotes! Your account is ready.", "success");
      navigate("/portal");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-lg mx-auto px-4 py-8 sm:py-12">
        <div className="sn-card p-6 sm:p-8 shadow-gold">
          <div className="flex justify-center mb-4">
            <BrandLogo size="md" showText={false} to={null} />
          </div>
          <h1 className="text-2xl font-bold text-center text-[#F5F3EF]">
            Create Your StudyNotes Account
          </h1>
          <p className="text-xs text-center text-[#A8A29E] mt-1 mb-6">
            1st-Time Student Onboarding â€¢ Select your class &amp; start studying
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Full Name *
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  placeholder="Enter your full name"
                  className="sn-input pl-10"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                  className="sn-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Phone Number (WhatsApp)
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="10-digit mobile number"
                    className="sn-input pl-10"
                  />
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Target Class (5th to 12th) *
                </label>
                <select
                  value={form.target_class}
                  onChange={(e) => setForm({ ...form, target_class: e.target.value })}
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
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Study Medium *
                </label>
                <select
                  required
                  value={form.medium}
                  onChange={(e) => setForm({ ...form, medium: e.target.value })}
                  className="sn-input"
                >
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Where did you hear about us? *
                </label>
                <select
                  value={form.heard_from}
                  onChange={(e) => setForm({ ...form, heard_from: e.target.value })}
                  className="sn-input"
                >
                  {(publicSettings.marketing_sources || []).map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Password *
              </label>
              <div>
                <input
                  type="password"
                  required
                  minLength={12}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="12+ characters with uppercase, lowercase, number & symbol"
                  className="sn-input"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Offer / Referral Code (Optional)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="h-4 w-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={form.referral_code}
                    onChange={(e) => {
                      setForm({ ...form, referral_code: e.target.value.toUpperCase() });
                      setPromoStatus(null);
                    }}
                    placeholder="e.g., WELCOME10 or BOARD20"
                    className="sn-input pl-10 uppercase"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleVerifyReferral}
                  className="sn-btn-outline text-xs px-4 shrink-0"
                >
                  Verify
                </button>
              </div>
              {promoStatus && (
                <p
                  className={`mt-1.5 text-xs flex items-center gap-1 ${
                    promoStatus.ok ? "text-[#E6C25A]" : "text-[#F87171]"
                  }`}
                >
                  {promoStatus.ok && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                  {promoStatus.text}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sn-btn-gold py-3 text-sm mt-2"
            >
              {submitting ? "Creating Account..." : "Create Account & Open Portal"}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#A8A29E]">
            Already registered?{" "}
            <Link to="/login" className="text-[#E6C25A] font-semibold hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}

