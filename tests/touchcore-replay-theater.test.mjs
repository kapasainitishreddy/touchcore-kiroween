import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {changedFields, snapshotAt, traceFromRecord, describeTraceEvent, describeAction} from '../touchcore/core/toolbar.js';

const initial = {count: 0, log: []};
function reducer(state, event) {
  if (event.type === 'ADD') { state.count += event.payload.by; state.log.push('+' + event.payload.by); }
  else if (event.type === 'NOTE') state.log.push(event.payload.text);
  return state;
}
const validate = type => ['ADD', 'NOTE'].includes(type);
const make = () => createEngine({initialState: initial, reducer, validate});

test('changedFields reports only top-level fields that differ', () => {
  assert.deepEqual(changedFields({count: 0, log: []}, {count: 1, log: ['+1']}), [
    {field: 'count', from: 0, to: 1},
    {field: 'log', from: [], to: ['+1']}
  ]);
  assert.deepEqual(changedFields({count: 1}, {count: 1}), []);
  assert.deepEqual(changedFields({a: 1}, {a: 1, b: 2}), [{field: 'b', from: undefined, to: 2}]);
  assert.deepEqual(changedFields({a: 1, b: 2}, {a: 1}), [{field: 'b', from: 2, to: undefined}]);
});

test('changedFields handles undefined and non-object snapshots safely', () => {
  assert.deepEqual(changedFields(undefined, {a: 1}), []);
  assert.deepEqual(changedFields({a: 1}, undefined), []);
  assert.deepEqual(changedFields(null, null), []);
  assert.deepEqual(changedFields(3, 4), []);
});

test('snapshotAt returns the initial snapshot without changes', () => {
  const engine = make();
  engine.dispatch('ADD', {by: 2});
  const snap = snapshotAt(engine.trace(), 0);
  assert.equal(snap.step, 0);
  assert.equal(snap.event, null);
  assert.deepEqual(snap.state, {count: 0, log: []});
  assert.deepEqual(snap.changes, []);
});

test('snapshotAt describes the action and top-level state changes at a step', () => {
  const engine = make();
  engine.dispatch('ADD', {by: 2});
  engine.dispatch('NOTE', {text: 'hello'});
  const snap = snapshotAt(engine.trace(), 2);
  assert.equal(snap.step, 2);
  assert.equal(describeTraceEvent(snap.event), 'NOTE {"text":"hello"}');
  assert.deepEqual(snap.state, {count: 2, log: ['+2', 'hello']});
  assert.deepEqual(snap.changes, [{field: 'log', from: ['+2'], to: ['+2', 'hello']}]);
});

test('snapshotAt rejects empty traces and out-of-range steps', () => {
  const engine = make();
  const trace = engine.trace();
  assert.throws(() => snapshotAt([], 0), /non-empty trace/);
  assert.throws(() => snapshotAt(null, 0), /non-empty trace/);
  assert.throws(() => snapshotAt(trace, -1), /outside the trace/);
  assert.throws(() => snapshotAt(trace, 1), /outside the trace/);
  assert.throws(() => snapshotAt(trace, 0.5), /outside the trace/);
});

test('snapshotAt reads a saved branch trace without touching the live engine', () => {
  const engine = make();
  engine.dispatch('ADD', {by: 1});
  engine.dispatch('ADD', {by: 2});
  const record = engine.fork().export();
  engine.undo();
  engine.dispatch('ADD', {by: 9});
  const beforeState = engine.getState();
  const beforeEvents = engine.getEvents();
  const snap = snapshotAt(traceFromRecord(engine, record), 2);
  assert.deepEqual(snap.state, {count: 3, log: ['+1', '+2']});
  assert.deepEqual(snap.changes, [
    {field: 'count', from: 1, to: 3},
    {field: 'log', from: ['+1'], to: ['+1', '+2']}
  ]);
  assert.deepEqual(engine.getState(), beforeState);
  assert.deepEqual(engine.getEvents(), beforeEvents);
});

test('describeAction renders readable MOVE and NUDGE labels with a generic fallback', () => {
  assert.equal(describeAction({type: 'MOVE', payload: {direction: 'left'}}), 'Move left');
  assert.equal(describeAction({type: 'MOVE', payload: {direction: 'up'}}), 'Move up');
  assert.equal(describeAction({type: 'NUDGE', payload: {value: -0.5}}), 'Nudge nearer');
  assert.equal(describeAction({type: 'NUDGE', payload: {value: 0.5}}), 'Nudge farther');
  assert.equal(describeAction({type: 'NUDGE', payload: {value: 0}}), 'NUDGE {"value":0}');
  assert.equal(describeAction({type: 'ADD', payload: {by: 1}}), 'ADD {"by":1}');
  assert.equal(describeAction(null), 'No action');
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('replay theater is wired as a read-only snapshot inspector in the shared toolbar', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /id="replay-theater" data-theater aria-label="Replay snapshot inspector" hidden/);
  assert.match(js, /data-trace aria-expanded="false" aria-controls="replay-theater"/);
  assert.match(js, /setAttribute\('aria-expanded',String\(theaterOpen\)\)/);
  assert.match(js, /data-theater-source aria-label="Replay snapshot source"/);
  assert.match(js, /data-theater-range aria-label="Replay snapshot step"/);
  assert.match(js, /data-theater-changes/);
  assert.match(js, /<details class="theater-raw" open><summary>Raw snapshot<\/summary>/);
  assert.match(js, /snapshotAt\(theaterTrace,theaterIndex\)/);
  assert.match(js, /describeAction\(snap\.event\)/);
  assert.match(js, /theaterSource\.value==='branch'\?\(branch\?traceFromRecord\(engine,branch\):\[\]\)/);
  assert.match(js, /Saved branch snapshot \(read-only\)/);
  assert.doesNotMatch(js, /data-states/);
  assert.ok(js.indexOf('data-trace') < js.indexOf('id="replay-theater"'), 'inspector follows its trigger');
  assert.ok(js.indexOf('id="replay-theater"') < js.indexOf('data-branch-status'), 'inspector sits directly under the trigger row');
});