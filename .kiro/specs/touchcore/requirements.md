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

Original work only. Public-source research must be attributed. Documentation should distinguish shipped implementation from planned Kiro work.
