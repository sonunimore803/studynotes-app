import { useCallback, useEffect, useState } from "react";
import { IndianRupee, Plus, Save, Tag, Trash2 } from "lucide-react";
import { apiRequest } from "../../api/client";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { usePublicSettings } from "../../context/SettingsContext";
import { useToast } from "../../context/ToastContext";

export function AdminPricingPage() {
  const { refreshSettings, publicSettings } = usePublicSettings();
  const { showToast } = useToast();

  const [defaultPrice, setDefaultPrice] = useState(49);
  const [validityDays, setValidityDays] = useState(365);
  const [classes, setClasses] = useState([]);
  const [promos, setPromos] = useState([]);
  const [savingPricing, setSavingPricing] = useState(false);

  const [newPromo, setNewPromo] = useState({
    code: "",
    description: "",
    discount_type: "flat",
    discount_value: 10,
    max_uses: "",
    applicable_class: "",
  });
  const [creatingPromo, setCreatingPromo] = useState(false);

  const loadData = useCallback(async () => {
    const [pRes, prRes] = await Promise.all([
      apiRequest("/api/admin/pricing"),
      apiRequest("/api/admin/promos"),
    ]);
    setDefaultPrice(pRes.default_class_price);
    setValidityDays(pRes.validity_days);
    setClasses(pRes.classes || []);
    setPromos(prRes.promos || []);
  }, []);

  useEffect(() => {
    loadData().catch(() => {});
  }, [loadData]);

  const handleSavePricing = async (e) => {
    e.preventDefault();
    setSavingPricing(true);
    try {
      const overrides = classes.map((c) => ({
        class_name: c.class_name,
        custom_price_inr:
          c.custom_price_inr === "" || c.custom_price_inr === null
            ? null
            : Number(c.custom_price_inr),
      }));
      await apiRequest("/api/admin/pricing", {
        method: "PUT",
        body: {
          default_class_price: Number(defaultPrice),
          validity_days: Number(validityDays),
          class_overrides: overrides,
        },
      });
      await refreshSettings();
      await loadData();
      showToast("Pricing & 365-day validity updated across StudyNotes!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSavingPricing(false);
    }
  };

  const handleCreatePromo = async (e) => {
    e.preventDefault();
    setCreatingPromo(true);
    try {
      await apiRequest("/api/admin/promos", {
        method: "POST",
        body: {
          code: newPromo.code,
          description: newPromo.description,
          discount_type: newPromo.discount_type,
          discount_value: Number(newPromo.discount_value),
          max_uses: newPromo.max_uses ? Number(newPromo.max_uses) : null,
          applicable_class: newPromo.applicable_class || null,
          is_active: true,
        },
      });
      setNewPromo({
        code: "",
        description: "",
        discount_type: "flat",
        discount_value: 10,
        max_uses: "",
        applicable_class: "",
      });
      await loadData();
      showToast("Offer code created!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setCreatingPromo(false);
    }
  };

  const togglePromoActive = async (promo) => {
    try {
      await apiRequest(`/api/admin/promos/${promo.id}`, {
        method: "PUT",
        body: { is_active: !promo.is_active },
      });
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const deletePromo = async (id) => {
    try {
      await apiRequest(`/api/admin/promos/${id}`, { method: "DELETE" });
      await loadData();
      showToast("Offer code removed", "info");
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  return (
    <DashboardLayout
      title="Dynamic Pricing & Offer Codes"
      subtitle="Edit Class Prices (Default ₹49 / 365 Days) & Create Promo Codes"
    >
      <div className="space-y-6">
        {/* Global & Per-Class Pricing */}
        <form onSubmit={handleSavePricing} className="sn-card p-6 space-y-5">
          <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
            <IndianRupee className="h-4 w-4" />
            <span>Class Pricing &amp; Validity Configuration</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Default Price Per Class (₹ INR)
              </label>
              <input
                type="number"
                min={0}
                required
                value={defaultPrice}
                onChange={(e) => setDefaultPrice(e.target.value)}
                className="sn-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Access Validity (Days)
              </label>
              <input
                type="number"
                min={1}
                required
                value={validityDays}
                onChange={(e) => setValidityDays(e.target.value)}
                className="sn-input"
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-[#A8A29E] mb-2">
              Optional Per-Class Custom Price Overrides (Leave blank to use default ₹{defaultPrice})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {classes.map((c, idx) => (
                <div key={c.class_name} className="sn-card-inset p-3">
                  <label className="block text-xs font-bold text-[#F5F3EF] mb-1">
                    Class {c.class_name}
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder={`₹${defaultPrice} (default)`}
                    value={c.custom_price_inr ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setClasses((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, custom_price_inr: val === "" ? null : Number(val) }
                            : item
                        )
                      );
                    }}
                    className="sn-input text-xs py-1.5"
                  />
                </div>
              ))}
            </div>
          </div>

          <button type="submit" disabled={savingPricing} className="sn-btn-gold text-xs sm:text-sm">
            <Save className="h-4 w-4" />
            {savingPricing ? "Saving Pricing..." : "Save Pricing Changes"}
          </button>
        </form>

        {/* Promo Codes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
          <form onSubmit={handleCreatePromo} className="lg:col-span-5 sn-card p-6 space-y-4 h-fit">
            <div className="flex items-center gap-2 text-[#E6C25A] font-bold text-sm">
              <Plus className="h-4 w-4" />
              <span>Create New Offer / Referral Code</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Code Name *
              </label>
              <input
                type="text"
                required
                value={newPromo.code}
                onChange={(e) =>
                  setNewPromo({ ...newPromo, code: e.target.value.toUpperCase() })
                }
                placeholder="e.g., DIWALI25"
                className="sn-input uppercase"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Discount Type
                </label>
                <select
                  value={newPromo.discount_type}
                  onChange={(e) =>
                    setNewPromo({ ...newPromo, discount_type: e.target.value })
                  }
                  className="sn-input"
                >
                  <option value="flat">Flat ₹ Off</option>
                  <option value="percent">Percentage %</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Value *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={newPromo.discount_value}
                  onChange={(e) =>
                    setNewPromo({ ...newPromo, discount_value: e.target.value })
                  }
                  className="sn-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Class Scope
                </label>
                <select
                  value={newPromo.applicable_class}
                  onChange={(e) =>
                    setNewPromo({ ...newPromo, applicable_class: e.target.value })
                  }
                  className="sn-input"
                >
                  <option value="">All Classes</option>
                  {(publicSettings.valid_classes || []).map((cls) => (
                    <option key={cls} value={cls}>
                      Class {cls} Only
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                  Max Uses (Optional)
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="Unlimited"
                  value={newPromo.max_uses}
                  onChange={(e) => setNewPromo({ ...newPromo, max_uses: e.target.value })}
                  className="sn-input"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Description
              </label>
              <input
                type="text"
                value={newPromo.description}
                onChange={(e) => setNewPromo({ ...newPromo, description: e.target.value })}
                placeholder="Festival discount offer"
                className="sn-input"
              />
            </div>

            <button type="submit" disabled={creatingPromo} className="w-full sn-btn-gold text-xs sm:text-sm">
              <Tag className="h-4 w-4" />
              {creatingPromo ? "Creating..." : "Create Offer Code"}
            </button>
          </form>

          <div className="lg:col-span-7 sn-card p-6 space-y-4">
            <h3 className="text-base font-bold text-[#F5F3EF]">Active &amp; Past Offer Codes</h3>
            <div className="space-y-3">
              {promos.map((p) => (
                <div
                  key={p.id}
                  className="sn-card-inset p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[#E6C25A]">{p.code}</span>
                      <span className="rounded-md bg-[#171512] border border-[#D4AF37]/25 px-2 py-0.5 text-[11px] font-semibold text-[#F5F3EF]">
                        {p.discount_type === "percent"
                          ? `${p.discount_value}% OFF`
                          : `₹${p.discount_value} OFF`}
                      </span>
                      {p.applicable_class && (
                        <span className="text-[11px] text-[#A8A29E]">
                          Class {p.applicable_class}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#A8A29E] mt-0.5">
                      {p.description || "Offer code"} • Used {p.used_count}
                      {p.max_uses ? `/${p.max_uses}` : ""} times
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => togglePromoActive(p)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold border ${
                        p.is_active
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          : "bg-[#171512] border-[#D4AF37]/20 text-[#A8A29E]"
                      }`}
                    >
                      {p.is_active ? "Active" : "Paused"}
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePromo(p.id)}
                      className="rounded-lg bg-[#2A1215] border border-[#F87171]/35 p-1.5 text-[#F87171]"
                      aria-label="Delete offer code"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
