# Requirements — Reusable semantic action framework

Category: **Skeleton Crew**
Audience: developers building games and teaching apps.

Goal: Provide one tiny input/state runtime driving two genuinely distinct applications in separate folders.

- **R1.** When a developer supplies a pure reducer and initial state, the framework provides dispatch, event history, undo, replay and reset.
- **R2.** When the user swipes or presses an arrow key in Hero Trials, semantic movement actions update the game without changing the shared engine.
- **R3.** When the user drags a probe or changes controls in Science Playground, the same engine records the experiment and lets the user undo.
- **R4.** When an action history is replayed, it yields the same final state for the same reducer and input actions.
- **R5.** The repository contains separate folders for Hero Trials and Science Playground, both importing the exact same core JavaScript file.

Original work only. Public-source research must be attributed. Documentation should distinguish shipped implementation from planned Kiro work.
