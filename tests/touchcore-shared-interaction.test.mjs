import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrefs } from '../touchcore/core/prefs.js';
import { createTrace, instrument } from '../touchcore/core/inspector.js';
import { createEngine, bindDirections } from '../touchcore/core/engine.js';

// ---------------------------------------------------------------------------
// Minimal fake DOM helpers (same approach as touchcore-engine-limits.test.mjs)
// ---------------------------------------------------------------------------

function makeStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    _store: store,
  };
}

/** Build a minimal fake node with its own ownerDocument and defaultView. */
function makeFakeNode() {
  const listeners = {};
  const docListeners = {};
  const winListeners = {};

  const addTo = (map, type, fn) => { (map[type] ??= []).push(fn); };
  const removeFrom = (map, type, fn) => { if (map[type]) map[type] = map[type].filter(f => f !== fn); };
  const countIn = map => Object.values(map).reduce((s, a) => s + a.length, 0);
  const dispatchTo = (map, type, event) => (map[type] ?? []).forEach(fn => fn(event));

  const win = {
    addEventListener: (t, fn) => addTo(winListeners, t, fn),
    removeEventListener: (t, fn) => removeFrom(winListeners, t, fn),
    _listeners: winListeners,
    _dispatch: (type, event) => dispatchTo(winListeners, type, event),
    _count: () => countIn(winListeners),
  };

  const doc = {
    hidden: false,
    defaultView: win,
    addEventListener: (t, fn) => addTo(docListeners, t, fn),
    removeEventListener: (t, fn) => removeFrom(docListeners, t, fn),
    _listeners: docListeners,
    _dispatch: (type, event) => dispatchTo(docListeners, type, event),
    _count: () => countIn(docListeners),
  };

  const node = {
    ownerDocument: doc,
    _listeners: listeners,
    addEventListener: (t, fn) => addTo(listeners, t, fn),
    removeEventListener: (t, fn) => removeFrom(listeners, t, fn),
    _dispatch: (type, event) => dispatchTo(listeners, type, event),
    _count: () => countIn(listeners),
  };

  // Helpers that simulate the "closest" guard used by bindDirections.
  // The spec uses event.target.closest('input,...'), so we attach a minimal
  // target object with closest() returning null by default.
  node._makeEvent = (type, overrides = {}) => ({
    type,
    key: undefined,
    pointerId: 1,
    isPrimary: true,
    button: 0,
    clientX: 0,
    clientY: 0,
    preventDefault: () => {},
    target: { closest: () => null },
    ...overrides,
  });

  return { node, doc, win };
}

// ---------------------------------------------------------------------------
// 1. createPrefs
// ---------------------------------------------------------------------------

test('createPrefs: default tapMode is false when storage is empty', () => {
  const p = createPrefs(makeStorage());
  assert.equal(p.get('tapMode'), false);
});

test('createPrefs: set persists JSON under touchcore.prefs.v1', () => {
  const storage = makeStorage();
  const p = createPrefs(storage);
  p.set('tapMode', true);
  const raw = storage.getItem('touchcore.prefs.v1');
  assert.ok(raw, 'nothing was written to storage');
  const parsed = JSON.parse(raw);
  assert.equal(parsed.tapMode, true);
});

test('createPrefs: set with an unknown name throws TypeError', () => {
  const p = createPrefs(makeStorage());
  assert.throws(() => p.set('unknownPref', true), TypeError);
});

test('createPrefs: set with the wrong value type throws TypeError', () => {
  const p = createPrefs(makeStorage());
  // tapMode is boolean; passing a string must throw
  assert.throws(() => p.set('tapMode', 'yes'), TypeError);
});

test('createPrefs: subscriber fires exactly once when value changes', () => {
  const p = createPrefs(makeStorage());
  let calls = 0;
  p.subscribe(() => { calls++; });
  p.set('tapMode', true);
  assert.equal(calls, 1);
});

test('createPrefs: subscriber does not fire when set is called with the same value', () => {
  const p = createPrefs(makeStorage());
  let calls = 0;
  p.subscribe(() => { calls++; });
  p.set('tapMode', false); // already false — no change
  assert.equal(calls, 0);
});

test('createPrefs: subscriber receives the name and new value as arguments', () => {
  const p = createPrefs(makeStorage());
  let received = null;
  p.subscribe((name, value) => { received = { name, value }; });
  p.set('tapMode', true);
  assert.deepEqual(received, { name: 'tapMode', value: true });
});

test('createPrefs: unsubscribed listener no longer receives changes', () => {
  const p = createPrefs(makeStorage());
  let calls = 0;
  const off = p.subscribe(() => { calls++; });
  off();
  p.set('tapMode', true);
  assert.equal(calls, 0);
});

test('createPrefs: corrupt stored JSON falls back to defaults', () => {
  // Pre-seed storage with invalid JSON
  const storage = makeStorage({ 'touchcore.prefs.v1': '{corrupt::json}' });
  const p = createPrefs(storage);
  assert.equal(p.get('tapMode'), false);
});

test('createPrefs: stored JSON with correct key/type is loaded on construction', () => {
  const storage = makeStorage({
    'touchcore.prefs.v1': JSON.stringify({ tapMode: true }),
  });
  const p = createPrefs(storage);
  assert.equal(p.get('tapMode'), true);
});

test('createPrefs: stored JSON with wrong type for a key uses the default instead', () => {
  // tapMode should be boolean; storing a number for it must fall back to default
  const storage = makeStorage({
    'touchcore.prefs.v1': JSON.stringify({ tapMode: 1 }),
  });
  const p = createPrefs(storage);
  assert.equal(p.get('tapMode'), false);
});

// ---------------------------------------------------------------------------
// 2. createTrace / instrument
// ---------------------------------------------------------------------------

const traceInitial = { count: 0 };
function traceReducer(state, event) {
  if (event.type === 'INC') state.count += (event.payload.by ?? 1);
  if (event.type === 'DEC') state.count -= (event.payload.by ?? 1);
  return state;
}
function makeTraceEngine(opts = {}) {
  return createEngine({ initialState: traceInitial, reducer: traceReducer, ...opts });
}

test('instrument: accepted action records "state changed" outcome', () => {
  const engine = makeTraceEngine();
  const trace = createTrace();
  instrument(engine, trace);
  engine.dispatch('INC', { by: 1 });
  const rows = trace.rows();
  assert.equal(rows.length, 1);
  assert.match(rows[0].outcome, /state changed/);
});

test('instrument: rejected-by-validate action records "rejected" outcome', () => {
  const engine = createEngine({
    initialState: traceInitial,
    reducer: traceReducer,
    validate: (type) => type !== 'FORBIDDEN',
  });
  const trace = createTrace();
  instrument(engine, trace);
  engine.dispatch('FORBIDDEN', {});
  const rows = trace.rows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].outcome, 'rejected');
});

test('instrument: action that dispatches but leaves state unchanged records "accepted, state unchanged"', () => {
  // A dispatch where the reducer returns state without modifying it.
  const engine = createEngine({
    initialState: traceInitial,
    reducer: (state, _event) => state, // always unchanged
    validate: () => true,
  });
  const trace = createTrace();
  instrument(engine, trace);
  engine.dispatch('NOOP', {});
  const rows = trace.rows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].outcome, 'accepted, state unchanged');
});

test('instrument: input note is consumed by the next action only', () => {
  const engine = makeTraceEngine();
  const trace = createTrace();
  instrument(engine, trace);

  trace.note('keyboard ArrowRight');
  engine.dispatch('INC', { by: 1 }); // consumes the note
  engine.dispatch('INC', { by: 1 }); // no note — falls back to 'control'

  const rows = trace.rows();
  assert.equal(rows[0].input, 'keyboard ArrowRight');
  assert.equal(rows[1].input, 'control');
});

test('instrument: limit keeps only last N rows', () => {
  const engine = makeTraceEngine();
  const limit = 3;
  const trace = createTrace(limit);
  instrument(engine, trace);

  for (let i = 0; i < 7; i++) engine.dispatch('INC', { by: 1 });

  const rows = trace.rows();
  assert.equal(rows.length, limit);
  // The last row should reflect the most recent action.
  assert.match(rows[rows.length - 1].outcome, /state changed/);
});

test('instrument: row sequence numbers are monotonically increasing', () => {
  const engine = makeTraceEngine();
  const trace = createTrace(10);
  instrument(engine, trace);

  for (let i = 0; i < 5; i++) engine.dispatch('INC', { by: 1 });

  const rows = trace.rows();
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].n > rows[i - 1].n, `n is not increasing at index ${i}`);
  }
});

test('instrument: restores original dispatch on teardown', () => {
  const engine = makeTraceEngine();
  const trace = createTrace();
  const originalDispatch = engine.dispatch;
  const teardown = instrument(engine, trace);

  assert.notEqual(engine.dispatch, originalDispatch);
  teardown();
  assert.equal(engine.dispatch, originalDispatch);
});

// ---------------------------------------------------------------------------
// 3. bindDirections
// ---------------------------------------------------------------------------

test('bindDirections: keyboard ArrowLeft fires onDirection("left") and onInput receives "keyboard ArrowLeft"', () => {
  const { node, doc } = makeFakeNode();
  const directions = [];
  const inputs = [];

  const teardown = bindDirections(node, d => directions.push(d), {
    onInput: i => inputs.push(i),
  });

  doc._dispatch('keydown', node._makeEvent('keydown', { key: 'ArrowLeft' }));

  assert.deepEqual(directions, ['left']);
  assert.deepEqual(inputs, ['keyboard ArrowLeft']);
  teardown();
});

test('bindDirections: swipe:false ignores pointer swipes but keyboard still fires', () => {
  const { node, doc } = makeFakeNode();
  const directions = [];

  const teardown = bindDirections(node, d => directions.push(d), { swipe: false });

  // Simulate a horizontal pointer drag (should be ignored because swipe:false)
  node._dispatch('pointerdown', node._makeEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0 }));
  node._dispatch('pointerup',   node._makeEvent('pointerup',   { pointerId: 1, clientX: 100, clientY: 0 }));
  assert.deepEqual(directions, [], 'swipe should be ignored when swipe:false');

  // Keyboard should still work
  doc._dispatch('keydown', node._makeEvent('keydown', { key: 'ArrowRight' }));
  assert.deepEqual(directions, ['right']);
  teardown();
});

test('bindDirections: swipe:function fires only when function returns true', () => {
  const { node } = makeFakeNode();
  const directions = [];
  let swipeEnabled = false;

  const teardown = bindDirections(node, d => directions.push(d), {
    swipe: () => swipeEnabled,
  });

  // Drag while disabled — no direction
  node._dispatch('pointerdown', node._makeEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0 }));
  node._dispatch('pointerup',   node._makeEvent('pointerup',   { pointerId: 1, clientX: 100, clientY: 0 }));
  assert.deepEqual(directions, []);

  // Enable and drag again
  swipeEnabled = true;
  node._dispatch('pointerdown', node._makeEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0 }));
  node._dispatch('pointerup',   node._makeEvent('pointerup',   { pointerId: 1, clientX: 100, clientY: 0 }));
  assert.deepEqual(directions, ['right']);
  teardown();
});

test('bindDirections: onInput receives "swipe" on a completed pointer swipe', () => {
  const { node } = makeFakeNode();
  const inputs = [];

  const teardown = bindDirections(node, () => {}, { onInput: i => inputs.push(i) });

  node._dispatch('pointerdown', node._makeEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0 }));
  node._dispatch('pointerup',   node._makeEvent('pointerup',   { pointerId: 1, clientX: 50, clientY: 0 }));

  assert.deepEqual(inputs, ['swipe']);
  teardown();
});

test('bindDirections: a window blur mid-drag cancels the swipe', () => {
  const { node, win } = makeFakeNode();
  const directions = [];

  const teardown = bindDirections(node, d => directions.push(d), {});

  // Start drag
  node._dispatch('pointerdown', node._makeEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0 }));
  // Window loses focus — activePointer should be nulled
  win._dispatch('blur', {});
  // End the drag — should not fire
  node._dispatch('pointerup', node._makeEvent('pointerup', { pointerId: 1, clientX: 100, clientY: 0 }));

  assert.deepEqual(directions, [], 'blur mid-drag must cancel the swipe');
  teardown();
});

test('bindDirections: visibilitychange with doc.hidden=true mid-drag cancels the swipe', () => {
  const { node, doc } = makeFakeNode();
  const directions = [];

  const teardown = bindDirections(node, d => directions.push(d), {});

  node._dispatch('pointerdown', node._makeEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0 }));
  doc.hidden = true;
  doc._dispatch('visibilitychange', {});
  node._dispatch('pointerup', node._makeEvent('pointerup', { pointerId: 1, clientX: 100, clientY: 0 }));

  assert.deepEqual(directions, [], 'visibilitychange (hidden) mid-drag must cancel the swipe');
  teardown();
});

test('bindDirections: teardown removes window and document listeners — no calls after teardown', () => {
  const { node, doc, win } = makeFakeNode();
  const directions = [];
  const inputs = [];

  const teardown = bindDirections(node, d => directions.push(d), {
    onInput: i => inputs.push(i),
  });
  teardown();

  // Keyboard after teardown
  doc._dispatch('keydown', node._makeEvent('keydown', { key: 'ArrowUp' }));
  // Swipe after teardown
  node._dispatch('pointerdown', node._makeEvent('pointerdown', { pointerId: 1, clientX: 0,   clientY: 0 }));
  node._dispatch('pointerup',   node._makeEvent('pointerup',   { pointerId: 1, clientX: 100, clientY: 0 }));
  // Blur after teardown
  win._dispatch('blur', {});

  assert.deepEqual(directions, [], 'no direction events after teardown');
  assert.deepEqual(inputs, [], 'no input events after teardown');
});

test('bindDirections: repeated bind/teardown 50 times leaves zero listeners', () => {
  const { node, doc, win } = makeFakeNode();

  for (let i = 0; i < 50; i++) {
    const teardown = bindDirections(node, () => {}, {});
    teardown();
  }

  assert.equal(node._count(), 0, 'node listeners should be zero after all teardowns');
  assert.equal(doc._count(), 0, 'document listeners should be zero after all teardowns');
  assert.equal(win._count(), 0, 'window listeners should be zero after all teardowns');
});

test('bindDirections: swipe below threshold does not fire', () => {
  const { node } = makeFakeNode();
  const directions = [];

  const teardown = bindDirections(node, d => directions.push(d), { threshold: 32 });

  node._dispatch('pointerdown', node._makeEvent('pointerdown', { pointerId: 1, clientX: 0, clientY: 0 }));
  node._dispatch('pointerup',   node._makeEvent('pointerup',   { pointerId: 1, clientX: 20, clientY: 0 }));

  assert.deepEqual(directions, [], 'swipe below threshold must not fire');
  teardown();
});

test('bindDirections: keyboard is suppressed when keyboard:false option is passed', () => {
  const { node, doc } = makeFakeNode();
  const directions = [];

  const teardown = bindDirections(node, d => directions.push(d), { keyboard: false });

  doc._dispatch('keydown', node._makeEvent('keydown', { key: 'ArrowDown' }));

  assert.deepEqual(directions, [], 'keyboard event must be ignored when keyboard:false');
  teardown();
});

test('bindDirections: pointercancel clears active pointer so subsequent pointerup does not fire', () => {
  const { node } = makeFakeNode();
  const directions = [];

  const teardown = bindDirections(node, d => directions.push(d), {});

  node._dispatch('pointerdown', node._makeEvent('pointerdown', { pointerId: 1, clientX: 0,   clientY: 0 }));
  node._dispatch('pointercancel', node._makeEvent('pointercancel', { pointerId: 1 }));
  node._dispatch('pointerup',   node._makeEvent('pointerup',   { pointerId: 1, clientX: 100, clientY: 0 }));

  assert.deepEqual(directions, [], 'pointercancel must abort the in-progress swipe');
  teardown();
});
