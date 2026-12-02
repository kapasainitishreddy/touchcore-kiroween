import {cp,mkdir,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
await rm(resolve(root,'public'),{recursive:true,force:true});await mkdir(resolve(root,'public'));
for(const name of ["touchcore","shared","codex","index.html","manifest.webmanifest","icon.svg","service-worker.js","LICENSE","ATTRIBUTION.md","MEDIA_REVIEW.json","package.json"])await cp(resolve(root,name),resolve(root,'public',name),{recursive:true});
console.log('Built '+"TouchCore"+' into public/');
