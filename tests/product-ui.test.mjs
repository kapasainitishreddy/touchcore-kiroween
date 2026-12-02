import test from 'node:test';
import assert from 'node:assert/strict';
import {createUndoHistory,createSingleFlight,inSafeTriangle,filterCommands,shouldDismiss,isPublicAsset} from '../shared/product-ui/state.js';

test('undo callbacks are bounded and invoked once in reverse order',()=>{
 const history=createUndoHistory(2);assert.ok(history);
 let value=0;history.push('first',()=>value=1);history.push('second',()=>value=2);history.push('third',()=>value=3);
 assert.equal(history.size,2);assert.equal(history.undo(),'third');assert.equal(value,3);history.undo();assert.equal(value,2);assert.equal(history.undo(),null);
});
test('new histories isolate documents and capture snapshots defensively',()=>{
 const a=createUndoHistory(),b=createUndoHistory();assert.ok(a&&b);
 const state={energy:2};a.capture('restore',state,s=>state.energy=s.energy);state.energy=9;a.undo();assert.equal(state.energy,2);assert.equal(b.size,0);
});
test('single-flight returns the same pending result then permits a new operation',async()=>{
 const run=createSingleFlight();assert.equal(typeof run,'function');
 let resolve,calls=0;const job=()=>{calls++;return new Promise(r=>resolve=r);};
 const a=run('import',job),b=run('import',job);assert.equal(a,b);await Promise.resolve();resolve(7);assert.equal(await a,7);assert.equal(calls,1);assert.equal(await run('import',()=>8),8);
});
test('failed single-flight does not permanently lock the action',async()=>{
 const run=createSingleFlight();assert.equal(typeof run,'function');await assert.rejects(run('export',()=>{throw Error('failed');}));assert.equal(await run('export',()=>3),3);
});
test('command filtering uses labels/keywords without running actions',()=>{
 let n=0;const commands=[{label:'Export reader',keywords:'save html',run:()=>n++},{label:'Undo choice',keywords:'back'}];
 assert.deepEqual(filterCommands(commands,'save').map(x=>x.label),['Export reader']);assert.equal(n,0);assert.equal(filterCommands(commands,'xyz').length,0);
});
test('safe triangle keeps diagonal movement into submenu but not away',()=>{
 const origin={x:100,y:100},box={left:200,right:330,top:60,bottom:250};
 assert.equal(inSafeTriangle(origin,{x:160,y:150},box),true);assert.equal(inSafeTriangle(origin,{x:150,y:30},box),false);assert.equal(inSafeTriangle(origin,{x:90,y:120},box),false);
});
test('mobile dismissal respects distance, velocity and cancelled gestures',()=>{
 assert.equal(shouldDismiss({dy:130,elapsed:700}),true);assert.equal(shouldDismiss({dy:70,elapsed:80}),true);assert.equal(shouldDismiss({dy:25,elapsed:50}),false);assert.equal(shouldDismiss({dy:300,elapsed:600,cancelled:true}),false);
});
test('public cache allowlist excludes private uploads, POST and other origins',()=>{
 const scope='https://example.test/app/',allowed=['shared/ui.css','index.html'];
 assert.equal(isPublicAsset('https://example.test/app/shared/ui.css','GET',scope,allowed),true);
 for(const [url,method] of [['https://example.test/app/private.json','GET'],['https://example.test/app/index.html','POST'],['https://third.test/index.html','GET'],['https://example.test/app/index.html?token=secret','GET']])assert.equal(isPublicAsset(url,method,scope,allowed),false);
});
