/** Recipe helper: tamper-evident audit trail over a TouchCore event log. Pure, synchronous, no network, no model calls.
 *  Not a compliance product: it shows whether an exported log was edited and whether replaying it reaches the claimed state. */
const P = []; for (let n = 2; P.length < 64; n++) if (P.every(p => n % p)) P.push(n);
const frac = x => Math.floor((x - Math.floor(x)) * 4294967296) >>> 0;
const K = P.map(p => frac(Math.cbrt(p)));
const H0 = P.slice(0, 8).map(p => frac(Math.sqrt(p)));
const rotr = (x, n) => (x >>> n) | (x << (32 - n));
export function sha256(text) {
  const bytes = new TextEncoder().encode(text), l = bytes.length, pad = ((l + 9 + 63) >> 6) << 6, buf = new Uint8Array(pad);
  buf.set(bytes); buf[l] = 0x80;
  const dv = new DataView(buf.buffer); dv.setUint32(pad - 8, Math.floor(l * 8 / 4294967296)); dv.setUint32(pad - 4, (l * 8) >>> 0);
  const h = H0.slice(), w = new Uint32Array(64);
  for (let o = 0; o < pad; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => { h[i] = (h[i] + v) >>> 0; });
  }
  return h.map(v => v.toString(16).padStart(8, '0')).join('');
}
export const canonical = v => v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']'
  : '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
export const GENESIS = sha256('touchcore-audit-genesis');
/** The chain starts from a hash of the initial state, so editing the starting data breaks every link. */
export const genesisFor = initialState => sha256('touchcore-audit-genesis|' + canonical(initialState));
export function chainHashes(events, initialState = null) {
  let prev = initialState === null ? GENESIS : genesisFor(initialState);
  return events.map((e, i) => (prev = sha256(prev + '|' + i + '|' + canonical({ type: e.type, payload: e.payload }))));
}
/** Wrap an engine export with a hash chain and the hash of the state those events produce. */
export function exportAudit(engine) {
  const record = engine.export(), chain = chainHashes(record.events, record.initialState);
  return { schema: 'touchcore-audit-v1', initialState: record.initialState, events: record.events, chain, head: chain.at(-1) ?? genesisFor(record.initialState), finalStateHash: sha256(canonical(engine.getState())) };
}
/** Check an audit record. `makeEngine()` must return a fresh engine built from the same reducer. */
export function verifyAudit(record, makeEngine) {
  const checks = []; let brokenAt = null;
  const add = (name, ok, detail) => checks.push({ name, ok, detail });
  if (!record || record.schema !== 'touchcore-audit-v1' || !Array.isArray(record.events) || !Array.isArray(record.chain)) {
    add('Record format', false, 'Not a touchcore-audit-v1 record.'); return { ok: false, brokenAt, checks };
  }
  add('Record format', true, record.events.length + ' events');
  const fresh = chainHashes(record.events, record.initialState);
  const lenOk = fresh.length === record.chain.length;
  if (!lenOk) brokenAt = Math.min(fresh.length, record.chain.length);
  else brokenAt = fresh.findIndex((h, i) => h !== record.chain[i]);
  if (brokenAt === -1) brokenAt = null;
  add('Hash chain', brokenAt === null, brokenAt === null ? 'Every link matches.' : 'First mismatch at event #' + (brokenAt + 1) + '.');
  add('Head hash', record.head === (fresh.at(-1) ?? genesisFor(record.initialState)), 'Head ' + (record.head || '').slice(0, 12));
  let state = null;
  try {
    const engine = makeEngine(); engine.import({ schema: 'touchcore-events-v1', initialState: record.initialState, events: record.events });
    state = engine.getState(); add('Replay', true, 'Every event re-applied under the rules of the reducer supplied to the verifier.');
  } catch (error) { add('Replay', false, error.message); }
  if (state) add('Final state', sha256(canonical(state)) === record.finalStateHash, 'Replayed state compared with the recorded state hash.');
  return { ok: checks.every(c => c.ok), brokenAt, checks };
}
