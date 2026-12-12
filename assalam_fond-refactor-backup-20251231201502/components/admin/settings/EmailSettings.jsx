import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function EmailSettings({ isDarkMode = false }) {
  return (
    <Card className={isDarkMode ? "border-slate-600 bg-slate-800" : "bg-white"}>
      <CardHeader>
        <CardTitle className={isDarkMode ? "text-white" : "text-gray-800"}>
          Email delivery
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className={isDarkMode ? "text-slate-300" : "text-slate-600"}>
          SMTP delivery is not configured in this application yet. The previous
          form only displayed example values and did not save or send email.
          Configure a mail provider on the server before enabling email controls
          here.
        </p>
      </CardContent>
    </Card>
  );
}
