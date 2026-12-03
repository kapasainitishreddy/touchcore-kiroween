import {undoable} from '../../../shared/product-ui/interactions.js';
import {attachReplayTools} from '../../core/toolbar.js';
import {createEngine,bindDirections} from '../../core/engine.js';
import {prefs} from '../../core/prefs.js';
import {trace} from '../../core/toolbar.js';
import {initial,moveHero,LEVELS,wraithTiles,validateHeroEvent} from './game.js';
import {computeEpilogue} from './epilogue.js';
import {hintFor} from './solver.js';
import {$,download} from '../../../shared/common.js';
import {createReplay} from '../../core/replay-migrations.js';
import {REGRESSION_APPS} from '../../core/regression-export.js';
import {registerCues,playCue,installAudioToggle} from '../../../shared/audio-cues.js';
const engine=createEngine({initialState:initial,reducer:moveHero,validate:validateHeroEvent});
registerCues({step:'assets/audio/step.ogg',rune:'assets/audio/rune.ogg',hurt:'assets/audio/hurt.ogg',block:'assets/audio/block.ogg',summon:'assets/audio/summon.ogg',focus:'assets/audio/focus.ogg',victory:'assets/audio/victory.ogg',defeat:'assets/audio/defeat.ogg',gate:'assets/audio/gate.ogg'});
installAudioToggle();
const cueFor=(type,prev,next)=>{
 if(next.won&&!prev.won)return 'victory';
 if(next.lost&&!prev.lost)return 'defeat';
 if((next.level??0)!==(prev.level??0))return 'gate';
 if(next.hearts<prev.hearts)return 'hurt';
 if(prev.guardian===1&&next.guardian===0)return 'block';
 if(next.guardian>prev.guardian)return 'summon';
 if(next.runestones.length>prev.runestones.length)return 'rune';
 if(type==='FOCUS'&&next.energy>prev.energy)return 'focus';
 if(type==='MOVE'&&(next.x!==prev.x||next.y!==prev.y))return 'step';
 return null;
};
const cueDispatch=(type,payload={})=>{const prev=engine.getState();if(!engine.dispatch(type,payload))return false;const cue=cueFor(type,prev,engine.getState());if(cue)playCue(cue);return true;};
const move=direction=>cueDispatch('MOVE',{direction});
const board=$('#board');bindDirections(board,move,{swipe:()=>!prefs.get('tapMode'),onInput:i=>trace.note(i)});
document.querySelectorAll('[data-move]').forEach(b=>b.addEventListener('click',()=>{trace.note('tap on '+b.dataset.move+' button');move(b.dataset.move);}));
$('#summon').addEventListener('click',()=>cueDispatch('SUMMON'));
$('#focus').addEventListener('click',()=>cueDispatch('FOCUS'));
$('#hint').addEventListener('click',()=>{let p=$('#hintText');if(!p){p=document.createElement('p');p.id='hintText';p.className='muted';p.setAttribute('role','status');$('#message').insertAdjacentElement('afterend',p);}const hint=hintFor(engine.getState());p.textContent='Coach: '+hint;
  document.querySelectorAll('.hint-active').forEach(b=>b.classList.remove('hint-active'));
  const word=(hint.match(/^Move\s+(\w+)/i)||[])[1];
  const target=word?document.querySelector('[data-move="'+word.toLowerCase()+'"]'):/^Summon/i.test(hint)?$('#summon'):/^Use Focus/i.test(hint)?$('#focus'):null;
  if(target)target.classList.add('hint-active');});
$('#next').addEventListener('click',()=>cueDispatch('NEXT'));
$('#undo').addEventListener('click',()=>engine.undo());$('#reset').addEventListener('click',()=>{const previous=engine.export();undoable('Session reset',()=>engine.import(previous));engine.reset();});
$('#export').addEventListener('click',()=>download('touchcore-hero-trials-replay.json',createReplay(engine,{app:'hero-trials'})));
engine.subscribe((s,count)=>{
 const L=LEVELS[s.level??0],{w:W,h:H,walls,runes,traps,goal}=L,wt=wraithTiles(L,s.wraithIdx||[]);board.style.gridTemplateColumns=`repeat(${W},1fr)`;board.setAttribute('aria-label',`${W} by ${H} crypt puzzle grid`);
 const tiles=[];for(let y=0;y<H;y++)for(let x=0;x<W;x++){const id=`${x},${y}`,isHero=s.x===x&&s.y===y,type=walls.includes(id)?'wall':id===goal?'portal':runes.includes(id)&&!s.runestones.includes(id)?'rune':traps.includes(id)?'trap':wt.includes(id)?'wraith':'';
 const icon=isHero?s.guardian?'☠':'♜':type==='wall'?'▦':type==='rune'?'✧':type==='trap'?'◈':type==='portal'?'◉':type==='wraith'?'♟':'·';tiles.push(`<div class="cell ${type} ${isHero?'hero':''}" role="img" aria-label="Row ${y+1}, column ${x+1}: ${isHero?'hero, ':''}${type||'floor'}">${icon}</div>`);}
 board.innerHTML=tiles.join('');$('#hearts').textContent='♥'.repeat(s.hearts)+'♡'.repeat(3-s.hearts);$('#runes').textContent=`${s.runestones.length} / ${runes.length} runes`;$('#level').textContent=`Crypt ${(s.level??0)+1} of ${LEVELS.length}`;$('#levelName').textContent=L.name+'.';$('#next').hidden=!(s.won&&!s.campaignDone);$('#energy').textContent=`${s.energy} energy`;$('#message').textContent=s.message;$('#status').textContent=s.won?(s.campaignDone?'CAMPAIGN COMPLETE':'VICTORY'):s.lost?'DEFEAT':'IN PROGRESS';$('#hint').disabled=s.won||s.lost;{const ht=$('#hintText');if(ht)ht.textContent='';document.querySelectorAll('.hint-active').forEach(b=>b.classList.remove('hint-active'));}$('#summon').disabled=s.energy<1||s.won||s.lost;$('#focus').disabled=s.won||s.lost;$('#undo').disabled=count===0;$('#history').innerHTML=engine.getEvents().slice(-15).reverse().map((ev,i)=>`<li>${ev.type}${ev.payload.direction?' · '+ev.payload.direction:''}</li>`).join('')||'<li>No actions yet. Try a swipe.</li>';
 const epiloguePanel=$('#epilogue');
 if(epiloguePanel){const epilogue=s.campaignDone?computeEpilogue(engine.getEvents(),LEVELS):null;
 if(epilogue){const cryptRecaps=epilogue.cryptStats.map(c=>`<div class="crypt-recap"><strong>${c.cryptName}</strong>: ${c.movesUsed} moves${c.guardiansUsed?`, ${c.guardiansUsed} guardian${c.guardiansUsed===1?'':'s'}`:''}${c.focusUsed?`, ${c.focusUsed} focus`:''}</div>`).join('');
 epiloguePanel.innerHTML=`<div class="between"><h2 class="display" style="margin:0">EPILOGUE</h2></div><p class="epilogue-text">${epilogue.epilogueText}</p><h3 class="eyebrow">Campaign statistics</h3><div class="stats-grid"><div class="stat"><strong>${epilogue.cumStats.totalMoves}</strong><span>Total moves</span></div><div class="stat"><strong>${epilogue.cumStats.heartsLostToTraps}</strong><span>Hearts lost to traps</span></div><div class="stat"><strong>${epilogue.cumStats.heartsLostToWraiths}</strong><span>Hearts lost to wraiths</span></div><div class="stat"><strong>${epilogue.cumStats.guardiansRaised}</strong><span>Guardians raised</span></div><div class="stat"><strong>${epilogue.cumStats.focusUses}</strong><span>Focus uses</span></div></div><h3 class="eyebrow">Per-crypt summary</h3><div class="crypt-recaps">${cryptRecaps}</div>`;
 epiloguePanel.hidden=false;}else{epiloguePanel.hidden=true;}}
});

attachReplayTools(engine,{key:'touchcore.hero-trials.events.v2',host:document.querySelector('aside'),scenario:{id:REGRESSION_APPS.hero.appId,initialState:initial,reducer:moveHero,validate:validateHeroEvent},actions:[
  {label:'Move up',event:{type:'MOVE',payload:{direction:'up'}}},
  {label:'Move down',event:{type:'MOVE',payload:{direction:'down'}}},
  {label:'Move left',event:{type:'MOVE',payload:{direction:'left'}}},
  {label:'Move right',event:{type:'MOVE',payload:{direction:'right'}}}
]});
