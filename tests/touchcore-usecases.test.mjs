import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';
const md=readFileSync(new URL('../touchcore/USE_CASES.md',import.meta.url),'utf8');
test('every example named in USE_CASES.md exists',()=>{
 const paths=[...md.matchAll(/`((?:recipes|apps)\/[a-z-]+)`/g)].map(m=>m[1]);
 assert.ok(paths.length>=9);
 for(const p of paths)assert.ok(existsSync(new URL('../touchcore/'+p,import.meta.url)),p);
});
