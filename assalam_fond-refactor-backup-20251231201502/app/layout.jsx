import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "sonner";
import { AppDataProvider } from "../components/AppDataContext";
import { getInitialAppData } from "../utils/initialData";

const cairo = localFont({
  src: "./fonts/Cairo-VF.ttf",
  weight: "200 1000",
  style: "normal",
  variable: "--font-cairo",
  display: "swap",
});
const readexPro = localFont({
  src: "./fonts/ReadexPro-VF.ttf",
  weight: "160 700",
  style: "normal",
  variable: "--font-readex-pro",
  display: "swap",
});

export const metadata = {
  title: "Assalam Foundation - Supporting Communities Through Action",
  description:
    "Assalam Foundation is a non-profit organization dedicated to promoting sustainable development and empowerment in local communities through education, health, and economic programs.",
};

export default async function RootLayout({ children, params }) {
  const { locale } = await params;

  // Resolve locale: fall back to the configured default ('fr') when no
  // locale prefix is present (e.g. root '/' with localePrefix: 'as-needed').
  const resolvedLocale = locale || "fr";

  // Fetch initial data on the server side
  const initialData = await getInitialAppData(resolvedLocale);

  return (
    <html
      lang={resolvedLocale}
      dir={resolvedLocale === "ar" ? "rtl" : "ltr"}
    >
      <body
        className={`${cairo.variable} ${readexPro.variable} font-readex-pro`}
      >
        <AppDataProvider initialData={initialData}>
          {children}
          <Toaster />
        </AppDataProvider>
      </body>
    </html>
  );
}
