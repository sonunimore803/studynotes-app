import { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  IndianRupee,
  ShoppingBag,
  Tag,
  Users,
} from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";

export function AdminOverviewPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest("/api/admin/analytics")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const kpis = data?.kpis || {};
  const maxSourceCount = Math.max(
    1,
    ...(data?.marketing_breakdown || []).map((m) => m.student_count || 0)
  );

  return (
    <DashboardLayout
      title="Admin Analytics & Overview"
      subtitle="Sales Revenue, Active Students & Marketing Source Attribution"
    >
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="sn-card p-5 h-28 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
            <div className="sn-card p-5">
              <div className="flex items-center justify-between text-xs text-[#A8A29E]">
                <span>Total Sales Revenue</span>
                <IndianRupee className="h-4 w-4 text-[#D4AF37]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#E6C25A]">
                ₹{kpis.total_revenue_inr || 0}
              </div>
              <div className="text-[11px] text-[#A8A29E] mt-0.5">
                {kpis.paid_orders_count || 0} paid orders
              </div>
            </div>

            <div className="sn-card p-5">
              <div className="flex items-center justify-between text-xs text-[#A8A29E]">
                <span>Active Students</span>
                <Users className="h-4 w-4 text-[#D4AF37]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#F5F3EF]">
                {kpis.active_students || 0}
              </div>
              <div className="text-[11px] text-[#A8A29E] mt-0.5">
                {kpis.total_students || 0} registered students
              </div>
            </div>

            <div className="sn-card p-5">
              <div className="flex items-center justify-between text-xs text-[#A8A29E]">
                <span>365-Day Passes</span>
                <ShoppingBag className="h-4 w-4 text-[#D4AF37]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#F5F3EF]">
                {kpis.active_enrollments || 0}
              </div>
              <div className="text-[11px] text-[#A8A29E] mt-0.5">
                {kpis.expired_enrollments || 0} expired (renewal due)
              </div>
            </div>

            <div className="sn-card p-5">
              <div className="flex items-center justify-between text-xs text-[#A8A29E]">
                <span>Content Library</span>
                <BookOpen className="h-4 w-4 text-[#D4AF37]" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-[#F5F3EF]">
                {(kpis.chapter_notes_count || 0) + (kpis.board_questions_count || 0)} PDFs
              </div>
              <div className="text-[11px] text-[#A8A29E] mt-0.5">
                {kpis.tests_count || 0} MCQ Mock Tests
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 w-full">
            {/* Marketing Attribution Breakdown */}
            <div className="sn-card p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
                <BarChart3 className="h-4 w-4" />
                <span>Marketing Sources (Instagram vs YouTube vs Other)</span>
              </div>
              <div className="space-y-3.5">
                {(data?.marketing_breakdown || []).map((m) => {
                  const pct = Math.round(((m.student_count || 0) / maxSourceCount) * 100);
                  return (
                    <div key={m.source} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#F5F3EF]">{m.source}</span>
                        <span className="text-[#A8A29E]">
                          {m.student_count} students • {m.paid_orders} paid (
                          <strong className="text-[#E6C25A]">₹{m.revenue_inr}</strong>)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#12110E] border border-[#D4AF37]/20 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#D4AF37] to-[#E6C25A]"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Promo / Offer Code Breakdown */}
            <div className="sn-card p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
                <Tag className="h-4 w-4" />
                <span>Offer &amp; Referral Code Performance</span>
              </div>

              {data?.promo_breakdown?.length ? (
                <div className="space-y-2.5">
                  {data.promo_breakdown.map((p) => (
                    <div
                      key={p.code}
                      className="sn-card-inset p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-bold text-sm text-[#E6C25A]">{p.code}</div>
                        <div className="text-[11px] text-[#A8A29E]">
                          {p.discount_type === "percent"
                            ? `${p.discount_value}% off`
                            : `₹${p.discount_value} off`}{" "}
                          • {p.paid_uses} paid uses
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-bold text-[#F5F3EF]">₹{p.revenue_inr}</div>
                        <div className="text-[11px] text-[#A8A29E]">
                          ₹{p.discount_inr} saved
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#A8A29E]">No offer codes created yet.</p>
              )}
            </div>
          </div>

          {/* Recent Orders */}
          <div className="sn-card p-6 space-y-4">
            <h3 className="text-base font-bold text-[#F5F3EF]">Recent Class Purchases</h3>
            {data?.recent_orders?.length ? (
              <>
                <div className="space-y-3 sm:hidden">
                  {data.recent_orders.map((o) => (
                    <div key={o.id} className="sn-card-inset p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[#F5F3EF] truncate">
                            {o.full_name}
                          </div>
                          <div className="text-[11px] text-[#A8A29E] break-all">{o.email}</div>
                        </div>
                        <span className="rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-2.5 py-0.5 text-[11px] font-bold text-[#E6C25A] shrink-0">
                          {o.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                        <span className="text-[#A8A29E]">Class</span>
                        <span className="text-[#F5F3EF]">Class {o.class_name}</span>
                        <span className="text-[#A8A29E]">Source</span>
                        <span className="text-[#F5F3EF] truncate">{o.heard_from}</span>
                        <span className="text-[#A8A29E]">Offer</span>
                        <span className="text-[#E6C25A] truncate">{o.promo_code || "—"}</span>
                        <span className="text-[#A8A29E]">Paid</span>
                        <span className="font-bold text-[#E6C25A]">₹{o.final_amount_inr}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#D4AF37]/20 text-[#A8A29E]">
                      <th className="py-2 pr-4">Student</th>
                      <th className="py-2 pr-4">Class</th>
                      <th className="py-2 pr-4">Source</th>
                      <th className="py-2 pr-4">Offer Code</th>
                      <th className="py-2 pr-4">Paid</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D4AF37]/10">
                    {data.recent_orders.map((o) => (
                      <tr key={o.id}>
                        <td className="py-2.5 pr-4">
                          <div className="font-semibold text-[#F5F3EF]">{o.full_name}</div>
                          <div className="text-[11px] text-[#A8A29E]">{o.email}</div>
                        </td>
                        <td className="py-2.5 pr-4 font-semibold text-[#F5F3EF]">
                          Class {o.class_name}
                        </td>
                        <td className="py-2.5 pr-4 text-[#A8A29E]">{o.heard_from}</td>
                        <td className="py-2.5 pr-4 text-[#E6C25A]">{o.promo_code || "—"}</td>
                        <td className="py-2.5 pr-4 font-bold text-[#E6C25A]">
                          ₹{o.final_amount_inr}
                        </td>
                        <td className="py-2.5">
                          <span className="rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-2.5 py-0.5 text-[11px] font-bold text-[#E6C25A]">
                            {o.status.toUpperCase()}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </>
            ) : (
              <p className="text-xs text-[#A8A29E]">No orders yet.</p>
            )}
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
