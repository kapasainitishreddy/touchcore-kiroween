/** Small framework-independent interaction primitives; no network or billing semantics. */
export function createUndoHistory(limit = 8) {
  if (!Number.isInteger(limit) || limit < 1) throw new TypeError('Positive history limit required.');
  const entries = [];
  let sequence = 0;
  return {
    get size() { return entries.length; },
    get label() { return entries.at(-1)?.label || ''; },
    push(label, restore) {
      if (typeof restore !== 'function') throw new TypeError('Undo requires a restoration function.');
      const id = ++sequence;
      entries.push({id, label: String(label), restore});
      if (entries.length > limit) entries.shift();
      return id;
    },
    capture(label, state, restore) {
      const snapshot = structuredClone(state);
      return this.push(label, () => restore(structuredClone(snapshot)));
    },
    undo(id) {
      const entry = entries.at(-1);
      if (!entry || (id !== undefined && entry.id !== id)) return null;
      entry.restore();
      entries.pop();
      return entry.label;
    },
    clear() { entries.length = 0; }
  };
}
export function createSingleFlight() {
  const pending = new Map();
  return (key, task) => {
    if (pending.has(key)) return pending.get(key);
    const result = Promise.resolve().then(task);
    pending.set(key, result);
    const clear = () => { if (pending.get(key) === result) pending.delete(key); };
    result.then(clear, clear);
    return result;
  };
}
export function filterCommands(commands, query) {
  const terms = String(query).toLowerCase().trim().split(/\s+/).filter(Boolean);
  return commands.filter(command => terms.every(term => `${command.label} ${command.keywords || ''}`.toLowerCase().includes(term)));
}
export function inSafeTriangle(origin, point, rect, padding = 12) {
  const edge = origin.x <= rect.left ? rect.left : rect.right;
  const a = origin, b = {x: edge, y: rect.top - padding}, c = {x: edge, y: rect.bottom + padding};
  const sign = (p, q, r) => (p.x-r.x)*(q.y-r.y)-(q.x-r.x)*(p.y-r.y);
  if (Math.abs(sign(a,b,c)) < .01) return false;
  const values = [sign(point,a,b),sign(point,b,c),sign(point,c,a)];
  return !(values.some(v => v < 0) && values.some(v => v > 0));
}
export function shouldDismiss({dy, elapsed, cancelled = false}) {
  return !cancelled && (dy >= 110 || (dy >= 55 && dy / Math.max(elapsed,1) > .65));
}
export function isPublicAsset(value, method, scope, paths) {
  try {
    const url = new URL(value), base = new URL(scope);
    return method === 'GET' && url.origin === base.origin && !url.search && paths.some(path => new URL(path, base).href === url.href);
  } catch { return false; }
}
