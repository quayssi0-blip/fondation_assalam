"use client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function AppearanceSettings({ isDarkMode = false, onThemeChange }) {
  return (
    <Card className={isDarkMode ? "border-slate-600 bg-slate-800" : "bg-white"}>
      <CardHeader>
        <CardTitle className={isDarkMode ? "text-white" : "text-gray-800"}>
          Admin panel appearance
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <label className={isDarkMode ? "text-slate-300" : "text-slate-700"}>
          Theme
        </label>
        <Select value={isDarkMode ? "dark" : "light"} onValueChange={onThemeChange}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="light">Light</SelectItem>
            <SelectItem value="dark">Dark</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-sm text-slate-500">
          This preference is saved in this browser and also controls the theme button in the header.
        </p>
      </CardContent>
    </Card>
  );
}
