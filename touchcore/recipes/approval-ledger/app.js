import { makeEngine } from './logic.js';
import { mountAudit, el } from '../shared/recipe-ui.js';
const engine = makeEngine(); let n = 0;
const ui = mountAudit({ engine, makeEngine, label: e => e.type + ' ' + (e.payload.id || '') + ' by ' + e.payload.actor, 
  tamper: r => { const i = r.events.findIndex(e => e.type === 'SUBMIT'); r.events[i].payload.amount = 1; return 'amount of event #' + (i + 1) + ' changed to 1'; },
  render: s => { const box = document.getElementById('view'); box.replaceChildren(); if (!s.requests.length) box.append(el('p', 'hint', 'No requests yet. Submit one.'));
    s.requests.forEach(r => { const row = el('div', 'req'); row.dataset.status = r.status;
      row.append(el('b', 'id', r.id), el('span', 'ttl', r.title), el('span', 'amt', '$' + r.amount.toLocaleString('en-US')), el('span', 'st', r.status + ' · ' + r.approvals.length + '/' + r.needs + ' approvals'));
      if (r.status === 'pending') { const a = el('button', '', 'Approve'), x = el('button', '', 'Reject'); a.type = x.type = 'button';
        a.onclick = () => ui.act('APPROVE', { id: r.id, actor: document.getElementById('who').value }); x.onclick = () => ui.act('REJECT', { id: r.id, actor: document.getElementById('who').value }); row.append(a, x); }
      box.append(row); }); } });
document.getElementById('submit').onclick = () => { n = engine.getState().requests.length + 1; ui.act('SUBMIT', { id: 'R' + n, title: document.getElementById('title').value.trim() || 'Untitled', amount: Number(document.getElementById('amount').value), actor: document.getElementById('who').value }); };
