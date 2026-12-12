#!/usr/bin/env python3
"""
scripts/optimize_supabase_images.py

Complete image optimization + migration for Supabase Storage.
Modes: --dry-run | --execute | --resume | --report
Option: --keep-originals (default ON: never delete originals)
"""
import argparse
import json
import os
import sys
import time
import shutil
import traceback
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from io import BytesIO
from pathlib import Path

from dotenv import load_dotenv
from PIL import Image, ImageSequence, UnidentifiedImageError
from supabase import create_client

# ---------------------------------------------------------------------------
# Paths & config
# ---------------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = PROJECT_ROOT / ".env.local"
PROGRESS_FILE = PROJECT_ROOT / "reports" / "image-optimization-progress.json"
REPORT_JSON = PROJECT_ROOT / "reports" / "image-optimization-report.json"
REPORT_TXT = PROJECT_ROOT / "reports" / "image-optimization-report.txt"

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".bmp", ".tiff", ".tif", ".svg", ".ico"}
WEBP_EXTS = {".webp"}
MIN_SAVINGS_RATIO = 0.05  # skip if <5% smaller
WEBP_QUALITY = 80
CONCURRENCY = 3
MAX_RETRIES = 3
RETRY_BACKOFF = 1.5

# Code files whose hardcoded partner/logo references must be updated
CODE_IMAGE_REFERENCES = [
    {
        "file": "utils/siteLogo.js",
        "kind": "logo",
        "mapping": {  # original filename -> new filename
            "logo_fr.png": "logo_fr.webp",
            "logo_an.png": "logo_an.webp",
            "logo_ar.png": "logo_ar.webp",
        },
    },
    {
        "file": "app/[locale]/about/AboutPage.jsx",
        "kind": "partner",
        "mapping": {
            "partners/markaz_himaya.png": "partners/markaz_himaya.webp",
            "partners/mobadara.jpeg": "partners/mobadara.webp",
            "partners/niyabat_anfa.jpg": "partners/niyabat_anfa.webp",
            "partners/ta3awon_lwatani.png": "partners/ta3awon_lwatani.webp",
        },
    },
    {
        "file": "app/[locale]/projects/ProjectsPage.jsx",
        "kind": "partner",
        "mapping": {
            "partners/markaz_himaya.png": "partners/markaz_himaya.webp",
            "partners/mobadara.jpeg": "partners/mobadara.webp",
            "partners/niyabat_anfa.jpg": "partners/niyabat_anfa.webp",
            "partners/ta3awon_lwatani.png": "partners/ta3awon_lwatani.webp",
        },
    },
]

log_lines = []
def log(msg):
    ts = datetime.now().strftime("%H:%M:%S")
    line = f"[{ts}] {msg}"
    log_lines.append(line)
    print(line, flush=True)

# ---------------------------------------------------------------------------
# Supabase client
# ---------------------------------------------------------------------------
def get_supabase():
    load_dotenv(ENV_FILE, override=False)
    url = os.getenv("NEXT_PUBLIC_SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        log("FATAL: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set in .env.local")
        sys.exit(2)
    # Never print the key
    return create_client(url, key)

def _first(obj, *keys):
    """supabase-py may return dict or object; handle both."""
    if obj is None:
        return None
    if isinstance(obj, dict):
        for k in keys:
            if k in obj:
                return obj[k]
        return None
    for k in keys:
        if hasattr(obj, k):
            return getattr(obj, k)
    return None

# ---------------------------------------------------------------------------
# Progress file (resume support)
# ---------------------------------------------------------------------------
def load_progress():
    if PROGRESS_FILE.exists():
        try:
            with open(PROGRESS_FILE) as f:
                return json.load(f)
        except Exception:
            return {"converted": [], "skipped": [], "failed": [], "db_updates": [], "code_updates": [], "deletions": []}
    return {"converted": [], "skipped": [], "failed": [], "db_updates": [], "code_updates": [], "deletions": []}

def save_progress(prog):
    PROGRESS_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(PROGRESS_FILE, "w") as f:
        json.dump(prog, f, indent=2)

def already_done(prog, bucket, path):
    for entry in prog["converted"] + prog["skipped"] + prog["failed"]:
        if entry.get("bucket") == bucket and entry.get("path") == path:
            return True
    return False

# ---------------------------------------------------------------------------
# Storage helpers
# ---------------------------------------------------------------------------
def list_buckets(sb):
    raw = sb.storage.list_buckets()
    out = []
    for b in raw:
        if isinstance(b, dict):
            out.append(b)
        else:
            out.append({"id": _first(b, "id"), "name": _first(b, "name")})
    return out

def list_objects_recursive(sb, bucket, folder=""):
    """Return list of file objects with metadata, recursing into folders."""
    files = []
    try:
        page = sb.storage.from_(bucket).list(folder)
    except Exception as e:
        log(f"  list error bucket={bucket} folder={folder!r}: {e}")
        return files
    for obj in page or []:
        name = _first(obj, "name")
        metadata = _first(obj, "metadata") or {}
        if metadata:
            full_path = f"{folder}/{name}" if folder else name
            files.append({
                "bucket": bucket,
                "name": name,
                "fullPath": full_path,
                "size": metadata.get("size"),
                "mimetype": metadata.get("mimetype"),
            })
        else:
            # folder -> recurse
            sub = f"{folder}/{name}" if folder else name
            files.extend(list_objects_recursive(sb, bucket, sub))
    return files

def download_buffer(sb, bucket, path):
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            res = sb.storage.from_(bucket).download(path)
            if hasattr(res, "read"):
                return res.read()
            if isinstance(res, (bytes, bytearray)):
                return bytes(res)
            # supabase-py storage download returns bytes typically
            return res
        except Exception as e:
            if attempt == MAX_RETRIES:
                raise
            time.sleep(RETRY_BACKOFF * attempt)
    return None

def upload_buffer(sb, bucket, path, buffer, content_type="image/webp"):
    file_options = {"content-type": content_type, "cacheControl": "max-age=3600", "upsert": True}
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            return sb.storage.from_(bucket).upload(path, buffer, file_options)
        except Exception as e:
            if attempt == MAX_RETRIES:
                raise
            time.sleep(RETRY_BACKOFF * attempt)
    return None

def remove_object(sb, bucket, path):
    return sb.storage.from_(bucket).remove([path])

def get_public_url(sb, bucket, path):
    return sb.storage.from_(bucket).get_public_url(path)

def webp_path(original_path):
    parts = original_path.split("/")
    filename = parts.pop()
    base = filename.rsplit(".", 1)[0] if "." in filename else filename
    folder = "/".join(parts)
    return f"{folder}/{base}.webp" if folder else f"{base}.webp"

# ---------------------------------------------------------------------------
# Image validation / conversion (Pillow)
# ---------------------------------------------------------------------------
def is_animated(img):
    try:
        return getattr(img, "is_animated", False)
    except Exception:
        return False

def validate_and_convert(buffer, original_ext):
    """Returns (webp_bytes, info_dict) or raises."""
    img = Image.open(BytesIO(buffer))
    img.load()
    fmt = img.format
    animated = is_animated(img)
    mode = img.mode
    size = img.size  # (width, height)

    # Preserve animated images: do not flatten to static webp
    if animated:
        raise SkipReason("animated_image", f"animated {fmt} (preserve animation)")

    # Skip SVG
    if fmt and fmt.upper() == "SVG":
        raise SkipReason("svg_preserve", "SVG preserved")

    # Determine target mode
    if mode in ("RGBA", "LA", "PA"):
        target_mode = "RGBA"  # WebP supports alpha
    else:
        target_mode = "RGB"

    out = BytesIO()
    if target_mode == "RGBA":
        img.convert("RGBA").save(out, format="WEBP", quality=WEBP_QUALITY, method=6)
    else:
        img.convert("RGB").save(out, format="WEBP", quality=WEBP_QUALITY, method=6)
    webp_bytes = out.getvalue()

    info = {
        "original_format": fmt,
        "original_mode": mode,
        "original_size_px": size,
        "animated": animated,
    }
    return webp_bytes, info

class SkipReason(Exception):
    def __init__(self, reason, detail=""):
        self.reason = reason
        self.detail = detail
        super().__init__(reason)


# ---------------------------------------------------------------------------
# Per-image processing
# ---------------------------------------------------------------------------
def process_image(sb, bucket, obj, dry_run=False):
    """Convert one image. Reuses an existing webp if present. Returns result dict."""
    path = obj["fullPath"]
    original_size = obj["size"] or 0
    mime = obj["mimetype"] or ""
    ext = os.path.splitext(path)[1].lower()

    # Skip non-images
    if not mime.startswith("image/") and ext not in IMAGE_EXTS:
        return {"status": "skipped", "reason": "non_image", "path": path, "bucket": bucket}

    # Skip already webp objects
    if ext in WEBP_EXTS or mime == "image/webp":
        return {"status": "skipped", "reason": "already_webp", "path": path, "bucket": bucket}

    # Skip SVG
    if ext == ".svg" or mime == "image/svg+xml":
        return {"status": "skipped", "reason": "svg_preserve", "path": path, "bucket": bucket}

    target_path = webp_path(path)

    # If optimized webp already exists in storage (e.g. from a previous run), reuse it
    if not dry_run:
        try:
            existing = download_buffer(sb, bucket, target_path)
            Image.open(BytesIO(existing)).load()
            return {
                "status": "converted", "path": path, "bucket": bucket, "target_path": target_path,
                "original_size": original_size, "webp_size": len(existing),
                "savings_ratio": round((original_size - len(existing)) / original_size, 4) if original_size else 0,
                "savings_bytes": original_size - len(existing),
                "original_format": None, "original_mime": mime, "new_mime": "image/webp",
                "old_url": get_public_url(sb, bucket, path),
                "new_url": get_public_url(sb, bucket, target_path),
                "info": {"reused_existing": True},
            }
        except Exception:
            pass  # target webp doesn't exist yet; proceed to convert

    if dry_run:
        return {
            "status": "candidate",
            "path": path, "bucket": bucket, "target_path": target_path,
            "original_size": original_size, "original_mime": mime, "original_ext": ext,
        }

    # Download original
    try:
        buf = download_buffer(sb, bucket, path)
    except Exception as e:
        return {"status": "failed", "reason": "download_failed", "path": path, "bucket": bucket, "error": str(e)}

    # Validate + convert
    try:
        webp_buf, info = validate_and_convert(buf, ext)
    except SkipReason as sr:
        return {"status": "skipped", "reason": sr.reason, "detail": sr.detail, "path": path, "bucket": bucket}
    except UnidentifiedImageError:
        return {"status": "skipped", "reason": "not_valid_image", "path": path, "bucket": bucket}
    except Exception as e:
        return {"status": "failed", "reason": "convert_failed", "path": path, "bucket": bucket, "error": str(e)}

    webp_size = len(webp_buf)
    savings_ratio = (original_size - webp_size) / original_size if original_size else 0

    # Meaningful improvement gate
    if savings_ratio < MIN_SAVINGS_RATIO:
        return {
            "status": "skipped", "reason": "no_meaningful_improvement",
            "path": path, "bucket": bucket,
            "original_size": original_size, "webp_size": webp_size,
            "savings_ratio": round(savings_ratio, 4),
        }

    # Verify webp is decodable
    try:
        test = Image.open(BytesIO(webp_buf))
        test.load()
        if test.format.upper() != "WEBP":
            raise SkipReason("webp_invalid", "converted content not webp")
    except SkipReason as sr:
        return {"status": "failed", "reason": sr.reason, "path": path, "bucket": bucket, "detail": sr.detail}
    except Exception as e:
        return {"status": "failed", "reason": "webp_invalid", "path": path, "bucket": bucket, "error": str(e)}

    # Upload to same bucket/folder
    try:
        upload_buffer(sb, bucket, target_path, webp_buf, content_type="image/webp")
    except Exception as e:
        return {"status": "failed", "reason": "upload_failed", "path": path, "bucket": bucket, "error": str(e)}

    # Verify uploaded object exists, retrievable, decodable, correct size
    try:
        verify_buf = download_buffer(sb, bucket, target_path)
        v_img = Image.open(BytesIO(verify_buf))
        v_img.load()
        if v_img.format.upper() != "WEBP":
            return {"status": "failed", "reason": "verify_format", "path": path, "bucket": bucket, "target_path": target_path}
        if len(verify_buf) != webp_size:
            return {"status": "failed", "reason": "verify_size_mismatch", "path": path, "bucket": bucket, "target_path": target_path}
    except Exception as e:
        return {"status": "failed", "reason": "verify_failed", "path": path, "bucket": bucket, "target_path": target_path, "error": str(e)}

    new_url = get_public_url(sb, bucket, target_path)
    old_url = get_public_url(sb, bucket, path)

    return {
        "status": "converted", "path": path, "bucket": bucket, "target_path": target_path,
        "original_size": original_size, "webp_size": webp_size,
        "savings_ratio": round(savings_ratio, 4), "savings_bytes": original_size - webp_size,
        "original_format": info.get("original_format"),
        "original_mime": mime, "new_mime": "image/webp",
        "old_url": old_url, "new_url": new_url, "info": info,
    }

# ---------------------------------------------------------------------------
# URL <-> storage path helpers
# ---------------------------------------------------------------------------
def public_url_template(sb, bucket):
    # derive host from a public url of any object
    return sb.storage.from_(bucket).get_public_url("")

def split_public_url(url):
    """Return (bucket, path) from a supabase public storage URL, or (None, None)."""
    if not url or "/storage/v1/object/public/" not in url:
        return None, None
    marker = "/storage/v1/object/public/"
    after = url.split(marker, 1)[1]
    # after = bucket/path...
    parts = after.split("/", 1)
    if len(parts) < 2:
        return None, None
    return parts[0], parts[1]

# ---------------------------------------------------------------------------
# Database reference updates
# ---------------------------------------------------------------------------
def build_url_map(converted):
    """Map old public url -> new public url."""
    m = {}
    for c in converted:
        if c.get("status") == "converted":
            m[c["old_url"]] = c["new_url"]
    return m

def update_db_references(sb, url_map, dry_run=False):
    results = []
    # project_images.image_url
    try:
        rows = sb.table("project_images").select("id,image_url").execute().data or []
    except Exception as e:
        log(f"  DB read project_images failed: {e}")
        rows = []
    for r in rows:
        old = r.get("image_url")
        if old in url_map:
            new = url_map[old]
            if dry_run:
                results.append({"table": "project_images", "id": r["id"], "field": "image_url",
                                "old_url": old, "new_url": new, "dry_run": True})
                log(f"  [dry-run] project_images {r['id']} image_url -> {new}")
                continue
            try:
                sb.table("project_images").update({"image_url": new}).eq("id", r["id"]).execute()
                results.append({"table": "project_images", "id": r["id"], "field": "image_url",
                                "old_url": old, "new_url": new})
                log(f"  DB updated project_images {r['id']}")
            except Exception as e:
                log(f"  DB FAIL project_images {r['id']}: {e}")
                results.append({"table": "project_images", "id": r["id"], "field": "image_url",
                                "old_url": old, "new_url": new, "error": str(e), "failed": True})

    # projects.image
    try:
        rows = sb.table("projects").select("id,image").execute().data or []
    except Exception as e:
        log(f"  DB read projects failed: {e}")
        rows = []
    for r in rows:
        old = r.get("image")
        if old in url_map:
            new = url_map[old]
            if dry_run:
                results.append({"table": "projects", "id": r["id"], "field": "image",
                                "old_url": old, "new_url": new, "dry_run": True})
                log(f"  [dry-run] projects {r['id']} image -> {new}")
                continue
            try:
                sb.table("projects").update({"image": new}).eq("id", r["id"]).execute()
                results.append({"table": "projects", "id": r["id"], "field": "image",
                                "old_url": old, "new_url": new})
                log(f"  DB updated projects {r['id']}")
            except Exception as e:
                log(f"  DB FAIL projects {r['id']}: {e}")
                results.append({"table": "projects", "id": r["id"], "field": "image",
                                "old_url": old, "new_url": new, "error": str(e), "failed": True})

    # blog_posts.image
    try:
        rows = sb.table("blog_posts").select("id,image").execute().data or []
    except Exception as e:
        log(f"  DB read blog_posts failed: {e}")
        rows = []
    for r in rows:
        old = r.get("image")
        if old in url_map:
            new = url_map[old]
            if dry_run:
                results.append({"table": "blog_posts", "id": r["id"], "field": "image",
                                "old_url": old, "new_url": new, "dry_run": True})
                log(f"  [dry-run] blog_posts {r['id']} image -> {new}")
                continue
            try:
                sb.table("blog_posts").update({"image": new}).eq("id", r["id"]).execute()
                results.append({"table": "blog_posts", "id": r["id"], "field": "image",
                                "old_url": old, "new_url": new})
                log(f"  DB updated blog_posts {r['id']}")
            except Exception as e:
                log(f"  DB FAIL blog_posts {r['id']}: {e}")
                results.append({"table": "blog_posts", "id": r["id"], "field": "image",
                                "old_url": old, "new_url": new, "error": str(e), "failed": True})
    return results

# ---------------------------------------------------------------------------
# Code reference updates
# ---------------------------------------------------------------------------
def update_code_references(dry_run=False):
    results = []
    for ref in CODE_IMAGE_REFERENCES:
        file_path = PROJECT_ROOT / ref["file"]
        if not file_path.exists():
            log(f"  CODE SKIP (file missing): {ref['file']}")
            results.append({"file": ref["file"], "kind": ref["kind"], "skipped": "file_missing"})
            continue
        content = file_path.read_text()
        changed = False
        for orig, repl in ref["mapping"].items():
            if orig in content:
                if dry_run:
                    results.append({"file": ref["file"], "kind": ref["kind"],
                                    "old": orig, "new": repl, "dry_run": True})
                    log(f"  [dry-run] code {ref['file']}: {orig} -> {repl}")
                    continue
                content = content.replace(orig, repl)
                changed = True
                results.append({"file": ref["file"], "kind": ref["kind"],
                                "old": orig, "new": repl})
                log(f"  CODE updated {ref['file']}: {orig} -> {repl}")
        if not dry_run and changed:
            file_path.write_text(content)
    return results

# ---------------------------------------------------------------------------
# Deletion safety
# ---------------------------------------------------------------------------
def verify_replacement(sb, bucket, path, target_path):
    """Verify optimized replacement exists, retrievable, decodable, webp mime."""
    try:
        buf = download_buffer(sb, bucket, target_path)
        img = Image.open(BytesIO(buf))
        img.load()
        if img.format.upper() != "WEBP":
            return False, "replacement_not_webp"
        return True, None
    except Exception as e:
        return False, str(e)

def delete_originals(sb, conversions, keep_originals, dry_run=False):
    results = []
    for c in conversions:
        if c.get("status") != "converted":
            continue
        path, bucket, target = c["path"], c["bucket"], c["target_path"]
        if keep_originals:
            results.append({"path": path, "bucket": bucket, "kept": True, "reason": "keep_originals_default"})
            continue
        if dry_run:
            results.append({"path": path, "bucket": bucket, "dry_run": True, "would_delete": True})
            log(f"  [dry-run] would delete original: {path}")
            continue
        ok, err = verify_replacement(sb, bucket, path, target)
        if not ok:
            log(f"  DELETE ABORT {path}: replacement not verified ({err})")
            results.append({"path": path, "bucket": bucket, "kept": True, "reason": f"verification_failed:{err}"})
            continue
        try:
            remove_object(sb, bucket, path)
            results.append({"path": path, "bucket": bucket, "deleted": True})
            log(f"  Deleted original: {path}")
        except Exception as e:
            log(f"  DELETE FAIL {path}: {e}")
            results.append({"path": path, "bucket": bucket, "kept": True, "reason": f"delete_error:{e}"})
    return results

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def discover_all_images(sb):
    buckets = list_buckets(sb)
    all_images = []
    for b in buckets:
        bname = b.get("name") if isinstance(b, dict) else getattr(b, "name", None)
        objs = list_objects_recursive(sb, bname)
        images = [o for o in objs if (o.get("mimetype") or "").startswith("image/") or os.path.splitext(o["fullPath"])[1].lower() in IMAGE_EXTS]
        non_images = [o for o in objs if o not in images]
        all_images.append({
            "bucket": bname,
            "object_count": len(objs),
            "image_count": len(images),
            "non_image_count": len(non_images),
            "image_bytes": sum(o["size"] or 0 for o in images),
            "images": images,
            "non_images": non_images,
        })
    return buckets, all_images

def run_mode(args):
    sb = get_supabase()
    prog = load_progress() if args.resume else {"converted": [], "skipped": [], "failed": [], "db_updates": [], "code_updates": [], "deletions": []}

    log(f"Mode: {args.mode} | keep_originals={args.keep_originals} | dry_run={args.dry_run}")
    buckets, all_images = discover_all_images(sb)

    total_images = sum(a["image_count"] for a in all_images)
    total_bytes = sum(a["image_bytes"] for a in all_images)
    log(f"Buckets: {[a['bucket'] for a in all_images]}")
    log(f"Total images discovered: {total_images}, total image bytes: {total_bytes}")

    # Report storage audit
    for a in all_images:
        log(f"  Bucket {a['bucket']}: {a['object_count']} objects, {a['image_count']} images, {a['image_bytes']} bytes")

    converted = list(prog["converted"])
    skipped = list(prog["skipped"])
    failed = list(prog["failed"])

    # Process images
    for a in all_images:
        bucket = a["bucket"]
        for obj in a["images"]:
            path = obj["fullPath"]
            if not args.resume and not args.dry_run and already_done(prog, bucket, path):
                log(f"  [resume-skip] {path} already processed")
                continue
            res = process_image(sb, bucket, obj, dry_run=args.dry_run)
            key = (bucket, path)
            # dedupe
            existing = [i for i in converted+skipped+failed if (i.get("bucket"), i.get("path")) == key]
            if existing:
                continue
            if res["status"] == "converted" or res["status"] == "would_convert":
                converted.append(res)
                log(f"  [converted] {path} ({bucket}) {obj['size']}->{res.get('webp_size','?')}B")
            elif res["status"] == "candidate":
                skipped.append({**res, "reason": res.get("reason","candidate")})
                log(f"  [candidate] {path} ({bucket})")
            else:
                skipped.append(res)
                log(f"  [skipped] {path} ({bucket}) [{res.get('reason')}]")

    # DB updates
    if not args.dry_run:
        url_map = build_url_map(converted)
        log(f"DB references to update: {len(url_map)}")
        db_results = update_db_references(sb, url_map, dry_run=False)
        prog["db_updates"] = db_results
    else:
        url_map = build_url_map(converted)
        db_results = update_db_references(sb, url_map, dry_run=True)
        prog["db_updates"] = db_results

    # Code updates
    code_results = update_code_references(dry_run=args.dry_run)
    prog["code_updates"] = code_results

    # Deletions (only in execute mode, and only if not keep_originals)
    del_results = []
    if args.mode == "execute":
        to_delete = [c for c in converted if c.get("status") == "converted"]
        del_results = delete_originals(sb, to_delete, keep_originals=args.keep_originals, dry_run=args.dry_run)
        prog["deletions"] = del_results

    # Save progress
    prog["converted"] = converted
    prog["skipped"] = skipped
    prog["failed"] = failed
    save_progress(prog)

    # Generate report
    generate_report(args, all_images, converted, skipped, failed, db_results if not args.dry_run else db_results, code_results, del_results, total_images, total_bytes)
    return prog

def generate_report(args, all_images, converted, skipped, failed, db_results, code_results, del_results, total_images, total_bytes):
    REPORT_JSON.parent.mkdir(parents=True, exist_ok=True)
    truly_converted = [c for c in converted if c.get("status") == "converted"]
    bytes_saved = sum(c.get("savings_bytes", 0) for c in truly_converted)
    deleted = [d for d in del_results if d.get("deleted")]
    kept = [d for d in del_results if d.get("kept")]

    report = {
        "mode": args.mode,
        "keep_originals": args.keep_originals,
        "dry_run": args.dry_run,
        "timestamp": datetime.now().isoformat(),
        "storage_audit": {
            "buckets": all_images,
            "total_buckets": len(all_images),
            "total_images_discovered": total_images,
            "total_image_bytes_before": total_bytes,
        },
        "conversion_results": {
            "converted": len(truly_converted),
            "skipped": len(skipped),
            "failed": len(failed),
            "details": {
                "converted": truly_converted,
                "skipped": skipped,
                "failed": failed,
            },
        },
        "storage_results": {
            "optimized_uploaded": len(truly_converted),
            "originals_deleted": len(deleted),
            "originals_kept": len(kept),
            "total_bytes_saved": bytes_saved,
        },
        "database": {
            "tables_modified": sorted({r["table"] for r in db_results if not r.get("failed") and not r.get("dry_run")}),
            "references_updated": len([r for r in db_results if not r.get("failed") and not r.get("dry_run")]),
            "details": db_results,
        },
        "application": {
            "files_modified": [r["file"] for r in code_results if not r.get("skipped") and not r.get("dry_run")],
            "references_updated": len([r for r in code_results if not r.get("skipped") and not r.get("dry_run")]),
            "details": code_results,
        },
        "failures": failed + [d for d in del_results if not d.get("deleted") and not d.get("kept")],
    }

    with open(REPORT_JSON, "w") as f:
        json.dump(report, f, indent=2)

    # TXT report
    lines = []
    lines.append("IMAGE OPTIMIZATION MIGRATION REPORT")
    lines.append("=" * 50)
    lines.append(f"Mode: {args.mode}  keep_originals: {args.keep_originals}  dry_run: {args.dry_run}")
    lines.append(f"Timestamp: {report['timestamp']}")
    lines.append("")
    lines.append("STORAGE AUDIT")
    lines.append(f"  Total buckets: {report['storage_audit']['total_buckets']}")
    for b in all_images:
        lines.append(f"  Bucket {b['bucket']}: {b['object_count']} objects, {b['image_count']} images, {b['image_bytes']} bytes")
    lines.append(f"  Total images discovered: {total_images}")
    lines.append(f"  Total image bytes before: {total_bytes}")
    lines.append("")
    lines.append("CONVERSION RESULTS")
    lines.append(f"  Converted: {len(truly_converted)}")
    lines.append(f"  Skipped: {len(skipped)}")
    lines.append(f"  Failed: {len(failed)}")
    lines.append(f"  Bytes saved: {bytes_saved}")
    lines.append("")
    lines.append("STORAGE RESULTS")
    lines.append(f"  Optimized uploaded: {len(truly_converted)}")
    lines.append(f"  Originals deleted: {len(deleted)}")
    lines.append(f"  Originals kept: {len(kept)}")
    lines.append("")
    lines.append("DATABASE")
    lines.append(f"  Tables modified: {report['database']['tables_modified']}")
    lines.append(f"  References updated: {report['database']['references_updated']}")
    lines.append("")
    lines.append("APPLICATION")
    lines.append(f"  Files modified: {report['application']['files_modified']}")
    lines.append(f"  References updated: {report['application']['references_updated']}")
    lines.append("")
    lines.append("FAILURES:")
    for fl in report["failures"]:
        lines.append(f"  - {fl}")
    lines.append("")
    lines.append("END OF REPORT")
    with open(REPORT_TXT, "w") as f:
        f.write("\n".join(lines))
    log(f"Reports written: {REPORT_JSON}, {REPORT_TXT}")

def main():
    parser = argparse.ArgumentParser(description="Optimize Supabase Storage images")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true", help="Analyze only, no changes")
    group.add_argument("--execute", action="store_true", help="Perform migration")
    group.add_argument("--resume", action="store_true", help="Resume interrupted migration")
    group.add_argument("--report", action="store_true", help="Regenerate report from progress file")
    parser.add_argument("--keep-originals", action="store_true", default=True,
                        help="Do not delete original images (default ON)")
    parser.add_argument("--no-keep-originals", action="store_false", dest="keep_originals",
                        help="Allow deletion of originals after verification")
    args = parser.parse_args()

    args.mode = "execute" if args.execute else ("resume" if args.resume else ("report" if args.report else "dry-run"))
    args.dry_run = (args.mode == "dry-run")

    if args.report:
        if PROGRESS_FILE.exists():
            prog = json.load(open(PROGRESS_FILE))
            # regenerate report using stored data; need sb for urls - but report-only mode just rewrites txt/json
            log("Report mode: regenerating from progress file")
        else:
            log("No progress file found for --report")
            return
        # minimal: just print summary
        print(json.dumps({k: (len(v) if isinstance(v, list) else v) for k, v in prog.items()}, indent=2))
        return

    run_mode(args)

if __name__ == "__main__":
    main()
