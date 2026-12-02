import { makeEngine } from './logic.js';
import { mountAudit, mountVersions, el } from '../shared/recipe-ui.js';
const engine = makeEngine(); let n = 0;
const ui = mountAudit({ engine, makeEngine, label: e => e.type.toLowerCase().replace('_', ' ') + ' ' + (e.payload.id || e.payload.title || ''),
  tamper: r => { r.events[0].payload = { ...r.events[0].payload, label: 'Edited label' }; return 'event #1 relabelled'; },
  render: s => { const box = document.getElementById('view'); box.replaceChildren(); const t = el('h3', 'ftitle', s.title); box.append(t);
    if (!s.fields.length) box.append(el('p', 'hint', 'No fields yet. Add one below.'));
    s.fields.forEach((f, i) => { const row = el('div', 'field'); const lab = el('label', '', f.label + (f.required ? ' *' : '')); lab.htmlFor = 'pv-' + f.id;
      const input = f.kind === 'choice' ? el('select') : el('input'); input.id = 'pv-' + f.id; if (f.kind === 'choice') ['Option A', 'Option B'].forEach(o => input.append(new Option(o, o))); else input.type = f.kind; input.disabled = true;
      const mk = (text, fn) => { const b = el('button', '', text); b.type = 'button'; b.onclick = fn; return b; };
      row.append(lab, input, mk('Up', () => ui.act('MOVE_FIELD', { id: f.id, dir: 'up' })), mk('Down', () => ui.act('MOVE_FIELD', { id: f.id, dir: 'down' })), mk(f.required ? 'Optional' : 'Required', () => ui.act('TOGGLE_REQUIRED', { id: f.id })), mk('Rename', () => { const v = prompt('New label', f.label); if (v) ui.act('RENAME_FIELD', { id: f.id, label: v.trim() }); }), mk('Remove', () => ui.act('REMOVE_FIELD', { id: f.id })));
      box.append(row); }); } });
mountVersions({ engine, host: document.getElementById('versions'), noun: 'version', say: ui.say });
document.getElementById('addf').onclick = () => { n = Date.now() % 100000; ui.act('ADD_FIELD', { id: 'f' + n, label: document.getElementById('flabel').value.trim(), kind: document.getElementById('fkind').value }); };
