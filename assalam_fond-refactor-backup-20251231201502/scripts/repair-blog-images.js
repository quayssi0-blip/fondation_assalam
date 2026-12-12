require("dotenv").config({ path: ".env.local" });

const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");

const supabaseUrl =
  process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const applyChanges = process.argv.includes("--apply");
const projectImagesBucket = "projets";
const allowedArguments = new Set(["--apply", "--dry-run"]);
const unknownArguments = process.argv
  .slice(2)
  .filter((arg) => !allowedArguments.has(arg));

if (unknownArguments.length > 0) {
  console.error(`Unknown argument(s): ${unknownArguments.join(", ")}`);
  console.error(
    "Usage: node scripts/repair-blog-images.js [--dry-run|--apply]",
  );
  process.exit(1);
}

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.",
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false },
});
const stopWords = new Set([
  "avec",
  "dans",
  "des",
  "les",
  "pour",
  "sur",
  "the",
  "and",
  "for",
  "from",
  "with",
]);

function decodeStoragePath(value) {
  let decoded = value;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }
  return decoded.replace(/^\/+|\/+$/g, "");
}

function getPublicStoragePath(url, bucket) {
  if (!url || typeof url !== "string") return null;

  try {
    const parsedUrl = new URL(url.trim().replace(/^["']|["']$/g, ""));
    const marker = `/storage/v1/object/public/${bucket}/`;
    const markerIndex = parsedUrl.pathname.indexOf(marker);
    if (markerIndex < 0) return null;

    const pathStart = markerIndex + marker.length;
    const storagePath = decodeStoragePath(parsedUrl.pathname.slice(pathStart));
    return storagePath && !storagePath.split("/").includes("..")
      ? storagePath
      : null;
  } catch {
    return null;
  }
}

function getText(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    return Object.values(value).filter(Boolean).join(" ");
  }
  return "";
}

function getTokens(value) {
  return new Set(
    getText(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length > 2 && !stopWords.has(token)),
  );
}

function getProjectText(project) {
  return [project?.title, project?.excerpt, project?.categories, project?.goals]
    .flat()
    .filter(Boolean)
    .join(" ");
}

function getContentType(storagePath) {
  switch (path.extname(storagePath).toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".gif":
      return "image/gif";
    case ".webp":
      return "image/webp";
    case ".avif":
      return "image/avif";
    default:
      return null;
  }
}

function getSafeFileName(blog, sourcePath) {
  const blogKey = String(blog.slug || blog.id)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const extension = path.extname(sourcePath).toLowerCase();
  return `blogs/${blogKey}-${blog.id}${extension}`;
}

function rankImagesForBlog(blog, images, projectsById, usageCounts) {
  const blogTokens = getTokens([
    blog.title,
    blog.excerpt,
    blog.category,
    blog.tags,
  ]);
  const existingProjectPath = getPublicStoragePath(
    blog.image,
    projectImagesBucket,
  );

  return images
    .map((image) => {
      const project = projectsById.get(String(image.project_id));
      const imageTokens = getTokens([
        getProjectText(project),
        image.alt_text,
        path.basename(image.storagePath),
      ]);
      const score = [...blogTokens].reduce(
        (total, token) => total + (imageTokens.has(token) ? 1 : 0),
        0,
      );

      return {
        ...image,
        score: score + (existingProjectPath === image.storagePath ? 100 : 0),
        useCount: usageCounts.get(image.storagePath) || 0,
      };
    })
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.useCount - right.useCount ||
        left.storagePath.localeCompare(right.storagePath),
    );
}

async function imageExistsInBlogsBucket(imageUrl) {
  const storagePath = getPublicStoragePath(imageUrl, "blogs");
  if (!storagePath) return false;

  const { error } = await supabase.storage.from("blogs").download(storagePath);
  return !error;
}

async function copyImageToBlogsBucket(blog, candidates) {
  let lastError;

  for (const candidate of candidates) {
    try {
      const { data, error: downloadError } = await supabase.storage
        .from(projectImagesBucket)
        .download(candidate.storagePath);
      if (downloadError) throw downloadError;

      const contentType = getContentType(candidate.storagePath);
      if (!contentType) {
        throw new Error(`Unsupported image format: ${candidate.storagePath}`);
      }

      const destinationPath = getSafeFileName(blog, candidate.storagePath);
      const { error: uploadError } = await supabase.storage
        .from("blogs")
        .upload(destinationPath, Buffer.from(await data.arrayBuffer()), {
          contentType,
          cacheControl: "3600",
          upsert: true,
        });
      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("blogs").getPublicUrl(destinationPath);
      const { error: updateError } = await supabase
        .from("blog_posts")
        .update({ image: publicUrl })
        .eq("id", blog.id);
      if (updateError) throw updateError;

      return { publicUrl, sourcePath: candidate.storagePath };
    } catch (error) {
      lastError = error;
      console.warn(
        `[retry ${blog.id}] Could not use ${candidate.storagePath}: ${error.message}`,
      );
    }
  }

  throw lastError || new Error("No usable project image was found.");
}

async function run() {
  const { data: buckets, error: bucketsError } =
    await supabase.storage.listBuckets();
  if (bucketsError) throw bucketsError;
  const availableBuckets = new Set(
    (buckets || []).map((bucket) => bucket.name),
  );
  for (const bucket of [projectImagesBucket, "blogs"]) {
    if (!availableBuckets.has(bucket)) {
      throw new Error(`Supabase Storage bucket "${bucket}" does not exist.`);
    }
  }

  const [blogsResult, imagesResult, projectsResult] = await Promise.all([
    supabase
      .from("blog_posts")
      .select("id, slug, title, excerpt, category, tags, image")
      .order("created_at", { ascending: true }),
    supabase
      .from("project_images")
      .select("id, project_id, image_url, alt_text"),
    supabase.from("projects").select("id, title, excerpt, categories, goals"),
  ]);

  for (const result of [blogsResult, imagesResult, projectsResult]) {
    if (result.error) throw result.error;
  }

  const projectsById = new Map(
    (projectsResult.data || []).map((project) => [String(project.id), project]),
  );
  const images = (imagesResult.data || [])
    .map((image) => ({
      ...image,
      storagePath: getPublicStoragePath(image.image_url, projectImagesBucket),
    }))
    .filter((image) => image.storagePath && getContentType(image.storagePath));
  const usageCounts = new Map();
  const blogs = blogsResult.data || [];
  let repaired = 0;
  let skipped = 0;
  let failed = 0;

  if (images.length === 0 && blogs.length > 0) {
    throw new Error("No usable images were found in the projects bucket.");
  }

  for (const blog of blogs) {
    if (await imageExistsInBlogsBucket(blog.image)) {
      console.log(`[skip ${blog.id}] image already exists in the blogs bucket`);
      skipped++;
      continue;
    }

    const candidates = rankImagesForBlog(
      blog,
      images,
      projectsById,
      usageCounts,
    );
    const candidate = candidates[0];
    if (!candidate) {
      console.error(`[missing ${blog.id}] no candidate image`);
      failed++;
      continue;
    }

    const relevance = candidate.score > 0 ? "matched" : "fallback";
    const destinationPath = getSafeFileName(blog, candidate.storagePath);
    console.log(
      `[${applyChanges ? "apply" : "dry-run"} ${blog.id}] ${relevance}: ${candidate.storagePath} -> ${destinationPath}`,
    );

    if (applyChanges) {
      try {
        const result = await copyImageToBlogsBucket(blog, candidates);
        usageCounts.set(
          result.sourcePath,
          (usageCounts.get(result.sourcePath) || 0) + 1,
        );
        repaired++;
      } catch (error) {
        console.error(`[failed ${blog.id}] ${error.message}`);
        failed++;
      }
    } else {
      usageCounts.set(
        candidate.storagePath,
        (usageCounts.get(candidate.storagePath) || 0) + 1,
      );
      repaired++;
    }
  }

  console.log(
    `Summary: ${repaired} ${applyChanges ? "repaired" : "planned"}, ${skipped} already valid, ${failed} failed.`,
  );
  if (failed > 0) process.exitCode = 1;
}

run().catch((error) => {
  console.error(`Blog image repair stopped: ${error.message}`);
  process.exitCode = 1;
});
