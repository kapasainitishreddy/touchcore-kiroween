# Design — Reusable semantic action framework

## Category proof
Provide one tiny input/state runtime driving two genuinely distinct applications in separate folders

## Technical approach
Keep engine DOM-agnostic, minimal and typed by contract; test two app reducers, trace/undo determinism, keyboard/swipes, accessibility and independent running.

## Midnight Drill scenario packs
Use one versioned JSON contract (`touchcore-scenario-pack` v1) with bounded cases, actions and expected state per step. A single runner in `core/scenario-packs.js` validates the pack, selects the case for the current app, and runs it in a fresh `createEngine` instance built from the app's real `initialState`, reducer and validator. The shared toolbar supplies the visible workflow in both app folders; no app-specific engine or duplicate runner exists.

Design references: Harel's 1987 statecharts paper informs the explicit state/transition/expected-state-per-step model; Elm's message→update architecture informs the action→reducer split. Both are references only; no external runtime or package is used. Playwright (Apache-2.0) is the parameterized browser verification reference, and Impulse Kit is a presentation reference only.

## User flow
1. Open without credentials.
2. Use a sample scenario to exercise the defining capability.
3. Change an input and observe a meaningful state transition.
4. Recover or undo where supported, then export a tangible result.

## Non-functional requirements
Accessible HTML controls, responsive layout, readable contrast, keyboard functionality, reduced-motion friendliness, deterministic test coverage, validation of user-imported data and no external paid services.

## MVP boundary
No undeclared AI generation, native Flash conversion or camera-based tracking. Shipping functionality is listed in the README.
