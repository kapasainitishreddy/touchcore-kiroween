import { createEngine } from '../../core/engine.js';
/** Synthetic sample rows made up for this example. */
export const initialState = { rows: [
  { name: ' Mara Lind ', email: 'MARA@EXAMPLE.TEST', city: 'oslo', amount: '120' },
  { name: 'Joon Park', email: 'joon@example.test ', city: 'Seoul', amount: '' },
  { name: 'Mara Lind', email: 'mara@example.test', city: 'Oslo', amount: '120' },
  { name: '  ', email: '', city: '', amount: '' },
  { name: 'Ines Moura', email: 'INES@example.test', city: ' lisbon', amount: '75' },
  { name: 'Joon Park', email: 'joon@example.test', city: 'seoul ', amount: '' },
  { name: 'Tavi Rao', email: 'tavi@example.test', city: 'Pune', amount: '40' } ] };
export const COLUMNS = ['name', 'email', 'city', 'amount'];
const STEPS = ['TRIM', 'LOWERCASE', 'TITLECASE', 'DROP_EMPTY', 'DEDUPE', 'FILL_EMPTY'];
export const validate = (type, p) => STEPS.includes(type) && (p.column === 'all' || COLUMNS.includes(p.column))
  && (type !== 'FILL_EMPTY' || (p.column !== 'all' && typeof p.value === 'string' && p.value.length < 20));
const cols = p => p.column === 'all' ? COLUMNS : [p.column];
const title = s => s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
export function reducer(state, { type, payload: p }) {
  const C = cols(p), before = state.rows.length;
  if (type === 'TRIM') state.rows.forEach(r => C.forEach(c => { r[c] = r[c].trim(); }));
  if (type === 'LOWERCASE') state.rows.forEach(r => C.forEach(c => { r[c] = r[c].toLowerCase(); }));
  if (type === 'TITLECASE') state.rows.forEach(r => C.forEach(c => { r[c] = title(r[c]); }));
  if (type === 'FILL_EMPTY') state.rows.forEach(r => { if (r[p.column].trim() === '') r[p.column] = p.value; });
  if (type === 'DROP_EMPTY') state.rows = state.rows.filter(r => !C.every(c => r[c].trim() === ''));
  if (type === 'DEDUPE') { const seen = new Set(); state.rows = state.rows.filter(r => { const k = JSON.stringify(C.map(c => r[c])); if (seen.has(k)) return false; seen.add(k); return true; }); }
  return state;
}
export const makeEngine = () => createEngine({ initialState, reducer, validate, maxEvents: 300 });
