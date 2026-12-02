# TouchCore use cases

TouchCore is a small engine: every action in an app is an event, a pure reducer applies it, and the engine gives you undo, replay, export, import and a hash-chained audit trail. Pick TouchCore when you want those properties without a framework, a server or a model call. Each scenario below links to a working example in this repo.

| Scenario | Who has the problem | What TouchCore gives them | Working example |
|---|---|---|---|
| A spending request needs two different approvers, and nobody may approve their own | A small team lead | Rules in the reducer, a replayable record, and a check that shows if the log was edited later | `recipes/approval-ledger` |
| People and software agents both change a task list, and you need to see who accepted what | A team using coding agents | An event log where an agent cannot accept its own work | `recipes/spec-task-log` |
| A settings panel needs undo and a plain-language check before changes apply | A product developer | Five readable rules, undo and replay for every settings change | `recipes/config-guard` |
| Messy data is cleaned step by step and the steps must be repeatable | An analyst | Cleaning steps stored as events and replayed on the same sample data | `recipes/data-notebook` (Tidy Table) |
| A form editor where an edit can be rolled back to a saved version | A form owner | Saved versions, restore, undo, and a verified edit history | `recipes/form-builder` |
| A layout tool where you try an idea, branch and come back | A designer | Branches from any point, restore the earlier branch, verified history | `recipes/design-canvas` |
| A plan is compared with what was actually done | A student | A timeline that was not edited afterwards | `recipes/study-planner` |
| A touch game with a full history of moves | A game developer | Swipe and keyboard input, undo, and a replayable run | `apps/hero-trials` |
| A lab where you predict, measure and explain | A teacher | Locked predictions, replayable experiments, exportable records | `apps/science-playground` |

## Limits, stated plainly
- The audit trail shows whether a log was changed and whether replaying it under the reducer reproduces the recorded state. It is not a compliance product and makes no legal claim.
- Everything runs locally. There are no network or model calls.
- The two designated apps live in `apps/`. The recipes are extras outside `apps/`.
