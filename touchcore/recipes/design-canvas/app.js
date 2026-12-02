import { makeEngine, COLS, ROWS } from './logic.js';
import { mountAudit, mountVersions } from '../shared/recipe-ui.js';
const engine = makeEngine(); const NS = 'http://www.w3.org/2000/svg'; const C = 56; let count = 0;
const sel = document.getElementById('sel');
const ui = mountAudit({ engine, makeEngine, label: e => e.type.toLowerCase().replace('_', ' ') + ' ' + e.payload.id,
  tamper: r => { r.events[0].payload = { ...r.events[0].payload, x: (r.events[0].payload.x + 1) % COLS }; return 'event #1 moved one column'; },
  render: s => { const box = document.getElementById('view'); box.replaceChildren(); const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${COLS * C} ${ROWS * C}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Canvas with ' + s.shapes.length + ' shapes');
    for (let i = 1; i < COLS; i++) { const l = document.createElementNS(NS, 'line'); l.setAttribute('x1', i * C); l.setAttribute('x2', i * C); l.setAttribute('y2', ROWS * C); l.setAttribute('class', 'gl'); svg.append(l); }
    for (let j = 1; j < ROWS; j++) { const l = document.createElementNS(NS, 'line'); l.setAttribute('y1', j * C); l.setAttribute('y2', j * C); l.setAttribute('x2', COLS * C); l.setAttribute('class', 'gl'); svg.append(l); }
    s.shapes.forEach(p => { const g = document.createElementNS(NS, p.kind === 'rect' ? 'rect' : 'circle'); g.setAttribute('class', 'shape c-' + p.color + (sel.value === p.id ? ' picked' : ''));
      if (p.kind === 'rect') { g.setAttribute('x', p.x * C + 6); g.setAttribute('y', p.y * C + 6); g.setAttribute('width', C - 12); g.setAttribute('height', C - 12); } else { g.setAttribute('cx', p.x * C + C / 2); g.setAttribute('cy', p.y * C + C / 2); g.setAttribute('r', C / 2 - 6); }
      g.addEventListener('click', () => { sel.value = p.id; ui.say('Selected ' + p.id + '.'); }); svg.append(g); });
    box.append(svg); const keep = sel.value; sel.replaceChildren(); s.shapes.forEach(p => sel.append(new Option(p.id + ' ' + p.kind + ' ' + p.color, p.id))); if (s.shapes.some(p => p.id === keep)) sel.value = keep; } });
mountVersions({ engine, host: document.getElementById('versions'), noun: 'branch', say: ui.say });
document.getElementById('adds').onclick = () => { count = engine.getState().shapes.length + 1; ui.act('ADD_SHAPE', { id: 's' + count + (Date.now() % 1000), kind: document.getElementById('skind').value, color: document.getElementById('scolor').value, x: (count * 3) % COLS, y: (count * 2) % ROWS }); };
document.querySelectorAll('[data-mv]').forEach(b => { b.onclick = () => { if (!sel.value) return ui.say('Add or select a shape first.'); const [dx, dy] = b.dataset.mv.split(',').map(Number); ui.act('MOVE_SHAPE', { id: sel.value, dx, dy }); }; });
document.getElementById('recolor').onclick = () => { if (!sel.value) return ui.say('Add or select a shape first.'); ui.act('RECOLOR', { id: sel.value, color: document.getElementById('scolor').value }); };
document.getElementById('rmshape').onclick = () => { if (!sel.value) return ui.say('Add or select a shape first.'); ui.act('REMOVE_SHAPE', { id: sel.value }); };
