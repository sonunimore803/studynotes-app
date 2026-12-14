import { useEffect, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Landmark,
  ShieldCheck,
  Smartphone,
  Tag,
  X,
} from "lucide-react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";

export function RazorpayPayModal({
  isOpen,
  onClose,
  className,
  basePriceInr,
  validityDays = 365,
  isRenewal = false,
  onSuccess,
}) {
  const { user, syncSessionData } = useAuth();
  const { showToast } = useToast();

  const [promoCode, setPromoCode] = useState(user?.referral_code_used || "");
  const [promoState, setPromoState] = useState(null);
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [processing, setProcessing] = useState(false);

  // Sandbox Checkout Simulator UI when live Razorpay keys aren't set
  const [sandboxOrder, setSandboxOrder] = useState(null);
  const [sandboxMethod, setSandboxMethod] = useState("UPI");

  useEffect(() => {
    if (!isOpen) {
      setSandboxOrder(null);
      setProcessing(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && promoCode.trim()) {
      handleApplyPromo(true);
    } else if (isOpen) {
      setPromoState(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, className]);

  if (!isOpen) return null;

  const finalPrice = promoState?.valid ? promoState.finalAmount : basePriceInr;
  const discountAmount = promoState?.valid ? promoState.discountAmount : 0;

  const handleApplyPromo = async (silent = false) => {
    const code = promoCode.trim().toUpperCase();
    if (!code) {
      setPromoState(null);
      return;
    }
    setApplyingPromo(true);
    try {
      const data = await apiRequest("/api/public/validate-promo", {
        method: "POST",
        body: { code, class_name: className },
      });
      setPromoState(data);
      if (!silent) {
        showToast(`Offer ${code} applied! You save ₹${data.discountAmount}.`, "success");
      }
    } catch (err) {
      setPromoState({ valid: false, error: err.message });
      if (!silent) showToast(err.message, "error");
    } finally {
      setApplyingPromo(false);
    }
  };

  const handleStartPayment = async () => {
    setProcessing(true);
    try {
      const orderData = await apiRequest("/api/payments/create-order", {
        method: "POST",
        body: {
          class_name: className,
          promo_code: promoState?.valid ? promoState.promo.code : null,
        },
      });

      if (orderData.unlocked_immediately) {
        syncSessionData({ enrollments: orderData.enrollments });
        showToast(`Class ${className} unlocked for ${validityDays} days!`, "success");
        onSuccess?.(orderData);
        onClose();
        return;
      }

      if (orderData.mode === "razorpay" && window.Razorpay) {
        const options = {
          key: orderData.key_id,
          amount: orderData.amount_paise,
          currency: orderData.currency || "INR",
          name: "StudyNotes",
          description: `Class ${className} All Subjects (${validityDays}-Day Access)`,
          image: "/logo.png",
          order_id: orderData.razorpay_order_id,
          prefill: orderData.prefill,
          theme: {
            color: "#D4AF37",
          },
          handler: async (response) => {
            try {
              const verified = await apiRequest("/api/payments/verify", {
                method: "POST",
                body: {
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                },
              });
              syncSessionData({ enrollments: verified.enrollments });
              showToast(verified.message, "success");
              onSuccess?.(verified);
              onClose();
            } catch (err) {
              showToast(err.message, "error");
            }
          },
          modal: {
            ondismiss: () => setProcessing(false),
          },
        };
        const rzp = new window.Razorpay(options);
        rzp.open();
        return;
      }

      // Sandbox Dev Checkout mode (when live Razorpay keys aren't set locally)
      setSandboxOrder(orderData);
      setProcessing(false);
    } catch (err) {
      showToast(err.message, "error");
      setProcessing(false);
    }
  };

  const handleCompleteSandbox = async () => {
    if (!sandboxOrder) return;
    setProcessing(true);
    try {
      const verified = await apiRequest("/api/payments/verify", {
        method: "POST",
        body: {
          razorpay_order_id: sandboxOrder.razorpay_order_id,
          sandbox_method: sandboxMethod,
        },
      });
      syncSessionData({ enrollments: verified.enrollments });
      showToast(verified.message, "success");
      onSuccess?.(verified);
      onClose();
    } catch (err) {
      showToast(err.message, "error");
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md sn-card p-6 shadow-2xl border-[#D4AF37]/45 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 rounded-lg bg-[#12110E] border border-[#D4AF37]/25 p-1.5 text-[#A8A29E] hover:text-[#F5F3EF]"
          aria-label="Close checkout"
        >
          <X className="h-4 w-4" />
        </button>

        {!sandboxOrder ? (
          <>
            <div className="text-xs font-bold uppercase tracking-widest text-[#E6C25A]">
              {isRenewal ? "Renew 365-Day Access" : "Unlock Full Class Access"}
            </div>
            <h3 className="text-xl font-bold text-[#F5F3EF] mt-1">
              Class {className} — All Subjects
            </h3>
            <p className="text-xs text-[#A8A29E] mt-1">
              Includes all Chapter Notes, Important Board Questions & Online Mock Tests for{" "}
              <strong className="text-[#F5F3EF]">{validityDays} days</strong>.
            </p>

            {/* Offer / Referral Code */}
            <div className="mt-5">
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Offer / Referral Code
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="h-4 w-4 text-[#D4AF37] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => {
                      setPromoCode(e.target.value.toUpperCase());
                      setPromoState(null);
                    }}
                    placeholder="Enter code (e.g. WELCOME10)"
                    className="sn-input pl-9 uppercase text-sm"
                  />
                </div>
                <button
                  type="button"
                  disabled={applyingPromo || !promoCode.trim()}
                  onClick={() => handleApplyPromo(false)}
                  className="sn-btn-outline text-xs px-4 shrink-0"
                >
                  {applyingPromo ? "..." : "Apply"}
                </button>
              </div>
              {promoState && (
                <p
                  className={`mt-1.5 text-xs flex items-center gap-1 ${
                    promoState.valid ? "text-[#E6C25A]" : "text-[#F87171]"
                  }`}
                >
                  {promoState.valid && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                  {promoState.valid
                    ? `${promoState.promo.code} applied — ₹${promoState.discountAmount} off`
                    : promoState.error}
                </p>
              )}
            </div>

            {/* Price Breakdown */}
            <div className="mt-5 rounded-xl bg-[#12110E] border border-[#D4AF37]/25 p-4 space-y-2 text-sm">
              <div className="flex justify-between text-[#A8A29E]">
                <span>Class {className} (365-Day Pass)</span>
                <span>₹{basePriceInr}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-[#E6C25A]">
                  <span>Offer Discount ({promoState?.promo?.code})</span>
                  <span>− ₹{discountAmount}</span>
                </div>
              )}
              <div className="pt-2 border-t border-[#D4AF37]/20 flex justify-between items-center font-bold text-base">
                <span className="text-[#F5F3EF]">Total Payable</span>
                <span className="text-[#E6C25A] text-xl">₹{finalPrice}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={processing}
              onClick={handleStartPayment}
              className="w-full sn-btn-gold mt-5 py-3 text-sm"
            >
              {processing
                ? "Initializing Checkout..."
                : finalPrice === 0
                ? "Unlock Free Now"
                : `Pay ₹${finalPrice} via Razorpay (UPI / Card)`}
            </button>

            <div className="mt-3 flex items-center justify-center gap-2 text-[11px] text-[#A8A29E]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>256-bit Secured Payment • Instant 365-Day Activation</span>
            </div>
          </>
        ) : (
          <>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[11px] font-bold text-[#E6C25A]">
              Razorpay Test Sandbox Simulator
            </div>
            <h3 className="text-lg font-bold text-[#F5F3EF] mt-2">
              Complete Payment — ₹{sandboxOrder.amount_inr}
            </h3>
            <p className="text-xs text-[#A8A29E] mt-1">
              Order Ref: <code className="text-[#E6C25A]">{sandboxOrder.razorpay_order_id}</code>
            </p>

            <div className="mt-4 space-y-2.5">
              {[
                { id: "UPI", label: "UPI (GPay / PhonePe / Paytm)", icon: Smartphone },
                { id: "CARD", label: "Debit / Credit Card", icon: CreditCard },
                { id: "NETBANKING", label: "Netbanking (All Indian Banks)", icon: Landmark },
              ].map((m) => {
                const Icon = m.icon;
                const active = sandboxMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSandboxMethod(m.id)}
                    className={`w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition ${
                      active
                        ? "bg-[#D4AF37]/15 border-[#D4AF37] text-[#E6C25A]"
                        : "bg-[#12110E] border-[#D4AF37]/20 text-[#A8A29E] hover:text-[#F5F3EF]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={processing}
              onClick={handleCompleteSandbox}
              className="w-full sn-btn-gold mt-5 py-3 text-sm"
            >
              {processing
                ? "Verifying Payment..."
                : `Simulate ${sandboxMethod} Success (₹${sandboxOrder.amount_inr})`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
