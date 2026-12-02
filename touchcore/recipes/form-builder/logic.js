import { createEngine } from '../../core/engine.js';
export const KINDS = ['text', 'email', 'number', 'choice'];
export const initialState = { title: 'Untitled form', fields: [] };
const TYPES = ['SET_TITLE', 'ADD_FIELD', 'RENAME_FIELD', 'TOGGLE_REQUIRED', 'REMOVE_FIELD', 'MOVE_FIELD'];
const str = (s, n) => typeof s === 'string' && s.trim().length > 0 && s.length <= n;
export const validate = (type, p) => TYPES.includes(type)
  && (type !== 'SET_TITLE' || str(p.title, 60))
  && (type !== 'ADD_FIELD' || (str(p.id, 12) && str(p.label, 40) && KINDS.includes(p.kind)))
  && (type !== 'RENAME_FIELD' || (str(p.id, 12) && str(p.label, 40)))
  && (type !== 'MOVE_FIELD' || (str(p.id, 12) && (p.dir === 'up' || p.dir === 'down')))
  && (!['TOGGLE_REQUIRED', 'REMOVE_FIELD'].includes(type) || str(p.id, 12));
export function reducer(state, { type, payload: p }) {
  if (type === 'SET_TITLE') { state.title = p.title; return state; }
  if (type === 'ADD_FIELD') { if (state.fields.length >= 12) throw new Error('A form holds at most 12 fields.'); if (state.fields.some(f => f.id === p.id)) throw new Error('Field ' + p.id + ' exists.'); state.fields.push({ id: p.id, label: p.label, kind: p.kind, required: false }); return state; }
  const i = state.fields.findIndex(f => f.id === p.id);
  if (i < 0) throw new Error('No field ' + p.id + '.');
  if (type === 'RENAME_FIELD') state.fields[i].label = p.label;
  if (type === 'TOGGLE_REQUIRED') state.fields[i].required = !state.fields[i].required;
  if (type === 'REMOVE_FIELD') state.fields.splice(i, 1);
  if (type === 'MOVE_FIELD') { const j = p.dir === 'up' ? i - 1 : i + 1; if (j < 0 || j >= state.fields.length) throw new Error('Already at the edge.'); [state.fields[i], state.fields[j]] = [state.fields[j], state.fields[i]]; }
  return state;
}
export const makeEngine = () => createEngine({ initialState, reducer, validate, maxEvents: 300 });
