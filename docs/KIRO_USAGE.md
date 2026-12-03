# How TouchCore used Kiro

Private draft for the submission's Kiro fields. Every row says what was used and what was not.

| Kiro feature | Used? | How it was used | Why it mattered / evidence |
|---|---|---|---|
| Kiro CLI | Yes | Local `kiro-cli chat` requests, read-only file access, for drafts and reviews | Drafts were checked and corrected before anything was kept; see the entry-specific rows |
| Kiro Web | Yes | Bounded sessions (Nov 17, 22, 28) for design, independent test run and defect review | Independent verification of the private branch; one session found no defects, one design draft needed corrections |
| Kiro IDE / Crew | No | None recorded, none claimed | n/a |
| Specs | Authored, not executed | `.kiro/specs/touchcore/` has requirements, design and tasks written for this product | Preparation artifacts. No spec-to-code generation is claimed. |
| Steering | Configured | `.kiro/steering/product-quality.md` | Configuration, not execution evidence |
| Agent hook | Configured | `.kiro/hooks/verify-on-change.json` runs the Node tests after a file save | Configuration; no hook execution log exists |
| Custom agent | Configured | `.kiro/agents/kiroween-quality.json` | Configuration; no execution log |
| MCP / powers | No | Not used | n/a |
| Property-based testing | Product tests only | Model-based property tests of the app generator (48 seeds x 160 operations). | Product evidence, not a Kiro feature claim |

## Entry-specific use

### Original work (through Dec 1)
Kiro CLI primary-button filtering was drafted first; it omitted the isPrimary guard and kept stale state, and the assistant corrected it. On Dec 1 about eleven Kiro CLI read-only requests drafted or reviewed theme CSS, copy, motion, accessibility and an adversarial review of the recipe hash chain. The assistant corrected the drafts (invented APIs, wrong assertions, a masked gauge) and applied the review fixes. The Hero Trials campaign epilogue was drafted in a Kiro Web session (Nov 28) and corrected for an off-by-one and weak tests. The three newest recipes are assistant-written.

A further Kiro CLI read-only review (Dec 1, one request) asked for functional defects in both apps. It returned five claims. None reproduced: the reset-then-undo claim was tested in a browser and undo restored the session (3 history rows back), and the other four were contradicted by the code (the experiment fallback exists, the keyboard handler does not trap Tab, the prediction scoring is the intended path). No change was made from that review.

A second Dec 1 Kiro CLI request (read-only) drafted `tests/touchcore-engine-limits.test.mjs`: 20 tests of the event engine (the event cap, malformed import leaving state unchanged, undo after import, reset then undo, one notification per action). All 20 passed first run. Mutation checks by the assistant (changing the engine on purpose and checking the tests fail) caught six of eight deliberate breaks. The two that went unnoticed, redo not being cleared by a new action and by an import, are covered by two tests the assistant added (marked in the file). 20 tests are Kiro's, 2 are the assistant's. No engine code was changed.

A third Dec 1 Kiro CLI request drafted a small feature for Hero Trials: when Hint is pressed, the control the coach names is highlighted until the next state change. Kiro supplied the app.js hint handler change, the move-direction mapping and a CSS rule. The assistant tested it in a phone-size browser and found the draft did not work as delivered: the app's flat theme overrides button borders and shadows with important rules, so Kiro's CSS showed nothing. The assistant moved the rule into theme.css with the flat style, removed Kiro's duplicate clearing code (the render step already clears the hint, so one place now clears the highlight), and extended it to Summon and Focus hints. Browser check: hint marks the up button, a move clears it, a second hint marks right, undo clears it. Added a small source-contract test (assistant-written). Credit: Kiro drafted the hint handler logic and CSS idea; the assistant fixed, extended and tested.

A fourth Dec 1 Kiro CLI request fixed the TouchCore overview page after the assistant's browser review found two defects: the two app cards were unbalanced (one dark panel, one bare text) and the page said "four small non-game recipes" while seven exist. Kiro supplied the corrected sentence and a CSS block for equal cards; the assistant trimmed the CSS to the rules that matter, applied it and measured both cards at 572 by 505 px on desktop and equal width on a 390 px phone. The assistant wrote a test that compares the recipe count on the overview, recipes page and README with the folders on disk, and checked it fails if the sentence goes back to "four". Credit: Kiro drafted the sentence and CSS; the assistant found the defects, trimmed, verified and tested.

A fifth Dec 1 Kiro CLI request rewrote the TouchCore README, which had grown into a pile of dated progress logs with a duplicated section and stale numbers. Kiro produced the structure and most of the text. The assistant checked every claim and changed: a stale "light/cobalt design" line (the apps are a dark crypt theme and a light lab theme), a limits bullet that contradicted the local checkpoint, the wording "human-corrected" (corrections were made by the assistant, not by a person; removed), a long Kiro-credit list (replaced by a short summary that points here, so this file stays the single record), and a "private prototype, not submitted" line that would go stale. The assistant then ran the README's commands in a scratch copy: all three URLs return 200, `npm run create:app` builds a Field Notes app, and that app loads and counts in a phone-size browser.

### Shared interaction layer (Dec 1, no Kiro used)
The assistant built it: `core/prefs.js` (one preference store), `core/inspector.js` (live action trace), tap mode wired into both apps, an inspector panel in the shared toolbar, and window-blur and page-hidden cancellation in `bindDirections`. A Kiro CLI request (read-only) drafted `tests/touchcore-shared-interaction.test.mjs` (29 tests of preferences, the trace and `bindDirections`). It passed on its first run. The assistant then broke the code 11 ways (storage write, same-value check, type check, swipe gate, blur listener add and remove, visibility removal, swipe input note, reject outcome, input consumption, row limit) and the tests failed each time, so they catch real breakage. The assistant wrote `tests/touchcore-core-boundary.test.mjs` (4 tests: core never imports an app, no game or physics rules in core, both apps import the same core files and both read the tap-mode preference). Checked in a real browser on both apps: a swipe moves the hero by default and does nothing in tap mode; keyboard and the arrow buttons still work; the Science probe drag does nothing in tap mode and the Farther button and a drag both work with it off; the preference persists in localStorage; the inspector lists the real events. No Kiro IDE, spec or hook run is claimed for this work.

### History scrubber (Dec 2, assistant work, no Kiro used)
Kiro was signed out while this was built, so none of it is Kiro work. The assistant added `engine.seek(n)` / `engine.position()` to the core and a slider in the shared replay tools, plus tests/touchcore-seek.test.mjs (11 tests). Six deliberate breaks of engine.js (wrong redo order, replaying the wrong list, loosened range check, no same-step guard, history not updated, no notification) each failed at least one test. Browser check on Science Playground: five actions, slider to step 2 shows the two-action state and one table row, step 0 the empty state, step 5 restores it, a new action from step 3 drops the abandoned future (4 of 4) and survives a reload.

### Compare saved branch (Dec 2, Kiro Web + Amazon Ergo)
Kiro Web session with Amazon Ergo (assistant). No Kiro CLI, IDE, spec-to-code or hook use is claimed for this feature. The Playwright power was invoked for a supplemental browser-harness attempt, but the runner was unstable and no browser result is claimed. The assistant added the shared `touchcore/core/toolbar.js` workflow used by both apps: `Save branch point` now also enables `Compare saved branch`, which replays the saved export in an isolated fork, aligns the saved and current `engine.trace()` steps, reports the first divergent action or state, and renders a labelled side-by-side table with a first-divergence marker, state previews and a "Go to first divergence" seek control. The panel is a focusable region with a polite status summary, native buttons, `aria-current="step"` on the first divergent row, Escape-to-close and focus return. Stale or incompatible branch records are caught and reported without touching the live engine; `Return to branch` now rejects a bad record instead of throwing. The comparison refreshes while open, so it never shows stale alignment.

Exact checks run in this session:
- `node --test tests/touchcore-branch-compare.test.mjs`: 14 tests, 14 pass, 0 fail.
- `npm test`: 212 tests, 212 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Coverage: `tests/touchcore-branch-compare.test.mjs` (identical traces, action and state divergence, either trace ending first, baseline divergence, invalid/foreign records, no mutation, malformed input, accessible UI contract, responsive CSS and offline cache allowlist).
- Offline: no new runtime files; `shared/base.css` and `touchcore/core/toolbar.js` are already in the service-worker allowlist, and `CACHE` moved to `touchcore-04e5793dd73c39` so existing offline clients refresh them.

### Compare saved branch refinement (Dec 2, Kiro Web + Amazon Ergo)
One judge-focused refinement pass on the existing `feat/compare-saved-branch` branch. Evidence first: probing the committed comparison with structured-cloneable state showed `Date`, `Map`, `Set`, `RegExp`, wrapper and `ArrayBuffer` values all reported as identical even when different, because the old equality only inspected enumerable keys. That is a real correctness gap for the engine's supported state model, not a new feature.

Change: `sameValue` in `touchcore/core/toolbar.js` now compares Date time, RegExp source/flags/lastIndex, Map entries, Set values, ArrayBuffer/DataView bytes, typed-array type and elements, Number/String/Boolean/BigInt wrappers, and Error name/message. Two WeakMaps enforce a one-to-one object mapping, so cycles and alias topology are compared rather than ignored. No UI, app, dependency or service-worker changes were needed.

Exact checks run in this pass:
- `node --test tests/touchcore-branch-compare.test.mjs`: 19 tests, 19 pass, 0 fail.
- `npm test`: 217 tests, 217 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- New regression coverage: 5 tests (built-in states with no enumerable keys, Map/Set content and object members, binary bytes/view type, alias topology, and an end-to-end Map/Set/Date reducer branch comparison).
- Diff review caught and removed a duplicated test block before the final run.

Credit: Kiro Web with Amazon Ergo only; no Kiro CLI, IDE, spec-to-code, hook, subagent or Playwright/MCP call in this pass. Per-session credit estimate: 0 Kiro CLI requests; Kiro Web metering is not exposed, so no numeric credit burn is claimed. The last verified TouchCore category figure remains 49.11 bonus credits before this pass; no new verified spend or remaining-balance claim is made. Commit: the refinement commit on `feat/compare-saved-branch` (exact hash in the session report).

### Replay to runnable regression (Dec 2, Kiro Web + Amazon Ergo)
The shared replay tools now capture the real engine events at a selected timeline step and export a self-contained `.test.mjs` file for the real app reducer and validator. The export is text only: the app never evaluates it. Saving it in `tests/` and running `node --test` replays the recorded events through `createEngine`, checks the selected state assertion, and includes a deliberate-mismatch test that proves the first-failing-step diagnostic. Setting `TOUCHCORE_REGRESSION_DEMO_FAIL=1` runs a genuinely failing path whose message names the first failing step. Hero Trials and Science Playground each export against their own `initial`, reducer and validator; the validators were moved into `game.js`/`lab.js` so the apps and generated tests share one contract.

Primary sources and concrete decisions:
- USENIX ATC '17, *Engineering Record and Replay for Deployability* (Robert O'Callahan): https://www.usenix.org/conference/atc17/technical-sessions/presentation/ocallahan and the rr project https://rr-project.org/ (both verified through USENIX/search records; direct fetch returned 403). Decision borrowed: record once, replay deterministically, and validate the replay before trusting it. No rr code or dependency adopted.
- W3C WCAG 2.2 Understanding 4.1.3 Status Messages: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html (verified through W3C search records; direct fetch returned 403). Decision: capture/export outcomes use a `role="status"` region and native keyboard-focusable controls. No external code adopted.

Exact checks run for this feature:
- `node --test tests/touchcore-regression-export.test.mjs`: 6 tests, 6 pass, 0 fail.
- The exported Hero Trials and Science Playground test files were executed as real child `node --test` processes: both passed normally and both exited 1 with `First failing step: 1` under `TOUCHCORE_REGRESSION_DEMO_FAIL=1`.
- `npm test`: 223 tests, 223 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Commit: `91ab45e`. Real-browser UI coverage: blocked; see "Browser verification attempt" below.

Credit: Kiro Web with Amazon Ergo only. Web search/fetch was used for the primary-source checks above; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed in this session; the last verified TouchCore category figure remains 49.11 before this session, and no new numeric spend is claimed.

### Input parity lab (Dec 2, Kiro Web + Amazon Ergo)
The shared replay tools now include an input parity lab for both apps. A baseline is captured once, each recording restores it, and the lab records only real semantic engine events while the user acts through keyboard, click/tap, or touch. It compares event sequences and final state against the first recording and reports the first mismatch (baseline, missing event, event, or final state). It never calls `engine.dispatch` itself. Hero guidance names ArrowRight / the → button / a rightward swipe; Science guidance names probe ArrowRight and Farther for `NUDGE +0.5`, and warns that probe drag emits `SET_DISTANCE`, so it must be compared with a track click at the same position rather than with NUDGE.

Touch is explicitly labelled physical or emulated. The panel states that browsers cannot prove physical touch, so DevTools, CDP or synthetic touch must be labelled emulated. Results use a caption, scoped headers, a status region and mismatch row markers; controls are native buttons with 44px targets and the table scrolls on narrow screens.

Primary sources and concrete decisions:
- W3C WCAG 2.2 Understanding 4.1.3 Status Messages: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html and What's new in WCAG 2.2: https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ (verified through W3C search records; direct fetch returned 403). Decisions: recording/comparison outcomes use `role="status"`; controls stay native and keyboard reachable; touch targets use the 44px house rule.
- Playwright input and touch documentation: https://playwright.dev/docs/input, https://playwright.dev/docs/api/class-touchscreen and https://playwright.dev/docs/touch-events (verified through Playwright search records). Decision: browser verification should use real keyboard/mouse/touch input paths where the environment allows it, and any CDP/DevTools touch must be reported as emulated. Playwright is a reference only here; it is not a dependency. Its Apache-2.0 license is visible in the official repository: https://github.com/microsoft/playwright/blob/main/LICENSE. No Playwright code was copied.

Exact checks run for this feature:
- `node --test tests/touchcore-parity-lab.test.mjs`: 11 tests, 11 pass, 0 fail.
- `npm test`: 234 tests, 234 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Coverage includes matching real Hero and Science reducer outcomes, a deliberate non-equivalence (drag `SET_DISTANCE` vs `NUDGE`), first event/missing/state/baseline mismatches, no synthetic `engine.dispatch` in the recorder, accessible touch labels, and responsive offline styles.
- Real-browser input verification: blocked; see "Browser verification attempt" below. No browser parity run is claimed.
- Commit: `4b487fc`.

Credit: Kiro Web with Amazon Ergo only. Web search/fetch was used for the primary-source checks above; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed; the last verified TouchCore category figure remains 49.11 before this session, and no new numeric spend is claimed.

### Versioned replays (Dec 2, Kiro Web + Amazon Ergo)
Exports now use an explicit envelope (`format: "touchcore-replay"`, `version: 2`, `app`, `payload`) around the engine's real `touchcore-events-v1` record. Legacy raw event logs import through bounded pure migrations: 0→1 wraps the legacy record, and 1→2 adds app identity. Migration is capped (8 steps, configurable for tests), rejects future versions, clones every input, and never evaluates imported data. Preview migrates and replays the record in an isolated fork, reporting compatible/error status, version path, app, event count, migrations and resulting state. Apply previews again first and only then calls the engine's atomic `import`; errors leave live state and events untouched. The toolbar shows preview/apply/cancel controls, an empty state, error text, and a state preview, and both apps' export buttons now write versioned envelopes.

Primary sources and concrete decisions:
- USENIX WebRR, *WebRR: A Forensic System for Replaying and Investigating Web-Based Attacks in the Modern Web*: https://www.usenix.org/conference/usenixsecurity24/presentation/allen and paper https://www.usenix.org/system/files/usenixsecurity24-allen.pdf (verified through USENIX search records; direct fetch returned 403). Decision borrowed: treat replay compatibility as a first-class boundary and validate before trusting a recording. No WebRR code or dependency adopted.
- USENIX ATC '17 rr work: https://www.usenix.org/conference/atc17/technical-sessions/presentation/ocallahan (verified through USENIX search records). Decision: deterministic replay is only useful if the recorded execution can be revalidated before it changes state. No rr code adopted.
- W3C WCAG 2.2 Understanding 4.1.3 Status Messages: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html (verified through W3C search records). Decision: preview/apply outcomes are announced through `role="status"`, and errors are text, not color alone.
- No maintained open-source component was added: the migration layer is small and dependency-free. Playwright (Apache-2.0, https://github.com/microsoft/playwright/blob/main/LICENSE) remains a verification reference only, not a bundled component.

Exact checks run for this feature:
- `node --test tests/touchcore-replay-migrations.test.mjs`: 11 tests, 11 pass, 0 fail.
- `npm test`: 245 tests, 245 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Coverage includes current/v1/legacy round-trips, bounded migration, future-version rejection, malformed/foreign/wrong-app errors, preview purity, atomic apply, app export wiring and offline cache allowlist.
- Real-browser legacy import/preview/commit verification: blocked; see "Browser verification attempt" below. No browser replay run is claimed.
- Commit: `68cfec2`.

Credit: Kiro Web with Amazon Ergo only. Web search/fetch was used for the primary-source checks above; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed; the last verified TouchCore category figure remains 49.11 before this session, and no new numeric spend is claimed.

### Midnight Drill portable scenario pack (Dec 2, Kiro Web + Amazon Ergo)
One shared, versioned JSON contract (`touchcore-scenario-pack` v1) now drives both apps. The same pack contains a Hero Trials case and a Science Playground case; opening it in either app selects only that app's case and runs it in an isolated `createEngine` built from the app's real `initialState`, reducer and validator. App IDs come from the existing `REGRESSION_APPS` registry, so there is no second app registry. The live engine is never passed to the runner. The shared toolbar exposes Run built-in pack, Download pack, Run deliberate mismatch demo, and Open scenario pack, with a result view showing success or actual-versus-expected state at the first mismatching step and an explicit "Live state and history verified untouched" check.

The built-in pack needs no setup and is generated/downloaded from the same validated object the runner uses. Hero's keeper walks the eastern ward, wakes the moon rune, focuses and raises a guardian; Science's overnight technician nudges the probe to distance 5, sets mass 6 and records the calibration. Both paths are achievable and use the real reducers. The deliberate demo changes only the expected state, leaving actions unchanged, so the real first-mismatch diagnostic runs.

Contract and safety bounds: 64 KB file/JSON limit, 1-8 cases, at most 25 actions per case, expected state for every step including step 0, one case per app, safe JSON keys only, and no `eval`, `new Function`, runtime packages or imported-code execution. Malformed, oversized, missing-case and wrong-app packs are rejected before the runner touches anything; the runner is isolated and the UI verifies live state and event history are unchanged.

Primary sources and concrete decisions:
- David Harel, *Statecharts: A Visual Formalism for Complex Systems* (1987): https://www.weizmann.ac.il/math/harel/sites/math.harel/files/users/user50/Statecharts.pdf (verified through search records; direct fetch returned 403). Decision: model a drill as explicit transitions with an observable expected state at every step, rather than a single final assertion. No statechart runtime adopted.
- Elm, *Buttons* and *The Elm Architecture*: https://guide.elm-lang.org/architecture/buttons and https://guide.elm-lang.org/architecture/ (verified through Elm guide search records; direct fetch returned 403). Decision: pack actions are messages, the app reducer is the update function, and the runner only renders the outcome; no Elm code or runtime adopted.
- Playwright: https://playwright.dev/docs/input and https://playwright.dev/docs/api/class-touchscreen (verified through Playwright search records). Decision: parameterized browser acceptance runs the same contract in both apps. Playwright is Apache-2.0 (https://github.com/microsoft/playwright/blob/main/LICENSE), is not bundled, and no Playwright code was copied.
- Impulse Kit: https://devpost.com/software/impulse-kit (verified through Devpost search records). Presentation reference only: one skeleton with different themes. No code, assets or design files were reused.

Exact checks run for this feature:
- `node --test tests/touchcore-scenario-packs.test.mjs`: 14 tests, 14 pass, 0 fail.
- `node --test tests/touchcore-drill-entry.test.mjs`: 3 tests, 3 pass, 0 fail.
- `node --test tests/touchcore-durable-branch.test.mjs`: 11 tests, 11 pass, 0 fail.
- `node --test tests/touchcore-cache-assets.test.mjs`: 1 test, 1 pass, 0 fail.
- `node --test tests/touchcore-branch-export.test.mjs`: 5 tests, 5 pass, 0 fail.
- `npm test`: 281 tests, 281 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Coverage: built-in validation and download parity, both real reducers, per-app case selection, deliberate mismatch with unchanged actions, live state/history isolation, malformed/oversized/missing/wrong-app rejection, action/case bounds, safe keys, no dynamic execution, offline cache entries and shared app adapters.
- A parameterized Playwright acceptance spec exists at `tests/browser/touchcore-midnight-drill.spec.mjs` (built-in, export/reopen, mismatch and untouched live state in both apps). It was not executed in this sandbox because no browser or Playwright runtime is available; see the browser blocker below.
- Commit: see the Midnight Drill commit on `feat/midnight-drill` (exact hash in the session report).

Credit: Kiro Web with Amazon Ergo only. Web search/fetch was used for the primary-source checks above; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed; the last verified TouchCore category figure remains 49.11 before this session, and no new numeric spend is claimed.

### Beta Return guard (Dec 2, Kiro Web + Amazon Ergo)
`Return to branch` no longer replaces live history on a single unguarded click. If the saved branch is exactly the live committed event list, Return is a no-op and redo is preserved. If it is a real replacement and the timeline has live history, the toolbar explains that the current route will be replaced and redo cleared, points to the existing `Versioned replay` → `Export versioned replay` path for keeping the route, and asks for explicit confirmation. Cancel does nothing: live state, redo, comparisons and both storage slots are untouched.

After confirmation, the toolbar validates the branch in an isolated fork, writes the validated target checkpoint first, and only then imports it synchronously with the subscriber save suppressed for that one import. If the target write fails, the visible route, persisted bytes, comparison and redo all stay untouched; normal action saves are unchanged. The browser spec also covers this selective target-write fault and the confirm-dialog timing. No new storage format, backend or dependency was added. Cache token moved to `touchcore-04e5793dd73c51`.

Exact checks run for this feature:
- `node --test tests/touchcore-durable-branch.test.mjs tests/touchcore-cache-assets.test.mjs`: 11 tests, 11 pass, 0 fail.
- `npm test`: 281 tests, 281 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- `tests/browser/touchcore-durable-branch.spec.cjs` now covers confirm/accept, cancel with redo and comparison/storage unchanged, the no-op case, and a simulated pre-save failure that keeps the live route. It requires Playwright and `npm start`; it was not executed in this sandbox because no browser or Playwright runtime is available.
- Commit: see the beta-completion commit on `feat/midnight-drill` (exact hash in the session report).

Credit: Kiro Web with Amazon Ergo only; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed; no new numeric spend is claimed.

### Saved branch export (Dec 2, Kiro Web + Amazon Ergo)
The Versioned replay disclosure now has an `Export saved branch` button, enabled only when the current app has a valid saved branch. It builds the same versioned envelope as live export through `createReplayFromRecord`: the saved record is imported into an isolated fork and passed to `createReplay`, so live position, redo, comparison and both storage slots are untouched. The filename is explicit: `touchcore-<app>-saved-branch-replay.json`. Live export and the existing preview/apply flow are unchanged, and the existing app check rejects the file in the other app.

Exact checks run for this feature:
- `node --test tests/touchcore-branch-export.test.mjs`: 5 tests, 5 pass, 0 fail.
- `npm test`: 281 tests, 281 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Coverage: envelope shape/version, one-event saved payload vs two-event live payload, redo/position/storage isolation, wrong-app rejection, toolbar wiring and cache token.
- Added `tests/browser/touchcore-branch-export.spec.cjs`: saves one action, diverges with a second, downloads the saved branch, verifies the original checkpoint/branch/history/scrubber are unchanged, reopens the file in a fresh context (one-event preview/apply), and verifies Science rejects it. It requires Playwright and `npm start`; it was not executed in this sandbox because no browser or Playwright runtime is available.
- Commit: see the saved-branch export commit on `feat/midnight-drill` (exact hash in the session report).

Credit: Kiro Web with Amazon Ergo only; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed; no new numeric spend is claimed.

### Offline cache activation fix (Dec 2, Kiro Web + Amazon Ergo)
Chromium exposed that the service worker never activated because `FILES` still listed the removed `touchcore/core/midnight-drill-pack.js`; its 404 failed `cache.addAll`. The stale entry is removed (the real `touchcore/midnight-drill-pack.js` remains listed), the cache token is `touchcore-04e5793dd73c51`, and `tests/touchcore-cache-assets.test.mjs` now fails if any listed asset is missing or duplicated. No fetch behavior, branch logic or other runtime behavior changed.

Exact checks run for this fix:
- `node --test tests/touchcore-cache-assets.test.mjs`: 1 test, 1 pass, 0 fail.
- `npm test`: 281 tests, 281 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- Post-build check: all 97 `public/` cache entries exist and the stale path is absent.
- `git diff --check`: clean.
- Commit: see the cache-fix commit on `feat/midnight-drill` (exact hash in the session report).

Credit: Kiro Web with Amazon Ergo only; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed; no new numeric spend is claimed.

### Durable saved branches (Dec 2, Kiro Web + Amazon Ergo)
The shared toolbar now persists one validated branch per existing app checkpoint key: `touchcore.hero-trials.events.v2.branch` and `touchcore.science-playground.events.v3.branch`. The stored value is `{version: 1, step, record}`. On load, the toolbar validates it in an isolated fork with event-count/step consistency checks; it never imports the saved branch into the live engine just to inspect it. Valid branches re-enable Return and Compare after reload with the saved step, while corrupt, wrong-version, wrong-baseline or step-mismatched branches are ignored with an explicit status and the live session is untouched. Hero and Science slots are separate.

Saving writes only after validation and uses the storage write result: a failed write leaves the prior durable branch intact and reports "Previous saved branch is unchanged" instead of a success toast. The existing autosave and replay paths are unchanged. Return uses the engine's atomic import; a failed restore leaves live state and the saved branch intact. Cache token moved to `touchcore-04e5793dd73c51`.

Exact checks run for this feature:
- `node --test tests/touchcore-durable-branch.test.mjs`: 11 tests, 11 pass, 0 fail.
- `node --test tests/touchcore-cache-assets.test.mjs`: 1 test, 1 pass, 0 fail.
- `node --test tests/touchcore-branch-export.test.mjs`: 5 tests, 5 pass, 0 fail.
- `npm test`: 281 tests, 281 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Coverage: round-trip restore without live mutation, corrupt JSON/wrong version/step mismatch/wrong baseline rejection, failed-write atomicity, circular serialization failure, Hero/Science slot isolation, toolbar status wiring and cache refresh.
- Added `tests/browser/touchcore-durable-branch.spec.cjs`: reload, compare, restore, app isolation, corrupt branch with unchanged live progress, and a simulated branch-write failure. It requires Playwright and `npm start`; it was not executed in this sandbox because no browser or Playwright runtime is available.
- Commit: see the durable-branch commit on `feat/midnight-drill` (exact hash in the session report).

Credit: Kiro Web with Amazon Ergo only; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed; no new numeric spend is claimed.

### Midnight Drill entry links (Dec 2, Kiro Web + Amazon Ergo)
The overview now has a compact first-screen "Midnight Drill" entry with two meaningful links: `apps/hero-trials/#midnight-drill` (crypt ward) and `apps/science-playground/#midnight-drill` (overnight calibration). The links reuse the existing `.row`, `.btn` and `.eyebrow` styles plus a small responsive rule in `touchcore/polish.css`; at 390px the entry stacks vertically. No app URLs changed and the gameplay/demo is untouched.

The shared toolbar now acts only when the URL fragment is exactly `#midnight-drill`: it opens the existing Midnight Drill disclosure, scrolls it into view, and focuses its summary. The focusable summary itself carries `id="midnight-drill"`, so native fragment processing and the toolbar target the same element; focus is applied in a load-aware animation frame after browser fragment handling. It handles both initial navigation and later `hashchange` navigation, and its teardown removes the listener. Ordinary loads and other fragments do nothing: no auto-run, no engine dispatch, no seek, and no state/history changes. The summary has `tabindex="-1"` for focus. Cache token moved to `touchcore-04e5793dd73c51`.

Exact checks run for this feature:
- `node --test tests/touchcore-drill-entry.test.mjs`: 3 tests, 3 pass, 0 fail.
- `npm test`: 281 tests, 281 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Added `tests/touchcore-drill-entry.browser.cjs`: real overview-to-app navigation for both apps at 390px, accessible focus, intact saved state/history, explicit drill run, and equivalent hash navigation. It requires Playwright and `npm start`; it was not executed in this sandbox because no browser or Playwright runtime is available.
- Commit: see the drill-entry commit on `feat/midnight-drill` (exact hash in the session report).

Credit: Kiro Web with Amazon Ergo only; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed; no new numeric spend is claimed.

### Single-action export regression fix (Dec 2, Kiro Web + Amazon Ergo)
Browser acceptance at commit `1457040` found a real regression: after one Hero move, Capture step succeeded but Export Node test reported "Assertion step is outside the recorded trace." Root cause: the toolbar stored the capture as `step`, while `buildRegressionTest` destructures `assertionStep`, so every UI export passed `undefined`. Both apps share the toolbar, so both were affected. The service-worker cache was bumped to `touchcore-04e5793dd73c43` so cache-first offline clients receive the fixed toolbar.

Fix: `captureRegressionStep(engine, {app, step})` in `touchcore/core/regression-export.js` now owns the capture contract and returns `{app, assertionStep, events, trace, state}`; the toolbar calls it. Exact single-action UI-path coverage was added for Hero `MOVE right` and Science `NUDGE +0.5`: capture at step 1, build the export, execute the generated file as a child `node --test` process (pass and deliberate failure), and reject an out-of-range step. A runnable Playwright spec now exists at `tests/browser/touchcore-regression-export.spec.mjs`; it requires `npm start` and `npx playwright test`, and was not executed here because the sandbox has no browser or Playwright runtime.

Exact checks run for this fix:
- `node --test tests/touchcore-regression-export.test.mjs`: 9 tests, 9 pass, 0 fail.
- `npm test`: 248 tests, 248 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Commit: see the fix commit on `feat/compare-saved-branch` (exact hash in the session report).

Credit: Kiro Web with Amazon Ergo only; no external model, subagent, CLI or IDE request. Exact Kiro credit metering is not exposed; the last verified TouchCore category figure remains 49.11 before this session, and no new numeric spend is claimed.

### Browser verification attempt and final checks (Dec 2, Kiro Web + Amazon Ergo)
Real-browser UI tests were requested for all three workflows. They could not be executed in this sandbox, and no browser result is claimed. Evidence of the blocker:
- The Playwright power's browser backend refused `http://127.0.0.1:8123` and `http://169.254.255.194:8124`; `http://host.docker.internal:8124` returned 403.
- `browser_run_code_unsafe` and `browser_evaluate` returned schema errors (`tool_id` required), and a local data-URL harness could not be transferred reliably through the browser tool's URL argument.
- No Chromium/Firefox binary is installed, and `npm view playwright` is blocked by registry policy (403).
What did run: real child-process execution of the exported Hero and Science tests (passing and deliberately failing paths), reducer-level parity tests, migration/preview/atomic-apply tests, accessibility/offline source contracts, the full suite and the build. A runnable Playwright spec now exists at `tests/browser/touchcore-regression-export.spec.mjs`, a parameterized Midnight Drill acceptance spec exists at `tests/browser/touchcore-midnight-drill.spec.mjs`, and a drill-entry navigation spec exists at `tests/browser/touchcore-drill-entry.browser.cjs`, and a durable-branch spec exists at `tests/browser/touchcore-durable-branch.spec.cjs`, and a saved-branch export spec exists at `tests/browser/touchcore-branch-export.spec.cjs`, but none could be executed in this sandbox for the reasons above.

Final checks on `feat/compare-saved-branch`:
- `node --test tests/touchcore-regression-export.test.mjs`: 9 tests, 9 pass, 0 fail.
- `node --test tests/touchcore-parity-lab.test.mjs`: 11 tests, 11 pass, 0 fail.
- `node --test tests/touchcore-replay-migrations.test.mjs`: 11 tests, 11 pass, 0 fail.
- `node --test tests/touchcore-scenario-packs.test.mjs`: 14 tests, 14 pass, 0 fail.
- `node --test tests/touchcore-drill-entry.test.mjs`: 3 tests, 3 pass, 0 fail.
- `node --test tests/touchcore-durable-branch.test.mjs`: 11 tests, 11 pass, 0 fail.
- `node --test tests/touchcore-cache-assets.test.mjs`: 1 test, 1 pass, 0 fail.
- `node --test tests/touchcore-branch-export.test.mjs`: 5 tests, 5 pass, 0 fail.
- `npm test`: 281 tests, 281 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- Commits in order: `91ab45e` (replay to runnable regression), `4b487fc` (input parity lab), `68cfec2` (versioned replays).

Credit: Kiro Web with Amazon Ergo only. The Playwright power was attempted for browser verification, and web search/fetch was used for primary sources. No external model, subagent, CLI or IDE request was made. Exact Kiro credit metering is not exposed in this session; the last verified TouchCore category figure remains 49.11 before this session, so no new numeric spend or remaining-balance claim is made against the 210-credit ceiling.

### Kiro drafted adversarial seek tests (Dec 2)
One Kiro CLI request (read-only) drafted tests/touchcore-seek-adversarial.test.mjs: 21 tests of seek combined with fork, export/import, trace, reset, the event cap, undo and getEvents aliasing. Kiro could not write the file (tool permissions in non-interactive mode), so it returned the code and the assistant saved it unchanged. All 21 passed on the first run. Assistant mutation checks of engine.js: seven real breaks, each caught by these tests. Three of them (history cap off by one, getEvents returning the internal array, import keeping the old redo future) were NOT caught by the assistant's own seek tests, so the Kiro draft added real coverage. Meter after the request: Credits (43.75 of 50 covered in plan), 87.5%

### Overview interactive proof (Dec 2, assistant work, no Kiro used, improved Dec 2)
The assistant built the overview proof from scratch after the main codebase was complete. `touchcore/overview-demo.js` exports a function that initializes a fresh engine per mount point (not module-global) with the same unmodified `createEngine` from core. The UI shows two control buttons (decrement/increment), displays the counter, lists recent actions in a horizontal timeline with accessible labels, includes a "Replay" button showing engine.trace() output with final state, and a scrubber slider connected to `engine.seek(n)` for rewinding history.

Initial implementation used `bindDirections` globally; improvement scoped arrow-key capture to the controls container only so users can navigate the page and interact with the scrubber's native arrow support without triggering counter actions. Visible instruction text updated to match: "Tap buttons or use arrow keys within controls."

Render architecture changed from duplicate update calls to a single subscription-triggered render function. Accessibility improved with aria-atomic on live regions, aria-labelledby on grouped controls, role='img' + aria-label on each timeline action item, and explicit status/output roles. Active step and event descriptions now accessible to screen readers.

The proof integrates into `touchcore/index.html` and demonstrates the core requirements: semantic dispatch with validation, deterministic replay (trace), undo, seek with position reporting (N of M), export/import round-trip, and live state inspection. `tests/touchcore-overview-proof.test.mjs` (7 tests) focuses on engine contract used in production: dispatch, undo/redo, seek with correct position/timeline, export/import atomicity, trace output format, and verification that the proof uses the same unmodified API as the two applications. All 193 tests pass, build succeeds, no changes to core engine or app implementations. No trailing whitespace or git violations.

### Start with TouchCore release pass (Dec 2, Kiro Web + Amazon Ergo)

Codex independently verified the release on Windows. The clean candidate and a separate checkout with a generated Field Notes app both passed 198 tests and built successfully. In Chromium, Field Notes undid and redid an increment and exported two actual engine events. Codex fixed the onboarding comparison table to fit a 390-pixel layout, verified both horizontal arrow keys, corrected the nested README link, and repaired the icon’s evidence URL. The build’s 15 media records passed the exact-byte preflight. Those review fixes and checks are Codex work.
Kiro Web session with Amazon Ergo (assistant). No Kiro CLI, IDE, spec-to-code, hook or MCP use is claimed for this pass. The assistant added `touchcore/start/index.html`: a reproducible generate-and-run path (`npm run create:app -- "Field Notes" field-notes`, then `npm start` and the generated URL), a same-core-API table that lines up Hero Trials, Science Lab and the generated app against the same `../../core/engine.js` import, and a two-minute QA route (generate, exercise undo/redo/export, repeat in both reference apps, compare folders). The generator now writes a footer into the generated app and README lines linking the two sibling reference apps, so a generated third app visibly belongs to the same engine family. The overview nav and both READMEs link to the start page, and the service-worker manifest caches it.

Exact checks run in this session:
- `npm test` in the repository: 198 tests, 198 pass, 0 fail.
- `npm run build`: "Built TouchCore into public/"; the start page and both app routes are in the output.
- Isolated generator run: copied the tracked tree (excluding `.git`, `public`, `node_modules`) to a temp directory, ran `npm run create:app -- "Field Notes" field-notes`, verified the five generated files, the `../../core/engine.js` import, the sibling links in generated HTML/README, and the service-worker cache update. Then `npm test` in that temp tree with the generated third app present: 198/198 pass; `npm run build`: success; `public/touchcore/apps/field-notes/` contains the generated app.
- HTTP checks on a local server (`PORT=8123`, because 8080 was occupied in the sandbox): 200 for `/touchcore/`, `/touchcore/start/`, both app routes, the starter template and the generator.
- New regression coverage: `tests/touchcore-start.test.mjs` (5 tests: generate/run path, same-API relation, accessibility and overview link, offline cache, generated app links). `tests/touchcore-a11y.test.mjs` now includes the start page. `tests/touchcore-recipes.test.mjs` now allows generated third apps while still requiring exactly the two designated apps and checking generated apps import the shared engine; this fixed a real failure found by running the generator before the suite.
- Media: `node tools/media-review.mjs .` reports 15 media files, 14 with complete reviewed records. `icon.svg` remains incomplete: its evidence URL `private-source-history` is not a valid https URL and the record cites `tools/build-products.mjs`, which is not in this repo (the build is `tools/build.mjs`). Left unchanged and reported, not approved. No unrelated or unused TouchCore/shared media was found: all 14 OGG cues are referenced by the two apps and `icon.svg` is the favicon. No media was removed and no rights status was changed.

The two-minute QA/demo route is on the start page (`touchcore/start/index.html`, section "Two-minute QA route"). No media rights are marked approved and no pre-hackathon dates are inferred.

### Daedalus scenario blueprint (Dec 3, Kiro Web + Amazon Ergo)

Kiro Web session with Amazon Ergo (assistant). The replay inspector now exports the exact displayed live or saved-branch prefix as a one-case `touchcore-scenario-pack` v1 file: `buildScenarioBlueprint` in `touchcore/core/scenario-packs.js` serializes 1–25 recorded actions plus expected state for every step including step 0, reuses the existing validator and 64 KB bound, and returns a useful rejection without downloading for step 0, over-limit prefixes, oversize packs, missing replay data or unavailable app adapters. The shared toolbar adds one compact "Download scenario blueprint" action with original Daedalus workshop framing (Ovid, *Metamorphoses* Book VIII): the useful invention is a blueprint someone else can reproduce, and the file includes recorded inputs and state so it should be shared intentionally. The downloaded file reopens through the existing Midnight Drill import in a fresh browser context and runs in the existing isolated engine; live state, action history, redo and both storage slots are untouched. No new schema and no unknown-app support.

Design inspiration: rr's record/replay reproducibility principle — record once, then reproduce the same execution elsewhere — informs the blueprint's portability. No rr code, assets or dependencies are used. The citation is recorded in `.kiro/specs/touchcore/design.md` and `ATTRIBUTION.md`.

Exact checks run in this session:
- `npm test`: 303 tests, 303 pass, 0 fail. New `tests/touchcore-daedalus-blueprint.test.mjs` (5 tests) builds blueprints from real Hero and Science reducer traces, verifies exact actions/expected states including step 0, runs them through `runScenarioCase` for a pass and a deliberate first-mismatch diagnostic, builds from a saved branch with live redo intact, and rejects step 0, 26 events, a 70 KB state, an unavailable adapter and a missing action. A source-wiring test pins the blueprint action, feedback text and no live-engine/storage calls in the download handler.
- `npm run build`: "Built TouchCore into public/".
- `git diff --check`: clean.
- `node --check tests/browser/touchcore-daedalus-blueprint.spec.mjs`: syntax only. The Playwright spec drives real native controls in both apps, downloads the blueprint, verifies the JSON, reopens it through Midnight Drill in fresh browser contexts, checks a tampered first mismatch, and asserts both storage slots and visible history are unchanged; it was not executed in this sandbox.
- Cache token recomputed with the content-hash convention to `touchcore-fa20aa1627b6ff`; the pinned assertion in `tests/touchcore-cache-assets.test.mjs` is updated and reproducibility verified.

### Landing-page quickstart (Dec 3, Kiro Web + Claude Opus 5.5)

Kiro Web session; the session context named Claude Opus 5.5 as the model. The landing page `touchcore/index.html` (the root `index.html` redirects there) gains a compact "First run · two minutes" section under the hero text. It names the shared engine `touchcore/core/engine.js`. For each app it links the app and its reducer source (`apps/hero-trials/game.js`, `apps/science-playground/lab.js`) and gives one first action with the exact expected message: in Hero Trials, Move right then Move up gives "Moon rune recovered. Your mana grows."; in Science Playground, Move farther → then Record measurement gives "Recorded measurement 1: signal 0.25 at source mass 5.0, probe distance 4.5." It also points to the existing Midnight Drill links. Styles live in `touchcore/overview.css` and collapse to one column under 560px.

Why this fits: Skeleton Crew asks for one lean skeleton behind distinct apps, and the quickstart shows the file boundary directly. The Kiroween theme comes from the existing crypt puzzle and midnight lab. The audience is developers building games and teaching apps, as stated in `.kiro/specs/touchcore/requirements.md`. No usage or adoption claims are made.

Writing the browser test exposed two existing offline gaps on this page, and both are fixed. First, `touchcore/overview-demo.js` was not in the service-worker list, so the counter proof failed offline. Second, the worker kept the `#midnight-drill` fragment in its cache key, so the Midnight Drill links failed offline. The cache token is now `touchcore-c3234d0c313890`, computed with the content-hash convention (98 files), and the pinned assertion is updated.

Checks run in this session:
- `npm test`: 308 tests, 308 pass, 0 fail. New `tests/touchcore-quickstart.test.mjs` (5 tests) checks section structure and placement, that every link is a shipped and cached file, that the quoted messages equal the real reducer output, that the quoted control labels exist, and the narrow-width CSS.
- Browser: `tests/browser/touchcore-quickstart.spec.mjs` (4 tests) passed in headless Chromium. It covers 390px with no horizontal overflow, keyboard Tab order with visible focus, navigation from the landing page to each app and back, both first actions (Hero by buttons and by arrow keys), undo, checkpoint persistence, and offline reload, links and Midnight Drill. The full `tests/browser` Playwright set then passed 19 of 19, including the Daedalus and What-If specs, which had only been syntax-checked before.
- How the browser run worked: Playwright 1.62.0-alpha from the globally installed `@playwright/mcp` package, Chromium build 1232 already on disk, a temporary untracked `@playwright/test` shim and config, and `PORT=8123 node tools/serve.mjs`. Nothing was downloaded. Not run: Firefox, WebKit, real devices, a hosted origin, and `tests/browser/touchcore-drill-entry.browser.cjs` (outside the default test match).
- Windows follow-up (same model): an independent `core.autocrlf=true` checkout failed the service-worker fragment assertion because it required a literal LF; it now accepts `\r?\n` with the same rule. The first-run tip no longer says a fresh tab is enough, since the saved run is shared by every tab; it says a new browser profile starts fresh and returning users can press Reset to discard their run. Verified with a scratch CRLF checkout.
- `npm run build`: "Built TouchCore into public/". `git diff --check`: clean.

### Midnight Drill regression report (Dec 3, Kiro Web + Claude Opus 5.5)

Kiro Web session; the session context named Claude Opus 5.5 as the model. When a scenario pack mismatches, the existing Midnight Drill result now shows a regression report: the first divergent step and its action (or "Baseline differs at step 0, before any action."), a table of field-level expected/actual differences, and an **Export failing scenario** button. The differences come from re-running the real app reducer in the existing isolated runner and comparing with the shared `sameValue`. The table is a focusable scroll region with row headers, and it stacks into labelled rows under 560px.

The exported file uses the existing `touchcore-scenario-pack` v1 schema with one case: the original actions through the failing step and every expectation copied unchanged, so the failing expectation is kept and nothing is rebased. A step 0 mismatch exports zero actions. Before a report is offered, the builder re-runs its own exported pack and requires the same step and identical differences. Exports from the deliberate-mismatch demo are named `…-regression-demo-step-1.json`, carry "Demonstration only" text and keep the demo expectation, so they stay distinct from a user's own failing file. Success, rejected files, built-in errors and superseded file reads clear any earlier report. Live gameplay, history, redo and both storage slots are unchanged.

Checks run in this session:
- `npm test`: 320 tests, 320 pass, 0 fail. New `tests/touchcore-drill-regression-report.test.mjs` (12 tests) builds failing files by editing the real downloaded pack JSON. It covers diff order, bounds and missing/empty/null rendering; Hero and Science action-level mismatches; step 0 in both apps; the labelled demonstration; a mismatched import after a successful run; stale, wrong-app and invalid inputs; live-engine isolation; UI and CSS wiring; and cache membership. Each report is re-imported and must reproduce the same step, the same differences and byte-identical JSON. Newline assertions accept `\r?\n`.
- Browser: `tests/browser/touchcore-drill-regression.spec.mjs` (4 tests) passed in headless Chromium at 390px. For each app it covers success then a mismatched import from the edited download, the exact row text, keyboard export, the exported file contents, unchanged storage and history, fresh-context reproduction, step 0, the labelled demo, and an invalid import clearing the report. The full `tests/browser` set passed 23 of 23. The run used the same local setup as the quickstart pass (global `@playwright/mcp` Playwright, Chromium 1232 on disk, temporary untracked shim, local server); nothing was downloaded.
- Cache token `touchcore-3908b90f99cb2f` (content-hash convention, 98 files; no new shipped file). `npm run build` succeeded and `git diff --check` is clean.

### Midnight Drill failing sample (Dec 3, Kiro Web + Claude Opus 5.5)

Kiro Web session; the session context named Claude Opus 5.5 as the model. Before this, a visitor needed their own edited file, or the deliberate-mismatch sentinel, to see a real field-level report. Midnight Drill now has **Run failing sample** in both apps. It runs the built-in pack with one expectation changed per app, labelled "Sample assertion (intentionally fails)": Hero Trials expects energy 2 after the rune pickup at action 2 (the reducer gives 3), and Science Playground expects signal 0.20 after the mass rises to 6 at action 3 (the reducer gives 0.24). It uses the normal matcher, so the report shows one real differing field. The status text says the sample failed as intended, and focus moves to the report heading. The exported file is a shortened prefix (2 of 4 and 3 of 4 actions), keeps the sample label, and re-imports byte-identically. The landing quickstart now names the button. The passing built-in pack, the user's own files and live state are unchanged.

Checks run in this session:
- `npm test`: 325 tests, 325 pass, 0 fail. New `tests/touchcore-drill-sample.test.mjs` (5 tests): exactly one changed expectation per app against the real fixture, exact diffs from the normal matcher with the built-in pack still passing, identical shortened re-import, live-engine isolation, user files and stale results refused across packs, and UI/landing wiring. Newline assertions accept `\r?\n`.
- Browser: `tests/browser/touchcore-drill-sample.spec.mjs` (2 tests) passed in headless Chromium at 390px. Each app is reached through the landing page's existing Midnight Drill link. The tests check status text, a focused and visible report heading, exact row text, the export, that a later built-in run clears the report, that a user's own imported file replaces the sample report and is not modified, unchanged storage and history, and an identical fresh-context re-import. The full `tests/browser` set passed 25 of 25 with the same local Playwright setup as earlier passes.
- Cache token `touchcore-39951080004f9c` (content-hash convention). `npm run build` succeeded and `git diff --check` is clean.

## Models and credits
Requests used Kiro CLI and Kiro Web. Credits came from the included hackathon bonus pool. No paid plan, top-up or upgrade was used. The account meter lags, so exact spend is not claimed.

## Limits
These are Kiro-assisted, assistant-corrected contributions, not Kiro authorship of any whole product. Judges decide whether Kiro use is sufficient. Only listed use is claimed.
