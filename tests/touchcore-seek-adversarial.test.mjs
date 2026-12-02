/**
 * Adversarial tests: seek() interacting with fork, export/import, trace, reset,
 * maxEvents, undo, repeated seek, and getEvents aliasing.
 *
 * Counter engine: initialState {n:0}, event INC {by: integer}.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../touchcore/core/engine.js';

const initialState = { n: 0 };
const reducer = (s, e) => ({ n: s.n + e.payload.by });
const validate = (t, p) => t === 'INC' && Number.isInteger(p.by);

/** Build a fresh counter engine. */
function counter(opts = {}) {
  return createEngine({ initialState, reducer, validate, ...opts });
}

/** Dispatch `count` INC events each incrementing by 1 and return the engine. */
function fill(eng, count) {
  for (let i = 0; i < count; i++) eng.dispatch('INC', { by: 1 });
  return eng;
}

// ---------------------------------------------------------------------------
// 1. fork after seek back copies only the visible (committed) history
// ---------------------------------------------------------------------------
describe('seek + fork', () => {
  it('fork after seek-back contains only the events up to the seek target', () => {
    const eng = fill(counter(), 5); // steps 0-5, n=5
    // Undo two so future is non-empty, then seek back one more step.
    eng.undo(); eng.undo(); // position {step:3, total:5}
    eng.seek(1);            // position {step:1, total:5}, n=1

    const branch = eng.fork();

    // Branch reflects committed history only (1 event).
    assert.equal(branch.position().step, 1);
    assert.equal(branch.position().total, 1); // fork has no future
    assert.deepEqual(branch.getState(), { n: 1 });

    // The branch's export events length matches its step.
    assert.equal(branch.export().events.length, 1);

    // Advancing the original does not affect the branch.
    eng.seek(3);
    assert.equal(branch.position().step, 1);
  });

  it('mutations to fork do not affect the original after seek', () => {
    const eng = fill(counter(), 4);
    eng.seek(2);
    const branch = eng.fork();
    branch.dispatch('INC', { by: 10 });

    assert.deepEqual(eng.getState(), { n: 2 });
    assert.equal(eng.position().step, 2);
  });
});

// ---------------------------------------------------------------------------
// 2. export after seek, then import into a fresh engine matches
// ---------------------------------------------------------------------------
describe('seek + export + import', () => {
  it('fresh engine after import of a mid-timeline export matches state and position', () => {
    const eng = fill(counter(), 6);
    eng.seek(3); // step 3, n=3

    const snap = eng.export();
    const fresh = counter();
    fresh.import(snap);

    assert.deepEqual(fresh.getState(), { n: 3 });
    assert.equal(fresh.position().step, 3);
    assert.equal(fresh.position().total, 3); // import clears future
    assert.deepEqual(fresh.getEvents(), eng.getEvents());
  });

  it('export schema is touchcore-events-v1 and events array length equals step', () => {
    const eng = fill(counter(), 5);
    eng.seek(2);
    const snap = eng.export();

    assert.equal(snap.schema, 'touchcore-events-v1');
    assert.equal(snap.events.length, 2);
  });

  it('export from step 0 (seek all the way back) imports cleanly', () => {
    const eng = fill(counter(), 4);
    eng.seek(0); // n=0, step=0, total=4

    const snap = eng.export();
    const fresh = counter();
    fresh.import(snap);

    assert.deepEqual(fresh.getState(), { n: 0 });
    assert.equal(fresh.position().step, 0);
    assert.equal(fresh.position().total, 0);
  });
});

// ---------------------------------------------------------------------------
// 3. import after seek clears the redo future (position total equals step)
// ---------------------------------------------------------------------------
describe('seek then import clears future', () => {
  it('importing into an engine that has a non-empty future collapses total to step', () => {
    const eng = fill(counter(), 5);
    eng.seek(2); // future has 3 events

    assert.equal(eng.position().total, 5); // sanity: future is present before import

    // Import a 3-event snapshot.
    const snap = fill(counter(), 3).export();
    eng.import(snap);

    assert.equal(eng.position().step, 3);
    assert.equal(eng.position().total, 3); // future was cleared by import
    assert.equal(eng.canRedo(), false);
    assert.deepEqual(eng.getState(), { n: 3 });
  });

  it('import after seek back to 0 also clears future', () => {
    const eng = fill(counter(), 4);
    eng.seek(0);
    assert.equal(eng.position().total, 4);

    eng.import(fill(counter(), 1).export());

    assert.equal(eng.position().step, 1);
    assert.equal(eng.position().total, 1);
    assert.equal(eng.canRedo(), false);
  });
});

// ---------------------------------------------------------------------------
// 4. trace() length equals step + 1 after seek
// ---------------------------------------------------------------------------
describe('seek + trace', () => {
  it('trace length is step+1 (baseline frame included) after seeking to middle', () => {
    const eng = fill(counter(), 7);
    eng.seek(4);

    const tr = eng.trace();
    assert.equal(tr.length, 5); // step 4 → 5 frames (0..4)
    assert.equal(tr[0].step, 0);
    assert.deepEqual(tr[0].state, { n: 0 });
    assert.equal(tr[4].step, 4);
    assert.deepEqual(tr[4].state, { n: 4 });
  });

  it('trace length is 1 (baseline only) after seek to 0', () => {
    const eng = fill(counter(), 5);
    eng.seek(0);

    const tr = eng.trace();
    assert.equal(tr.length, 1);
    assert.equal(tr[0].step, 0);
    assert.deepEqual(tr[0].state, { n: 0 });
  });

  it('each trace frame carries the correct cumulative state after seek', () => {
    const eng = counter();
    eng.dispatch('INC', { by: 2 });
    eng.dispatch('INC', { by: 3 });
    eng.dispatch('INC', { by: 5 });
    eng.seek(2); // commit frames 0,1,2 (by=2 and by=3)

    const tr = eng.trace();
    assert.equal(tr.length, 3);
    assert.deepEqual(tr[1].state, { n: 2 });
    assert.deepEqual(tr[2].state, { n: 5 });
  });
});

// ---------------------------------------------------------------------------
// 5. seek then reset gives position {step:0, total:0}
// ---------------------------------------------------------------------------
describe('seek + reset', () => {
  it('reset after a mid-timeline seek clears everything', () => {
    const eng = fill(counter(), 6);
    eng.seek(3);

    eng.reset();

    assert.deepEqual(eng.position(), { step: 0, total: 0 });
    assert.deepEqual(eng.getState(), { n: 0 });
    assert.equal(eng.canRedo(), false);
    assert.equal(eng.getEvents().length, 0);
  });

  it('dispatch after seek-then-reset works from a clean baseline', () => {
    const eng = fill(counter(), 4);
    eng.seek(2);
    eng.reset();
    eng.dispatch('INC', { by: 7 });

    assert.deepEqual(eng.getState(), { n: 7 });
    assert.equal(eng.position().step, 1);
    assert.equal(eng.position().total, 1);
  });
});

// ---------------------------------------------------------------------------
// 6. seek with maxEvents=3, then dispatch up to the cap
// ---------------------------------------------------------------------------
describe('seek + maxEvents cap', () => {
  it('seek back to 1 of 3, then dispatch fills to the cap without throwing', () => {
    const eng = counter({ maxEvents: 3 });
    fill(eng, 3); // at cap; step=3, total=3

    eng.seek(1); // step=1, total=3; dispatch will clear future, leaving 1 event

    // After seek(1) future=[e3,e2], events=[e1].
    // dispatch clears future; now we have room for 2 more before hitting cap=3.
    assert.equal(eng.dispatch('INC', { by: 10 }), true);
    assert.equal(eng.dispatch('INC', { by: 20 }), true);
    assert.equal(eng.position().step, 3);
    assert.equal(eng.position().total, 3);
    assert.deepEqual(eng.getState(), { n: 31 }); // 1+10+20

    assert.throws(() => eng.dispatch('INC', { by: 1 }), /History full/);
  });

  it('seek to 0 with maxEvents=3 then fill to cap succeeds', () => {
    const eng = counter({ maxEvents: 3 });
    fill(eng, 2);
    eng.seek(0);

    fill(eng, 3); // exactly fills the cap

    assert.equal(eng.position().step, 3);
    assert.deepEqual(eng.getState(), { n: 3 });
    assert.throws(() => eng.dispatch('INC', { by: 1 }), /History full/);
  });
});

// ---------------------------------------------------------------------------
// 7. undo to empty then seek forward to the end
// ---------------------------------------------------------------------------
describe('undo to empty + seek forward', () => {
  it('after undoing all events seek restores each prior step correctly', () => {
    const eng = counter();
    eng.dispatch('INC', { by: 2 });
    eng.dispatch('INC', { by: 3 });
    eng.dispatch('INC', { by: 5 });
    // Undo all three.
    eng.undo(); eng.undo(); eng.undo();

    assert.equal(eng.position().step, 0);
    assert.equal(eng.position().total, 3);
    assert.deepEqual(eng.getState(), { n: 0 });

    // Seek forward one at a time and verify state.
    eng.seek(1);
    assert.deepEqual(eng.getState(), { n: 2 });
    assert.equal(eng.position().step, 1);

    eng.seek(2);
    assert.deepEqual(eng.getState(), { n: 5 });

    eng.seek(3);
    assert.deepEqual(eng.getState(), { n: 10 });
    assert.equal(eng.position().total, 3);
    assert.equal(eng.canRedo(), false);
  });

  it('seek to total (end) after full undo restores canRedo to false', () => {
    const eng = fill(counter(), 4);
    eng.undo(); eng.undo(); eng.undo(); eng.undo();
    assert.equal(eng.canRedo(), true);

    eng.seek(4); // jump to the end in one move

    assert.equal(eng.canRedo(), false);
    assert.deepEqual(eng.getState(), { n: 4 });
    assert.equal(eng.position().step, 4);
    assert.equal(eng.position().total, 4);
  });
});

// ---------------------------------------------------------------------------
// 8. repeated seek back and forth 50 times gives the same state as direct replay
// ---------------------------------------------------------------------------
describe('repeated seek stability', () => {
  it('50 round-trips between step 2 and step 8 always land on the correct state', () => {
    const eng = fill(counter(), 10);
    // Establish reference states via clean replays.
    const ref2 = fill(counter(), 2).getState();  // {n:2}
    const ref8 = fill(counter(), 8).getState();  // {n:8}

    for (let i = 0; i < 50; i++) {
      eng.seek(2);
      assert.deepEqual(eng.getState(), ref2, `failed at iteration ${i} (seek 2)`);
      assert.equal(eng.position().step, 2);

      eng.seek(8);
      assert.deepEqual(eng.getState(), ref8, `failed at iteration ${i} (seek 8)`);
      assert.equal(eng.position().step, 8);
    }

    // The total timeline must be intact throughout.
    assert.equal(eng.position().total, 10);
  });

  it('alternating seek(0)/seek(total) 50 times preserves timeline length', () => {
    const eng = fill(counter(), 6);

    for (let i = 0; i < 50; i++) {
      eng.seek(0);
      assert.deepEqual(eng.getState(), { n: 0 });
      eng.seek(6);
      assert.deepEqual(eng.getState(), { n: 6 });
    }

    assert.equal(eng.position().total, 6);
    assert.equal(eng.canRedo(), false);
  });
});

// ---------------------------------------------------------------------------
// 9. getEvents never aliases internal arrays after seek
// ---------------------------------------------------------------------------
describe('getEvents isolation after seek', () => {
  it('mutating the array returned by getEvents does not change engine state', () => {
    const eng = fill(counter(), 5);
    eng.seek(3);

    const snapshot = eng.getEvents();
    assert.equal(snapshot.length, 3);

    // Mutate: push a fake event and corrupt an existing one.
    snapshot.push({ type: 'INC', payload: { by: 999 } });
    snapshot[0].payload.by = 999;

    // Engine is unaffected.
    assert.equal(eng.getEvents().length, 3);
    assert.equal(eng.getEvents()[0].payload.by, 1);
    assert.deepEqual(eng.getState(), { n: 3 });
  });

  it('successive getEvents calls return independent copies', () => {
    const eng = fill(counter(), 4);
    eng.seek(2);

    const a = eng.getEvents();
    a[0].payload.by = -100;

    const b = eng.getEvents();
    assert.equal(b[0].payload.by, 1); // unaffected by mutation of a
  });

  it('getEvents after seek-then-dispatch still returns a fresh copy', () => {
    const eng = fill(counter(), 5);
    eng.seek(2);
    eng.dispatch('INC', { by: 50 }); // future cleared, now 3 events

    const evts = eng.getEvents();
    evts[2].payload.by = 0;

    assert.deepEqual(eng.getState(), { n: 52 }); // 1+1+50
    assert.equal(eng.getEvents()[2].payload.by, 50);
  });
});
