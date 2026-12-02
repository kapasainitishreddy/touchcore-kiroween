import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { sha256, exportAudit, verifyAudit, chainHashes, GENESIS, genesisFor } from '../touchcore/recipes/shared/hashchain.js';
import * as A from '../touchcore/recipes/approval-ledger/logic.js';
import * as S from '../touchcore/recipes/spec-task-log/logic.js';
import * as D from '../touchcore/recipes/data-notebook/logic.js';
import * as F from '../touchcore/recipes/form-builder/logic.js';
import * as V from '../touchcore/recipes/design-canvas/logic.js';
import * as P from '../touchcore/recipes/study-planner/logic.js';
import * as G from '../touchcore/recipes/config-guard/logic.js';

test('sha256 matches node crypto on edge lengths and unicode', () => {
  for (const s of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(63), 'x'.repeat(64), 'x'.repeat(1000), 'héllo ☃ 漢字'])
    assert.equal(sha256(s), createHash('sha256').update(s).digest('hex'));
});
const ledger = () => {
  const e = A.makeEngine();
  e.dispatch('SUBMIT', { id: 'R1', title: 'Laptop', amount: 1800, actor: 'ana' });
  e.dispatch('SUBMIT', { id: 'R2', title: 'Offsite', amount: 9000, actor: 'ben' });
  e.dispatch('APPROVE', { id: 'R1', actor: 'cy' });
  e.dispatch('APPROVE', { id: 'R2', actor: 'cy' });
  e.dispatch('APPROVE', { id: 'R2', actor: 'dee' });
  return e;
};
test('approval rules: self-approval, duplicate approval, two approvers over the limit', () => {
  const e = ledger(); const st = e.getState();
  assert.equal(st.requests[0].status, 'approved'); assert.equal(st.requests[1].status, 'approved');
  const f = A.makeEngine(); f.dispatch('SUBMIT', { id: 'R1', title: 'x', amount: 9000, actor: 'ana' });
  assert.throws(() => f.dispatch('APPROVE', { id: 'R1', actor: 'ana' }), /own request/);
  f.dispatch('APPROVE', { id: 'R1', actor: 'cy' });
  assert.throws(() => f.dispatch('APPROVE', { id: 'R1', actor: 'cy' }), /already approved/);
  assert.equal(f.getState().requests[0].status, 'pending');
  assert.equal(f.dispatch('SUBMIT', { id: 'Z', title: 'bad', amount: -5, actor: 'a' }), false);
});
test('clean audit record verifies', () => {
  const r = exportAudit(ledger()); const v = verifyAudit(r, A.makeEngine);
  assert.equal(v.ok, true); assert.equal(v.brokenAt, null); assert.equal(r.chain.length, 5);
});
test('editing an amount is detected at that event', () => {
  const r = structuredClone(exportAudit(ledger())); r.events[0].payload.amount = 100;
  const v = verifyAudit(r, A.makeEngine); assert.equal(v.ok, false); assert.equal(v.brokenAt, 0);
});
test('editing and re-hashing hides the chain break but replay or state hash still fails', () => {
  const r = structuredClone(exportAudit(ledger())); r.events[1].payload.amount = 100; r.chain = chainHashes(r.events, r.initialState); r.head = r.chain.at(-1);
  const v = verifyAudit(r, A.makeEngine); assert.equal(v.ok, false);
  assert.equal(v.checks.find(c => c.name === 'Hash chain').ok, true);
  assert.equal(v.checks.some(c => (c.name === 'Replay' || c.name === 'Final state') && !c.ok), true);
});
test('deleting or reordering events is detected', () => {
  const del = structuredClone(exportAudit(ledger())); del.events.splice(2, 1);
  assert.equal(verifyAudit(del, A.makeEngine).ok, false);
  const ord = structuredClone(exportAudit(ledger())); [ord.events[3], ord.events[4]] = [ord.events[4], ord.events[3]];
  const v = verifyAudit(ord, A.makeEngine); assert.equal(v.ok, false); assert.equal(v.brokenAt, 3);
});
test('rule-breaking log fails replay even with a consistent chain', () => {
  const r = structuredClone(exportAudit(ledger())); r.events[2].payload.actor = 'ana'; r.chain = chainHashes(r.events, r.initialState); r.head = r.chain.at(-1);
  const v = verifyAudit(r, A.makeEngine); assert.equal(v.checks.find(c => c.name === 'Replay').ok, false);
});
test('malformed records are rejected', () => {
  assert.equal(verifyAudit(null, A.makeEngine).ok, false);
  assert.equal(verifyAudit({ schema: 'x' }, A.makeEngine).ok, false);
  assert.equal(chainHashes([]).length, 0); assert.equal(exportAudit(A.makeEngine()).head, genesisFor(A.initialState));
});
test('undo and redo keep the audit record consistent', () => {
  const e = ledger(); e.undo(); assert.equal(verifyAudit(exportAudit(e), A.makeEngine).ok, true); assert.equal(e.getState().requests[1].status, 'pending');
  e.redo(); assert.equal(e.getState().requests[1].status, 'approved');
});
test('spec task log: agent cannot accept, worker cannot accept own work, replay verifies', () => {
  const e = S.makeEngine();
  e.dispatch('ADD_TASK', { id: 'T1', title: 'Write requirements', actor: 'human' });
  e.dispatch('START', { id: 'T1', actor: 'agent' });
  e.dispatch('REQUEST_REVIEW', { id: 'T1', actor: 'agent', note: 'Draft ready' });
  assert.throws(() => e.dispatch('ACCEPT', { id: 'T1', actor: 'agent' }), /human/);
  e.dispatch('ACCEPT', { id: 'T1', actor: 'human' });
  assert.equal(e.getState().tasks[0].status, 'done');
  const h = S.makeEngine(); h.dispatch('ADD_TASK', { id: 'T2', title: 'x', actor: 'human' }); h.dispatch('START', { id: 'T2', actor: 'human' }); h.dispatch('REQUEST_REVIEW', { id: 'T2', actor: 'human' });
  assert.throws(() => h.dispatch('ACCEPT', { id: 'T2', actor: 'human' }), /own work/);
  const r = structuredClone(exportAudit(e)); assert.equal(verifyAudit(r, S.makeEngine).ok, true);
  r.events[1].payload.actor = 'human'; assert.equal(verifyAudit(r, S.makeEngine).ok, false);
  assert.equal(e.dispatch('START', { id: 'T1', actor: 'robot' }), false);
});
test('config guard: deterministic checks, fixes pass, bad values rejected, tamper caught', () => {
  const e = G.makeEngine(); const pass = () => G.evaluate(e.getState()).filter(c => c.ok).length;
  assert.equal(pass(), 0);
  for (const rule of G.RULES) e.dispatch('SET', rule.fix);
  assert.equal(pass(), G.RULES.length);
  assert.equal(e.dispatch('SET', { key: 'sharing', value: 'public' }), false);
  assert.equal(e.dispatch('SET', { key: 'nope', value: true }), false);
  assert.equal(e.dispatch('SET', { key: 'retentionDays', value: -1 }), false);
  const r = structuredClone(exportAudit(e)); assert.equal(verifyAudit(r, G.makeEngine).ok, true);
  r.events[1].payload.value = 1; assert.equal(verifyAudit(r, G.makeEngine).ok, false);
});
test('structure: exactly two designated apps; recipes live elsewhere; engine imported unchanged', () => {
  const root = new URL('../touchcore/', import.meta.url);
  const dirs = readdirSync(new URL('apps/', root)).filter(n => statSync(new URL('apps/' + n, root)).isDirectory()).sort();
  // Generated third apps are expected user output of `npm run create:app`, not extra
  // designated Skeleton Crew apps. Any other unexpected folder still fails.
  const isGenerated = d => existsSync(new URL(`apps/${d}/package.json`, root)) && /created by the TouchCore app generator/.test(readFileSync(new URL(`apps/${d}/README.md`, root), 'utf8'));
  const generated = dirs.filter(isGenerated);
  assert.deepEqual(dirs.filter(d => !generated.includes(d)), ['hero-trials', 'science-playground']);
  for (const d of generated) assert.match(readFileSync(new URL(`apps/${d}/app.js`, root), 'utf8'), /from '\.\.\/\.\.\/core\/engine\.js'/, d + ' must import the shared engine');
  assert.deepEqual(readdirSync(new URL('recipes/', root)).filter(n => statSync(new URL('recipes/' + n, root)).isDirectory()).sort(), ['approval-ledger', 'config-guard', 'data-notebook', 'design-canvas', 'form-builder', 'shared', 'spec-task-log', 'study-planner']);
  for (const f of ['approval-ledger', 'spec-task-log', 'config-guard', 'data-notebook', 'form-builder', 'design-canvas', 'study-planner']) assert.match(readFileSync(new URL('recipes/' + f + '/logic.js', root), 'utf8'), /from '\.\.\/\.\.\/core\/engine\.js'/);
  const code = ['shared/hashchain.js', 'approval-ledger/logic.js', 'spec-task-log/logic.js', 'config-guard/logic.js', 'data-notebook/logic.js', 'form-builder/logic.js', 'design-canvas/logic.js', 'study-planner/logic.js'].map(f => readFileSync(new URL('recipes/' + f, root), 'utf8')).join('\n');
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|WebSocket|Math\.random|Date\.now/);
  for (const d of readdirSync(new URL('recipes/', root)).filter(n => statSync(new URL('recipes/' + n, root)).isDirectory())) for (const f of readdirSync(new URL('recipes/' + d + '/', root)).filter(n => n.endsWith('.js'))) assert.doesNotMatch(readFileSync(new URL('recipes/' + d + '/' + f, root), 'utf8'), /fetch\(|XMLHttpRequest|WebSocket|sendBeacon/, d + '/' + f);
});

test('data notebook: steps clean the sample, are undoable, verify, and tampering is caught', () => {
  const e = D.makeEngine(); const n = () => e.getState().rows.length;
  assert.equal(n(), 7);
  for (const [t, c] of [['TRIM', 'all'], ['LOWERCASE', 'email'], ['TITLECASE', 'city'], ['TITLECASE', 'name'], ['DROP_EMPTY', 'all'], ['DEDUPE', 'all']]) assert.equal(e.dispatch(t, { column: c }), true);
  assert.equal(n(), 4);
  assert.deepEqual(e.getState().rows.map(r => r.city), ['Oslo', 'Seoul', 'Lisbon', 'Pune']);
  e.dispatch('FILL_EMPTY', { column: 'amount', value: '0' }); assert.equal(e.getState().rows[1].amount, '0');
  assert.equal(e.dispatch('FILL_EMPTY', { column: 'all', value: '0' }), false);
  assert.equal(e.dispatch('TRIM', { column: 'secret' }), false);
  e.undo(); assert.equal(e.getState().rows[1].amount, '');
  const r = structuredClone(exportAudit(e)); assert.equal(verifyAudit(r, D.makeEngine).ok, true);
  r.events[4].payload.column = 'name'; assert.equal(verifyAudit(r, D.makeEngine).ok, false);
  assert.equal(JSON.stringify(D.initialState.rows).includes('__proto__'), false);
});

test('review fixes: initial state is bound to the chain; a started task cannot be taken over', () => {
  const r = structuredClone(exportAudit(ledger())); r.initialState.requests.push({ id: 'X' });
  const v = verifyAudit(r, A.makeEngine); assert.equal(v.ok, false); assert.equal(v.brokenAt, 0);
  const e = S.makeEngine(); e.dispatch('ADD_TASK', { id: 'T1', title: 'x', actor: 'human' }); e.dispatch('START', { id: 'T1', actor: 'agent' });
  assert.throws(() => e.dispatch('START', { id: 'T1', actor: 'human' }), /todo/); assert.equal(e.getState().tasks[0].worker, 'agent');
  const z = exportAudit(A.makeEngine()); assert.equal(verifyAudit(z, A.makeEngine).ok, true);
  z.initialState = { requests: [{ id: 'free' }] }; assert.equal(verifyAudit(z, A.makeEngine).ok, false);
});

test('form builder: edits, ordering, limits, versions via export/import, tamper caught', () => {
  const e = F.makeEngine();
  e.dispatch('SET_TITLE', { title: 'Signup' }); e.dispatch('ADD_FIELD', { id: 'a', label: 'Name', kind: 'text' }); e.dispatch('ADD_FIELD', { id: 'b', label: 'Email', kind: 'email' });
  const v1 = e.export();
  e.dispatch('MOVE_FIELD', { id: 'b', dir: 'up' }); e.dispatch('TOGGLE_REQUIRED', { id: 'b' });
  assert.deepEqual(e.getState().fields.map(f => f.id), ['b', 'a']); assert.equal(e.getState().fields[0].required, true);
  e.import(v1); assert.deepEqual(e.getState().fields.map(f => f.id), ['a', 'b']);
  assert.throws(() => e.dispatch('MOVE_FIELD', { id: 'a', dir: 'up' }), /edge/); assert.throws(() => e.dispatch('ADD_FIELD', { id: 'a', label: 'x', kind: 'text' }), /exists/);
  assert.equal(e.dispatch('ADD_FIELD', { id: 'c', label: 'x', kind: 'date' }), false); assert.equal(e.dispatch('SET_TITLE', { title: '  ' }), false);
  const r = structuredClone(exportAudit(e)); assert.equal(verifyAudit(r, F.makeEngine).ok, true);
  r.events[1].payload.label = 'Edited'; assert.equal(verifyAudit(r, F.makeEngine).ok, false);
});
test('design canvas: bounds, branch restore, rules enforced on replay', () => {
  const e = V.makeEngine();
  e.dispatch('ADD_SHAPE', { id: 's1', kind: 'rect', color: 'coral', x: 0, y: 0 });
  assert.throws(() => e.dispatch('MOVE_SHAPE', { id: 's1', dx: -1, dy: 0 }), /leave/); assert.throws(() => e.dispatch('ADD_SHAPE', { id: 's2', kind: 'rect', color: 'sky', x: 99, y: 0 }), /Outside/);
  const branch = e.export(); e.dispatch('MOVE_SHAPE', { id: 's1', dx: 3, dy: 2 }); e.dispatch('RECOLOR', { id: 's1', color: 'mint' });
  assert.deepEqual([e.getState().shapes[0].x, e.getState().shapes[0].y, e.getState().shapes[0].color], [3, 2, 'mint']);
  e.import(branch); assert.deepEqual([e.getState().shapes[0].x, e.getState().shapes[0].color], [0, 'coral']);
  assert.equal(e.dispatch('RECOLOR', { id: 's1', color: 'pink' }), false);
  e.dispatch('MOVE_SHAPE', { id: 's1', dx: 2, dy: 0 });
  const r = structuredClone(exportAudit(e)); assert.equal(verifyAudit(r, V.makeEngine).ok, true);
  r.events[1].payload.dx = -5; r.chain = chainHashes(r.events, r.initialState); r.head = r.chain.at(-1);
  const v = verifyAudit(r, V.makeEngine); assert.equal(v.checks.find(c => c.name === 'Replay').ok, false);
});
test('study planner: progress, rules, replay verification', () => {
  const e = P.makeEngine();
  e.dispatch('PLAN', { id: 'S1', topic: 'Maths', minutes: 60 }); e.dispatch('PLAN', { id: 'S2', topic: 'Reading', minutes: 30 });
  e.dispatch('COMPLETE', { id: 'S1' }); assert.equal(P.doneMinutes(e.getState()), 60);
  assert.throws(() => e.dispatch('COMPLETE', { id: 'S1' }), /already done/); assert.throws(() => e.dispatch('RESCHEDULE', { id: 'S1', minutes: 90 }), /finished/);
  e.dispatch('RESCHEDULE', { id: 'S2', minutes: 45 }); assert.equal(e.getState().sessions[1].minutes, 45);
  assert.equal(e.dispatch('PLAN', { id: 'S3', topic: 'x', minutes: 2 }), false); assert.equal(e.dispatch('SET_GOAL', { goal: 5 }), false);
  e.undo(); assert.equal(e.getState().sessions[1].minutes, 30);
  const r = structuredClone(exportAudit(e)); assert.equal(verifyAudit(r, P.makeEngine).ok, true);
  r.events[2].payload.id = 'ghost'; assert.equal(verifyAudit(r, P.makeEngine).ok, false);
});
