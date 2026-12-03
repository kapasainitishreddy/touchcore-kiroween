import {undoable} from '../../../shared/product-ui/interactions.js';
import {attachReplayTools} from '../../core/toolbar.js';
import {createEngine} from '../../core/engine.js';
import {prefs} from '../../core/prefs.js';
import {trace} from '../../core/toolbar.js';
import {initial,reduceLab,signal,clamp,inverseSquareCheck,CHALLENGES,challengeTarget,explainResult,MODELS,modelOf,experimentOf,challengeOf,modelTarget,readingOf,rowCheck,CONTROL_EVENTS,validateLabEvent} from './lab.js';
import {$,download,escapeHtml} from '../../../shared/common.js';
import {createReplay} from '../../core/replay-migrations.js';
import {REGRESSION_APPS} from '../../core/regression-export.js';
import {registerCues,playCue,installAudioToggle} from '../../../shared/audio-cues.js';
registerCues({lock:'assets/audio/lock.ogg',measure:'assets/audio/measure.ogg',success:'assets/audio/success.ogg',miss:'assets/audio/miss.ogg',switch:'assets/audio/switch.ogg'});
installAudioToggle();
const engine=createEngine({initialState:initial,reducer:reduceLab,validate:validateLabEvent});
const mass=$('#mass'),dist=$('#distance'),orbit=$('#orbit'),probe=$('#probe');
function setFromPointer(e){const rect=orbit.getBoundingClientRect(),normalized=clamp((e.clientX-rect.left)/rect.width,0,1);engine.dispatch(modelOf(engine.getState?engine.getState():engine.state).b.event,{value:1+9*clamp((normalized-.20)/.7,0,1)});}
let activePointer = null;
probe.addEventListener('pointerdown', e => {
 if (prefs.get('tapMode')) { trace.note('drag blocked by tap mode'); return; }
 if (activePointer !== null || e.isPrimary === false || e.button !== 0) return;
 trace.note('drag');
 activePointer = e.pointerId;
 probe.setPointerCapture(e.pointerId);
});
probe.addEventListener('pointermove', e => {
 if (activePointer === e.pointerId && e.isPrimary !== false && e.buttons === 1) setFromPointer(e);
});
const endDrag = e => { if (activePointer === e.pointerId) activePointer = null; };
probe.addEventListener('pointerup', endDrag);
probe.addEventListener('pointercancel', endDrag);
probe.addEventListener('lostpointercapture', endDrag);
orbit.addEventListener('click', e => { if (e.target !== probe && e.isPrimary !== false && e.button === 0) { trace.note('tap on the track'); setFromPointer(e); } });
probe.addEventListener('keydown',e=>{trace.note('keyboard '+e.key);if(e.key==='ArrowLeft'||e.key==='ArrowDown'){e.preventDefault();engine.dispatch('NUDGE',{value:-.5});}else if(e.key==='ArrowRight'||e.key==='ArrowUp'){e.preventDefault();engine.dispatch('NUDGE',{value:.5});}});
mass.addEventListener('change',e=>{const m=modelOf(engine.getState?engine.getState():engine.state);engine.dispatch(m.a.event,{value:Number(e.target.value)});});
dist.addEventListener('change',e=>{const m=modelOf(engine.getState?engine.getState():engine.state);engine.dispatch(m.b.event,{value:Number(e.target.value)});});
$('#near').addEventListener('click',()=>{trace.note('tap on Nearer button');engine.dispatch('NUDGE',{value:-.5});});$('#far').addEventListener('click',()=>{trace.note('tap on Farther button');engine.dispatch('NUDGE',{value:.5});});
$('#record').addEventListener('click',()=>{const prevR=(engine.getState().results||[]).length,prevL=(engine.getState().log||[]).length;engine.dispatch('RECORD',{});const st=engine.getState();if((st.results||[]).length>prevR)playCue(st.results[st.results.length-1].close?'success':'miss');else if((st.log||[]).length>prevL)playCue('measure');});$('#challenge').addEventListener('change',e=>{$('#reason').value='';engine.dispatch('SET_CHALLENGE',{id:e.target.value});});$('#lock').addEventListener('click',()=>{const g=$('#guess').value;if(g!==''){engine.dispatch('PREDICT',{value:Number(g),reason:$('#reason').value});if(engine.getState().prediction)playCue('lock');}});$('#clearlog').addEventListener('click',()=>engine.dispatch('CLEAR_LOG',{}));
document.querySelectorAll('.exp-switch [data-experiment]').forEach(b=>b.addEventListener('click',()=>{const before=experimentOf(engine.getState());engine.dispatch('SET_EXPERIMENT',{id:b.dataset.experiment});if(experimentOf(engine.getState())!==before)playCue('switch');}));
$('#undo').addEventListener('click',()=>engine.undo());$('#reset').addEventListener('click',()=>{const previous=engine.export();undoable('Session reset',()=>engine.import(previous));engine.reset();});$('#export').addEventListener('click',()=>download('touchcore-science-replay.json',createReplay(engine,{app:'science-playground'})));
engine.subscribe((s,count)=>{const exp=experimentOf(s),m=MODELS[exp],av=s[m.a.key],bv=s[m.b.key],rd=readingOf(s);
 window.LAB_MODEL={pa:m.pa,pb:m.pb,aShort:m.a.short,bShort:m.b.short,readingName:m.readingName,bench:m.label};
 mass.value=av;dist.value=bv;$('#result').textContent=rd.toFixed(3);$('#distanceValue').textContent=bv.toFixed(1);$('#massValue').textContent=av.toFixed(1);$('#message').textContent=s.message;
 $('#panelTitle').textContent=m.title;$('#modelPill').textContent=m.pill;$('#star').textContent=m.icon;
 $('#kpiReading').textContent=m.readingName;$('#rulerLabel').textContent=('CURRENT '+m.readingName).toUpperCase();$('#kpiA').textContent=m.a.label;$('#kpiB').textContent=m.b.label;
 $('#massLabel').textContent=`${m.a.label} (relative units)`;$('#distLabel').textContent=`${m.b.label} (relative units)`;
 $('#learnHead').textContent=m.learn.heading;$('#learnBody').innerHTML=m.learn.body;
 orbit.setAttribute('aria-label',`Drag the probe horizontally to change ${m.b.label.toLowerCase()}`);probe.setAttribute('aria-label',m.b.label);
 document.querySelectorAll('.exp-switch [data-experiment]').forEach(b=>{const on=b.dataset.experiment===exp;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
 probe.style.left=(20+70*(bv-1)/9)+'%';probe.setAttribute('aria-valuenow',String(bv));$('#rulerFill').style.width=(100*Math.min(1,rd/2))+'%';$('#rulerFill').parentElement.setAttribute('aria-valuenow',String(+Math.min(2,Math.max(0,rd)).toFixed(3)));
 // Bench-specific scene: gravity keeps the orbit field; the pendulum shows a
 // pivot, string and bob; the spring shows a wall anchor, coil and mass. The
 // connector length follows the bench's second control so the depiction
 // matches the quantity being changed. Still a formula explorer, not a
 // real-time simulation.
 orbit.dataset.experiment=exp;
 probe.textContent=exp==='pendulum'?'\u25CF':exp==='spring'?'\u25A0':'\u2727';
 {const string=$('#string');
  if(exp==='gravity'){string.style.width='0';}
  else{const ob=orbit.getBoundingClientRect();
   if(ob.width>0){const px=(exp==='pendulum'?0.12:0.05)*ob.width,py=(exp==='pendulum'?0.12:0.50)*ob.height;
    const bx=(0.20+0.70*(bv-1)/9)*ob.width,by=0.50*ob.height;
    string.style.left=px+'px';string.style.top=py+'px';
    string.style.width=Math.hypot(bx-px,by-py)+'px';
    string.style.transform=`rotate(${Math.atan2(by-py,bx-px)}rad)`;}}}
 const ch=m.challenges,cur=challengeOf(s),sel=$('#challenge');
 if(sel.dataset.for!==exp){sel.innerHTML=Object.entries(ch).map(([id,c])=>`<option value="${id}">${c.label}</option>`).join('');sel.dataset.for=exp;}
 sel.value=cur;$('#predictQ').textContent=(ch[cur]||Object.values(ch)[0]).question;
 {const p=s.prediction,r=(s.results||[]).slice(-1)[0],st=$('#predictStatus');
 const cid=p?p.challenge:r&&r.challenge?r.challenge:cur,c=ch[cid]||ch[cur]||Object.values(ch)[0];
 const tg=modelTarget(s,cur),law=(exp==='gravity')?c.dm/(c.dd*c.dd):(c.fa**m.pa)*(c.fb**m.pb);
 $('#interpretation').hidden=!(p||r);$('#interpretation').textContent=`Challenge "${c.label}": in this model the relative reading would be multiplied by ${+law.toFixed(3)} (${m.lawText}).`;
 $('#lock').disabled=!tg;
 const move=p?exp==='gravity'?`${p.target!==s.distance?`distance to ${p.target.toFixed(1)}`:''}${p.target!==s.distance&&(p.targetMass??p.mass)!==s.mass?' and ':''}${(p.targetMass??p.mass)!==s.mass?`source mass to ${(p.targetMass??p.mass).toFixed(1)}`:''}`:`${p.target!==bv?`${m.b.label.toLowerCase()} to ${p.target.toFixed(1)}`:''}${p.target!==bv&&p.targetA!==av?' and ':''}${p.targetA!==av?`${m.a.label.toLowerCase()} to ${p.targetA.toFixed(1)}`:''}`:'';
 st.textContent=p&&(p.experiment||'gravity')!==exp?`This prediction was locked in the ${MODELS[p.experiment||'gravity'].label} experiment. Switch back to test it, or lock a new one here.`:p&&exp==='gravity'&&(p.challenge||'double')!=='mass'&&p.mass!==s.mass?`Mass changed after you locked. Your guess was for mass ${p.mass.toFixed(1)}. Set mass back to ${p.mass.toFixed(1)}, or lock a new prediction at the current mass.`:p&&exp!=='gravity'&&p.av!==av?`${m.a.label} changed after you locked. Your guess was for ${m.a.label.toLowerCase()} ${p.av.toFixed(1)}. Set it back, or lock a new prediction.`:p?`Locked: ${p.guess} for "${ch[p.challenge]?.label||c.label}" (started at ${exp==='gravity'?`mass ${p.mass.toFixed(1)}, distance ${p.from.toFixed(1)}`:`${m.a.label.toLowerCase()} ${p.av.toFixed(1)}, ${m.b.label.toLowerCase()} ${p.from.toFixed(1)}`}).${p.reason?` Your reasoning: ${p.reason}.`:''}${move?` Set the ${move}, then press Record measurement to test it.`:' Press Record measurement to test it.'}`:r?`Last test: you predicted ${r.guess}, the model read ${r.actual} (${r.errorPct===null?'n/a':r.errorPct+'% off'}${r.close?', within 10%':''}). This is a teaching model, not a field measurement.`:!tg?`"${ch[cur]?.label||c.label}" would leave the 1 to 10 scale or the 0.1 steps from here. Move the controls, or pick another challenge.`:'Type a number, lock it, then test it. The comparison and explanation appear after you test.';
 const ex=explainResult(r),box=$('#compare');box.hidden=!ex||!!p;
 if(ex&&!p){const fx=x=>'×'+(+x.toFixed(2));box.innerHTML=`<div class="eyebrow">LAST TEST · ${ex.label.toUpperCase()}</div><table class="lab-log"><thead><tr><th></th><th>${MODELS[ex.experiment||'gravity'].readingName}</th><th>vs start</th></tr></thead><tbody><tr><td>Start</td><td>${ex.base.toFixed(3)}</td><td>×1</td></tr><tr><td>Your prediction</td><td>${ex.guess}</td><td>${fx(ex.guessFactor)}</td></tr><tr><td>Model read</td><td>${ex.actual}</td><td>${fx(ex.actualFactor)}</td></tr></tbody></table>${ex.reason?`<p><strong>Your reasoning:</strong> ${escapeHtml(ex.reason)}</p>`:''}<p>${ex.notes.join(' ')}</p>`;}}
 const log=s.log||[];$('#logbody').innerHTML=log.map((r,i)=>{const re=r.experiment||'gravity',rm=MODELS[re],c=rowCheck(log[i-1],r),ra=r[rm.a.key],rb=r[rm.b.key],rr=r[rm.readingKey];
  return `<tr><td>${i+1}</td><td>${rm.label}</td><td>${ra.toFixed(1)}</td><td>${rb.toFixed(1)}</td><td>${rr.toFixed(3)}</td><td>${c?`×${c.actual.toFixed(2)} (law ×${c.expected.toFixed(2)}) ${c.ok?'✓':'✗'}`:'-'}</td></tr>`}).join('')||'<tr><td colspan="6">No measurements recorded yet.</td></tr>';
 $('#clearlog').disabled=!log.length;$('#history').innerHTML=engine.getEvents().slice(-14).reverse().map(e=>`<li>${e.type}${Number.isFinite(e.payload?.value)?': '+Number(e.payload.value).toFixed(1):''}${e.type==='SET_EXPERIMENT'?': '+e.payload.id:''}</li>`).join('')||'<li>No experiments yet.</li>';});

attachReplayTools(engine,{key:'touchcore.science-playground.events.v3',host:document.querySelector('aside'),scenario:{id:REGRESSION_APPS.science.appId,initialState:initial,reducer:reduceLab,validate:validateLabEvent},actions:[
  {label:'Nearer',event:{type:'NUDGE',payload:{value:-.5}}},
  {label:'Farther',event:{type:'NUDGE',payload:{value:.5}}}
]});
