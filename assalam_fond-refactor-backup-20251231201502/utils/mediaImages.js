export const PROJECT_IMAGES_BUCKET = "projets";

export function getSupabaseStoragePublicUrl(bucket, storagePath) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is not configured.");
  }

  const url = new URL(supabaseUrl);
  const encodedPath = storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return new URL(
    `/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`,
    url,
  ).toString();
}

export function normalizeImageUrl(value) {
  if (typeof value !== "string") return "";

  return value
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/%25(?=[0-9a-f]{2})/gi, "%");
}

export function getUsableProjectImages(images = []) {
  return (Array.isArray(images) ? images : [])
    .filter((image) => image && image.status !== "deleted")
    .map((image) => ({
      ...image,
      image_url: normalizeImageUrl(image.image_url || image.url),
    }))
    .filter((image) => image.image_url)
    .sort((left, right) => {
      const dateOrder = (left.created_at || "").localeCompare(
        right.created_at || "",
      );
      return (
        dateOrder || String(left.id || "").localeCompare(String(right.id || ""))
      );
    });
}

const configuredSupabaseHostname = (() => {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    return url ? new URL(url).hostname : null;
  } catch {
    return null;
  }
})();

function isValidConfiguredImageUrl(value) {
  if (typeof value !== "string" || !value) return false;
  if (!configuredSupabaseHostname) return false;
  try {
    return new URL(value).hostname === configuredSupabaseHostname;
  } catch {
    return false;
  }
}

export function attachProjectImages(projects = [], images = []) {
  const usableImages = getUsableProjectImages(images);

  return (Array.isArray(projects) ? projects : []).map((project) => {
    const projectImages = usableImages.filter(
      (image) => String(image.project_id) === String(project.id),
    );

    // Only use project.image when it points to the configured Supabase host.
    // Legacy URLs from a different/dead Supabase project are ignored so the
    // first actual project image is used instead (prevents Next.js from
    // rejecting unconfigured hostnames).
    const projectImage = normalizeImageUrl(project.image);
    const image =
      isValidConfiguredImageUrl(projectImage) && projectImage
        ? projectImage
        : projectImages[0]?.image_url || "";

    return {
      ...project,
      image,
      images: projectImages,
    };
  });
}

export function resolveBlogImage(blog, projectImages = [], index = 0) {
  const savedImage = normalizeImageUrl(blog?.image);
  if (savedImage) return savedImage;

  const images = Array.isArray(projectImages) ? projectImages : [];
  for (let offset = 0; offset < images.length; offset++) {
    const candidate = images[(index + offset) % images.length];
    if (!candidate || candidate.status === "deleted") continue;

    const imageUrl = normalizeImageUrl(
      typeof candidate === "string"
        ? candidate
        : candidate.image_url || candidate.url,
    );
    if (imageUrl) return imageUrl;
  }

  return "/placeholder-image.jpg";
}
