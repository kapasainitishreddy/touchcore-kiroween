import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../touchcore/core/engine.js';
// Assistant-written tests for the history scrubber (engine.seek / engine.position).
const make = (opts = {}) => createEngine({ initialState: { n: 0 }, reducer: (s, e) => ({ n: s.n + e.payload.by }), validate: (t, p) => t === 'INC' && Number.isInteger(p.by), ...opts });
const fill = (e, ...bys) => bys.forEach(by => e.dispatch('INC', { by }));

test('position reports step and total, including undone steps', () => {
  const e = make(); fill(e, 1, 2, 3);
  assert.deepEqual(e.position(), { step: 3, total: 3 });
  e.undo();
  assert.deepEqual(e.position(), { step: 2, total: 3 });
});
test('seek back changes state and keeps later steps for redo', () => {
  const e = make(); fill(e, 1, 2, 3);
  assert.equal(e.seek(1), true);
  assert.equal(e.getState().n, 1);
  assert.deepEqual(e.position(), { step: 1, total: 3 });
  assert.equal(e.redo(), true); assert.equal(e.getState().n, 3);
  assert.equal(e.redo(), true); assert.equal(e.getState().n, 6);
});
test('seek forward through undone steps, and to the start', () => {
  const e = make(); fill(e, 1, 2, 3);
  e.seek(0); assert.equal(e.getState().n, 0);
  e.seek(2); assert.equal(e.getState().n, 3);
  e.seek(3); assert.equal(e.getState().n, 6);
  assert.deepEqual(e.getEvents().map(x => x.payload.by), [1, 2, 3]);
});
test('seek to the current step returns false and notifies nobody', () => {
  const e = make(); fill(e, 1, 2);
  let calls = 0; e.subscribe(() => calls++); const base = calls;
  assert.equal(e.seek(2), false);
  assert.equal(calls, base);
});
test('seek rejects out-of-range and non-integer steps without changing anything', () => {
  const e = make(); fill(e, 1, 2);
  for (const bad of [-1, 3, 1.5, NaN, '1', undefined, null]) assert.throws(() => e.seek(bad), RangeError, String(bad));
  assert.deepEqual(e.position(), { step: 2, total: 2 }); assert.equal(e.getState().n, 3);
});
test('seek notifies subscribers once with the new state', () => {
  const e = make(); fill(e, 5, 5);
  const seen = []; e.subscribe((s, c) => seen.push([s.n, c])); seen.length = 0;
  e.seek(1);
  assert.deepEqual(seen, [[5, 1]]);
});
test('a new action after seeking back drops the abandoned future', () => {
  const e = make(); fill(e, 1, 2, 3);
  e.seek(1); e.dispatch('INC', { by: 10 });
  assert.equal(e.getState().n, 11);
  assert.deepEqual(e.position(), { step: 2, total: 2 });
  assert.equal(e.canRedo(), false);
});
test('seek then export and import round-trips the visible history only', () => {
  const e = make(); fill(e, 1, 2, 3); e.seek(2);
  const rec = e.export(); assert.equal(rec.events.length, 2);
  const f = make(); f.import(rec); assert.equal(f.getState().n, 3);
});
test('a reducer failure during seek leaves state and history untouched', () => {
  let boom = false;
  const e = createEngine({ initialState: { n: 0 }, reducer: (s, ev) => { if (boom) throw new Error('bad'); return { n: s.n + ev.payload.by }; } });
  e.dispatch('INC', { by: 1 }); e.dispatch('INC', { by: 2 });
  boom = true;
  assert.throws(() => e.seek(1));
  boom = false;
  assert.deepEqual(e.position(), { step: 2, total: 2 }); assert.equal(e.getState().n, 3);
});
test('undo after seeking back works from the sought position', () => {
  const e = make(); fill(e, 1, 2, 3); e.seek(2);
  e.undo(); assert.equal(e.getState().n, 1);
  assert.deepEqual(e.position(), { step: 1, total: 3 });
  e.seek(3); assert.equal(e.getState().n, 6);
});
test('redo order is preserved after a partial seek forward', () => {
  const e = make(); fill(e, 1, 2, 3, 4); e.seek(0); e.seek(2);
  assert.equal(e.redo(), true); assert.equal(e.getState().n, 6);
  assert.equal(e.redo(), true); assert.equal(e.getState().n, 10);
  assert.equal(e.redo(), false);
});
