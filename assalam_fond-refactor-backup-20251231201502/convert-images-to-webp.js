// Safe, resumable Supabase Storage image conversion. Originals are always kept.
require("dotenv").config({ path: ".env.local" });
const fs = require("node:fs/promises");
const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");
const sharp = require("sharp");

const ROOT = __dirname;
const REPORTS = path.join(ROOT, "reports");
const PROGRESS = path.join(REPORTS, "webp-migration-progress.json");
const REPORT_JSON = path.join(REPORTS, "webp-migration-report.json");
const REPORT_TXT = path.join(REPORTS, "webp-migration-report.txt");
const IMAGE_EXT = /\.(jpe?g|png|bmp|tiff?|gif|avif|heic|heif|webp|jxl|jp2|j2k|ppm|pgm|pbm|pnm|ico)$/i;
const args = new Set(process.argv.slice(2));
const mode = args.has("--report") ? "report" : args.has("--dry-run") ? "dry-run" : "execute";
const concurrency = Math.max(1, Number(process.env.WEBP_CONCURRENCY) || 3);
const retries = 3;
const quality = 82;

function publicUrl(url, bucket, objectPath) {
  const enc = objectPath.split("/").map(encodeURIComponent).join("/");
  return `${url.replace(/\/$/, "")}/storage/v1/object/public/${encodeURIComponent(bucket)}/${enc}`;
}
function targetPath(p) { return p.replace(/\.[^.\/]+$/, ".webp"); }
function storageRef(value) {
  if (typeof value !== "string") return null;
  const m = value.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+?)(?:[?#].*)?$/);
  if (!m) return null;
  try { return { bucket: decodeURIComponent(m[1]), path: m[2].split("/").map(decodeURIComponent).join("/") }; }
  catch { return { bucket: m[1], path: m[2] }; }
}
async function retry(fn) {
  let error;
  for (let i = 0; i < retries; i++) {
    try {
      const result = await fn();
      if (result?.error) throw result.error;
      return result;
    } catch (e) { error = e; if (i + 1 < retries) await new Promise(r => setTimeout(r, 500 * (i + 1))); }
  }
  throw error;
}
async function listObjects(sb, bucket, folder = "", folders = new Set()) {
  const found = [];
  folders.add(`${bucket}/${folder}`);
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await retry(() => sb.storage.from(bucket).list(folder, { limit: 100, offset, sortBy: { column: "name", order: "asc" } }));
    if (error) throw error;
    for (const item of data || []) {
      const itemPath = folder ? `${folder}/${item.name}` : item.name;
      if (item.metadata) found.push({ bucket, path: itemPath, name: item.name, size: Number(item.metadata.size) || 0, mime: item.metadata.mimetype || "application/octet-stream" });
      else found.push(...await listObjects(sb, bucket, itemPath, folders));
    }
    if (!data || data.length < 100) break;
  }
  return found;
}
async function loadProgress(resume) {
  if (resume) try { return JSON.parse(await fs.readFile(PROGRESS, "utf8")); } catch {}
  return { startedAt: new Date().toISOString(), inventory: [], results: [], references: [], manual: [] };
}
async function saveProgress(p) { await fs.mkdir(REPORTS, { recursive: true }); await fs.writeFile(PROGRESS, JSON.stringify(p, null, 2)); }
function isRasterImage(o) {
  const ext = path.extname(o.path).toLowerCase();
  return ext !== ".svg" && o.mime !== "image/svg+xml" && (IMAGE_EXT.test(o.path) || o.mime.startsWith("image/"));
}

async function main() {
  if (mode === "report") {
    try { console.log(await fs.readFile(REPORT_TXT, "utf8")); } catch { console.error("No migration report exists yet."); process.exitCode = 1; }
    return;
  }
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set Supabase URL and service role key in .env.local.");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const started = Date.now();
  const progress = await loadProgress(args.has("--resume"));
  const { default: pLimit } = await import("p-limit");
  const { data: buckets, error } = await retry(() => sb.storage.listBuckets());
  if (error) throw error;
  const folders = new Set();
  const objects = [];
  for (const b of buckets || []) objects.push(...await listObjects(sb, b.name, "", folders));
  const inventory = objects.filter(isRasterImage);
  const candidates = inventory.filter(o => path.extname(o.path).toLowerCase() !== ".webp" && o.mime !== "image/webp");
  progress.inventory = inventory;
  console.log(`Buckets: ${(buckets || []).length}; folders: ${folders.size}; images: ${inventory.length}; conversion candidates: ${candidates.length}`);
  const already = new Map(progress.results.map(r => [`${r.bucket}/${r.path}`, r]));
  const limit = pLimit(concurrency);
  const results = inventory.filter(o => path.extname(o.path).toLowerCase() === ".webp" || o.mime === "image/webp").map(o => ({ ...o, status: "skipped", reason: "already_webp" }));
  results.push(...await Promise.all(candidates.map(obj => limit(async () => {
    const id = `${obj.bucket}/${obj.path}`;
    if (args.has("--resume") && already.has(id) && already.get(id).status !== "failed") return already.get(id);
    const ext = path.extname(obj.path).toLowerCase();
    const entry = { ...obj, status: "skipped", reason: "" };
    if (ext === ".gif") { entry.reason = "animation preservation not guaranteed; original retained"; return entry; }
    const dest = targetPath(obj.path);
    try {
      const { data: original, error: dlError } = await retry(() => sb.storage.from(obj.bucket).download(obj.path));
      if (dlError) throw dlError;
      const input = Buffer.from(await original.arrayBuffer());
      const meta = await sharp(input, { animated: false }).metadata();
      if (!meta.width || !meta.height || meta.pages > 1) { entry.reason = "unsupported or animated raster"; return entry; }
      const converted = await sharp(input, { animated: false }).rotate().webp({ quality, effort: 5, alphaQuality: 100 }).toBuffer();
      const verify = await sharp(converted).metadata();
      if (verify.format !== "webp" || verify.width !== meta.width || verify.height !== meta.height) throw new Error("converted dimensions/format validation failed");
      entry.originalSize = input.length; entry.webpSize = converted.length;
      entry.width = meta.width; entry.height = meta.height;
      if (converted.length >= input.length) { entry.reason = "WebP is not smaller; original preserved"; return entry; }
      entry.targetPath = dest;
      if (mode === "dry-run") { entry.status = "would_convert"; return entry; }
      // Do not overwrite any pre-existing target object.
      const { data: existing, error: existingError } = await sb.storage.from(obj.bucket).download(dest);
      if (!existingError && existing) {
        const existingBuffer = Buffer.from(await existing.arrayBuffer());
        const existingMeta = await sharp(existingBuffer).metadata();
        if (existingMeta.format !== "webp") throw new Error(`target already exists but is not WebP: ${dest}`);
        entry.webpSize = existingBuffer.length;
      } else {
        const { error: upError } = await retry(() => sb.storage.from(obj.bucket).upload(dest, converted, { contentType: "image/webp", upsert: false }));
        if (upError) throw upError;
      }
      const { data: check, error: checkError } = await retry(() => sb.storage.from(obj.bucket).download(dest));
      if (checkError) throw checkError;
      const verified = Buffer.from(await check.arrayBuffer());
      const vm = await sharp(verified).metadata();
      if (vm.format !== "webp" || check.type !== "image/webp") throw new Error("uploaded replacement failed MIME/decode verification");
      entry.status = "uploaded"; entry.newUrl = publicUrl(url, obj.bucket, dest);
      return entry;
    } catch (e) { entry.status = "failed"; entry.error = e.message; return entry; }
  }))));
  progress.results = results;
  // Update confirmed scalar URLs in known image-bearing tables only after verified upload.
  if (mode === "execute") {
    const map = new Map(results.filter(r => r.status === "uploaded").map(r => [publicUrl(url, r.bucket, r.path), r.newUrl]));
    const tables = [{ table: "project_images", field: "image_url" }, { table: "projects", field: "image" }, { table: "blog_posts", field: "image" }];
    for (const spec of tables) {
      const { data, error: readError } = await sb.from(spec.table).select(`id,${spec.field}`);
      if (readError) { progress.manual.push({ table: spec.table, issue: `reference scan failed: ${readError.message}` }); continue; }
      for (const row of data || []) {
        const ref = storageRef(row[spec.field]);
        if (!ref) continue;
        const next = publicUrl(url, ref.bucket, targetPath(ref.path));
        if (!map.has(row[spec.field])) continue;
        const { error: updError } = await sb.from(spec.table).update({ [spec.field]: next }).eq("id", row.id);
        if (updError) progress.manual.push({ table: spec.table, id: row.id, field: spec.field, issue: updError.message });
        else progress.references.push({ table: spec.table, id: row.id, field: spec.field, from: row[spec.field], to: next });
      }
    }
  }
  const summary = {
    mode, timestamp: new Date().toISOString(), bucketsInspected: (buckets || []).length, foldersInspected: folders.size,
    totalImagesDiscovered: inventory.length, conversionCandidates: candidates.length, converted: results.filter(r => r.status === "uploaded").length,
    wouldConvert: results.filter(r => r.status === "would_convert").length, skipped: results.filter(r => r.status === "skipped").length,
    failed: results.filter(r => r.status === "failed").length, uploaded: results.filter(r => r.status === "uploaded").length,
    referencesUpdated: progress.references.length,
    storageBytesWithOriginals: inventory.reduce((n, r) => n + r.size, 0),
    originalBytes: inventory.reduce((n, r) => n + r.size, 0) - results.filter(r => r.status === "uploaded").reduce((n, r) => n + (r.webpSize || 0), 0),
    webpBytes: inventory.reduce((n, r) => n + r.size, 0) - results.filter(r => r.status === "uploaded").reduce((n, r) => n + (r.originalSize || 0), 0),
    storageIncreaseWithOriginals: results.filter(r => r.status === "uploaded").reduce((n, r) => n + (r.webpSize || 0), 0),
    manualIntervention: progress.manual,
    originalsAwaitingDeletion: results.filter(r => r.status === "uploaded").map(r => ({ bucket: r.bucket, path: r.path })),
    executionSeconds: Math.round((Date.now() - started) / 1000), results,
  };
  summary.storageSavingsBytes = summary.originalBytes - summary.webpBytes;
  summary.savingsPercent = summary.originalBytes ? +(100 * summary.storageSavingsBytes / summary.originalBytes).toFixed(2) : 0;
  await saveProgress({ ...progress, summary });
  await fs.writeFile(REPORT_JSON, JSON.stringify(summary, null, 2));
  const txt = [`Supabase WebP migration (${mode})`, `Buckets inspected: ${summary.bucketsInspected}`, `Folders inspected: ${summary.foldersInspected}`, `Images discovered: ${summary.totalImagesDiscovered}`, `Conversion candidates: ${summary.conversionCandidates}`, `Converted/uploaded: ${summary.uploaded}`, `Would convert: ${summary.wouldConvert}`, `Skipped: ${summary.skipped}`, `Failed: ${summary.failed}`, `References updated: ${summary.referencesUpdated}`, `Baseline original bytes: ${summary.originalBytes}`, `Optimized image bytes: ${summary.webpBytes}`, `Estimated savings after original deletion: ${summary.storageSavingsBytes} (${summary.savingsPercent}%)`, `Current storage with originals retained: ${summary.storageBytesWithOriginals}`, `Additional storage while originals are retained: ${summary.storageIncreaseWithOriginals}`, `Manual intervention: ${summary.manualIntervention.length}`, `Originals retained: ${summary.originalsAwaitingDeletion.length}`, `Execution time: ${summary.executionSeconds}s`].join("\n");
  await fs.writeFile(REPORT_TXT, `${txt}\n`);
  console.log(txt);
}
main().catch(e => { console.error(`Migration stopped: ${e.message}`); process.exitCode = 1; });
