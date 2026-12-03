import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {buildScenarioBlueprint, validateScenarioPack, runScenarioCase} from '../touchcore/core/scenario-packs.js';
import {traceFromRecord} from '../touchcore/core/toolbar.js';
import {initial as heroInitial, moveHero, validateHeroEvent} from '../touchcore/apps/hero-trials/game.js';
import {initial as labInitial, reduceLab, validateLabEvent} from '../touchcore/apps/science-playground/lab.js';

const heroAdapter = {id: 'hero-trials', initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent};
const labAdapter = {id: 'science-playground', initialState: labInitial, reducer: reduceLab, validate: validateLabEvent};
const makeHero = () => createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
const makeLab = () => createEngine({initialState: labInitial, reducer: reduceLab, validate: validateLabEvent});

function liveSnapshot(engine) {
  return {state: engine.getState(), events: engine.getEvents(), position: engine.position(), canRedo: engine.canRedo()};
}
function assertLiveUnchanged(engine, before, label) {
  assert.deepEqual(engine.getState(), before.state, label + ' state');
  assert.deepEqual(engine.getEvents(), before.events, label + ' events');
  assert.deepEqual(engine.position(), before.position, label + ' position');
  assert.equal(engine.canRedo(), before.canRedo, label + ' redo');
}

test('hero blueprint serializes the exact prefix and expected states and runs in isolation', () => {
  const engine = makeHero();
  engine.dispatch('MOVE', {direction: 'right'});
  engine.dispatch('MOVE', {direction: 'up'});
  const trace = engine.trace();
  const traceBefore = structuredClone(trace);
  const before = liveSnapshot(engine);
  const result = buildScenarioBlueprint({
    adapter: heroAdapter,
    trace,
    index: 2,
    id: 'daedalus-hero-trials-step-2',
    title: 'Daedalus blueprint · Hero Trials · step 2',
    description: 'One recorded replay prefix with expected states.',
    backstory: 'A blueprint someone else can reproduce. This file includes recorded inputs and state, so share it intentionally.'
  });
  assert.equal(result.ok, true);
  const pack = result.pack;
  assert.equal(pack.format, 'touchcore-scenario-pack');
  assert.equal(pack.version, 1);
  assert.equal(pack.cases.length, 1);
  const scenario = pack.cases[0];
  assert.equal(scenario.app, 'hero-trials');
  assert.deepEqual(scenario.actions, [
    {type: 'MOVE', payload: {direction: 'right'}},
    {type: 'MOVE', payload: {direction: 'up'}}
  ]);
  assert.equal(scenario.expected.length, 3);
  assert.deepEqual(scenario.expected[0], {step: 0, state: trace[0].state});
  assert.deepEqual(scenario.expected[2], {step: 2, state: trace[2].state});
  assert.equal(validateScenarioPack(pack).ok, true);
  assert.equal(runScenarioCase(pack, heroAdapter).status, 'success');
  const demo = runScenarioCase(pack, heroAdapter, {deliberateMismatch: true});
  assert.equal(demo.status, 'mismatch');
  assert.equal(demo.firstMismatch.step, 1);
  assert.deepEqual(trace, traceBefore, 'builder must not mutate the displayed trace');
  assertLiveUnchanged(engine, before, 'hero blueprint');
});

test('science blueprint runs from the real lab reducer and includes the initial state', () => {
  const engine = makeLab();
  engine.dispatch('NUDGE', {value: 0.5});
  engine.dispatch('SET_MASS', {value: 6});
  const trace = engine.trace();
  const before = liveSnapshot(engine);
  const result = buildScenarioBlueprint({
    adapter: labAdapter,
    trace,
    index: 2,
    id: 'daedalus-science-playground-step-2',
    title: 'Daedalus blueprint · Science Playground · step 2'
  });
  assert.equal(result.ok, true);
  const scenario = result.pack.cases[0];
  assert.equal(scenario.app, 'science-playground');
  assert.deepEqual(scenario.actions, [
    {type: 'NUDGE', payload: {value: 0.5}},
    {type: 'SET_MASS', payload: {value: 6}}
  ]);
  assert.deepEqual(scenario.expected[0], {step: 0, state: trace[0].state});
  assert.deepEqual(scenario.expected[2], {step: 2, state: trace[2].state});
  const run = runScenarioCase(result.pack, labAdapter);
  assert.equal(run.status, 'success');
  assert.equal(run.message, 'All 2 actions matched the expected states.');
  assertLiveUnchanged(engine, before, 'science blueprint');
});

test('blueprint can be built from a saved branch trace without touching live redo', () => {
  const engine = makeHero();
  engine.dispatch('MOVE', {direction: 'right'});
  const record = engine.fork().export();
  engine.dispatch('MOVE', {direction: 'down'});
  engine.undo();
  const branchTrace = traceFromRecord(engine, record);
  const before = liveSnapshot(engine);
  assert.equal(before.canRedo, true);
  const result = buildScenarioBlueprint({
    adapter: heroAdapter,
    trace: branchTrace,
    index: 1,
    id: 'daedalus-branch-step-1',
    title: 'Daedalus blueprint · saved branch'
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.pack.cases[0].actions, [{type: 'MOVE', payload: {direction: 'right'}}]);
  assert.equal(runScenarioCase(result.pack, heroAdapter).status, 'success');
  assertLiveUnchanged(engine, before, 'saved branch blueprint');
});

test('blueprint rejects step zero, too many events, oversize packs and unavailable apps', () => {
  const hero = makeHero();
  const trace = hero.trace();
  const zero = buildScenarioBlueprint({adapter: heroAdapter, trace, index: 0, id: 'zero', title: 'Zero'});
  assert.equal(zero.ok, false);
  assert.match(zero.error, /at least one recorded action/);

  const lab = makeLab();
  for (let index = 0; index < 26; index++) lab.dispatch('NUDGE', {value: 0.5});
  const longTrace = lab.trace();
  const oversize = buildScenarioBlueprint({adapter: labAdapter, trace: longTrace, index: 26, id: 'long', title: 'Long'});
  assert.equal(oversize.ok, false);
  assert.match(oversize.error, /25/);

  const hugeTrace = [
    {step: 0, state: {blob: 'x'.repeat(70000)}},
    {step: 1, event: {type: 'X', payload: {}}, state: {blob: 'y'.repeat(70000)}}
  ];
  const huge = buildScenarioBlueprint({adapter: heroAdapter, trace: hugeTrace, index: 1, id: 'huge', title: 'Huge'});
  assert.equal(huge.ok, false);
  assert.match(huge.error, /64 KB/);

  const unavailable = buildScenarioBlueprint({adapter: {id: ''}, trace: hero.trace(), index: 0, id: 'x', title: 'X'});
  assert.equal(unavailable.ok, false);
  assert.match(unavailable.error, /unavailable/);

  const missing = buildScenarioBlueprint({adapter: heroAdapter, trace: [{step: 0, state: heroInitial}, {step: 1, state: heroInitial}], index: 1, id: 'missing', title: 'Missing'});
  assert.equal(missing.ok, false);
  assert.match(missing.error, /missing an action/);
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('blueprint action is wired inside the replay inspector with useful feedback', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /data-blueprint/);
  assert.match(js, /Download scenario blueprint/);
  assert.match(js, /buildScenarioBlueprint\(\{/);
  assert.match(js, /Blueprint not downloaded: /);
  assert.match(js, /recorded inputs and state, so share it intentionally/);
  assert.match(js, /Reopen it with Midnight Drill in a fresh browser/);
  const handler = js.match(/blueprintButton\.addEventListener\('click',\(\)=>\{[\s\S]*?\n  \}\);/)[0];
  assert.doesNotMatch(handler, /engine\.(seek|undo|redo|dispatch|import)\(|\bsave\(|\bload\(|localStorage/);
});