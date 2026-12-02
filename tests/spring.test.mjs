import test from 'node:test';import assert from 'node:assert/strict';
import {createSpring} from '../shared/product-ui/vendor/glisse/spring.js';
let queue=[],time=0,reduced=false;
globalThis.document={hidden:false,timeline:{currentTime:0}};
globalThis.matchMedia=()=>({matches:reduced});
globalThis.requestAnimationFrame=callback=>{queue.push(callback);return queue.length;};
function step(){time+=16;document.timeline.currentTime=time;const current=queue;queue=[];current.forEach(callback=>callback(time));}
test('Glisse spring respects reduced motion without queuing animation',()=>{reduced=true;let value=0;const s=createSpring(0,360,32,x=>value=x);s.set(8);assert.equal(value,8);assert.equal(queue.length,0);reduced=false;});
test('Glisse motion can be retargeted before settling',()=>{let value=0;const s=createSpring(0,360,32,x=>value=x);s.set(8);for(let i=0;i<8;i++)step();assert.ok(value>0&&value<9);s.set(-3);for(let i=0;i<100;i++)step();assert.equal(value,-3);s.stop();});
test('stopped springs no longer paint; hidden documents settle instantly',()=>{let value=0;const s=createSpring(0,360,32,x=>value=x);s.set(10);step();const before=value;s.stop();step();assert.equal(value,before);document.hidden=true;s.set(1);assert.equal(value,1);document.hidden=false;});
