import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,access,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createEngine} from '../touchcore/core/engine.js';
import {createTouchCoreApp} from '../touchcore/tools/create-app.mjs';
test('TouchCore scaffolder creates a runnable isolated app that imports the shared engine',async()=>{
 const root=await mkdtemp(join(tmpdir(),'touchcore-app-'));
 try{const result=await createTouchCoreApp({root,name:'Field Notes',slug:'field-notes'});
  assert.equal(result.files.length,5);
  const app=await readFile(resolve(result.path,'app.js'),'utf8');
  assert.match(app,/\.\.\/\.\.\/core\/engine\.js/);
  const html=await readFile(resolve(result.path,'index.html'),'utf8');
  assert.match(html,/aria-live="polite"/);
  await access(resolve(result.path,'reducer.js'));
  const generated=await import(pathToFileURL(resolve(result.path,'reducer.js')).href);
  const engine=createEngine({initialState:generated.initialState,reducer:generated.reducer,validate:generated.validate});
  assert.equal(engine.dispatch('INCREMENT',{}),true);
  assert.equal(engine.getState().count,1);
  assert.equal(engine.undo(),true);
  assert.equal(engine.getState().count,0);
  const packageJson=JSON.parse(await readFile(resolve(result.path,'package.json'),'utf8'));
  assert.equal(packageJson.type,'module');
  await assert.rejects(createTouchCoreApp({root,name:'Duplicate',slug:'field-notes'}),/already exists/);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('TouchCore scaffolder rejects unsafe names and slugs before creating files',async()=>{
 const root=await mkdtemp(join(tmpdir(),'touchcore-app-'));
 try{await assert.rejects(createTouchCoreApp({root,name:'',slug:'bad'}),/readable app name/);
  await assert.rejects(createTouchCoreApp({root,name:'Safe',slug:'../escape'}),/slug/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('TouchCore generator safely escapes user-facing names and rejects traversal slugs',async()=>{
 const root=await mkdtemp(join(tmpdir(),'touchcore-name-'));
 try{
  const result=await createTouchCoreApp({root,name:'<img src=x onerror=alert(1)> & Field Notes',slug:'safe-notes'});
  const html=await readFile(resolve(result.path,'index.html'),'utf8');
  assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt; &amp; Field Notes/);
  assert.doesNotMatch(html,/<img src=x onerror/);
  await assert.rejects(createTouchCoreApp({root,name:'Escape',slug:'../outside'}),/slug/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('TouchCore generated apps enter the independent offline cache and rotate its content key',async()=>{
 const parent=await mkdtemp(join(tmpdir(),'touchcore-cache-'));
 const root=join(parent,'touchcore');
 try{
  await mkdir(join(root,'apps','hero-trials'),{recursive:true});
  await writeFile(join(root,'apps','hero-trials','index.html'),'<!doctype html><title>Hero Trials</title>');
  await writeFile(join(parent,'service-worker.js'),'const CACHE="touchcore-old",PREFIX="touchcore-";\\nconst FILES=["touchcore/apps/hero-trials/index.html"];\\n');
  await createTouchCoreApp({root,name:'Field Notes',slug:'field-notes'});
  const worker=await readFile(join(parent,'service-worker.js'),'utf8');
  assert.ok(worker.includes('touchcore/apps/field-notes/index.html'));
  assert.ok(worker.includes('touchcore/apps/field-notes/app.js'));
  assert.doesNotMatch(worker,/touchcore-old/);
  assert.match(worker,/const CACHE="touchcore-[a-f0-9]{14}"/);
 }finally{await rm(parent,{recursive:true,force:true});}
});
