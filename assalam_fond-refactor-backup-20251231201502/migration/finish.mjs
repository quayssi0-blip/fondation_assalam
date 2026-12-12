import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import sharp from 'sharp';
import fs from 'fs';

dotenv.config({ path: '/home/ubuntu/Downloads/assalam_fond-refactor-backup-20251231201502(1)/assalam_fond-refactor-backup-20251231201502/.env.local' });
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const log = (m) => console.log(`[${new Date().toTimeString().split(' ')[0]}] ${m}`);
const WEBP_QUALITY = 80;
const projRoot = '/home/ubuntu/Downloads/assalam_fond-refactor-backup-20251231201502(1)/assalam_fond-refactor-backup-20251231201502';

async function listBucketRecursive(bucket, folder='') {
  const { data } = await sb.storage.from(bucket).list(folder);
  let files=[], folders=[];
  for (const o of data||[]) {
    const fp = folder ? `${folder}/${o.name}` : o.name;
    if (o.metadata) files.push({bucket, path: fp, size: o.metadata.size, mime: o.metadata.mimetype});
    else folders.push(fp);
  }
  for (const fo of folders) files.push(...await listBucketRecursive(bucket, fo));
  return files;
}
function webpPath(p){ const parts=p.split('/'); const fn=parts.pop(); const base=fn.replace(/\.[^/.]+$/,''); const fol=parts.join('/'); return fol?`${fol}/${base}.webp`:`${base}.webp`; }
function pubUrl(b,p){ return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${b}/${encodeURIComponent(p)}`; }
async function dl(b,p){ const {data,error}=await sb.storage.from(b).download(p); if(error) throw error; return Buffer.from(await data.arrayBuffer()); }
async function up(b,p,buf){ const {error}=await sb.storage.from(b).upload(p,buf,{contentType:'image/webp',cacheControl:'max-age=3600',upsert:true}); if(error) throw error; return pubUrl(b,p); }

async function main() {
  // 1. Inventory current webp files (build url map from existing webps)
  let all=[];
  for (const b of ['assalam','projets','blogs']) all.push(...await listBucketRecursive(b));
  const webps = all.filter(f=>f.path.toLowerCase().endsWith('.webp'));
  const nonWebpImgs = all.filter(f=>!f.path.toLowerCase().endsWith('.webp') && (f.mime||'').startsWith('image/'));
  log(`Existing webp: ${webps.length}, remaining non-webp images: ${nonWebpImgs.length}`);
  for (const f of nonWebpImgs) log(`  NEEDS CONVERT: ${f.path} (${f.bucket}) ${f.size} bytes`);

  // 2. Convert remaining non-webp images
  const convResults = [];
  for (const f of nonWebpImgs) {
    const target = webpPath(f.path);
    // skip if webp already exists (shouldn't for nonWebpImgs, but safety)
    if (webps.some(w=>w.path===target)) { log(`  webp already exists: ${target}`); continue; }
    let buf, webp;
    try { buf = await dl(f.bucket, f.path); } catch(e) { log(`  DL FAIL ${f.path}: ${e.message}`); convResults.push({path:f.path,bucket:f.bucket,status:'failed',reason:'download'}); continue; }
    try { webp = await sharp(buf).webp({quality:WEBP_QUALITY,effort:6}).toBuffer(); } catch(e) { log(`  CONV FAIL ${f.path}: ${e.message}`); convResults.push({path:f.path,bucket:f.bucket,status:'failed',reason:'convert'}); continue; }
    try { await sharp(webp).metadata(); } catch(e) { log(`  WEBP INVALID ${f.path}: ${e.message}`); convResults.push({path:f.path,bucket:f.bucket,status:'failed',reason:'webp_invalid'}); continue; }
    let newUrl;
    try { newUrl = await up(f.bucket, target, webp); } catch(e) { log(`  UPLOAD FAIL ${target}: ${e.message}`); convResults.push({path:f.path,bucket:f.bucket,status:'failed',reason:'upload',error:e.message}); continue; }
    // verify
    try { const vb=await dl(f.bucket,target); await sharp(vb).metadata(); if(vb.length!==webp.length) throw new Error('size mismatch'); } catch(e){ log(`  VERIFY FAIL ${target}: ${e.message}`); convResults.push({path:f.path,bucket:f.bucket,status:'failed',reason:'verify'}); continue; }
    log(`  CONVERTED: ${f.path} -> ${target} (${f.size}->${webp.length})`);
    convResults.push({path:f.path,bucket:f.bucket,target,status:'converted',originalSize:f.size,webpSize:webp.length,oldUrl:pubUrl(f.bucket,f.path),newUrl});
  }

  // 3. Build complete URL map: every webp file -> its original counterpart
  const urlMap = new Map();
  for (const w of webps) {
    // original path = webp path with .webp replaced by original ext; we don't know ext, so map by trying
    const base = w.path.replace(/\.webp$/i,'');
    for (const ext of ['.jpg','.jpeg','.png','.gif','.bmp','.tiff','.tif']) {
      const orig = base + ext;
      if (all.some(a=>a.path===orig)) {
        urlMap.set(pubUrl(w.bucket, orig), pubUrl(w.bucket, w.path));
      }
    }
  }
  // also add from convResults
  for (const c of convResults) if(c.newUrl) urlMap.set(c.oldUrl, c.newUrl);
  log(`URL map entries: ${urlMap.size}`);

  // 4. Update DB references
  const upd = async (table, idField, rows, field) => {
    let n=0;
    for (const r of rows||[]) {
      const old = r[field];
      if (!old || !urlMap.has(old)) continue;
      const neu = urlMap.get(old);
      const {error} = await sb.from(table).update({[field]:neu}).eq(idField, r[idField]);
      if(error){ log(`  DB FAIL ${table} ${r[idField]}: ${error.message}`); }
      else { n++; log(`  DB ${table} ${r[idField]}: ${field} -> webp`); }
    }
    return n;
  };
  const {data:pi}=await sb.from('project_images').select('id,image_url');
  const u1=await upd('project_images','id',pi,'image_url');
  const {data:pj}=await sb.from('projects').select('id,image');
  const u2=await upd('projects','id',pj,'image');
  const {data:bp}=await sb.from('blog_posts').select('id,image');
  const u3=await upd('blog_posts','id',bp,'image');
  log(`DB references updated: ${u1+u2+u3}`);

  // 5. Update code references
  const codeRefs = [
    { file:'utils/siteLogo.js', map:{'logo_fr.png':'logo_fr.webp','logo_an.png':'logo_an.webp','logo_ar.png':'logo_ar.webp'} },
    { file:'app/[locale]/about/AboutPage.jsx', map:{'partners/markaz_himaya.png':'partners/markaz_himaya.webp','partners/mobadara.jpeg':'partners/mobadara.webp','partners/niyabat_anfa.jpg':'partners/niyabat_anfa.webp','partners/ta3awon_lwatani.png':'partners/ta3awon_lwatani.webp'} },
    { file:'app/[locale]/projects/ProjectsPage.jsx', map:{'partners/markaz_himaya.png':'partners/markaz_himaya.webp','partners/mobadara.jpeg':'partners/mobadara.webp','partners/niyabat_anfa.jpg':'partners/niyabat_anfa.webp','partners/ta3awon_lwatani.png':'partners/ta3awon_lwatani.webp'} },
  ];
  let codeN=0;
  for (const ref of codeRefs) {
    const fp = `${projRoot}/${ref.file}`;
    if(!fs.existsSync(fp)) continue;
    let c = fs.readFileSync(fp,'utf8');
    let changed=false;
    for (const [o,n] of Object.entries(ref.map)) {
      if(c.includes(o)){ c=c.split(o).join(n); changed=true; codeN++; log(`  CODE ${ref.file}: ${o}->${n}`); }
    }
    if(changed) fs.writeFileSync(fp,c);
  }
  log(`Code references updated: ${codeN}`);

  // 6. Final validation: DB references still pointing to non-webp?
  const {data:pi2}=await sb.from('project_images').select('image_url');
  const {data:pj2}=await sb.from('projects').select('image');
  const {data:bp2}=await sb.from('blog_posts').select('image');
  const stillNonWebp = [...(pi2||[]).map(r=>r.image_url),...(pj2||[]).map(r=>r.image),...(bp2||[]).map(r=>r.image)].filter(u=>u && !u.endsWith('.webp'));
  log(`DB references still NON-webp: ${stillNonWebp.length}`);
  for (const u of stillNonWebp) log(`  STILL NON-WEBP: ${u}`);

  // storage totals after
  let bytesAfter=0, webpCount=0, origCount=0;
  for (const f of all) { bytesAfter+=f.size||0; if(f.path.toLowerCase().endsWith('.webp')) webpCount++; else if((f.mime||'').startsWith('image/')) origCount++; }
  log(`FINAL STORAGE: ${webpCount} webp, ${origCount} original images still present, ${bytesAfter} bytes`);
  log('DONE');
}
main().catch(e=>{console.error('FATAL',e);process.exit(1);});
