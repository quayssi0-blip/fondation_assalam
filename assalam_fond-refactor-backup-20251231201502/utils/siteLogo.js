import { createClient } from "@/utils/supabase/client";

const LOGO_FILES = {
  fr: "logo_fr.png",
  en: "logo_an.png",
  ar: "logo_ar.png",
};

export function getLocalizedLogoUrl(locale) {
  const fileName = LOGO_FILES[locale];
  if (!fileName) return null;

  const { data } = createClient()
    .storage.from("assalam")
    .getPublicUrl(fileName);

  return data.publicUrl;
}
