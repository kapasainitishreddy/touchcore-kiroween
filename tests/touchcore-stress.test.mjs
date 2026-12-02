import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, bindDirections } from '../touchcore/core/engine.js';

const counter = opts => createEngine({
  initialState: { n: 0 },
  reducer: (s, e) => ({ n: s.n + (e.payload.amount || 1) }),
  validate: (t, p) => t === 'ADD' && typeof p === 'object' && !Array.isArray(p) && Number.isFinite(p.amount ?? 1),
  ...opts,
});

test('engine enforces the event cap on dispatch and recovers after reset', () => {
  const engine = counter({ maxEvents: 3 });
  engine.dispatch('ADD', { amount: 1 });
  engine.dispatch('ADD', { amount: 1 });
  engine.dispatch('ADD', { amount: 1 });
  assert.throws(() => engine.dispatch('ADD', { amount: 1 }), /History full/);
  assert.equal(engine.getState().n, 3, 'failed dispatch did not apply');
  engine.reset();
  assert.equal(engine.dispatch('ADD', { amount: 2 }), true, 'reset frees the log');
  assert.equal(engine.getState().n, 2);
});

test('engine rejects out-of-range event limits', () => {
  for (const maxEvents of [0, -1, 1.5, 50001, '10']) {
    assert.throws(() => counter({ maxEvents }), RangeError, `maxEvents=${maxEvents}`);
  }
});

test('import rejects oversized, mistyped and mismatched records atomically', () => {
  const engine = counter({ maxEvents: 2 });
  engine.dispatch('ADD', { amount: 5 });
  const before = engine.getState();
  const base = { schema: 'touchcore-events-v1', initialState: { n: 0 }, events: [{ type: 'ADD', payload: { amount: 1 } }] };
  const bad = [
    { ...base, schema: 'other' },
    { ...base, events: 'nope' },
    { ...base, events: [1, 2, 3] }, // exceeds cap of 2
    { ...base, initialState: { n: 1 } }, // baseline mismatch
    { ...base, events: [{ type: 'ADD' }] }, // missing payload
    { ...base, events: [{ type: 7, payload: { amount: 1 } }] }, // non-string type
    { ...base, events: [{ type: 'ADD', payload: { amount: 'x' } }] }, // validate fails mid-replay
    null,
    'string',
  ];
  for (const record of bad) {
    assert.throws(() => engine.import(record), Error, JSON.stringify(record));
    assert.deepEqual(engine.getState(), before, 'state untouched after rejection');
    assert.equal(engine.getEvents().length, 1, 'event log untouched after rejection');
  }
});

test('crafted payloads cannot pollute prototypes through dispatch or import', () => {
  const engine = createEngine({
    initialState: { n: 0 },
    reducer: (s, e) => ({ ...s, ...e.payload }),
    validate: () => true,
  });
  const dirty = JSON.parse('{"__proto__":{"polluted":true},"n":9}');
  engine.dispatch('ADD', dirty);
  assert.equal({}.polluted, undefined, 'dispatch did not pollute Object.prototype');
  const record = { schema: 'touchcore-events-v1', initialState: { n: 0 }, events: [{ type: 'ADD', payload: dirty }] };
  engine.import(record);
  assert.equal({}.polluted, undefined, 'import did not pollute Object.prototype');
  assert.equal(engine.getState().n, 9);
});

test('dispatch guards malformed input without side effects', () => {
  const engine = counter();
  for (const [type, payload] of [[123, {}], ['ADD', null], ['ADD', 'x'], ['ADD', [1]], ['WRONG', { amount: 1 }]]) {
    assert.equal(engine.dispatch(type, payload), false, `${type}/${JSON.stringify(payload)}`);
  }
  assert.equal(engine.getEvents().length, 0);
  engine.dispatch('ADD', { amount: 1 });
  assert.equal(engine.canRedo(), false);
  assert.equal(engine.redo(), false, 'empty redo stack is a no-op');
  assert.equal(engine.undo(), true);
  assert.equal(engine.undo(), false, 'undo at baseline is a no-op');
});

test('stored state and events are isolated from caller mutation', () => {
  const engine = counter();
  const payload = { amount: 4 };
  engine.dispatch('ADD', payload);
  payload.amount = 999;
  assert.equal(engine.getState().n, 4, 'stored event immune to payload mutation');
  const snapshot = engine.getState();
  snapshot.n = 999;
  assert.equal(engine.getState().n, 4, 'returned state is a copy');
  const log = engine.getEvents();
  log.length = 0;
  assert.equal(engine.getEvents().length, 1, 'returned log is a copy');
});

test('subscribe notifies immediately, per mutation, and unsubscribes cleanly', () => {
  const engine = counter();
  const calls = [];
  const off = engine.subscribe((state, count) => calls.push([state.n, count]));
  assert.deepEqual(calls, [[0, 0]], 'immediate initial call');
  engine.dispatch('ADD', { amount: 2 });
  engine.undo();
  off();
  engine.dispatch('ADD', { amount: 3 });
  assert.deepEqual(calls, [[0, 0], [2, 1], [0, 0]], 'no notification after unsubscribe');
  assert.throws(() => engine.subscribe('x'), TypeError);
});

function fakeNode() {
  const listeners = {};
  return {
    listeners,
    addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); },
    removeEventListener: (t, f) => { listeners[t] = (listeners[t] || []).filter(x => x !== f); },
    fire: (t, e) => { const event = t.startsWith('pointer') ? {button: 0, isPrimary: true, ...e} : e; (listeners[t] || []).slice().forEach(f => f(event)); },
    count: t => (listeners[t] || []).length,
  };
}

test('bindDirections ignores typing fields, honors threshold and pointercancel, tears down fully', () => {
  const node = fakeNode();
  const doc = fakeNode();
  node.ownerDocument = doc;
  const seen = [];
  const unbind = bindDirections(node, d => seen.push(d));

  // Arrow key on a normal target works.
  doc.fire('keydown', { key: 'ArrowUp', target: { closest: () => null }, preventDefault() {} });
  assert.deepEqual(seen, ['up']);
  // Arrow key inside a text field is left alone.
  doc.fire('keydown', { key: 'ArrowDown', target: { closest: sel => (sel.includes('input') ? {} : null) }, preventDefault() {} });
  assert.deepEqual(seen, ['up'], 'typing fields keep their keys');

  // Swipe below threshold does nothing.
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 1 });
  node.fire('pointerup', { target: {}, clientX: 10, clientY: 0, pointerId: 1 });
  assert.deepEqual(seen, ['up']);
  // Full swipe resolves to the dominant axis.
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 2 });
  node.fire('pointerup', { target: {}, clientX: 80, clientY: 5, pointerId: 2 });
  assert.deepEqual(seen, ['up', 'right']);
  // pointercancel abandons the gesture.
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 3 });
  node.fire('pointercancel', { pointerId: 3 });
  node.fire('pointerup', { target: {}, clientX: 0, clientY: 90, pointerId: 3 });
  assert.deepEqual(seen, ['up', 'right'], 'cancelled swipe does not fire');
  // Press starting on a button is ignored.
  node.fire('pointerdown', { target: { closest: sel => (sel.includes('button') ? {} : null) }, clientX: 0, clientY: 0, pointerId: 4 });
  node.fire('pointerup', { target: {}, clientX: 0, clientY: 90, pointerId: 4 });
  assert.deepEqual(seen, ['up', 'right'], 'button presses are not swipes');

  const before = { keydown: doc.count('keydown'), down: node.count('pointerdown'), up: node.count('pointerup'), cancel: node.count('pointercancel') };
  assert.deepEqual(before, { keydown: 1, down: 1, up: 1, cancel: 1 });
  unbind();
  assert.deepEqual({ keydown: doc.count('keydown'), down: node.count('pointerdown'), up: node.count('pointerup'), cancel: node.count('pointercancel') },
    { keydown: 0, down: 0, up: 0, cancel: 0 }, 'teardown removes every listener');
  doc.fire('keydown', { key: 'ArrowUp', target: { closest: () => null }, preventDefault() {} });
  assert.deepEqual(seen, ['up', 'right'], 'no callbacks after teardown');
});

test('bindDirections can disable the keyboard adapter', () => {
  const node = fakeNode();
  const doc = fakeNode();
  node.ownerDocument = doc;
  const seen = [];
  const unbind = bindDirections(node, d => seen.push(d), { keyboard: false });
  doc.fire('keydown', { key: 'ArrowUp', target: { closest: () => null }, preventDefault() {} });
  assert.deepEqual(seen, []);
  assert.equal(doc.count('keydown'), 1, 'listener registered but gated');
  unbind();
});

// Kiro-assisted adapter regressions, independently reviewed and extended.
test('bindDirections rejects non-primary button and secondary pointers', () => {
  const node = fakeNode();
  const doc = fakeNode();
  node.ownerDocument = doc;
  const seen = [];
  const unbind = bindDirections(node, d => seen.push(d));

  // Right mouse button (button=2) down/up does not start gesture
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 1, button: 2 });
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 1, button: 2 });
  assert.deepEqual(seen, [], 'right button ignored');

  // Middle button (button=1) down/up does not start gesture
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 2, button: 1 });
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 2, button: 1 });
  assert.deepEqual(seen, [], 'middle button ignored');

  // Primary button (button=0) works
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 3, button: 0 });
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 3, button: 0 });
  assert.deepEqual(seen, ['right'], 'primary button works');

  unbind();
});

test('bindDirections ignores secondary pointer during active primary gesture', () => {
  const node = fakeNode();
  const doc = fakeNode();
  node.ownerDocument = doc;
  const seen = [];
  const unbind = bindDirections(node, d => seen.push(d));

  // Primary pointer starts gesture
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 1, button: 0 });
  
  // Secondary pointer attempts to start (ignored, primary already active)
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 2, button: 0 });
  
  // Only primary pointer up fires the gesture
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 1, button: 0 });
  assert.deepEqual(seen, ['right'], 'secondary pointer did not interfere');

  // Secondary pointer up has no effect (no active gesture)
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 2, button: 0 });
  assert.deepEqual(seen, ['right'], 'secondary pointer up ignored');

  unbind();
});

test('bindDirections requires matching pointer id to release gesture', () => {
  const node = fakeNode();
  const doc = fakeNode();
  node.ownerDocument = doc;
  const seen = [];
  const unbind = bindDirections(node, d => seen.push(d));

  // Pointer 1 starts
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 1, button: 0 });
  
  // Pointer 2 up does not release pointer 1's gesture
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 2, button: 0 });
  assert.deepEqual(seen, [], 'mismatched pointer id ignored');

  // Pointer 1 up releases and fires
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 1, button: 0 });
  assert.deepEqual(seen, ['right'], 'matching pointer id fires');

  unbind();
});

test('bindDirections honors pointercancel only for active gesture pointer', () => {
  const node = fakeNode();
  const doc = fakeNode();
  node.ownerDocument = doc;
  const seen = [];
  const unbind = bindDirections(node, d => seen.push(d));

  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 1, button: 0 });
  
  // Cancel of non-active pointer does nothing
  node.fire('pointercancel', { pointerId: 2 });
  
  // Subsequent up of original pointer still fires (not cancelled)
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 1, button: 0 });
  assert.deepEqual(seen, ['right'], 'unrelated pointercancel ignored');

  // Now test active pointer cancel
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 3, button: 0 });
  node.fire('pointercancel', { pointerId: 3 });
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 3, button: 0 });
  assert.deepEqual(seen, ['right'], 'cancelled gesture does not fire on up');

  unbind();
});

test('bindDirections enforces threshold, keyboard, and interactive-control suppression', () => {
  const node = fakeNode();
  const doc = fakeNode();
  node.ownerDocument = doc;
  const seen = [];
  const unbind = bindDirections(node, d => seen.push(d), { keyboard: true, threshold: 40 });

  // Keyboard arrow key works
  doc.fire('keydown', { key: 'ArrowRight', target: { closest: () => null }, preventDefault() {} });
  assert.deepEqual(seen, ['right'], 'keyboard enabled');

  // Keyboard in contenteditable suppressed
  doc.fire('keydown', { key: 'ArrowDown', target: { closest: sel => (sel.includes('contenteditable') ? {} : null) }, preventDefault() {} });
  assert.deepEqual(seen, ['right'], 'contenteditable key suppressed');

  // Pointer gesture below threshold (35px) ignored
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 1, button: 0 });
  node.fire('pointerup', { target: {}, clientX: 35, clientY: 0, pointerId: 1, button: 0 });
  assert.deepEqual(seen, ['right'], 'below threshold ignored');

  // Pointer gesture at threshold (40px) fires
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 2, button: 0 });
  node.fire('pointerup', { target: {}, clientX: 40, clientY: 0, pointerId: 2, button: 0 });
  assert.deepEqual(seen, ['right', 'right'], 'at threshold fires');

  // Pointer starting on button ignored
  node.fire('pointerdown', { target: { closest: sel => (sel.includes('button') ? {} : null) }, clientX: 0, clientY: 0, pointerId: 3, button: 0 });
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 3, button: 0 });
  assert.deepEqual(seen, ['right', 'right'], 'button start suppressed');

  unbind();
});

test('bindDirections complete teardown clears all listeners and state', () => {
  const node = fakeNode();
  const doc = fakeNode();
  node.ownerDocument = doc;
  const seen = [];
  const unbind = bindDirections(node, d => seen.push(d));

  const before = { keydown: doc.count('keydown'), down: node.count('pointerdown'), up: node.count('pointerup'), cancel: node.count('pointercancel') };
  assert.deepEqual(before, { keydown: 1, down: 1, up: 1, cancel: 1 });

  // Start a gesture
  node.fire('pointerdown', { target: { closest: () => null }, clientX: 0, clientY: 0, pointerId: 1, button: 0 });
  
  // Unbind mid-gesture
  unbind();
  assert.deepEqual({ keydown: doc.count('keydown'), down: node.count('pointerdown'), up: node.count('pointerup'), cancel: node.count('pointercancel') },
    { keydown: 0, down: 0, up: 0, cancel: 0 }, 'all listeners removed');

  // Subsequent events have no effect
  doc.fire('keydown', { key: 'ArrowUp', target: { closest: () => null }, preventDefault() {} });
  node.fire('pointerup', { target: {}, clientX: 100, clientY: 0, pointerId: 1, button: 0 });
  assert.deepEqual(seen, [], 'no callbacks after teardown');
});

test('non-primary idle input cannot start; invalid finishes discard state; editable pointer starts stay inert', () => {
  const node=fakeNode(),doc=fakeNode(),seen=[];node.ownerDocument=doc;
  const off=bindDirections(node,d=>seen.push(d));
  const event=(extra={})=>({target:{closest:()=>null},pointerId:1,clientX:0,clientY:0,...extra});
  node.fire('pointerdown',event({isPrimary:false}));node.fire('pointerup',event({isPrimary:false,clientX:100}));assert.deepEqual(seen,[]);
  for(const extra of [{button:1},{button:2},{isPrimary:false}]) {
    node.fire('pointerdown',event());node.fire('pointerup',event({...extra,clientX:100}));
    node.fire('pointerup',event({clientX:100}));assert.deepEqual(seen,[], 'invalid finish must not leave a stale gesture');
  }
  node.fire('pointerdown',event({target:{closest:s=>s.includes('[contenteditable]')?{}:null}}));node.fire('pointerup',event({clientX:100}));assert.deepEqual(seen,[]);
  node.fire('pointerdown',event());node.fire('pointerdown',event({isPrimary:false,pointerId:2,clientX:80}));node.fire('pointercancel',event({pointerId:2}));node.fire('pointerup',event({clientY:-100}));assert.deepEqual(seen,['up']);off();
});
