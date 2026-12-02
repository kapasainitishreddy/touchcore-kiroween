import { makeEngine, doneMinutes } from './logic.js';
import { mountAudit, el } from '../shared/recipe-ui.js';
const engine = makeEngine();
const ui = mountAudit({ engine, makeEngine, label: e => e.type.toLowerCase().replace('_', ' ') + ' ' + (e.payload.id || e.payload.goal),
  tamper: r => { const i = r.events.findIndex(e => e.type === 'COMPLETE'); const j = i < 0 ? 0 : i; r.events[j].payload = { ...r.events[j].payload, id: 'ghost' }; return 'event #' + (j + 1) + ' now points at a session that never existed'; },
  render: s => { const box = document.getElementById('view'); box.replaceChildren(); const d = doneMinutes(s); const bar = el('div', 'bar'); bar.style.setProperty('--p', Math.min(1, d / s.goal)); bar.append(el('b', '', d + ' / ' + s.goal + ' min'), el('span', '', Math.round(Math.min(1, d / s.goal) * 100) + '% of today\'s goal')); box.append(bar);
    if (!s.sessions.length) box.append(el('p', 'hint', 'No sessions planned yet.'));
    s.sessions.forEach(x => { const row = el('div', 'session'); row.dataset.done = String(x.done); row.append(el('span', 'tick', x.done ? 'Done' : 'Planned'), el('span', 'ttl', x.topic), el('span', 'min', x.minutes + ' min'));
      if (!x.done) { const c = el('button', '', 'Complete'), m = el('button', '', '+15 min'); c.type = m.type = 'button'; c.onclick = () => ui.act('COMPLETE', { id: x.id }); m.onclick = () => ui.act('RESCHEDULE', { id: x.id, minutes: Math.min(240, x.minutes + 15) }); row.append(c, m); } box.append(row); }); } });
document.getElementById('plan').onclick = () => ui.act('PLAN', { id: 'S' + (engine.getState().sessions.length + 1), topic: document.getElementById('topic').value.trim(), minutes: Number(document.getElementById('mins').value) });
document.getElementById('setgoal').onclick = () => ui.act('SET_GOAL', { goal: Number(document.getElementById('goal').value) });
