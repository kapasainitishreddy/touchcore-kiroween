
/**
 * touchcore-app-properties.test.mjs
 *
 * Property-based tests for Hero Trials and Science Playground APP-level
 * invariants. Uses node:test, mulberry32 seeded RNG, no external dependencies.
 *
 * Hero Trials invariants checked:
 *   HT-1  Hero coords always stay within [0, w) × [0, h) after any legal move.
 *   HT-2  Hero never lands on a wall tile after any legal move.
 *   HT-3  Replaying the engine's emitted event log through a fresh engine
 *          reproduces the identical game state (deterministic replay).
 *
 * Science Playground invariants checked:
 *   SP-1  After any sequence of control/probe actions the dimensionless reading
 *          is always a finite positive number.
 *   SP-2  The reading computed by readingOf() equals the formula
 *          A^pa * B^pb evaluated from the current control values.
 *   SP-3  After undo/redo back to the same event-log position the state is
 *          identical to replaying that prefix through a fresh engine.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { createEngine } from '../touchcore/core/engine.js';
import { moveHero, fresh, LEVELS } from '../touchcore/apps/hero-trials/game.js';
import {
  reduceLab,
  readingOf,
  MODELS,
  DEFAULTS,
} from '../touchcore/apps/science-playground/lab.js';

// ---------------------------------------------------------------------------
// Seeded PRNG: mulberry32
// ---------------------------------------------------------------------------

/** Returns a function that generates floats in [0, 1). */
function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s |= 0;
    s = s + 0x6d2b79f5 | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [lo, hi] inclusive. */
function randInt(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function pick(rng, arr) {
  return arr[randInt(rng, 0, arr.length - 1)];
}

// ---------------------------------------------------------------------------
// Hero Trials helpers
// ---------------------------------------------------------------------------

const DIRECTIONS = ['up', 'down', 'left', 'right'];

/**
 * Hero Trials engine factory. The reducer and validator mirror the real game:
 * only MOVE, SUMMON and FOCUS events (NEXT is excluded so we stay on one
 * deterministic level per run).
 */
function makeHeroEngine(levelIdx = 0) {
  function validate(type, payload) {
    if (type === 'MOVE') return DIRECTIONS.includes(payload.direction);
    if (type === 'SUMMON') return Object.keys(payload).length === 0;
    if (type === 'FOCUS') return Object.keys(payload).length === 0;
    return false;
  }

  return createEngine({
    initialState: fresh(levelIdx),
    reducer: moveHero,
    validate,
    maxEvents: 2000,
  });
}

/**
 * Generate a random legal event for Hero Trials.
 * Returns null once the game is over (won or lost).
 */
function randomHeroEvent(rng, state) {
  if (state.won || state.lost) return null;

  const roll = rng();
  if (roll < 0.78) {
    return { type: 'MOVE', payload: { direction: pick(rng, DIRECTIONS) } };
  } else if (roll < 0.90) {
    return { type: 'SUMMON', payload: {} };
  } else {
    return { type: 'FOCUS', payload: {} };
  }
}

// ---------------------------------------------------------------------------
// HT-1 & HT-2: hero stays on grid and never crosses a wall
// ---------------------------------------------------------------------------

test('HT-1/HT-2: random legal moves keep hero on grid and off walls (all levels)', () => {
  for (let levelIdx = 0; levelIdx < LEVELS.length; levelIdx++) {
    const L = LEVELS[levelIdx];
    const wallSet = new Set(L.walls);

    for (let seed = 1; seed <= 20; seed++) {
      const rng = mulberry32(seed * 1000 + levelIdx);
      const engine = makeHeroEngine(levelIdx);

      for (let step = 0; step < 300; step++) {
        const before = engine.getState();
        const event = randomHeroEvent(rng, before);
        if (!event) break;

        engine.dispatch(event.type, event.payload);
        const after = engine.getState();

        // HT-1: coordinates are within level bounds
        assert.ok(
          after.x >= 0 && after.x < L.w,
          `Level ${levelIdx} seed ${seed} step ${step}: x=${after.x} out of [0,${L.w})`
        );
        assert.ok(
          after.y >= 0 && after.y < L.h,
          `Level ${levelIdx} seed ${seed} step ${step}: y=${after.y} out of [0,${L.h})`
        );

        // HT-2: hero is not on a wall tile
        const tile = `${after.x},${after.y}`;
        assert.ok(
          !wallSet.has(tile),
          `Level ${levelIdx} seed ${seed} step ${step}: hero landed on wall tile ${tile}`
        );
      }
    }
  }
});

// ---------------------------------------------------------------------------
// HT-3: replay emitted event log reproduces identical game state
// ---------------------------------------------------------------------------

test('HT-3: replaying emitted event log through a fresh engine reproduces identical state', () => {
  for (let levelIdx = 0; levelIdx < LEVELS.length; levelIdx++) {
    for (let seed = 1; seed <= 25; seed++) {
      const rng = mulberry32(seed * 7919 + levelIdx * 101);
      const engine = makeHeroEngine(levelIdx);

      for (let step = 0; step < 150; step++) {
        const event = randomHeroEvent(rng, engine.getState());
        if (!event) break;
        engine.dispatch(event.type, event.payload);
      }

      // Replay the recorded event log through a brand-new engine
      const exportedLog = engine.export();
      const freshEngine = makeHeroEngine(levelIdx);
      freshEngine.import(exportedLog);

      assert.deepEqual(
        freshEngine.getState(),
        engine.getState(),
        `Level ${levelIdx} seed ${seed}: replay state diverged`
      );

      assert.deepEqual(
        freshEngine.getEvents(),
        engine.getEvents(),
        `Level ${levelIdx} seed ${seed}: replay event log diverged`
      );
    }
  }
});

// HT-3 (direct-reduce variant): manually replaying each event through
// moveHero gives the same final state as the engine.
test('HT-3 (direct reduce): manual replay of engine events matches engine state', () => {
  for (let levelIdx = 0; levelIdx < LEVELS.length; levelIdx++) {
    for (let seed = 50; seed <= 65; seed++) {
      const rng = mulberry32(seed * 3571 + levelIdx * 37);
      const engine = makeHeroEngine(levelIdx);

      for (let step = 0; step < 120; step++) {
        const event = randomHeroEvent(rng, engine.getState());
        if (!event) break;
        engine.dispatch(event.type, event.payload);
      }

      // Manually replay through moveHero
      const events = engine.getEvents();
      let manual = fresh(levelIdx);
      for (const ev of events) {
        manual = moveHero(manual, ev);
      }

      assert.deepEqual(
        manual,
        engine.getState(),
        `Level ${levelIdx} seed ${seed}: manual replay diverged`
      );
    }
  }
});

// ---------------------------------------------------------------------------
// Science Playground helpers
// ---------------------------------------------------------------------------

const EXPERIMENT_IDS = Object.keys(MODELS); // ['gravity', 'pendulum', 'spring']

/** Build a minimal fresh lab state for the given experiment. */
function freshLab(expId = 'gravity') {
  const d = DEFAULTS[expId];
  const m = MODELS[expId];
  const s = { log: [], message: '' };
  s.experiment = expId;
  s[m.a.key] = d[m.a.key];
  s[m.b.key] = d[m.b.key];
  return s;
}

/** Science Playground engine factory. */
function makeLabEngine(expId = 'gravity') {
  function validate(type) {
    return [
      'SET_MASS', 'SET_DISTANCE',
      'SET_GRAVITY', 'SET_LENGTH',
      'SET_STIFFNESS', 'SET_STRETCH',
      'NUDGE', 'RECORD', 'CLEAR_LOG',
      'SET_EXPERIMENT', 'SET_CHALLENGE',
      'SET_MODE',
    ].includes(type);
  }

  return createEngine({
    initialState: freshLab(expId),
    reducer: reduceLab,
    validate,
    maxEvents: 2000,
  });
}

/**
 * Generate a random Science Playground event.
 * Covers: setting each control, nudging, recording and switching experiments.
 * PREDICT is omitted: it has prerequisite state constraints orthogonal to the
 * formula invariants under test.
 */
function randomLabEvent(rng, state, expId) {
  const m = MODELS[expId];
  const roll = rng();

  // Value on the [1, 10] grid with 0.1 resolution
  const gridValue = () => Math.round((1 + rng() * 9) * 10) / 10;

  if (roll < 0.20) return { type: m.a.event, payload: { value: gridValue() } };
  if (roll < 0.40) return { type: m.b.event, payload: { value: gridValue() } };
  if (roll < 0.50) {
    const delta = (Math.round(rng() * 20 - 10)) * 0.1;
    return { type: 'NUDGE', payload: { value: delta } };
  }
  if (roll < 0.65) return { type: 'RECORD', payload: {} };
  if (roll < 0.72) return { type: 'CLEAR_LOG', payload: {} };
  if (roll < 0.82) {
    const keys = Object.keys(m.challenges);
    return { type: 'SET_CHALLENGE', payload: { id: pick(rng, keys) } };
  }
  if (roll < 0.90) {
    const nextExp = pick(rng, EXPERIMENT_IDS);
    return { type: 'SET_EXPERIMENT', payload: { id: nextExp } };
  }
  return { type: 'SET_MODE', payload: { mode: pick(rng, ['gravity', 'radiation']) } };
}

/** Determine the current experiment from state (mirrors lab.js experimentOf). */
function currentExp(state) {
  return MODELS[state.experiment] ? state.experiment : 'gravity';
}

// ---------------------------------------------------------------------------
// SP-1 & SP-2: measurements are finite and match the power-law formula
// ---------------------------------------------------------------------------

test('SP-1/SP-2: reading is always finite positive and matches the power-law formula', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rng = mulberry32(seed * 2053);
    for (const startExp of EXPERIMENT_IDS) {
      const engine = makeLabEngine(startExp);

      for (let step = 0; step < 200; step++) {
        const before = engine.getState();
        const expId = currentExp(before);
        const event = randomLabEvent(rng, before, expId);
        engine.dispatch(event.type, event.payload);

        const after = engine.getState();
        const expAfter = currentExp(after);
        const m = MODELS[expAfter];
        const aVal = after[m.a.key] ?? DEFAULTS[expAfter][m.a.key];
        const bVal = after[m.b.key] ?? DEFAULTS[expAfter][m.b.key];

        // SP-1: reading is a finite positive number
        const reading = readingOf(after);
        assert.ok(
          Number.isFinite(reading),
          `seed ${seed} start=${startExp} step ${step}: reading is not finite (got ${reading})`
        );
        assert.ok(
          reading > 0,
          `seed ${seed} start=${startExp} step ${step}: reading is not positive (got ${reading})`
        );

        // SP-2: reading matches the declared power law A^pa * B^pb
        const expected = aVal ** m.pa * bVal ** m.pb;
        assert.ok(
          Math.abs(reading - expected) < 1e-9,
          `seed ${seed} start=${startExp} step ${step} exp=${expAfter}: ` +
            `readingOf=${reading} but formula gives ${expected} ` +
            `(a=${aVal}^${m.pa} * b=${bVal}^${m.pb})`
        );
      }
    }
  }
});

// SP-1 extra: controls stay within [1, 10] after every action
test('SP-1 (bounds): control values stay within [1, 10] after any sequence of actions', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = mulberry32(seed * 4001);
    const engine = makeLabEngine('gravity');

    for (let step = 0; step < 300; step++) {
      const before = engine.getState();
      const expId = currentExp(before);
      const event = randomLabEvent(rng, before, expId);
      engine.dispatch(event.type, event.payload);

      const after = engine.getState();
      const expAfter = currentExp(after);
      const m = MODELS[expAfter];

      for (const key of [m.a.key, m.b.key]) {
        const v = after[key] ?? DEFAULTS[expAfter][key];
        assert.ok(
          Number.isFinite(v) && v >= 1 && v <= 10,
          `seed ${seed} step ${step} exp=${expAfter}: control ${key}=${v} out of [1,10]`
        );
      }
    }
  }
});

// ---------------------------------------------------------------------------
// SP-3: undo/redo after random sequences returns to identical replayed state
// ---------------------------------------------------------------------------

test('SP-3: undo back to a checkpoint then redo reproduces the same state as a fresh replay', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const rng = mulberry32(seed * 9001);

    for (const startExp of EXPERIMENT_IDS) {
      const engine = makeLabEngine(startExp);

      // Phase 1: build a base sequence of 60–100 accepted events
      const baseLen = randInt(rng, 60, 100);
      let dispatched = 0;
      while (dispatched < baseLen) {
        const expId = currentExp(engine.getState());
        const event = randomLabEvent(rng, engine.getState(), expId);
        if (engine.dispatch(event.type, event.payload)) dispatched++;
      }

      // Capture the state and event log at this checkpoint
      const checkpointEvents = engine.getEvents();
      const checkpointState = engine.getState();

      // Phase 2: add 10–40 more events on top
      const extraLen = randInt(rng, 10, 40);
      let extraDispatched = 0;
      while (extraDispatched < extraLen) {
        const expId = currentExp(engine.getState());
        const event = randomLabEvent(rng, engine.getState(), expId);
        if (engine.dispatch(event.type, event.payload)) extraDispatched++;
      }
      const totalAfterExtra = engine.getEvents().length;
      const undoCount = totalAfterExtra - checkpointEvents.length;

      // Phase 3: undo back to the checkpoint
      for (let u = 0; u < undoCount; u++) {
        const ok = engine.undo();
        assert.ok(ok, `seed ${seed} start=${startExp}: undo ${u + 1}/${undoCount} returned false`);
      }

      // Engine state must equal the checkpoint state
      assert.deepEqual(
        engine.getState(),
        checkpointState,
        `seed ${seed} start=${startExp}: after undo to checkpoint, state diverged`
      );
      assert.equal(
        engine.getEvents().length,
        checkpointEvents.length,
        `seed ${seed} start=${startExp}: event log length after undo is wrong`
      );

      // State must also match a fresh replay of exactly that prefix
      const freshEngine = makeLabEngine(startExp);
      const sliceRecord = {
        schema: 'touchcore-events-v1',
        initialState: freshLab(startExp),
        events: checkpointEvents,
      };
      freshEngine.import(sliceRecord);
      assert.deepEqual(
        engine.getState(),
        freshEngine.getState(),
        `seed ${seed} start=${startExp}: post-undo state doesn't match fresh replay`
      );

      // Phase 4: redo all undone steps and verify we return to post-extra state
      for (let r = 0; r < undoCount; r++) {
        const ok = engine.redo();
        assert.ok(ok, `seed ${seed} start=${startExp}: redo ${r + 1}/${undoCount} returned false`);
      }
      assert.equal(
        engine.getEvents().length,
        totalAfterExtra,
        `seed ${seed} start=${startExp}: event log length after full redo is wrong`
      );
    }
  }
});

// SP-3 (fork variant): undo on a fork does not affect the original engine
test('SP-3 (fork): undo on a fork does not affect the original engine', () => {
  for (let seed = 1; seed <= 15; seed++) {
    const rng = mulberry32(seed * 1337);

    const engine = makeLabEngine('gravity');
    const eventCount = randInt(rng, 20, 60);
    for (let i = 0; i < eventCount; i++) {
      const expId = currentExp(engine.getState());
      const event = randomLabEvent(rng, engine.getState(), expId);
      engine.dispatch(event.type, event.payload);
    }

    const originalState = engine.getState();
    const originalEvents = engine.getEvents();

    // Fork and undo everything on the fork
    const fork = engine.fork();
    while (fork.undo()) { /* drain */ }

    // Original must be unchanged
    assert.deepEqual(
      engine.getState(),
      originalState,
      `seed ${seed}: fork undo contaminated original state`
    );
    assert.deepEqual(
      engine.getEvents(),
      originalEvents,
      `seed ${seed}: fork undo contaminated original events`
    );

    // Fork redo restores to the original state
    while (fork.redo()) { /* drain */ }
    assert.deepEqual(
      fork.getState(),
      originalState,
      `seed ${seed}: fork redo did not restore to original state`
    );
  }
});
