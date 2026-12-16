import { useEffect, useState } from "react";
import { KeyRound, Receipt, Save, User } from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useAuth } from "../../context/AuthContext";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";

export function AccountSecurityPage() {
  const { user, syncSessionData } = useAuth();
  const { publicSettings } = usePublicSettings();
  const { showToast } = useToast();

  const [profile, setProfile] = useState({
    full_name: user?.full_name || "",
    email: user?.email || "",
    phone: user?.phone || "",
    target_class: user?.target_class || "10th",
    medium: user?.medium || "English",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwords, setPasswords] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [savingPass, setSavingPass] = useState(false);

  const [orders, setOrders] = useState([]);

  useEffect(() => {
    apiRequest("/api/payments/my-orders")
      .then((d) => setOrders(d.orders || []))
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiRequest("/api/student/profile", {
        method: "PUT",
        body: profile,
      });
      syncSessionData({ user: res.user, enrollments: res.enrollments });
      showToast(res.message, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passwords.new_password !== passwords.confirm_password) {
      showToast("New passwords do not match", "error");
      return;
    }
    setSavingPass(true);
    try {
      const res = await apiRequest("/api/student/password", {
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
      title="Account & Security"
      subtitle="Manage Your Student Profile, Password & Order History"
    >
      <div className="space-y-6 max-w-5xl">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
          {/* Edit Profile */}
          <form onSubmit={handleSaveProfile} className="sn-card p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
              <User className="h-4 w-4" />
              <span>Edit Profile Details</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                value={profile.full_name}
                onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                className="sn-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                className="sn-input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={profile.phone}
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                  className="sn-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Target Class
                </label>
                <select
                  value={profile.target_class}
                  onChange={(e) => setProfile({ ...profile, target_class: e.target.value })}
                  className="sn-input"
                >
                  {(publicSettings.valid_classes || []).map((cls) => (
                    <option key={cls} value={cls}>
                      Class {cls}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Study Medium
              </label>
              <select
                value={profile.medium}
                onChange={(e) => setProfile({ ...profile, medium: e.target.value })}
                className="sn-input"
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
              </select>
            </div>

            <button type="submit" disabled={savingProfile} className="sn-btn-gold text-xs sm:text-sm">
              <Save className="h-4 w-4" />
              {savingProfile ? "Saving..." : "Save Profile Changes"}
            </button>
          </form>

          {/* Change Password */}
          <form onSubmit={handleChangePassword} className="sn-card p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
              <KeyRound className="h-4 w-4" />
              <span>Change Password</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Current Password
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
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                New Password
              </label>
              <input
                type="password"
                required
                minLength={12}
                value={passwords.new_password}
                onChange={(e) => setPasswords({ ...passwords, new_password: e.target.value })}
                className="sn-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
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
              {savingPass ? "Updating..." : "Update Password"}
            </button>
          </form>
        </div>

        {/* Order History */}
        <div className="sn-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
            <Receipt className="h-4 w-4" />
            <span>Payment &amp; Order History</span>
          </div>

          {orders.length ? (
            <>
              <div className="space-y-3 sm:hidden">
                {orders.map((o) => (
                  <div key={o.id} className="sn-card-inset p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-bold text-sm text-[#F5F3EF]">Class {o.class_name}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          o.status === "paid"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
                            : "bg-[#12110E] text-[#A8A29E] border border-[#D4AF37]/25"
                        }`}
                      >
                        {o.status.toUpperCase()}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      <span className="text-[#A8A29E]">Amount</span>
                      <span className="font-semibold text-[#E6C25A]">₹{o.final_amount_inr}</span>
                      <span className="text-[#A8A29E]">Offer code</span>
                      <span className="text-[#F5F3EF]">{o.promo_code || "—"}</span>
                      <span className="text-[#A8A29E]">Reference</span>
                      <span className="text-[#A8A29E] font-mono break-all">
                        {o.razorpay_payment_id || o.razorpay_order_id || `#${o.id}`}
                      </span>
                      <span className="text-[#A8A29E]">Date</span>
                      <span className="text-[#A8A29E]">
                        {new Date(o.created_at).toLocaleDateString("en-IN")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#D4AF37]/20 text-[#A8A29E]">
                    <th className="py-2.5 pr-4">Class</th>
                    <th className="py-2.5 pr-4">Amount</th>
                    <th className="py-2.5 pr-4">Offer Code</th>
                    <th className="py-2.5 pr-4">Reference</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/10">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 pr-4 font-bold text-[#F5F3EF]">Class {o.class_name}</td>
                      <td className="py-3 pr-4 text-[#E6C25A] font-semibold">
                        ₹{o.final_amount_inr}
                      </td>
                      <td className="py-3 pr-4 text-[#A8A29E]">{o.promo_code || "—"}</td>
                      <td className="py-3 pr-4 text-xs text-[#A8A29E] font-mono">
                        {o.razorpay_payment_id || o.razorpay_order_id || `#${o.id}`}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            o.status === "paid"
                              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
                              : "bg-[#12110E] text-[#A8A29E] border border-[#D4AF37]/25"
                          }`}
                        >
                          {o.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3 text-xs text-[#A8A29E]">
                        {new Date(o.created_at).toLocaleDateString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </>
          ) : (
            <p className="text-xs text-[#A8A29E]">No payment transactions yet.</p>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

