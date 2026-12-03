import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('service worker FILES entries all exist so cache.addAll can activate', () => {
  const source = readFileSync(join(root, 'service-worker.js'), 'utf8');
  const block = source.match(/const FILES=\[([\s\S]*?)\];/);
  assert.ok(block, 'service worker FILES array found');
  const files = [...block[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);
  assert.ok(files.length > 0, 'cache list is not empty');
  const missing = files.filter(file => !existsSync(join(root, file)));
  assert.deepEqual(missing, [], 'missing cache assets: ' + missing.join(', '));
  assert.equal(new Set(files).size, files.length, 'cache list must not contain duplicates');
  assert.match(source, /touchcore-39951080004f9c/);
});