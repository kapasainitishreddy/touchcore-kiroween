# Design — Reusable semantic action framework

## Category proof
Provide one tiny input/state runtime driving two genuinely distinct applications in separate folders

## Technical approach
Keep engine DOM-agnostic, minimal and typed by contract; test two app reducers, trace/undo determinism, keyboard/swipes, accessibility and independent running.

## User flow
1. Open without credentials.
2. Use a sample scenario to exercise the defining capability.
3. Change an input and observe a meaningful state transition.
4. Recover or undo where supported, then export a tangible result.

## Non-functional requirements
Accessible HTML controls, responsive layout, readable contrast, keyboard functionality, reduced-motion friendliness, deterministic test coverage, validation of user-imported data and no external paid services.

## MVP boundary
No undeclared AI generation, native Flash conversion or camera-based tracking. Shipping functionality is listed in the README.
