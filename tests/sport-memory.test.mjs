import {test} from 'node:test';
import assert from 'node:assert/strict';
import {memoryAction,coachMemory} from '../lib/sport-memory.mjs';
import {rememberTopic,profilePath,safeProfile} from '../lib/memory.mjs';
import {dialogPath} from '../lib/dialog.mjs';
import {clubPath} from '../lib/club.mjs';
function mock(){let n=0;const rows=new Map();return {rows,read:async k=>rows.get(k)||null,write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})},remove:async(k,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}}}
test('compact memory consent, strict fields, topic expiry, coach permission, revocation and isolation',async()=>{
 const db=mock(),token='test',id=42,coach=99,code='abcdef1234567890',p=profilePath(token,id,id);
 const previous=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID=String(coach);
 try{
  await assert.rejects(memoryAction(token,id,{op:'enable'},db),/согласие/);
  await assert.rejects(memoryAction(token,id,{op:'edit',field:'goal',value:'набор мышечной массы'},db),/включи/);
  await db.write(dialogPath(token,id,id),{version:2,turns:[{question:'Secret'}]},undefined);
  await memoryAction(token,id,{op:'enable',confirm:true},db);
  assert.equal(await db.read(dialogPath(token,id,id)),null);
  await memoryAction(token,id,{op:'edit',field:'nutrition',value:'веганское'},db);
  await assert.rejects(memoryAction(token,id,{op:'edit',field:'address',value:'Secret'},db),/Недопустимый/);
  await rememberTopic(p,await db.read(p),'Я тренируюсь 3 раза в неделю',db);
  await rememberTopic(p,await db.read(p),'Креатин, мой адрес Secret',db);
  assert.equal(safeProfile((await db.read(p)).profile).attrs.frequency,'3 в неделю');
  assert.doesNotMatch(JSON.stringify(await db.read(p)),/Secret|мой адрес/);
  assert.deepEqual((await memoryAction(token,777,{op:'view'},db)).attrs,{});
  await db.write(clubPath(token),{members:{[code]:{id,until:Date.now()+3600000}}},undefined);
  assert.deepEqual(await coachMemory(token,coach,code,db),{shared:false});
  await assert.rejects(coachMemory(token,id,code,db),/тренеру/);
  await memoryAction(token,id,{op:'coach',enabled:true,confirm:true},db);
  const shared=await coachMemory(token,coach,code,db);assert.equal(shared.shared,true);assert.equal(shared.attrs.nutrition,'веганское');assert.equal(shared.topics,undefined);
  await memoryAction(token,id,{op:'coach',enabled:false,confirm:true},db);assert.equal((await coachMemory(token,coach,code,db)).shared,false);
  const row=await db.read(p);row.profile.topicDates['креатин']=Date.now()-31*86400000;assert.ok(!safeProfile(row.profile).topics.includes('креатин'));
  await memoryAction(token,id,{op:'edit',field:'nutrition',value:null},db);assert.equal((await memoryAction(token,id,{op:'view'},db)).attrs.nutrition,undefined);
  await memoryAction(token,id,{op:'delete',confirm:true},db);assert.equal(await db.read(p),null);
  assert.equal((await coachMemory(token,coach,code,db)).shared,false);
 }finally{if(previous===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=previous}
});
