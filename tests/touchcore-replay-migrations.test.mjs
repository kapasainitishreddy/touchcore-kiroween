import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {
  REPLAY_FORMAT,
  REPLAY_VERSION,
  MAX_MIGRATION_STEPS,
  createReplay,
  migrateReplay,
  createReplayMigrator,
  previewReplay,
  applyReplay
} from '../touchcore/core/replay-migrations.js';

const initial = {count: 0};
function reducer(state, event) {
  if (event.type === 'INC') state.count += event.payload.by;
  if (event.type === 'SET') state.count = event.payload.value;
  return state;
}
const validate = type => ['INC', 'SET'].includes(type);
const make = () => createEngine({initialState: initial, reducer, validate});
const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

test('createReplay wraps the real engine export in an explicit versioned envelope', () => {
  const engine = make();
  engine.dispatch('INC', {by: 2});
  const envelope = createReplay(engine, {app: 'hero-trials'});
  assert.equal(envelope.format, REPLAY_FORMAT);
  assert.equal(envelope.version, REPLAY_VERSION);
  assert.equal(envelope.app, 'hero-trials');
  assert.deepEqual(envelope.payload, engine.export());
  assert.equal(REPLAY_VERSION, 2);
  assert.ok(MAX_MIGRATION_STEPS <= 8);
});

test('legacy raw engine records migrate 0 -> 1 -> 2 without mutating input', () => {
  const engine = make();
  engine.dispatch('INC', {by: 1});
  const legacy = deepFreeze(engine.export());
  const result = migrateReplay(legacy, {app: 'hero-trials'});
  assert.equal(result.status, 'ok');
  assert.equal(result.fromVersion, 0);
  assert.equal(result.toVersion, 2);
  assert.deepEqual(result.migrations, [{from: 0, to: 1}, {from: 1, to: 2}]);
  assert.equal(result.record.format, REPLAY_FORMAT);
  assert.equal(result.record.version, 2);
  assert.equal(result.record.app, 'hero-trials');
  assert.deepEqual(result.record.payload, legacy);
  assert.notEqual(result.record.payload, legacy, 'migration must clone the legacy record');
});

test('version 1 envelopes migrate to the current version', () => {
  const engine = make();
  engine.dispatch('INC', {by: 3});
  const v1 = {format: REPLAY_FORMAT, version: 1, payload: engine.export()};
  const result = migrateReplay(v1, {app: 'science-playground'});
  assert.equal(result.status, 'ok');
  assert.equal(result.fromVersion, 1);
  assert.deepEqual(result.migrations, [{from: 1, to: 2}]);
  assert.equal(result.record.version, 2);
  assert.equal(result.record.app, 'science-playground');
  assert.deepEqual(result.record.payload, v1.payload);
});

test('current versioned replays need no migration', () => {
  const engine = make();
  const envelope = createReplay(engine, {app: 'hero-trials'});
  const result = migrateReplay(envelope, {app: 'hero-trials'});
  assert.equal(result.status, 'ok');
  assert.equal(result.fromVersion, 2);
  assert.deepEqual(result.migrations, []);
});

test('migration is bounded and rejects future versions', () => {
  const chain = {
    0: {to: 1, migrate: record => ({...record, version: 1})},
    1: {to: 2, migrate: record => ({...record, version: 2})}
  };
  const limited = createReplayMigrator(chain, {maxSteps: 1});
  const bounded = limited({format: REPLAY_FORMAT, version: 0, payload: {}});
  assert.equal(bounded.status, 'error');
  assert.match(bounded.error, /1-step limit/);
  const complete = createReplayMigrator(chain, {maxSteps: 2})({format: REPLAY_FORMAT, version: 0, payload: {}});
  assert.equal(complete.status, 'ok');
  assert.deepEqual(complete.migrations, [{from: 0, to: 1}, {from: 1, to: 2}]);
  assert.throws(() => createReplayMigrator(chain, {maxSteps: 0}), /Invalid migration step limit/);
  const future = migrateReplay({format: REPLAY_FORMAT, version: 3, payload: {}}, {app: 'hero-trials'});
  assert.equal(future.status, 'error');
  assert.match(future.error, /version 3/);
});

test('preview and apply round-trip a versioned replay through a real engine', () => {
  const source = make();
  source.dispatch('INC', {by: 2});
  source.dispatch('SET', {value: 7});
  const envelope = createReplay(source, {app: 'hero-trials'});
  const target = make();
  target.dispatch('INC', {by: 9});
  const beforeState = target.getState();
  const beforeEvents = target.getEvents();
  const preview = previewReplay(envelope, target, {app: 'hero-trials'});
  assert.equal(preview.status, 'compatible');
  assert.equal(preview.eventCount, 2);
  assert.deepEqual(preview.state, {count: 7});
  assert.deepEqual(target.getState(), beforeState, 'preview must not mutate live state');
  assert.deepEqual(target.getEvents(), beforeEvents, 'preview must not mutate live events');
  const applied = applyReplay(envelope, target, {app: 'hero-trials'});
  assert.equal(applied.status, 'applied');
  assert.deepEqual(target.getState(), {count: 7});
  assert.deepEqual(target.getEvents(), source.getEvents());
});

test('legacy import previews and applies without a separate conversion step', () => {
  const source = make();
  source.dispatch('INC', {by: 4});
  const legacy = source.export();
  const target = make();
  const preview = previewReplay(legacy, target, {app: 'hero-trials'});
  assert.equal(preview.status, 'compatible');
  assert.equal(preview.fromVersion, 0);
  assert.deepEqual(preview.migrations, [{from: 0, to: 1}, {from: 1, to: 2}]);
  const applied = applyReplay(legacy, target, {app: 'hero-trials'});
  assert.equal(applied.status, 'applied');
  assert.deepEqual(target.getState(), {count: 4});
});

test('future, malformed, foreign and wrong-app replays never mutate state', () => {
  const engine = make();
  engine.dispatch('INC', {by: 5});
  const snapshot = () => ({state: engine.getState(), events: engine.getEvents()});
  const before = snapshot();
  const future = {...createReplay(engine, {app: 'hero-trials'}), version: 3};
  const malformed = {format: REPLAY_FORMAT, version: 2, app: 'hero-trials', payload: {schema: 'touchcore-events-v1', initialState: {count: 0}, events: [{type: 'NOPE', payload: {}}]}};
  const wrongApp = createReplay(engine, {app: 'science-playground'});
  for (const input of [null, {format: 'other', version: 1}, future, malformed, wrongApp]) {
    const preview = previewReplay(input, engine, {app: 'hero-trials'});
    assert.equal(preview.status, 'error', JSON.stringify(input));
    const applied = applyReplay(input, engine, {app: 'hero-trials'});
    assert.equal(applied.status, 'error', JSON.stringify(input));
    assert.deepEqual(snapshot(), before, 'state changed for ' + JSON.stringify(input));
  }
  const foreign = createReplay(createEngine({initialState: {count: 99}, reducer, validate}), {app: 'hero-trials'});
  const result = applyReplay(foreign, engine, {app: 'hero-trials'});
  assert.equal(result.status, 'error');
  assert.match(result.error, /initial state|compatible/i);
  assert.deepEqual(snapshot(), before);
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('toolbar exposes preview, apply and cancel with no direct import on file selection', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /data-replay-export/);
  assert.match(js, /data-replay-apply/);
  assert.match(js, /data-replay-cancel/);
  assert.match(js, /data-replay-status role="status"/);
  assert.match(js, /previewReplay\(parsed,engine/);
  assert.match(js, /applyReplay\(pendingReplay,engine/);
  const importHandler = js.slice(js.indexOf("root.querySelector('[data-import]')"));
  assert.doesNotMatch(importHandler, /engine\.import\(/);
});

test('both app export buttons write versioned replays', () => {
  for (const app of ['hero-trials', 'science-playground']) {
    const js = read(`touchcore/apps/${app}/app.js`);
    assert.match(js, /createReplay\(engine/);
    assert.match(js, /replay\.json/);
  }
});

test('versioned replay module is in the offline cache allowlist', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /"touchcore\/core\/replay-migrations\.js"/);
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c41/);
  const css = read('shared/base.css');
  assert.match(css, /\.replay-tools\{/);
  assert.match(css, /\.replay-tools summary\{[^}]*min-height:44px/);
});