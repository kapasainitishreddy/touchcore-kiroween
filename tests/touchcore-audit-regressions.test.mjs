// Regression tests for the defects found in the 2026-12-01 Kiro-led
// correctness audit of the TouchCore engine and apps. Fixes are
// assistant-authored; each test fails against the pre-fix code.
import test from 'node:test';
import assert from 'node:assert/strict';

import { fresh, moveHero } from '../touchcore/apps/hero-trials/game.js';
import { inverseSquareCheck, rowCheck } from '../touchcore/apps/science-playground/lab.js';

test('SUMMON with an active guardian does not drain energy (audit finding 4)', () => {
  const s = fresh(0, { energy: 2 });
  const withGuardian = moveHero(s, { type: 'SUMMON', payload: {} });
  assert.equal(withGuardian.guardian, 1);
  assert.equal(withGuardian.energy, 1);
  const again = moveHero(withGuardian, { type: 'SUMMON', payload: {} });
  assert.equal(again.energy, 1, 'second SUMMON must not drain energy while a guardian is active');
  assert.equal(again.guardian, 1);
  assert.match(again.message, /already stands guard/);
});

test('FOCUS at full energy is an honest no-op (audit finding 6)', () => {
  const s = fresh(0, { energy: 4 });
  const next = moveHero(s, { type: 'FOCUS', payload: {} });
  assert.equal(next.energy, 4);
  assert.match(next.message, /already full/, 'must not claim energy was regained at the cap');
});

test('inverseSquareCheck returns null instead of Infinity for a zero-signal row (audit finding 7)', () => {
  const a = { mass: 2, distance: 1, signal: 0 };
  const b = { mass: 2, distance: 2, signal: 0.5 };
  assert.equal(inverseSquareCheck(a, b), null);
  // Unchanged for ordinary rows: doubling distance quarters the signal.
  const ok = inverseSquareCheck({ mass: 2, distance: 1, signal: 4 }, { mass: 2, distance: 2, signal: 1 });
  assert.equal(ok.ok, true);
});

test('rowCheck returns null instead of Infinity when the previous reading is zero (audit finding 9)', () => {
  const prev = { experiment: 'pendulum', gravity: 9.8, length: 1, period: 0 };
  const row = { experiment: 'pendulum', gravity: 9.8, length: 2, period: 0.9 };
  assert.equal(rowCheck(prev, row), null);
});

test('rowCheck returns null instead of throwing for an unknown experiment (found in review)', () => {
  const prev = { experiment: 'radiation', mass: 4, distance: 2, reading: 0 };
  const row = { experiment: 'radiation', mass: 4, distance: 4, reading: 0.25 };
  assert.equal(rowCheck(prev, row), null);
});
