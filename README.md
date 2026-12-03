# TouchCore

One event-driven runtime. Two independent applications. No build step needed to run them.

TouchCore is a small DOM-independent JavaScript module that handles event history, undo, redo, deterministic replay, isolated branches and input adapters. You bring the state and a pure reducer; the engine handles the rest.

---

## Two applications

Both apps live under `touchcore/apps/` and import the same unmodified `touchcore/core/engine.js`. They share no domain state, UI or reducers.

| App | Folder | What you do |
|---|---|---|
| **Hero Trials** | `touchcore/apps/hero-trials/` | Navigate a six-crypt haunted grid by swipe, keyboard or buttons — collect runes, summon a bone guardian, avoid traps and patrolling wraiths, and reach each portal. |
| **Science Playground** | `touchcore/apps/science-playground/` | Choose a bench (inverse-square gravity, square-root pendulum or linear spring), record a prediction with your reasoning, take the measurement, and compare the result against the physical law. |

---

## Core API

```js
import { createEngine } from './touchcore/core/engine.js';

const counter = createEngine({
  initialState: {count: 0},
  reducer: (state, event) => ({count: state.count + event.payload.amount}),
  validate: (type, payload) => type === 'ADD' && Number.isFinite(payload.amount)
});

counter.dispatch('ADD', {amount: 1});
counter.undo();
counter.redo();
const alternative = counter.fork();
alternative.dispatch('ADD', {amount: 9}); // The original is unchanged.
const exported = alternative.export();
counter.import(exported); // Replays validated events atomically.
```

## Features

- Semantic dispatch, pure reducers, bounded event history and subscriptions.
- Undo, redo, reset, deterministic replay traces and defensively copied state.
- Atomic import validation, JSON exports, independent branches and local checkpoints.
- History scrubber: `engine.seek(n)` and `engine.position()` move to any step of the timeline, including undone steps, without losing them (redo still works); the target is replayed before anything changes. Both apps show it as a slider under the replay buttons.
- Swipe/pointer and accessible keyboard-direction adapters (`bindDirections`).
- Shared interaction settings (in both apps): a tap mode that turns off dragging and swiping so every task is done with taps, buttons or the keyboard, stored once and read by both apps; and an optional live inspector that lists each real action as input, action, handler and outcome.
- Interruptions: a swipe in progress is dropped when the window loses focus or the page is hidden, a cancelled pointer commits nothing, and `bindDirections` returns a teardown that removes every listener.
- Hero Trials hint coach: pressing Hint runs a breadth-first search over the real reducer from the current state and names the next step of the shortest route, highlighting the matching control until the next move.
- Sixth crypt adds patrolling wraiths that move one deterministic step per hero move; undo, replay and the coach all account for them.
- Science Playground keeps a per-bench measurement table and checks consecutive equal-control readings against each bench's law. Predictions travel with their results so learners can compare expected and observed values.
- A keyboard command menu (Ctrl K), on-screen mobile controls and reduced-motion support. Hero Trials has a dark crypt theme, Science Playground a light lab theme.

This runtime uses **touch, pointer and keyboard** interaction. It does **not** provide webcam hand tracking or voice capture.

---

## Run

Node 20+. No installation or API keys required.

```sh
npm test
npm start
```

| URL | Content |
|---|---|
| `http://localhost:8080/` | Kiroween landing page |
| `http://localhost:8080/touchcore/` | Framework overview |
| `http://localhost:8080/touchcore/apps/hero-trials/` | App A |
| `http://localhost:8080/touchcore/apps/science-playground/` | App B |
| `http://localhost:8080/touchcore/start/` | Generate a third app |

---

## Create a third app

From the package root:

```sh
npm run create:app -- "Field Notes" field-notes
```

The generator creates `touchcore/apps/field-notes/` with its own reducer, accessible increment/decrement/undo/redo controls, event export, ES-module package metadata and a README. It rejects invalid or path-traversal slugs, escapes the app name before writing HTML and will not overwrite an existing app. Open the generated page in a browser before using it as a demo.

The [Start with TouchCore](touchcore/start/index.html) page gives the same generate-and-run path with a two-minute QA route and a same-core-API comparison against Hero Trials and Science Lab. The generated app links back to both reference apps and imports the same `touchcore/core/engine.js`.

---

## Recipes

`touchcore/recipes/` holds seven small non-game examples on the same unmodified engine: Approval Ledger, Spec Task Log, Config Guard, Tidy Table, Form Builder, Design Canvas and Study Planner. They share a small hash-chain helper (`recipes/shared/hashchain.js`) that makes an exported event log tamper-evident and replay-verifiable. These live outside `touchcore/apps/` and are extras, not the two designated applications.

---

## Built with Kiro

Kiro CLI and Kiro Web were used on this project, and the code is AI-assisted. Kiro drafts were reviewed, tested and corrected before they were kept: for example a pointer-filter draft that missed a primary-pointer check, a campaign epilogue draft with an off-by-one error, a 20-test engine-limits file whose gaps were found by deliberately breaking the engine, and a hint-highlight draft whose CSS did not show until it was fixed. Kiro IDE, Crew and MCP were not used, and no spec-to-code generation is claimed.

Details, including what Kiro wrote and what was changed afterwards: [`docs/KIRO_USAGE.md`](docs/KIRO_USAGE.md).

---

## Limits

- Runs in one browser. There is no network sync or multiplayer; the apps keep a local checkpoint on the device and any session can be exported and re-imported as JSON.
- The Science Playground shows relative inverse-square scaling; it is not an astronomical orbit predictor.
- The hash-chain audit trail shows whether a log was edited after export and whether replaying it reproduces the recorded state. It is not a compliance product and makes no legal claim.
- Source and artwork attribution: `ATTRIBUTION.md`. MIT license: `LICENSE`.
```
`
