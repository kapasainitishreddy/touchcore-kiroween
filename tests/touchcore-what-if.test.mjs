import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {forkAtSnapshot, whatIfFromSnapshot, traceFromRecord} from '../touchcore/core/toolbar.js';
import {initial as heroInitial, moveHero, validateHeroEvent} from '../touchcore/apps/hero-trials/game.js';
import {initial as labInitial, reduceLab, validateLabEvent} from '../touchcore/apps/science-playground/lab.js';

const makeHero = () => createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
const makeLab = () => createEngine({initialState: labInitial, reducer: reduceLab, validate: validateLabEvent});
const move = direction => ({label: 'Move ' + direction, event: {type: 'MOVE', payload: {direction}}});
const nudge = (label, value) => ({label, event: {type: 'NUDGE', payload: {value}}});

function liveSnapshot(engine) {
  return {state: engine.getState(), events: engine.getEvents(), position: engine.position(), canRedo: engine.canRedo()};
}
function assertLiveUnchanged(engine, before, label) {
  assert.deepEqual(engine.getState(), before.state, label + ' state');
  assert.deepEqual(engine.getEvents(), before.events, label + ' events');
  assert.deepEqual(engine.position(), before.position, label + ' position');
  assert.equal(engine.canRedo(), before.canRedo, label + ' redo');
}

test('forkAtSnapshot restores the exact live prefix on an isolated fork', () => {
  const engine = makeHero();
  engine.dispatch('MOVE', {direction: 'right'});
  engine.dispatch('MOVE', {direction: 'down'});
  const trace = engine.trace();
  const before = liveSnapshot(engine);
  const fork = forkAtSnapshot(engine, trace, 1);
  assert.deepEqual(fork.getState(), trace[1].state);
  assert.deepEqual(fork.getEvents(), [{type: 'MOVE', payload: {direction: 'right'}}]);
  assertLiveUnchanged(engine, before, 'live prefix');
});

test('forkAtSnapshot restores a saved branch prefix, not the current live route', () => {
  const engine = makeHero();
  engine.dispatch('MOVE', {direction: 'right'});
  const record = engine.fork().export();
  engine.dispatch('MOVE', {direction: 'down'});
  engine.dispatch('MOVE', {direction: 'left'});
  const branchTrace = traceFromRecord(engine, record);
  const before = liveSnapshot(engine);
  const fork = forkAtSnapshot(engine, branchTrace, 1);
  assert.deepEqual(fork.getState(), branchTrace[1].state);
  assert.deepEqual(fork.getEvents(), [{type: 'MOVE', payload: {direction: 'right'}}]);
  assertLiveUnchanged(engine, before, 'saved branch prefix');
});

test('whatIfFromSnapshot tries one alternate action without touching live state', () => {
  const engine = makeHero();
  engine.dispatch('MOVE', {direction: 'right'});
  const trace = engine.trace();
  const before = liveSnapshot(engine);
  const result = whatIfFromSnapshot(engine, trace, 1, move('up'));
  assert.equal(result.accepted, true);
  assert.equal(result.blocked, false);
  assert.equal(result.label, 'Move up');
  assert.equal(result.state.y, 3);
  assert.deepEqual(result.changes.find(change => change.field === 'y'), {field: 'y', from: 4, to: 3});
  assert.equal(result.recordedNext, null);
  assertLiveUnchanged(engine, before, 'what-if');
});

test('whatIfFromSnapshot reports the recorded next action when one exists', () => {
  const engine = makeHero();
  engine.dispatch('MOVE', {direction: 'right'});
  engine.dispatch('MOVE', {direction: 'down'});
  const trace = engine.trace();
  const result = whatIfFromSnapshot(engine, trace, 1, move('left'));
  assert.deepEqual(result.recordedNext, {type: 'MOVE', payload: {direction: 'down'}});
});

test('whatIfFromSnapshot makes same-value outcomes explicit', () => {
  const engine = makeLab();
  engine.dispatch('SET_DISTANCE', {value: 10});
  const trace = engine.trace();
  const before = liveSnapshot(engine);
  const result = whatIfFromSnapshot(engine, trace, 1, nudge('Farther', 0.5));
  assert.equal(result.accepted, true);
  assert.equal(result.blocked, false);
  assert.equal(result.state.distance, 10);
  assert.deepEqual(result.changes, []);
  assertLiveUnchanged(engine, before, 'same value');
});

test('whatIfFromSnapshot reports blocked actions clearly', () => {
  const engine = makeHero();
  const trace = engine.trace();
  const before = liveSnapshot(engine);
  const result = whatIfFromSnapshot(engine, trace, 0, {label: 'Move nowhere', event: {type: 'MOVE', payload: {direction: 'nowhere'}}});
  assert.equal(result.accepted, false);
  assert.equal(result.blocked, true);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.state, trace[0].state);
  assertLiveUnchanged(engine, before, 'blocked');
});

test('whatIfFromSnapshot works from a saved branch while live redo stays intact', () => {
  const engine = makeHero();
  engine.dispatch('MOVE', {direction: 'right'});
  const record = engine.fork().export();
  engine.dispatch('MOVE', {direction: 'down'});
  engine.undo();
  const branchTrace = traceFromRecord(engine, record);
  const before = liveSnapshot(engine);
  assert.equal(before.canRedo, true);
  const result = whatIfFromSnapshot(engine, branchTrace, 1, move('up'));
  assert.equal(result.accepted, true);
  assert.equal(result.state.y, 3);
  assertLiveUnchanged(engine, before, 'branch with redo');
});

test('whatIfFromSnapshot rejects a malformed alternate action', () => {
  const engine = makeHero();
  const trace = engine.trace();
  assert.throws(() => whatIfFromSnapshot(engine, trace, 0, null), /valid alternate action/);
  assert.throws(() => whatIfFromSnapshot(engine, trace, 0, {label: 'Broken'}), /valid alternate action/);
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('what-if UI is wired to app-provided actions and isolated snapshots', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /data-what-if-actions/);
  assert.match(js, /aria-label="Try one alternate action"/);
  assert.match(js, /whatIfFromSnapshot\(engine,theaterTrace,theaterIndex,action\)/);
  assert.match(js, /clearWhatIf\(\)/);
  assert.match(js, /theaterCapturedSignature/);
  assert.match(js, /Live route changed — showing the captured replay/);
  const helper = js.match(/export function whatIfFromSnapshot[\s\S]*?\n}/)[0];
  assert.doesNotMatch(helper, /\.seek\(|\.undo\(|\.redo\(|localStorage|\bsave\(|\bload\(/);
  const hero = read('touchcore/apps/hero-trials/app.js');
  assert.match(hero, /actions:\[/);
  for (const direction of ['up', 'down', 'left', 'right']) assert.ok(hero.includes("direction:'" + direction + "'"), direction);
  const science = read('touchcore/apps/science-playground/app.js');
  assert.match(science, /label:'Nearer',event:\{type:'NUDGE',payload:\{value:-\.5\}\}/);
  assert.match(science, /label:'Farther',event:\{type:'NUDGE',payload:\{value:\.5\}\}/);
});