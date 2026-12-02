import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {
  SCENARIO_PACK_FORMAT,
  SCENARIO_PACK_VERSION,
  MAX_PACK_BYTES,
  MAX_PACK_CASES,
  MAX_CASE_ACTIONS,
  validateScenarioPack,
  parseScenarioPack,
  selectScenarioCase,
  firstStateMismatch,
  runScenarioCase
} from '../touchcore/core/scenario-packs.js';
import {getMidnightDrillPack, midnightDrillJson} from '../touchcore/midnight-drill-pack.js';
import {initial as heroInitial, moveHero, validateHeroEvent} from '../touchcore/apps/hero-trials/game.js';
import {initial as labInitial, reduceLab, validateLabEvent} from '../touchcore/apps/science-playground/lab.js';

const heroAdapter = {id: 'hero-trials', initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent};
const scienceAdapter = {id: 'science-playground', initialState: labInitial, reducer: reduceLab, validate: validateLabEvent};

function clone(value) {
  return structuredClone(value);
}

test('built-in pack is valid, versioned and contains one case per app', () => {
  const pack = getMidnightDrillPack();
  assert.equal(pack.format, SCENARIO_PACK_FORMAT);
  assert.equal(pack.version, SCENARIO_PACK_VERSION);
  assert.equal(pack.id, 'midnight-drill');
  assert.deepEqual(pack.cases.map(c => c.app).sort(), ['hero-trials', 'science-playground']);
  for (const scenario of pack.cases) {
    assert.ok(scenario.actions.length > 0 && scenario.actions.length <= MAX_CASE_ACTIONS);
    assert.equal(scenario.expected.length, scenario.actions.length + 1);
    assert.equal(scenario.expected[0].step, 0);
  }
  assert.deepEqual(JSON.parse(midnightDrillJson()), pack, 'download must use the same validated object');
});

test('built-in Hero case runs against the real reducer and matches every expected state', () => {
  const result = runScenarioCase(getMidnightDrillPack(), heroAdapter);
  assert.equal(result.status, 'success');
  assert.equal(result.caseId, 'crypt-ward');
  assert.equal(result.steps, 4);
  assert.equal(result.firstMismatch, null);
  assert.match(result.backstory, /keeper/);
  assert.equal(result.trace.at(-1).state.runestones.includes('1,3'), true);
  assert.equal(result.trace.at(-1).state.guardian, 1);
});

test('built-in Science case runs against the real reducer and matches every expected state', () => {
  const result = runScenarioCase(getMidnightDrillPack(), scienceAdapter);
  assert.equal(result.status, 'success');
  assert.equal(result.caseId, 'probe-calibration');
  assert.equal(result.steps, 4);
  assert.equal(result.trace.at(-1).state.distance, 5);
  assert.equal(result.trace.at(-1).state.mass, 6);
  assert.equal(result.trace.at(-1).state.log.length, 1);
});

test('the same pack selects only the opening app case', () => {
  const pack = getMidnightDrillPack();
  const hero = selectScenarioCase(pack, 'hero-trials');
  const science = selectScenarioCase(pack, 'science-playground');
  assert.equal(hero.ok, true);
  assert.equal(science.ok, true);
  assert.equal(hero.scenario.id, 'crypt-ward');
  assert.equal(science.scenario.id, 'probe-calibration');
  assert.notEqual(hero.scenario, science.scenario);
});

test('the downloaded pack reopens through the same parser in both apps', () => {
  const parsed = parseScenarioPack(midnightDrillJson());
  assert.equal(parsed.ok, true);
  assert.equal(runScenarioCase(parsed.pack, heroAdapter).status, 'success');
  assert.equal(runScenarioCase(parsed.pack, scienceAdapter).status, 'success');
});

test('an action rejected by app validation stops the drill at that step', () => {
  const pack = clone(getMidnightDrillPack());
  pack.cases[0].actions[1] = {type: 'NOT_A_REAL_ACTION', payload: {}};
  const result = runScenarioCase(pack, heroAdapter);
  assert.equal(result.status, 'error');
  assert.equal(result.stage, 'action');
  assert.equal(result.step, 2);
  assert.match(result.error, /rejected by app validation/);
});

test('deliberate mismatch demo changes only the expectation and finds the first step', () => {
  const pack = getMidnightDrillPack();
  const before = clone(pack);
  const result = runScenarioCase(pack, heroAdapter, {deliberateMismatch: true});
  assert.equal(result.status, 'mismatch');
  assert.equal(result.firstMismatch.step, 1);
  assert.equal(result.demonstration.step, 1);
  assert.deepEqual(result.firstMismatch.expected, {__midnightDrill: 'deliberate expectation mismatch'});
  assert.deepEqual(pack, before, 'the pack and its actions must not be mutated');
  assert.deepEqual(result.trace[1].state, before.cases[0].expected[1].state, 'actual actions still ran unchanged');
});

test('runner never touches the live engine or its history', () => {
  const live = createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
  live.dispatch('MOVE', {direction: 'right'});
  const beforeState = live.getState();
  const beforeEvents = live.getEvents();
  const result = runScenarioCase(getMidnightDrillPack(), heroAdapter);
  assert.equal(result.status, 'success');
  assert.deepEqual(live.getState(), beforeState);
  assert.deepEqual(live.getEvents(), beforeEvents);
});

test('malformed, oversized, missing and wrong-app packs are rejected', () => {
  assert.equal(parseScenarioPack('{nope').ok, false);
  assert.match(parseScenarioPack('{nope').error, /not valid JSON/);
  const huge = '{"format":"touchcore-scenario-pack","pad":"' + 'x'.repeat(MAX_PACK_BYTES) + '"}';
  assert.equal(parseScenarioPack(huge).ok, false);
  assert.match(parseScenarioPack(huge).error, /64 KB/);
  const wrongVersion = clone(getMidnightDrillPack());
  wrongVersion.version = 99;
  assert.equal(validateScenarioPack(wrongVersion).ok, false);
  assert.match(validateScenarioPack(wrongVersion).error, /version: 99/);
  const heroOnly = clone(getMidnightDrillPack());
  heroOnly.cases = [heroOnly.cases[0]];
  assert.equal(validateScenarioPack(heroOnly).ok, true);
  const missing = selectScenarioCase(heroOnly, 'science-playground');
  assert.equal(missing.ok, false);
  assert.match(missing.error, /no case for science-playground/);
  const result = runScenarioCase(heroOnly, scienceAdapter);
  assert.equal(result.status, 'error');
  assert.equal(result.stage, 'app');
});

test('pack validation enforces bounds and safe JSON keys', () => {
  const tooManyActions = clone(getMidnightDrillPack());
  tooManyActions.cases[0].actions = Array.from({length: MAX_CASE_ACTIONS + 1}, () => ({type: 'FOCUS', payload: {}}));
  assert.equal(validateScenarioPack(tooManyActions).ok, false);
  assert.match(validateScenarioPack(tooManyActions).error, /at most 25 actions/);
  const tooManyCases = clone(getMidnightDrillPack());
  tooManyCases.cases = Array.from({length: MAX_PACK_CASES + 1}, (_, i) => ({...clone(tooManyCases.cases[0]), id: 'case-' + i, app: 'app-' + i}));
  assert.equal(validateScenarioPack(tooManyCases).ok, false);
  assert.match(validateScenarioPack(tooManyCases).error, /between 1 and 8 cases/);
  const badExpected = clone(getMidnightDrillPack());
  badExpected.cases[0].expected.pop();
  assert.equal(validateScenarioPack(badExpected).ok, false);
  const polluted = JSON.parse('{"format":"touchcore-scenario-pack","version":1,"id":"x","title":"x","cases":[{"app":"hero-trials","id":"x","title":"x","actions":[],"expected":[{"step":0,"state":{"__proto__":{"polluted":true}}}]}]}');
  assert.equal(validateScenarioPack(polluted).ok, false);
  assert.match(validateScenarioPack(polluted).error, /forbidden key/);
});

test('firstStateMismatch locates the exact step and side', () => {
  const mismatch = firstStateMismatch(
    [{step: 0, state: {n: 0}}, {step: 1, state: {n: 1}}],
    [{step: 0, state: {n: 0}}, {step: 1, state: {n: 2}}]
  );
  assert.equal(mismatch.step, 1);
  assert.equal(mismatch.kind, 'state');
  assert.deepEqual(mismatch.expected, {n: 2});
  assert.deepEqual(mismatch.actual, {n: 1});
  assert.equal(firstStateMismatch([{step: 0, state: {n: 0}}], [{step: 0, state: {n: 0}}]), null);
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('both apps pass their real initial state, reducer and validator to the shared runner', () => {
  const hero = read('touchcore/apps/hero-trials/app.js');
  const science = read('touchcore/apps/science-playground/app.js');
  assert.match(hero, /scenario:\{id:REGRESSION_APPS\.hero\.appId,initialState:initial,reducer:moveHero,validate:validateHeroEvent\}/);
  assert.match(science, /scenario:\{id:REGRESSION_APPS\.science\.appId,initialState:initial,reducer:reduceLab,validate:validateLabEvent\}/);
  assert.match(hero, /from '\.\.\/\.\.\/core\/regression-export\.js'/);
  assert.match(science, /from '\.\.\/\.\.\/core\/regression-export\.js'/);
});

test('toolbar exposes the built-in, download, mismatch demo and open-pack workflow', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /data-drill-run/);
  assert.match(js, /data-drill-download/);
  assert.match(js, /data-drill-demo/);
  assert.match(js, /data-drill-file/);
  assert.match(js, /data-drill-status role="status"/);
  assert.match(js, /runScenarioCase/);
  assert.match(js, /live state and history verified untouched/i);
});

test('scenario modules are offline-cached and contain no dynamic execution', () => {
  const sw = read('service-worker.js');
  for (const file of ['scenario-packs.js', 'state-equality.js']) {
    assert.match(sw, new RegExp('"touchcore/core/' + file.replace('.', '\.') + '"'));
  }
  assert.match(sw, /"touchcore\/midnight-drill-pack\.js"/);
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c43/);
  for (const file of ['scenario-packs.js', 'state-equality.js']) {
    const source = read('touchcore/core/' + file);
    assert.doesNotMatch(source, /\beval\s*\(/);
    assert.doesNotMatch(source, /new Function/);
    assert.doesNotMatch(source, /from\s+['"][^'"]*apps\//);
  }
  const packSource = read('touchcore/midnight-drill-pack.js');
  assert.doesNotMatch(packSource, /\beval\s*\(/);
  assert.doesNotMatch(packSource, /new Function/);
});