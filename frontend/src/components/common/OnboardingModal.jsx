import { useState } from "react";
import { Sparkles, Tag, CheckCircle2 } from "lucide-react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";

export function OnboardingModal() {
  const { user, completeOnboarding } = useAuth();
  const { publicSettings } = usePublicSettings();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [targetClass, setTargetClass] = useState(user?.target_class || "10th");
  const [medium, setMedium] = useState(user?.medium || "English");
  const [heardFrom, setHeardFrom] = useState(user?.heard_from || "Instagram");
  const [referralCode, setReferralCode] = useState(user?.referral_code_used || "");
  const [promoFeedback, setPromoFeedback] = useState(null);
  const [saving, setSaving] = useState(false);

  if (!user || user.role === "admin" || user.onboarding_completed) {
    return null;
  }

  const handleCheckCode = async () => {
    if (!referralCode.trim()) return;
    try {
      const data = await apiRequest("/api/public/validate-promo", {
        method: "POST",
        body: { code: referralCode, class_name: targetClass },
      });
      setPromoFeedback({
        ok: true,
        text: `Applied ${data.promo.code}! Save ₹${data.discountAmount} (Pay ₹${data.finalAmount} for 365 days)`,
      });
    } catch (err) {
      setPromoFeedback({ ok: false, text: err.message });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await completeOnboarding({
        full_name: fullName,
        target_class: targetClass,
        medium,
        heard_from: heardFrom,
        referral_code: referralCode.trim() || null,
      });
      showToast("Profile setup complete! Welcome to StudyNotes.", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md sn-card p-6 shadow-2xl border-[#D4AF37]/45">
        <div className="flex items-center gap-2.5 text-[#E6C25A] mb-2">
          <Sparkles className="h-5 w-5" />
          <span className="text-xs font-bold uppercase tracking-widest">
            1st-Time Student Setup
          </span>
        </div>
        <h2 className="text-xl font-bold text-[#F5F3EF]">
          Personalize Your StudyNotes Portal
        </h2>
        <p className="text-xs text-[#A8A29E] mt-1 mb-5">
          Select your target class so we can organize your Chapter Notes, Board Questions & Tests.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
              Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Aarav Sharma"
              className="sn-input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
              Target Class (5th to 12th)
            </label>
            <select
              value={targetClass}
              onChange={(e) => setTargetClass(e.target.value)}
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
              Study Medium
            </label>
            <select
              value={medium}
              onChange={(e) => setMedium(e.target.value)}
              className="sn-input"
            >
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
              Where did you hear about us?
            </label>
            <select
              value={heardFrom}
              onChange={(e) => setHeardFrom(e.target.value)}
              className="sn-input"
            >
              {(publicSettings.marketing_sources || []).map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
              Offer / Referral Code (Optional)
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="h-4 w-4 text-[#D4AF37] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={referralCode}
                  onChange={(e) => {
                    setReferralCode(e.target.value.toUpperCase());
                    setPromoFeedback(null);
                  }}
                  placeholder="e.g., WELCOME10"
                  className="sn-input pl-9 uppercase"
                />
              </div>
              <button
                type="button"
                onClick={handleCheckCode}
                className="sn-btn-outline text-xs px-3.5 shrink-0"
              >
                Verify
              </button>
            </div>
            {promoFeedback && (
              <p
                className={`mt-1.5 text-xs flex items-center gap-1 ${
                  promoFeedback.ok ? "text-[#E6C25A]" : "text-[#F87171]"
                }`}
              >
                {promoFeedback.ok && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                {promoFeedback.text}
              </p>
            )}
          </div>

          <button type="submit" disabled={saving} className="w-full sn-btn-gold mt-2">
            {saving ? "Saving..." : "Continue to My Portal"}
          </button>
        </form>
      </div>
    </div>
  );
}
