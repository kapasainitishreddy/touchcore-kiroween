# TouchCore engine API contract

Audience: a developer who has never met the authors. Everything below is enforced by `touchcore/core/engine.js` and covered by the Node test suite; if behavior and this document ever disagree, the tests are the source of truth and the document is stale.

## Module surface

```js
import { createEngine, bindDirections } from '../core/engine.js';
```

The engine is a DOM-independent ES module. It never touches `window`, `document`, storage or the network. All state it returns is a defensive copy: mutating a returned object never changes engine state, and objects you pass in are cloned before they are stored.

## createEngine(options)

```js
const engine = createEngine({ initialState, reducer, validate, maxEvents });
```

| Option | Type | Required | Contract |
| --- | --- | --- | --- |
| `initialState` | any structured-cloneable value | yes | Snapshotted once as the baseline. `reset()`, `trace()`, `fork()` and `import()` all compare against or restore this exact value. |
| `reducer` | `(state, event) => state` | yes | Pure function. Receives deep clones of the current state and the event; must return the next state. Throwing `Error: Reducer must return state.` if it returns `undefined`. |
| `validate` | `(type, payload) => boolean` | no (default `() => true`) | Guards every event, live or replayed. Keep it cheap and total: it runs on every replay step. |
| `maxEvents` | integer 1–50000 | no (default `500`) | History cap. Passing a non-integer or out-of-range value throws `RangeError: Invalid event limit.` |

Throws:

- `TypeError: A reducer is required.` when `reducer` is not a function.
- `RangeError: Invalid event limit.` when `maxEvents` is not an integer in 1–50000.

## Event shape

An event is `{ type: string, payload: object }`. `payload` must be an object (`{}` is the default when omitted from `dispatch`); arrays, strings and `null` are rejected. Events are stored with structured clones of their payloads.

## Methods

### `dispatch(type, payload = {}) -> boolean`
Validates `type`, `payload` and `validate(type, payload)`; returns `false` without side effects when any check fails. On success applies the reducer, appends the event, clears the redo stack and notifies subscribers; returns `true`.
Throws `Error: History full. Export or reset this session.` when the log already holds `maxEvents` events.

### `undo() -> boolean` / `redo() -> boolean`
`undo` replays the baseline through all but the last event and pushes the removed event onto the redo stack; returns `false` when there is nothing to undo. `redo` re-applies the newest redo entry; returns `false` when the stack is empty. Any successful `dispatch` clears the redo stack. Both notify subscribers on success.

### `reset()`
Restores the exact baseline and clears both the event log and the redo stack. Notifies subscribers.

### `getState()` / `getEvents()` / `canRedo()`
Return structured clones (never live references). `canRedo()` is `future.length > 0`.

### `trace() -> [{step, event?, state}]`
Replays from the baseline and returns every intermediate state. Step 0 is the baseline with no `event` field; step *i* carries the event that produced it. Use it for replay inspectors and debugging; it costs one full replay per call.

### `subscribe(listener) -> unsubscribe`
`listener(clonedState, eventCount)` is called immediately with the current state, then after every successful mutation. Passing a non-function throws `TypeError: Listener must be a function.`. The returned function removes the listener; always call it when tearing down a view.

### `export() -> record`
Returns `{ schema: 'touchcore-events-v1', initialState, events }` - everything needed to rebuild the session. Safe to `JSON.stringify`.

### `import(record) -> true`
Atomic, validate-first restore. Throws `Error: This replay is not compatible with this application.` unless **all** of these hold:

- `record.schema === 'touchcore-events-v1'`
- `record.events` is an array of at most `maxEvents` entries
- `record.initialState` deep-equals this engine's baseline (JSON comparison, key-order sensitive)

Before any state changes, the full event list is replayed through `step`, so a malformed or invalid event anywhere in the log throws `Error: Invalid replay event.` (or a reducer error) and leaves the current session untouched. On success the imported log replaces the current one, the redo stack clears and subscribers are notified.

### `fork() -> engine`
Returns an independent engine with the same baseline, reducer, validate and cap, pre-loaded with this session's full event log. Later dispatches on either engine never affect the other.

## `bindDirections(node, onDirection, options?) -> teardown`

Accessible keyboard + pointer direction adapter.

- Arrow keys call `onDirection('up' | 'down' | 'left' | 'right')` and are ignored while focus is in an `input`, `textarea`, `select` or `[contenteditable]`, so it never steals typing or native text undo. Pass `{ keyboard: false }` to disable keys.
- Pointer swipes longer than `threshold` pixels (default 32) on `node` resolve to the dominant axis. `pointercancel` abandons the gesture; presses starting on buttons, inputs, selects or links are ignored.
- The returned function removes every listener it added. Call it when the view unmounts; there is no other cleanup path.

### Choose the touch policy on the gesture surface

`bindDirections` does not modify CSS or prevent native touch scrolling. The host must choose a policy for its actual gesture surface. For a dedicated board that owns both horizontal and vertical swipes, use a scoped rule such as:

```css
.direction-board { touch-action: none; }
```

Do not apply this to the whole page: retain normal scrolling and zoom outside the board, and provide visible buttons/keyboard alternatives. If the surface should keep vertical page scrolling, consider `touch-action: pan-y` and design only horizontal gesture behavior there; test the intended browser behavior rather than assuming both axes will be delivered. When the browser takes a gesture for scrolling, `pointercancel` is expected and the adapter drops the pending move. Changing the policy after a gesture has started is too late for that gesture.

A private assistant-run integration exercise on November 16 copied the starter pattern into a packing-list domain without changing the engine. Its dedicated swipe surface required this explicit policy for Chromium touch emulation. Buttons, typing-field exclusion, keyboard, secondary-button rejection and exercise teardown passed on desktop Chrome, Firefox and Playwright WebKit. Six new-domain logic tests passed. This is self-validation, not an independent developer trial, a shipped third application or physical-device acceptance.


## Runnable example

Save as `counter.mjs` next to a copy of `engine.js` and run with Node 20+, or adapt the import path in a browser module:

```js
import { createEngine } from './engine.js';

const counter = createEngine({
  initialState: { count: 0 },
  reducer: (state, event) =>
    event.type === 'ADD' ? { count: state.count + event.payload.amount } : state,
  validate: (type, payload) => type === 'ADD' && Number.isFinite(payload.amount),
});

counter.dispatch('ADD', { amount: 1 });      // true
counter.dispatch('ADD', { amount: 'x' });    // false - rejected by validate
counter.undo();                              // count back to 0
counter.redo();                              // count 1 again
const branch = counter.fork();
branch.dispatch('ADD', { amount: 9 });       // original stays at 1
const record = branch.export();
counter.import(record);                      // counter now mirrors branch
console.log(counter.trace().map(s => s.state.count)); // [0, 1, 10]
```

A complete browser version of this pattern lives in `touchcore/templates/starter-app/` and is exercised by the Node suite.

## Honesty boundary

This is a single-machine, in-memory runtime. There is no persistence of its own (apps serialize `export()` records wherever they like), no network sync, no multiplayer and no crash recovery beyond re-importing a saved record.
