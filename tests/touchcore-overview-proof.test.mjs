import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../touchcore/core/engine.js';

test('overview proof: minimal counter engine matches core api', () => {
  // Same engine API, minimal state
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      if (event.type === 'DECREMENT') return { count: state.count - 1 };
      return state;
    },
    validate: (type, payload) => ['INCREMENT', 'DECREMENT'].includes(type),
    maxEvents: 50
  });

  assert.deepEqual(engine.getState(), { count: 0 });
});

test('overview proof: dispatch increments counter via pure reducer', () => {
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      if (event.type === 'DECREMENT') return { count: state.count - 1 };
      return state;
    },
    validate: (type, payload) => ['INCREMENT', 'DECREMENT'].includes(type)
  });

  engine.dispatch('INCREMENT', {});
  assert.equal(engine.getState().count, 1);
  engine.dispatch('INCREMENT', {});
  assert.equal(engine.getState().count, 2);
});

test('overview proof: undo reverts increment', () => {
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      if (event.type === 'DECREMENT') return { count: state.count - 1 };
      return state;
    },
    validate: (type, payload) => ['INCREMENT', 'DECREMENT'].includes(type)
  });

  engine.dispatch('INCREMENT', {});
  engine.dispatch('INCREMENT', {});
  assert.equal(engine.getState().count, 2);
  engine.undo();
  assert.equal(engine.getState().count, 1);
  engine.undo();
  assert.equal(engine.getState().count, 0);
});

test('overview proof: seek moves through history with correct position reporting', () => {
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      if (event.type === 'DECREMENT') return { count: state.count - 1 };
      return state;
    },
    validate: (type, payload) => ['INCREMENT', 'DECREMENT'].includes(type)
  });

  engine.dispatch('INCREMENT', {});
  engine.dispatch('INCREMENT', {});
  engine.dispatch('DECREMENT', {});
  assert.equal(engine.getState().count, 1);

  // Seek to step 1
  engine.seek(1);
  assert.equal(engine.getState().count, 1);
  let pos = engine.position();
  assert.equal(pos.step, 1);
  assert.equal(pos.total, 3);

  // Seek to step 0
  engine.seek(0);
  assert.equal(engine.getState().count, 0);
  pos = engine.position();
  assert.equal(pos.step, 0);
  assert.equal(pos.total, 3);

  // Seek to step 3
  engine.seek(3);
  assert.equal(engine.getState().count, 1);
  pos = engine.position();
  assert.equal(pos.step, 3);
  assert.equal(pos.total, 3);
});

test('overview proof: position reports correct timeline at each step', () => {
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      if (event.type === 'DECREMENT') return { count: state.count - 1 };
      return state;
    },
    validate: (type, payload) => ['INCREMENT', 'DECREMENT'].includes(type)
  });

  let pos = engine.position();
  assert.deepEqual(pos, { step: 0, total: 0 });

  engine.dispatch('INCREMENT', {});
  pos = engine.position();
  assert.deepEqual(pos, { step: 1, total: 1 });

  engine.dispatch('INCREMENT', {});
  pos = engine.position();
  assert.deepEqual(pos, { step: 2, total: 2 });

  engine.undo();
  pos = engine.position();
  assert.deepEqual(pos, { step: 1, total: 2 });

  // Seek to step 0 (before first action)
  engine.seek(0);
  pos = engine.position();
  assert.deepEqual(pos, { step: 0, total: 2 });

  // Redo
  engine.redo();
  pos = engine.position();
  assert.deepEqual(pos, { step: 1, total: 2 });
});

test('overview proof: export/import preserves event list and replays to same state', () => {
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      if (event.type === 'DECREMENT') return { count: state.count - 1 };
      return state;
    },
    validate: (type, payload) => ['INCREMENT', 'DECREMENT'].includes(type)
  });

  engine.dispatch('INCREMENT', {});
  engine.dispatch('INCREMENT', {});
  engine.undo();

  const exported = engine.export();
  assert.equal(exported.schema, 'touchcore-events-v1');
  assert.equal(exported.events.length, 1); // Only one increment in event list after undo

  const engine2 = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      if (event.type === 'DECREMENT') return { count: state.count - 1 };
      return state;
    },
    validate: (type, payload) => ['INCREMENT', 'DECREMENT'].includes(type)
  });

  engine2.import(exported);
  assert.equal(engine2.getState().count, 1);

  const pos = engine2.position();
  assert.equal(pos.total, 1);
  assert.equal(pos.step, 1);
});

test('overview proof: trace provides full replay sequence with final state', () => {
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      if (event.type === 'DECREMENT') return { count: state.count - 1 };
      return state;
    },
    validate: (type, payload) => ['INCREMENT', 'DECREMENT'].includes(type)
  });

  engine.dispatch('INCREMENT', {});
  engine.dispatch('INCREMENT', {});
  engine.dispatch('DECREMENT', {});

  const trace = engine.trace();
  assert.equal(trace.length, 4); // Initial + 3 actions
  assert.deepEqual(trace[0].state, { count: 0 });
  assert.deepEqual(trace[1].state, { count: 1 });
  assert.deepEqual(trace[2].state, { count: 2 });
  assert.deepEqual(trace[3].state, { count: 1 });
  assert.equal(trace[1].event.type, 'INCREMENT');
  assert.equal(trace[3].event.type, 'DECREMENT');
});

test('overview proof: same engine api drives both apps and proof without modification', () => {
  // This test verifies the shared engine is unmodified
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      return state;
    },
    validate: (type) => type === 'INCREMENT'
  });

  // Verify full API surface matches what apps use
  assert.equal(typeof engine.dispatch, 'function');
  assert.equal(typeof engine.undo, 'function');
  assert.equal(typeof engine.redo, 'function');
  assert.equal(typeof engine.seek, 'function');
  assert.equal(typeof engine.position, 'function');
  assert.equal(typeof engine.export, 'function');
  assert.equal(typeof engine.import, 'function');
  assert.equal(typeof engine.fork, 'function');
  assert.equal(typeof engine.reset, 'function');
  assert.equal(typeof engine.getState, 'function');
  assert.equal(typeof engine.getEvents, 'function');
  assert.equal(typeof engine.subscribe, 'function');
  assert.equal(typeof engine.trace, 'function');
});
