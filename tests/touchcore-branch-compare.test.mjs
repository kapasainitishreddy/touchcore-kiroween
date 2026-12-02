import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {compareTraces, traceFromRecord, compareBranchToEngine, comparisonSummary, comparisonRows, describeTraceEvent} from '../touchcore/core/toolbar.js';

const initial = {count: 0, log: []};
function reducer(state, event) {
  if (event.type === 'ADD') { state.count += event.payload.by; state.log.push('+' + event.payload.by); }
  else if (event.type === 'NOTE') state.log.push(event.payload.text);
  return state;
}
const validate = type => ['ADD', 'NOTE', 'PING'].includes(type);
const make = () => createEngine({initialState: initial, reducer, validate});

test('compareBranchToEngine reports no divergence for the saved path', () => {
  const engine = make();
  engine.dispatch('ADD', {by: 1});
  engine.dispatch('NOTE', {text: 'a'});
  const result = compareBranchToEngine(engine, engine.fork().export());
  assert.equal(result.identical, true);
  assert.equal(result.firstDivergence, null);
  assert.equal(result.savedSteps, 2);
  assert.equal(result.currentSteps, 2);
  assert.equal(result.commonSteps, 3);
  assert.equal(result.comparedSteps, 3);
  assert.ok(result.steps.every(row => row.status === 'match'));
  assert.match(comparisonSummary(result), /^No divergence: saved branch and current trace match for 2 actions \(3 aligned steps\)\.$/);
});

test('compareBranchToEngine aligns steps and reports the first action divergence', () => {
  const engine = make();
  engine.dispatch('ADD', {by: 1});
  engine.dispatch('ADD', {by: 2});
  engine.dispatch('ADD', {by: 3});
  const record = engine.fork().export();
  engine.undo();
  engine.dispatch('ADD', {by: 9});
  const result = compareBranchToEngine(engine, record);
  assert.equal(result.identical, false);
  assert.equal(result.firstDivergence.step, 3);
  assert.equal(result.firstDivergence.kind, 'event');
  assert.equal(result.commonSteps, 3);
  const rows = comparisonRows(result);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[0], {step: 0, saved: 'Initial state', current: 'Initial state', state: 'Match', status: 'match', firstDivergence: false});
  assert.equal(rows[3].saved, 'ADD {"by":3}');
  assert.equal(rows[3].current, 'ADD {"by":9}');
  assert.equal(rows[3].state, 'Different');
  assert.equal(rows[3].firstDivergence, true);
  assert.equal(rows[2].firstDivergence, false);
  assert.match(comparisonSummary(result), /^First divergence at step 3\./);
  assert.match(comparisonSummary(result), /3 leading aligned steps match\.$/);
});

test('an action difference counts as divergence even when the resulting state matches', () => {
  const engine = createEngine({
    initialState: {n: 0},
    reducer: (state, event) => event.type === 'INC' ? {n: state.n + 1} : state,
    validate: () => true
  });
  engine.dispatch('PING', {v: 1});
  const record = engine.fork().export();
  engine.undo();
  engine.dispatch('PING', {v: 2});
  const result = compareBranchToEngine(engine, record);
  assert.equal(result.firstDivergence.step, 1);
  assert.equal(result.firstDivergence.kind, 'event');
  const row = comparisonRows(result)[1];
  assert.equal(row.state, 'Match');
  assert.equal(row.status, 'diverged');
  assert.notEqual(row.saved, row.current);
});

test('compareTraces identifies a state divergence for the same action', () => {
  const saved = [{step: 0, state: {n: 0}}, {step: 1, event: {type: 'X', payload: {}}, state: {n: 1}}];
  const current = [{step: 0, state: {n: 0}}, {step: 1, event: {type: 'X', payload: {}}, state: {n: 2}}];
  const result = compareTraces(saved, current);
  assert.equal(result.firstDivergence.step, 1);
  assert.equal(result.firstDivergence.kind, 'state');
  assert.match(result.firstDivergence.message, /same action \(X\)/);
  assert.equal(result.steps[1].eventMatch, true);
  assert.equal(result.steps[1].stateMatch, false);
  assert.equal(comparisonRows(result)[1].state, 'Different');
});

test('compareTraces reports a baseline divergence at step 0', () => {
  const result = compareTraces([{step: 0, state: {n: 0}}], [{step: 0, state: {n: 1}}]);
  assert.equal(result.firstDivergence.step, 0);
  assert.equal(result.firstDivergence.kind, 'state');
  assert.match(result.firstDivergence.message, /Initial state differs/);
  assert.equal(result.commonSteps, 0);
});

test('compareBranchToEngine reports when the saved branch ends first', () => {
  const engine = make();
  engine.dispatch('ADD', {by: 1});
  engine.dispatch('ADD', {by: 2});
  const record = engine.fork().export();
  engine.dispatch('ADD', {by: 3});
  engine.dispatch('ADD', {by: 4});
  const result = compareBranchToEngine(engine, record);
  assert.equal(result.firstDivergence.step, 3);
  assert.equal(result.firstDivergence.kind, 'saved-ended');
  assert.equal(result.savedSteps, 2);
  assert.equal(result.currentSteps, 4);
  const row = comparisonRows(result)[3];
  assert.equal(row.saved, 'Not present');
  assert.equal(row.state, 'Not comparable');
});

test('compareBranchToEngine reports when the current trace ends first', () => {
  const engine = make();
  for (const by of [1, 2, 3, 4]) engine.dispatch('ADD', {by});
  const record = engine.fork().export();
  engine.undo();
  engine.undo();
  const result = compareBranchToEngine(engine, record);
  assert.equal(result.firstDivergence.step, 3);
  assert.equal(result.firstDivergence.kind, 'current-ended');
  const row = comparisonRows(result)[3];
  assert.equal(row.current, 'Not present');
  assert.equal(row.saved, 'ADD {"by":3}');
});

test('traceFromRecord replays a saved branch in isolation', () => {
  const engine = make();
  engine.dispatch('ADD', {by: 1});
  engine.dispatch('ADD', {by: 2});
  const record = engine.fork().export();
  engine.dispatch('ADD', {by: 4});
  const beforeState = engine.getState();
  const beforeEvents = engine.getEvents();
  const savedTrace = traceFromRecord(engine, record);
  assert.equal(savedTrace.length, 3);
  assert.deepEqual(savedTrace.at(-1).state, {count: 3, log: ['+1', '+2']});
  assert.deepEqual(engine.getState(), beforeState);
  assert.deepEqual(engine.getEvents(), beforeEvents);
  assert.equal(engine.getState().count, 7);
});

test('traceFromRecord rejects invalid or foreign records without touching the engine', () => {
  const engine = make();
  engine.dispatch('ADD', {by: 1});
  const record = engine.fork().export();
  const beforeState = engine.getState();
  const beforeEvents = engine.getEvents();
  assert.throws(() => traceFromRecord(engine, {...record, schema: 'other'}), /not compatible/);
  assert.throws(() => traceFromRecord(engine, {...record, events: [{type: 'NOPE', payload: {}}]}), /Invalid replay event/);
  const foreign = createEngine({initialState: {count: 99, log: []}, reducer, validate}).fork().export();
  assert.throws(() => traceFromRecord(engine, foreign), /not compatible/);
  assert.throws(() => traceFromRecord(engine, null), /missing/);
  assert.deepEqual(engine.getState(), beforeState);
  assert.deepEqual(engine.getEvents(), beforeEvents);
});

test('compareTraces rejects malformed trace input', () => {
  assert.throws(() => compareTraces(null, []), /Saved branch trace must be an array/);
  assert.throws(() => compareTraces([null], []), /entry 0 is invalid/);
  assert.throws(() => compareTraces([{}], []), /entry 0 is invalid/);
  assert.throws(() => compareTraces([], {}), /Current trace must be an array/);
});

test('compareTraces does not mutate its inputs', () => {
  const saved = [{step: 0, state: {n: 0}}, {step: 1, event: {type: 'ADD', payload: {by: 1}}, state: {n: 1}}];
  const current = [{step: 0, state: {n: 0}}, {step: 1, event: {type: 'ADD', payload: {by: 1}}, state: {n: 1}}];
  const savedSnapshot = structuredClone(saved);
  const currentSnapshot = structuredClone(current);
  compareTraces(saved, current);
  assert.deepEqual(saved, savedSnapshot);
  assert.deepEqual(current, currentSnapshot);
});

test('compareTraces distinguishes built-in states that have no enumerable keys', () => {
  const wrap = value => [{step: 0, state: {value}}];
  const cases = [
    ['Date', new Date(0), new Date(1)],
    ['RegExp', /a/g, /b/g],
    ['Number wrapper', new Number(1), new Number(2)],
    ['String wrapper', new String('a'), new String('b')],
    ['Boolean wrapper', new Boolean(false), new Boolean(true)],
    ['BigInt wrapper', Object(1n), Object(2n)],
    ['Error', new Error('first'), new Error('second')]
  ];
  for (const [label, a, b] of cases) {
    const result = compareTraces(wrap(a), wrap(b));
    assert.equal(result.identical, false, label + ' states must not compare equal');
    assert.equal(result.firstDivergence.step, 0, label);
    assert.equal(result.firstDivergence.kind, 'state', label);
  }
});

test('compareTraces compares Map and Set content, including object members', () => {
  const saved = [{step: 0, state: {map: new Map([[{id: 1}, new Set([1, 2])]]), set: new Set([{v: 1}])}}];
  const current = [{step: 0, state: {map: new Map([[{id: 1}, new Set([1, 3])]]), set: new Set([{v: 2}])}}];
  const result = compareTraces(saved, current);
  assert.equal(result.identical, false);
  assert.equal(result.firstDivergence.kind, 'state');
  const same = compareTraces(saved, structuredClone(saved));
  assert.equal(same.identical, true, 'cloned Map/Set state must compare equal to itself');
});

test('compareTraces compares binary state by bytes and view type', () => {
  const a = new Uint8Array([1, 2, 3]).buffer;
  const b = new Uint8Array([1, 2, 4]).buffer;
  assert.equal(compareTraces([{step: 0, state: a}], [{step: 0, state: b}]).identical, false);
  assert.equal(compareTraces([{step: 0, state: new Uint8Array([1, 2])}], [{step: 0, state: new Int8Array([1, 2])}]).identical, false);
  assert.equal(compareTraces([{step: 0, state: new Uint8Array([1, 2])}], [{step: 0, state: new Uint8Array([1, 2])}]).identical, true);
  const viewA = new DataView(new Uint8Array([1, 2]).buffer);
  const viewB = new DataView(new Uint8Array([1, 3]).buffer);
  assert.equal(compareTraces([{step: 0, state: viewA}], [{step: 0, state: viewB}]).identical, false);
});

test('compareTraces notices different alias structure in cloned state', () => {
  const shared = {n: 1};
  const saved = [{step: 0, state: {left: shared, right: shared}}];
  const current = [{step: 0, state: {left: {n: 1}, right: {n: 1}}}];
  assert.equal(compareTraces(saved, current).identical, false);
  assert.equal(compareTraces(saved, structuredClone(saved)).identical, true);
});

test('compareBranchToEngine handles Map, Set and Date reducer state end to end', () => {
  const engine = createEngine({
    initialState: {tags: new Set(), attrs: new Map(), at: new Date(0)},
    reducer: (state, event) => {
      if (event.type === 'TAG') {
        state.tags.add(event.payload.tag);
        state.attrs.set(event.payload.tag, event.payload.at);
        state.at = new Date(event.payload.at);
      }
      return state;
    },
    validate: (type, payload) => type === 'TAG' && typeof payload.tag === 'string' && Number.isFinite(payload.at)
  });
  engine.dispatch('TAG', {tag: 'a', at: 1});
  const record = engine.fork().export();
  assert.equal(compareBranchToEngine(engine, record).identical, true, 'replay of the same Map/Set/Date state must match');
  engine.undo();
  engine.dispatch('TAG', {tag: 'b', at: 2});
  const result = compareBranchToEngine(engine, record);
  assert.equal(result.identical, false);
  assert.equal(result.firstDivergence.step, 1);
});

test('describeTraceEvent renders compact deterministic labels', () => {
  assert.equal(describeTraceEvent({type: 'MOVE', payload: {direction: 'left'}}), 'MOVE {"direction":"left"}');
  assert.equal(describeTraceEvent({type: 'RESET', payload: {}}), 'RESET');
  assert.equal(describeTraceEvent(null), 'No action');
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('shared toolbar exposes a keyboard-accessible compare workflow to both apps', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /data-compare disabled>Compare saved branch</);
  assert.match(js, /data-compare-panel aria-label="Saved branch comparison" tabindex="-1" hidden/);
  assert.match(js, /data-compare-summary role="status"/);
  assert.match(js, /data-compare-close/);
  assert.match(js, /event\.key==='Escape'/);
  assert.match(js, /setAttribute\('scope','col'\)/);
  assert.match(js, /setAttribute\('aria-current','step'\)/);
  assert.match(js, /comparePanel\.focus\(\)/);
  assert.match(js, /engine\.seek\(first\.step\)/);
  assert.match(js, /stale or invalid/);
  assert.match(js, /if\(compareOpen\)renderComparison\(\)/);
});

test('branch comparison styles are responsive and shipped in the offline cache', () => {
  const css = read('shared/base.css');
  assert.match(css, /\.branch-compare\{/);
  assert.match(css, /\.branch-compare \.comparison\{[^}]*overflow:auto/);
  assert.match(css, /@media\(max-width:560px\)\{\.branch-compare \.branch-state\{grid-template-columns:1fr\}/);
  const sw = read('service-worker.js');
  assert.match(sw, /"shared\/base\.css"/);
  assert.match(sw, /"touchcore\/core\/toolbar\.js"/);
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c38/);
});