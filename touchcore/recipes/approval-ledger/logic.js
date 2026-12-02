import { createEngine } from '../../core/engine.js';
export const LIMIT = 5000;
export const initialState = { requests: [] };
const ACTIONS = ['SUBMIT', 'APPROVE', 'REJECT'];
export const validate = (type, p) => ACTIONS.includes(type) && typeof p.actor === 'string' && p.actor.length > 0 && p.actor.length < 40
  && (type !== 'SUBMIT' || (typeof p.id === 'string' && typeof p.title === 'string' && p.title.length < 80 && Number.isFinite(p.amount) && p.amount > 0 && p.amount < 1e7))
  && (type === 'SUBMIT' || typeof p.id === 'string');
export function reducer(state, { type, payload: p }) {
  const list = state.requests, find = id => list.find(r => r.id === id);
  if (type === 'SUBMIT') {
    if (find(p.id)) throw new Error('Request ' + p.id + ' already exists.');
    list.push({ id: p.id, title: p.title, amount: p.amount, submitter: p.actor, approvals: [], status: 'pending', needs: p.amount > LIMIT ? 2 : 1 });
    return state;
  }
  const r = find(p.id);
  if (!r) throw new Error('No request ' + p.id + '.');
  if (r.status !== 'pending') throw new Error(r.id + ' is already ' + r.status + '.');
  if (p.actor === r.submitter) throw new Error('Nobody approves or rejects their own request.');
  if (type === 'REJECT') { r.status = 'rejected'; return state; }
  if (r.approvals.includes(p.actor)) throw new Error(p.actor + ' already approved ' + r.id + '.');
  r.approvals.push(p.actor);
  if (r.approvals.length >= r.needs) r.status = 'approved';
  return state;
}
export const makeEngine = () => createEngine({ initialState, reducer, validate, maxEvents: 300 });
