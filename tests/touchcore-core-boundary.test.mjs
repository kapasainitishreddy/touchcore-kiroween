import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const core = new URL('../touchcore/core/', import.meta.url);
const apps = ['hero-trials', 'science-playground'];
test('core never imports from an app folder', () => {
  for (const f of readdirSync(core).filter(n => n.endsWith('.js'))) {
    const src = readFileSync(new URL(f, core), 'utf8');
    for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) assert.ok(!/apps\//.test(m[1]), f + ' imports ' + m[1]);
  }
});
test('core contains no hero or experiment rules', () => {
  for (const f of readdirSync(core).filter(n => n.endsWith('.js'))) {
    const src = readFileSync(new URL(f, core), 'utf8');
    assert.ok(!/hearts|runestone|wraith|inverse-?square|pendulum/i.test(src), f);
  }
});
test('both apps import the same engine, preference store and toolbar from core', () => {
  for (const a of apps) {
    const src = readFileSync(new URL(`../touchcore/apps/${a}/app.js`, import.meta.url), 'utf8');
    for (const f of ['engine.js', 'prefs.js', 'toolbar.js']) assert.ok(src.includes(`../../core/${f}`), `${a} must import core/${f}`);
  }
});
test('both apps read the shared tap-mode preference', () => {
  for (const a of apps) assert.ok(/prefs\.get\('tapMode'\)/.test(readFileSync(new URL(`../touchcore/apps/${a}/app.js`, import.meta.url), 'utf8')), a);
});
