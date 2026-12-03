# Requirements — Reusable semantic action framework

Category: **Skeleton Crew**
Audience: developers building games and teaching apps.

Goal: Provide one tiny input/state runtime driving two genuinely distinct applications in separate folders.

- **R1.** When a developer supplies a pure reducer and initial state, the framework provides dispatch, event history, undo, replay and reset.
- **R2.** When the user swipes or presses an arrow key in Hero Trials, semantic movement actions update the game without changing the shared engine.
- **R3.** When the user drags a probe or changes controls in Science Playground, the same engine records the experiment and lets the user undo.
- **R4.** When an action history is replayed, it yields the same final state for the same reducer and input actions.
- **R6.** A portable scenario pack drives either app from the same versioned JSON file, using the real app initial state, reducer and validator in an isolated engine, with a built-in Midnight Drill case, bounded actions, explicit mismatch diagnostics and no live-state mutation.
- **R7.** A selected live or saved replay step exports as a one-case Daedalus scenario blueprint (the exact recorded prefix plus expected state for every step including step 0) in the existing scenario-pack v1 schema, reopens through Midnight Drill in a fresh browser, and leaves live state, action history, redo and both storage slots untouched.
- **R8.** The landing page (`touchcore/index.html`) opens with a compact first-run quickstart: it names the shared engine file, gives one exact first action and expected result per app with links to the app and its reducer source, and points to Midnight Drill. It works at 390px, by keyboard, and offline.
- **R9.** When a Midnight Drill run mismatches, the drill shows an actionable regression report and can export the smallest failing scenario. Acceptance:
  - The report names the first divergent step and its action, or says the baseline differs at step 0 before any action.
  - Field-level expected/actual differences come from the real app reducer and the shared `sameValue`, in a stable order (sorted keys, array indexes), with bounded entries, depth and nodes, and "(missing)" kept distinct from empty strings, empty lists, empty objects and null.
  - The export is a valid `touchcore-scenario-pack` v1 file with one case: the original actions through the failing step and every expectation copied unchanged, including the failing one. A step 0 mismatch exports zero actions.
  - Reopening the export in a fresh browser, in Hero Trials or Science Playground, reproduces the same step and the same differences.
  - A deliberate-mismatch demo exports as a labelled demonstration file with a different name and id, and stays labelled when reopened.
  - Success, rejected files, built-in errors and superseded file reads clear any earlier report; stale results are refused.
  - Live gameplay, history, redo and storage are never changed. Rows are keyboard-reachable and readable at 390px.
- **R10.** A visitor can see a real field-level failure without a file. Midnight Drill in each app has **Run failing sample**: the built-in pack with one expectation changed per app (Hero Trials energy after the rune pickup at action 2; Science Playground signal message after the mass change at action 3), labelled "Sample assertion (intentionally fails)". It runs through the normal matcher (not the deliberate-mismatch demo), focuses the report heading, and its shortened export re-imports identically. The built-in passing pack, user files and live state are unchanged. The landing quickstart names the button.
- **R11.** After the first scalar mismatch, Midnight Drill offers **Edit expectation → Rerun → Export**. It shows the field, original expectation and real reducer value, supports **Use actual** and typed native-input edits, validates the value and JSON type inline, and reruns an explicit cloned pack through the real validator and isolated reducer. The original pack, failing prefix, current game, history, redo and storage are preserved. Cancel/new cases clear stale drafts; a successful edited pack exports and passes a fresh import while the original sample still fails with the same divergence. Controls are keyboard-operable and stack readably at 390px. The small-regression framing cites [Zeller–Hildebrandt](https://doi.org/10.1109/32.988498) without claiming full delta debugging.

Original work only. Public-source research must be attributed. Documentation should distinguish shipped implementation from planned Kiro work.
