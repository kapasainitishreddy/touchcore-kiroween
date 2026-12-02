import { makeEngine } from './logic.js';
import { mountAudit, el } from '../shared/recipe-ui.js';
const engine = makeEngine();
const actor = () => document.getElementById('actor').value;
const NEXT = { todo: [['Start', 'START']], doing: [['Request review', 'REQUEST_REVIEW']], review: [['Accept', 'ACCEPT'], ['Reopen', 'REOPEN']], done: [['Reopen', 'REOPEN']] };
const ui = mountAudit({ engine, makeEngine, label: e => e.payload.actor + ' · ' + e.type.toLowerCase().replace('_', ' ') + ' ' + e.payload.id,
  tamper: r => { const i = r.events.findIndex(e => e.payload.actor === 'agent'); const j = i < 0 ? 0 : i; r.events[j].payload.actor = 'human'; return 'event #' + (j + 1) + ' relabelled as a human action'; },
  render: s => { const box = document.getElementById('view'); box.replaceChildren(); if (!s.tasks.length) box.append(el('p', 'hint', 'No tasks yet. Add one.'));
    s.tasks.forEach(t => { const row = el('div', 'task'); row.dataset.status = t.status;
      row.append(el('b', 'id', t.id), el('span', 'ttl', t.title), el('span', 'st', t.status + (t.worker ? ' · worker: ' + t.worker : '')));
      NEXT[t.status].forEach(([text, type]) => { const b = el('button', '', text); b.type = 'button'; b.onclick = () => ui.act(type, { id: t.id, actor: actor() }); row.append(b); });
      row.append(el('span', 'trail', t.trail.join(' → '))); box.append(row); }); } });
document.getElementById('add').onclick = () => ui.act('ADD_TASK', { id: 'T' + (engine.getState().tasks.length + 1), title: document.getElementById('title').value.trim() || 'Untitled', actor: actor() });
