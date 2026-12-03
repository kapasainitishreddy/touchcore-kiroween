import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');

test('overview exposes compact Midnight Drill links to both app fragments', () => {
  const html = read('touchcore/index.html');
  assert.match(html, /aria-label="Midnight Drill quick start"/);
  assert.match(html, /href="apps\/hero-trials\/#midnight-drill"/);
  assert.match(html, /href="apps\/science-playground\/#midnight-drill"/);
  assert.match(html, /Crypt ward · Hero Trials/);
  assert.match(html, /Overnight calibration · Science Lab/);
  const css = read('touchcore/polish.css');
  assert.match(css, /\.drill-entry\{/);
  assert.match(css, /@media\(max-width:560px\)\{\.drill-entry\{[^}]*flex-direction:column/);
});

test('toolbar opens and focuses the drill only for the explicit fragment', () => {
  const js = read('touchcore/core/toolbar.js');
  assert.match(js, /<details class="midnight-drill" data-drill><summary id="midnight-drill" tabindex="-1">Midnight Drill<\/summary>/);
  assert.match(js, /window\.location\.hash!=='#midnight-drill'/);
  assert.match(js, /drillBox\.open=true/);
  assert.match(js, /scrollIntoView\?\.\(\{block:'start'\}\)/);
  assert.match(js, /focus\?\.\(\{preventScroll:true\}\)/);
  assert.match(js, /addEventListener\('hashchange',openDrillFromHash\)/);
  assert.match(js, /document\.readyState==='complete'/);
  assert.match(js, /requestAnimationFrame\(focusDrill\)/);
  const start = js.indexOf('const openDrillFromHash=');
  const end = js.indexOf("window.addEventListener('hashchange'", start);
  assert.ok(start >= 0 && end > start, 'hash handler found');
  const handler = js.slice(start, end);
  assert.doesNotMatch(handler, /runDrill\(/);
  assert.doesNotMatch(handler, /runScenarioCase\(/);
  assert.doesNotMatch(handler, /engine\.dispatch/);
  assert.doesNotMatch(handler, /engine\.seek/);
});

test('drill entry ships in the refreshed offline cache', () => {
  const sw = read('service-worker.js');
  assert.doesNotMatch(sw, /touchcore-04e5793dd73c45/);
  assert.match(sw, /"touchcore\/index\.html"/);
  assert.match(sw, /"touchcore\/polish\.css"/);
});