import test from 'node:test';
import assert from 'node:assert/strict';
import {createSupabaseStorage,selectStorage} from '../lib/supabase.mjs';
import {migrate} from '../scripts/migrate-supabase.mjs';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_test'};
test('switch is explicit and fails closed',()=>{
 const blob={};
 assert.equal(selectStorage(blob,env),blob);
 assert.throws(()=>selectStorage(blob,{GSPORT_STORAGE:'bad'}));
 assert.throws(()=>selectStorage(blob,{GSPORT_STORAGE:'supabase'}));
 assert.throws(()=>createSupabaseStorage({...env,SUPABASE_URL:'https://example.supabase.co.evil'}));
 assert.throws(()=>createSupabaseStorage({...env,SUPABASE_SECRET_KEY:'sb_publishable_test'}));
});
test('RPC keeps TTL and conditional writes, lists every page',async()=>{
 const calls=[];
 const db=createSupabaseStorage(env,async(url,opts)=>{
  assert.equal(url,env.SUPABASE_URL+'/rest/v1/rpc/gsport_v1');
  assert.equal(opts.headers.apikey,env.SUPABASE_SECRET_KEY);
  const arg=JSON.parse(opts.body);calls.push(arg);
  return Response.json(arg.op==='list'?arg.after_key?['a/999']:Array.from({length:100},(_,i)=>'a/'+(100+i)):
   arg.op==='read'?null:arg.op==='remove'?true:{etag:'new'});
 });
 assert.equal(await db.read('a/1'),null);
 await db.write('a/1',{v:1},'old',730);
 assert.deepEqual(calls[1],{op:'write',path:'a/1',expected:'old',days:730,doc:{v:1}});
 await db.remove('a/1','new');assert.equal(calls[2].expected,'new');
 assert.equal((await db.listPaths('a/')).length,101);
 assert.equal(calls.at(-1).after_key,'a/199');
});
test('failures never look like missing records or leak response bodies',async()=>{
 for(const status of [409,403,500,200]){
  const db=createSupabaseStorage(env,async()=>new Response('private',{status}));
  await assert.rejects(db.read('a'),status===409?/precondition/:/^Error: storage_(http_\d+|invalid_json)$/);
 }
});
test('migration preserves expiry and stops on conflicts or unknown retention',async()=>{
 const source={listPaths:async()=>['a.json'],read:async()=>({profile:{v:1},etag:'1'})};
 const expiry=new Date(Date.now()+86400000);
 const head=async()=>({expiresAt:expiry,etag:'1'});
 let copy=null,writes=0;
 const target={...source,read:async()=>copy,importRecord:async(_,profile,expiresAt)=>{writes++;copy={profile,expiresAt}}};
 assert.equal(await migrate(source,target,head),1);
 assert.equal(copy.expiresAt,expiry.toISOString());
 assert.equal(await migrate(source,target,head),1);
 copy.profile.v=2;
 await assert.rejects(migrate(source,target,head),/mismatch/);
 await assert.rejects(migrate(source,target,async()=>({etag:'1'})),/lifetime/);
 assert.equal(writes,1);
});

test('batch read uses one service RPC, ordered nullable rows and preserves write CAS; rejects malformed batches',async()=>{
 const calls=[],rows=[{profile:{v:1},etag:'a'},null,{profile:{v:2},etag:'b'}];
 const db=createSupabaseStorage(env,async(url,opts)=>{
  calls.push({url,body:JSON.parse(opts.body)});
  return Response.json(url.endsWith('/gsport_read_many_v1')?rows:{etag:'next'});
 });
 assert.deepEqual(await db.readMany(['a','missing','b']),rows);
 assert.equal(calls.length,1);assert.equal(calls[0].url,env.SUPABASE_URL+'/rest/v1/rpc/gsport_read_many_v1');
 assert.deepEqual(calls[0].body,{paths:['a','missing','b']});
 await db.write('a',{v:3},rows[0].etag);assert.equal(calls[1].body.expected,'a');
 await assert.rejects(db.readMany([]),/invalid_paths/);await assert.rejects(db.readMany(Array(9).fill('a')),/invalid_paths/);
 for(const bad of [null,[null],[null,null,{}],[null,null,{etag:'x'}]]){
  const broken=createSupabaseStorage(env,async()=>Response.json(bad));
  await assert.rejects(broken.readMany(['a','b','c']),/invalid_response/);
 }
});
