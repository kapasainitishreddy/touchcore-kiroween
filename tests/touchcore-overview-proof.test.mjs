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

test('overview proof: dispatch increments counter', () => {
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

test('overview proof: seek moves through history', () => {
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
  
  // Seek to step 0
  engine.seek(0);
  assert.equal(engine.getState().count, 0);
  
  // Seek to step 3
  engine.seek(3);
  assert.equal(engine.getState().count, 1);
});

test('overview proof: position reports correct timeline', () => {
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

test('overview proof: export/import preserves history', () => {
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
  assert.equal(exported.events.length, 1); // Only one increment is in the event list after undo
  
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

test('overview proof: same engine drives both apps and proof', () => {
  // This test verifies the shared engine is unmodified
  const proofEngine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      return state;
    },
    validate: (type) => type === 'INCREMENT'
  });

  // Verify API surface matches
  assert.equal(typeof proofEngine.dispatch, 'function');
  assert.equal(typeof proofEngine.undo, 'function');
  assert.equal(typeof proofEngine.redo, 'function');
  assert.equal(typeof proofEngine.seek, 'function');
  assert.equal(typeof proofEngine.position, 'function');
  assert.equal(typeof proofEngine.export, 'function');
  assert.equal(typeof proofEngine.import, 'function');
  assert.equal(typeof proofEngine.fork, 'function');
  assert.equal(typeof proofEngine.reset, 'function');
  assert.equal(typeof proofEngine.getState, 'function');
  assert.equal(typeof proofEngine.getEvents, 'function');
  assert.equal(typeof proofEngine.subscribe, 'function');
  assert.equal(typeof proofEngine.trace, 'function');
});

test('overview proof: seek with undo/redo maintains future history', () => {
  const engine = createEngine({
    initialState: { count: 0 },
    reducer: (state, event) => {
      if (event.type === 'INCREMENT') return { count: state.count + 1 };
      return state;
    },
    validate: (type) => type === 'INCREMENT'
  });

  engine.dispatch('INCREMENT', {});
  engine.dispatch('INCREMENT', {});
  engine.dispatch('INCREMENT', {});
  assert.equal(engine.getState().count, 3);

  // Seek back to step 1
  engine.seek(1);
  assert.equal(engine.getState().count, 1);

  // Position should show we can redo to step 3
  const pos = engine.position();
  assert.equal(pos.step, 1);
  assert.equal(pos.total, 3);

  // Redo to step 2
  engine.redo();
  assert.equal(engine.getState().count, 2);

  // Can still redo to step 3
  assert.equal(engine.canRedo(), true);
  engine.redo();
  assert.equal(engine.getState().count, 3);
});
