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
function pubUrl(b,p){ const segs=p.split('/').map(s=>encodeURIComponent(s)).join('/'); return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${b}/${segs}`; }
async function dl(b,p){ const {data,error}=await sb.storage.from(b).download(p); if(error) throw error; return Buffer.from(await data.arrayBuffer()); }
async function up(b,p,buf){ const {error}=await sb.storage.from(b).upload(p,buf,{contentType:'image/webp',cacheControl:'max-age=3600',upsert:true}); if(error) throw error; return pubUrl(b,p); }
function extOf(p){ return p.split('.').pop().toLowerCase(); }

// Extract (bucket, path) from a supabase public URL
function urlToBucketPath(url){
  const marker='/storage/v1/object/public/';
  const i=url.indexOf(marker);
  if(i<0) return null;
  const after=url.slice(i+marker.length);
  const slash=after.indexOf('/');
  if(slash<0) return null;
  return { bucket: after.slice(0,slash), path: after.slice(slash+1) };
}

async function main() {
  // 1. Inventory
  let all=[];
  for (const b of ['assalam','projets','blogs']) all.push(...await listBucketRecursive(b));
  const webpSet = new Set(all.filter(f=>f.path.toLowerCase().endsWith('.webp')).map(f=>f.path));
  const nonWebpImgs = all.filter(f=>!f.path.toLowerCase().endsWith('.webp') && (f.mime||'').startsWith('image/'));
  log(`Existing webp: ${webpSet.size}, remaining non-webp images: ${nonWebpImgs.length}`);

  // 2. Convert remaining non-webp images (skip if webp already exists)
  const convResults=[];
  for (const f of nonWebpImgs) {
    const target=webpPath(f.path);
    if(webpSet.has(target)){ log(`  webp exists: ${target}`); continue; }
    let buf, webp;
    try{ buf=await dl(f.bucket,f.path); }catch(e){ log(`  DL FAIL ${f.path}: ${e.message}`); convResults.push({path:f.path,status:'failed',reason:'download'}); continue; }
    try{ webp=await sharp(buf).webp({quality:WEBP_QUALITY,effort:6}).toBuffer(); }catch(e){ log(`  CONV FAIL ${f.path}: ${e.message}`); convResults.push({path:f.path,status:'failed',reason:'convert'}); continue; }
    try{ await sharp(webp).metadata(); }catch(e){ log(`  WEBP INVALID ${f.path}: ${e.message}`); convResults.push({path:f.path,status:'failed',reason:'webp_invalid'}); continue; }
    let newUrl;
    try{ newUrl=await up(f.bucket,target,webp); }catch(e){ log(`  UPLOAD FAIL ${target}: ${e.message}`); convResults.push({path:f.path,status:'failed',reason:'upload',error:e.message}); continue; }
    try{ const vb=await dl(f.bucket,target); await sharp(vb).metadata(); if(vb.length!==webp.length) throw new Error('size mismatch'); }catch(e){ log(`  VERIFY FAIL ${target}: ${e.message}`); convResults.push({path:f.path,status:'failed',reason:'verify'}); continue; }
    log(`  CONVERTED: ${f.path} -> ${target} (${f.size}->${webp.length})`);
    convResults.push({path:f.path,bucket:f.bucket,target,status:'converted',originalSize:f.size,webpSize:webp.length,oldUrl:pubUrl(f.bucket,f.path),newUrl});
    webpSet.add(target);
  }

  // 3. Build URL map from DB references -> webp (check webp exists in storage)
  const urlMap=new Map();
  const addMap=(oldUrl, bucket, storagePath)=>{
    if(!oldUrl) return;
    const target=webpPath(storagePath);
    if(webpSet.has(target)) urlMap.set(oldUrl, pubUrl(bucket,target));
  };
  const {data:pi}=await sb.from('project_images').select('id,image_url');
  for(const r of pi||[]){ const bp=urlToBucketPath(r.image_url); if(bp) addMap(r.image_url, bp.bucket, bp.path); }
  const {data:pj}=await sb.from('projects').select('id,image');
  for(const r of pj||[]){ const bp=urlToBucketPath(r.image); if(bp) addMap(r.image, bp.bucket, bp.path); }
  const {data:bp2}=await sb.from('blog_posts').select('id,image');
  for(const r of bp2||[]){ const bp=urlToBucketPath(r.image); if(bp) addMap(r.image, bp.bucket, bp.path); }
  for(const c of convResults) if(c.newUrl) urlMap.set(c.oldUrl,c.newUrl);
  log(`URL map entries (DB refs with webp available): ${urlMap.size}`);

  // 4. Update DB references
  const upd=async(table,idField,rows,field)=>{
    let n=0;
    for(const r of rows||[]){
      const old=r[field];
      if(!old||!urlMap.has(old)) continue;
      const neu=urlMap.get(old);
      const {error}=await sb.from(table).update({[field]:neu}).eq(idField,r[idField]);
      if(error) log(`  DB FAIL ${table} ${r[idField]}: ${error.message}`);
      else { n++; log(`  DB ${table} ${r[idField]} ${field}->webp`); }
    }
    return n;
  };
  const u1=await upd('project_images','id',pi,'image_url');
  const u2=await upd('projects','id',pj,'image');
  const u3=await upd('blog_posts','id',bp2,'image');
  log(`DB references updated: ${u1+u2+u3}`);

  // 5. Code references
  const codeRefs=[
    { file:'utils/siteLogo.js', map:{'logo_fr.png':'logo_fr.webp','logo_an.png':'logo_an.webp','logo_ar.png':'logo_ar.webp'} },
    { file:'app/[locale]/about/AboutPage.jsx', map:{'partners/markaz_himaya.png':'partners/markaz_himaya.webp','partners/mobadara.jpeg':'partners/mobadara.webp','partners/niyabat_anfa.jpg':'partners/niyabat_anfa.webp','partners/ta3awon_lwatani.png':'partners/ta3awon_lwatani.webp'} },
    { file:'app/[locale]/projects/ProjectsPage.jsx', map:{'partners/markaz_himaya.png':'partners/markaz_himaya.webp','partners/mobadara.jpeg':'partners/mobadara.webp','partners/niyabat_anfa.jpg':'partners/niyabat_anfa.webp','partners/ta3awon_lwatani.png':'partners/ta3awon_lwatani.webp'} },
  ];
  let codeN=0;
  for(const ref of codeRefs){
    const fp=`${projRoot}/${ref.file}`;
    if(!fs.existsSync(fp)) continue;
    let c=fs.readFileSync(fp,'utf8'); let changed=false;
    for(const [o,n] of Object.entries(ref.map)){
      if(c.includes(o)){ c=c.split(o).join(n); changed=true; codeN++; log(`  CODE ${ref.file}: ${o}->${n}`); }
    }
    if(changed) fs.writeFileSync(fp,c);
  }
  log(`Code references updated: ${codeN}`);

  // 6. Validation
  const {data:pi3}=await sb.from('project_images').select('image_url');
  const {data:pj3}=await sb.from('projects').select('image');
  const {data:bp3}=await sb.from('blog_posts').select('image');
  const stillNonWebp=[...(pi3||[]).map(r=>r.image_url),...(pj3||[]).map(r=>r.image),...(bp3||[]).map(r=>r.image)].filter(u=>u&&!u.endsWith('.webp'));
  log(`DB references still NON-webp: ${stillNonWebp.length}`);
  for(const u of stillNonWebp) log(`  STILL NON-WEBP: ${u}`);

  let bytesAfter=0, webpCount=0, origCount=0;
  for(const f of all){ bytesAfter+=f.size||0; if(f.path.toLowerCase().endsWith('.webp')) webpCount++; else if((f.mime||'').startsWith('image/')) origCount++; }
  log(`FINAL STORAGE: ${webpCount} webp, ${origCount} original images still present, ~${bytesAfter} bytes`);
  log('DONE');
}
main().catch(e=>{console.error('FATAL',e);process.exit(1);});
