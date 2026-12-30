import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/app/network.js',import.meta.url),'utf8');
function setup(fetch,navigator={onLine:true}){const ctx=vm.createContext({fetch,navigator,AbortController,setTimeout,clearTimeout,TypeError,Error});vm.runInContext(source,ctx);return ctx}
test('network helper preserves HTTP status and server errors',async()=>{
 const ctx=setup(async()=>Response.json({error:'Открой приложение заново'}, {status:401}));
 const r=await ctx.appFetch('/api/test');assert.equal(r.status,401);assert.equal(r.ok,false);assert.equal((await r.json()).error,'Открой приложение заново');
});
test('offline and non-JSON responses produce useful errors and never repeat a save',async()=>{
 let calls=0;
 const ctx=setup(async()=>{calls++;return new Response('<html>bad gateway</html>',{status:502})});
 await assert.rejects(ctx.appFetch('/api/test',{method:'POST'}),/Сервер временно недоступен/);assert.equal(calls,1);
 ctx.navigator.onLine=false;await assert.rejects(ctx.appFetch('/api/test'),/Нет интернета/);assert.equal(calls,1);
});
test('stalled connection aborts, reports uncertainty, never automatically resubmits',async()=>{
 let calls=0;
 const ctx=setup(async(url,{signal})=>{calls++;return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))});
 await assert.rejects(ctx.appFetch('/api/test',{method:'POST'},5),/проверь результат перед повтором/);assert.equal(calls,1);
});
test('foreground action does not wait on or get overwritten by background chat polling',async()=>{
 let resolveBackground;const requests=[];
 const el=()=>({textContent:'',addEventListener(){},replaceChildren(){}});
 const ctx=vm.createContext({tab:'social',tg:{initData:'test'},$:el,setInterval(){},setTimeout(){},clearInterval(){},document:{},console,
  appFetch:async(url,opts)=>{const {action}=JSON.parse(opts.body);requests.push(action);if(action==='state')return new Promise(r=>resolveBackground=r);return {ok:true,json:async()=>({ok:true})}}});
 vm.runInContext(readFileSync(new URL('../public/app/social.js',import.meta.url),'utf8'),ctx);
 const bg=ctx.socRequest('state',{},()=>{},true);
 assert.equal((await ctx.socRequest('delete',{message:'test'})).ok,true);
 resolveBackground({ok:true,json:async()=>({profile:'stale'})});
 assert.equal(await bg,null);assert.deepEqual(requests,['state','delete']);
});

test('only overlapping identical authenticated dashboard reads coalesce; results are independent, with no stale cache or mutation merging',async()=>{
 const waiting=[];let calls=0;
 const ctx=setup(async()=>{calls++;return await new Promise(resolve=>waiting.push(()=>resolve(Response.json({journal:{sessions:[1]}}))))});
 const opt=(action,initData='signed-a')=>({method:'POST',body:JSON.stringify({action,initData}),cache:'no-store'});
 const url='/api/miniapp';
 const a=ctx.appFetch(url,opt('journal_dashboard')),b=ctx.appFetch(url,opt('journal_dashboard'));
 assert.equal(calls,1);
 const other=ctx.appFetch(url,opt('journal_dashboard','signed-b'));assert.equal(calls,2);
 waiting.splice(0).forEach(f=>f());
 const [ra,rb]=await Promise.all([a,b,other]);
 const value=await ra.json();value.journal.sessions.push(2);assert.deepEqual(JSON.parse(JSON.stringify((await rb.json()).journal.sessions)),[1]);
 const fresh=ctx.appFetch(url,opt('journal_dashboard'));assert.equal(calls,3);
 const save1=ctx.appFetch(url,opt('journal_save')),save2=ctx.appFetch(url,opt('journal_save'));
 assert.equal(calls,5);
 const after=ctx.appFetch(url,opt('journal_dashboard'));assert.equal(calls,6);
 waiting.splice(0).forEach(f=>f());await Promise.all([fresh,save1,save2,after]);
});

test('only identical in-flight coach dashboards coalesce; client strength reads and mutations never coalesce',async()=>{
 const waiting=[];let calls=0;
 const ctx=setup(async()=>{calls++;return await new Promise(resolve=>waiting.push(()=>resolve(Response.json({coach:{clients:[]}}))))});
 const url='/api/miniapp',opt=(action,extra={})=>({method:'POST',body:JSON.stringify({action,initData:'owner',...extra})});
 const a=ctx.appFetch(url,opt('coach_dashboard')),b=ctx.appFetch(url,opt('coach_dashboard'));assert.equal(calls,1);
 const c=ctx.appFetch(url,opt('coach_strength_progress',{code:'a'})),d=ctx.appFetch(url,opt('coach_strength_progress',{code:'a'}));assert.equal(calls,3);
 const e=ctx.appFetch(url,opt('coach_dashboard'));assert.equal(calls,4);waiting.splice(0).forEach(f=>f());await Promise.all([a,b,c,d,e]);
});

test('AI attempt retains id across lost responses and busy conflicts but new goal or definite result receives a new id',()=>{
 const ctx=setup(async()=>Response.json({}));let n=0,now=100;
 const tracker=ctx.createAIRequestTracker(()=>String(++n),()=>now),payload={goal:'Сила',days:3};
 const first=tracker.prepare(payload);assert.equal(first.requestId,'1');
 assert.equal(tracker.prepare(payload).requestId,'1');tracker.received(503);assert.equal(tracker.prepare(payload).requestId,'1');
 tracker.received(409,'ИИ уже составляет программу.');assert.equal(tracker.prepare(payload).requestId,'1');
 tracker.received(200);assert.equal(tracker.prepare(payload).requestId,'2');
 assert.equal(tracker.prepare({...payload,days:4}).requestId,'3');now+=15*60*1000;
 assert.equal(tracker.prepare({...payload,days:4}).requestId,'4');
 tracker.received(409,'Этот запрос уже обработан.');assert.equal(tracker.prepare({...payload,days:4}).requestId,'5');
});

test('external cancellation reaches the actual fetch without retrying and does not cancel independent requests',async()=>{
 const signals=[];let count=0;
 const ctx=setup(async(url,{signal})=>{count++;signals.push(signal);return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))});
 const a=new AbortController(),b=new AbortController();
 const first=ctx.appFetch('/api/miniapp',{signal:a.signal}),second=ctx.appFetch('/api/miniapp',{signal:b.signal});
 a.abort();await assert.rejects(first,/Запрос отменён/);
 assert.equal(signals[0].aborted,true);assert.equal(signals[1].aborted,false);
 b.abort();await assert.rejects(second,/Запрос отменён/);assert.equal(count,2);
});

test('identical conditional reads share a request, different revisions and sessions do not',async()=>{
 let calls=0;const deferred=[];const ctx=setup(async()=>{calls++;return await new Promise(r=>deferred.push(r))});
 const url='/api/miniapp',opt=(knownRevision,initData='signed')=>({method:'POST',body:JSON.stringify({action:'journal_dashboard',initData,knownRevision})});
 const a=ctx.appFetch(url,opt('a'.repeat(64))),b=ctx.appFetch(url,opt('a'.repeat(64))),c=ctx.appFetch(url,opt('b'.repeat(64))),d=ctx.appFetch(url,opt('a'.repeat(64),'other'));assert.equal(calls,3);
 for(const r of deferred)r(Response.json({unchanged:true}));await Promise.all([a,b,c,d]);
});
