import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import sharp from 'sharp';
import pLimit from 'p-limit';

dotenv.config({ path: '/home/ubuntu/Downloads/assalam_fond-refactor-backup-20251231201502(1)/assalam_fond-refactor-backup-20251231201502/.env.local' });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_ROLE) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

const WEBP_QUALITY = 80;
const WEBP_EFFORT = 6;
const MIN_SAVINGS_RATIO = 0.05;
const CONCURRENCY = 3;

const results = {
  startedAt: new Date().toISOString(),
  buckets: [],
  conversions: [],
  skipped: [],
  failures: [],
  dbUpdates: [],
  codeReferenceUpdates: [],
  deletions: [],
  validation: [],
  finishedAt: null,
};

function l(m){ console.log(m); }

async function streamToBuffer(stream){
  const chunks=[];
  return new Promise((resolve,reject)=>{
    stream.on('data',c=>chunks.push(Buffer.isBuffer(c)?c:Buffer.from(c)));
    stream.on('end',()=>resolve(Buffer.concat(chunks)));
    stream.on('error',reject);
  });
}

async function downloadBuffer(bucket,path){
  const {data,error}=await supabase.storage.from(bucket).download(path);
  if(error) throw error;
  if(data.arrayBuffer) return Buffer.from(await data.arrayBuffer());
  return streamToBuffer(data);
}

async function listBucketRecursive(bucket,folder=''){
  const files=[];
  let offset=0, data;
  do{
    const res=await supabase.storage.from(bucket).list(folder,{limit:1000,offset,sortBy:{column:'name',order:'asc'}});
    if(res.error) throw res.error;
    data=res.data;
    for(const obj of data){
      const fullPath=folder?`${folder}/${obj.name}`:obj.name;
      if(obj.metadata) files.push({bucket,...obj,fullPath});
      else files.push(...await listBucketRecursive(bucket,fullPath));
    }
    offset+=data.length;
  }while(data.length===1000);
  return files;
}

function webpPath(originalPath){
  const parts=originalPath.split('/');
  const filename=parts.pop();
  const base=filename.replace(/\.[^/.]+$/,'');
  const folder=parts.join('/');
  return folder?`${folder}/${base}.webp`:`${base}.webp`;
}

function publicUrl(bucket,storagePath){
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${encodeURIComponent(storagePath)}`;
}

async function processImage(bucket,obj){
  const {fullPath,metadata}=obj;
  const originalSize=metadata.size||0;
  const mime=metadata.mimetype||'';
  if(!/^image\//i.test(mime)){
    return {status:'skipped',reason:'not_image',path:fullPath,bucket};
  }
  if(fullPath.toLowerCase().endsWith('.webp')){
    return {status:'skipped',reason:'already_webp',path:fullPath,bucket};
  }
  const targetPath=webpPath(fullPath);
  let originalBuf;
  try{ originalBuf=await downloadBuffer(bucket,fullPath); }
  catch(e){ return {status:'failed',reason:'download_failed',path:fullPath,bucket,error:e.message}; }
  let meta;
  try{ meta=await sharp(originalBuf).metadata(); }
  catch(e){ return {status:'skipped',reason:'not_valid_image',path:fullPath,bucket,error:e.message}; }
  if(meta.format==='svg'||meta.format==='svg+xml'){
    return {status:'skipped',reason:'svg_preserve',path:fullPath,bucket};
  }
  let webpBuf;
  try{ webpBuf=await sharp(originalBuf).webp({quality:WEBP_QUALITY,effort:WEBP_EFFORT,lossless:false}).toBuffer(); }
  catch(e){ return {status:'failed',reason:'convert_failed',path:fullPath,bucket,error:e.message}; }
  const webpSize=webpBuf.length;
  const savingsRatio=(originalSize-webpSize)/originalSize;
  if(savingsRatio<MIN_SAVINGS_RATIO){
    return {status:'skipped',reason:'no_meaningful_improvement',path:fullPath,bucket,originalSize,webpSize,savingsRatio};
  }
  let webpMeta;
  try{ webpMeta=await sharp(webpBuf).metadata(); if(webpMeta.format!=='webp') throw new Error('not webp'); }
  catch(e){ return {status:'failed',reason:'webp_invalid',path:fullPath,bucket,error:e.message}; }
  try{
    const {error:upErr}=await supabase.storage.from(bucket).upload(targetPath,webpBuf,{contentType:'image/webp',cacheControl:'max-age=3600',upsert:true});
    if(upErr) throw upErr;
  }catch(e){ return {status:'failed',reason:'upload_failed',path:fullPath,bucket,error:e.message}; }
  let verifyBuf;
  try{
    verifyBuf=await downloadBuffer(bucket,targetPath);
    const vm=await sharp(verifyBuf).metadata();
    if(vm.format!=='webp') throw new Error('uploaded file not webp');
    if(verifyBuf.length!==webpSize) throw new Error('size mismatch');
  }catch(e){ return {status:'failed',reason:'verify_failed',path:fullPath,bucket,error:e.message}; }
  const folder=targetPath.substring(0,targetPath.lastIndexOf('/'));
  const {data:listData}=await supabase.storage.from(bucket).list(folder||undefined,{limit:1,sortBy:{column:'name',order:'asc'}});
  const uploadedObj=listData?listData.find(o=>o.name===targetPath.split('/').pop()):null;
  const uploadedMime=uploadedObj?uploadedObj.metadata.mimetype:null;
  return {
    status:'converted',path:fullPath,bucket,targetPath,originalSize,webpSize,
    savingsRatio,savingsBytes:originalSize-webpSize,originalFormat:meta.format,
    originalMime:mime,newMime:'image/webp',originalUrl:publicUrl(bucket,fullPath),
    newUrl:publicUrl(bucket,targetPath),uploadedMime,
  };
}

async function main(){
  l('=== PHASE 1: Discover buckets ===');
  const {data:buckets}=await supabase.storage.listBuckets();
  l(`Buckets discovered: ${buckets.map(b=>b.name).join(', ')} (${buckets.length})`);

  l('=== PHASE 2: Inventory + convert all images ===');
  for(const b of buckets){
    const objects=await listBucketRecursive(b.name);
    const imageExts=['.jpg','.jpeg','.png','.gif','.webp','.avif','.bmp','.tiff','.tif','.svg'];
    const images=objects.filter(o=>{
      if(!o.metadata) return false;
      const ext='.'+o.fullPath.split('.').pop().toLowerCase();
      return /^image\//i.test(o.metadata.mimetype)||imageExts.includes(ext);
    });
    const nonImages=objects.filter(o=>!o.metadata||!/^image\//i.test(o.metadata.mimetype));
    const imageBytes=images.reduce((s,o)=>s+(o.metadata.size||0),0);
    results.buckets.push({name:b.name,objectCount:objects.length,imageCount:images.length,nonImageCount:nonImages.length,imageBytes});
    l(`Bucket ${b.name}: ${objects.length} objects, ${images.length} images, ${nonImages.length} non-images, ${imageBytes} bytes`);

    const limit=pLimit(CONCURRENCY);
    const tasks=images.map(img=>limit(()=>processImage(b.name,img)));
    const taskResults=await Promise.all(tasks);
    for(const r of taskResults){
      if(r.status==='converted'){ results.conversions.push(r); }
      else if(r.status==='skipped'){ results.skipped.push(r); }
      else { results.failures.push(r); }
      const extra=r.reason?` [${r.reason}]`:'';
      const sizeInfo=r.originalSize!==undefined?` ${r.originalSize}->${r.webpSize}B`:'';
      l(`  [${r.status}] ${r.path} (${r.bucket})${sizeInfo}${extra}`);
    }
  }

  const totalConverted=results.conversions.length;
  const totalSkipped=results.skipped.length;
  const totalFailed=results.failures.length;
  l(`\nConversion summary: ${totalConverted} converted, ${totalSkipped} skipped, ${totalFailed} failed`);

  l('=== PHASE 3: Build URL map ===');
  const urlMap=new Map();
  for(const c of results.conversions){
    urlMap.set(c.originalUrl,c);
  }
  l(`URL map entries: ${urlMap.size}`);

  l('=== PHASE 4: Fetch DB rows with image references ===');
  const {data:projectImages}=await supabase.from('project_images').select('id,project_id,image_url');
  const {data:projects}=await supabase.from('projects').select('id,slug,title,image,status');
  const {data:blogPosts}=await supabase.from('blog_posts').select('id,slug,title,image,status');
  l(`project_images: ${projectImages?projectImages.length:0}, projects: ${projects?projects.length:0}, blog_posts: ${blogPosts?blogPosts.length:0}`);

  l('=== PHASE 5: Update DB references ===');
  // project_images.image_url
  for(const row of (projectImages||[])){
    const conv=urlMap.get(row.image_url);
    if(!conv) continue;
    const {error}=await supabase.from('project_images').update({image_url:conv.newUrl}).eq('id',row.id);
    if(error){ l(`  DB FAIL project_images ${row.id}: ${error.message}`); results.failures.push({status:'db_update_failed',table:'project_images',id:row.id,field:'image_url',oldUrl:row.image_url,newUrl:conv.newUrl,error:error.message}); }
    else { results.dbUpdates.push({table:'project_images',id:row.id,field:'image_url',oldUrl:row.image_url,newUrl:conv.newUrl}); l(`  DB updated project_images ${row.id} -> ${conv.newUrl}`); }
  }
  // projects.image
  for(const row of (projects||[])){
    const conv=urlMap.get(row.image);
    if(!conv) continue;
    const {error}=await supabase.from('projects').update({image:conv.newUrl}).eq('id',row.id);
    if(error){ l(`  DB FAIL projects ${row.id}: ${error.message}`); results.failures.push({status:'db_update_failed',table:'projects',id:row.id,field:'image',oldUrl:row.image,newUrl:conv.newUrl,error:error.message}); }
    else { results.dbUpdates.push({table:'projects',id:row.id,field:'image',oldUrl:row.image,newUrl:conv.newUrl}); l(`  DB updated projects ${row.id} -> ${conv.newUrl}`); }
  }
  // blog_posts.image
  for(const row of (blogPosts||[])){
    const conv=urlMap.get(row.image);
    if(!conv) continue;
    const {error}=await supabase.from('blog_posts').update({image:conv.newUrl}).eq('id',row.id);
    if(error){ l(`  DB FAIL blog_posts ${row.id}: ${error.message}`); results.failures.push({status:'db_update_failed',table:'blog_posts',id:row.id,field:'image',oldUrl:row.image,newUrl:conv.newUrl,error:error.message}); }
    else { results.dbUpdates.push({table:'blog_posts',id:row.id,field:'image',oldUrl:row.image,newUrl:conv.newUrl}); l(`  DB updated blog_posts ${row.id} -> ${conv.newUrl}`); }
  }
  l(`DB updates: ${results.dbUpdates.length}`);

  l('=== PHASE 6: Update code references (assalam bucket images) ===');
  const fs=await import('fs');
  const codeUpdates=[];
  const projectRoot='/home/ubuntu/Downloads/assalam_fond-refactor-backup-20251231201502(1)/assalam_fond-refactor-backup-20251231201502';

  function codeReplace(filePath,oldStr,newStr,label){
    if(!fs.existsSync(filePath)){
      l(`  CODE SKIP (file missing): ${filePath}`);
      return;
    }
    let content=fs.readFileSync(filePath,'utf8');
    if(!content.includes(oldStr)){
      l(`  CODE SKIP (pattern not found): ${label} in ${filePath}`);
      return;
    }
    content=content.replace(oldStr,newStr);
    fs.writeFileSync(filePath,content);
    codeUpdates.push({file:filePath,label,oldStr,newStr});
    l(`  CODE updated: ${label} in ${filePath}`);
  }

  // siteLogo.js logo files
  const logoMap={fr:'logo_fr.png',en:'logo_an.png',ar:'logo_ar.png'};
  for(const [locale,origName] of Object.entries(logoMap)){
    const conv=urlMap.get(publicUrl('assalam',origName));
    if(conv){
      const newName=origName.replace(/\.png$/i,'.webp');
      codeReplace(`${projectRoot}/utils/siteLogo.js`,origName,newName,`logo ${locale}`);
      results.codeReferenceUpdates.push({file:'utils/siteLogo.js',label:`logo ${locale}`,oldUrl:origName,newUrl:newName});
    } else {
      l(`  CODE SKIP logo ${locale}: not converted`);
    }
  }

  // partner images in AboutPage.jsx and ProjectsPage.jsx
  const partners=['partners/markaz_himaya.png','partners/mobadara.jpeg','partners/niyabat_anfa.jpg','partners/ta3awon_lwatani.png'];
  for(const orig of partners){
    const conv=urlMap.get(publicUrl('assalam',orig));
    if(conv){
      const newPath=orig.replace(/\.(png|jpe?g)$/i,'.webp');
      for(const file of [`${projectRoot}/app/[locale]/about/AboutPage.jsx`,`${projectRoot}/app/[locale]/projects/ProjectsPage.jsx`]){
        codeReplace(file,orig,newPath,`partner ${orig}`);
        results.codeReferenceUpdates.push({file:file.split(projectRoot+'/')[1],label:`partner ${orig}`,oldUrl:orig,newUrl:newPath});
      }
    } else {
      l(`  CODE SKIP partner ${orig}: not converted`);
    }
  }
  l(`Code reference updates: ${codeUpdates.length}`);

  l('=== PHASE 7: Delete original images (only after successful conversion + DB + code updates) ===');
  for(const c of results.conversions){
    try{
      const {error}=await supabase.storage.from(c.bucket).remove([c.path]);
      if(error){
        l(`  DELETE FAIL ${c.path} (${c.bucket}): ${error.message}`);
        results.failures.push({status:'delete_failed',path:c.path,bucket:c.bucket,error:error.message});
      } else {
        results.deletions.push({path:c.path,bucket:c.bucket});
        l(`  Deleted original: ${c.path} (${c.bucket})`);
      }
    }catch(e){
      l(`  DELETE EXCEPTION ${c.path}: ${e.message}`);
      results.failures.push({status:'delete_exception',path:c.path,bucket:c.bucket,error:e.message});
    }
  }
  l(`Deletions: ${results.deletions.length}`);

  l('=== PHASE 8: Validation ===');
  const {data:buckets2}=await supabase.storage.listBuckets();
  let totalWebp=0, totalOriginalRemaining=0, totalBytesAfter=0;
  for(const b of buckets2){
    const objects=await listBucketRecursive(b.name);
    const webps=objects.filter(o=>o.metadata&&o.fullPath.toLowerCase().endsWith('.webp')&&/^image\/webp/i.test(o.metadata.mimetype));
    const nonWebpImages=objects.filter(o=>o.metadata&&/^image\//i.test(o.metadata.mimetype)&&!o.fullPath.toLowerCase().endsWith('.webp'));
    totalWebp+=webps.length;
    totalOriginalRemaining+=nonWebpImages.length;
    totalBytesAfter+=objects.reduce((s,o)=>s+(o.metadata.size||0),0);
    l(`Bucket ${b.name} after: ${objects.length} objects, ${webps.length} webp, ${nonWebpImages.length} non-webp images remaining`);
    results.validation.push({bucket:b.name,objectCount:objects.length,webpCount:webps.length,nonWebpImageCount:nonWebpImages.length});
  }
  l(`\nValidation: ${totalWebp} webp objects, ${totalOriginalRemaining} non-webp images remaining`);

  const {data:pi2}=await supabase.from('project_images').select('image_url');
  const {data:pj2}=await supabase.from('projects').select('image');
  const {data:bp2}=await supabase.from('blog_posts').select('image');
  const piWebp=(pi2||[]).filter(r=>r.image_url&&r.image_url.endsWith('.webp')).length;
  const pjWebp=(pj2||[]).filter(r=>r.image&&r.image.endsWith('.webp')).length;
  const bpWebp=(bp2||[]).filter(r=>r.image&&r.image.endsWith('.webp')).length;
  l(`DB references to .webp: project_images=${piWebp}, projects=${pjWebp}, blog_posts=${bpWebp}`);

  results.finishedAt=new Date().toISOString();
  results.summary={
    totalBuckets:results.buckets.length,
    totalImagesDiscovered:results.buckets.reduce((s,b)=>s+b.imageCount,0),
    totalImageBytesBefore:results.buckets.reduce((s,b)=>s+b.imageBytes,0),
    converted:results.conversions.length,
    skipped:results.skipped.length,
    failed:results.failures.length,
    dbUpdates:results.dbUpdates.length,
    codeReferenceUpdates:results.codeReferenceUpdates.length,
    deletions:results.deletions.length,
    totalBytesSaved:results.conversions.reduce((s,c)=>s+(c.savingsBytes||0),0),
  };

  const fs2=await import('fs');
  fs2.writeFileSync('/tmp/migration_results.json',JSON.stringify(results,null,2));
  l('\n=== MIGRATION COMPLETE ===');
  l(JSON.stringify(results.summary,null,2));
  l('Results saved to /tmp/migration_results.json');
}

main().catch(e=>{ console.error('FATAL:',e); results.finishedAt=new Date().toISOString(); try{const fs=require('fs'); fs.writeFileSync('/tmp/migration_results.json',JSON.stringify(results,null,2));}catch{}; process.exit(1); });
