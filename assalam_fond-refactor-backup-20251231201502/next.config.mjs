import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.js");

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
let supabaseHostname;

try {
  supabaseHostname = supabaseUrl ? new URL(supabaseUrl).hostname : null;
} catch {
  supabaseHostname = null;
}

// Additional Supabase project hostnames referenced by legacy image URLs
// in the database (e.g. projects.image field) that differ from the
// configured NEXT_PUBLIC_SUPABASE_URL.
const legacySupabaseHostnames = ["hpymvpexiunftdgeobiw.supabase.co"];

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      ...(supabaseHostname
        ? [
            {
              protocol: "https",
              hostname: supabaseHostname,
              port: "",
              pathname: "/storage/v1/object/public/**",
            },
          ]
        : []),
      ...legacySupabaseHostnames.map((hostname) => ({
        protocol: "https",
        hostname,
        port: "",
        pathname: "/storage/v1/object/public/**",
      })),
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        port: "",
        pathname: "/**",
      },
    ],
  },
};

export default withNextIntl(nextConfig);
