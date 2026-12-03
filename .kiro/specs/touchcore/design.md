# Design — Reusable semantic action framework

## Category proof
Provide one tiny input/state runtime driving two genuinely distinct applications in separate folders

## Technical approach
Keep engine DOM-agnostic, minimal and typed by contract; test two app reducers, trace/undo determinism, keyboard/swipes, accessibility and independent running.

## Midnight Drill scenario packs
Use one versioned JSON contract (`touchcore-scenario-pack` v1) with bounded cases, actions and expected state per step. A single runner in `core/scenario-packs.js` validates the pack, selects the case for the current app, and runs it in a fresh `createEngine` instance built from the app's real `initialState`, reducer and validator. The shared toolbar supplies the visible workflow in both app folders; no app-specific engine or duplicate runner exists.

Design references: Harel's 1987 statecharts paper informs the explicit state/transition/expected-state-per-step model; Elm's message→update architecture informs the action→reducer split. Both are references only; no external runtime or package is used. Playwright (Apache-2.0) is the parameterized browser verification reference, and Impulse Kit is a presentation reference only.

## Daedalus scenario blueprints
The replay inspector can export the exact displayed prefix (1–25 events) and its expected states as a one-case `touchcore-scenario-pack` v1 file. The builder reuses the existing validator and bounds, rejects step 0, over-limit or unavailable exports with a status message, and downloads only after validation succeeds. Midnight Drill's existing import runs the file in a fresh isolated engine, so a blueprint is a portable, reproducible test rather than a state mutation. The Daedalus framing is original prose inspired by Ovid's *Metamorphoses* Book VIII: the useful invention is a blueprint someone else can reproduce; the file includes recorded inputs and state, so share it intentionally.

Design inspiration: rr's reproducibility principle — record once, then reproduce the same execution elsewhere — informs the blueprint's record/replay portability. No rr code, assets or dependencies are used.

## Midnight Drill regression report
`core/scenario-packs.js` adds three pure functions. `diffStates` walks expected and actual state with sorted object keys and array indexes, uses `sameValue` for each comparison, and stops at 40 entries, depth 12 or 4,000 nodes, marking the result truncated. `formatDiffValue` renders cells so missing, empty and null values read differently. `buildRegressionReport` checks that the result still belongs to the current pack and app, slices the original actions and the run's own expectations through the failing step, validates the slice with the existing pack validator, and re-runs it in a fresh isolated engine. It returns a report only if that re-run gives the same step and identical differences. The deliberate-mismatch sentinel is a shared constant; reports whose failing expectation is that sentinel are labelled as demonstrations. The toolbar renders the report inside the existing drill result, and a ticket counter drops file reads that were superseded.

## Built-in failing sample
`midnight-drill-pack.js` derives `MIDNIGHT_DRILL_SAMPLE_PACK` from the passing fixture by cloning it and changing one field per app (`SAMPLE_FAILURES`). Titles and backstories carry the sample label, so the label survives into the exported regression file. The toolbar runs it through the same `runDrill` path as the built-in pack, then sets the existing `role="status"` text and moves focus to the report heading (`tabindex="-1"`).

## Expectation editor
`firstScalarEditTarget` selects the first scalar difference at the first mismatch without evaluating a path. `parseScalarInput` preserves the expected JSON type and rejects malformed/non-finite numbers. `buildEditedScenarioPack` validates the source, clones it, changes exactly one expected scalar, and validates the clone; `runEditedScenario` then runs that clone through `runScenarioCase` with the app's real initial state, reducer and validator in a fresh engine. The toolbar keeps this draft state separate from the original run and its regression-prefix export. Rerun updates only the editor status, never the original result or live engine; export is enabled only after a passing rerun. Cancel and every new run clear the draft and inline feedback. The editor is a native labelled input with live feedback, 44px controls and a single-column layout at narrow widths. Zeller–Hildebrandt is cited for small reproducible regressions; this is one-field expectation editing, not full delta debugging.

## Landing-page quickstart
Category fit: Skeleton Crew asks for one lean skeleton that supports distinct apps. The quickstart shows that with source paths: `core/engine.js` is the shared skeleton, and `apps/hero-trials/game.js` and `apps/science-playground/lab.js` are the only app-specific state rules. Theme: Kiroween, carried by the haunted-crypt puzzle and the midnight lab. Audience: developers building games and teaching apps (see requirements). Each step quotes the message the real reducer produces, and `tests/touchcore-quickstart.test.mjs` recomputes those messages so the copy cannot drift. Results are exact only from a fresh session, because each app restores its last checkpoint; the quickstart says so.

## User flow
1. Open without credentials.
2. Use a sample scenario to exercise the defining capability.
3. Change an input and observe a meaningful state transition.
4. Recover or undo where supported, then export a tangible result.

## Non-functional requirements
Accessible HTML controls, responsive layout, readable contrast, keyboard functionality, reduced-motion friendliness, deterministic test coverage, validation of user-imported data and no external paid services.

## MVP boundary
No undeclared AI generation, native Flash conversion or camera-based tracking. Shipping functionality is listed in the README.
