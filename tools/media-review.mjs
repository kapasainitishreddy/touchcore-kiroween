/** Byte-bound media review inventory. This checks records, never legal rights or release authority. */
import {readFile,readdir} from 'node:fs/promises';
import {resolve,join,relative,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const raster=new Set(['.avif','.webp','.png','.jpg','.jpeg','.gif']);
const audio=new Set(['.ogg','.mp3','.wav']);
const text=new Set(['.js','.json','.html','.css','.svg']);
export const scopes=['public-source','working-demo','demo-video'];
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const evidenceURL=value=>{try{const url=new URL(value);return url.protocol==='https:'&&Boolean(url.hostname)&&!url.username&&!url.password;}catch{return false;}};
export async function mediaFiles(root){
  root=resolve(root);const found=[];
  async function walk(dir){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      if(['node_modules','public','.git','.products','docs','tests','tools','.kiro'].includes(entry.name))continue;
      const path=join(dir,entry.name);
      if(entry.isDirectory()){await walk(path);continue;}
      if(!entry.isFile())continue;
      const suffix=extname(path).toLowerCase();
      if(!raster.has(suffix)&&!audio.has(suffix)&&!text.has(suffix))continue;
      const bytes=await readFile(path);const body=text.has(suffix)?bytes.toString('utf8'):'';
      const embedded=body.match(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/]{16}/gi)||[];
      if(raster.has(suffix)||audio.has(suffix)||suffix==='.svg'||embedded.length){
        found.push({path:relative(root,path).split('\\').join('/'),sha256:digest(bytes),bytes:bytes.length,kind:raster.has(suffix)?'raster':audio.has(suffix)?'audio':suffix==='.svg'?'vector-source':'embedded-image-container',embeddedImages:embedded.length});
      }
    }
  }
  await walk(root);return found.sort((a,b)=>a.path.localeCompare(b.path));
}
export function reviewMedia(files,manifest){
  const issues=[],unreviewed=[];
  if(manifest?.schema!=='kiroween-media-review-v1'||!Array.isArray(manifest?.assets))return {recordsValid:false,allMediaReviewed:false,issues:['Missing or invalid media review manifest'],unreviewed:files.map(f=>f.path),mediaFiles:files.length,reviewedFiles:0};
  const records=new Map();
  for(const record of manifest.assets){
    if(!record||typeof record.path!=='string'||records.has(record.path)){issues.push('Invalid or duplicate media record');continue;}
    records.set(record.path,record);
  }
  const actual=new Set(files.map(f=>f.path));let reviewed=0;
  for(const record of manifest.assets)if(record&&typeof record.path==='string'&&!actual.has(record.path))issues.push('Record has no matching media file: '+record.path);
  for(const file of files){
    const record=records.get(file.path);
    if(!record){issues.push('Untracked media: '+file.path);unreviewed.push(file.path);continue;}
    if(record.sha256!==file.sha256){issues.push('Changed media bytes: '+file.path);unreviewed.push(file.path);continue;}
    if(!['unreviewed','reviewed'].includes(record.status)){issues.push('Invalid media review status: '+file.path);unreviewed.push(file.path);continue;}
    if(record.status!=='reviewed'){unreviewed.push(file.path);continue;}
    const evidence=record.evidence;
    const evidenceValid=Array.isArray(evidence)&&evidence.length>0&&evidence.every(e=>e&&typeof e.url==='string'&&evidenceURL(e.url)&&typeof e.note==='string'&&e.note.trim());
    const hasReview=typeof record.reviewedBy==='string'&&record.reviewedBy.trim()&&typeof record.reviewedAt==='string'&&!Number.isNaN(Date.parse(record.reviewedAt));
    const inputRecord=typeof record.inputRights==='string'&&record.inputRights.trim();
    const hasScopes=Array.isArray(record.usageScopes)&&scopes.every(scope=>record.usageScopes.includes(scope));
    if(!evidenceValid||!hasReview||!inputRecord||!hasScopes){issues.push('Incomplete reviewed record: '+file.path);unreviewed.push(file.path);continue;}
    reviewed++;
  }
  return {recordsValid:issues.length===0,allMediaReviewed:issues.length===0&&unreviewed.length===0,mediaFiles:files.length,reviewedFiles:reviewed,unreviewed,issues};
}
export async function auditMedia(root){
  const files=await mediaFiles(root);let manifest;
  try{manifest=JSON.parse(await readFile(join(root,'MEDIA_REVIEW.json'),'utf8'));}catch{}
  return {...reviewMedia(files,manifest),scope:'Recorded evidence completeness and exact-byte coverage only. Not a legal opinion, copyright/non-infringement guarantee, contest eligibility or permission to publish.'};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const root=resolve(process.argv[2]||'.');const result=await auditMedia(root);console.log(JSON.stringify(result,null,2));
  if(!result.recordsValid||(process.argv.includes('--require-reviewed')&&!result.allMediaReviewed))process.exitCode=1;
}
