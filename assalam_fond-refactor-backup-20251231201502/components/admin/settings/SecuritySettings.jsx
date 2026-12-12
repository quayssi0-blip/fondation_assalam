import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function SecuritySettings({ isDarkMode = false }) {
  return (
    <Card className={isDarkMode ? "border-slate-600 bg-slate-800" : "bg-white"}>
      <CardHeader>
        <CardTitle className={isDarkMode ? "text-white" : "text-gray-800"}>
          Account security
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className={isDarkMode ? "text-slate-300" : "text-slate-600"}>
          Administrator sign-in is handled by Supabase Auth. Two-factor setup,
          configurable session timeout, and password policy controls are not
          integrated, so this page no longer shows buttons that imply those
          changes have been applied.
        </p>
      </CardContent>
    </Card>
  );
}
