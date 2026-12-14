import { Clock, Mail, MessageCircle, Phone, ShieldCheck } from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { usePublicSettings } from "../../context/SettingsContext";

export function HelpSupportPage() {
  const { publicSettings } = usePublicSettings();

  const waUrl = `https://wa.me/${String(publicSettings.support_whatsapp || "").replace(/\D/g, "")}?text=${encodeURIComponent(
    "Hello StudyNotes Support, I need assistance with my account."
  )}`;

  return (
    <DashboardLayout
      title="Help & Support"
      subtitle="Official Support Phone, WhatsApp & Email for studynotes.space"
    >
      <div className="space-y-6 max-w-4xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sn-card p-6 space-y-4">
            <div className="h-11 w-11 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center text-[#E6C25A]">
              <Phone className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#A8A29E]">
                Support Phone &amp; WhatsApp
              </div>
              <div className="text-xl font-extrabold text-[#F5F3EF] mt-1">
                {publicSettings.support_phone}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#A8A29E] mt-1">
                <Clock className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span>{publicSettings.support_hours}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <a
                href={`tel:${publicSettings.support_phone}`}
                className="sn-btn-outline text-xs py-2 px-4"
              >
                Call Support
              </a>
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="sn-btn-gold text-xs py-2 px-4"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Chat on WhatsApp
              </a>
            </div>
          </div>

          <div className="sn-card p-6 space-y-4">
            <div className="h-11 w-11 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center text-[#E6C25A]">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#A8A29E]">
                Official Support Email
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-[#E6C25A] mt-1 break-all">
                {publicSettings.support_email}
              </div>
              <p className="text-xs text-[#A8A29E] mt-1">
                For payment receipts, account recovery, or content queries.
              </p>
            </div>
            <a
              href={`mailto:${publicSettings.support_email}?subject=StudyNotes%20Support%20Request`}
              className="sn-btn-gold text-xs py-2 px-4 inline-flex"
            >
              Send Support Email
            </a>
          </div>
        </div>

        <div className="sn-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
            <ShieldCheck className="h-4 w-4" />
            <span>Frequently Asked Questions</span>
          </div>
          <div className="space-y-3 text-sm">
            {[
              {
                q: "How long does my class unlock remain valid?",
                a: `Every class unlock stays active for exactly ${publicSettings.validity_days} days from the purchase date. You can view your remaining days inside My Portal & Performance.`,
              },
              {
                q: "Why can't I download PDFs or take screenshots?",
                a: "To protect original StudyNotes board materials against piracy, PDFs open exclusively inside our watermarked in-app canvas viewer with focus-loss shielding.",
              },
              {
                q: "Can I unlock multiple classes under one account?",
                a: "Yes! You can unlock any class from Class 5th to Class 12th using Razorpay UPI, Cards, or Netbanking inside My Portal or My Notes.",
              },
            ].map((faq) => (
              <div key={faq.q} className="sn-card-inset p-4">
                <div className="font-bold text-[#F5F3EF] text-sm">{faq.q}</div>
                <p className="text-xs text-[#A8A29E] mt-1 leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
