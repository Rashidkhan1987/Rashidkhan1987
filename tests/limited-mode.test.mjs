import {test} from 'node:test';
import assert from 'node:assert/strict';
import {limitedDashboard,miniDashboard} from '../lib/miniapp.mjs';
import {journalDashboard} from '../lib/journal.mjs';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('limited mode only supplies public workout and correct local keys without granting membership',async()=>{
 const db={read:async()=>null};
 const d=limitedDashboard('t',1);
 assert.equal(d.member,false);assert.equal(d.isOwner,false);
 assert.equal(d.runKey,(await miniDashboard('t',1,db)).runKey);
 assert.equal(d.draftKey,(await journalDashboard('t',1,db)).draftKey);
 assert.notEqual(d.draftKey,limitedDashboard('t',2).draftKey);
 assert.ok(d.workout.title);
});
test('local mode exposes workout cards, hides personal controls, leaves refresh available',async()=>{
 const nodes=new Map();
 const getElementById=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,addEventListener(){},replaceChildren(){},append(){},classList:{toggle(){}}});return nodes.get(id)};
 const ctx=vm.createContext({window:{Telegram:{WebApp:{initData:'test',ready(){},expand(){}}},scrollTo(){}},document:{getElementById,querySelectorAll:()=>[],createElement:()=>getElementById('li')},location:{search:''},URLSearchParams,appFetch:async()=>({ok:true,json:async()=>({dashboard:limitedDashboard('t',1)})})});
 vm.runInContext(readFileSync('public/app/app.js','utf8'),ctx);
 await new Promise(resolve=>setImmediate(resolve));
 for(const id of ['home','refresh'])assert.equal(getElementById(id).hidden,false);
 for(const id of ['coach-nav','avatar','quick-ai'])assert.equal(getElementById(id).hidden,true);
});
