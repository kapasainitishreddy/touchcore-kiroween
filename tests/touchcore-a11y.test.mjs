// TouchCore accessibility regressions: locks in the Dec 1 2026 fixes applied
// after a Kiro-drafted a11y audit (audit by Kiro, verification + fixes by
// assistant). Each assertion guards one applied fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'touchcore');
const read = p => readFileSync(join(root, p), 'utf8');

const pages = ['index.html', 'apps/hero-trials/index.html', 'apps/science-playground/index.html', 'start/index.html'];

test('every TouchCore page has a skip link targeting #main', () => {
  for (const p of pages) {
    const html = read(p);
    assert.match(html, /<a class="skip-link" href="#main">/, p + ' missing skip link');
    assert.match(html, /<main class="container" id="main">/, p + ' main lacks id="main"');
  }
});

test('hero trials status pill is a live region', () => {
  const html = read('apps/hero-trials/index.html');
  assert.match(html, /<span aria-atomic="true" class="pill" id="status" role="status">/);
});

test('history lists are labelled by their headings', () => {
  for (const p of ['apps/hero-trials/index.html', 'apps/science-playground/index.html']) {
    const html = read(p);
    assert.match(html, /<h3 id="historyHead"/, p + ' history heading lacks id');
    assert.match(html, /<ol aria-labelledby="historyHead" class="history" id="history">/, p + ' history list unlabelled');
  }
});

test('compare panel is a labelled region, not a hidden live region', () => {
  const html = read('apps/science-playground/index.html');
  assert.match(html, /<div aria-label="Last test comparison" class="predict" id="compare" hidden role="region"><\/div>/);
  assert.doesNotMatch(html, /id="compare"[^>]*aria-live/);
});

test('ruler exposes a meter role with live value updates', () => {
  const html = read('apps/science-playground/index.html');
  assert.match(html, /class="ruler" role="meter"/);
  assert.match(html, /aria-labelledby="rulerLabel"/);
  const js = read('apps/science-playground/app.js');
  assert.match(js, /parentElement\.setAttribute\('aria-valuenow'/);
});

test('guess input has a range hint via aria-describedby', () => {
  const html = read('apps/science-playground/index.html');
  assert.match(html, /<input aria-describedby="guessHint" id="guess"/);
  assert.match(html, /<p class="hint" id="guessHint">/);
});

test('event-stage diagram uses a nameable role', () => {
  const html = read('index.html');
  assert.match(html, /class="event-stage" data-depth-stage="" role="group"/);
});

test('replay import input has an accessible name', () => {
  const js = read('core/toolbar.js');
  assert.match(js, /<input aria-label="Import events file" data-import/);
});

test('static science playground learn panel matches the gravity model copy', () => {
  const html = read('apps/science-playground/index.html');
  const lab = read('apps/science-playground/lab.js');
  const m = lab.match(/heading:'([^']+)',body:'([^']+)'/);
  assert.ok(m, 'gravity learn copy found in lab.js');
  assert.ok(html.includes(m[1]), 'initial learnHead matches lab.js heading');
  assert.ok(html.includes(m[2]), 'initial learnBody matches lab.js body');
});
