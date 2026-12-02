import { makeEngine, COLUMNS } from './logic.js';
import { mountAudit, el } from '../shared/recipe-ui.js';
const engine = makeEngine();
const STEPS = [['Trim spaces', 'TRIM'], ['Lowercase', 'LOWERCASE'], ['Title case', 'TITLECASE'], ['Drop empty rows', 'DROP_EMPTY'], ['Remove duplicates', 'DEDUPE'], ['Fill empty', 'FILL_EMPTY']];
const ui = mountAudit({ engine, makeEngine, label: e => e.type.toLowerCase().replace('_', ' ') + ' · ' + e.payload.column + (e.payload.value !== undefined ? ' → ' + e.payload.value : ''),
  tamper: r => { r.events[0].payload.column = r.events[0].payload.column === 'all' ? 'name' : 'all'; return 'column in event #1 swapped'; },
  render: s => { const box = document.getElementById('view'); box.replaceChildren(); const t = el('table'); t.setAttribute('aria-label', 'Sample table, ' + s.rows.length + ' rows');
    const head = el('tr'); COLUMNS.forEach(c => head.append(Object.assign(el('th', '', c), { scope: 'col' }))); t.append(head);
    s.rows.forEach(r => { const tr = el('tr'); COLUMNS.forEach(c => { const td = el('td', '', r[c].trim() === '' && r[c] === '' ? '·' : r[c]); td.title = JSON.stringify(r[c]); tr.append(td); }); t.append(tr); });
    box.append(t, el('p', 'hint', s.rows.length + ' rows. Hover a cell to see its exact text, spaces included.')); } });
const host = document.getElementById('steps');
STEPS.forEach(([text, type]) => { const b = el('button', '', text); b.type = 'button'; b.onclick = () => { const column = document.getElementById('col').value; const payload = { column }; if (type === 'FILL_EMPTY') { if (column === 'all') return ui.say('Pick one column to fill.'); payload.value = document.getElementById('fill').value; } ui.act(type, payload); }; host.append(b); });
