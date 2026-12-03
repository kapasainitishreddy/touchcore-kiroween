import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {createReplay, createReplayFromRecord, previewReplay, REPLAY_FORMAT, REPLAY_VERSION} from '../touchcore/core/replay-migrations.js';

const initial = {count: 0};
function reducer(state, event) {
  if (event.type === 'INC') state.count += event.payload.by;
  return state;
}
const validate = type => type === 'INC';
const make = () => createEngine({initialState: initial, reducer, validate});

test('saved-branch export uses the versioned format and leaves live state, redo and storage untouched', () => {
  const engine = make();
  engine.dispatch('INC', {by: 1});
  const saved = engine.fork().export();
  engine.dispatch('INC', {by: 2});
  engine.undo();
  const beforeState = engine.getState();
  const beforeEvents = engine.getEvents();
  const beforePosition = engine.position();
  const envelope = createReplayFromRecord(engine, saved, {app: 'hero-trials'});
  assert.equal(envelope.format, REPLAY_FORMAT);
  assert.equal(envelope.version, REPLAY_VERSION);
  assert.equal(envelope.app, 'hero-trials');
  assert.deepEqual(envelope.payload, saved);
  assert.equal(envelope.payload.events.length, 1);
  assert.deepEqual(engine.getState(), beforeState);
  assert.deepEqual(engine.getEvents(), beforeEvents);
  assert.deepEqual(engine.position(), beforePosition, 'export must not consume redo');
  engine.redo();
  assert.equal(engine.getState().count, 3, 'redo still works after export');
});

test('saved-branch export matches the live export envelope shape', () => {
  const engine = make();
  engine.dispatch('INC', {by: 1});
  const saved = engine.fork().export();
  engine.dispatch('INC', {by: 2});
  const live = createReplay(engine, {app: 'hero-trials'});
  const branch = createReplayFromRecord(engine, saved, {app: 'hero-trials'});
  assert.deepEqual(Object.keys(branch).sort(), Object.keys(live).sort());
  assert.equal(branch.payload.events.length, 1);
  assert.equal(live.payload.events.length, 2);
  assert.deepEqual(branch.payload.initialState, live.payload.initialState);
});

test('a saved-branch envelope is rejected by the other app without changing it', () => {
  const hero = make();
  hero.dispatch('INC', {by: 1});
  const envelope = createReplayFromRecord(hero, hero.export(), {app: 'hero-trials'});
  const science = createEngine({initialState: {count: 50}, reducer, validate});
  science.dispatch('INC', {by: 1});
  const beforeState = science.getState();
  const beforeEvents = science.getEvents();
  const preview = previewReplay(envelope, science, {app: 'science-playground'});
  assert.equal(preview.status, 'error');
  assert.equal(preview.stage, 'app');
  assert.match(preview.error, /Hero Trials/);
  assert.match(preview.error, /not Science Playground/);
  assert.deepEqual(science.getState(), beforeState);
  assert.deepEqual(science.getEvents(), beforeEvents);
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('toolbar exposes saved-branch export in the versioned replay disclosure', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /data-replay-branch-export type="button" disabled>Export saved branch</);
  assert.match(js, /createReplayFromRecord\(engine,branch,\{app:replayApp\}\)/);
  assert.match(js, /touchcore-'\+replayApp\+'-saved-branch-replay\.json/);
  assert.match(js, /Saved branch exported/);
  const start = js.indexOf("replayBranchExport.addEventListener");
  const end = js.indexOf("replayApply.addEventListener", start);
  assert.ok(start >= 0 && end > start, 'saved-branch export handler found');
  const handler = js.slice(start, end);
  assert.doesNotMatch(handler, /engine\.import\(/);
  assert.doesNotMatch(handler, /engine\.seek\(/);
});

test('saved-branch export is in the refreshed offline cache', () => {
  const sw = read('service-worker.js');
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c50/);
});