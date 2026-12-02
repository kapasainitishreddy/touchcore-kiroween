import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createTouchCoreApp} from '../touchcore/tools/create-app.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('start page gives a reproducible generate-and-run path', () => {
  const html = read('../touchcore/start/index.html');
  assert.match(html, /npm run create:app -- "Field Notes" field-notes/);
  assert.match(html, /touchcore\/apps\/field-notes\//);
  assert.match(html, /npm start/);
  assert.match(html, /http:\/\/localhost:8080\/touchcore\/apps\/field-notes\//);
});

test('start page visibly relates the same core API to both reference apps', () => {
  const html = read('../touchcore/start/index.html');
  for (const app of ['hero-trials', 'science-playground']) {
    assert.ok(html.includes(`../apps/${app}/`), `start page must link ${app}`);
  }
  assert.ok(html.includes("import {createEngine} from '../../core/engine.js'"), 'same engine import shown');
  assert.match(html, /Two-minute QA route/i);
});

test('start page is accessible and linked from the overview', () => {
  const html = read('../touchcore/start/index.html');
  assert.match(html, /<a class="skip-link" href="#main">/);
  assert.match(html, /<main class="container" id="main">/);
  const overview = read('../touchcore/index.html');
  assert.match(overview, /href="start\/"/);
});

test('the offline cache ships the start page', () => {
  const worker = read('../service-worker.js');
  assert.match(worker, /"touchcore\/start\/index\.html"/);
});

test('generated apps link the same core engine to both reference apps', async () => {
  const root = await mkdtemp(join(tmpdir(), 'touchcore-start-'));
  try {
    const result = await createTouchCoreApp({root, name: 'Field Notes', slug: 'field-notes'});
    const html = await readFile(resolve(result.path, 'index.html'), 'utf8');
    assert.ok(html.includes('../hero-trials/'), 'generated HTML links Hero Trials');
    assert.ok(html.includes('../science-playground/'), 'generated HTML links Science Lab');
    assert.ok(html.includes('../../core/engine.js'), 'generated HTML names the shared engine');
    const readme = await readFile(resolve(result.path, 'README.md'), 'utf8');
    assert.ok(readme.includes('../hero-trials/'), 'generated README links Hero Trials');
    assert.ok(readme.includes('../science-playground/'), 'generated README links Science Lab');
    assert.ok(readme.includes('../../core/engine.js'), 'generated README names the shared engine');
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});
