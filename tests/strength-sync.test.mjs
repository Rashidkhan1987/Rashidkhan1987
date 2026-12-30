import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=name=>readFileSync(new URL('../public/app/'+name+'.js',import.meta.url),'utf8');
function setup(){
 const store=new Map(),calls=[],waiting=[],results=[],nodes=new Map();
 const node=()=>({textContent:'',children:[],querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){},replaceChildren(){this.children=[]}});
 const $=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 let now=Date.parse('2026-12-29T00:00:00Z');
 const dataFor=()=>({member:true,draftKey:'signed-key-a',sessions:[],plan:null,aiPlan:null});
 const ctx=vm.createContext({$,tg:{initData:'signed-a'},data:{member:true},tab:'journal',document:{hidden:false},navigator:{onLine:true},Date:class extends Date{static now(){return now}},dayKey:()=> '2026-12-29',localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},console,appFetch:async(url,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(resolve=>waiting.push(resolve))},fixture:dataFor(),renderStub:()=>{},resultStub:(root,ex,pr,info)=>results.push({ex,info})});
 vm.runInContext(source('network'),ctx);vm.runInContext(source('journal'),ctx);
 ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(resolve=>waiting.push(resolve))};
 const run=s=>vm.runInContext(s,ctx);
 run("journalData=fixture;journalReadState().mark(tg.initData,journalReadDay());renderJournal=renderStub;showWorkoutResult=resultStub");
 const payload={id:'a'.repeat(32),title:'Жим',date:'2026-12-29',exercises:[{name:'Жим',sets:[{reps:8,weight:40}]}],consent:true};
 ctx.payload=payload;
 const queue=()=>run("journalDraft={id:payload.id,title:payload.title,date:payload.date,exercises:payload.exercises};queueStrengthSave(journalDraft,draftKey(),payload,42)");
 const reply=(i,body,status=200)=>waiting[i]({ok:status===200,status,json:async()=>body});
 const saved=()=>({...dataFor(),sessions:[{id:payload.id,title:payload.title,date:payload.date,exercises:payload.exercises,savedAt:now}]});
 return {ctx,run,store,calls,waiting,results,queue,reply,saved,payload,$,tick:ms=>now+=ms};
}
test('offline user-confirmed workout stays on device and sends once on reconnect, even when another screen is open',async()=>{
 const {ctx,run,store,calls,results,queue,reply,saved}=setup();
 assert.equal(queue(),true);ctx.navigator.onLine=false;
 assert.equal(await run('syncPendingStrength(true)'),false);assert.equal(calls.length,0);assert.equal(store.size,1);
 assert.equal(run('journalDraft.pendingSave.attempted'),false);
 ctx.navigator.onLine=true;ctx.tab='home';
 const pending=run('syncPendingStrength()');assert.equal(calls.length,1);
 assert.equal(calls[0].action,'journal_save');assert.equal(calls[0].initData,'signed-a');
 await run('syncPendingStrength()');assert.equal(calls.length,1);
 reply(0,{journal:saved(),message:'Тренировка сохранена.'});assert.equal(await pending,true);
 assert.equal(store.size,0);assert.equal(run('journalDraft'),null);assert.equal(results.length,0);
});
test('lost acknowledgement checks diary without replaying a write, then confirms already saved workout',async()=>{
 const {ctx,run,store,calls,results,queue,reply,saved}=setup();queue();
 const first=run('syncPendingStrength(true)');reply(0,{error:'Нет связи'},503);assert.equal(await first,false);
 assert.equal(run('journalDraft.pendingSave.attempted'),true);assert.equal(store.size,1);
 const check=run('syncPendingStrength()');assert.equal(calls[1].action,'journal_dashboard');
 reply(1,{journal:saved()});assert.equal(await check,true);
 assert.equal(calls.filter(x=>x.action==='journal_save').length,1);assert.equal(results.length,1);
 assert.equal(store.size,0);
});
test('uncertain result not found requires explicit retry, keeps immutable ID/payload and avoids double submit',async()=>{
 const {ctx,run,store,calls,queue,reply,saved,payload}=setup();queue();
 const first=run('syncPendingStrength(true)');reply(0,{error:'Временно недоступно'},503);await first;
 const verify=run('syncPendingStrength()');reply(1,{journal:ctx.fixture});assert.equal(await verify,false);
 assert.equal(calls.length,2);assert.equal(store.size,1);
 ctx.payload.exercises[0].sets[0].weight=999;
 const retry=run('syncPendingStrength(true)');await run('syncPendingStrength(true)');
 assert.equal(calls.length,3);assert.equal(calls[2].id,calls[0].id);
 assert.equal(calls[2].exercises[0].sets[0].weight,40);
 const confirmed=saved();confirmed.sessions[0].exercises=[{name:'Жим',sets:[{reps:8,weight:40}]}];
 reply(2,{journal:confirmed});assert.equal(await retry,true);assert.equal(store.size,0);
});
test('queue survives reload, is scoped to verified account and expires; consent and storage errors prevent enqueue',()=>{
 const {ctx,run,store,queue,tick}=setup();
 ctx.payload.consent=false;assert.equal(queue(),false);assert.equal(store.size,0);
 ctx.payload.consent=true;assert.equal(queue(),true);
 run('journalDraft=null');assert.equal(run('restoreStrengthDraft().pendingSave.payload.id'),ctx.payload.id);
 run("journalData={...fixture,draftKey:'signed-key-b'}");assert.equal(run('restoreStrengthDraft()'),null);assert.equal(store.size,1);
 run('journalData=fixture');tick(86400001);assert.equal(run('restoreStrengthDraft()'),null);assert.equal(store.size,0);
 ctx.localStorage.setItem=()=>{throw Error('quota')};assert.equal(queue(),false);assert.equal(run('journalDraft.pendingSave'),undefined);
});
test('definite rejection pauses automatic sync; validation permits editing before any confirmed send',async()=>{
 const {run,store,calls,queue,reply}=setup();queue();
 const first=run('syncPendingStrength(true)');reply(0,{error:'Проверь название'},400);assert.equal(await first,false);
 assert.equal(run('journalDraft.pendingSave.paused'),true);assert.equal(run('journalDraft.pendingSave.attempted'),false);
 assert.equal(await run('syncPendingStrength()'),false);assert.equal(calls.length,1);assert.equal(store.size,1);
});
test('no send after account change, local discard, limited mode or expired queue',async()=>{
 const {ctx,run,store,calls,queue,tick}=setup();queue();
 ctx.tg.initData='signed-b';assert.equal(await run('syncPendingStrength()'),false);
 ctx.tg.initData='signed-a';run('journalData.limited=true');assert.equal(await run('syncPendingStrength()'),false);
 run('journalData.limited=false');store.clear();assert.equal(await run('syncPendingStrength()'),false);
 queue();tick(86400001);assert.equal(await run('syncPendingStrength()'),false);assert.equal(calls.length,0);
});
test('late acknowledgement after account change does not replace current data or delete pending local workout',async()=>{
 const {ctx,run,store,queue,reply,saved}=setup();queue();
 const pending=run('syncPendingStrength(true)');ctx.tg.initData='signed-b';
 reply(0,{journal:saved()});assert.equal(await pending,false);assert.equal(store.size,1);assert.equal(run('journalData.sessions.length'),0);
});
test('home recovery opens signed journal for a persisted queue without an in-memory draft',async()=>{
 const {ctx,run,store,queue}=setup();queue();ctx.verifiedDraftKey=()=> 'signed-key-a';ctx.tab='home';ctx.loadStub=()=>{ctx.loaded=true;return true};
 run('journalData=null;journalDraft=null;loadJournal=loadStub');
 assert.equal(await run('resumeQueuedStrength()'),true);assert.equal(ctx.loaded,true);assert.equal(store.size,1);
 ctx.verifiedDraftKey=()=> 'signed-key-b';ctx.loaded=false;assert.equal(await run('resumeQueuedStrength()'),false);assert.equal(ctx.loaded,false);
});
