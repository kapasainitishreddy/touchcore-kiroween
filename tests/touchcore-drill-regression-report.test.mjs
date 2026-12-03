import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {
  DELIBERATE_MISMATCH_STATE,
  diffStates,
  formatDiffValue,
  buildRegressionReport,
  parseScenarioPack,
  runScenarioCase,
  validateScenarioPack
} from '../touchcore/core/scenario-packs.js';
import {midnightDrillJson} from '../touchcore/midnight-drill-pack.js';
import {initial as heroInitial, moveHero, validateHeroEvent} from '../touchcore/apps/hero-trials/game.js';
import {initial as labInitial, reduceLab, validateLabEvent} from '../touchcore/apps/science-playground/lab.js';

const hero = {id: 'hero-trials', initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent};
const science = {id: 'science-playground', initialState: labInitial, reducer: reduceLab, validate: validateLabEvent};
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

/** A user's file: the real downloaded pack with expectations edited, then saved as JSON. */
function editedExport(appIndex, edit) {
  const pack = JSON.parse(midnightDrillJson());
  edit(pack.cases[appIndex].expected);
  return JSON.stringify(pack, null, 2);
}

/** Open a file exactly like the drill UI does, run it, and build its report. */
function openAndReport(json, adapter, options = {}) {
  const parsed = parseScenarioPack(json);
  assert.equal(parsed.ok, true, parsed.error);
  const result = runScenarioCase(parsed.pack, adapter, options);
  const built = buildRegressionReport({pack: parsed.pack, result, adapter, demonstration: Boolean(options.deliberateMismatch)});
  return {pack: parsed.pack, result, built};
}

/** Fresh import of an exported report must give the same step and differences. */
function assertReproduces(report, adapter) {
  const again = openAndReport(report.json, adapter);
  assert.equal(again.result.status, 'mismatch');
  assert.equal(again.result.firstMismatch.step, report.step);
  assert.equal(again.built.ok, true, again.built.error);
  assert.deepEqual(again.built.report.diffs, report.diffs);
  assert.equal(again.built.report.demonstration, report.demonstration);
  assert.equal(again.built.report.pack.id, report.pack.id, 're-exporting must not nest the regression suffix');
  assert.equal(again.built.report.pack.cases[0].title, report.pack.cases[0].title);
  assert.equal(again.built.report.json, report.json, 're-exporting a reopened regression is byte-identical');
  return again.built.report;
}

test('diffStates is stable, sorted, bounded and keeps missing distinct from empty or null', () => {
  const expected = {b: 1, a: {list: [1, 2], name: ''}, gone: null};
  const actual = {a: {name: 'x', list: [1]}, b: '1', extra: []};
  const first = diffStates(expected, actual);
  assert.deepEqual(first, diffStates(structuredClone(expected), structuredClone(actual)), 'deterministic');
  assert.deepEqual(first.diffs.map(diff => [diff.path, diff.kind]), [
    ['state.a.list[1]', 'missing'],
    ['state.a.name', 'changed'],
    ['state.b', 'type'],
    ['state.extra', 'unexpected'],
    ['state.gone', 'missing']
  ]);
  const gone = first.diffs.find(diff => diff.path === 'state.gone');
  assert.equal(gone.expectedPresent, true);
  assert.equal(gone.expected, null);
  assert.equal(gone.actualPresent, false);
  assert.equal('actual' in gone, false);
  assert.equal(first.truncated, false);
  assert.deepEqual(expected, {b: 1, a: {list: [1, 2], name: ''}, gone: null}, 'inputs are not mutated');
  assert.deepEqual(diffStates({'odd key': 1}, {'odd key': 2}).diffs[0].path, 'state["odd key"]');
  assert.deepEqual(diffStates({n: 1}, {n: 1}), {diffs: [], truncated: false});
});

test('diffStates stops at entry, depth and node bounds instead of walking unbounded state', () => {
  const wide = Object.fromEntries(Array.from({length: 100}, (_, index) => ['k' + String(index).padStart(3, '0'), index]));
  const many = diffStates(wide, {}, {maxEntries: 5});
  assert.equal(many.diffs.length, 5);
  assert.equal(many.truncated, true);
  assert.equal(many.diffs[0].path, 'state.k000');
  let deepA = {v: 1}, deepB = {v: 2};
  for (let level = 0; level < 30; level++) { deepA = {n: deepA}; deepB = {n: deepB}; }
  const deep = diffStates(deepA, deepB, {maxDepth: 4});
  assert.equal(deep.diffs.length, 1);
  assert.equal(deep.diffs[0].depthLimited, true);
  assert.equal(deep.diffs[0].path, 'state.n.n.n.n');
  const big = diffStates({list: Array.from({length: 10000}, (_, i) => i)}, {list: []}, {maxNodes: 50});
  assert.equal(big.truncated, true);
  assert.ok(big.diffs.length < 50);
});

test('formatDiffValue labels missing, empty and null values distinctly', () => {
  assert.equal(formatDiffValue(false, undefined), '(missing)');
  assert.equal(formatDiffValue(true, ''), '"" (empty string)');
  assert.equal(formatDiffValue(true, []), '[] (empty list)');
  assert.equal(formatDiffValue(true, {}), '{} (empty object)');
  assert.equal(formatDiffValue(true, null), 'null');
  assert.equal(formatDiffValue(true, 'x'.repeat(300)).length, 120);
});

test('Hero Trials action-level mismatch: first divergent action, field diffs and minimal failing pack', () => {
  const json = editedExport(0, expected => { expected[2].state.energy = 9; expected[2].state.message = ''; });
  const source = JSON.parse(json);
  const {result, built} = openAndReport(json, hero);
  assert.equal(result.firstMismatch.step, 2);
  assert.equal(built.ok, true, built.error);
  const report = built.report;
  assert.deepEqual(report.action, {type: 'MOVE', payload: {direction: 'up'}});
  assert.equal(report.actionIndex, 2);
  assert.equal(report.demonstration, false);
  assert.deepEqual(report.diffs, [
    {path: 'state.energy', kind: 'changed', expectedPresent: true, actualPresent: true, expected: 9, actual: 3},
    {path: 'state.message', kind: 'changed', expectedPresent: true, actualPresent: true, expected: '', actual: 'Moon rune recovered. Your mana grows.'}
  ]);
  const scenario = report.pack.cases[0];
  assert.deepEqual(scenario.actions, source.cases[0].actions.slice(0, 2));
  assert.deepEqual(scenario.expected, source.cases[0].expected.slice(0, 3), 'expectations copied unchanged, including the failing one');
  assert.equal(scenario.expected[2].state.energy, 9, 'no silent rebasing to the actual state');
  assert.equal(report.pack.cases.length, 1);
  assert.equal(validateScenarioPack(report.pack).ok, true);
  assert.equal(report.filename, 'touchcore-hero-trials-regression-step-2.json');
  assert.match(report.pack.description, /nothing was rebased/);
  assertReproduces(report, hero);
});

test('Science Playground action-level mismatch reproduces after a fresh import', () => {
  const json = editedExport(1, expected => { expected[3].state.mass = 7; });
  const {built} = openAndReport(json, science);
  assert.equal(built.ok, true, built.error);
  const report = built.report;
  assert.equal(report.step, 3);
  assert.deepEqual(report.action, {type: 'SET_MASS', payload: {value: 6}});
  assert.deepEqual(report.diffs, [{path: 'state.mass', kind: 'changed', expectedPresent: true, actualPresent: true, expected: 7, actual: 6}]);
  assert.equal(report.pack.cases[0].actions.length, 3);
  assert.equal(report.pack.cases[0].expected.length, 4);
  assertReproduces(report, science);
});

test('baseline mismatch at step zero exports a runnable pack with no actions', () => {
  for (const [index, adapter, field] of [[0, hero, 'hearts'], [1, science, 'distance']]) {
    const json = editedExport(index, expected => { expected[0].state[field] = 99; });
    const {built} = openAndReport(json, adapter);
    assert.equal(built.ok, true, built.error);
    assert.equal(built.report.step, 0);
    assert.equal(built.report.action, null);
    assert.equal(built.report.actionIndex, null);
    assert.deepEqual(built.report.pack.cases[0].actions, []);
    assert.equal(built.report.pack.cases[0].expected.length, 1);
    assert.equal(built.report.diffs[0].path, 'state.' + field);
    assert.equal(built.report.diffs[0].expected, 99);
    assertReproduces(built.report, adapter);
  }
});

test('deliberate mismatch exports a labelled demonstration distinct from a user file', () => {
  for (const adapter of [hero, science]) {
    const demo = openAndReport(midnightDrillJson(), adapter, {deliberateMismatch: true});
    assert.equal(demo.built.ok, true, demo.built.error);
    const report = demo.built.report;
    assert.equal(report.demonstration, true);
    assert.equal(report.step, 1);
    assert.equal(report.filename, 'touchcore-' + adapter.id + '-regression-demo-step-1.json');
    assert.match(report.pack.id, /-demo-regression-step-1$/);
    assert.match(report.pack.cases[0].title, /^Demonstration · /);
    assert.match(report.pack.description, /^Demonstration only/);
    assert.deepEqual(report.pack.cases[0].expected[1].state, DELIBERATE_MISMATCH_STATE, 'the demo expectation is preserved');
    const again = assertReproduces(report, adapter);
    assert.equal(again.demonstration, true, 'a reopened demo file stays labelled');
    const user = openAndReport(editedExport(adapter === hero ? 0 : 1, expected => { expected[1].state.message = 'edited'; }), adapter);
    assert.equal(user.built.report.demonstration, false);
    assert.notEqual(user.built.report.filename, report.filename);
    assert.notEqual(user.built.report.pack.id, report.pack.id);
  }
});

test('a mismatched import after a successful run gets its own report; success has none', () => {
  const ok = openAndReport(midnightDrillJson(), hero);
  assert.equal(ok.result.status, 'success');
  assert.equal(ok.built.ok, false);
  assert.match(ok.built.error, /Only a mismatched run/);
  const bad = openAndReport(editedExport(0, expected => { expected[4].state.guardian = 0; }), hero);
  assert.equal(bad.built.ok, true, bad.built.error);
  assert.equal(bad.built.report.step, 4);
  assert.deepEqual(bad.built.report.action, {type: 'SUMMON', payload: {}});
});

test('invalid inputs and stale results are refused without throwing', () => {
  const first = openAndReport(editedExport(0, expected => { expected[2].state.energy = 9; }), hero);
  const other = parseScenarioPack(editedExport(0, expected => { expected[2].state.energy = 8; })).pack;
  assert.match(buildRegressionReport({pack: other, result: first.result, adapter: hero}).error, /stale/);
  assert.match(buildRegressionReport({pack: first.pack, result: first.result, adapter: science}).error, /different app/);
  assert.match(buildRegressionReport({pack: {format: 'nope'}, result: first.result, adapter: hero}).error, /invalid/);
  assert.match(buildRegressionReport({pack: first.pack, result: null, adapter: hero}).error, /mismatched run/);
  assert.match(buildRegressionReport().error, /invalid/);
  const errored = runScenarioCase(parseScenarioPack(midnightDrillJson().replace('"direction": "up"', '"direction": "sideways"')).pack, hero);
  assert.equal(errored.status, 'error');
  assert.match(buildRegressionReport({pack: first.pack, result: errored, adapter: hero}).error, /mismatched run/);
});

test('reports never touch an active engine', () => {
  const live = createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
  live.dispatch('MOVE', {direction: 'right'});
  live.dispatch('MOVE', {direction: 'up'});
  live.undo();
  const before = {state: live.getState(), events: live.getEvents(), position: live.position(), redo: live.canRedo()};
  const {built} = openAndReport(editedExport(0, expected => { expected[1].state.x = 5; }), hero);
  assertReproduces(built.report, hero);
  assert.deepEqual({state: live.getState(), events: live.getEvents(), position: live.position(), redo: live.canRedo()}, before);
});

test('toolbar renders an accessible report with export, stale guards and readable mobile rows', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /<section class="drill-report" data-drill-report aria-labelledby="drill-report-title" hidden>/);
  assert.match(js, /data-drill-diff role="region" aria-label="Field differences" tabindex="0"/);
  assert.match(js, /<th scope="col">Field<\/th><th scope="col">Expected<\/th><th scope="col">Actual<\/th>/);
  assert.match(js, /th\.scope='row'/);
  assert.match(js, /data-drill-report-export type="button" disabled>Export failing scenario</);
  assert.match(js, /data-drill-report-status role="status"/);
  assert.match(js, /buildRegressionReport\(\{pack,result,adapter,demonstration:demo\}\)/);
  assert.match(js, /if\(ticket!==drillTicket\)return;/);
  assert.match(js, /clearDrillReport\(\);\};/);
  assert.match(js, /Baseline differs at step 0, before any action\./);
  const handler = js.slice(js.indexOf("reportExport.addEventListener('click'"), js.indexOf("root.querySelector('[data-drill-run]')"));
  assert.ok(handler.length > 0);
  assert.doesNotMatch(handler, /engine\.|localStorage|\bsave\(/);
  const css = read('shared/base.css');
  assert.match(css, /\.midnight-drill \.drill-diff\{max-height:260px;overflow:auto/);
  assert.match(css, /\.midnight-drill \.drill-diff:focus-visible\{outline:2px solid/);
  assert.match(css, /@media\(max-width:560px\)\{\.midnight-drill \.drill-diff thead\{[^}]*\}[^@]*td::before\{content:attr\(data-label\)/);
});

test('report code stays in cached modules and needs no new asset', () => {
  const sw = read('service-worker.js');
  for (const file of ['touchcore/core/scenario-packs.js', 'touchcore/core/toolbar.js', 'shared/base.css']) {
    assert.match(sw, new RegExp('"' + file.replace(/[./]/g, ch => '\\' + ch) + '"'));
  }
  // LF and CRLF checkouts both keep the declaration on one line.
  assert.match(sw, /const CACHE="touchcore-[a-f0-9]{14}",PREFIX="touchcore-";\r?\n/);
});