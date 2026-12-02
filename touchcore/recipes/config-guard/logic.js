import { createEngine } from '../../core/engine.js';
export const initialState = { settings: { sharing: 'link', retentionDays: 7, twoPersonReview: false, exportsEncrypted: false, logLevel: 'debug' } };
const CHOICES = { sharing: ['private', 'team', 'link'], logLevel: ['debug', 'info', 'warn'] };
export const validate = (type, p) => type === 'SET' && typeof p.key === 'string' && Object.hasOwn(initialState.settings, p.key) && 'value' in p
  && (CHOICES[p.key] ? CHOICES[p.key].includes(p.value) : p.key === 'retentionDays' ? Number.isInteger(p.value) && p.value >= 0 && p.value <= 3650 : typeof p.value === 'boolean');
export const reducer = (state, { payload: p }) => { state.settings[p.key] = p.value; return state; };
/** Deterministic, token-free checks. Each is plain code the team can read and edit. These are example rules, not a standard. */
export const RULES = [
  { id: 'sharing', label: 'Nothing is shared by open link', pass: s => s.sharing !== 'link', fix: { key: 'sharing', value: 'team' } },
  { id: 'retention', label: 'Logs are kept at least 30 days', pass: s => s.retentionDays >= 30, fix: { key: 'retentionDays', value: 90 } },
  { id: 'review', label: 'Changes need two people', pass: s => s.twoPersonReview, fix: { key: 'twoPersonReview', value: true } },
  { id: 'exports', label: 'Exports are encrypted', pass: s => s.exportsEncrypted, fix: { key: 'exportsEncrypted', value: true } },
  { id: 'logs', label: 'Debug logging is off', pass: s => s.logLevel !== 'debug', fix: { key: 'logLevel', value: 'info' } }
];
export const evaluate = state => RULES.map(r => ({ id: r.id, label: r.label, ok: !!r.pass(state.settings) }));
export const makeEngine = () => createEngine({ initialState, reducer, validate, maxEvents: 300 });
