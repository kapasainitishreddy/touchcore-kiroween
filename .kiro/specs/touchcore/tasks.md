# Touchcore implementation tasks

These are author-prepared handoff tasks, not a record of Kiro execution.

- [x] Import the original browser prototype and separate UI/domain modules.
- [x] Implement the v0.2 workflows described in `docs/UPGRADE_2026-11-13.md`.
- [x] Add regression tests and locally verify logic and static paths.
- [x] Run limited in-memory Chromium interactions; disclose adapter boundaries.
- [x] Complete actual Kiro development with inspectable evidence.
  2026-12-01: Kiro-drafted engine-behavior tests (17, two assertions
  corrected in review), Kiro-drafted app-level property tests (7, clean on
  first review), and a Kiro-led correctness audit of engine.js and both app
  reducers (four verified defects fixed with regressions, four findings
  rejected as non-defects, one latent path hardened), a Kiro-led
  accessibility audit of both apps and the overview (seven verified fixes
  locked in by nine new regression tests, four findings rejected with
  documented reasons), a Kiro-drafted midnight-lab flavor copy pass for
  Science Playground (every formula verified unchanged), and a Kiro-drafted
  CSS-only motion polish set (five subtle animations, each with explicit
  prefers-reduced-motion suppression, verified applying via computed-style
  probes). See git history for the exact commits and the review trail.
- [x] Export real replay sessions as runnable Node regressions (Dec 2).
  Shared toolbar capture at a timeline step, real reducer/validator imports, passing and deliberately failing first-step diagnostics, and child-process execution tests for both apps.
- [x] Add the input parity lab (Dec 2).
  Records real keyboard, click/tap and explicitly labelled physical/emulated touch actions from one baseline; compares semantic events and final state with first-mismatch reporting for both apps.
- [x] Add versioned replays with legacy import and preview (Dec 2).
  Explicit format/version envelopes, bounded pure 0->1->2 migrations, app-scoped compatibility, isolated preview, atomic apply and no mutation on error for both apps.
- [x] Fix the single-action regression export UI path (Dec 2).
  Capture now uses the exporter's `assertionStep` contract; exact one-action Hero and Science capture/export tests execute generated tests, and a runnable Playwright spec is included for browser-capable environments.
- [x] Add the Midnight Drill portable scenario pack (Dec 2).
  Versioned JSON contract, bounded pure validation/migration-free runner over the existing engine, built-in two-app pack with golden states, isolated run, first-mismatch diagnostic, deliberate expectation demo, live state/history proof, download/reopen workflow, model tests and a parameterized Playwright spec.
- [x] Add Midnight Drill entry links (Dec 2).
  Compact first-screen overview links to `#midnight-drill` in both apps; the shared toolbar opens/scrolls/focuses the existing disclosure on initial and hash navigation only, with no auto-run or state/history changes. Responsive at 390px and covered by a runnable Playwright navigation spec.
- [x] Persist one validated branch per app checkpoint key (Dec 2).
  Durable `{version, step, record}` slots under `<app key>.branch`, isolated validation in a fork, reload-safe Return/Compare, failed-write atomicity and clear status; corrupt branches never touch live state. Covered by unit tests and a Playwright reload/isolation spec.
- [x] Fix offline cache activation (Dec 2).
  Removed the stale `touchcore/core/midnight-drill-pack.js` cache entry that 404ed `cache.addAll`; cache token `touchcore-04e5793dd73c48`; a release test now asserts every FILES asset exists and is unique.
- [x] Guard Return to branch with confirmation and safe persistence (Dec 2).
  Exact live-event matches are a no-op preserving redo. Real replacements explain the versioned-replay export path and require confirmation; cancel changes nothing. Confirmed returns validate in isolation, persist the target checkpoint before import, suppress only that synchronous subscriber write, and abort before touching the visible route if the target write fails.
- [x] Export a saved branch without replacing the live route (Dec 2).
  Added an isolated saved-branch export in the Versioned replay disclosure using the existing versioned envelope and app checks; live state, redo, comparison and storage slots are untouched, and a fresh-context Playwright spec covers reopen/apply and wrong-app rejection.
- [x] Add Daedalus scenario blueprints (Dec 3).
  Selected live/saved replay prefix (1–25 events) exports as a one-case scenario-pack v1 with expected states from step 0; existing validator/bounds, no partial downloads, fresh-context Midnight Drill reopen, isolated runtime, and live state/history/redo/storage preserved. Node model tests and a parameterized Playwright download/reopen/mismatch spec. rr's reproducibility principle is cited as design inspiration; no rr code copied.
- [x] Add the landing-page first-run quickstart (Dec 3).
  One shared-engine sentence, one exact first action and expected message per app, links to both apps and their reducer files, and a pointer to Midnight Drill. Also fixed two offline gaps on that page: `touchcore/overview-demo.js` was missing from the cache list, and `#midnight-drill` links missed the cache. Covered by Node tests and a 4-test Playwright spec run locally in Chromium.
- [x] Add the Midnight Drill regression report (Dec 3, R9).
  First divergent action, bounded stable field diffs, and a smallest-failing-scenario export with unchanged expectations, verified to reproduce on re-import. Covered by 12 Node tests and a 4-test Playwright spec (both apps: success then mismatched import, keyboard export, fresh-context reproduction, step 0, labelled demo, invalid import), run locally in Chromium.
- [x] Add the built-in failing sample to Midnight Drill (Dec 3, R10).
  One changed fixture expectation per app, normal matcher, focused report, identical shortened re-import. 5 Node tests and a 2-test Playwright spec at 390px, run locally in Chromium.
- [x] Add the expectation editor to Midnight Drill (Dec 3, R11).
  First-scalar targeting, original/actual display, Use actual and typed native inputs with inline field/type validation, explicit cloned-pack rerun through the real validator/reducer, preserved original pack/failing prefix/live play, cancel/new-case reset, passing edited export and fresh re-import. Hero energy, Science message, malformed numbers and source/live invariants are covered by Node tests plus a focused coordinator-runnable 2-test `.browser.cjs` script. Zeller–Hildebrandt is cited without claiming full delta debugging.
- [ ] Run live-origin cross-browser and real-device acceptance tests.
  Dec 3: all 19 `tests/browser` Playwright tests passed against a local server in headless Chromium 1232 only. No Firefox, WebKit, real device or hosted-origin run.
  Attempted in the Dec 2 session: Playwright backend could not reach the sandbox server, evaluate/run-code tools returned schema errors, no local browser binary exists and the npm registry is blocked (403). Node-level export execution and reducer/source tests passed; no browser result is claimed.
- [ ] Collect real user feedback and improve the primary workflow.
- [ ] Finish independent category demo, source packaging and submission materials.

Keep `main` unchanged until review. No automatic deployment, event submission or paid service activation.
