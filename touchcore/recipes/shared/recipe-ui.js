import { exportAudit, verifyAudit, chainHashes } from './hashchain.js';
const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
/** Wires the shared audit panel: log, undo/redo/reset, verify, simulated tamper, export/import. All text goes through textContent. */
export function mountAudit({ engine, makeEngine, label, tamper, render }) {
  const say = text => { $('msg').textContent = text; };
  const draw = () => {
    const events = engine.getEvents(), chain = chainHashes(events), list = $('log'); list.replaceChildren();
    if (!events.length) list.append(el('li', 'empty', 'No actions yet.'));
    events.forEach((e, i) => { const li = el('li'); li.append(el('span', 'n', String(i + 1).padStart(2, '0')), el('span', 'what', label(e)), el('code', 'hash', chain[i].slice(0, 10))); list.append(li); });
    $('head').textContent = chain.length ? chain.at(-1).slice(0, 16) : 'genesis';
    $('undo').disabled = !events.length; $('redo').disabled = !engine.canRedo(); $('tamperBtn').disabled = !events.length;
    render(engine.getState());
  };
  const showVerify = (result, intro) => {
    const out = $('verifyOut'); out.replaceChildren(); out.dataset.state = result.ok ? 'ok' : 'bad';
    out.append(el('p', 'verdict', intro + (result.ok ? ' Verified: nothing was changed.' : ' Verification failed.')));
    const ul = el('ul'); result.checks.forEach((c, i) => { const li = el('li', c.ok ? 'ok' : 'bad'); li.style.setProperty('--i', i); li.append(el('b', '', (c.ok ? 'Pass ' : 'Fail ') + c.name), el('span', '', ' ' + c.detail)); ul.append(li); });
    out.append(ul);
  };
  const act = (type, payload) => { try { if (!engine.dispatch(type, payload)) say('That action was rejected as invalid.'); else say(''); } catch (error) { say(error.message); } };
  $('undo').onclick = () => engine.undo(); $('redo').onclick = () => engine.redo();
  $('reset').onclick = () => { engine.reset(); $('verifyOut').replaceChildren(); say('Cleared.'); };
  $('verifyBtn').onclick = () => showVerify(verifyAudit(exportAudit(engine), makeEngine), 'Replay check.');
  $('tamperBtn').onclick = () => { const r = structuredClone(exportAudit(engine)); const note = tamper(r); showVerify(verifyAudit(r, makeEngine), 'Edited copy of the log (' + note + '). Your live data is untouched.'); };
  $('export').onclick = () => { const url = URL.createObjectURL(new Blob([JSON.stringify(exportAudit(engine), null, 2)], { type: 'application/json' })); const a = el('a'); a.href = url; a.download = 'audit-trail.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  $('import').onchange = async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (!f || f.size > 500000) return say('Choose a log file under 500 KB.'); try { const r = JSON.parse(await f.text()); const v = verifyAudit(r, makeEngine); showVerify(v, 'Imported log.'); if (v.ok) engine.import({ schema: 'touchcore-events-v1', initialState: r.initialState, events: r.events }); } catch (error) { say('Import rejected: ' + error.message); } };
  engine.subscribe(draw);
  return { act, say };
}
/** Named versions or branches kept in memory for this page: save the current event log, restore it later. */
export function mountVersions({ engine, host, noun = 'version', say }) {
  const saved = []; const bar = el('div'); const list = el('ul', 'versions'); const save = el('button', '', 'Save ' + noun); save.type = 'button';
  host.append(bar, list); bar.append(save);
  const draw = () => { list.replaceChildren(); saved.forEach((v, i) => { const li = el('li'); const b = el('button', '', 'Restore'); b.type = 'button'; b.onclick = () => { engine.import(v.record); say('Restored ' + v.name + '.'); };
    li.append(el('span', '', v.name + ' · ' + v.record.events.length + ' actions'), b); list.append(li); }); };
  save.onclick = () => { if (saved.length >= 8) return say('At most 8 ' + noun + 's.'); saved.push({ name: noun[0].toUpperCase() + noun.slice(1) + ' ' + (saved.length + 1), record: engine.export() }); draw(); say('Saved ' + saved.at(-1).name + '.'); };
  return { count: () => saved.length };
}
