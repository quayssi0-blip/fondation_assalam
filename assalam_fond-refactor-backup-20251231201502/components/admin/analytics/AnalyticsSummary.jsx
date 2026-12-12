"use client";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { authenticatedFetch } from "@/utils/api";

const labels = [
  ["newProjects", "New Projects"],
  ["newBlogPosts", "New Blog Posts"],
  ["newComments", "New Comments"],
  ["newMessages", "New Messages"],
];

export default function AnalyticsSummary({ isDarkMode = false, period = "30d" }) {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    const loadSummary = async () => {
      setError(null);
      try {
        const response = await authenticatedFetch(
          `/api/analytics/summary?period=${encodeURIComponent(period)}`,
        );
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error || "Failed to load analytics summary");
        }
        if (active) setSummary(result.data?.summary || {});
      } catch (loadError) {
        if (active) setError(loadError.message);
      }
    };
    loadSummary();
    return () => {
      active = false;
    };
  }, [period]);

  return (
    <Card
      className={`shadow-lg ${isDarkMode ? "bg-slate-800 border-slate-600" : "bg-white border-slate-200"}`}
    >
      <CardHeader>
        <CardTitle className={isDarkMode ? "text-white" : "text-gray-800"}>
          Activity Summary ({period})
        </CardTitle>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-red-600">Could not load summary: {error}</p>
        ) : !summary ? (
          <p className="text-sm text-slate-500">Loading summary…</p>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
            {labels.map(([key, title]) => {
              const item = summary[key] || {};
              const growth = Number(item.growth) || 0;
              return (
                <div key={key} className="text-center">
                  <div className="text-3xl font-bold text-blue-600">
                    {Number(item.value) || 0}
                  </div>
                  <div className={isDarkMode ? "text-sm text-slate-400" : "text-sm text-gray-600"}>
                    {title}
                  </div>
                  <div className={`mt-1 text-xs ${growth >= 0 ? "text-green-600" : "text-red-600"}`}>
                    {growth > 0 ? "+" : ""}{growth}% vs previous period
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
