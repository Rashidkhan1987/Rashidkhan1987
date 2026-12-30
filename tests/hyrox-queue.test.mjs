import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {parseWorkoutResult} from '../lib/hyrox.mjs';
import {workoutFor} from '../lib/workouts.mjs';
const source=readFileSync(new URL('../public/app/hyrox-queue.js',import.meta.url),'utf8');
function setup(){
 const store=new Map(),calls=[],waiting=[],messages=[];let now=Date.parse('2026-12-30T00:00:00Z');
 const payload={nonce:'a'.repeat(32),confirm:true,benchmark:'run',seconds:320,date:'2026-12-30'};
 const ctx=vm.createContext({Date:class extends Date{static now(){return now}},data:{member:true},tg:{initData:'signed-a'},verifiedDraftKey:()=>ctx.tg.initData==='signed-a'?'key-a':'key-b',document:{hidden:false},navigator:{onLine:false},hyData:{member:true,results:[]},hyBusy:false,hyReadState:()=>({same:()=>true,mark(){},invalidate(){}}),hyReadDay:()=>'',hyHasEditor:()=>false,hyStatus:t=>messages.push(t),$:()=>null,closeHyForm(){},closeWodForm(){},hySelectTab(){},hyRender(){},tab:'home',payload,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},appFetch:async(u,o)=>{calls.push(JSON.parse(o.body));return new Promise(resolve=>waiting.push(resolve))}});
 vm.runInContext(source,ctx);const run=s=>vm.runInContext(s,ctx),queue=()=>run("queueHyroxResult('hyrox_save',payload)"),reply=(i,body,status=200)=>waiting[i]({ok:status===200,status,json:async()=>body}),saved={hyrox:{member:true,results:[{id:payload.nonce}]}};
 return {ctx,store,calls,run,queue,reply,saved,tick:ms=>now+=ms};
}
test('HYROX saves confirmed result offline and sends it once after reconnect',async()=>{
 const {ctx,store,calls,run,queue,reply,saved}=setup();assert.equal(await queue(),true);assert.equal(calls.length,0);assert.equal(store.size,1);
 assert.equal(await queue(),false);
 ctx.navigator.onLine=true;const p=run('syncPendingHyrox()');assert.equal(calls[0].action,'hyrox_save');assert.equal(await run('syncPendingHyrox()'),false);reply(0,saved);
 assert.equal(await p,true);assert.equal(store.size,0);assert.equal(calls.length,1);
});
test('HYROX uncertain response checks history instead of replaying, then accepts acknowledgement',async()=>{
 const {ctx,store,calls,run,queue,reply,saved}=setup();await queue();ctx.navigator.onLine=true;
 const p=run('syncPendingHyrox()');reply(0,{error:'offline'},503);assert.equal(await p,false);
 const check=run('syncPendingHyrox()');assert.equal(calls[1].action,'hyrox_dashboard');reply(1,saved);assert.equal(await check,true);assert.equal(store.size,0);assert.equal(calls.length,2);
});
test('HYROX manual retry verifies first and uses immutable result; account switch blocks late acknowledgement',async()=>{
 const {ctx,store,calls,run,queue,reply,saved}=setup();await queue();ctx.navigator.onLine=true;
 const p=run('syncPendingHyrox()');reply(0,{error:'offline'},503);await p;
 const check=run('syncPendingHyrox()');reply(1,{hyrox:{member:true,results:[]}});assert.equal(await check,false);assert.equal(calls.length,2);
 ctx.payload.seconds=999;const retry=run('syncPendingHyrox(true)');reply(2,{hyrox:{member:true,results:[]}});await new Promise(r=>setImmediate(r));assert.equal(calls[3].seconds,320);assert.equal(calls[3].nonce,calls[0].nonce);
 ctx.tg.initData='signed-b';reply(3,saved);assert.equal(await retry,false);assert.equal(store.size,1);assert.equal(run('pendingHyroxHint()'),false);
});
test('HYROX queue expires and does not store rejected consent or device quota failure',async()=>{
 const {ctx,store,run,queue,tick}=setup();ctx.payload.confirm=false;assert.equal(await queue(),null);assert.equal(store.size,0);
 ctx.payload.confirm=true;await queue();tick(86400001);assert.equal(run('pendingHyroxHint()'),false);assert.equal(store.size,0);
 ctx.localStorage.setItem=()=>{throw Error('quota')};assert.equal(await queue(),false);
});
test('deferred WOD can record yesterday but not older workouts',()=>{
 const now=Date.parse('2026-12-30T00:00:00Z'),key=workoutFor(now-86400000).key,body={nonce:'a'.repeat(32),workoutKey:key,seconds:300,variant:'base',completion:'complete'};
 assert.throws(()=>parseWorkoutResult(body,now),{status:409});assert.equal(parseWorkoutResult({...body,deferred:true},now).date,key);
 assert.throws(()=>parseWorkoutResult({...body,deferred:true,workoutKey:workoutFor(now-2*86400000).key},now),{status:409});
});
