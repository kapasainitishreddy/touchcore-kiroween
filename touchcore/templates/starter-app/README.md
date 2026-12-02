# TouchCore starter app

A complete, working smallest-possible TouchCore application, meant to be copied and renamed. It exists so a developer can judge reusability by building on it, not by reading marketing.

## What it shows

- `createEngine` wired to a domain reducer with validation (`reducer.js`)
- Semantic dispatch from buttons and arrow keys (`app.js`)
- Undo, redo, reset and redo-state rendering through one subscription
- `bindDirections` adapter with its teardown, plus a `teardown()` export

## Run it

From the repository root:

```sh
npm start
# open http://localhost:8080/touchcore/templates/starter-app/
```

No build step, no dependencies, Node 20+ for the test suite.

## Make it yours

1. Copy this folder next to `apps/` (for example `touchcore/apps/my-app/`).
2. Rewrite `reducer.js`: your `initialState`, your event types, your `validate` rules. Keep the reducer pure.
3. Rewire `app.js`: dispatch your events from your controls and render from the single `subscribe` callback.
4. Export with `engine.export()` and restore with `engine.import(record)` when you want save/load; the engine validates the whole record before touching state.

The full contract is in `touchcore/docs/ENGINE_API.md`. The Node suite runs this starter's reducer through dispatch/undo/redo/fork/export/import, so template regressions fail CI the same way engine regressions do.

## Known boundary

This template is author-built. A genuine third-party reuse trial (a developer building an app without the author's help) is still open in `touchcore/docs/RELEASE_TASKS.md`; treat this template as preparation for that trial, not as its result.
