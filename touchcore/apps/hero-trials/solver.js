import {moveHero} from './game.js';
/** Coach: breadth-first search over the REAL reducer from the current state. The hint is therefore always a legal,
 * shortest sequence to the gate for the rules as they are now. Nothing is stored or generated. */
const DIRS = ['up', 'down', 'left', 'right'];
const key = s => `${s.x},${s.y},${s.hearts},${s.energy},${s.guardian},${[...s.runestones].sort().join('|')},${(s.wraithIdx || []).join('.')}`;
const MOVES = [...DIRS.map(d => ({label: d, event: {type: 'MOVE', payload: {direction: d}}})), {label: 'SUMMON', event: {type: 'SUMMON', payload: {}}}, {label: 'FOCUS', event: {type: 'FOCUS', payload: {}}}];
export function shortestRoute(state, cap = 300000) {
  if (state.won || state.lost) return null;
  const queue = [[state, []]], seen = new Set([key(state)]);
  for (let i = 0; i < queue.length && seen.size < cap; i++) {
    const [s, path] = queue[i];
    for (const m of MOVES) {
      const n = moveHero(s, m.event);
      if (n === s || n.lost) continue;
      const k = key(n); if (seen.has(k)) continue; seen.add(k);
      const p = [...path, m.label];
      if (n.won) return p;
      queue.push([n, p]);
    }
  }
  return null;
}
const WORDS = {up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', SUMMON: 'Summon the guardian (it blocks the next trap)', FOCUS: 'Use Focus to regain energy'};
/** Plain-language hint: the next step, how many steps remain, and why summoning/focus matters when it is on the route. */
export function hintFor(state) {
  const route = shortestRoute(state);
  if (!route) return state.won || state.lost ? 'This crypt is finished.' : 'No winning route exists from here. Undo a few moves, or reset the crypt.';
  const next = WORDS[route[0]], uses = route.includes('SUMMON') ? ' This route needs the guardian before a trap.' : '';
  return `${next}. Shortest route from here: ${route.length} step${route.length === 1 ? '' : 's'}.${uses}`;
}
