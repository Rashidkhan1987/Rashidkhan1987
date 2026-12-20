import {test} from 'node:test';import assert from 'node:assert/strict';
import {articleFor,articleImage,bindDaily,publishDaily,isDailyBind} from '../lib/daily.mjs';
import handler from '../api/daily.js';
test('daily dates are Sakhalin dates and PNG is valid header',()=>{
 const a=articleFor(new Date('2026-12-19T21:00:00Z'));assert.equal(a.key,'2026-12-20');assert.equal(a.title,'BCAA');assert.match(a.caption,/Польза/);assert.match(a.caption,/Риски и ограничения/);assert.match(a.caption,/https:\/\/ods\.od\.nih\.gov/);assert.notEqual(a.title,articleFor(new Date('2026-12-20T21:00:00Z')).title);const img=articleImage(a.index);assert.equal(img.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.ok(img.length>1000);
});
test('only designated administrator may bind group; article sent once and only to bound group',async()=>{
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 const rows=new Map();let n=0;const db={read:async p=>rows.get(p)||null,write:async(p,v,etag)=>{assert.equal(rows.get(p)?.etag,etag);rows.set(p,{profile:v,etag:String(++n)})}};
 const send=async()=>({status:'administrator'}),msg=(id,type='supergroup')=>({from:{id},chat:{type,id:-123}});
 let count=0;const fetcher=async(url,o)=>{count++;assert.match(url,/sendPhoto$/);assert.equal(o.body.get('chat_id'),'-123');assert.ok(o.body.get('photo') instanceof Blob);assert.match(o.body.get('caption'),/BCAA/);return Response.json({ok:true});};
 const now=new Date('2026-12-19T21:00:00Z');
 try{assert.equal(isDailyBind('/daily_bind@Other','FitBot'),false);assert.equal(isDailyBind('/daily_bind@FitBot','FitBot'),true);assert.equal((await publishDaily('test',now,db,send,fetcher)).status,'not_bound');assert.equal(await bindDaily(msg(3),'test',db,send),false);assert.equal(await bindDaily(msg(99),'test',db,async()=>({status:'member'})),false);assert.equal(await bindDaily(msg(99),'test',db,send),true);
 assert.equal((await publishDaily('test',now,db,send,fetcher)).status,'published');assert.equal((await publishDaily('test',now,db,send,fetcher)).status,'already_sent');assert.equal(count,1);
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old;}
});
test('daily route rejects unauthenticated calls',async()=>{const r=await handler.fetch(new Request('https://test.example/api/daily'));assert.equal(r.status,401)});

test('explicit rejection permits retry, ambiguous delivery does not',async()=>{
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 const rows=new Map();let n=0;
 const db={read:async p=>rows.get(p)||null,write:async(p,v,etag)=>{assert.equal(rows.get(p)?.etag,etag);rows.set(p,{profile:v,etag:String(++n)})},remove:async(p,etag)=>{assert.equal(rows.get(p)?.etag,etag);rows.delete(p)}};
 const send=async()=>({status:'administrator'}),now=new Date('2026-12-19T21:00:00Z'),tomorrow=new Date('2026-12-20T21:00:00Z');
 try{
  await bindDaily({from:{id:99},chat:{type:'supergroup',id:-123}},'test',db,send);
  await assert.rejects(publishDaily('test',now,db,send,async()=>Response.json({ok:false},{status:429})));
  assert.equal((await publishDaily('test',now,db,send,async()=>Response.json({ok:true}))).status,'published');
  await assert.rejects(publishDaily('test',tomorrow,db,send,async()=>{throw Error('timeout')}));
  assert.equal((await publishDaily('test',tomorrow,db,send,async()=>{throw Error('must not retry')})).status,'already_sent');
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old;}
});

