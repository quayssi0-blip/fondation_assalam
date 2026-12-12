# Plan: Make every Supabase Storage image WebP (rewrite `convert-images-to-webp.js`)

## Goal

Storage-first rewrite of `assalam_fond-refactor-backup-20251231201502/convert-images-to-webp.js` so that, after a gated live run, **every raster image object in every Supabase Storage bucket is a verified `.webp`**, all references (DB + hardcoded code) point at the `.webp` URLs, and converted originals are deleted.

## Evidence / why the current script cannot work

- Wrong bucket: script hardcodes `BUCKET = "projects"` (`convert-images-to-webp.js:30`), but the app uses `projets` (`utils/mediaImages.js:1`, `PROJECT_IMAGES_BUCKET`), `assalam` (`utils/siteLogo.js:14`, logos/partners) and `blogs` (`scripts/repair-blog-images.js:10,174`). `projects` is a table name, not a bucket.
- Wrong scope: it only reads `project_images.image_url` (`convert-images-to-webp.js:220-235`). It misses `projects.image` (used in `utils/mediaImages.js:79-83`), `blog_posts.image` (`scripts/repair-blog-images.js:243`), hardcoded `assalam` paths (`utils/siteLogo.js:4-6`, partners in `app/[locale]/about/AboutPage.jsx:40-66` and `app/[locale]/projects/ProjectsPage.jsx:258-293`), and storage objects with no DB row.
- It selects a nonexistent column: `.select("id,image_url,original_image_url")` (`:222`) — `original_image_url` exists nowhere else in the repo, so the query errors before any work.
- URL parsing breaks on the real buckets: when the bucket prefix isn't `projects/`, it returns the full `projets/...` path (`:47-52`), which is then downloaded from the wrong bucket. Single `decodeURIComponent` also mishandles double-encoded URLs (`%2520`) that `utils/mediaImages.js:27` and `fix-double-encoded-urls.js` already deal with. Quoted URLs are only half-stripped (`:40`).
- `upsert: false` on upload (`:90`) makes retries/re-runs fail whenever the `.webp` already exists (e.g. previous partial run) — not idempotent.
- Only `.jpg/.jpeg/.png` by extension (`:120,234`); no storage listing, no dry-run, no verification that output really is WebP, no deletion of originals, no report. Even a successful run leaves the originals in storage.
- `p-limit@7` is ESM-only (`node_modules/p-limit/package.json:13`); `require("p-limit")` (`:15`) is fragile — use dynamic `import()` or a small built-in limiter.

## Current live state (audit today 17:21, `reports/image-optimization-report.txt`)

3 buckets, 75 images: `assalam` 7, `projets` 63, `blogs` 5 (plus 1 non-image `partners/.emptyFolderPlaceholder`). 72 are already `.webp`. Exactly **3 non-WebP images remain**:

1. `assalam: partners/ta3awon_lwatani.png` — prior Python run updated `AboutPage.jsx`/`ProjectsPage.jsx` to `.webp` **before** its upload failed (`'bool' object has no attribute 'encode'`, `reports/image-optimization-progress.json:60-65`), so that logo reference currently 404s.
2. `projets: 1700000000035-parrainage-imtiaz/BDSC_1819.jpg` — upload failed with the same error (`progress.json:409-414`); DB still points at the `.jpg`.
3. `projets: 1700000000028-jardin-enfants-rihana/IMG_20211001_122643_397.jpg` (17.6 MB) — its `.webp` already exists and DB was repointed, but the original was kept (`keep_originals_default`), so it still sits in storage.

## Decisions (confirmed)

- **Delete originals after verify**: delete each original only after the `.webp` is uploaded, verified decodable WebP, all references repointed, and a re-scan shows zero remaining references to the old URL.
- **All buckets + all references**: dynamic `listBuckets()` discovery; rewrite `project_images.image_url`, `projects.image`, `blog_posts.image`, plus hardcoded paths in `utils/siteLogo.js`, `AboutPage.jsx`, `ProjectsPage.jsx` — only for verified conversions (fixing the Python script's premature code-update bug).
- **Rewrite the JS script** as the single converter; do not run/fix `scripts/optimize_supabase_images.py` for this task.
- **Live run gated by dry-run**: `--dry-run` first; proceed to `--execute` only if dry-run finds exactly the 3 objects above. Any other inventory → stop and report, change nothing.

## Out of scope

- Local files not in Supabase Storage: `public/placeholder-image.jpg`, `/images/*.jpg` referenced in `messages/*.json`. The fallback stays as-is.
- SVG/animated images: none exist in storage today; the script must skip-and-report them (never silently flatten/drop animation), and the final audit treats a reported skip as a failure to surface, not a pass.
- Fixing unrelated upload-route quirks (e.g. bucket-prefixed object paths in `app/api/upload/project-image/route.js:79`) — the storage scan must simply handle such paths.

## Implementation steps (in `convert-images-to-webp.js`)

1. **CLI + safety defaults** — `--dry-run` (default, zero writes) and `--execute`; optional `--limit=N` for testing. Load `.env.local` via dotenv; require `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`) + `SUPABASE_SERVICE_ROLE_KEY`; never print the key. Concurrency 3 with retry/backoff on download/upload/DB calls. Drop `original_image_url` entirely.
2. **Storage inventory (source of truth)** — `listBuckets()`, then recursively `list()` every folder with `limit/offset` pagination; classify by metadata mimetype + extension. Files = entries with metadata; folders = entries without. Candidate = raster image whose extension/mime is not WebP (`jpg/jpeg/png/gif/bmp/tif/tiff/avif`); skip `.emptyFolderPlaceholder`-style non-images; skip-and-report `svg`/animated (sharp `metadata.pages > 1`). Also flag any `.webp` object whose actual sharp format is not `webp` for in-place re-encode.
3. **Canonical URL ↔ path mapping** — parse bucket + path from any `/storage/v1/object/public/<bucket>/<path>` URL regardless of host; repeatedly `decodeURIComponent` (max 2 passes, mirroring `repair-blog-images.js:48-60`), strip surrounding quotes, reject `..` segments. Build new URLs only via `storage.from(bucket).getPublicUrl(newPath)` — never string-patch the old encoded URL.
4. **Convert + upload** — download to Buffer, `sharp(buffer).webp({ quality: 80, effort: 6 })` (matching `app/api/upload/project-image/route.js:65-70`), target path = same folder/basename with `.webp`. If the target already exists: download and verify it is decodable WebP → reuse it (no blind overwrite); if invalid/non-WebP content → re-upload with `upsert: true`. Detect basename collisions (`foo.jpg` + `foo.png` → same `foo.webp`) and fail those items loudly instead of overwriting. Upload always with `upsert: true`, `contentType: "image/webp"`, `cacheControl: "3600"` (idempotent retries).
5. **Verify before anything references it** — re-download each uploaded `.webp`, assert `sharp(...).metadata().format === "webp"` and non-empty size. Only verified conversions enter the old→new URL map.
6. **Update DB references** — paginate `project_images(id,image_url)`, `projects(id,image)`, `blog_posts(id,image)` with `.range()` (Supabase default page is 1000). Match rows by canonical (bucket, decoded path), not raw string equality, so quoted/double-encoded/foreign-host legacy URLs still match; set the canonical new public URL. Additionally scan all string values of these tables' rows (`select("*")`, datasets are tiny) for any other field still containing a converted old URL or a non-WebP storage URL (embedded rich-text/content-block references); rewrite those too, or report them as blockers for deletion.
7. **Update code references — gated on verified conversions only** — apply the old→new literal replacements (`logo_*.png→.webp`, `partners/*.png|jpg|jpeg→.webp`) in `utils/siteLogo.js`, `app/[locale]/about/AboutPage.jsx`, `app/[locale]/projects/ProjectsPage.jsx` only for objects in the verified map (this repairs the currently broken `ta3awon_lwatani.webp` reference once its conversion succeeds).
8. **Re-scan, then delete originals** — re-read the 3 tables and the 3 code files; if any old URL remains, do **not** delete that original and report it. Otherwise `storage.remove()` the originals (including the orphaned `IMG_20211001_122643_397.jpg`). Deletion is last and irreversible — the JSON report (step 9) is the rollback record of old→new mappings.
9. **Report + exit code** — write `reports/convert-images-to-webp-report.json` (inventory per bucket, converted/reused/skipped/failed with reasons, DB rows updated, code files changed, originals deleted, final audit result). Exit non-zero on any failure or any remaining non-WebP raster image.

Dry-run mode performs steps 1–3 and reports candidates/target paths/DB+code references that *would* change — no uploads, updates, code edits, or deletions.

## Execution + validation

1. `node --check convert-images-to-webp.js` and targeted lint (e.g. `npx biome check convert-images-to-webp.js`); repo-wide `npm run lint`/`build` only if targeted checks pass.
2. `node convert-images-to-webp.js --dry-run` → expect exactly the 3 known objects, with `ta3awon_lwatani.png` and `BDSC_1819.jpg` as convert+repoint, `IMG_20211001_122643_397.jpg` as reuse-existing-webp+delete-original. **Mismatch → stop, report, do not execute.**
3. `node convert-images-to-webp.js --execute` → converts/uploads, verifies, repoints DB + the 2 partner files, deletes the 3 originals.
4. Re-run `--dry-run` → expect 0 candidates, 0 failures.
5. Independent check: grep storage URLs in DB/code (`storage/v1/object/public/...jpg|png`) → none; `curl -I` the new `ta3awon_lwatani.webp`, `BDSC_1819.webp`, `IMG_20211001_122643_397.webp` public URLs → 200 `image/webp`.
6. Final storage audit from the report: every bucket contains only `.webp` raster images (plus the pre-existing `.emptyFolderPlaceholder` non-image, untouched).

## Risks

- Deleting originals after repointing is irreversible; mitigated by verify-then-delete ordering, the pre-deletion reference re-scan, the dry-run gate, and the JSON report. No backup bucket is created (per confirmed decision).
- A reference surface not covered in step 6/7 would 404 after deletion — mitigated by the full-row string scan and by aborting deletion per-object while any old reference remains.
- Live inventory may have drifted since today's audit (new uploads) — the dry-run gate in step 2 handles this: stop and report instead of improvising.
