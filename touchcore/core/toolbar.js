import {load, save, download, toast} from '../../shared/common.js';
import {prefs} from './prefs.js';
import {createTrace, instrument} from './inspector.js';
import {buildRegressionTest, regressionAppFor} from './regression-export.js';

export const trace = createTrace();

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

const objectTag = value => Object.prototype.toString.call(value);

/**
 * Structural equality for structured-cloneable state. JSON-like objects are
 * compared by key; built-ins that JSON would flatten (Date, Map, Set, RegExp,
 * binary views, wrappers) are compared by their actual value. The two WeakMaps
 * enforce a one-to-one object mapping, so cycles and aliasing are handled too.
 */
function sameValue(a, b, seen = new WeakMap(), reverse = new WeakMap()) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (seen.get(a) === b) return true;
  if (seen.has(a) || reverse.has(b)) return false;
  seen.set(a, b);
  reverse.set(b, a);
  const tag = objectTag(a);
  if (tag !== objectTag(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((value, index) => sameValue(value, b[index], seen, reverse));
  }
  if (tag === '[object Date]') return Object.is(a.getTime(), b.getTime());
  if (tag === '[object RegExp]') return a.source === b.source && a.flags === b.flags && a.lastIndex === b.lastIndex;
  if (tag === '[object Map]') {
    if (a.size !== b.size) return false;
    const aEntries = [...a.entries()], bEntries = [...b.entries()];
    return aEntries.every(([key, value], index) => sameValue(key, bEntries[index][0], seen, reverse) && sameValue(value, bEntries[index][1], seen, reverse));
  }
  if (tag === '[object Set]') {
    if (a.size !== b.size) return false;
    const aValues = [...a.values()], bValues = [...b.values()];
    return aValues.every((value, index) => sameValue(value, bValues[index], seen, reverse));
  }
  if (tag === '[object ArrayBuffer]' || tag === '[object SharedArrayBuffer]') {
    const aBytes = new Uint8Array(a), bBytes = new Uint8Array(b);
    if (aBytes.length !== bBytes.length) return false;
    return aBytes.every((byte, index) => byte === bBytes[index]);
  }
  if (tag === '[object DataView]') {
    if (a.byteLength !== b.byteLength) return false;
    const aBytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), bBytes = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    return aBytes.every((byte, index) => byte === bBytes[index]);
  }
  if (tag === '[object Number]' || tag === '[object String]' || tag === '[object Boolean]' || tag === '[object BigInt]') {
    return Object.is(a.valueOf(), b.valueOf());
  }
  if (tag === '[object Error]') return a.name === b.name && a.message === b.message;
  if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(a)) {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index++) if (!Object.is(a[index], b[index])) return false;
    return true;
  }
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every(key => hasOwn(b, key) && sameValue(a[key], b[key], seen, reverse));
}

function traceEntries(value, label) {
  if (!Array.isArray(value)) throw new TypeError(label + ' must be an array of trace entries.');
  return value.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || !('state' in entry)) throw new TypeError(label + ' entry ' + index + ' is invalid.');
    return {step: index, event: entry.event ?? null, state: entry.state};
  });
}

/** Human-readable action label used by the comparison view. */
export function describeTraceEvent(event) {
  if (!event || typeof event.type !== 'string') return 'No action';
  let payload = '';
  try {
    const json = JSON.stringify(event.payload ?? {});
    if (json && json !== '{}') payload = ' ' + json;
  } catch { /* circular payloads are summarised by type only */ }
  return event.type + payload;
}

function divergenceMessage(kind, step, saved, current) {
  if (kind === 'saved-ended') return 'Saved branch has no step ' + step + '; current has ' + describeTraceEvent(current.event) + '.';
  if (kind === 'current-ended') return 'Current trace has no step ' + step + '; saved branch has ' + describeTraceEvent(saved.event) + '.';
  if (step === 0) return 'Initial state differs between the saved branch and the current session.';
  if (kind === 'event') return 'Saved branch: ' + describeTraceEvent(saved.event) + '; current: ' + describeTraceEvent(current.event) + '.';
  return 'The same action (' + describeTraceEvent(current.event) + ') produced different states.';
}

/**
 * Align two engine.trace() arrays by step and find the first divergence.
 * Neither argument is mutated. Throws TypeError for malformed traces.
 */
export function compareTraces(savedTrace, currentTrace) {
  const saved = traceEntries(savedTrace, 'Saved branch trace');
  const current = traceEntries(currentTrace, 'Current trace');
  const steps = [];
  let firstDivergence = null;
  let commonSteps = 0;
  let stillAligned = true;
  const length = Math.max(saved.length, current.length);
  for (let index = 0; index < length; index++) {
    const savedEntry = saved[index] ?? null;
    const currentEntry = current[index] ?? null;
    const both = Boolean(savedEntry && currentEntry);
    const eventMatch = both && sameValue(savedEntry.event, currentEntry.event);
    const stateMatch = both && sameValue(savedEntry.state, currentEntry.state);
    const status = !savedEntry ? 'current-only' : !currentEntry ? 'saved-only' : eventMatch && stateMatch ? 'match' : 'diverged';
    const row = {step: index, saved: savedEntry, current: currentEntry, eventMatch, stateMatch, status};
    if (stillAligned && status === 'match') commonSteps++;
    else stillAligned = false;
    if (!firstDivergence && status !== 'match') {
      const kind = !savedEntry ? 'saved-ended' : !currentEntry ? 'current-ended' : !eventMatch ? 'event' : 'state';
      firstDivergence = {
        step: index,
        kind,
        saved: savedEntry,
        current: currentEntry,
        message: divergenceMessage(kind, index, savedEntry, currentEntry)
      };
    }
    steps.push(row);
  }
  return {
    identical: firstDivergence === null,
    savedSteps: Math.max(0, saved.length - 1),
    currentSteps: Math.max(0, current.length - 1),
    comparedSteps: length,
    commonSteps,
    firstDivergence,
    steps
  };
}

/** Replay a saved export in an isolated fork; never mutates the live engine. */
export function traceFromRecord(engine, record) {
  if (!engine || typeof engine.fork !== 'function') throw new TypeError('An engine with fork() is required.');
  if (!record || typeof record !== 'object') throw new TypeError('Saved branch is missing.');
  const scratch = engine.fork();
  scratch.import(record);
  return scratch.trace();
}

/** Compare a saved branch record with the engine's current committed trace. */
export function compareBranchToEngine(engine, record) {
  return compareTraces(traceFromRecord(engine, record), engine.trace());
}

/** Plain-language summary of a comparison, for a status region. */
export function comparisonSummary(result) {
  if (!result || !Array.isArray(result.steps)) throw new TypeError('A comparison result is required.');
  if (result.identical) {
    const actions = result.savedSteps;
    return 'No divergence: saved branch and current trace match for ' + actions + ' action' + (actions === 1 ? '' : 's') + ' (' + result.comparedSteps + ' aligned step' + (result.comparedSteps === 1 ? '' : 's') + ').';
  }
  const first = result.firstDivergence;
  return 'First divergence at step ' + first.step + '. ' + first.message + ' ' + result.commonSteps + ' leading aligned step' + (result.commonSteps === 1 ? '' : 's') + ' match.';
}

/** Row view-model for the accessible aligned-steps table. */
export function comparisonRows(result) {
  if (!result || !Array.isArray(result.steps)) throw new TypeError('A comparison result is required.');
  const first = result.firstDivergence;
  return result.steps.map(row => ({
    step: row.step,
    saved: row.saved ? (row.step === 0 ? 'Initial state' : describeTraceEvent(row.saved.event)) : 'Not present',
    current: row.current ? (row.step === 0 ? 'Initial state' : describeTraceEvent(row.current.event)) : 'Not present',
    state: !row.saved || !row.current ? 'Not comparable' : row.stateMatch ? 'Match' : 'Different',
    status: row.status,
    firstDivergence: Boolean(first && first.step === row.step)
  }));
}

function formatState(value) {
  try { return JSON.stringify(value, null, 2) ?? String(value); } catch { return String(value); }
}

/** Optional DOM adapter. The event runtime itself has no browser dependency. */
export function attachReplayTools(engine, {key, host}) {
  const root=document.createElement('section');root.className='engine-tools';
  root.innerHTML='<div class="row"><button class="btn ghost" data-redo>Redo</button><button class="btn ghost" data-fork>Save branch point</button><button class="btn ghost" data-return disabled>Return to branch</button><button class="btn ghost" data-compare disabled>Compare saved branch</button><label class="btn ghost">Import events<input aria-label="Import events file" data-import type="file" accept=".json,application/json" hidden></label><button class="btn ghost" data-trace>Inspect replay states</button></div><label class="row scrub"><span>History</span><input type="range" min="0" max="0" value="0" step="1" data-scrub aria-label="Scrub through your action history"><output data-scrub-out>0 of 0</output></label><p data-status class="muted" role="status"></p><section class="branch-compare" data-compare-panel aria-label="Saved branch comparison" tabindex="-1" hidden><div class="between"><h3 class="eyebrow">Saved branch comparison</h3><button class="btn ghost" data-compare-close type="button">Close</button></div><p class="muted" data-compare-summary role="status" aria-live="polite"></p><div class="row branch-compare-actions"><button class="btn ghost" data-compare-jump type="button" disabled>Go to first divergence</button></div><div data-compare-detail hidden><div class="branch-state"><div><h4 class="eyebrow">Saved branch state</h4><pre data-compare-saved-state></pre></div><div><h4 class="eyebrow">Current state</h4><pre data-compare-current-state></pre></div></div></div><div class="comparison" data-compare-table></div></section><details class="regression-tools" data-regression><summary>Export runnable regression</summary><div class="row"><label>Assertion step <input data-regression-step type="number" min="0" step="1" value="0"></label><button class="btn ghost" data-regression-capture type="button">Capture step</button><button class="btn ghost" data-regression-export type="button" disabled>Export Node test</button></div><p class="muted" data-regression-status role="status"></p><pre class="trace-preview" data-regression-preview hidden></pre></details><pre data-states class="trace-preview" hidden></pre>';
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
  let branch=null,branchStep=0,compareOpen=false,lastComparison=null;
  const compareButton=root.querySelector('[data-compare]'),comparePanel=root.querySelector('[data-compare-panel]'),compareSummary=root.querySelector('[data-compare-summary]'),compareTable=root.querySelector('[data-compare-table]'),compareJump=root.querySelector('[data-compare-jump]'),compareDetail=root.querySelector('[data-compare-detail]'),compareSavedState=root.querySelector('[data-compare-saved-state]'),compareCurrentState=root.querySelector('[data-compare-current-state]');
  const renderComparisonTable=result=>{
    const table=document.createElement('table'),caption=document.createElement('caption'),thead=document.createElement('thead'),headRow=document.createElement('tr'),tbody=document.createElement('tbody');
    caption.textContent='Aligned deterministic trace steps. Saved branch and current session side by side.';
    for(const label of ['Step','Saved branch','Current session','State']){const th=document.createElement('th');th.setAttribute('scope','col');th.textContent=label;headRow.append(th);}
    thead.append(headRow);
    for(const row of comparisonRows(result)){
      const tr=document.createElement('tr');
      if(row.firstDivergence){tr.className='branch-diverged';tr.setAttribute('aria-current','step');}
      for(const value of [String(row.step),row.saved,row.current,row.state]){const td=document.createElement('td');td.textContent=value;tr.append(td);}
      tbody.append(tr);
    }
    table.append(caption,thead,tbody);
    return table;
  };
  const renderComparison=()=>{
    if(!branch){compareSummary.textContent='No branch point saved. Choose “Save branch point” first.';compareTable.replaceChildren();compareDetail.hidden=true;compareJump.disabled=true;lastComparison=null;return;}
    let result;
    try{result=compareBranchToEngine(engine,branch);}
    catch(error){
      compareSummary.textContent='Saved branch is stale or invalid for this session: '+error.message+' Save a new branch point to compare again.';
      compareTable.replaceChildren();compareDetail.hidden=true;compareJump.disabled=true;lastComparison=null;return;
    }
    lastComparison=result;
    compareSummary.textContent=comparisonSummary(result)+' Branch saved at step '+branchStep+'.';
    compareJump.disabled=!(result.firstDivergence&&result.firstDivergence.step<=engine.position().step);
    compareTable.replaceChildren(renderComparisonTable(result));
    const first=result.firstDivergence;
    if(first){
      compareDetail.hidden=false;
      compareSavedState.textContent=first.saved?formatState(first.saved.state):'No saved-branch step '+first.step+'.';
      compareCurrentState.textContent=first.current?formatState(first.current.state):'No current step '+first.step+'.';
    }else{
      compareDetail.hidden=true;compareSavedState.textContent='';compareCurrentState.textContent='';
    }
  };
  const closeComparison=()=>{compareOpen=false;comparePanel.hidden=true;compareButton.focus();};
  compareButton.addEventListener('click',()=>{
    if(!branch){toast('Save a branch point first.');return;}
    compareOpen=true;comparePanel.hidden=false;renderComparison();comparePanel.focus();
  });
  root.querySelector('[data-compare-close]').addEventListener('click',closeComparison);
  comparePanel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closeComparison();}});
  compareJump.addEventListener('click',()=>{
    const first=lastComparison?.firstDivergence;if(!first)return;
    try{const moved=engine.seek(first.step);toast(moved?'Moved to step '+first.step+'.':'Already at step '+first.step+'.');}
    catch(error){toast('Could not move: '+error.message);}
  });
  const regressionBox=root.querySelector('[data-regression]'),regressionStep=root.querySelector('[data-regression-step]'),regressionCapture=root.querySelector('[data-regression-capture]'),regressionExport=root.querySelector('[data-regression-export]'),regressionStatus=root.querySelector('[data-regression-status]'),regressionPreview=root.querySelector('[data-regression-preview]');
  const regressionApp=regressionAppFor(key);
  let regression=null;
  if(!regressionApp)regressionBox.hidden=true;
  regressionCapture.addEventListener('click',()=>{
    const step=Number(regressionStep.value),total=engine.position().total;
    if(!Number.isInteger(step)||step<0||step>total){regressionStatus.textContent='Choose a whole-number step from 0 to '+total+'.';return;}
    try{
      engine.seek(step);
      regression={app:regressionApp,step,events:engine.getEvents(),trace:engine.trace(),state:engine.getState()};
      regressionExport.disabled=!regressionApp;
      regressionStatus.textContent='Assertion captured at step '+step+' of '+total+'. Export writes a runnable Node test for the real reducer.';
      regressionPreview.hidden=false;regressionPreview.textContent=JSON.stringify(regression.state,null,2);
    }catch(error){regressionStatus.textContent='Could not capture that step: '+error.message;}
  });
  regressionExport.addEventListener('click',()=>{
    if(!regression){regressionStatus.textContent='Capture an assertion step first.';return;}
    try{
      const source=buildRegressionTest(regression);
      download('touchcore-'+regression.app+'-regression.test.mjs',source,'text/javascript');
      regressionStatus.textContent='Runnable test exported. Save it in tests/ and run node --test tests/touchcore-'+regression.app+'-regression.test.mjs.';
    }catch(error){regressionStatus.textContent='Export failed: '+error.message;}
  });
  root.querySelector('[data-redo]').addEventListener('click',()=>{if(!engine.redo())toast('No action to redo.');});
  root.querySelector('[data-fork]').addEventListener('click',()=>{
    branch=engine.fork().export();branchStep=engine.position().step;root.querySelector('[data-return]').disabled=false;compareButton.disabled=false;
    if(compareOpen)renderComparison();
    toast('Branch point saved. Explore a different path safely.');
  });
  root.querySelector('[data-return]').addEventListener('click',()=>{
    if(!branch)return;
    try{engine.import(branch);toast('Returned to saved branch.');}
    catch(error){
      branch=null;compareButton.disabled=true;root.querySelector('[data-return]').disabled=true;
      if(compareOpen)renderComparison();
      toast('Saved branch is no longer compatible and was discarded.');
    }
  });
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
    regressionStep.max=String(pos.total);if(document.activeElement!==regressionStep)regressionStep.value=String(pos.step);
    const stored=save(key,engine.export());root.querySelector('[data-status]').textContent=count+' actions · '+(stored?'checkpoint saved on this device':'storage unavailable; export your events');
    const box=root.querySelector('[data-states]');if(!box.hidden)box.textContent=JSON.stringify(engine.trace(),null,2);
    if(compareOpen)renderComparison();
  });
}
