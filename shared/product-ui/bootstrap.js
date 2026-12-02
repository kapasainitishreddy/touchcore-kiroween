import {commandMenu,preferencesMenu,swipeSheet,depthStage,tell,undoLatest} from './interactions.js';
import {previews} from './image-previews.js';
const product=document.body.dataset.product;
if(product) install();
function install(){
  const base=new URL('../../',import.meta.url);
  const byId=id=>document.getElementById(id);
  const activate=id=>{const el=byId(id);if(!el||el.disabled){tell('This action is not available in the current state.');return;}el.click();};
  const command=(label,id,extra={})=>({label,run:()=>activate(id),...extra});
  let commands=[{label:'Undo latest change',keywords:'restore recover',key:'undo',hint:'Ctrl / ⌘ Z',run:undoLatest}];
  if(product==='panelmancer'){
    if(byId('sourceForm'))commands.push(
      command('Save project backup','backup',{key:'save',hint:'Ctrl / ⌘ S',keywords:'export json'}),
      command('Publish reviewed reader','publish',{keywords:'export comic html'}),
      {label:'Import a source document',keywords:'txt pdf markdown book',run:()=>byId('sourceFile').click()},
      {label:'Review the first panel',keywords:'editor evidence',run:()=>document.querySelector('[data-edit]')?.click()},
      {label:'Switch comic / webtoon layout',keywords:'reading view',run:()=>{const el=byId('layout');el.value=el.value==='comic'?'webtoon':'comic';el.dispatchEvent(new Event('change'));}}
    );else commands.push(command('Export comic JSON','exportBtn',{key:'save',hint:'Ctrl / ⌘ S'}),command('Export offline reader','exportHtmlBtn'),command('Add panel','addPanelBtn'),command('Switch reader / editor','modeBtn'));
    commands.push({label:'Open legacy story converter',keywords:'twine resurrection',run:()=>location.assign(new URL('panelmancer/',base))});
  }else if(product==='powerforge'&&byId('buildLab')){
    commands=[command('Build experiment matrix','buildLab'),command('Find experiments with current filters','queryLab'),command('Example: beat Leech without Fuse','exampleLab'),command('Export SQLite database','exportLab',{key:'save',hint:'Ctrl / ⌘ S'}),command('Cancel experiment build','cancelLab')];
  }else if(product==='powerforge'&&byId('taleExport')){
    commands=[command('Export tale record','taleExport',{key:'save',hint:'Ctrl / ⌘ S'}),command('Undo last tale step','taleUndo',{key:'undo',hint:'Ctrl / ⌘ Z'}),command('Restart this tale','taleReset'),command('Export tale comic strip','taleComic')];
  }else if(product==='powerforge')commands.push(
    command('Export battle replay','exportLog',{key:'save',hint:'Ctrl / ⌘ S'}),command('Undo the last battle turn','undoTurn',{key:'undo',hint:'Ctrl / ⌘ Z'}),command('Compare hybrid builds','compareBuilds'),command('Forge a new creature','start'),command('Export the battle comic','exportComic'),command('Publish as Panelmancer chronicle','exportChronicle',{keywords:'rebirth chronicle comic export'})
  );else if(product==='touchcore'){
    commands.push({label:'Open Hero Trials',keywords:'puzzle crypt game',run:()=>location.assign(new URL('touchcore/apps/hero-trials/',base))},{label:'Open Science Playground',keywords:'gravity lab experiment',run:()=>location.assign(new URL('touchcore/apps/science-playground/',base))});
    if(byId('undo'))commands.push(command('Undo application action','undo',{key:'undo',hint:'Ctrl / ⌘ Z'}),command('Export event log','export',{key:'save',hint:'Ctrl / ⌘ S'}));
  }else if(product==='necroscroll')commands.push(
    {label:'Continue your chapter',keywords:'read last scene',run:()=>document.querySelector('#story > :last-child')?.scrollIntoView({block:'start'})},
    command('Undo the last story choice','rewind',{key:'undo',hint:'Ctrl / ⌘ Z'}),command('Export your journey','export',{key:'save',hint:'Ctrl / ⌘ S'}),command('Begin a different journey','restart'),command('Toggle quiet reading','readingMode'),command('Toggle tap-to-cast','tapCasting')
  );
  // Domain-specific undo supersedes the generic replace/reset history command.
  const domainUndo=commands.findLast(c=>c.key==='undo');commands=commands.filter(c=>c.key!=='undo'||c===domainUndo);
  const menu=commandMenu(commands),prefs=preferencesMenu(product);
  const nav=document.querySelector('.product-nav')||document.querySelector('.topbar nav');
  if(nav){
    const search=document.createElement('button');search.className='ux-search-trigger';search.type='button';search.setAttribute('aria-label','Search commands');search.setAttribute('aria-keyshortcuts','Control+K Meta+K');
    search.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><span>Search actions</span><kbd>⌘ K</kbd>';
    if(!/Mac|iPhone|iPad/.test(navigator.platform))search.querySelector('kbd').textContent='Ctrl K';
    search.addEventListener('click',menu.open);prefs.help.addEventListener('click',menu.open);nav.append(prefs.root,search);
  }
  document.querySelectorAll('dialog').forEach(swipeSheet);
  document.querySelectorAll('label.button,label.btn').forEach(label=>{
    if(!label.querySelector('input[type=file]')&&!label.htmlFor)return;
    label.tabIndex=0;label.setAttribute('role','button');
    label.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();(label.querySelector('input')||document.getElementById(label.htmlFor))?.click();}});
  });
  document.querySelectorAll('[data-depth-stage]').forEach(depthStage);
  document.querySelectorAll('[data-shortcut]').forEach(el=>{const hint=document.createElement('kbd');hint.textContent=el.dataset.shortcut;el.append(hint);});
  // Apply image previews to dynamic story scenes as they are added.
  const handled=new WeakSet();
  function images(){document.querySelectorAll('img').forEach(img=>{
    if(handled.has(img))return;handled.add(img);
    const parent=img.parentElement,key=(img.getAttribute('src')||'').split('/').at(-1),preview=previews[key];
    if(img.complete&&img.naturalWidth)return;
    img.classList.add('ux-image-pending');
    if(preview){parent.classList.add('ux-image-preview');parent.style.setProperty('--image-preview',`url("${preview}")`);}
    function finish(){img.classList.remove('ux-image-pending');parent.classList.remove('ux-image-preview');parent.style.removeProperty('--image-preview');}
    img.addEventListener('load',finish,{once:true});
    if(img.complete&&img.naturalWidth)finish();
    img.addEventListener('error',()=>{finish();img.classList.add('ux-image-error');img.alt=img.alt+' (image unavailable)';},{once:true});
  });}
  images();new MutationObserver(images).observe(document.body,{childList:true,subtree:true});
  if(document.querySelector('meta[name="standalone-product"]')&&'serviceWorker' in navigator&&location.protocol!=='file:'){
    navigator.serviceWorker.register(new URL('service-worker.js',base)).then(reg=>{
      reg.addEventListener('updatefound',()=>{const worker=reg.installing;worker?.addEventListener('statechange',()=>{
        if(worker.state==='installed'&&navigator.serviceWorker.controller)tell('An updated app is ready. Save your work, then close and reopen this product.');
      });});
    }).catch(()=>tell('Offline caching is unavailable. The app still works while this page is open.'));
  }
}
