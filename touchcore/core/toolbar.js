import {load, save, download, toast} from '../../shared/common.js';
import {prefs} from './prefs.js';
import {createTrace, instrument} from './inspector.js';

export const trace = createTrace();

/** Optional DOM adapter. The event runtime itself has no browser dependency. */
export function attachReplayTools(engine, {key, host}) {
  const root=document.createElement('section');root.className='engine-tools';
  root.innerHTML='<div class="row"><button class="btn ghost" data-redo>Redo</button><button class="btn ghost" data-fork>Save branch point</button><button class="btn ghost" data-return disabled>Return to branch</button><label class="btn ghost">Import events<input aria-label="Import events file" data-import type="file" accept=".json,application/json" hidden></label><button class="btn ghost" data-trace>Inspect replay states</button></div><label class="row scrub"><span>History</span><input type="range" min="0" max="0" value="0" step="1" data-scrub aria-label="Scrub through your action history"><output data-scrub-out>0 of 0</output></label><p data-status class="muted" role="status"></p><pre data-states class="trace-preview" hidden></pre>';
  host.append(root);
  instrument(engine, trace, key.includes('hero') ? 'Hero Trials' : key.includes('science') ? 'Science Playground' : 'app');
  const shared=document.createElement('section');shared.className='engine-tools shared-prefs';
  shared.innerHTML='<h3 class="eyebrow">Shared interaction settings</h3><label class="row"><input type="checkbox" data-tap> <span>Tap mode: no dragging or swiping. Use taps, buttons and the keyboard.</span></label><label class="row"><input type="checkbox" data-inspect> <span>Show live interaction inspector</span></label><div data-inspector hidden><ol class="inspector-rows" aria-live="off"></ol><p class="muted" data-inspector-empty>Do something in the app. Each action appears here: input, action, handler, outcome.</p></div>';
  root.after(shared);
  const tap=shared.querySelector('[data-tap]'),insp=shared.querySelector('[data-inspect]'),box=shared.querySelector('[data-inspector]'),list=box.querySelector('ol'),empty=box.querySelector('[data-inspector-empty]');
  tap.checked=prefs.get('tapMode');
  tap.addEventListener('change',()=>prefs.set('tapMode',tap.checked));
  prefs.subscribe((name,value)=>{if(name==='tapMode'){tap.checked=value;document.body.dataset.tapMode=String(value);}});
  document.body.dataset.tapMode=String(prefs.get('tapMode'));
  insp.addEventListener('change',()=>{box.hidden=!insp.checked;});
  trace.subscribe(rows=>{empty.hidden=rows.length>0;list.replaceChildren(...rows.slice(-8).reverse().map(r=>{const li=document.createElement('li');li.textContent='#'+r.n+' · input: '+r.input+' → action: '+r.action+' → handler: '+r.handler+' → '+r.outcome;return li;}));});
  const saved=load(key,null);
  try{if(saved)engine.import(saved);}catch{toast('Invalid event checkpoint discarded.');}
  let branch=null;
  root.querySelector('[data-redo]').addEventListener('click',()=>{if(!engine.redo())toast('No action to redo.');});
  root.querySelector('[data-fork]').addEventListener('click',()=>{
    branch=engine.fork().export();root.querySelector('[data-return]').disabled=false;toast('Branch point saved. Explore a different path safely.');
  });
  root.querySelector('[data-return]').addEventListener('click',()=>{if(branch)engine.import(branch);});
  root.querySelector('[data-trace]').addEventListener('click',()=>{
    const box=root.querySelector('[data-states]');box.hidden=!box.hidden;box.textContent=JSON.stringify(engine.trace(),null,2);
  });
  root.querySelector('[data-import]').addEventListener('change',async e=>{
    try{const file=e.target.files[0];if(!file)return;if(file.size>500000)throw new Error('Maximum replay size is 500 KB.');engine.import(JSON.parse(await file.text()));toast('Event replay verified and restored.');}
    catch(error){toast('Import rejected: '+error.message);}finally{e.target.value='';}
  });
  const scrub=root.querySelector('[data-scrub]'),scrubOut=root.querySelector('[data-scrub-out]');
  scrub.addEventListener('input',()=>{try{engine.seek(Number(scrub.value));}catch(error){toast('Could not move: '+error.message);}});
  return engine.subscribe((state,count)=>{
    const pos=engine.position();scrub.max=String(pos.total);scrub.value=String(pos.step);scrub.disabled=pos.total===0;scrubOut.textContent=pos.step+' of '+pos.total;
    const stored=save(key,engine.export());root.querySelector('[data-status]').textContent=count+' actions · '+(stored?'checkpoint saved on this device':'storage unavailable; export your events');
    const box=root.querySelector('[data-states]');if(!box.hidden)box.textContent=JSON.stringify(engine.trace(),null,2);
  });
}
