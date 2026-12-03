import {load, save, download, toast} from '../../shared/common.js';
import {prefs} from './prefs.js';
import {createTrace, instrument} from './inspector.js';
import {buildRegressionTest, captureRegressionStep, regressionAppFor} from './regression-export.js';
import {createReplay, createReplayFromRecord, previewReplay, applyReplay, replayAppFor, replayAppLabel} from './replay-migrations.js';
import {sameValue} from './state-equality.js';
import {parseScenarioPack, runScenarioCase, MAX_PACK_BYTES, buildScenarioBlueprint, buildRegressionReport, validateScenarioPack, formatDiffValue, firstScalarEditTarget, scalarInputValue, parseScalarInput, buildEditedScenarioPack, runEditedScenario} from './scenario-packs.js';
import {getMidnightDrillPack, midnightDrillJson, getMidnightDrillSamplePack, SAMPLE_LABEL} from '../midnight-drill-pack.js';

export const trace = createTrace();

/** One durable branch slot per app checkpoint key. */
export const branchStorageKey = key => String(key) + '.branch';

/** True when the saved branch is exactly the live committed event list. */
export function savedBranchMatchesLive(engine, record) {
  if (!engine || !record || !Array.isArray(record.events)) return false;
  return sameValue(record.events, engine.getEvents());
}

/**
 * Validate a saved branch in an isolated fork. The live engine is never
 * imported into, seeked, or otherwise changed by this check.
 */
export function validateSavedBranch(engine, saved) {
  if (!saved || saved.version !== 1 || !Number.isInteger(saved.step) || saved.step < 0 || !saved.record || !Array.isArray(saved.record.events)) {
    return {ok: false, error: 'Saved branch data is incomplete or has an unsupported version.'};
  }
  if (saved.record.events.length !== saved.step) {
    return {ok: false, error: 'Saved branch step does not match its event count.'};
  }
  try {
    const scratch = engine.fork();
    scratch.import(saved.record);
    if (scratch.getEvents().length !== saved.step) return {ok: false, error: 'Saved branch step is inconsistent with its replay.'};
    return {ok: true, branch: saved.record, step: saved.step, state: scratch.getState()};
  } catch (error) {
    return {ok: false, error: error.message || 'Saved branch is not compatible with this app.'};
  }
}

/** Read and validate a branch without touching live state. */
export function readSavedBranch(engine, storage, key) {
  let raw;
  try { raw = storage?.getItem(branchStorageKey(key)); } catch { return {ok: false, error: 'Could not read the saved branch from this device.'}; }
  if (raw === null || raw === undefined) return {ok: true, branch: null, step: 0};
  let saved;
  try { saved = JSON.parse(raw); } catch { return {ok: false, error: 'Saved branch is not valid JSON.'}; }
  return validateSavedBranch(engine, saved);
}

/** Write a branch atomically. A throwing storage leaves the prior value intact. */
export function writeSavedBranch(storage, key, saved) {
  let text;
  try { text = JSON.stringify(saved); } catch { return {ok: false, error: 'Could not serialize the saved branch.'}; }
  try {
    if (!storage) throw new Error('Storage unavailable');
    storage.setItem(branchStorageKey(key), text);
    return {ok: true};
  } catch (error) {
    return {ok: false, error: error.message || 'Storage unavailable'};
  }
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

/** Readable label for common app actions; unfamiliar events keep the generic trace format. */
export function describeAction(event) {
  if (!event || typeof event.type !== 'string') return describeTraceEvent(event);
  const payload = event.payload && typeof event.payload === 'object' ? event.payload : {};
  if (event.type === 'MOVE' && typeof payload.direction === 'string') return 'Move ' + payload.direction;
  if (event.type === 'NUDGE' && typeof payload.value === 'number' && Number.isFinite(payload.value) && payload.value !== 0) {
    return payload.value < 0 ? 'Nudge nearer' : 'Nudge farther';
  }
  return describeTraceEvent(event);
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

/**
 * Compare two recorded input paths from the same baseline. Events are the
 * semantic engine events, not DOM events, so keyboard/click/touch can be
 * compared without treating different input APIs as different intent.
 */
export function compareParitySessions(reference, candidate) {
  if (!reference || !candidate || !Array.isArray(reference.events) || !Array.isArray(candidate.events)) throw new TypeError('Two recorded parity sessions are required.');
  if (!sameValue(reference.baselineState, candidate.baselineState)) {
    return {match: false, firstMismatch: {kind: 'baseline', message: 'The starting states differ, so these recordings are not comparable.'}};
  }
  const length = Math.max(reference.events.length, candidate.events.length);
  for (let index = 0; index < length; index++) {
    const ref = reference.events[index] ?? null;
    const cand = candidate.events[index] ?? null;
    if (!ref || !cand) {
      const present = ref || cand;
      const presentLabel = ref ? reference.label : candidate.label;
      const missingLabel = ref ? candidate.label : reference.label;
      return {match: false, firstMismatch: {kind: 'missing', index, referenceEvent: ref, candidateEvent: cand, message: 'Event ' + (index + 1) + ': ' + presentLabel + ' emitted ' + describeTraceEvent(present) + '; ' + missingLabel + ' emitted no event.'}};
    }
    if (!sameValue(ref, cand)) {
      return {match: false, firstMismatch: {kind: 'event', index, referenceEvent: ref, candidateEvent: cand, message: 'Event ' + (index + 1) + ': ' + reference.label + ' emitted ' + describeTraceEvent(ref) + '; ' + candidate.label + ' emitted ' + describeTraceEvent(cand) + '.'}};
    }
  }
  if (!sameValue(reference.finalState, candidate.finalState)) {
    return {match: false, firstMismatch: {kind: 'state', index: length, message: 'Semantic events match (' + length + '), but final state differs.'}};
  }
  return {match: true, firstMismatch: null, eventCount: length};
}

/** Plain-language parity outcome for a status region. */
export function paritySummary(result) {
  if (!result || typeof result.match !== 'boolean') throw new TypeError('A parity comparison result is required.');
  if (!result.match) return result.firstMismatch.message;
  return 'Semantic events and final state match (' + result.eventCount + ' event' + (result.eventCount === 1 ? '' : 's') + ').';
}

function formatState(value) {
  try { return JSON.stringify(value, null, 2) ?? String(value); } catch { return String(value); }
}

/** Top-level state fields that differ between two snapshots. */
export function changedFields(previous, current) {
  if (previous === undefined || current === undefined) return [];
  const before = previous !== null && typeof previous === 'object' ? previous : {};
  const after = current !== null && typeof current === 'object' ? current : {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changes = [];
  for (const field of keys) {
    if (!sameValue(before[field], after[field])) changes.push({field, from: before[field], to: after[field]});
  }
  return changes;
}

/** Read-only view of one trace entry: action and top-level state changes. */
export function snapshotAt(trace, index) {
  if (!Array.isArray(trace) || trace.length === 0) throw new TypeError('A non-empty trace is required.');
  if (!Number.isInteger(index) || index < 0 || index >= trace.length) throw new RangeError('Snapshot step is outside the trace.');
  const entry = trace[index];
  return {
    step: index,
    event: entry.event ?? null,
    state: entry.state,
    changes: index === 0 ? [] : changedFields(trace[index - 1].state, entry.state)
  };
}

/** Restore exactly the selected replay prefix into an isolated fork of the real engine. */
export function forkAtSnapshot(engine, trace, index) {
  if (!engine || typeof engine.fork !== 'function') throw new TypeError('A replay engine is required.');
  if (!Array.isArray(trace) || trace.length === 0) throw new TypeError('A non-empty trace is required.');
  if (!Number.isInteger(index) || index < 0 || index >= trace.length) throw new RangeError('Snapshot step is outside the trace.');
  const fork = engine.fork();
  fork.import({
    schema: 'touchcore-events-v1',
    initialState: engine.export().initialState,
    events: trace.slice(1, index + 1).map(entry => entry.event)
  });
  return fork;
}

/** Try one alternate action from a snapshot on an isolated fork. The live engine is never changed. */
export function whatIfFromSnapshot(engine, trace, index, action) {
  const snapshot = snapshotAt(trace, index);
  if (!action || !action.event || typeof action.event.type !== 'string') throw new TypeError('A valid alternate action is required.');
  const fork = forkAtSnapshot(engine, trace, index);
  const recordedNext = index + 1 < trace.length ? (trace[index + 1].event ?? null) : null;
  let accepted = false, blocked = false, error = null;
  try { accepted = fork.dispatch(action.event.type, action.event.payload); }
  catch (failure) { blocked = true; error = failure.message || 'Action failed.'; }
  if (!accepted) blocked = true;
  const state = fork.getState();
  return {
    label: typeof action.label === 'string' && action.label ? action.label : describeAction(action.event),
    accepted,
    blocked,
    error,
    recordedNext,
    state,
    changes: accepted ? changedFields(snapshot.state, state) : []
  };
}

/** Optional DOM adapter. The event runtime itself has no browser dependency. */
export function attachReplayTools(engine, {key, host, scenario = null, actions = []}) {
  const root=document.createElement('section');root.className='engine-tools';
  root.innerHTML='<div class="row"><button class="btn ghost" data-redo>Redo</button><button class="btn ghost" data-fork>Save branch point</button><button class="btn ghost" data-return disabled>Return to branch</button><button class="btn ghost" data-compare disabled>Compare saved branch</button><label class="btn ghost">Preview replay<input aria-label="Import events file" data-import type="file" accept=".json,application/json" hidden></label><button class="btn ghost" data-trace aria-expanded="false" aria-controls="replay-theater">Inspect replay states</button></div><section class="replay-theater" id="replay-theater" data-theater aria-label="Replay snapshot inspector" hidden><div class="row"><label>Snapshot <select data-theater-source aria-label="Replay snapshot source"><option value="live">Live route</option><option value="branch">Saved branch</option></select></label><button class="btn ghost" data-theater-back type="button">← Step</button><button class="btn ghost" data-theater-forward type="button">Step →</button></div><label class="row theater-scrub"><span>Step</span><input type="range" min="0" max="0" value="0" step="1" data-theater-range aria-label="Replay snapshot step"><output data-theater-position>0 of 0</output></label><p class="muted" data-theater-action role="status"></p><ul class="theater-changes" data-theater-changes></ul><div class="what-if" data-what-if hidden><div class="eyebrow">What if · one alternate action</div><div class="row" role="group" aria-label="Try one alternate action" data-what-if-actions></div><p class="muted" data-what-if-recorded role="status"></p><div data-what-if-result hidden><p class="muted" data-what-if-summary role="status"></p><ul class="theater-changes" data-what-if-changes></ul></div></div><div class="row"><button class="btn ghost" type="button" data-blueprint>Download scenario blueprint</button></div><p class="muted" data-blueprint-note>Daedalus workshop: the useful invention is a blueprint someone else can reproduce. This file includes recorded inputs and state, so share it intentionally.</p><p class="muted" data-blueprint-status role="status"></p><details class="theater-raw" open><summary>Raw snapshot</summary><pre class="trace-preview" data-theater-snapshot></pre></details><p class="muted" data-theater-note></p></section><p class="muted" data-branch-status role="status" aria-live="polite"></p><label class="row scrub"><span>History</span><input type="range" min="0" max="0" value="0" step="1" data-scrub aria-label="Scrub through your action history"><output data-scrub-out>0 of 0</output></label><p data-status class="muted" role="status"></p><section class="branch-compare" data-compare-panel aria-label="Saved branch comparison" tabindex="-1" hidden><div class="between"><h3 class="eyebrow">Saved branch comparison</h3><button class="btn ghost" data-compare-close type="button">Close</button></div><p class="muted" data-compare-summary role="status" aria-live="polite"></p><div class="row branch-compare-actions"><button class="btn ghost" data-compare-jump type="button" disabled>Go to first divergence</button></div><div data-compare-detail hidden><div class="branch-state"><div><h4 class="eyebrow">Saved branch state</h4><pre data-compare-saved-state></pre></div><div><h4 class="eyebrow">Current state</h4><pre data-compare-current-state></pre></div></div></div><div class="comparison" data-compare-table></div></section><details class="regression-tools" data-regression><summary>Export runnable regression</summary><div class="row"><label>Assertion step <input data-regression-step type="number" min="0" step="1" value="0"></label><button class="btn ghost" data-regression-capture type="button">Capture step</button><button class="btn ghost" data-regression-export type="button" disabled>Export Node test</button></div><p class="muted" data-regression-status role="status"></p><pre class="trace-preview" data-regression-preview hidden></pre></details><details class="parity-lab" data-parity><summary>Input parity lab</summary><p class="muted" data-parity-help></p><div class="row"><button class="btn ghost" data-parity-baseline type="button">Use current state as baseline</button><button class="btn ghost" data-parity-clear type="button">Clear recordings</button></div><div class="row" role="group" aria-label="Record equivalent input path"><button class="btn ghost" data-parity-record="keyboard" type="button">Record keyboard</button><button class="btn ghost" data-parity-record="pointer" type="button">Record click/tap</button><button class="btn ghost" data-parity-record="touch-physical" type="button">Record touch (physical)</button><button class="btn ghost" data-parity-record="touch-emulated" type="button">Record touch (emulated)</button><button class="btn ghost" data-parity-stop type="button" disabled>Stop</button></div><p class="muted" data-parity-status role="status"></p><p class="muted">Touch note: browsers cannot prove physical touch. Use the physical label only on real touch hardware; label DevTools, CDP or synthetic touch as emulated.</p><div class="comparison" data-parity-table></div></details><details class="replay-tools" data-replay tabindex="-1"><summary>Versioned replay</summary><div class="row"><button class="btn ghost" data-replay-export type="button">Export versioned replay</button><button class="btn ghost" data-replay-branch-export type="button" disabled>Export saved branch</button><button class="btn ghost" data-replay-apply type="button" disabled>Apply preview</button><button class="btn ghost" data-replay-cancel type="button" disabled>Cancel</button></div><p class="muted" data-replay-status role="status">No replay selected. Choose “Preview replay” to inspect a legacy or versioned replay before applying it.</p><div data-replay-preview hidden><p class="muted" data-replay-summary></p><pre class="trace-preview" data-replay-state></pre></div></details><details class="midnight-drill" data-drill><summary id="midnight-drill" tabindex="-1">Midnight Drill</summary><p class="muted" data-drill-intro>One portable scenario pack, two apps. Run the built-in crypt ward and probe calibration cases, or open the same JSON file in either app. Run failing sample shows a real field-level failure report with no file needed.</p><div class="row"><button class="btn ghost" data-drill-run type="button">Run built-in pack</button><button class="btn ghost" data-drill-download type="button">Download pack</button><button class="btn ghost" data-drill-sample type="button">Run failing sample</button><button class="btn ghost" data-drill-demo type="button">Run deliberate mismatch demo</button><label class="btn ghost">Open scenario pack<input aria-label="Open scenario pack file" data-drill-file type="file" accept=".json,application/json" hidden></label></div><p class="muted" data-drill-status role="status">Built-in pack ready. No setup needed.</p><div data-drill-result hidden><h4 data-drill-title></h4><p class="muted" data-drill-backstory></p><p data-drill-verdict></p><div class="drill-states" data-drill-states hidden><div><h5 class="eyebrow">Expected</h5><pre data-drill-expected></pre></div><div><h5 class="eyebrow">Actual</h5><pre data-drill-actual></pre></div></div><section class="drill-report" data-drill-report aria-labelledby="drill-report-title" hidden><h5 class="eyebrow" id="drill-report-title" tabindex="-1">Regression report</h5><p data-drill-report-summary></p><div class="drill-diff" data-drill-diff role="region" aria-label="Field differences" tabindex="0"><table><caption data-drill-diff-caption></caption><thead><tr><th scope="col">Field</th><th scope="col">Expected</th><th scope="col">Actual</th></tr></thead><tbody data-drill-diff-rows></tbody></table></div><p class="muted" data-drill-report-note></p><p class="drill-citation">Small reproducible regression, after <a href="https://doi.org/10.1109/32.988498" rel="noopener noreferrer" target="_blank">Zeller–Hildebrandt</a>. This is a one-field expectation edit, not full delta debugging.</p><div class="row"><button class="btn ghost" data-drill-report-export type="button" disabled>Export failing scenario</button><button class="btn ghost" data-drill-edit type="button" hidden>Edit expectation</button></div><p class="muted" data-drill-report-status role="status"></p><section class="drill-edit" data-drill-edit-panel aria-labelledby="drill-edit-title" hidden><h6 class="eyebrow" id="drill-edit-title" tabindex="-1">Edit expectation</h6><p class="muted" id="drill-edit-help">Change the first scalar expectation in an explicit cloned pack. The original pack, its failing prefix, this report and your live game stay unchanged.</p><div class="drill-edit-values"><div><span class="eyebrow">Field</span><code data-drill-edit-field></code></div><div><span class="eyebrow">Original</span><code data-drill-edit-original></code></div><div><span class="eyebrow">Actual</span><code data-drill-edit-actual></code></div></div><label class="drill-edit-label" for="drill-edit-input">Expected value <span data-drill-edit-type></span></label><input class="input" id="drill-edit-input" data-drill-edit-input type="text" autocomplete="off" spellcheck="false" aria-describedby="drill-edit-help drill-edit-feedback"><p class="drill-edit-feedback" data-drill-edit-feedback id="drill-edit-feedback" role="status" aria-live="polite"></p><div class="row drill-edit-actions"><button class="btn ghost" data-drill-use-actual type="button">Use actual</button><button class="btn" data-drill-rerun type="button" disabled>Rerun</button><button class="btn ghost" data-drill-cancel-edit type="button">Cancel</button><button class="btn ghost" data-drill-export-edited type="button" disabled>Export edited pack</button></div><p class="muted" data-drill-edit-status role="status" aria-live="polite"></p></section><p class="muted" data-drill-live></p></div></details>';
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
  let branch=null,branchStep=0,compareOpen=false,lastComparison=null,suppressCheckpointSave=false;
  const compareButton=root.querySelector('[data-compare]'),comparePanel=root.querySelector('[data-compare-panel]'),compareSummary=root.querySelector('[data-compare-summary]'),compareTable=root.querySelector('[data-compare-table]'),compareJump=root.querySelector('[data-compare-jump]'),compareDetail=root.querySelector('[data-compare-detail]'),compareSavedState=root.querySelector('[data-compare-saved-state]'),compareCurrentState=root.querySelector('[data-compare-current-state]');
  const branchStatus=root.querySelector('[data-branch-status]');
  const setBranchStatus=message=>{branchStatus.textContent=message;};
  const branchStorage=typeof localStorage==='undefined'?null:localStorage;
  const restoredBranch=readSavedBranch(engine,branchStorage,key);
  if(restoredBranch.ok&&restoredBranch.branch){
    branch=restoredBranch.branch;branchStep=restoredBranch.step;
    root.querySelector('[data-return]').disabled=false;compareButton.disabled=false;root.querySelector('[data-replay-branch-export]').disabled=false;
    setBranchStatus('Saved branch restored from this device (step '+branchStep+').');
  }else if(!restoredBranch.ok){
    setBranchStatus('Saved branch on this device is invalid and was ignored: '+restoredBranch.error+' Your live session is unchanged.');
  }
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
      regression=captureRegressionStep(engine,{app:regressionApp,step});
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
  const parityBox=root.querySelector('[data-parity]'),parityHelp=root.querySelector('[data-parity-help]'),parityStatus=root.querySelector('[data-parity-status]'),parityTable=root.querySelector('[data-parity-table]'),parityStop=root.querySelector('[data-parity-stop]'),parityBaselineButton=root.querySelector('[data-parity-baseline]'),parityClear=root.querySelector('[data-parity-clear]');
  const parityRecordButtons=[...root.querySelectorAll('[data-parity-record]')];
  const parityLabels={keyboard:'Keyboard',pointer:'Click/tap','touch-physical':'Touch (physical)','touch-emulated':'Touch (emulated)'};
  let parityBaseline=null,parityRecording=null;
  const paritySessions=new Map();
  parityHelp.textContent=key.includes('hero')?'Record the same action with each path: ArrowRight, the → button, and a rightward board swipe. Each run restarts from the baseline.':key.includes('science')?'Probe ArrowRight and the Farther button both emit NUDGE +0.5. A probe drag emits SET_DISTANCE; compare it with a track click at the same position, not with NUDGE.':'Record the same semantic action with each input path. Each run restarts from the baseline.';
  const setParityRecordingButtons=disabled=>{for(const button of parityRecordButtons)button.disabled=disabled;};
  const renderParity=(note='')=>{
    const sessions=[...paritySessions.values()];
    if(!sessions.length){
      parityTable.replaceChildren();
      parityStatus.textContent=note||(parityBaseline?'Baseline set. Record an input path.':'Set a baseline, then record the same action with each input path.');
      return;
    }
    const reference=sessions[0];
    const rows=sessions.map(session=>({session,result:compareParitySessions(reference,session)}));
    const table=document.createElement('table'),caption=document.createElement('caption'),thead=document.createElement('thead'),headRow=document.createElement('tr'),tbody=document.createElement('tbody');
    caption.textContent='Input parity results. '+reference.label+' is the reference.';
    for(const label of ['Input path','Semantic events','Final state','Result']){const th=document.createElement('th');th.setAttribute('scope','col');th.textContent=label;headRow.append(th);}
    thead.append(headRow);
    rows.forEach(({session,result},index)=>{
      const tr=document.createElement('tr');
      if(index>0&&!result.match){tr.className='parity-mismatch';tr.setAttribute('aria-current','step');}
      const labelCell=document.createElement('td');labelCell.textContent=session.label;tr.append(labelCell);
      const eventsCell=document.createElement('td');eventsCell.textContent=session.events.length?session.events.map(describeTraceEvent).join(' → '):'No semantic events';tr.append(eventsCell);
      const stateCell=document.createElement('td');
      const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');
      summary.textContent='View state';pre.textContent=formatState(session.finalState);details.append(summary,pre);stateCell.append(details);tr.append(stateCell);
      const resultCell=document.createElement('td');
      resultCell.textContent=index===0?'Reference':result.match?'Match':result.firstMismatch.kind==='state'?'State mismatch':'Mismatch at event '+(result.firstMismatch.index+1);
      tr.append(resultCell);tbody.append(tr);
    });
    table.append(caption,thead,tbody);parityTable.replaceChildren(table);
    if(note)parityStatus.textContent=note;
    else if(sessions.length<2)parityStatus.textContent=reference.label+' recorded. Record another input path to compare.';
    else{
      const mismatch=rows.slice(1).find(row=>!row.result.match);
      parityStatus.textContent=mismatch?mismatch.session.label+': '+paritySummary(mismatch.result):'All '+sessions.length+' input paths match '+reference.label+': semantic events and final state agree.';
    }
  };
  parityBaselineButton.addEventListener('click',()=>{
    parityBaseline=engine.export();paritySessions.clear();parityRecording=null;parityStop.disabled=true;setParityRecordingButtons(false);
    renderParity('Baseline set at step '+engine.position().step+'. Record an input path.');
  });
  parityClear.addEventListener('click',()=>{
    paritySessions.clear();parityRecording=null;parityStop.disabled=true;setParityRecordingButtons(false);
    renderParity('Recordings cleared. Baseline kept.');
  });
  for(const button of parityRecordButtons)button.addEventListener('click',()=>{
    if(parityRecording)return;
    const modality=button.dataset.parityRecord;
    try{
      if(!parityBaseline){parityBaseline=engine.export();paritySessions.clear();}
      else engine.import(parityBaseline);
    }catch(error){parityStatus.textContent='Baseline is no longer compatible: '+error.message;return;}
    parityRecording={modality,label:parityLabels[modality],startIndex:engine.getEvents().length,baselineState:engine.getState()};
    parityStop.disabled=false;setParityRecordingButtons(true);
    parityStatus.textContent='Recording '+parityRecording.label+'. Perform one equivalent action in the app, then Stop.';
  });
  parityStop.addEventListener('click',()=>{
    if(!parityRecording)return;
    const events=engine.getEvents().slice(parityRecording.startIndex);
    const session={modality:parityRecording.modality,label:parityRecording.label,baselineState:parityRecording.baselineState,events,finalState:engine.getState()};
    paritySessions.set(parityRecording.modality,session);
    const label=parityRecording.label;
    parityRecording=null;parityStop.disabled=true;setParityRecordingButtons(false);
    renderParity(events.length?'':label+' recorded no semantic events. Perform an app action while recording.');
  });
  const drillBox=root.querySelector('[data-drill]'),drillStatus=root.querySelector('[data-drill-status]'),drillResult=root.querySelector('[data-drill-result]'),drillTitle=root.querySelector('[data-drill-title]'),drillBackstory=root.querySelector('[data-drill-backstory]'),drillVerdict=root.querySelector('[data-drill-verdict]'),drillStates=root.querySelector('[data-drill-states]'),drillExpected=root.querySelector('[data-drill-expected]'),drillActual=root.querySelector('[data-drill-actual]'),drillLive=root.querySelector('[data-drill-live]'),drillFile=root.querySelector('[data-drill-file]');
  const drillAdapter=scenario&&typeof scenario.id==='string'?scenario:null;
  if(!drillAdapter)drillBox.hidden=true;
  const showDrillResult=(result,label='')=>{
    drillResult.hidden=false;
    drillTitle.textContent=result.title||'Midnight Drill';
    drillBackstory.textContent=result.backstory||'';
    const message=result.message||result.error||'Drill failed.';
    drillVerdict.textContent=(label?label+' ':'')+message;
    if(result.status==='mismatch'&&result.firstMismatch){
      drillStates.hidden=false;
      drillExpected.textContent=formatState(result.firstMismatch.expected);
      drillActual.textContent=formatState(result.firstMismatch.actual);
    }else{
      drillStates.hidden=true;drillExpected.textContent='';drillActual.textContent='';
    }
    drillLive.textContent=result.liveNote||'';
    drillStatus.textContent=result.status==='success'?'Drill passed: actual states match.':result.status==='mismatch'?'Drill found a mismatch at step '+result.firstMismatch.step+'.':'Drill could not run.';
  };
  const reportBox=root.querySelector('[data-drill-report]'),reportSummary=root.querySelector('[data-drill-report-summary]'),reportCaption=root.querySelector('[data-drill-diff-caption]'),reportRows=root.querySelector('[data-drill-diff-rows]'),reportNote=root.querySelector('[data-drill-report-note]'),reportExport=root.querySelector('[data-drill-report-export]'),reportStatus=root.querySelector('[data-drill-report-status]');
  const editButton=root.querySelector('[data-drill-edit]'),editPanel=root.querySelector('[data-drill-edit-panel]'),editHeading=root.querySelector('#drill-edit-title'),editField=root.querySelector('[data-drill-edit-field]'),editOriginal=root.querySelector('[data-drill-edit-original]'),editActual=root.querySelector('[data-drill-edit-actual]'),editType=root.querySelector('[data-drill-edit-type]'),editInput=root.querySelector('[data-drill-edit-input]'),editFeedback=root.querySelector('[data-drill-edit-feedback]'),editStatus=root.querySelector('[data-drill-edit-status]'),editUseActual=root.querySelector('[data-drill-use-actual]'),editRerun=root.querySelector('[data-drill-rerun]'),editCancel=root.querySelector('[data-drill-cancel-edit]'),editExport=root.querySelector('[data-drill-export-edited]');
  const diffKindLabel={missing:'missing in actual',unexpected:'not expected',type:'type differs',changed:''};
  let drillReport=null,drillTicket=0,drillCurrent=null,drillEdit=null;
  const resetDrillEdit=({focus=false}={})=>{
    drillEdit=null;editPanel.hidden=true;editButton.hidden=true;editButton.setAttribute('aria-expanded','false');
    editInput.value='';editInput.removeAttribute('aria-invalid');editInput.removeAttribute('inputmode');
    editField.textContent='';editOriginal.textContent='';editActual.textContent='';editType.textContent='';
    editFeedback.textContent='';editFeedback.dataset.invalid='false';editStatus.textContent='';
    editUseActual.disabled=true;editRerun.disabled=true;editExport.disabled=true;
  };
  const clearDrillReport=()=>{
    drillReport=null;drillCurrent=null;resetDrillEdit();
    reportBox.hidden=true;reportExport.disabled=true;reportRows.replaceChildren();reportSummary.textContent='';reportCaption.textContent='';reportNote.textContent='';reportStatus.textContent='';
  };
  const renderDrillReport=(report,error='')=>{
    clearDrillReport();
    if(!report&&!error)return;
    reportBox.hidden=false;
    if(!report){reportSummary.textContent='No regression report: '+error;return;}
    drillReport=report;
    const where=report.step===0?'Baseline differs at step 0, before any action.':'First divergence at step '+report.step+', after action '+report.actionIndex+': '+describeTraceEvent(report.action)+'.';
    reportSummary.textContent=(report.demonstration?'Demonstration (deliberate mismatch): ':'')+where+' '+report.diffs.length+(report.truncated?'+':'')+(report.diffs.length===1&&!report.truncated?' field differs.':' fields differ.');
    reportCaption.textContent='Field differences at step '+report.step+(report.truncated?' (first '+report.diffs.length+' shown)':'');
    for(const diff of report.diffs){
      const tr=document.createElement('tr'),th=document.createElement('th'),code=document.createElement('code'),expected=document.createElement('td'),actual=document.createElement('td');
      th.scope='row';code.textContent=diff.path;th.append(code);
      if(diffKindLabel[diff.kind]){const note=document.createElement('small');note.textContent=' '+diffKindLabel[diff.kind];th.append(note);}
      expected.dataset.label='Expected';expected.textContent=formatDiffValue(diff.expectedPresent,diff.expected);
      actual.dataset.label='Actual';actual.textContent=formatDiffValue(diff.actualPresent,diff.actual);
      tr.append(th,expected,actual);reportRows.append(tr);
    }
    const count=report.pack.cases[0].actions.length;
    reportNote.textContent=(report.demonstration?'Demonstration file, separate from your own packs. ':'')+'Deterministic: the export holds the original '+count+' action'+(count===1?'':'s')+' through step '+report.step+' with every expectation unchanged. Open it with Open scenario pack in '+replayAppLabel(report.app)+' to rerun the real reducer in an isolated engine and get this same mismatch.';
    reportExport.disabled=false;
  };
  const runDrill=(pack,{demo=false,label=''}={})=>{
    drillTicket++;
    resetDrillEdit();
    const beforeState=engine.getState(),beforeEvents=engine.getEvents();
    const adapter={id:drillAdapter.id,initialState:drillAdapter.initialState,reducer:drillAdapter.reducer,validate:drillAdapter.validate};
    const result=runScenarioCase(pack,adapter,{deliberateMismatch:demo});
    let built=null;
    if(result.status==='mismatch')built=buildRegressionReport({pack,result,adapter,demonstration:demo});
    const untouched=sameValue(beforeState,engine.getState())&&sameValue(beforeEvents,engine.getEvents());
    result.liveNote=untouched?'Live state and history verified untouched.':'Warning: live state or history changed.';
    result.liveUntouched=untouched;
    showDrillResult(result,label);
    if(built){
      renderDrillReport(built.ok?built.report:null,built.ok?'':built.error);
      if(built.ok){
        drillCurrent={pack:structuredClone(pack),result};
        editButton.hidden=!firstScalarEditTarget(result);
      }
    }else clearDrillReport();
    return result;
  };
  const openEdit=()=>{
    if(!drillCurrent)return;
    const target=firstScalarEditTarget(drillCurrent.result);
    if(!target){editButton.hidden=true;return;}
    drillEdit={sourcePack:drillCurrent.pack,sourceResult:drillCurrent.result,target,draft:null,rerun:null};
    editField.textContent=target.path;
    editOriginal.textContent=formatDiffValue(true,target.expected);
    editActual.textContent=formatDiffValue(true,target.actual);
    editType.textContent='('+target.valueType+')';
    editInput.value=scalarInputValue(target.expected);
    if(target.valueType==='number')editInput.setAttribute('inputmode','decimal');else editInput.removeAttribute('inputmode');
    editInput.setAttribute('aria-invalid','false');
    editFeedback.dataset.invalid='false';
    editStatus.textContent='Editing an explicit clone. Rerun to test it in the real isolated reducer.';
    editUseActual.disabled=false;editRerun.disabled=false;editExport.disabled=true;
    editButton.hidden=true;editButton.setAttribute('aria-expanded','true');editPanel.hidden=false;
    editPanel.scrollIntoView?.({block:'nearest'});
    editInput.focus({preventScroll:true});editInput.select();
    validateEditDraft();
  };
  const validateEditDraft=()=>{
    if(!drillEdit)return false;
    const parsed=parseScalarInput(editInput.value,drillEdit.target.valueType);
    let error=parsed.ok?'':parsed.error,built=null;
    if(parsed.ok){
      built=buildEditedScenarioPack({pack:drillEdit.sourcePack,result:drillEdit.sourceResult,adapter:drillAdapter,path:drillEdit.target.path,value:parsed.value});
      if(!built.ok)error=built.error;
    }
    drillEdit.draft=built&&built.ok?built:null;
    drillEdit.rerun=null;editExport.disabled=true;
    if(error){
      editInput.setAttribute('aria-invalid','true');editFeedback.dataset.invalid='true';editFeedback.textContent=error;
      editRerun.disabled=true;editStatus.textContent='Rerun is blocked until the field and type are valid.';
      return false;
    }
    editInput.setAttribute('aria-invalid','false');editFeedback.dataset.invalid='false';
    editFeedback.textContent='Valid '+drillEdit.target.valueType+'. Rerun to test this expectation in a cloned pack.';
    editRerun.disabled=false;editStatus.textContent='Draft is valid. The original report and failing prefix are still preserved.';
    return true;
  };
  editButton.addEventListener('click',openEdit);
  editInput.addEventListener('input',validateEditDraft);
  editUseActual.addEventListener('click',()=>{
    if(!drillEdit)return;
    editInput.value=scalarInputValue(drillEdit.target.actual);
    editInput.focus();
    validateEditDraft();
  });
  editCancel.addEventListener('click',()=>{
    const canReopen=Boolean(drillCurrent&&firstScalarEditTarget(drillCurrent.result));
    resetDrillEdit();
    editButton.hidden=!canReopen;
    reportStatus.textContent='Edit cancelled. Original pack, failing prefix and live game are unchanged.';
    if(canReopen)editButton.focus();
  });
  editRerun.addEventListener('click',()=>{
    if(!drillEdit||!validateEditDraft())return;
    const adapter={id:drillAdapter.id,initialState:drillAdapter.initialState,reducer:drillAdapter.reducer,validate:drillAdapter.validate};
    const edited=runEditedScenario({pack:drillEdit.sourcePack,result:drillEdit.sourceResult,adapter,path:drillEdit.target.path,value:drillEdit.draft.value});
    if(!edited.ok){
      editFeedback.dataset.invalid='true';editFeedback.textContent=edited.error;editInput.setAttribute('aria-invalid','true');
      editRerun.disabled=true;editExport.disabled=true;editStatus.textContent='The edited clone was rejected.';
      return;
    }
    drillEdit.rerun=edited;
    if(edited.result.status==='success'){
      editStatus.textContent='Edited clone passed: all '+edited.result.steps+' actions matched in the real validator and isolated reducer. Export is ready. The original pack, failing prefix and live game are unchanged.';
      editExport.disabled=false;
    }else if(edited.result.status==='mismatch'){
      editStatus.textContent='Edited clone still mismatches at step '+edited.result.firstMismatch.step+'. Keep editing, or cancel to restore the original draft.';
      editExport.disabled=true;
    }else{
      editStatus.textContent='Edited clone could not run: '+(edited.result.error||edited.result.status)+'.';
      editExport.disabled=true;
    }
  });
  editExport.addEventListener('click',()=>{
    if(!drillEdit||!drillEdit.rerun){editStatus.textContent='Rerun a valid edited clone before exporting.';return;}
    const checked=validateScenarioPack(drillEdit.rerun.pack);
    if(!checked.ok){editStatus.textContent='Edited export blocked: '+checked.error;return;}
    try{
      const filename='touchcore-'+drillAdapter.id+'-edited-expectation.json';
      download(filename,drillEdit.rerun.json,'application/json');
      editStatus.textContent='Edited pack exported: '+filename+'. Open it with Open scenario pack to verify the passing re-import.';
    }catch(error){editStatus.textContent='Edited export failed: '+error.message;}
  });
  reportExport.addEventListener('click',()=>{
    const report=drillReport;
    if(!report){reportStatus.textContent='No current mismatch to export. Run a pack first.';return;}
    const checked=validateScenarioPack(report.pack);
    if(!checked.ok){reportStatus.textContent='Export blocked: '+checked.error;return;}
    try{
      download(report.filename,report.json,'application/json');
      reportStatus.textContent=(report.demonstration?'Demonstration file exported: ':'Failing scenario exported: ')+report.filename+'.';
    }catch(error){reportStatus.textContent='Export failed: '+error.message;}
  });
  root.querySelector('[data-drill-run]').addEventListener('click',()=>{
    try{runDrill(getMidnightDrillPack());}catch(error){drillStatus.textContent='Built-in pack error: '+error.message;clearDrillReport();}
  });
  root.querySelector('[data-drill-sample]').addEventListener('click',()=>{
    try{
      const result=runDrill(getMidnightDrillSamplePack(),{label:SAMPLE_LABEL+':'});
      if(result.status==='mismatch'&&drillReport){
        drillStatus.textContent=SAMPLE_LABEL+': failed as intended at step '+result.firstMismatch.step+'. The regression report is below.';
        const heading=root.querySelector('#drill-report-title');
        heading.scrollIntoView?.({block:'nearest'});heading.focus({preventScroll:true});
      }else{
        drillStatus.textContent=SAMPLE_LABEL+' did not fail as expected: '+(result.message||result.error||result.status)+'.';
      }
    }catch(error){drillStatus.textContent='Built-in sample error: '+error.message;clearDrillReport();}
  });
  root.querySelector('[data-drill-demo]').addEventListener('click',()=>{
    try{runDrill(getMidnightDrillPack(),{demo:true,label:'Deliberate expectation mismatch (demo):'});}catch(error){drillStatus.textContent='Built-in pack error: '+error.message;clearDrillReport();}
  });
  root.querySelector('[data-drill-download]').addEventListener('click',()=>{
    try{download('touchcore-midnight-drill.json',midnightDrillJson(),'application/json');drillStatus.textContent='Pack downloaded. Open this same file in either app.';}
    catch(error){drillStatus.textContent='Pack export failed: '+error.message;}
  });
  drillFile.addEventListener('change',async e=>{
    const ticket=++drillTicket;
    const reject=message=>{if(ticket!==drillTicket)return;drillStatus.textContent=message;drillResult.hidden=true;clearDrillReport();};
    try{
      const file=e.target.files[0];if(!file)return;
      if(file.size>MAX_PACK_BYTES){reject('Pack exceeds the 64 KB limit.');return;}
      const text=await file.text();
      if(ticket!==drillTicket)return;
      const parsed=parseScenarioPack(text);
      if(!parsed.ok){reject('Pack rejected: '+parsed.error);return;}
      runDrill(parsed.pack);
    }catch(error){reject('Pack rejected: '+error.message);}
    finally{e.target.value='';}
  });
  root.querySelector('[data-redo]').addEventListener('click',()=>{if(!engine.redo())toast('No action to redo.');});
  root.querySelector('[data-fork]').addEventListener('click',()=>{
    let candidate,step,saved;
    try{
      candidate=engine.fork().export();step=engine.position().step;saved={version:1,step,record:candidate};
    }catch(error){
      setBranchStatus('Could not read the current session to save a branch: '+error.message);
      toast('Branch not saved. Your live session is unchanged.');
      return;
    }
    const valid=validateSavedBranch(engine,saved);
    if(!valid.ok){
      setBranchStatus('Could not save branch: '+valid.error);
      toast('Branch not saved. Your live session is unchanged.');
      return;
    }
    const write=writeSavedBranch(branchStorage,key,saved);
    if(!write.ok){
      setBranchStatus('Could not save branch on this device. Previous saved branch is unchanged.');
      toast('Branch not saved. Previous saved branch is unchanged.');
      return;
    }
    branch=candidate;branchStep=step;root.querySelector('[data-return]').disabled=false;compareButton.disabled=false;root.querySelector('[data-replay-branch-export]').disabled=false;
    if(compareOpen)renderComparison();
    if(theaterOpen){refreshTheaterSource();if(theaterSource.value==='branch'){theaterIndex=0;loadTheaterTrace();renderTheater();}}
    setBranchStatus('Branch point saved on this device (step '+step+').');
    toast('Branch point saved. Explore a different path safely.');
  });
  root.querySelector('[data-return]').addEventListener('click',()=>{
    if(!branch)return;
    if(savedBranchMatchesLive(engine,branch)){
      setBranchStatus('Saved branch already matches the live history. Nothing to restore; redo is unchanged.');
      toast('Already at the saved branch. Redo history is unchanged.');
      return;
    }
    const position=engine.position();
    const hasLiveHistory=position.total>0;
    if(hasLiveHistory){
      const message='Return to the saved branch?\n\nThis replaces your current route ('+position.step+' of '+position.total+' steps) with the saved branch ('+branchStep+' steps) and clears redo.\n\nTo keep this route, cancel and use "Versioned replay" → "Export versioned replay" first.\n\nContinue?';
      const confirmed=typeof window.confirm==='function'&&window.confirm(message);
      if(!confirmed)return;
    }
    const valid=validateSavedBranch(engine,{version:1,step:branchStep,record:branch});
    if(!valid.ok){
      setBranchStatus('Saved branch is no longer valid: '+valid.error+' Your live session is unchanged.');
      toast('Saved branch is invalid; live session unchanged.');
      return;
    }
    const liveRecord=engine.export();
    const targetSaved=save(key,branch);
    if(!targetSaved){
      setBranchStatus('Could not save the saved branch on this device. Return cancelled; your live session is unchanged.');
      toast('Return cancelled: the saved branch could not be written.');
      return;
    }
    suppressCheckpointSave=true;
    try{
      engine.import(branch);
    }catch(error){
      suppressCheckpointSave=false;
      const restored=save(key,liveRecord);
      setBranchStatus('Could not restore saved branch. Your live session is unchanged.'+(restored?'':' The previous checkpoint could not be rewritten.'));
      toast('Saved branch could not be restored; live session unchanged.');
      return;
    }
    suppressCheckpointSave=false;
    setBranchStatus('Returned to saved branch (step '+branchStep+').');
    toast('Returned to saved branch.');
    if(compareOpen)renderComparison();
  });
  const theaterBox=root.querySelector('[data-theater]'),theaterSource=root.querySelector('[data-theater-source]'),theaterBack=root.querySelector('[data-theater-back]'),theaterForward=root.querySelector('[data-theater-forward]'),theaterRange=root.querySelector('[data-theater-range]'),theaterPosition=root.querySelector('[data-theater-position]'),theaterAction=root.querySelector('[data-theater-action]'),theaterChanges=root.querySelector('[data-theater-changes]'),theaterSnapshot=root.querySelector('[data-theater-snapshot]'),theaterNote=root.querySelector('[data-theater-note]');
  const theaterBranchOption=theaterSource.querySelector('option[value="branch"]');
  let theaterOpen=false,theaterIndex=0,theaterTrace=[],theaterCapturedSignature=null;
  const shortValue=value=>{let text;try{text=JSON.stringify(value);}catch{text=String(value);}if(text===undefined)text=String(value);return text.length>48?text.slice(0,45)+'…':text;};
  const refreshTheaterSource=()=>{
    theaterBranchOption.disabled=!branch;
    theaterBranchOption.textContent=branch?'Saved branch (step '+branchStep+')':'Saved branch (none saved)';
    if(!branch&&theaterSource.value==='branch')theaterSource.value='live';
  };
  const loadTheaterTrace=()=>{
    try{
      if(theaterSource.value==='branch'){
        theaterTrace=branch?traceFromRecord(engine,branch):[];
        theaterCapturedSignature=null;
      }else{
        theaterTrace=engine.trace();
        theaterCapturedSignature=JSON.stringify(engine.getEvents());
      }
    }catch(error){
      theaterTrace=[];
      theaterCapturedSignature=null;
      theaterNote.textContent='Could not read saved branch: '+error.message;
    }
    if(theaterIndex>=theaterTrace.length)theaterIndex=Math.max(0,theaterTrace.length-1);
  };
  const whatIfBox=root.querySelector('[data-what-if]'),whatIfActions=root.querySelector('[data-what-if-actions]'),whatIfRecorded=root.querySelector('[data-what-if-recorded]'),whatIfResult=root.querySelector('[data-what-if-result]'),whatIfSummary=root.querySelector('[data-what-if-summary]'),whatIfChanges=root.querySelector('[data-what-if-changes]');
  const actionList=Array.isArray(actions)?actions.filter(action=>action&&action.event&&typeof action.event.type==='string'):[];
  const clearWhatIf=()=>{
    whatIfResult.hidden=true;
    whatIfSummary.textContent='';
    whatIfChanges.replaceChildren();
  };
  const renderWhatIfRecorded=()=>{
    if(!theaterTrace.length){whatIfRecorded.textContent='';return;}
    const next=theaterIndex+1<theaterTrace.length?theaterTrace[theaterIndex+1].event:null;
    whatIfRecorded.textContent=next?'Recorded next action: '+describeAction(next):'Recorded next action: none (end of this replay).';
  };
  const renderWhatIf=result=>{
    whatIfSummary.textContent=result.blocked
      ? 'What if · '+result.label+' — blocked'+(result.error?' ('+result.error+')':'')+'; no state change. Live session untouched.'
      : result.changes.length
        ? 'What if · '+result.label+' — hypothetical outcome on an isolated fork; live session untouched.'
        : 'What if · '+result.label+' — same value; no top-level fields changed. Live session untouched.';
    whatIfChanges.replaceChildren();
    if(result.blocked){
      const li=document.createElement('li');li.textContent='Blocked: the action was not applied.';whatIfChanges.append(li);
    }else if(!result.changes.length){
      const li=document.createElement('li');li.textContent='No top-level fields changed.';whatIfChanges.append(li);
    }else{
      for(const change of result.changes.slice(0,8)){
        const li=document.createElement('li');li.textContent=change.field+': '+shortValue(change.from)+' → '+shortValue(change.to);whatIfChanges.append(li);
      }
      if(result.changes.length>8){const li=document.createElement('li');li.textContent='…and '+(result.changes.length-8)+' more';whatIfChanges.append(li);}
    }
    whatIfResult.hidden=false;
  };
  const runWhatIf=action=>{
    if(!theaterTrace.length)return;
    try{renderWhatIf(whatIfFromSnapshot(engine,theaterTrace,theaterIndex,action));}
    catch(error){
      whatIfSummary.textContent='What if · '+(action.label||'alternate action')+' — blocked: '+error.message;
      whatIfChanges.replaceChildren();
      whatIfResult.hidden=false;
    }
  };
  if(actionList.length){
    whatIfBox.hidden=false;
    for(const [index, action] of actionList.entries()){
      const button=document.createElement('button');
      button.type='button';button.className='btn ghost';button.textContent=action.label||describeAction(action.event);
      button.dataset.whatIfAction=String(index);
      button.addEventListener('click',()=>runWhatIf(action));
      whatIfActions.append(button);
    }
  }
  const blueprintButton=root.querySelector('[data-blueprint]'),blueprintStatus=root.querySelector('[data-blueprint-status]');
  const blueprintAdapter=scenario&&typeof scenario.id==='string'&&scenario.id?scenario:null;
  blueprintButton.addEventListener('click',()=>{
    if(!blueprintAdapter){blueprintStatus.textContent='Blueprint not downloaded: scenario blueprints are unavailable for this app.';return;}
    if(!theaterTrace.length){blueprintStatus.textContent='Blueprint not downloaded: no replay is available.';return;}
    const appLabel=replayAppLabel(blueprintAdapter.id);
    const result=buildScenarioBlueprint({
      adapter:blueprintAdapter,
      trace:theaterTrace,
      index:theaterIndex,
      id:'daedalus-'+blueprintAdapter.id+'-step-'+theaterIndex,
      title:'Daedalus blueprint · '+appLabel+' · step '+theaterIndex,
      description:'One recorded replay prefix with expected states, built in the Daedalus workshop.',
      backstory:'A blueprint someone else can reproduce. This file includes recorded inputs and state, so share it intentionally.'
    });
    if(!result.ok){blueprintStatus.textContent='Blueprint not downloaded: '+result.error;return;}
    try{
      download('touchcore-daedalus-'+blueprintAdapter.id+'-step-'+theaterIndex+'.json',result.json,'application/json');
      blueprintStatus.textContent='Blueprint downloaded: '+result.pack.cases[0].actions.length+' recorded inputs with expected states. Reopen it with Midnight Drill in a fresh browser.';
    }catch(error){blueprintStatus.textContent='Blueprint export failed: '+error.message;}
  });
  const renderTheater=()=>{
    clearWhatIf();
    blueprintStatus.textContent='';
    const total=Math.max(0,theaterTrace.length-1);
    if(theaterIndex>total)theaterIndex=total;
    theaterRange.max=String(total);theaterRange.value=String(theaterIndex);theaterRange.disabled=total===0;
    theaterPosition.textContent=theaterIndex+' of '+total;
    theaterBack.disabled=theaterIndex<=0;theaterForward.disabled=theaterIndex>=total;
    if(!theaterTrace.length){
      theaterAction.textContent='No snapshots available.';
      theaterChanges.replaceChildren();
      theaterSnapshot.textContent='';
      theaterNote.textContent=theaterSource.value==='branch'?'No saved branch on this device.':'No actions recorded yet.';
      renderWhatIfRecorded();
      return;
    }
    const snap=snapshotAt(theaterTrace,theaterIndex);
    theaterAction.textContent=snap.step===0?'Step 0 · Initial snapshot':'Step '+snap.step+' · '+describeAction(snap.event);
    theaterSnapshot.textContent=formatState(snap.state);
    theaterChanges.replaceChildren();
    if(snap.step===0){
      const li=document.createElement('li');li.textContent='No previous step.';theaterChanges.append(li);
    }else if(!snap.changes.length){
      const li=document.createElement('li');li.textContent='No top-level fields changed.';theaterChanges.append(li);
    }else{
      for(const change of snap.changes.slice(0,8)){
        const li=document.createElement('li');li.textContent=change.field+': '+shortValue(change.from)+' → '+shortValue(change.to);theaterChanges.append(li);
      }
      if(snap.changes.length>8){const li=document.createElement('li');li.textContent='…and '+(snap.changes.length-8)+' more';theaterChanges.append(li);}
    }
    const liveChanged=theaterSource.value==='live'&&theaterCapturedSignature!==null&&JSON.stringify(engine.getEvents())!==theaterCapturedSignature;
    theaterNote.textContent=theaterSource.value==='branch'
      ? 'Saved branch snapshot (read-only).'
      : liveChanged
        ? 'Live route changed — showing the captured replay (read-only).'
        : 'Live route snapshot (read-only).';
    renderWhatIfRecorded();
  };
  const theaterTrigger=root.querySelector('[data-trace]');
  theaterTrigger.addEventListener('click',()=>{
    theaterOpen=!theaterOpen;theaterBox.hidden=!theaterOpen;
    theaterTrigger.setAttribute('aria-expanded',String(theaterOpen));
    if(theaterOpen){refreshTheaterSource();theaterIndex=0;loadTheaterTrace();renderTheater();}
    else clearWhatIf();
  });
  theaterSource.addEventListener('change',()=>{theaterIndex=0;loadTheaterTrace();renderTheater();});
  theaterBack.addEventListener('click',()=>{if(theaterIndex>0){theaterIndex--;renderTheater();}});
  theaterForward.addEventListener('click',()=>{if(theaterIndex<theaterTrace.length-1){theaterIndex++;renderTheater();}});
  theaterRange.addEventListener('input',()=>{theaterIndex=Number(theaterRange.value);renderTheater();});
  const replayBox=root.querySelector('[data-replay]'),replayStatus=root.querySelector('[data-replay-status]'),replayPreview=root.querySelector('[data-replay-preview]'),replaySummary=root.querySelector('[data-replay-summary]'),replayState=root.querySelector('[data-replay-state]'),replayApply=root.querySelector('[data-replay-apply]'),replayCancel=root.querySelector('[data-replay-cancel]'),replayExport=root.querySelector('[data-replay-export]'),replayBranchExport=root.querySelector('[data-replay-branch-export]');
  const replayApp=replayAppFor(key);
  let pendingReplay=null;
  const showReplayError=message=>{
    pendingReplay=null;replayApply.disabled=true;replayCancel.disabled=false;replayPreview.hidden=false;replaySummary.textContent='No compatible replay.';replayState.textContent='No state preview available.';
    replayStatus.textContent='Replay error: '+message;replayBox.open=true;replayBox.focus();
  };
  const renderReplayPreview=preview=>{
    replayPreview.hidden=false;
    replaySummary.textContent='Version '+preview.fromVersion+' → '+preview.toVersion+' · '+replayAppLabel(preview.app)+' · '+preview.eventCount+' events · migrations: '+(preview.migrations.length?preview.migrations.map(step=>step.from+'→'+step.to).join(', '):'none');
    replayState.textContent=formatState(preview.state);
    replayStatus.textContent='Preview ready. No state has changed; choose Apply preview to commit.';
    replayApply.disabled=false;replayCancel.disabled=false;replayBox.open=true;replayApply.focus();
  };
  replayExport.addEventListener('click',()=>{
    try{download('touchcore-'+replayApp+'-replay.json',createReplay(engine,{app:replayApp}));replayStatus.textContent='Versioned replay exported (format touchcore-replay, version 2).';}
    catch(error){replayStatus.textContent='Export failed: '+error.message;}
  });
  replayBranchExport.addEventListener('click',()=>{
    if(!branch){replayStatus.textContent='No saved branch on this device for this app.';return;}
    try{
      const valid=validateSavedBranch(engine,{version:1,step:branchStep,record:branch});
      if(!valid.ok)throw new Error(valid.error);
      const envelope=createReplayFromRecord(engine,branch,{app:replayApp});
      download('touchcore-'+replayApp+'-saved-branch-replay.json',envelope);
      replayStatus.textContent='Saved branch exported (version '+envelope.version+', step '+branchStep+'). Live session unchanged.';
      toast('Saved branch exported.');
    }catch(error){replayStatus.textContent='Saved branch export failed: '+error.message;}
  });
  replayApply.addEventListener('click',()=>{
    if(!pendingReplay){replayStatus.textContent='No replay preview to apply. Choose “Preview replay” first.';return;}
    const result=applyReplay(pendingReplay,engine,{app:replayApp});
    if(result.status==='applied'){
      pendingReplay=null;replayApply.disabled=true;replayCancel.disabled=false;replayPreview.hidden=false;
      replaySummary.textContent='Applied '+result.eventCount+' events from version '+result.fromVersion+'.';
      replayState.textContent=formatState(result.state);
      replayStatus.textContent='Replay applied atomically. The app now matches the preview.';
      toast('Replay applied.');
    }else showReplayError(result.error);
  });
  replayCancel.addEventListener('click',()=>{
    pendingReplay=null;replayApply.disabled=true;replayCancel.disabled=true;replayPreview.hidden=true;
    replayStatus.textContent='Replay preview dismissed. No state changed.';
  });
  root.querySelector('[data-import]').addEventListener('change',async e=>{
    try{
      const file=e.target.files[0];if(!file)return;if(file.size>500000)throw new Error('Maximum replay size is 500 KB.');
      const parsed=JSON.parse(await file.text());
      const preview=previewReplay(parsed,engine,{app:replayApp});
      if(preview.status==='compatible'){pendingReplay=parsed;renderReplayPreview(preview);toast('Replay preview ready. No state changed.');}
      else showReplayError(preview.error);
    }catch(error){showReplayError(error.message);}
    finally{e.target.value='';}
  });
  const scrub=root.querySelector('[data-scrub]'),scrubOut=root.querySelector('[data-scrub-out]');
  scrub.addEventListener('input',()=>{try{engine.seek(Number(scrub.value));}catch(error){toast('Could not move: '+error.message);}});
  let drillFocusFrame=0,drillLoadPending=false;
  const focusDrill=()=>{
    drillBox.scrollIntoView?.({block:'start'});
    const summary=drillBox.querySelector('summary');
    summary?.focus?.({preventScroll:true});
  };
  const scheduleDrillFocus=()=>{
    cancelAnimationFrame(drillFocusFrame);
    drillFocusFrame=requestAnimationFrame(focusDrill);
  };
  const openDrillFromHash=()=>{
    if(window.location.hash!=='#midnight-drill'||!drillAdapter)return;
    drillBox.open=true;
    if(document.readyState==='complete')scheduleDrillFocus();
    else if(!drillLoadPending){
      drillLoadPending=true;
      window.addEventListener('load',()=>{
        drillLoadPending=false;
        scheduleDrillFocus();
      },{once:true});
    }
  };
  window.addEventListener('hashchange',openDrillFromHash);
  openDrillFromHash();
  const stopEngine=engine.subscribe((state,count)=>{
    const pos=engine.position();scrub.max=String(pos.total);scrub.value=String(pos.step);scrub.disabled=pos.total===0;scrubOut.textContent=pos.step+' of '+pos.total;
    regressionStep.max=String(pos.total);if(document.activeElement!==regressionStep)regressionStep.value=String(pos.step);
    const stored=suppressCheckpointSave?true:save(key,engine.export());root.querySelector('[data-status]').textContent=count+' actions · '+(stored?'checkpoint saved on this device':'storage unavailable; export your events');
    if(compareOpen)renderComparison();
    if(theaterOpen)renderTheater();
    if(parityRecording){const count=Math.max(0,engine.getEvents().length-parityRecording.startIndex);parityStatus.textContent='Recording '+parityRecording.label+': '+count+' semantic event'+(count===1?'':'s')+' captured. Stop when done.';}
  });
  return ()=>{stopEngine();window.removeEventListener('hashchange',openDrillFromHash);cancelAnimationFrame(drillFocusFrame);};
}
