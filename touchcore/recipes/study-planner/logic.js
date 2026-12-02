import { createEngine } from '../../core/engine.js';
export const initialState = { goal: 120, sessions: [] };
const TYPES = ['PLAN', 'COMPLETE', 'RESCHEDULE', 'SET_GOAL'];
export const validate = (type, p) => TYPES.includes(type)
  && (type !== 'PLAN' || (typeof p.id === 'string' && p.id.length < 12 && typeof p.topic === 'string' && p.topic.trim().length > 0 && p.topic.length <= 40 && Number.isInteger(p.minutes) && p.minutes >= 5 && p.minutes <= 240))
  && (type !== 'RESCHEDULE' || (typeof p.id === 'string' && Number.isInteger(p.minutes) && p.minutes >= 5 && p.minutes <= 240))
  && (type !== 'COMPLETE' || typeof p.id === 'string')
  && (type !== 'SET_GOAL' || (Number.isInteger(p.goal) && p.goal >= 15 && p.goal <= 1440));
export function reducer(state, { type, payload: p }) {
  if (type === 'SET_GOAL') { state.goal = p.goal; return state; }
  if (type === 'PLAN') { if (state.sessions.length >= 20) throw new Error('At most 20 sessions.'); if (state.sessions.some(s => s.id === p.id)) throw new Error('Session ' + p.id + ' exists.'); state.sessions.push({ id: p.id, topic: p.topic, minutes: p.minutes, done: false }); return state; }
  const s = state.sessions.find(x => x.id === p.id); if (!s) throw new Error('No session ' + p.id + '.');
  if (type === 'COMPLETE') { if (s.done) throw new Error(s.id + ' is already done.'); s.done = true; }
  if (type === 'RESCHEDULE') { if (s.done) throw new Error('A finished session cannot be rescheduled.'); s.minutes = p.minutes; }
  return state;
}
export const doneMinutes = state => state.sessions.filter(s => s.done).reduce((a, s) => a + s.minutes, 0);
export const makeEngine = () => createEngine({ initialState, reducer, validate, maxEvents: 300 });
