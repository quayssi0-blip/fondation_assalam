"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { authenticatedFetch } from "@/utils/api";

function displayValue(value) {
  if (value && typeof value === "object") return JSON.stringify(value, null, 2);
  return value ?? "";
}

export default function GeneralSettings({ isDarkMode = false }) {
  const [settings, setSettings] = useState([]);
  const [jsonDrafts, setJsonDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;

    authenticatedFetch("/api/settings")
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result.error || "Failed to load settings");
        }
        if (mounted) setSettings(Array.isArray(result.data) ? result.data : []);
      })
      .catch((error) => {
        console.error("Error fetching settings:", error);
        if (mounted) toast.error(error.message || "Failed to load settings");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const updateValue = (key, value) => {
    setSettings((current) =>
      current.map((setting) =>
        setting.key === key ? { ...setting, value } : setting,
      ),
    );
  };

  const saveSettings = async () => {
    let payload;
    try {
      payload = settings.map((setting) => {
        const draft = jsonDrafts[setting.key];
        return {
          key: setting.key,
          type: setting.type,
          value:
            draft === undefined
              ? setting.value
              : JSON.parse(draft),
        };
      });
    } catch {
      toast.error("Please fix invalid JSON values before saving.");
      return;
    }

    setSaving(true);
    try {
      const response = await authenticatedFetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Failed to save settings");

      setSettings(Array.isArray(result.data) ? result.data : settings);
      setJsonDrafts({});
      toast.success("Settings saved");
    } catch (error) {
      toast.error(error.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const groups = settings.reduce((result, setting) => {
    const category = setting.category || "general";
    result[category] ||= [];
    result[category].push(setting);
    return result;
  }, {});

  const inputClass = isDarkMode ? "bg-slate-700 border-slate-600 text-white" : "";

  return (
    <div className="space-y-6">
      {loading ? <p>Loading settings...</p> : null}
      {!loading && settings.length === 0 ? (
        <p>No settings are available in the settings table.</p>
      ) : null}

      {Object.entries(groups).map(([category, items]) => (
        <Card
          key={category}
          className={isDarkMode ? "bg-slate-800 border-slate-600" : "bg-white border-slate-200"}
        >
          <CardHeader>
            <CardTitle className={isDarkMode ? "text-white" : "text-gray-800"}>
              {category}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {items.map((setting) => {
              const value = setting.value;
              const isJson = value !== null && typeof value === "object";
              return (
                <div key={setting.key} className={isJson ? "md:col-span-2" : ""}>
                  <label
                    htmlFor={`setting-${setting.key}`}
                    className="mb-1 block text-sm font-medium"
                  >
                    {setting.key}
                  </label>
                  {setting.description ? (
                    <p className="mb-1 text-xs text-slate-500">{setting.description}</p>
                  ) : null}
                  {typeof value === "boolean" ? (
                    <input
                      id={`setting-${setting.key}`}
                      type="checkbox"
                      checked={value}
                      disabled={loading || saving}
                      onChange={(event) => updateValue(setting.key, event.target.checked)}
                    />
                  ) : isJson ? (
                    <Textarea
                      id={`setting-${setting.key}`}
                      value={jsonDrafts[setting.key] ?? displayValue(value)}
                      disabled={loading || saving}
                      className={inputClass}
                      rows={4}
                      onChange={(event) =>
                        setJsonDrafts((current) => ({
                          ...current,
                          [setting.key]: event.target.value,
                        }))
                      }
                    />
                  ) : (
                    <Input
                      id={`setting-${setting.key}`}
                      type={typeof value === "number" ? "number" : "text"}
                      value={displayValue(value)}
                      disabled={loading || saving}
                      className={inputClass}
                      onChange={(event) =>
                        updateValue(
                          setting.key,
                          typeof value === "number"
                            ? event.target.value === "" ? null : Number(event.target.value)
                            : event.target.value,
                        )
                      }
                    />
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}

      <div className="flex justify-end">
        <Button onClick={saveSettings} disabled={loading || saving || settings.length === 0}>
          {saving ? "Saving..." : "Save settings"}
        </Button>
      </div>
    </div>
  );
}
