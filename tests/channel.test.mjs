import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connectChannel} from '../lib/channel.mjs';
import {bindDaily,publishDaily} from '../lib/daily.mjs';

test('channel switch requires authenticated owner, private channel and rights, then switches the daily destination and pins one app entry',async()=>{
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 const rows=new Map(),calls=[];let seq=0,mid=41,publicChannel=false,allowPin=false,allowRights=true;
 const db={read:async k=>rows.get(k)||null,write:async(k,v,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(v),etag:String(++seq)})}};
 const send=async(token,method,body)=>{
  calls.push({method,body});
  if(method==='getChat')return {id:-100222,title:'Gsport Fitness',type:'channel',...(allowPin?{pinned_message:{message_id:mid}}:{}),...(publicChannel?{username:'public'}:{})};
  if(method==='getChatMember')return body.user_id===99?{status:'creator'}:{status:'administrator',can_post_messages:allowRights,can_edit_messages:allowRights};
  if(method==='getMe')return {id:123,username:'FitBot'};
  if(method==='sendMessage')return {message_id:++mid,chat:{id:body.chat_id},text:body.text};
  if(method==='pinChatMessage')return allowPin;
  throw Error('unexpected '+method);
 };
 const m={from:{id:99},chat:{id:99,type:'private'},text:'Подключить FITNESS AI',forward_origin:{type:'channel',chat:{type:'channel',id:-100222},message_id:8}};
 const binding=()=>[...rows.entries()].find(([k])=>k.startsWith('daily/v1/')&&k.split('/').length===3)?.[1]?.profile;
 try{
  await bindDaily({from:{id:99},chat:{type:'supergroup',id:-111}},'test',db,send);
  const before=calls.length;
  assert.equal((await connectChannel({...m,from:{id:98},chat:{id:98,type:'private'}},'test',{db,send})).status,'ignored');
  assert.equal((await connectChannel({...m,forward_origin:undefined},'test',{db,send})).status,'choose_channel');
  assert.equal(calls.length,before);
  publicChannel=true;assert.equal((await connectChannel(m,'test',{db,send})).status,'not_private_channel');
  publicChannel=false;allowRights=false;assert.equal((await connectChannel(m,'test',{db,send})).status,'bot_not_admin');
  allowRights=true;allowPin=true;
  const shared={...m,text:undefined,forward_origin:undefined,chat_shared:{request_id:734021,chat_id:-100222}};
  const connected=await connectChannel(shared,'test',{db,send});assert.equal(connected.status,'connected');assert.equal(connected.title,'Gsport Fitness');
  const checked=await connectChannel({...m,text:'Проверить канал',forward_origin:undefined},'test',{db,send});assert.equal(checked.status,'connected');
  assert.equal(binding().chatId,-100222);assert.equal(binding().chatType,'channel');
  await connectChannel({...m,text:'Восстановить меню канала',forward_origin:undefined},'test',{db,send});
  assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);assert.equal(connected.link,'https://t.me/c/222/42');assert.equal(connected.app.pinConfirmed,true);
  let posts=0;const fetcher=async(url,opts)=>{posts++;assert.equal(opts.body.get('chat_id'),'-100222');return Response.json({ok:true})};
  const date=new Date('2026-12-20T00:00:00Z');
  publicChannel=true;assert.equal((await publishDaily('test',date,db,send,fetcher)).status,'channel_not_verified');assert.equal(posts,0);
  publicChannel=false;assert.equal((await publishDaily('test',date,db,send,fetcher)).status,'published');assert.equal(posts,1);
  assert.equal((await publishDaily('test',date,db,send,fetcher)).status,'already_sent');assert.equal(posts,1);
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});

test('publication deep link only opens the private owner picker and cannot switch by itself',async()=>{
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 const db={};const send=async()=>assert.fail('unexpected API request');
 const m={text:'/start gsport_channel',from:{id:99},chat:{id:99,type:'private'}};
 try{
  const open=msg=>connectChannel(msg,'test',{db,send});
  assert.equal((await open(m)).status,'choose_channel');
  assert.equal((await open({...m,from:{id:10},chat:{id:10,type:'private'}})).status,'ignored');
  assert.equal((await open({...m,chat:{id:-1,type:'group'}})).status,'ignored');
  assert.equal(await open({...m,text:'/start'}),null);
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
