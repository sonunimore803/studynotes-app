import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Search, ShieldPlus } from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";

export function AdminStudentsPage() {
  const { publicSettings } = usePublicSettings();
  const { showToast } = useToast();

  const [students, setStudents] = useState([]);
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState("ALL");
  const [grantModal, setGrantModal] = useState(null);
  const [grantClass, setGrantClass] = useState("10th");
  const [grantDays, setGrantDays] = useState(365);

  const loadStudents = useCallback(async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (classFilter !== "ALL") params.set("class_name", classFilter);
    const res = await apiRequest(`/api/admin/students?${params.toString()}`);
    setStudents(res.students || []);
  }, [query, classFilter]);

  useEffect(() => {
    loadStudents().catch(() => {});
  }, [loadStudents]);

  const handleGrantAccess = async (e) => {
    e.preventDefault();
    if (!grantModal) return;
    try {
      const res = await apiRequest(`/api/admin/students/${grantModal.id}/grant-access`, {
        method: "POST",
        body: { class_name: grantClass, days: Number(grantDays) },
      });
      showToast(res.message, "success");
      setGrantModal(null);
      await loadStudents();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  return (
    <DashboardLayout
      title="Students & 365-Day Enrollments"
      subtitle="Search Registered Students, Marketing Sources & Grant/Renew Access"
    >
      <div className="space-y-5">
        <div className="sn-card p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search student name, email or phone..."
              className="sn-input pl-10"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="sn-input sm:w-44"
          >
            <option value="ALL">All Classes</option>
            {(publicSettings.valid_classes || []).map((cls) => (
              <option key={cls} value={cls}>
                Class {cls}
              </option>
            ))}
          </select>
        </div>

        <div className="sn-card p-5">
          <div className="space-y-3 sm:hidden">
            {students.map((s) => (
              <div key={s.id} className="sn-card-inset p-3.5 space-y-3">
                <div>
                  <div className="font-bold text-sm text-[#F5F3EF]">{s.full_name}</div>
                  <div className="text-[11px] text-[#A8A29E] break-all">
                    {s.email} {s.phone ? `• ${s.phone}` : ""}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <span className="text-[#A8A29E]">Target class</span>
                  <span className="font-semibold text-[#E6C25A]">Class {s.target_class}</span>
                  <span className="text-[#A8A29E]">Study medium</span>
                  <span className="text-[#F5F3EF]">{s.medium || "English"}</span>
                  <span className="text-[#A8A29E]">Source / referral</span>
                  <span className="text-[#F5F3EF] break-words">
                    {s.heard_from}
                    {s.referral_code_used ? ` / ${s.referral_code_used}` : ""}
                  </span>
                </div>
                <div>
                  <div className="text-[11px] text-[#A8A29E] mb-1">Subscriptions</div>
                  {s.enrollments?.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {s.enrollments.map((enrollment) => (
                        <span
                          key={enrollment.id}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                            enrollment.is_active
                              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                              : "bg-[#2A1215] border-[#F87171]/40 text-[#F87171]"
                          }`}
                        >
                          Class {enrollment.class_name}:{" "}
                          {enrollment.is_active ? `${enrollment.remaining_days}d left` : "Expired"}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-[#A8A29E]">Free / No Pass</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGrantModal(s);
                    setGrantClass(s.target_class);
                    setGrantDays(365);
                  }}
                  className="sn-btn-outline text-xs py-1.5 px-3 w-full"
                >
                  <ShieldPlus className="h-3.5 w-3.5 text-[#E6C25A]" />
                  Grant / Extend
                </button>
              </div>
            ))}
          </div>
          <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#D4AF37]/20 text-[#A8A29E]">
                <th className="py-2.5 pr-4">Student</th>
                <th className="py-2.5 pr-4">Target Class</th>
                <th className="py-2.5 pr-4">Study Medium</th>
                <th className="py-2.5 pr-4">Source / Referral</th>
                <th className="py-2.5 pr-4">Subscriptions (365d)</th>
                <th className="py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D4AF37]/10">
              {students.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 pr-4">
                    <div className="font-bold text-[#F5F3EF]">{s.full_name}</div>
                    <div className="text-[11px] text-[#A8A29E]">
                      {s.email} {s.phone ? `• ${s.phone}` : ""}
                    </div>
                  </td>
                  <td className="py-3 pr-4 font-semibold text-[#E6C25A]">
                    Class {s.target_class}
                  </td>
                  <td className="py-3 pr-4 text-[#F5F3EF]">{s.medium || "English"}</td>
                  <td className="py-3 pr-4 text-xs">
                    <div className="text-[#F5F3EF]">{s.heard_from}</div>
                    {s.referral_code_used && (
                      <div className="text-[#E6C25A]">Code: {s.referral_code_used}</div>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    {s.enrollments?.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {s.enrollments.map((e) => (
                          <span
                            key={e.id}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                              e.is_active
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                : "bg-[#2A1215] border-[#F87171]/40 text-[#F87171]"
                            }`}
                          >
                            Class {e.class_name}:{" "}
                            {e.is_active ? `${e.remaining_days}d left` : "Expired"}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-[#A8A29E]">Free / No Pass</span>
                    )}
                  </td>
                  <td className="py-3">
                    <button
                      type="button"
                      onClick={() => {
                        setGrantModal(s);
                        setGrantClass(s.target_class);
                        setGrantDays(365);
                      }}
                      className="sn-btn-outline text-xs py-1.5 px-3"
                    >
                      <ShieldPlus className="h-3.5 w-3.5 text-[#E6C25A]" />
                      Grant / Extend
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </div>

      {grantModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleGrantAccess} className="w-full max-w-sm sn-card p-6 space-y-4">
            <h3 className="font-bold text-lg text-[#F5F3EF]">
              Grant Access — {grantModal.full_name}
            </h3>
            <div>
              <label className="block text-xs text-[#A8A29E] mb-1">Class</label>
              <select
                value={grantClass}
                onChange={(e) => setGrantClass(e.target.value)}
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
              <label className="block text-xs text-[#A8A29E] mb-1">Validity Days</label>
              <input
                type="number"
                min={1}
                value={grantDays}
                onChange={(e) => setGrantDays(e.target.value)}
                className="sn-input"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setGrantModal(null)}
                className="flex-1 sn-btn-outline text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="flex-1 sn-btn-gold text-xs">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Activate
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
