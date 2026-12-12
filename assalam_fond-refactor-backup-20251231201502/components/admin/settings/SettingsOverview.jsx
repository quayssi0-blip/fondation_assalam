"use client";
import AppearanceSettings from "./AppearanceSettings";
import GeneralSettings from "./GeneralSettings";

export default function SettingsOverview({ isDarkMode = false, onThemeChange }) {
  return (
    <section className="space-y-6">
      <div>
        <p className={isDarkMode ? "text-slate-400" : "text-slate-600"}>
          Manage the public site information and your admin panel appearance.
        </p>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <GeneralSettings isDarkMode={isDarkMode} />
        <AppearanceSettings
          isDarkMode={isDarkMode}
          onThemeChange={onThemeChange}
        />
      </div>
    </section>
  );
}
