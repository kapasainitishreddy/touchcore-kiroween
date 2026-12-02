
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../touchcore/core/engine.js';

const initial = { count: 0 };
function reducer(state, event) {
  if (event.type === 'INC') state.count += event.payload.by ?? 1;
  else if (event.type === 'DEC') state.count -= event.payload.by ?? 1;
  return state;
}
function make(opts = {}) {
  return createEngine({ initialState: initial, reducer, ...opts });
}

// ---------------------------------------------------------------------------
// Event history recording and ordering
// ---------------------------------------------------------------------------

test('getEvents returns events in dispatch order', () => {
  const engine = make();
  engine.dispatch('INC', { by: 1 });
  engine.dispatch('INC', { by: 2 });
  engine.dispatch('DEC', { by: 1 });
  const events = engine.getEvents();
  assert.equal(events.length, 3);
  assert.equal(events[0].type, 'INC');
  assert.equal(events[0].payload.by, 1);
  assert.equal(events[1].type, 'INC');
  assert.equal(events[1].payload.by, 2);
  assert.equal(events[2].type, 'DEC');
  assert.equal(events[2].payload.by, 1);
});

test('getEvents returns a snapshot — mutating the result does not affect internal history', () => {
  const engine = make();
  engine.dispatch('INC', { by: 1 });
  const first = engine.getEvents();
  first.push({ type: 'FAKE', payload: {} });
  first[0].payload.by = 999;
  const second = engine.getEvents();
  assert.equal(second.length, 1);
  assert.equal(second[0].payload.by, 1);
});

test('getEvents is empty on a fresh engine', () => {
  const engine = make();
  assert.deepEqual(engine.getEvents(), []);
});

test('getEvents length matches the step count in subscribe notifications', () => {
  const engine = make();
  const counts = [];
  engine.subscribe((_state, count) => counts.push(count));
  engine.dispatch('INC', { by: 1 });
  engine.dispatch('INC', { by: 1 });
  // counts[0] is the immediate notification on subscribe (0 events)
  assert.equal(counts[0], 0);
  assert.equal(counts[1], 1);
  assert.equal(counts[2], 2);
});

// ---------------------------------------------------------------------------
// Redo after undo
// ---------------------------------------------------------------------------

test('redo after undo reapplies the event and restores state', () => {
  const engine = make();
  engine.dispatch('INC', { by: 5 });
  assert.equal(engine.getState().count, 5);
  engine.undo();
  assert.equal(engine.getState().count, 0);
  assert.equal(engine.canRedo(), true);
  engine.redo();
  assert.equal(engine.getState().count, 5);
  assert.equal(engine.getEvents().length, 1);
  assert.equal(engine.canRedo(), false);
});

test('multiple undo/redo cycles restore correct intermediate states', () => {
  const engine = make();
  engine.dispatch('INC', { by: 1 });
  engine.dispatch('INC', { by: 2 });
  engine.dispatch('INC', { by: 4 });
  // count = 7, 3 events
  engine.undo(); // back to 3
  engine.undo(); // back to 1
  assert.equal(engine.getState().count, 1);
  assert.equal(engine.getEvents().length, 1);
  engine.redo(); // forward to 3
  assert.equal(engine.getState().count, 3);
  assert.equal(engine.getEvents().length, 2);
  engine.redo(); // forward to 7
  assert.equal(engine.getState().count, 7);
  assert.equal(engine.getEvents().length, 3);
  assert.equal(engine.canRedo(), false);
});

test('redo returns false when there is nothing to redo', () => {
  const engine = make();
  assert.equal(engine.redo(), false);
  engine.dispatch('INC', { by: 1 });
  assert.equal(engine.redo(), false);
});

// ---------------------------------------------------------------------------
// Redo invalidation on a new dispatch
// ---------------------------------------------------------------------------

test('dispatch after undo clears the redo stack', () => {
  const engine = make();
  engine.dispatch('INC', { by: 10 });
  engine.dispatch('INC', { by: 10 });
  engine.undo();
  assert.equal(engine.canRedo(), true);
  engine.dispatch('DEC', { by: 1 });
  assert.equal(engine.canRedo(), false);
  assert.equal(engine.redo(), false);
});

test('state after dispatch-invalidated redo is determined only by the new branch', () => {
  const engine = make();
  engine.dispatch('INC', { by: 3 });
  engine.undo();
  engine.dispatch('INC', { by: 7 });
  assert.equal(engine.getState().count, 7);
  assert.equal(engine.getEvents().length, 1);
  assert.equal(engine.getEvents()[0].payload.by, 7);
});

// ---------------------------------------------------------------------------
// maxEvents bound
// ---------------------------------------------------------------------------

test('dispatch throws when the event log is full', () => {
  const engine = make({ maxEvents: 3 });
  engine.dispatch('INC', { by: 1 });
  engine.dispatch('INC', { by: 1 });
  engine.dispatch('INC', { by: 1 });
  assert.throws(
    () => engine.dispatch('INC', { by: 1 }),
    /History full/
  );
});

test('state is consistent up to the maxEvents limit before overflow', () => {
  const engine = make({ maxEvents: 5 });
  for (let i = 0; i < 5; i++) engine.dispatch('INC', { by: 1 });
  assert.equal(engine.getState().count, 5);
  assert.equal(engine.getEvents().length, 5);
});

test('createEngine rejects a maxEvents value of 0', () => {
  assert.throws(
    () => createEngine({ initialState: initial, reducer, maxEvents: 0 }),
    /Invalid event limit/
  );
});

test('createEngine rejects a non-integer maxEvents', () => {
  assert.throws(
    () => createEngine({ initialState: initial, reducer, maxEvents: 1.5 }),
    /Invalid event limit/
  );
});

// ---------------------------------------------------------------------------
// validate option rejecting a dispatch
// ---------------------------------------------------------------------------

test('dispatch returns false when validate rejects the event', () => {
  const engine = createEngine({
    initialState: initial,
    reducer,
    validate: (type, payload) => !(type === 'INC' && payload.by > 10),
  });
  assert.equal(engine.dispatch('INC', { by: 11 }), false);
  assert.equal(engine.getState().count, 0);
  assert.equal(engine.getEvents().length, 0);
});

test('validate rejection leaves state and history unchanged', () => {
  const engine = createEngine({
    initialState: initial,
    reducer,
    validate: (type, payload) => !(type === 'DEC' && payload.by > 5),
  });
  engine.dispatch('INC', { by: 3 });
  const before = engine.getState();
  const histBefore = engine.getEvents();
  engine.dispatch('DEC', { by: 99 });
  assert.deepEqual(engine.getState(), before);
  assert.deepEqual(engine.getEvents(), histBefore);
});

test('valid events are still accepted after a rejected one', () => {
  let callCount = 0;
  const engine = createEngine({
    initialState: initial,
    reducer,
    validate: (type, payload) => {
      callCount++;
      return !(type === 'INC' && payload.by < 0);
    },
  });
  assert.equal(engine.dispatch('INC', { by: -1 }), false);
  assert.equal(engine.dispatch('INC', { by: 2 }), true);
  assert.equal(engine.getState().count, 2);
  // The gate consults validate on every dispatch attempt, accepted or not.
  assert.ok(callCount >= 2);
});

test('validate is called with the correct type and payload arguments', () => {
  const calls = [];
  const engine = createEngine({
    initialState: initial,
    reducer,
    validate: (type, payload) => { calls.push({ type, payload: { ...payload } }); return true; },
  });
  engine.dispatch('INC', { by: 4 });
  engine.dispatch('DEC', { by: 2 });
  // The engine may consult validate more than once per dispatch (gate and
  // apply); assert the arguments it receives, not an exact call count.
  const distinct = calls.filter((c, i) => i === 0 || c.type !== calls[i - 1].type);
  assert.deepEqual(distinct, [
    { type: 'INC', payload: { by: 4 } },
    { type: 'DEC', payload: { by: 2 } },
  ]);
});
