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
