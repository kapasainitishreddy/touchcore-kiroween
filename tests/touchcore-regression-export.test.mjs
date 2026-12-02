import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {buildRegressionTest, captureRegressionStep, regressionAppFor} from '../touchcore/core/regression-export.js';
import {initial as heroInitial, moveHero, validateHeroEvent} from '../touchcore/apps/hero-trials/game.js';
import {initial as labInitial, reduceLab, validateLabEvent} from '../touchcore/apps/science-playground/lab.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function executeGenerated(t, app, source) {
  assert.doesNotMatch(source, /\beval\s*\(/);
  assert.doesNotMatch(source, /new Function/);
  assert.match(source, /from '\.\.\/touchcore\/core\/engine\.js'/);
  const file = join(root, 'tests', `tmp-${app}-regression-${process.pid}.test.mjs`);
  writeFileSync(file, source);
  t.after(() => rmSync(file, {force: true}));
  const env = {...process.env};
  delete env.NODE_TEST_CONTEXT;
  const passing = spawnSync(process.execPath, ['--test', file], {cwd: root, encoding: 'utf8', env});
  assert.equal(passing.status, 0, passing.stdout + passing.stderr);
  const failing = spawnSync(process.execPath, ['--test', file], {
    cwd: root,
    encoding: 'utf8',
    env: {...env, TOUCHCORE_REGRESSION_DEMO_FAIL: '1'}
  });
  assert.equal(failing.status, 1, failing.stdout + failing.stderr);
  assert.match(failing.stdout + failing.stderr, /First failing step: 1/);
  return source;
}

function runGenerated(t, app, engine, assertionStep) {
  const source = buildRegressionTest({app, events: engine.getEvents(), trace: engine.trace(), assertionStep});
  return executeGenerated(t, app, source);
}

test('regressionAppFor recognises both apps and rejects unknown keys', () => {
  assert.equal(regressionAppFor('touchcore.hero-trials.events.v2'), 'hero');
  assert.equal(regressionAppFor('touchcore.science-playground.events.v3'), 'science');
  assert.equal(regressionAppFor('other-app'), null);
  assert.throws(() => buildRegressionTest({app: 'other', events: [], trace: [], assertionStep: 0}), /does not have a regression exporter/);
});

test('exported Hero Trials test runs against the real reducer and locates a deliberate failure', t => {
  const engine = createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
  engine.dispatch('MOVE', {direction: 'right'});
  engine.dispatch('SUMMON', {});
  const source = runGenerated(t, 'hero', engine, 1);
  assert.match(source, /from '\.\.\/touchcore\/apps\/hero-trials\/game\.js'/);
  assert.match(source, /validateHeroEvent/);
});

test('exported Science Playground test runs against the real reducer and locates a deliberate failure', t => {
  const engine = createEngine({initialState: labInitial, reducer: reduceLab, validate: validateLabEvent});
  engine.dispatch('NUDGE', {value: 0.5});
  engine.dispatch('NUDGE', {value: 0.5});
  const source = runGenerated(t, 'science', engine, 1);
  assert.match(source, /from '\.\.\/touchcore\/apps\/science-playground\/lab\.js'/);
  assert.match(source, /validateLabEvent/);
});

test('single Hero action capture feeds the exporter exactly as the UI does', t => {
  const engine = createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
  engine.dispatch('MOVE', {direction: 'right'});
  const captured = captureRegressionStep(engine, {app: 'hero', step: 1});
  assert.equal(captured.assertionStep, 1);
  assert.equal(captured.events.length, 1);
  assert.equal(captured.trace.length, 2);
  const source = buildRegressionTest(captured);
  assert.match(source, /recorded Hero Trials replay matches the selected state assertion/);
  executeGenerated(t, 'hero-single', source);
});

test('single Science action capture feeds the exporter exactly as the UI does', t => {
  const engine = createEngine({initialState: labInitial, reducer: reduceLab, validate: validateLabEvent});
  engine.dispatch('NUDGE', {value: 0.5});
  const captured = captureRegressionStep(engine, {app: 'science', step: 1});
  assert.equal(captured.assertionStep, 1);
  assert.equal(captured.events.length, 1);
  assert.equal(captured.trace.length, 2);
  const source = buildRegressionTest(captured);
  assert.match(source, /recorded Science Playground replay matches the selected state assertion/);
  executeGenerated(t, 'science-single', source);
});

test('capture rejects an out-of-range timeline step before export', () => {
  const engine = createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
  engine.dispatch('MOVE', {direction: 'right'});
  assert.throws(() => captureRegressionStep(engine, {app: 'hero', step: 2}), /Choose a whole-number step from 0 to 1/);
});

test('both apps use the same validators as their generated tests', () => {
  const hero = readFileSync(join(root, 'touchcore/apps/hero-trials/app.js'), 'utf8');
  const science = readFileSync(join(root, 'touchcore/apps/science-playground/app.js'), 'utf8');
  assert.match(hero, /validate:validateHeroEvent/);
  assert.match(science, /validate:validateLabEvent/);
});

test('toolbar exposes an accessible capture and export workflow', () => {
  const js = readFileSync(join(root, 'touchcore/core/toolbar.js'), 'utf8');
  assert.match(js, /data-regression-step type="number"/);
  assert.match(js, /data-regression-capture/);
  assert.match(js, /data-regression-export/);
  assert.match(js, /data-regression-status role="status"/);
  assert.match(js, /buildRegressionTest/);
  assert.match(js, /captureRegressionStep\(engine,\{app:regressionApp,step\}\)/);
  assert.match(js, /download\('touchcore-'\+regression\.app\+'-regression\.test\.mjs'/);
});

test('regression exporter is in the offline cache allowlist', () => {
  const sw = readFileSync(join(root, 'service-worker.js'), 'utf8');
  assert.match(sw, /"touchcore\/core\/regression-export\.js"/);
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c39/);
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c42/);
});