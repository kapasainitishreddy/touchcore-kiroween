/** Gesture-gated, mutable sound cues for CC0 audio (Kenney packs, see ATTRIBUTION.md).
 *  No autoplay: the AudioContext is created lazily and resumed only from real user gestures.
 *  Everything fails silent: missing files, missing APIs or a blocked context are no-ops. */
const cues = Object.create(null);
const buffers = new Map();
const loading = new Map();
let ctx = null;
let muted = false;
try { muted = globalThis.localStorage?.getItem('syrava.audio.muted') === '1'; } catch { muted = false; }

export function registerCues(map) { for (const [name, url] of Object.entries(map || {})) cues[name] = url; }
export function cueRegistry() { return { ...cues }; }
export function isMuted() { return muted; }
export function setMuted(value) {
  muted = !!value;
  try { globalThis.localStorage?.setItem('syrava.audio.muted', muted ? '1' : '0'); } catch { /* storage optional */ }
}

function ensureContext() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) { try { ctx = new Ctor(); } catch { ctx = null; } }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Call from any trusted gesture so the context is running before the first cue. */
export function unlockAudio() { ensureContext(); }

async function load(name) {
  if (buffers.has(name)) return buffers.get(name);
  if (loading.has(name)) return loading.get(name);
  const task = (async () => {
    const response = await fetch(cues[name]);
    if (!response.ok) throw new Error('cue fetch failed');
    const data = await response.arrayBuffer();
    const buffer = await ctx.decodeAudioData(data);
    buffers.set(name, buffer);
    loading.delete(name);
    return buffer;
  })();
  loading.set(name, task);
  try { return await task; } catch { loading.delete(name); return null; }
}

export async function playCue(name) {
  if (muted || !cues[name]) return false;
  const context = ensureContext();
  if (!context) return false;
  if (context.state !== 'running') {
    const gestured = typeof navigator === 'undefined' || !navigator.userActivation || navigator.userActivation.hasBeenActive;
    if (!gestured) return false;
    try { await context.resume(); } catch { /* stay silent */ }
    if (context.state !== 'running') return false;
  }
  try {
    const buffer = await load(name);
    if (!buffer || muted) return false;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start();
    return true;
  } catch { return false; }
}

/** Append a Sound on/off button to the app topbar nav. Idempotent. */
export function installAudioToggle() {
  if (typeof document === 'undefined') return null;
  const existing = document.querySelector('.audio-cue-toggle');
  if (existing) return existing;
  const nav = document.querySelector('.product-nav') || document.querySelector('.topbar nav');
  if (!nav) return null;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'audio-cue-toggle';
  const paint = () => {
    button.textContent = muted ? 'Sound off' : 'Sound on';
    button.setAttribute('aria-pressed', muted ? 'false' : 'true');
  };
  button.addEventListener('click', () => { setMuted(!muted); if (!muted) unlockAudio(); paint(); });
  paint();
  nav.appendChild(button);
  return button;
}

/* Warm the context on the first gesture anywhere; cues themselves stay opt-in per event. */
if (typeof window !== 'undefined') {
  const arm = () => { ensureContext(); };
  window.addEventListener('pointerdown', arm, { passive: true });
  window.addEventListener('keydown', arm);
}
