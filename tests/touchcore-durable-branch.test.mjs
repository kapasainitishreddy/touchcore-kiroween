import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {branchStorageKey, validateSavedBranch, readSavedBranch, writeSavedBranch, savedBranchMatchesLive} from '../touchcore/core/toolbar.js';

const initial = {count: 0};
function reducer(state, event) {
  if (event.type === 'INC') state.count += event.payload.by;
  if (event.type === 'SET') state.count = event.payload.value;
  return state;
}
const validate = type => ['INC', 'SET'].includes(type);
const make = () => createEngine({initialState: initial, reducer, validate});

function makeStorage(seed = {}) {
  const store = {...seed};
  return {
    getItem: key => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); },
    removeItem: key => { delete store[key]; },
    _store: store
  };
}

function savedFrom(engine) {
  return {version: 1, step: engine.position().step, record: engine.fork().export()};
}

test('branch storage keys are derived from the app checkpoint key and stay isolated', () => {
  assert.equal(branchStorageKey('touchcore.hero-trials.events.v2'), 'touchcore.hero-trials.events.v2.branch');
  assert.equal(branchStorageKey('touchcore.science-playground.events.v3'), 'touchcore.science-playground.events.v3.branch');
  assert.notEqual(branchStorageKey('touchcore.hero-trials.events.v2'), branchStorageKey('touchcore.science-playground.events.v3'));
});

test('a validated branch round-trips through storage without touching live state', () => {
  const storage = makeStorage();
  const engine = make();
  engine.dispatch('INC', {by: 2});
  const saved = savedFrom(engine);
  assert.equal(writeSavedBranch(storage, 'touchcore.hero-trials.events.v2', saved).ok, true);

  const live = make();
  live.dispatch('INC', {by: 7});
  const beforeState = live.getState();
  const beforeEvents = live.getEvents();
  const restored = readSavedBranch(live, storage, 'touchcore.hero-trials.events.v2');
  assert.equal(restored.ok, true);
  assert.equal(restored.step, 1);
  assert.deepEqual(restored.branch, saved.record);
  assert.deepEqual(restored.state, {count: 2});
  assert.deepEqual(live.getState(), beforeState, 'read must not mutate live state');
  assert.deepEqual(live.getEvents(), beforeEvents, 'read must not mutate live history');
});

test('corrupt JSON, wrong version and step mismatches are rejected without live mutation', () => {
  const engine = make();
  engine.dispatch('INC', {by: 1});
  const valid = savedFrom(engine);
  const storage = makeStorage({
    'touchcore.hero-trials.events.v2.branch': '{not json',
    'touchcore.science-playground.events.v3.branch': JSON.stringify({version: 1, step: 9, record: valid.record}),
    'other.branch': JSON.stringify({version: 2, step: 1, record: valid.record})
  });
  const beforeState = engine.getState();
  const beforeEvents = engine.getEvents();
  const corrupt = readSavedBranch(engine, storage, 'touchcore.hero-trials.events.v2');
  assert.equal(corrupt.ok, false);
  assert.match(corrupt.error, /not valid JSON/);
  const mismatch = readSavedBranch(engine, storage, 'touchcore.science-playground.events.v3');
  assert.equal(mismatch.ok, false);
  assert.match(mismatch.error, /step does not match/);
  const wrongVersion = readSavedBranch(engine, storage, 'other');
  assert.equal(wrongVersion.ok, false);
  assert.match(wrongVersion.error, /unsupported version/);
  assert.deepEqual(engine.getState(), beforeState);
  assert.deepEqual(engine.getEvents(), beforeEvents);
});

test('a branch from another app baseline is invalid and leaves live work untouched', () => {
  const hero = make();
  hero.dispatch('INC', {by: 1});
  const storage = makeStorage();
  writeSavedBranch(storage, 'touchcore.hero-trials.events.v2', savedFrom(hero));
  const science = createEngine({initialState: {count: 99}, reducer, validate});
  science.dispatch('SET', {value: 5});
  const beforeState = science.getState();
  const beforeEvents = science.getEvents();
  const restored = readSavedBranch(science, storage, 'touchcore.hero-trials.events.v2');
  assert.equal(restored.ok, false);
  assert.match(restored.error, /not compatible|initial state/i);
  assert.deepEqual(science.getState(), beforeState);
  assert.deepEqual(science.getEvents(), beforeEvents);
});

test('a failed write leaves the prior durable branch intact and reports failure', () => {
  const engine = make();
  engine.dispatch('INC', {by: 1});
  const storage = makeStorage();
  const key = 'touchcore.hero-trials.events.v2';
  assert.equal(writeSavedBranch(storage, key, savedFrom(engine)).ok, true);
  const prior = storage.getItem(branchStorageKey(key));

  engine.dispatch('INC', {by: 2});
  const next = savedFrom(engine);
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  const result = writeSavedBranch(storage, key, next);
  assert.equal(result.ok, false);
  assert.match(result.error, /QuotaExceededError/);
  assert.equal(storage.getItem(branchStorageKey(key)), prior, 'failed write must not replace the durable branch');
});

test('an unserializable branch is not written and prior storage survives', () => {
  const storage = makeStorage({'app.branch': '{"version":1}'});
  const circular = {version: 1, step: 0, record: {}};
  circular.record.self = circular;
  const result = writeSavedBranch(storage, 'app', circular);
  assert.equal(result.ok, false);
  assert.equal(storage.getItem('app.branch'), '{"version":1}');
});

test('a saved branch is a no-op only when it matches the live committed events', () => {
  const engine = make();
  engine.dispatch('INC', {by: 1});
  const branch = engine.fork().export();
  engine.dispatch('INC', {by: 2});
  assert.equal(savedBranchMatchesLive(engine, branch), false, 'a later live action is a real replacement');
  engine.undo();
  const afterUndoState = engine.getState();
  const afterUndoEvents = engine.getEvents();
  const afterUndoPosition = engine.position();
  assert.equal(savedBranchMatchesLive(engine, branch), true, 'the branch is the live event list again');
  assert.deepEqual(engine.getState(), afterUndoState);
  assert.deepEqual(engine.getEvents(), afterUndoEvents);
  assert.deepEqual(engine.position(), afterUndoPosition, 'the check must not consume redo');
  engine.redo();
  assert.equal(engine.getState().count, 3, 'redo survives the no-op check');
});

test('hero and science branches coexist in separate slots', () => {
  const storage = makeStorage();
  const hero = make();
  const science = make();
  hero.dispatch('INC', {by: 1});
  science.dispatch('SET', {value: 8});
  writeSavedBranch(storage, 'touchcore.hero-trials.events.v2', savedFrom(hero));
  writeSavedBranch(storage, 'touchcore.science-playground.events.v3', savedFrom(science));
  const heroRead = readSavedBranch(make(), storage, 'touchcore.hero-trials.events.v2');
  const scienceRead = readSavedBranch(make(), storage, 'touchcore.science-playground.events.v3');
  assert.equal(heroRead.ok, true);
  assert.equal(scienceRead.ok, true);
  assert.deepEqual(heroRead.state, {count: 1});
  assert.deepEqual(scienceRead.state, {count: 8});
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('toolbar persists one branch per app key and surfaces status', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /data-branch-status role="status"/);
  assert.match(js, /readSavedBranch\(engine,branchStorage,key\)/);
  assert.match(js, /writeSavedBranch\(branchStorage,key,saved\)/);
  assert.match(js, /savedBranchMatchesLive\(engine,branch\)/);
  assert.match(js, /Export versioned replay/);
  assert.match(js, /save\(key,engine\.export\(\)\)/);
  assert.match(js, /Branch point saved on this device/);
  assert.match(js, /Previous saved branch is unchanged/);
  assert.match(js, /Your live session is unchanged/);
});

test('durable branch code is in the refreshed offline cache', () => {
  const sw = read('service-worker.js');
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c46/);
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c48/);
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c49/);
});