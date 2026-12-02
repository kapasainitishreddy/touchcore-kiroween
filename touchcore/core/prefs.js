/** Shared interaction preferences. One store, read by every app that imports the core. */
const KEY = 'touchcore.prefs.v1';
const DEFAULTS = Object.freeze({ tapMode: false });
export function createPrefs(storage) {
  const subscribers = new Set();
  let values = { ...DEFAULTS };
  try {
    const saved = JSON.parse(storage?.getItem(KEY) || 'null');
    if (saved && typeof saved === 'object') for (const k of Object.keys(DEFAULTS)) if (typeof saved[k] === typeof DEFAULTS[k]) values[k] = saved[k];
  } catch { /* unreadable storage: keep defaults */ }
  return {
    get: name => values[name],
    set(name, value) {
      if (!(name in DEFAULTS) || typeof value !== typeof DEFAULTS[name]) throw new TypeError('Unknown preference: ' + name);
      if (values[name] === value) return false;
      values = { ...values, [name]: value };
      try { storage?.setItem(KEY, JSON.stringify(values)); } catch { /* storage unavailable: preference lasts for this page */ }
      for (const fn of subscribers) fn(name, value);
      return true;
    },
    subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn); }
  };
}
export const prefs = createPrefs(typeof localStorage === 'undefined' ? null : localStorage);
