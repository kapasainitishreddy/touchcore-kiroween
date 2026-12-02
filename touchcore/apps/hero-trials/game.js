import {LEVELS} from './levels.js';
const L0 = LEVELS[0];
export const W = L0.w, H = L0.h, walls = L0.walls, runes = L0.runes, traps = L0.traps, goal = L0.goal;
export {LEVELS};
export const fresh = (level, carry = {}) => {
  const L = LEVELS[level];
  return {x: L.start[0], y: L.start[1], hearts: carry.hearts ?? 3, energy: carry.energy ?? 2, runestones: [], guardian: 0, wraithIdx: (L.wraiths || []).map(w => w.start ?? 0), won: false, lost: false, moves: 0, level, campaignDone: false, message: L.hint};
};
/** Wraith tiles after a given move count: each patrol advances one loop step per hero MOVE. Fully deterministic, so replays and the solver see the same danger. */
export const wraithTiles = (L, idx) => (L.wraiths || []).map((w, i) => w.path[idx[i] % w.path.length]);
export const initial = fresh(0);
export function moveHero(state, event) {
  const s = structuredClone(state), {type, payload = {}} = event;
  const L = LEVELS[s.level ?? 0];
  if (type === 'NEXT') {
    if (!s.won || s.campaignDone || (s.level ?? 0) >= LEVELS.length - 1) return s;
    const next = fresh(s.level + 1, {hearts: 3, energy: Math.max(2, Math.min(4, s.energy + 1))});
    next.message = `Level ${s.level + 2}: ${LEVELS[s.level + 1].name}. ${LEVELS[s.level + 1].hint}`;
    return next;
  }
  if (s.won || s.lost) return s;
  if (type === 'MOVE') {
    const dirs = {up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0]}, pair = dirs[payload.direction];
    if (!pair) { s.message = 'Unknown direction.'; return s; }
    const nx = s.x + pair[0], ny = s.y + pair[1], id = `${nx},${ny}`;
    if (nx < 0 || ny < 0 || nx >= L.w || ny >= L.h || L.walls.includes(id)) { s.message = 'The ancient wall refuses to move.'; return s; }
    s.x = nx; s.y = ny; s.moves++;
    if (L.runes.includes(id) && !s.runestones.includes(id)) { s.runestones.push(id); s.energy = Math.min(4, s.energy + 1); s.message = 'Moon rune recovered. Your mana grows.'; }
    else if (L.traps.includes(id)) {
      if (s.guardian) { s.guardian = 0; s.message = 'Bonewright blocks the spectral trap!'; }
      else { s.hearts--; s.message = 'A shadow bites. Lose one heart.'; if (s.hearts <= 0) s.lost = true; }
    } else { s.message = 'You move one tile closer to the portal.'; }
    const wonNow = id === L.goal && s.runestones.length === L.runes.length;
    if (L.wraiths && L.wraiths.length) {
      s.wraithIdx = s.wraithIdx.map((w, i) => (w + 1) % L.wraiths[i].path.length);
      if (!wonNow && wraithTiles(L, s.wraithIdx).includes(`${s.x},${s.y}`)) {
        if (s.guardian) { s.guardian = 0; s.message = 'Bonewright blocks the patrolling wraith!'; }
        else { s.hearts--; s.message = 'A patrolling wraith strikes. Lose one heart.'; if (s.hearts <= 0) { s.lost = true; s.message = 'A patrolling wraith strikes. The trial ends in darkness.'; } }
      }
    }
    if (id === L.goal) {
      if (s.runestones.length === L.runes.length) {
        s.won = true;
        if (s.level >= LEVELS.length - 1) { s.campaignDone = true; s.message = 'The last wraith fades. The crypt releases you. Campaign complete!'; }
        else s.message = 'The gate opens! Continue to the next crypt.';
      } else if (!s.lost) s.message = `Collect all ${L.runes.length} runes to unlock the gate.`;
    }
  } else if (type === 'SUMMON') {
    if (s.guardian) { s.message = 'Bonewright already stands guard.'; return s; }
    if (s.energy < 1) { s.message = 'Not enough energy to raise a guardian.'; return s; }
    s.energy--; s.guardian = 1; s.message = 'Bonewright stands beside you. One trap will be blocked.';
  } else if (type === 'FOCUS') {
    if (s.energy >= 4) { s.message = 'Your soul energy is already full.'; return s; }
    s.energy = Math.min(4, s.energy + 1); s.message = 'You regain a little soul energy.'; }
  return s;
}
/** Event contract shared by the app, replay imports and generated regression tests. */
export function validateHeroEvent(type, payload) {
  return type === 'MOVE' ? ['up', 'down', 'left', 'right'].includes(payload.direction) : ['SUMMON', 'FOCUS', 'NEXT'].includes(type);
}
