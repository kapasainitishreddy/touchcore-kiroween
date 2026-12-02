const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const objectTag = value => Object.prototype.toString.call(value);

/**
 * Structural equality for structured-cloneable state. JSON-like objects are
 * compared by key; built-ins that JSON would flatten (Date, Map, Set, RegExp,
 * binary views, wrappers) are compared by their actual value. The two WeakMaps
 * enforce a one-to-one object mapping, so cycles and aliasing are handled too.
 */
export function sameValue(a, b, seen = new WeakMap(), reverse = new WeakMap()) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (seen.get(a) === b) return true;
  if (seen.has(a) || reverse.has(b)) return false;
  seen.set(a, b);
  reverse.set(b, a);
  const tag = objectTag(a);
  if (tag !== objectTag(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((value, index) => sameValue(value, b[index], seen, reverse));
  }
  if (tag === '[object Date]') return Object.is(a.getTime(), b.getTime());
  if (tag === '[object RegExp]') return a.source === b.source && a.flags === b.flags && a.lastIndex === b.lastIndex;
  if (tag === '[object Map]') {
    if (a.size !== b.size) return false;
    const aEntries = [...a.entries()], bEntries = [...b.entries()];
    return aEntries.every(([key, value], index) => sameValue(key, bEntries[index][0], seen, reverse) && sameValue(value, bEntries[index][1], seen, reverse));
  }
  if (tag === '[object Set]') {
    if (a.size !== b.size) return false;
    const aValues = [...a.values()], bValues = [...b.values()];
    return aValues.every((value, index) => sameValue(value, bValues[index], seen, reverse));
  }
  if (tag === '[object ArrayBuffer]' || tag === '[object SharedArrayBuffer]') {
    const aBytes = new Uint8Array(a), bBytes = new Uint8Array(b);
    if (aBytes.length !== bBytes.length) return false;
    return aBytes.every((byte, index) => byte === bBytes[index]);
  }
  if (tag === '[object DataView]') {
    if (a.byteLength !== b.byteLength) return false;
    const aBytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), bBytes = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    return aBytes.every((byte, index) => byte === bBytes[index]);
  }
  if (tag === '[object Number]' || tag === '[object String]' || tag === '[object Boolean]' || tag === '[object BigInt]') {
    return Object.is(a.valueOf(), b.valueOf());
  }
  if (tag === '[object Error]') return a.name === b.name && a.message === b.message;
  if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(a)) {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index++) if (!Object.is(a[index], b[index])) return false;
    return true;
  }
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every(key => hasOwn(b, key) && sameValue(a[key], b[key], seen, reverse));
}