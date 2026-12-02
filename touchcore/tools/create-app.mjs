import {mkdir,writeFile,access,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const here=resolve(fileURLToPath(new URL('..',import.meta.url)));
function safeName(value){return String(value||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,60);}
function escapeHtml(value){
 return String(value).replace(/[&<>"']/g,character=>{
  if(character==='&')return '&amp;';
  if(character==='<')return '&lt;';
  if(character==='>')return '&gt;';
  if(character==='"')return '&quot;';
  return '&#39;';
 });
}
function validSlug(slug){return /^[a-z][a-z0-9-]{1,30}$/.test(slug||'');}
async function updateOfflineCache(root,slug){
 const packageRoot=resolve(root,'..'),workerPath=join(packageRoot,'service-worker.js');
 let worker;
 try{worker=await readFile(workerPath,'utf8');}catch{return null;}
 const cacheMatch=/const CACHE=(["'])([^"']+)\1,PREFIX=(["'])([^"']+)\3;/.exec(worker);
 const filesMatch=/const FILES=(\[[\s\S]*?\]);/.exec(worker);
 if(!cacheMatch||!filesMatch)throw new Error('The TouchCore offline worker has an unsupported cache manifest.');
 const existing=JSON.parse(filesMatch[1]);
 if(!Array.isArray(existing))throw new Error('The TouchCore offline worker cache manifest is not an array.');
 const additions=['index.html','app.js','reducer.js'].map(file=>'touchcore/apps/'+slug+'/'+file);
 const cached=[...new Set([...existing,...additions])].sort();
 const digest=createHash('sha256');
 for(const path of cached)digest.update(await readFile(join(packageRoot,path)));
 const prefix=cacheMatch[4],cacheName=prefix+digest.digest('hex').slice(0,14);
 worker=worker.replace(cacheMatch[0],'const CACHE='+JSON.stringify(cacheName)+',PREFIX='+JSON.stringify(prefix)+';');
 worker=worker.replace(filesMatch[0],'const FILES='+JSON.stringify(cached,null,2)+';');
 await writeFile(workerPath,worker);
 return {cacheName,assets:additions};
}
export async function createTouchCoreApp({root=here,name,slug}){
 const cleanName=safeName(name);
 if(!cleanName)throw new Error('Provide a readable app name.');
 if(!validSlug(slug))throw new Error('Use a slug of 2-31 lowercase letters, numbers or hyphens.');
 const appsRoot=resolve(root,'apps'),target=resolve(appsRoot,slug),fromApps=relative(appsRoot,target);
 if(!fromApps||fromApps.startsWith('..')||isAbsolute(fromApps))throw new Error('Invalid app destination.');
 try{await access(target);throw new Error('An app already exists at '+target+'.');}catch(error){if(error.message.startsWith('An app already exists'))throw error;}
 await mkdir(target,{recursive:true});
 const reducer=["export const initialState={count:0};","export function reducer(state,event){if(event.type==='INCREMENT')return {count:state.count+1};if(event.type==='DECREMENT')return {count:Math.max(0,state.count-1)};return state;}","export function validate(type,payload){return ['INCREMENT','DECREMENT'].includes(type)&&Object.keys(payload).length===0;}",'' ].join('\n');
 const app=["import {createEngine} from '../../core/engine.js';","import {initialState,reducer,validate} from './reducer.js';","const engine=createEngine({initialState,reducer,validate});","const count=document.querySelector('#count');","function render(){count.textContent=String(engine.getState().count);document.querySelector('#undo').disabled=engine.getEvents().length===0;document.querySelector('#redo').disabled=!engine.canRedo();}","engine.subscribe(render);","document.querySelector('#increment').addEventListener('click',()=>engine.dispatch('INCREMENT',{}));","document.querySelector('#decrement').addEventListener('click',()=>engine.dispatch('DECREMENT',{}));","document.querySelector('#undo').addEventListener('click',()=>engine.undo());","document.querySelector('#redo').addEventListener('click',()=>engine.redo());","document.querySelector('#export').addEventListener('click',()=>{const blob=new Blob([JSON.stringify(engine.export(),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='"+slug+"-events.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});","render();",'' ].join('\n');
 const safeTitle=escapeHtml(cleanName);
 const html=['<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+safeTitle+'</title><style>body{font:16px system-ui;max-width:42rem;margin:4rem auto;padding:0 1rem;color:#18232a}button{padding:.8rem 1rem;margin:.25rem;min-height:44px}output{font-size:3rem;display:block;margin:1rem 0}code{background:#eef1f4;padding:1px 4px;border-radius:3px}.engine-note{margin-top:2rem;font-size:.85rem;color:#47525b}</style></head><body><main><h1>'+safeTitle+'</h1><p>A new app built on the TouchCore event runtime.</p><output id="count" aria-live="polite">0</output><button id="increment">Increment</button><button id="decrement">Decrement</button><button id="undo" disabled>Undo</button><button id="redo" disabled>Redo</button><button id="export">Export event history</button><footer class="engine-note"><p>Same engine as <a href="../hero-trials/">Hero Trials</a> and <a href="../science-playground/">Science Lab</a>: <code>import {createEngine} from "../../core/engine.js"</code>.</p></footer></main><script type="module" src="./app.js"></script></body></html>',''].join('\n');
 await writeFile(join(target,'reducer.js'),reducer);
 await writeFile(join(target,'app.js'),app);
 await writeFile(join(target,'index.html'),html);
 await writeFile(join(target,'README.md'),'# '+cleanName+'\n\nA third app created by the TouchCore app generator, using the same core API as the two reference apps.\n\n- Domain reducer and validation live in reducer.js.\n- Shared history/replay engine lives in ../../core/engine.js, the same module imported by ../hero-trials/ and ../science-playground/.\n- No backend or external runtime dependency.\n\nFrom the package root run npm start and open /touchcore/apps/'+slug+'/. Then compare the sibling apps at /touchcore/apps/hero-trials/ and /touchcore/apps/science-playground/: one engine, three reducers.\n');
 await writeFile(join(target,'package.json'),JSON.stringify({name:slug,private:true,type:'module'},null,2)+'\n');
 await updateOfflineCache(root,slug);
 return {name:cleanName,slug,path:target,files:['index.html','app.js','reducer.js','README.md','package.json']};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const [name,slug]=process.argv.slice(2);try{const result=await createTouchCoreApp({name,slug});process.stdout.write(JSON.stringify(result,null,2)+'\n');}catch(error){process.stderr.write(error.message+'\n');process.exitCode=1;}}
