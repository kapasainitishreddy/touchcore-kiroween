import { makeEngine, evaluate, RULES } from './logic.js';
import { mountAudit, el } from '../shared/recipe-ui.js';
const engine = makeEngine();
const CH = { sharing: ['private', 'team', 'link'], logLevel: ['debug', 'info', 'warn'] };
const ui = mountAudit({ engine, makeEngine, label: e => 'set ' + e.payload.key + ' = ' + e.payload.value,
  tamper: r => { r.events[0].payload.value = String(r.events[0].payload.value) + ' (edited)'; return 'value in event #1 altered'; },
  render: s => { const checks = evaluate(s), pass = checks.filter(c => c.ok).length, box = document.getElementById('view'); box.replaceChildren();
    const gauge = el('div', 'gauge'); gauge.style.setProperty('--p', pass / checks.length); gauge.dataset.full = String(pass === checks.length); gauge.append(el('b', '', pass + '/' + checks.length), el('span', '', 'checks passing')); box.append(gauge);
    const ul = el('ul', 'checks'); checks.forEach(c => { const li = el('li', c.ok ? 'ok' : 'bad'); li.append(el('b', '', c.ok ? 'Pass' : 'Fail'), el('span', '', ' ' + c.label)); ul.append(li); }); box.append(ul);
    const host = document.getElementById('settings'); if (host.dataset.ready) { for (const k of Object.keys(s.settings)) { const f = document.getElementById('f-' + k); if (f.type === 'checkbox') f.checked = s.settings[k]; else f.value = s.settings[k]; } return; }
    host.dataset.ready = '1';
    for (const k of Object.keys(s.settings)) { const w = el('div'); const l = el('label', '', k); l.htmlFor = 'f-' + k; let f;
      if (CH[k]) { f = el('select'); CH[k].forEach(o => f.append(new Option(o, o))); f.value = s.settings[k]; f.onchange = () => ui.act('SET', { key: k, value: f.value }); }
      else if (typeof s.settings[k] === 'boolean') { f = el('input'); f.type = 'checkbox'; f.checked = s.settings[k]; f.onchange = () => ui.act('SET', { key: k, value: f.checked }); }
      else { f = el('input'); f.type = 'number'; f.min = 0; f.max = 3650; f.value = s.settings[k]; f.onchange = () => ui.act('SET', { key: k, value: Number(f.value) }); }
      f.id = 'f-' + k; w.append(l, f); host.append(w); }
    const fix = el('button', '', 'Apply suggested fixes'); fix.type = 'button'; fix.onclick = () => RULES.forEach(r => { if (!r.pass(engine.getState().settings)) ui.act('SET', r.fix); }); host.append(fix); } });
