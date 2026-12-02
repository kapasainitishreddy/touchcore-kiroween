import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../touchcore/core/engine.js';
import { initialState, reducer, validate } from '../touchcore/templates/starter-app/reducer.js';

test('starter app reducer runs the full engine contract', () => {
  const engine = createEngine({ initialState, reducer, validate });
  assert.equal(engine.getState().flame, 3);

  assert.equal(engine.dispatch('STOKE', { amount: 2 }), true);
  assert.equal(engine.getState().flame, 5);
  assert.equal(engine.dispatch('STOKE', { amount: 99 }), false, 'validate rejects out-of-range stoke');
  assert.equal(engine.dispatch('WARP', {}), false, 'validate rejects unknown event types');

  engine.dispatch('BURN', {});
  assert.equal(engine.getState().flame, 4);
  assert.equal(engine.undo(), true);
  assert.equal(engine.getState().flame, 5);
  assert.equal(engine.canRedo(), true);
  assert.equal(engine.redo(), true);
  assert.equal(engine.getState().flame, 4);
});

test('starter app flame stays within authored bounds', () => {
  const engine = createEngine({ initialState, reducer, validate });
  for (let i = 0; i < 20; i++) engine.dispatch('STOKE', { amount: 5 });
  assert.equal(engine.getState().flame, 9, 'flame caps at 9');
  for (let i = 0; i < 20; i++) engine.dispatch('BURN', {});
  assert.equal(engine.getState().flame, 0, 'flame floors at 0');
});

test('starter app fork and export/import round-trip through the engine', () => {
  const engine = createEngine({ initialState, reducer, validate });
  engine.dispatch('STOKE', { amount: 3 });
  engine.dispatch('BURN', {});

  const branch = engine.fork();
  branch.dispatch('STOKE', { amount: 1 });
  assert.equal(branch.getState().flame, 6);
  assert.equal(engine.getState().flame, 5, 'fork does not disturb the original');

  const restored = createEngine({ initialState, reducer, validate });
  assert.equal(restored.import(branch.export()), true);
  assert.deepEqual(restored.getState(), branch.getState());

  const foreign = createEngine({ initialState: { flame: 0, log: [] }, reducer, validate });
  assert.throws(() => foreign.import(branch.export()), /not compatible/, 'baseline mismatch rejected atomically');
  assert.equal(foreign.getState().flame, 0);
});
