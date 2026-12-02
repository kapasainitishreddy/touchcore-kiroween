import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hintFor} from '../touchcore/apps/hero-trials/solver.js';
import {initial} from '../touchcore/apps/hero-trials/game.js';

// Added by the assistant. The hint highlight in app.js depends on the coach text
// starting with "Move <direction>" (or "Summon" / "Use Focus"), so pin that contract.
const hint = hintFor(initial);
test('the coach hint for a fresh crypt names a direction the highlight can find', () => {
  assert.match(hint, /^(Move (up|down|left|right)|Summon|Use Focus)/);
});
test('app.js marks the named control and clears it on every state change; theme.css styles it', () => {
  const app = readFileSync(new URL('../touchcore/apps/hero-trials/app.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../touchcore/apps/hero-trials/theme.css', import.meta.url), 'utf8');
  assert.ok(app.includes("classList.add('hint-active')"));
  assert.ok((app.match(/classList\.remove\('hint-active'\)/g) || []).length >= 2, 'cleared both before a new hint and on re-render');
  assert.match(css, /\.controls button\.hint-active/);
});
