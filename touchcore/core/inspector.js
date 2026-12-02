/** Live interaction trace: input received, action emitted, handler result, outcome. No DOM needed. */
export function createTrace(limit = 40) {
  const rows = [];
  const subscribers = new Set();
  let pendingInput = null;
  const push = row => { rows.push({ n: (rows.at(-1)?.n ?? 0) + 1, ...row }); if (rows.length > limit) rows.shift(); for (const fn of subscribers) fn(rows); };
  return {
    note(input) { pendingInput = String(input); },
    rows: () => rows.map(r => ({ ...r })),
    subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn); },
    clear() { rows.length = 0; for (const fn of subscribers) fn(rows); },
    take() { const i = pendingInput; pendingInput = null; return i; },
    push
  };
}
/** Wrap engine.dispatch in place so every real action is recorded. Returns an undo for the wrapper. */
export function instrument(engine, trace, label = 'app') {
  const original = engine.dispatch;
  engine.dispatch = (type, payload = {}) => {
    const input = trace.take() || 'control';
    const before = JSON.stringify(engine.getState());
    let ok;
    try { ok = original(type, payload); } catch (error) { trace.push({ input, action: type, handler: label + ' reducer', outcome: 'error: ' + error.message }); throw error; }
    const changed = ok && JSON.stringify(engine.getState()) !== before;
    trace.push({ input, action: type + ' ' + JSON.stringify(payload), handler: ok ? label + ' reducer ran' : 'validation refused it', outcome: !ok ? 'rejected' : changed ? 'state changed' : 'accepted, state unchanged' });
    return ok;
  };
  return () => { engine.dispatch = original; };
}
