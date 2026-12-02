import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../touchcore/core/engine.js';

const initial = { count: 0 };
function reducer(state, event) {
  if (event.type === 'INC') state.count += (event.payload.by ?? 1);
  else if (event.type === 'DEC') state.count -= (event.payload.by ?? 1);
  return state;
}
function make(opts = {}) {
  return createEngine({ initialState: initial, reducer, ...opts });
}

// ---------------------------------------------------------------------------
// maxEvents cap: overflow throws, export/import round-trips within the cap
// ---------------------------------------------------------------------------

test('dispatch throws exactly at maxEvents+1 and state reflects only capped events', () => {
  const engine = make({ maxEvents: 3 });
  engine.dispatch('INC', { by: 1 });
  engine.dispatch('INC', { by: 2 });
  engine.dispatch('INC', { by: 4 });
  // count = 7, log = 3 events (at cap)
  assert.equal(engine.getEvents().length, 3);
  assert.equal(engine.getState().count, 7);
  assert.throws(() => engine.dispatch('INC', { by: 8 }), /History full/);
  // State must not change after the throw
  assert.equal(engine.getState().count, 7);
  assert.equal(engine.getEvents().length, 3);
});

test('export/import at the maxEvents cap preserves state and event count', () => {
  const engine = make({ maxEvents: 4 });
  engine.dispatch('INC', { by: 10 });
  engine.dispatch('INC', { by: 20 });
  engine.dispatch('INC', { by: 30 });
  engine.dispatch('INC', { by: 40 });
  const snapshot = engine.export();

  const fresh = make({ maxEvents: 4 });
  fresh.import(snapshot);
  assert.equal(fresh.getState().count, 100);
  assert.equal(fresh.getEvents().length, 4);
});

test('export/import round-trip then further dispatch respects remaining capacity', () => {
  const engine = make({ maxEvents: 5 });
  engine.dispatch('INC', { by: 1 });
  engine.dispatch('INC', { by: 1 });
  const snapshot = engine.export();

  const fresh = make({ maxEvents: 5 });
  fresh.import(snapshot);
  // 2 events loaded; 3 slots remain
  fresh.dispatch('INC', { by: 10 });
  fresh.dispatch('INC', { by: 10 });
  fresh.dispatch('INC', { by: 10 });
  assert.equal(fresh.getEvents().length, 5);
  assert.equal(fresh.getState().count, 32);
  assert.throws(() => fresh.dispatch('INC', { by: 1 }), /History full/);
});

// ---------------------------------------------------------------------------
// import of malformed JSON / incompatible records leaves state unchanged
// ---------------------------------------------------------------------------

test('import of a plain string leaves state and history unchanged', () => {
  const engine = make();
  engine.dispatch('INC', { by: 5 });
  const stateBefore = engine.getState();
  const histBefore = engine.getEvents();
  assert.throws(() => engine.import('not-an-object'));
  assert.deepEqual(engine.getState(), stateBefore);
  assert.deepEqual(engine.getEvents(), histBefore);
});

test('import of null leaves state and history unchanged', () => {
  const engine = make();
  engine.dispatch('INC', { by: 3 });
  const stateBefore = engine.getState();
  assert.throws(() => engine.import(null));
  assert.deepEqual(engine.getState(), stateBefore);
});

test('import with wrong schema string leaves state and history unchanged', () => {
  const engine = make();
  engine.dispatch('INC', { by: 2 });
  const stateBefore = engine.getState();
  assert.throws(() => engine.import({
    schema: 'wrong-schema',
    initialState: { count: 0 },
    events: []
  }));
  assert.deepEqual(engine.getState(), stateBefore);
});

test('import with mismatched initialState leaves state and history unchanged', () => {
  const engine = make();
  engine.dispatch('INC', { by: 7 });
  const stateBefore = engine.getState();
  assert.throws(() => engine.import({
    schema: 'touchcore-events-v1',
    initialState: { count: 99 },   // differs from baseline { count: 0 }
    events: []
  }));
  assert.deepEqual(engine.getState(), stateBefore);
});

test('import with an event count exceeding maxEvents leaves state and history unchanged', () => {
  const engine = make({ maxEvents: 2 });
  engine.dispatch('INC', { by: 1 });
  const stateBefore = engine.getState();
  const tooMany = Array.from({ length: 3 }, () => ({ type: 'INC', payload: { by: 1 } }));
  assert.throws(() => engine.import({
    schema: 'touchcore-events-v1',
    initialState: { count: 0 },
    events: tooMany
  }));
  assert.deepEqual(engine.getState(), stateBefore);
  assert.equal(engine.getEvents().length, 1);
});

test('import with an invalid (non-string-type) event in the list leaves state unchanged', () => {
  const engine = make();
  engine.dispatch('INC', { by: 4 });
  const stateBefore = engine.getState();
  assert.throws(() => engine.import({
    schema: 'touchcore-events-v1',
    initialState: { count: 0 },
    events: [{ type: 42, payload: {} }]   // type must be a string
  }));
  assert.deepEqual(engine.getState(), stateBefore);
});

// ---------------------------------------------------------------------------
// undo after import
// ---------------------------------------------------------------------------

test('undo after import walks back through imported events', () => {
  const engine = make();
  engine.dispatch('INC', { by: 3 });
  engine.dispatch('INC', { by: 5 });
  const snapshot = engine.export();

  const fresh = make();
  fresh.import(snapshot);
  assert.equal(fresh.getState().count, 8);

  fresh.undo();
  assert.equal(fresh.getState().count, 3);
  assert.equal(fresh.getEvents().length, 1);

  fresh.undo();
  assert.equal(fresh.getState().count, 0);
  assert.equal(fresh.getEvents().length, 0);

  // No more events to undo
  assert.equal(fresh.undo(), false);
});

test('undo after import clears the redo stack from the import', () => {
  // import resets future; redo should be unavailable right after import
  const engine = make();
  engine.dispatch('INC', { by: 2 });
  const snapshot = engine.export();

  const fresh = make();
  fresh.import(snapshot);
  assert.equal(fresh.canRedo(), false);

  fresh.undo();
  // Now redo should be available
  assert.equal(fresh.canRedo(), true);
  fresh.redo();
  assert.equal(fresh.getState().count, 2);
});

// ---------------------------------------------------------------------------
// reset then undo semantics
// ---------------------------------------------------------------------------

test('undo returns false immediately after reset', () => {
  const engine = make();
  engine.dispatch('INC', { by: 1 });
  engine.dispatch('INC', { by: 2 });
  engine.reset();
  assert.equal(engine.undo(), false);
  assert.equal(engine.getEvents().length, 0);
});

test('reset clears future so redo returns false', () => {
  const engine = make();
  engine.dispatch('INC', { by: 5 });
  engine.undo();                        // future has one event
  assert.equal(engine.canRedo(), true);
  engine.reset();
  assert.equal(engine.canRedo(), false);
  assert.equal(engine.redo(), false);
});

test('state after reset is the initial state regardless of prior dispatches', () => {
  const engine = make();
  engine.dispatch('INC', { by: 100 });
  engine.dispatch('DEC', { by: 40 });
  engine.reset();
  assert.deepEqual(engine.getState(), { count: 0 });
});

test('dispatch works normally after reset, and undo then fails once drained', () => {
  const engine = make();
  engine.dispatch('INC', { by: 10 });
  engine.reset();
  engine.dispatch('INC', { by: 3 });
  assert.equal(engine.getState().count, 3);
  assert.equal(engine.getEvents().length, 1);
  engine.undo();
  assert.equal(engine.getState().count, 0);
  assert.equal(engine.undo(), false);
});

// ---------------------------------------------------------------------------
// subscribers are notified exactly once per dispatch
// ---------------------------------------------------------------------------

test('subscriber is called exactly once per dispatch', () => {
  const engine = make();
  let callCount = 0;
  // subscribe triggers an immediate notification (count-0 state); skip it
  engine.subscribe(() => { callCount++; });
  callCount = 0;  // reset after the subscribe-time notification

  engine.dispatch('INC', { by: 1 });
  assert.equal(callCount, 1);

  engine.dispatch('INC', { by: 2 });
  assert.equal(callCount, 2);

  engine.dispatch('DEC', { by: 1 });
  assert.equal(callCount, 3);
});

test('multiple subscribers each receive exactly one call per dispatch', () => {
  const engine = make();
  const calls = [0, 0, 0];
  // reset per-subscriber counts after the subscribe-time calls
  const unsubs = [
    engine.subscribe(() => { calls[0]++; }),
    engine.subscribe(() => { calls[1]++; }),
    engine.subscribe(() => { calls[2]++; }),
  ];
  calls.fill(0);

  engine.dispatch('INC', { by: 1 });
  assert.deepEqual(calls, [1, 1, 1]);

  engine.dispatch('INC', { by: 1 });
  assert.deepEqual(calls, [2, 2, 2]);

  // Unsubscribing one should stop its notifications
  unsubs[1]();
  engine.dispatch('INC', { by: 1 });
  assert.deepEqual(calls, [3, 2, 3]);
});

test('subscriber is called exactly once for undo and once for redo', () => {
  const engine = make();
  let callCount = 0;
  engine.subscribe(() => { callCount++; });
  callCount = 0;

  engine.dispatch('INC', { by: 5 });
  callCount = 0;  // reset after dispatch notification

  engine.undo();
  assert.equal(callCount, 1);

  engine.redo();
  assert.equal(callCount, 2);
});

test('subscriber is called exactly once for reset', () => {
  const engine = make();
  let callCount = 0;
  engine.subscribe(() => { callCount++; });
  callCount = 0;

  engine.dispatch('INC', { by: 1 });
  callCount = 0;

  engine.reset();
  assert.equal(callCount, 1);
});

test('subscriber receives cloned state — mutating it does not affect engine state', () => {
  const engine = make();
  let captured = null;
  engine.subscribe((s) => { captured = s; });

  engine.dispatch('INC', { by: 7 });
  assert.ok(captured !== null);
  captured.count = 9999;    // mutate the delivered snapshot

  // Engine state must be unaffected
  assert.equal(engine.getState().count, 7);
});

// ---------------------------------------------------------------------------
// Added by the assistant after mutation checks showed these two were unguarded
// ---------------------------------------------------------------------------

test('a new dispatch after undo clears the redo stack', () => {
  const engine = make();
  engine.dispatch('INC', { by: 1 });
  engine.undo();
  assert.equal(engine.canRedo(), true);
  engine.dispatch('INC', { by: 5 });
  assert.equal(engine.canRedo(), false);
  assert.equal(engine.redo(), false);
  assert.equal(engine.getState().count, 5);
});

test('importing a record clears a pending redo stack', () => {
  const engine = make();
  engine.dispatch('INC', { by: 1 });
  engine.undo();
  assert.equal(engine.canRedo(), true);
  const other = make();
  other.dispatch('INC', { by: 3 });
  engine.import(other.export());
  assert.equal(engine.canRedo(), false);
  assert.equal(engine.getState().count, 3);
});
