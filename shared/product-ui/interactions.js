import {createSpring} from './vendor/glisse/spring.js';
import {createUndoHistory, createSingleFlight, filterCommands, inSafeTriangle, shouldDismiss} from './state.js';

const history = createUndoHistory();
const runOnce = createSingleFlight();
const animations = new WeakMap();
let toastRegion;
const typing = target => target instanceof Element && !!target.closest('input,textarea,select,[contenteditable="true"]');
export const reducedMotion = () => document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function animate(element, frames, duration = 220) {
  animations.get(element)?.cancel();
  if (reducedMotion() || !element.animate) return null;
  const effect = element.animate(frames, {duration, easing:'cubic-bezier(.22,.8,.3,1)'});
  animations.set(element,effect);
  effect.finished.catch(() => {});
  return effect;
}
export function transition(update) {
  if (!document.startViewTransition || reducedMotion()) { update(); return; }
  window.__productTransition?.skipTransition();
  window.__productTransition = document.startViewTransition(update);
  window.__productTransition.finished.catch(() => {});
}
function region() {
  if (!toastRegion) {
    toastRegion = document.createElement('aside');
    toastRegion.className = 'ux-toast';
    toastRegion.setAttribute('aria-label','Recent action');
    document.body.append(toastRegion);
  }
  return toastRegion;
}
export function tell(message, {action, label = 'Undo'} = {}) {
  const host = region(); host.replaceChildren();
  const text = document.createElement('span');
  text.setAttribute('role','status'); text.setAttribute('aria-live','polite'); text.textContent = message; host.append(text);
  if (action) {
    const button=document.createElement('button');button.textContent=label;
    button.addEventListener('click',()=>{try{action();}catch(e){tell(e.message);}});
    host.append(button);
  }
  const close=document.createElement('button');close.className='ux-toast-close';close.textContent='×';close.setAttribute('aria-label','Dismiss notification');
  close.addEventListener('click',()=>{host.hidden=true;});host.append(close);
  host.hidden=false;animate(host,[{opacity:0,transform:'translate(-50%,8px)'},{opacity:1,transform:'translate(-50%,0)'}]);
  clearTimeout(host._t);host._t=setTimeout(()=>{if(host.matches(':hover,:focus-within'))return;host.hidden=true;},action?9000:5000);
}
export function undoable(label, restore) {
  const id = history.push(label, restore);
  tell(label,{action:()=>{if(history.undo(id))tell('Change undone.');else tell('Use Undo latest change for the most recent action.');}});
}
export function undoLatest() {
  const label=history.undo();tell(label ? 'Undone: '+label : 'No recent change to undo.');
}
/** Scope actual pending work; no synthetic duration or fake server response. */
export function busy(key, container, task) {
  return runOnce(key,async()=>{
    const previous=container?.getAttribute('aria-busy');
    if(container){container.setAttribute('aria-busy','true');container.dataset.busy='true';}
    let skeleton;
    if(container){skeleton=document.createElement('div');skeleton.className='ux-skeleton';skeleton.setAttribute('aria-hidden','true');skeleton.innerHTML='<span></span><span></span><span></span>';container.append(skeleton);}
    try{return await task();}
    finally{
      skeleton?.remove();
      if(container){delete container.dataset.busy;if(previous===null)container.removeAttribute('aria-busy');else container.setAttribute('aria-busy',previous);}
    }
  });
}
export function swipeSheet(dialog) {
  if(dialog.querySelector('.sheet-grip'))return;
  const grip=document.createElement('button');grip.type='button';grip.className='sheet-grip';grip.setAttribute('aria-label','Close sheet; drag down to dismiss');grip.innerHTML='<span></span>';
  dialog.prepend(grip);
  let origin=null,dragged=false;
  const reset=()=>{dialog.style.removeProperty('transform');dialog.style.removeProperty('opacity');};
  grip.addEventListener('click',()=>{if(!dragged)dialog.close();dragged=false;});
  grip.addEventListener('pointerdown',event=>{
    if(!matchMedia('(max-width: 720px)').matches)return;
    animations.get(dialog)?.cancel();origin={y:event.clientY,time:performance.now(),id:event.pointerId};dragged=false;grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove',event=>{
    if(!origin||event.pointerId!==origin.id)return;
    const dy=Math.max(0,event.clientY-origin.y);if(dy>6)dragged=true;
    dialog.style.transform=`translateY(${dy}px)`;dialog.style.opacity=String(Math.max(.4,1-dy/900));
  });
  const finish=(event,cancelled=false)=>{
    if(!origin)return;
    const dy=Math.max(0,event.clientY-origin.y),elapsed=performance.now()-origin.time;origin=null;
    if(shouldDismiss({dy,elapsed,cancelled})){dialog.close();reset();}
    else{reset();animate(dialog,[{transform:`translateY(${dy}px)`},{transform:'translateY(0)'}]);}
  };
  grip.addEventListener('pointerup',event=>finish(event));grip.addEventListener('pointercancel',event=>finish(event,true));
  dialog.addEventListener('close',()=>{origin=null;reset();});
}
export function commandMenu(commands) {
  const dialog=document.createElement('dialog');dialog.className='ux-command';dialog.setAttribute('aria-label','Search product actions');
  dialog.innerHTML='<div class="command-search"><span aria-hidden="true">⌕</span><input placeholder="What would you like to do?" aria-label="Search commands" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="ux-options" aria-expanded="true"><button type="button" class="command-close" aria-label="Close commands">Esc</button></div><div id="ux-options" role="listbox" aria-label="Available commands"></div><div class="command-footer"><span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Run</span><span><kbd>Esc</kbd> Close</span></div>';
  document.body.append(dialog);swipeSheet(dialog);
  const input=dialog.querySelector('input'),list=dialog.querySelector('[role="listbox"]');
  let rows=[],index=0,returnFocus;
  function render(){
    rows=filterCommands(commands,input.value);index=Math.min(index,Math.max(0,rows.length-1));list.replaceChildren();
    rows.forEach((cmd,i)=>{
      const option=document.createElement('button');option.id='ux-command-'+i;option.className='command-option';option.type='button';option.setAttribute('role','option');option.setAttribute('aria-selected',String(i===index));option.tabIndex=-1;
      const name=document.createElement('span');name.textContent=cmd.label;option.append(name);
      if(cmd.hint){const hint=document.createElement('kbd');hint.textContent=cmd.hint;option.append(hint);}
      option.addEventListener('pointermove',()=>{index=i;select();});option.addEventListener('click',()=>execute(cmd));list.append(option);
    });
    if(!rows.length){const empty=document.createElement('p');empty.className='command-empty';empty.textContent='No matching action. Try “export”, “undo”, or “view”.';list.append(empty);}
    select();
  }
  function select(){list.querySelectorAll('[role="option"]').forEach((el,i)=>el.setAttribute('aria-selected',String(i===index)));if(rows.length)input.setAttribute('aria-activedescendant','ux-command-'+index);else input.removeAttribute('aria-activedescendant');}
  function execute(command){dialog.close();requestAnimationFrame(()=>{try{command.run();}catch(e){tell(e.message);}});}
  function open(){returnFocus=document.activeElement;input.value='';index=0;render();dialog.showModal();input.focus();animate(dialog,[{opacity:0,transform:'translateY(9px) scale(.985)'},{opacity:1,transform:'none'}]);}
  input.addEventListener('input',()=>{index=0;render();});
  input.addEventListener('keydown',event=>{
    if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();index=(index+(event.key==='ArrowDown'?1:-1)+rows.length)%Math.max(rows.length,1);select();document.getElementById('ux-command-'+index)?.scrollIntoView({block:'nearest'});}
    if(event.key==='Enter'&&rows[index]){event.preventDefault();execute(rows[index]);}
  });
  dialog.querySelector('.command-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{returnFocus?.focus?.();});
  document.addEventListener('keydown',event=>{
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();if(dialog.open)dialog.close();else open();return;}
    if(typing(event.target)||document.querySelector('dialog[open]'))return;
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='z'){event.preventDefault();const undo=commands.find(c=>c.key==='undo');(undo?.run||undoLatest)();}
    else if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'){const save=commands.find(c=>c.key==='save');if(save){event.preventDefault();save.run();}}
    else if(event.key==='?'){event.preventDefault();open();}
  });
  return {open,dialog};
}
/** Safe pointer corridor only for the existing View -> Motion preferences submenu. */
export function preferencesMenu(product) {
  const root=document.createElement('div');root.className='ux-menu';
  root.innerHTML='<button class="ux-menu-toggle" aria-haspopup="true" aria-expanded="false" type="button">View <span aria-hidden="true">⌄</span></button><div class="ux-menu-panel" hidden><button class="preferences-trigger" type="button" aria-haspopup="true" aria-expanded="false">Motion &amp; depth <span aria-hidden="true">›</span></button><div class="ux-submenu" hidden><button type="button" data-pref="motion">Reduce motion <span></span></button><button type="button" data-pref="depth">3D depth <span></span></button></div><button type="button" data-help>Keyboard shortcuts <kbd>?</kbd></button></div>';
  const toggle=root.querySelector('.ux-menu-toggle'),panel=root.querySelector('.ux-menu-panel'),trigger=root.querySelector('.preferences-trigger'),sub=root.querySelector('.ux-submenu');
  let anchor=null;
  const closeSub=()=>{sub.hidden=true;trigger.setAttribute('aria-expanded','false');anchor=null;};
  const openSub=()=>{sub.hidden=false;trigger.setAttribute('aria-expanded','true');};
  const close=()=>{panel.hidden=true;toggle.setAttribute('aria-expanded','false');closeSub();};
  toggle.addEventListener('click',()=>{const open=panel.hidden;panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));if(open)trigger.focus();else close();});
  trigger.addEventListener('click',()=>{if(sub.hidden)openSub();else closeSub();});
  trigger.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')openSub();});
  trigger.addEventListener('pointerleave',event=>{anchor={x:event.clientX,y:event.clientY};});
  document.addEventListener('pointermove',event=>{
    if(sub.hidden||!anchor||event.pointerType!=='mouse')return;
    if(sub.contains(event.target)||trigger.contains(event.target))return;
    if(!inSafeTriangle(anchor,{x:event.clientX,y:event.clientY},sub.getBoundingClientRect()))closeSub();
  });
  document.addEventListener('pointerdown',event=>{if(!root.contains(event.target))close();});
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();if(!sub.hidden){closeSub();trigger.focus();}else{close();toggle.focus();}}
    if(event.key==='ArrowRight'&&event.target===trigger){event.preventDefault();openSub();sub.querySelector('button').focus();}
    if(event.key==='ArrowLeft'&&sub.contains(event.target)){event.preventDefault();closeSub();trigger.focus();}
    if(['ArrowDown','ArrowUp'].includes(event.key)){const candidates=[...panel.querySelectorAll('button')].filter(b=>!b.closest('[hidden]'));const index=candidates.indexOf(document.activeElement);event.preventDefault();candidates[(index+(event.key==='ArrowDown'?1:-1)+candidates.length)%candidates.length]?.focus();}
  });
  const key='product.'+product+'.preferences';
  let prefs={motion:'system',depth:'on'};
  try{const value=JSON.parse(localStorage.getItem(key)||'null');if(value&&['system','reduced'].includes(value.motion)&&['on','off'].includes(value.depth))prefs=value;}catch{}
  function apply(){document.documentElement.dataset.motion=prefs.motion;document.documentElement.dataset.depth=prefs.depth;root.querySelector('[data-pref="motion"] span').textContent=prefs.motion==='reduced'?'On':'System';root.querySelector('[data-pref="depth"] span').textContent=prefs.depth==='on'?'On':'Off';}
  root.querySelectorAll('[data-pref]').forEach(button=>button.addEventListener('click',()=>{const p=button.dataset.pref;prefs[p]=p==='motion'?(prefs.motion==='system'?'reduced':'system'):(prefs.depth==='on'?'off':'on');apply();try{localStorage.setItem(key,JSON.stringify(prefs));}catch{tell('Preferences changed for this visit; storage is unavailable.');}}));apply();
  return {root,help:root.querySelector('[data-help]')};
}
/** Pointer-driven CSS 3D: off for reduced motion, coarse pointers or a saved opt-out. */
export function depthStage(element) {
  const x=createSpring(0,360,32,value=>element.style.setProperty('--tilt-x',value+'deg'));
  const y=createSpring(0,360,32,value=>element.style.setProperty('--tilt-y',value+'deg'));
  const disabled=()=>reducedMotion()||document.documentElement.dataset.depth==='off';
  const reset=()=>{x.set(0,disabled());y.set(0,disabled());};
  element.addEventListener('pointermove',event=>{
    if(event.pointerType!=='mouse'||disabled())return reset();
    const r=element.getBoundingClientRect();
    x.set(-((event.clientY-r.top)/r.height-.5)*9);
    y.set(((event.clientX-r.left)/r.width-.5)*12);
  });
  element.addEventListener('pointerleave',reset);
  new MutationObserver(()=>{if(disabled())reset();}).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion','data-depth']});
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
}
