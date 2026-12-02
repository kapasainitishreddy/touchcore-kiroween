import test from 'node:test';import assert from 'node:assert/strict';import {createEngine} from '../touchcore/core/engine.js';import {initial as game,moveHero} from '../touchcore/apps/hero-trials/game.js';import {initial as lab,reduceLab,signal,explainResult} from '../touchcore/apps/science-playground/lab.js';
test('two distinct apps use one repeatable runtime',()=>{const a=createEngine({initialState:game,reducer:moveHero}),b=createEngine({initialState:lab,reducer:reduceLab});a.dispatch('MOVE',{direction:'right'});assert.equal(a.getState().x,1);a.undo();assert.equal(a.getState().x,0);b.dispatch('SET_DISTANCE',{value:2});assert.equal(signal(b.getState()),1.25);b.undo();assert.equal(b.getState().distance,4);});

test('Science Playground uses predict-observe-explain and preserves the learner reasoning in replay state',()=>{
 let state=lab;
 state=reduceLab(state,{type:'PREDICT',payload:{value:0.078,reason:'Doubling distance should divide the signal by four.'}});
 assert.equal(state.prediction.reason,'Doubling distance should divide the signal by four.');
 state=reduceLab(state,{type:'SET_DISTANCE',payload:{value:8}});
 state=reduceLab(state,{type:'RECORD',payload:{}});
 assert.equal(state.results[0].reason,'Doubling distance should divide the signal by four.');
 const explanation=explainResult(state.results[0]);
 assert.equal(explanation.reason,'Doubling distance should divide the signal by four.');
 assert.ok(explanation.notes.some(note=>note.includes('square of distance')));
});
test('Science Playground bounds learner explanations in stored predictions',()=>{
 const state=reduceLab(lab,{type:'PREDICT',payload:{value:0.078,reason:'x'.repeat(500)}});
 assert.equal(state.prediction.reason.length,300);
});
