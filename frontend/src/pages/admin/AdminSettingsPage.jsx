import { useEffect, useState } from "react";
import { Globe, KeyRound, Save, Settings } from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";

export function AdminSettingsPage() {
  const { user, syncSessionData } = useAuth();
  const { refreshSettings } = usePublicSettings();
  const { showToast } = useToast();

  const [settings, setSettings] = useState({
    academic_session: "SESSION 2026-27",
    support_phone: "+91 98765 43210",
    support_whatsapp: "919876543210",
    support_email: "support@studynotes.space",
    support_hours: "Mon-Sat, 9:00 AM - 8:00 PM IST",
    hero_tagline: "",
  });
  const [deployment, setDeployment] = useState(null);
  const [saving, setSaving] = useState(false);
  const [adminName, setAdminName] = useState(user?.full_name || "");
  const [savingName, setSavingName] = useState(false);

  const [passwords, setPasswords] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [savingPass, setSavingPass] = useState(false);

  useEffect(() => {
    apiRequest("/api/admin/settings")
      .then((res) => {
        setSettings((prev) => ({ ...prev, ...(res.settings || {}) }));
        setDeployment(res.deployment || null);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setAdminName(user?.full_name || "");
  }, [user?.full_name]);

  const handleSaveAdminName = async (e) => {
    e.preventDefault();
    setSavingName(true);
    try {
      const res = await apiRequest("/api/admin/profile", {
        method: "PUT",
        body: { full_name: adminName },
      });
      syncSessionData({ user: res.user });
      showToast(res.message, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSavingName(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest("/api/admin/settings", {
        method: "PUT",
        body: settings,
      });
      await refreshSettings();
      showToast("App settings saved and live across StudyNotes!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleAdminPassword = async (e) => {
    e.preventDefault();
    if (passwords.new_password !== passwords.confirm_password) {
      showToast("New passwords do not match", "error");
      return;
    }
    setSavingPass(true);
    try {
      const res = await apiRequest("/api/admin/password", {
        method: "PUT",
        body: {
          current_password: passwords.current_password,
          new_password: passwords.new_password,
        },
      });
      showToast(res.message, "success");
      setPasswords({ current_password: "", new_password: "", confirm_password: "" });
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <DashboardLayout
      title="App Settings & Security"
      subtitle="Update Support Phone/Email, Academic Session, Admin Password & Domain Info"
    >
      <div className="space-y-6 max-w-5xl">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
          <div className="space-y-6">
          <form onSubmit={handleSaveAdminName} className="sn-card p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
              <Settings className="h-4 w-4" />
              <span>Admin Profile</span>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Admin Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                className="sn-input"
              />
            </div>
            <button type="submit" disabled={savingName} className="sn-btn-gold text-xs sm:text-sm">
              <Save className="h-4 w-4" />
              {savingName ? "Saving..." : "Save Admin Name"}
            </button>
          </form>

          <form onSubmit={handleSaveSettings} className="sn-card p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
              <Settings className="h-4 w-4" />
              <span>Support &amp; Brand Configuration</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Academic Session Label
              </label>
              <input
                type="text"
                required
                value={settings.academic_session}
                onChange={(e) =>
                  setSettings({ ...settings, academic_session: e.target.value })
                }
                className="sn-input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                  Support Phone Number
                </label>
                <input
                  type="text"
                  required
                  value={settings.support_phone}
                  onChange={(e) =>
                    setSettings({ ...settings, support_phone: e.target.value })
                  }
                  className="sn-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                  WhatsApp Number (Digits)
                </label>
                <input
                  type="text"
                  required
                  value={settings.support_whatsapp}
                  onChange={(e) =>
                    setSettings({ ...settings, support_whatsapp: e.target.value })
                  }
                  className="sn-input"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Support Email
              </label>
              <input
                type="email"
                required
                value={settings.support_email}
                onChange={(e) =>
                  setSettings({ ...settings, support_email: e.target.value })
                }
                className="sn-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Support Hours
              </label>
              <input
                type="text"
                required
                value={settings.support_hours}
                onChange={(e) =>
                  setSettings({ ...settings, support_hours: e.target.value })
                }
                className="sn-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                Hero Tagline
              </label>
              <input
                type="text"
                required
                value={settings.hero_tagline}
                onChange={(e) => setSettings({ ...settings, hero_tagline: e.target.value })}
                className="sn-input"
              />
            </div>

            <button type="submit" disabled={saving} className="sn-btn-gold text-xs sm:text-sm">
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save App Settings"}
            </button>
          </form>
          </div>

          <div className="space-y-6">
            <form onSubmit={handleAdminPassword} className="sn-card p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
                <KeyRound className="h-4 w-4" />
                <span>Update Admin Password</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                  Current Admin Password
                </label>
                <input
                  type="password"
                  required
                  value={passwords.current_password}
                  onChange={(e) =>
                    setPasswords({ ...passwords, current_password: e.target.value })
                  }
                  className="sn-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                  New Admin Password
                </label>
                <input
                  type="password"
                  required
                  minLength={12}
                  value={passwords.new_password}
                  onChange={(e) =>
                    setPasswords({ ...passwords, new_password: e.target.value })
                  }
                  className="sn-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={12}
                  value={passwords.confirm_password}
                  onChange={(e) =>
                    setPasswords({ ...passwords, confirm_password: e.target.value })
                  }
                  className="sn-input"
                />
              </div>

              <button type="submit" disabled={savingPass} className="sn-btn-gold text-xs sm:text-sm">
                <KeyRound className="h-4 w-4" />
                {savingPass ? "Updating..." : "Change Admin Password"}
              </button>
            </form>

            {deployment && (
              <div className="sn-card p-6 space-y-3">
                <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
                  <Globe className="h-4 w-4" />
                  <span>Production Domain &amp; Webhook Config</span>
                </div>
                <div className="sn-card-inset p-3.5 space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#A8A29E]">Canonical URL</span>
                    <span className="font-mono text-[#F5F3EF]">{deployment.app_url}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#A8A29E]">Razorpay Webhook</span>
                    <span className="font-mono text-[#E6C25A] break-all">
                      {deployment.razorpay_webhook_url}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#A8A29E]">Razorpay Live Keys</span>
                    <span className="font-bold text-[#F5F3EF]">
                      {deployment.razorpay_configured ? "Configured" : "Sandbox Mode"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#A8A29E]">SMTP Email Server</span>
                    <span className="font-bold text-[#F5F3EF]">
                      {deployment.smtp_configured ? "Configured" : "Dev Preview Log"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#A8A29E]">Permanent Notes Storage</span>
                    <span className="font-bold text-[#E6C25A]">
                      {deployment.storage_mode || "Permanent Database BLOB Storage"}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

