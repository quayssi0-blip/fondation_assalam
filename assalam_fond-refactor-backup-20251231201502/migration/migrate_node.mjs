import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import sharp from 'sharp';

dotenv.config({ path: '/home/ubuntu/Downloads/assalam_fond-refactor-backup-20251231201502(1)/assalam_fond-refactor-backup-20251231201502/.env.local' });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_ROLE) { console.error('Missing env'); process.exit(1); }
const sb = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

const WEBP_QUALITY = 80;
const CONCURRENCY = 4;
const MIN_SAVINGS = 0.05;

const results = { converted: [], skipped: [], failed: [], dbUpdates: [], codeUpdates: [], deletions: [] };
const log = (m) => console.log(`[${new Date().toTimeString().split(' ')[0]}] ${m}`);

async function listBucketRecursive(bucket, folder='') {
  const files = [];
  const { data } = await sb.storage.from(bucket).list(folder);
  for (const obj of data || []) {
    const fullPath = folder ? `${folder}/${obj.name}` : obj.name;
    if (obj.metadata) {
      files.push({ bucket, name: obj.name, fullPath, size: obj.metadata.size, mimetype: obj.metadata.mimetype });
    } else {
      files.push(...await listBucketRecursive(bucket, fullPath));
    }
  }
  return files;
}

function webpPath(p) {
  const parts = p.split('/');
  const filename = parts.pop();
  const base = filename.replace(/\.[^/.]+$/, '');
  const folder = parts.join('/');
  return folder ? `${folder}/${base}.webp` : `${base}.webp`;
}

async function downloadBuffer(bucket, path) {
  const { data, error } = await sb.storage.from(bucket).download(path);
  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}

async function uploadBuffer(bucket, path, buffer) {
  const { error } = await sb.storage.from(bucket).upload(path, buffer, {
    contentType: 'image/webp', cacheControl: 'max-age=3600', upsert: true,
  });
  if (error) throw error;
  return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

async function convertOne(obj) {
  const { path, bucket, size, mimetype } = obj;
  const ext = path.split('.').pop().toLowerCase();
  const target = webpPath(path);
  if (ext === 'webp' || mimetype === 'image/webp') return { status: 'skipped', reason: 'already_webp', path, bucket };
  if (ext === 'svg' || mimetype === 'image/svg+xml') return { status: 'skipped', reason: 'svg_preserve', path, bucket };
  if (!/^(jpg|jpeg|png|gif|webp|avif|bmp|tiff|tif|ico)$/.test(ext) && !mimetype.startsWith('image/')) {
    return { status: 'skipped', reason: 'non_image', path, bucket };
  }
  // reuse existing webp
  try {
    const existing = await downloadBuffer(bucket, target);
    await sharp(existing).metadata();
    return { status: 'converted', path, bucket, target, originalSize: size, webpSize: existing.length,
      savingsBytes: size - existing.length, oldUrl: publicUrl(bucket, path), newUrl: publicUrl(bucket, target), reused: true };
  } catch { /* convert */ }
  let buf;
  try { buf = await downloadBuffer(bucket, path); } catch (e) { return { status: 'failed', reason: 'download_failed', path, bucket, error: e.message }; }
  let webp;
  try { webp = await sharp(buf).webp({ quality: WEBP_QUALITY, effort: 6 }).toBuffer(); } catch (e) { return { status: 'failed', reason: 'convert_failed', path, bucket, error: e.message }; }
  if ((size - webp.length) / size < MIN_SAVINGS) return { status: 'skipped', reason: 'no_meaningful_improvement', path, bucket, originalSize: size, webpSize: webp.length };
  try { await sharp(webp).metadata(); } catch (e) { return { status: 'failed', reason: 'webp_invalid', path, bucket, error: e.message }; }
  let newUrl;
  try { newUrl = await uploadBuffer(bucket, target, webp); } catch (e) { return { status: 'failed', reason: 'upload_failed', path, bucket, error: e.message }; }
  // verify
  try {
    const vb = await downloadBuffer(bucket, target);
    await sharp(vb).metadata();
    if (vb.length !== webp.length) throw new Error('size mismatch');
  } catch (e) { return { status: 'failed', reason: 'verify_failed', path, bucket, target, error: e.message }; }
  return { status: 'converted', path, bucket, target, originalSize: size, webpSize: webp.length,
    savingsBytes: size - webp.length, oldUrl: publicUrl(bucket, path), newUrl };
}

function publicUrl(b, p) { return `${SUPABASE_URL}/storage/v1/object/public/${b}/${encodeURIComponent(p)}`; }

async function main() {
  const { data: buckets } = await sb.storage.listBuckets();
  log('Buckets: ' + buckets.map(b => b.name).join(', '));
  let allImages = [];
  for (const b of buckets) {
    const objs = await listBucketRecursive(b.name);
    const imgs = objs.filter(o => o.metadata && ((o.mimetype || '').startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|avif|bmp|tiff|tif|svg|ico)$/i.test(o.fullPath)));
    log(`Bucket ${b.name}: ${objs.length} objects, ${imgs.length} images`);
    allImages.push(...imgs);
  }
  log(`Total images: ${allImages.length}`);

  // convert with concurrency
  const lim = (n) => {
    let running = 0, queue = [...n];
    return new Promise((res) => {
      const next = () => {
        while (running < CONCURRENCY && queue.length) {
          running++;
          const item = queue.shift();
          convertOne(item).then(r => { results[r.status === 'converted' ? 'converted' : (r.status === 'skipped' ? 'skipped' : 'failed')].push(r); running--; next(); }).catch(e => { results.failed.push({ path: item.fullPath, bucket: item.bucket, error: String(e) }); running--; next(); });
        }
        if (running === 0 && queue.length === 0) res();
      };
      next();
    });
  };
  await lim(allImages);

  // DB updates
  const urlMap = new Map(results.converted.map(c => [c.oldUrl, c.newUrl]));
  log(`DB refs to update: ${urlMap.size}`);

  const updateTable = async (table, idField, rows, field) => {
    for (const r of rows) {
      const old = r[field];
      if (!old || !urlMap.has(old)) continue;
      const neu = urlMap.get(old);
      const { error } = await sb.from(table).update({ [field]: neu }).eq(idField, r[idField]);
      if (error) { log(`DB FAIL ${table} ${r[idField]}: ${error.message}`); results.failed.push({ status: 'db_failed', table, id: r[idField], field, old, neu, error: error.message }); }
      else { results.dbUpdates.push({ table, id: r[idField], field, old, neu }); log(`DB updated ${table} ${r[idField]}`); }
    }
  };

  const { data: pi } = await sb.from('project_images').select('id,image_url');
  await updateTable('project_images', 'id', pi || [], 'image_url');
  const { data: pj } = await sb.from('projects').select('id,image');
  await updateTable('projects', 'id', pj || [], 'image');
  const { data: bp } = await sb.from('blog_posts').select('id,image');
  await updateTable('blog_posts', 'id', bp || [], 'image');

  // Code references
  const fs = await import('fs');
  const projRoot = '/home/ubuntu/Downloads/assalam_fond-refactor-backup-20251231201502(1)/assalam_fond-refactor-backup-20251231201502';
  const codeRefs = [
    { file: 'utils/siteLogo.js', map: { 'logo_fr.png': 'logo_fr.webp', 'logo_an.png': 'logo_an.webp', 'logo_ar.png': 'logo_ar.png'.replace('.png','.webp') } },
    { file: 'app/[locale]/about/AboutPage.jsx', map: { 'partners/markaz_himaya.png': 'partners/markaz_himaya.webp', 'partners/mobadara.jpeg': 'partners/mobadara.webp', 'partners/niyabat_anfa.jpg': 'partners/niyabat_anfa.webp', 'partners/ta3awon_lwatani.png': 'partners/ta3awon_lwatani.webp' } },
    { file: 'app/[locale]/projects/ProjectsPage.jsx', map: { 'partners/markaz_himaya.png': 'partners/markaz_himaya.webp', 'partners/mobadara.jpeg': 'partners/mobadara.webp', 'partners/niyabat_anfa.jpg': 'partners/niyabat_anfa.webp', 'partners/ta3awon_lwatani.png': 'partners/ta3awon_lwatani.webp' } },
  ];
  for (const ref of codeRefs) {
    const fp = `${projRoot}/${ref.file}`;
    if (!fs.existsSync(fp)) { log(`CODE missing: ${fp}`); continue; }
    let c = fs.readFileSync(fp, 'utf8');
    let changed = false;
    for (const [o, n] of Object.entries(ref.map)) {
      if (c.includes(o)) { c = c.replace(o, n); changed = true; results.codeUpdates.push({ file: ref.file, old: o, neu: n }); log(`CODE ${ref.file}: ${o} -> ${n}`); }
    }
    if (changed) fs.writeFileSync(fp, c);
  }

  // KEEP originals (safe) - just report
  log('Keeping originals (safe mode). Originals to delete after validation:');
  for (const c of results.converted) log(`  ${c.path} (${c.bucket})`);

  const fs2 = await import('fs');
  fs2.writeFileSync('/tmp/migrate_node_results.json', JSON.stringify({
    converted: results.converted.length, skipped: results.skipped.length, failed: results.failed.length,
    dbUpdates: results.dbUpdates.length, codeUpdates: results.codeUpdates.length,
    bytesSaved: results.converted.reduce((s, c) => s + (c.savingsBytes || 0), 0),
    convertedDetails: results.converted, failedDetails: results.failed,
    dbUpdateDetails: results.dbUpdates, codeUpdateDetails: results.codeUpdates,
  }, null, 2));
  log('DONE. Results in /tmp/migrate_node_results.json');
}
main().catch(e => { console.error('FATAL', e); process.exit(1); });
