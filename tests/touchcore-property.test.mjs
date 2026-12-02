import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../touchcore/core/engine.js';

const initial={count:0,flags:[]};
function reducer(state,event){
  if(event.type==='ADD')state.count+=event.payload.by;
  else if(event.type==='FLAG')state.flags.push(event.payload.value);
  else if(event.type==='RESET')return structuredClone(initial);
  return state;
}
function validate(type,payload){
  if(type==='ADD')return Number.isInteger(payload.by)&&payload.by>=-3&&payload.by<=3;
  if(type==='FLAG')return typeof payload.value==='string'&&payload.value.length<=8;
  return type==='RESET'&&Object.keys(payload).length===0;
}
function make(){return createEngine({initialState:initial,reducer,validate,maxEvents:500});}
function rng(seed){let x=seed>>>0;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296;};}
const eventFor=random=>{
 const n=random();
 if(n<.62)return ['ADD',{by:Math.floor(random()*7)-3}];
 if(n<.88)return ['FLAG',{value:['a','b','c','d'][Math.floor(random()*4)]}];
 return ['RESET',{}];
};
function replay(events){return events.reduce((s,e)=>reducer(s,structuredClone(e)),structuredClone(initial));}

test('model-based deterministic sequences preserve replay, undo and redo invariants',()=>{
 for(let seed=1;seed<=48;seed++){
  const random=rng(seed),engine=make(),history=[],redo=[];
  for(let i=0;i<160;i++){
   const action=random();
   if(action<.68&&history.length<490){
    const [type,payload]=eventFor(random),accepted=engine.dispatch(type,payload);
    assert.equal(accepted,true,'seed '+seed+', step '+i);
    history.push({type,payload});redo.length=0;
   }else if(action<.82&&history.length){
    assert.equal(engine.undo(),true);redo.push(history.pop());
   }else if(action<.94&&redo.length){
    assert.equal(engine.redo(),true);history.push(redo.pop());
   }else{
    const before=engine.getState(),foreign={schema:'touchcore-events-v1',initialState:{count:999,flags:[]},events:[]};
    assert.throws(()=>engine.import(foreign),/not compatible/);
    assert.deepEqual(engine.getState(),before,'failed import must be atomic');
   }
   assert.deepEqual(engine.getState(),replay(history),'state diverged at seed '+seed+', step '+i);
   assert.deepEqual(engine.trace().at(-1).state,engine.getState());
  }
 }
});

test('forks, exported histories and restored engines stay isolated under random future actions',()=>{
 for(let seed=100;seed<124;seed++){
  const random=rng(seed),parent=make();
  for(let i=0;i<40;i++){const [type,payload]=eventFor(random);parent.dispatch(type,payload);}
  const snapshot=parent.export(),fork=parent.fork(),restored=make();
  restored.import(snapshot);
  assert.deepEqual(fork.getState(),parent.getState());
  assert.deepEqual(restored.getState(),parent.getState());
  for(let i=0;i<60;i++){
   const [type,payload]=eventFor(random);
   fork.dispatch(type,payload);
   if(i%3===0)restored.dispatch(type,payload);
  }
  assert.deepEqual(parent.export(),snapshot,'forking must not mutate the original event log');
  assert.deepEqual(parent.getState(),replay(snapshot.events));
  assert.deepEqual(fork.getState(),replay(fork.getEvents()));
  assert.deepEqual(restored.getState(),replay(restored.getEvents()));
 }
});
