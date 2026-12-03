import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {buildRegressionReport, parseScenarioPack, runScenarioCase, validateScenarioPack} from '../touchcore/core/scenario-packs.js';
import {
  MIDNIGHT_DRILL_PACK,
  SAMPLE_FAILURES,
  SAMPLE_LABEL,
  getMidnightDrillPack,
  getMidnightDrillSamplePack,
  midnightDrillJson
} from '../touchcore/midnight-drill-pack.js';
import {initial as heroInitial, moveHero, validateHeroEvent} from '../touchcore/apps/hero-trials/game.js';
import {initial as labInitial, reduceLab, validateLabEvent} from '../touchcore/apps/science-playground/lab.js';

const adapters = [
  {id: 'hero-trials', initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent},
  {id: 'science-playground', initialState: labInitial, reducer: reduceLab, validate: validateLabEvent}
];
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('the failing sample is the real fixture with exactly one changed expectation per app', () => {
  const fixture = getMidnightDrillPack();
  const sample = getMidnightDrillSamplePack();
  assert.equal(validateScenarioPack(sample).ok, true);
  assert.equal(sample.cases.length, fixture.cases.length);
  for (const [index, scenario] of sample.cases.entries()) {
    const original = fixture.cases[index];
    const failure = SAMPLE_FAILURES[scenario.app];
    assert.deepEqual(scenario.actions, original.actions, 'same real actions');
    assert.ok(scenario.title.startsWith(SAMPLE_LABEL + ' · '));
    assert.ok(scenario.backstory.startsWith(SAMPLE_LABEL + '. '));
    assert.match(scenario.id, /-sample$/);
    for (const [step, entry] of scenario.expected.entries()) {
      const before = original.expected[step].state;
      if (step !== failure.step) { assert.deepEqual(entry.state, before, 'step ' + step + ' unchanged'); continue; }
      const changed = Object.keys(before).filter(key => JSON.stringify(before[key]) !== JSON.stringify(entry.state[key]));
      assert.deepEqual(changed, [failure.field]);
      assert.equal(entry.state[failure.field], failure.expected);
    }
  }
  assert.deepEqual(getMidnightDrillPack(), JSON.parse(midnightDrillJson()), 'the passing built-in pack is not mutated');
  assert.equal(MIDNIGHT_DRILL_PACK.cases[0].expected[2].state.energy, 3);
});

test('each app gets a genuine field-level failure from the normal matcher, and the built-in pack still passes', () => {
  const expectations = {
    'hero-trials': {step: 2, action: {type: 'MOVE', payload: {direction: 'up'}}, diffs: [{path: 'state.energy', kind: 'changed', expectedPresent: true, actualPresent: true, expected: 2, actual: 3}]},
    'science-playground': {step: 3, action: {type: 'SET_MASS', payload: {value: 6}}, diffs: [{path: 'state.message', kind: 'changed', expectedPresent: true, actualPresent: true, expected: 'At source mass 6.0 and probe distance 5.0, relative signal = 0.20.', actual: 'At source mass 6.0 and probe distance 5.0, relative signal = 0.24.'}]}
  };
  for (const adapter of adapters) {
    assert.equal(runScenarioCase(getMidnightDrillPack(), adapter).status, 'success');
    const pack = getMidnightDrillSamplePack();
    const result = runScenarioCase(pack, adapter);
    assert.equal(result.status, 'mismatch');
    assert.equal(result.demonstration, null, 'not the deliberate sentinel path');
    const built = buildRegressionReport({pack, result, adapter});
    assert.equal(built.ok, true, built.error);
    const want = expectations[adapter.id];
    assert.equal(built.report.step, want.step);
    assert.deepEqual(built.report.action, want.action);
    assert.deepEqual(built.report.diffs, want.diffs);
    assert.equal(built.report.demonstration, false);
    assert.ok(built.report.pack.cases[0].actions.length < pack.cases[0].actions.length, 'the export is a shortened prefix');
    assert.ok(built.report.pack.cases[0].title.includes(SAMPLE_LABEL), 'the export stays labelled as a sample');
    assert.ok(built.report.pack.cases[0].backstory.startsWith(SAMPLE_LABEL));
    const reopened = parseScenarioPack(built.report.json);
    assert.equal(reopened.ok, true);
    const again = buildRegressionReport({pack: reopened.pack, result: runScenarioCase(reopened.pack, adapter), adapter});
    assert.equal(again.ok, true, again.error);
    assert.equal(again.report.json, built.report.json, 'the shortened export re-imports identically');
  }
});

test('running the sample never touches a live engine', () => {
  const live = createEngine({initialState: labInitial, reducer: reduceLab, validate: validateLabEvent});
  live.dispatch('NUDGE', {value: 0.5});
  live.dispatch('NUDGE', {value: 0.5});
  live.undo();
  const before = {state: live.getState(), events: live.getEvents(), position: live.position(), redo: live.canRedo()};
  const pack = getMidnightDrillSamplePack();
  buildRegressionReport({pack, result: runScenarioCase(pack, adapters[1]), adapter: adapters[1]});
  assert.deepEqual({state: live.getState(), events: live.getEvents(), position: live.position(), redo: live.canRedo()}, before);
});

test('old imported cases and stale sample results are handled', () => {
  const hero = adapters[0];
  const old = JSON.parse(midnightDrillJson());
  old.cases[0].expected[1].state.x = 4;
  const oldPack = parseScenarioPack(JSON.stringify(old)).pack;
  const oldResult = runScenarioCase(oldPack, hero);
  assert.equal(buildRegressionReport({pack: oldPack, result: oldResult, adapter: hero}).report.step, 1, 'a user file still reports on its own');
  const sample = getMidnightDrillSamplePack();
  const sampleResult = runScenarioCase(sample, hero);
  assert.match(buildRegressionReport({pack: oldPack, result: sampleResult, adapter: hero}).error, /stale/);
  assert.match(buildRegressionReport({pack: sample, result: oldResult, adapter: hero}).error, /stale/);
  assert.match(buildRegressionReport({pack: getMidnightDrillPack(), result: sampleResult, adapter: hero}).error, /stale/);
});

test('the sample is reachable from the drill and named on the landing quickstart', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /<button class="btn ghost" data-drill-sample type="button">Run failing sample<\/button><button class="btn ghost" data-drill-demo/);
  assert.match(js, /Run failing sample shows a real field-level failure report with no file needed\./);
  assert.match(js, /<h5 class="eyebrow" id="drill-report-title" tabindex="-1">Regression report<\/h5>/);
  const handler = js.slice(js.indexOf("root.querySelector('[data-drill-sample]')"), js.indexOf("root.querySelector('[data-drill-demo]').addEventListener"));
  assert.match(handler, /runDrill\(getMidnightDrillSamplePack\(\),\{label:SAMPLE_LABEL\+':'\}\)/);
  assert.match(handler, /heading\.focus\(\{preventScroll:true\}\)/);
  assert.doesNotMatch(handler, /deliberateMismatch|demo:true|engine\.|localStorage|drillFile/);
  assert.match(js, /data-drill-status role="status"/, 'status stays a native live region');
  const landing = read('touchcore/index.html');
  assert.match(landing, /use Midnight Drill below\. In either app, Midnight Drill’s Run failing sample button shows a real field-level failure report with no file needed\./);
  const sw = read('service-worker.js');
  assert.match(sw, /"touchcore\/midnight-drill-pack\.js",?\r?\n/);
});