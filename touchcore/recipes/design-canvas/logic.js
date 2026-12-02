import { createEngine } from '../../core/engine.js';
export const COLS = 12, ROWS = 6, COLORS = ['coral', 'amber', 'mint', 'sky', 'ink'];
export const initialState = { shapes: [] };
const TYPES = ['ADD_SHAPE', 'MOVE_SHAPE', 'RECOLOR', 'REMOVE_SHAPE'];
const id = s => typeof s === 'string' && s.length > 0 && s.length <= 10;
export const validate = (type, p) => TYPES.includes(type) && id(p.id)
  && (type !== 'ADD_SHAPE' || (['rect', 'circle'].includes(p.kind) && COLORS.includes(p.color) && Number.isInteger(p.x) && Number.isInteger(p.y)))
  && (type !== 'MOVE_SHAPE' || (Number.isInteger(p.dx) && Number.isInteger(p.dy) && Math.abs(p.dx) <= COLS && Math.abs(p.dy) <= ROWS))
  && (type !== 'RECOLOR' || COLORS.includes(p.color));
export function reducer(state, { type, payload: p }) {
  if (type === 'ADD_SHAPE') {
    if (p.x < 0 || p.y < 0 || p.x >= COLS || p.y >= ROWS) throw new Error('Outside the canvas.');
    if (state.shapes.length >= 30) throw new Error('At most 30 shapes.'); if (state.shapes.some(s => s.id === p.id)) throw new Error('Shape ' + p.id + ' exists.');
    state.shapes.push({ id: p.id, kind: p.kind, color: p.color, x: p.x, y: p.y }); return state;
  }
  const s = state.shapes.find(x => x.id === p.id); if (!s) throw new Error('No shape ' + p.id + '.');
  if (type === 'MOVE_SHAPE') { const x = s.x + p.dx, y = s.y + p.dy; if (x < 0 || y < 0 || x >= COLS || y >= ROWS) throw new Error('That would leave the canvas.'); s.x = x; s.y = y; }
  if (type === 'RECOLOR') s.color = p.color;
  if (type === 'REMOVE_SHAPE') state.shapes = state.shapes.filter(x => x.id !== p.id);
  return state;
}
export const makeEngine = () => createEngine({ initialState, reducer, validate, maxEvents: 300 });
