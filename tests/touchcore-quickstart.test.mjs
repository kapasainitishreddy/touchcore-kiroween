import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {createEngine} from '../touchcore/core/engine.js';
import {initial as heroInitial, moveHero, validateHeroEvent} from '../touchcore/apps/hero-trials/game.js';
import {initial as labInitial, reduceLab, validateLabEvent} from '../touchcore/apps/science-playground/lab.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');
const overview = read('touchcore/index.html');
const quickstart = (overview.match(/<section aria-labelledby="quickstart-title"[\s\S]*?<\/section>/) || [])[0] || '';

test('landing page has one labelled first-run quickstart before the Midnight Drill links', () => {
  assert.ok(quickstart, 'quickstart section found');
  assert.match(quickstart, /<h2 class="eyebrow" id="quickstart-title">First run · two minutes<\/h2>/);
  assert.match(quickstart, /<ol class="quickstart-steps">/);
  assert.equal((quickstart.match(/<li>/g) || []).length, 2, 'exactly one step per app');
  assert.ok(overview.indexOf('data-quickstart') < overview.indexOf('aria-label="Midnight Drill quick start"'));
  assert.match(quickstart, /use Midnight Drill below/);
  // localStorage is shared by every tab, so only a new profile starts fresh.
  assert.match(quickstart, /restores it in every tab, so these results assume a new browser profile/);
  assert.match(quickstart, /press the app’s Reset first/);
  assert.doesNotMatch(quickstart, /fresh tab/);
  assert.match(overview, /<a class="skip-link" href="#main">/);
});

test('every quickstart link is a real shipped file that the offline cache serves', () => {
  const worker = read('service-worker.js');
  const files = JSON.parse(worker.match(/const FILES=(\[[\s\S]*?\]);/)[1]);
  const hrefs = [...quickstart.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(hrefs, [
    'core/engine.js',
    'apps/hero-trials/game.js',
    'apps/hero-trials/',
    'apps/science-playground/lab.js',
    'apps/science-playground/'
  ]);
  for (const href of hrefs) {
    const path = 'touchcore/' + href + (href.endsWith('/') ? 'index.html' : '');
    assert.ok(existsSync(join(root, path)), path + ' exists');
    assert.ok(files.includes(path), path + ' is in the offline cache');
  }
  assert.match(overview, /import \{ attachOverviewDemo \} from '\.\/overview-demo\.js'/);
  assert.ok(files.includes('touchcore/overview-demo.js'), 'landing page proof module is cached for offline use');
  // Midnight Drill links carry #midnight-drill; the cache key must ignore the fragment.
  // \r?\n keeps this portable to core.autocrlf=true checkouts.
  assert.match(worker, / url\.hash='';\r?\n if\(url\.pathname\.endsWith\('\/'\)\)url\.pathname\+='index\.html';/);
});

test('quoted Hero Trials first actions match the real reducer and controls', () => {
  const engine = createEngine({initialState: heroInitial, reducer: moveHero, validate: validateHeroEvent});
  assert.equal(engine.dispatch('MOVE', {direction: 'right'}), true);
  assert.equal(engine.dispatch('MOVE', {direction: 'up'}), true);
  const state = engine.getState();
  assert.ok(quickstart.includes('“' + state.message + '”'), 'quoted message: ' + state.message);
  assert.ok(quickstart.includes(state.runestones.length + ' / 2 runes'));
  const hero = read('touchcore/apps/hero-trials/index.html');
  assert.match(hero, /aria-label="Move right" data-move="right"/);
  assert.match(hero, /aria-label="Move up" data-move="up"/);
  assert.match(hero, /id="undo">↶ Undo</);
  assert.match(hero, /id="board" tabindex="0"/);
});

test('quoted Science Playground first actions match the real reducer and controls', () => {
  const engine = createEngine({initialState: labInitial, reducer: reduceLab, validate: validateLabEvent});
  assert.equal(engine.dispatch('NUDGE', {value: 0.5}), true);
  assert.equal(engine.dispatch('RECORD', {}), true);
  const message = engine.getState().message;
  assert.ok(quickstart.includes('“' + message + '”'), 'quoted message: ' + message);
  const lab = read('touchcore/apps/science-playground/index.html');
  assert.match(lab, /id="far">Move farther →</);
  assert.match(lab, /id="record">Record measurement</);
  assert.match(lab, /id="undo">↶ Undo experiment</);
  assert.ok(quickstart.includes('Move farther →') && quickstart.includes('Record measurement') && quickstart.includes('Undo experiment'));
});

test('quickstart styles stay compact and collapse to one column at narrow widths', () => {
  const css = read('touchcore/overview.css');
  assert.match(css, /\.quickstart-steps\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(max-width:560px\)\{\.quickstart-steps\{grid-template-columns:1fr\}\}/);
  assert.match(css, /\.quickstart code\{overflow-wrap:anywhere/);
  assert.match(css, /\.quickstart a:focus-visible\{outline:2px solid/);
});