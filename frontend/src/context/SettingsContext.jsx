import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "../api/client";

const SettingsContext = createContext(null);

const FALLBACK_SETTINGS = {
  brand_name: "StudyNotes",
  domain: "studynotes.space",
  academic_session: "SESSION 2026-27",
  default_class_price: 49,
  validity_days: 365,
  support_phone: "+91 98765 43210",
  support_whatsapp: "919876543210",
  support_email: "support@studynotes.space",
  support_hours: "Mon–Sat, 9:00 AM – 8:00 PM IST",
  hero_tagline: "Board-Ready Notes & High-Yield Questions for Classes 5th to 12th",
  razorpay_configured: false,
  valid_classes: ["5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"],
  marketing_sources: ["Instagram", "YouTube", "Friend/Teacher", "Google", "Other"],
};

export function SettingsProvider({ children }) {
  const [publicSettings, setPublicSettings] = useState(FALLBACK_SETTINGS);
  const [classesCatalog, setClassesCatalog] = useState([]);
  const [loadingSettings, setLoadingSettings] = useState(true);

  const refreshSettings = useCallback(async () => {
    try {
      const [settingsData, classesData] = await Promise.all([
        apiRequest("/api/public/settings"),
        apiRequest("/api/public/classes"),
      ]);
      setPublicSettings({ ...FALLBACK_SETTINGS, ...settingsData });
      setClassesCatalog(classesData?.classes || []);
    } catch {
      // Keep fallback settings if backend temporarily unavailable
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  return (
    <SettingsContext.Provider
      value={{ publicSettings, classesCatalog, loadingSettings, refreshSettings }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function usePublicSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("usePublicSettings must be used within SettingsProvider");
  return ctx;
}
