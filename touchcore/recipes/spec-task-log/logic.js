import { createEngine } from '../../core/engine.js';
export const initialState = { tasks: [] };
export const ACTORS = ['human', 'agent'];
const TYPES = ['ADD_TASK', 'START', 'REQUEST_REVIEW', 'ACCEPT', 'REOPEN'];
export const validate = (type, p) => TYPES.includes(type) && ACTORS.includes(p.actor) && typeof p.id === 'string' && p.id.length < 24
  && (type !== 'ADD_TASK' || (typeof p.title === 'string' && p.title.length > 0 && p.title.length < 90))
  && (!('note' in p) || (typeof p.note === 'string' && p.note.length < 120));
export function reducer(state, { type, payload: p }) {
  const t = state.tasks.find(x => x.id === p.id);
  if (type === 'ADD_TASK') {
    if (t) throw new Error('Task ' + p.id + ' exists.');
    state.tasks.push({ id: p.id, title: p.title, status: 'todo', worker: null, note: '', trail: [p.actor + ' added'] }); return state;
  }
  if (!t) throw new Error('No task ' + p.id + '.');
  const mark = verb => t.trail.push(p.actor + ' ' + verb);
  if (type === 'START') { if (t.status !== 'todo') throw new Error('Only a todo task can start.'); t.status = 'doing'; t.worker = p.actor; mark('started'); }
  else if (type === 'REQUEST_REVIEW') { if (t.status !== 'doing') throw new Error('Only work in progress goes to review.'); t.status = 'review'; t.note = p.note || ''; mark('requested review'); }
  else if (type === 'ACCEPT') {
    if (t.status !== 'review') throw new Error('Nothing to accept yet.');
    if (p.actor !== 'human') throw new Error('Only a human can accept work.');
    if (t.worker === p.actor) throw new Error('A worker cannot accept their own work.');
    t.status = 'done'; mark('accepted');
  } else if (type === 'REOPEN') { if (t.status !== 'review' && t.status !== 'done') throw new Error('Nothing to reopen.'); t.status = 'doing'; mark('reopened'); }
  return state;
}
export const makeEngine = () => createEngine({ initialState, reducer, validate, maxEvents: 300 });
