import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {
  buildEditedScenarioPack,
  buildRegressionReport,
  firstScalarEditTarget,
  parseScalarInput,
  runEditedScenario,
  runScenarioCase,
  scalarInputValue,
  validateScenarioPack
} from '../touchcore/core/scenario-packs.js';
import {getMidnightDrillPack, getMidnightDrillSamplePack} from '../touchcore/midnight-drill-pack.js';
import {initial as heroInitial, moveHero, validateHeroEvent} from '../touchcore/apps/hero-trials/game.js';
import {initial as labInitial, reduceLab, validateLabEvent} from '../touchcore/apps/science-playground/lab.js';

const adapters = {
  'hero-trials': {id: 'hero-trials', initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent},
  'science-playground': {id: 'science-playground', initialState: labInitial, reducer: reduceLab, validate: validateLabEvent}
};
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

const cases = [
  {
    app: 'hero-trials', step: 2, path: 'state.energy', type: 'number', original: 2, actual: 3
  },
  {
    app: 'science-playground', step: 3, path: 'state.message', type: 'string',
    original: 'At source mass 6.0 and probe distance 5.0, relative signal = 0.20.',
    actual: 'At source mass 6.0 and probe distance 5.0, relative signal = 0.24.'
  }
];

for (const item of cases) {
  test(`${item.app}: first scalar target drives an edited clone to a fresh passing re-import`, () => {
    const adapter = adapters[item.app];
    const source = getMidnightDrillSamplePack();
    const sourceBefore = structuredClone(source);
    const result = runScenarioCase(source, adapter);
    assert.equal(result.status, 'mismatch');
    const prefixBefore = buildRegressionReport({pack: source, result, adapter});
    assert.equal(prefixBefore.ok, true, prefixBefore.error);

    const target = firstScalarEditTarget(result);
    assert.equal(target.step, item.step);
    assert.equal(target.path, item.path);
    assert.equal(target.valueType, item.type);
    assert.deepEqual(target.expected, item.original);
    assert.deepEqual(target.actual, item.actual);
    assert.equal(scalarInputValue(target.actual), String(item.actual));

    const edited = runEditedScenario({pack: source, result, adapter, path: target.path, value: target.actual});
    assert.equal(edited.ok, true, edited.error);
    assert.notEqual(edited.pack, source, 'the edited pack is an explicit clone');
    assert.deepEqual(source, sourceBefore, 'the original sample pack is untouched');
    assert.deepEqual(edited.pack.cases.find(c => c.app === item.app).expected[item.step].state[item.path.split('.').at(-1)], item.actual);
    assert.equal(validateScenarioPack(edited.pack).ok, true);
    assert.equal(edited.result.status, 'success', edited.result.message);
    assert.equal(edited.result.firstMismatch, null);

    const reopened = JSON.parse(edited.json);
    assert.deepEqual(reopened, edited.pack);
    const fresh = runScenarioCase(reopened, adapter);
    assert.equal(fresh.status, 'success', 'the exported JSON is a passing fresh re-import');

    const originalAgain = runScenarioCase(source, adapter);
    assert.equal(originalAgain.status, 'mismatch', 'the original sample still fails');
    assert.equal(originalAgain.firstMismatch.step, item.step);
    const prefixAfter = buildRegressionReport({pack: source, result: originalAgain, adapter});
    assert.equal(prefixAfter.ok, true, prefixAfter.error);
    assert.equal(prefixAfter.report.json, prefixBefore.report.json, 'the original failing prefix export is unchanged');
    assert.deepEqual(source, sourceBefore, 'rerunning and exporting never mutate the source');
  });
}

test('Hero energy and Science message keep their real expected divergence', () => {
  for (const item of cases) {
    const adapter = adapters[item.app];
    const result = runScenarioCase(getMidnightDrillSamplePack(), adapter);
    const report = buildRegressionReport({pack: getMidnightDrillSamplePack(), result, adapter});
    assert.equal(report.ok, true, report.error);
    assert.equal(report.report.step, item.step);
    assert.deepEqual(report.report.diffs.map(d => [d.path, d.expected, d.actual]), [[item.path, item.original, item.actual]]);
  }
});

test('malformed numbers and wrong types stay inline errors and never become a pack', () => {
  for (const text of ['', ' ', '1.2.3', 'NaN', 'Infinity', '-Infinity', '0x10', '3,5']) {
    const parsed = parseScalarInput(text, 'number');
    assert.equal(parsed.ok, false, JSON.stringify(text));
    assert.match(parsed.error, /number/i);
  }
  assert.deepEqual(parseScalarInput('3', 'number'), {ok: true, value: 3});
  assert.deepEqual(parseScalarInput(' -0.5 ', 'number'), {ok: true, value: -0.5});
  assert.deepEqual(parseScalarInput('1e2', 'number'), {ok: true, value: 100});
  assert.deepEqual(parseScalarInput('0.24', 'number'), {ok: true, value: 0.24});
  assert.equal(parseScalarInput('3', 'string').ok, true);
  assert.equal(parseScalarInput('3', 'string').value, '3');
  assert.equal(parseScalarInput('true', 'boolean').value, true);
  assert.equal(parseScalarInput('yes', 'boolean').ok, false);
  assert.equal(parseScalarInput('null', 'null').value, null);
  assert.equal(parseScalarInput('', 'null').ok, false);

  const source = getMidnightDrillSamplePack();
  const result = runScenarioCase(source, adapters['hero-trials']);
  const target = firstScalarEditTarget(result);
  const wrongType = buildEditedScenarioPack({pack: source, result, adapter: adapters['hero-trials'], path: target.path, value: '3'});
  assert.equal(wrongType.ok, false);
  assert.match(wrongType.error, /expects a number/i);
  const wrongPath = buildEditedScenarioPack({pack: source, result, adapter: adapters['hero-trials'], path: 'state.message', value: 3});
  assert.equal(wrongPath.ok, false);
  assert.match(wrongPath.error, /stale/i);
  const staleResult = buildEditedScenarioPack({pack: getMidnightDrillPack(), result, adapter: adapters['hero-trials'], path: target.path, value: 3});
  assert.equal(staleResult.ok, false);
  assert.match(staleResult.error, /stale/i);
});

test('editing an isolated clone preserves the live engine, history, redo and source pack', () => {
  const adapter = adapters['hero-trials'];
  const live = createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
  live.dispatch('MOVE', {direction: 'right'});
  live.dispatch('MOVE', {direction: 'up'});
  live.undo();
  const before = {state: live.getState(), events: live.getEvents(), position: live.position(), redo: live.canRedo()};
  const source = getMidnightDrillSamplePack();
  const sourceBefore = structuredClone(source);
  const result = runScenarioCase(source, adapter);
  const target = firstScalarEditTarget(result);
  const edited = runEditedScenario({pack: source, result, adapter, path: target.path, value: target.actual});
  assert.equal(edited.result.status, 'success');
  assert.deepEqual({state: live.getState(), events: live.getEvents(), position: live.position(), redo: live.canRedo()}, before);
  assert.deepEqual(source, sourceBefore);
});

test('the editor is native, inline-validated, keyboard-operable and explicit about its limits', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /<button class="btn ghost" data-drill-edit type="button" hidden>Edit expectation<\/button>/);
  assert.match(js, /<input class="input" id="drill-edit-input" data-drill-edit-input type="text"/);
  assert.match(js, /data-drill-use-actual type="button"/);
  assert.match(js, /data-drill-rerun type="button" disabled/);
  assert.match(js, /data-drill-cancel-edit type="button"/);
  assert.match(js, /data-drill-export-edited type="button" disabled/);
  assert.match(js, /data-drill-edit-feedback id="drill-edit-feedback" role="status" aria-live="polite"/);
  assert.match(js, /setAttribute\('aria-invalid','true'\)/);
  assert.match(js, /firstScalarEditTarget\(result\)/);
  assert.match(js, /runEditedScenario\(/);
  assert.match(js, /buildEditedScenarioPack\(/);
  assert.match(js, /import \{[^}]*\bbuildEditedScenarioPack\b[^}]*\} from '\.\/scenario-packs\.js';/);
  assert.match(js, /resetDrillEdit\(\);/);
  assert.match(js, /Edit cancelled\. Original pack, failing prefix and live game are unchanged\./);
  assert.match(js, /Zeller–Hildebrandt/);
  assert.match(js, /https:\/\/doi\.org\/10\.1109\/32\.988498/);
  assert.match(js, /not full delta debugging/);

  const editHandlers = js.slice(js.indexOf('const openEdit='), js.indexOf("reportExport.addEventListener('click'"));
  assert.ok(editHandlers.length > 0);
  assert.doesNotMatch(editHandlers, /localStorage|\bsave\(|engine\.dispatch|engine\.import|engine\.seek|renderDrillReport\(|showDrillResult\(/);
  assert.match(editHandlers, /edited clone passed/i);
  assert.match(editHandlers, /isolated reducer/i);

  const css = read('shared/base.css');
  assert.match(css, /\.midnight-drill \.drill-edit-values\{display:grid/);
  assert.match(css, /@media\(max-width:560px\)\{\.midnight-drill \.drill-edit-values\{grid-template-columns:1fr\}/);
  assert.match(css, /\.midnight-drill \.drill-edit-actions \.btn\{width:100%\}/);
  assert.match(css, /\.midnight-drill \.drill-edit \.input:focus-visible\{outline:3px solid/);
});

test('service worker ships the revised drill assets under a fresh cache token', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /const CACHE="touchcore-[a-f0-9]{14}",PREFIX="touchcore-";/);
  for (const file of ['touchcore/core/scenario-packs.js', 'touchcore/core/toolbar.js', 'shared/base.css']) {
    assert.ok(sw.includes('"' + file + '"'), file + ' remains cached');
  }
});
