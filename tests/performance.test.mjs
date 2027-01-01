import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measureMiniapp,measureStorageRpc,markMiniappAction,markMiniappDegraded} from '../lib/performance.mjs';
import {createSupabaseStorage} from '../lib/supabase.mjs';
const response=()=>Response.json({ok:true});
const capture=()=>{let now=0;const lines=[];return {lines,tick:n=>now+=n,options:{clock:()=>now,random:()=>0,log:line=>lines.push(JSON.parse(line.slice('GSPORT_PERF '.length)))}}};
test('authenticated action records actual storage attempts and timings without payloads',async()=>{
 const c=capture();
 const store=createSupabaseStorage({SUPABASE_URL:'https://example.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_test'},async(url)=>{
  c.tick(20);
  return Response.json(url.endsWith('read_many_v1')?[{profile:{secret:'client'},etag:'revision'}]:{profile:{secret:'client'},etag:'revision'});
 });
 const r=await measureMiniapp(async()=>{
  markMiniappAction('coach_dashboard');
  await store.read('private-user-path');await store.readMany(['other-private-path']);c.tick(5);return response();
 },c.options);
 assert.equal(r.headers.get('Server-Timing'),'app;dur=45, dbsum;dur=40;desc="Cumulative Supabase RPC time"');
 assert.deepEqual(c.lines,[{action:'coach_dashboard',status:200,ms:45,rpcCount:2,rpcMs:40,rpcErrors:0,batchCount:1,degraded:false}]);
});
test('unknown or unauthenticated action has no diagnostics',async()=>{
 const c=capture();
 for(const action of [undefined,'private-id\nsecret',{action:'dashboard'}]){
  const r=await measureMiniapp(async()=>{markMiniappAction(action);return Response.json({}, {status:401})},c.options);
  assert.equal(r.headers.get('Server-Timing'),null);
 }
 assert.deepEqual(c.lines,[]);
});
test('normal fast requests are sampled, slow, failing and degraded calls always logged',async()=>{
 const c=capture();c.options.random=()=>0.99;
 for(const [ms,status,degraded] of [[10,200,false],[1200,200,false],[10,503,false],[10,200,true]]){
  const r=await measureMiniapp(async()=>{markMiniappAction('dashboard');c.tick(ms);if(degraded)markMiniappDegraded();return Response.json({}, {status})},c.options);
  assert.ok(r.headers.get('Server-Timing'));
 }
 assert.deepEqual(c.lines.map(x=>[x.ms,x.status,x.degraded]),[[1200,200,false],[10,503,false],[10,200,true]]);
});
test('failed RPC counts an attempt without disclosing the failure text',async()=>{
 const c=capture();
 await measureMiniapp(async()=>{
  markMiniappAction('journal_dashboard');
  await assert.rejects(measureStorageRpc(false,async()=>{c.tick(10);throw Error('private secret')}),/private secret/);
  return response();
 },c.options);
 assert.equal(c.lines[0].rpcErrors,1);assert.equal(c.lines[0].rpcCount,1);assert.equal(c.lines[0].rpcMs,10);
 assert.ok(!JSON.stringify(c.lines).includes('private'));
});
test('parallel mini app requests have independent counters; outside scope is unchanged',async()=>{
 const a=capture(),b=capture();
 let release;const gate=new Promise(r=>release=r);
 const first=measureMiniapp(async()=>{markMiniappAction('dashboard');await measureStorageRpc(false,async()=>{await gate;a.tick(10)});return response()},a.options);
 const second=measureMiniapp(async()=>{markMiniappAction('hyrox_dashboard');await measureStorageRpc(true,async()=>{b.tick(30)});release();return response()},b.options);
 await Promise.all([first,second]);
 assert.deepEqual(a.lines.map(x=>[x.action,x.rpcCount,x.batchCount,x.rpcMs]),[['dashboard',1,0,10]]);
 assert.deepEqual(b.lines.map(x=>[x.action,x.rpcCount,x.batchCount,x.rpcMs]),[['hyrox_dashboard',1,1,30]]);
 assert.equal(await measureStorageRpc(false,async()=>42),42);
});
test('logging failure cannot break application response',async()=>{
 const r=await measureMiniapp(async()=>{markMiniappAction('dashboard');return response()},{random:()=>0,log:()=>{throw Error('log failure')}});
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});
});

test('bundle enrollment logs fixed action and HTTP outcomes even for fast refusals',async()=>{
 const c=capture();c.options.random=()=>0.99;
 for(const status of [200,403,409,503]){
  const r=await measureMiniapp(async()=>{markMiniappAction('vpn_bundle_claim');return Response.json({token:'not-logged'},{status})},c.options);
  assert.equal(r.status,status);
 }
 assert.deepEqual(c.lines.map(x=>[x.action,x.status]),[200,403,409,503].map(x=>['vpn_bundle_claim',x]));
 assert.ok(!JSON.stringify(c.lines).includes('not-logged'));
});
