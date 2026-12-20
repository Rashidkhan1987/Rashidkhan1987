import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appHereCommand,appStartCommand,appGroupKeyboard,pinGroupApp,pinBoundGroupApp} from '../lib/group-app.mjs';
import {bindDestination} from '../lib/daily.mjs';
import webhook from '../api/telegram.js';
import {secretFor} from '../lib/bot.mjs';

test('one app entry is pinned only in the verified group, never in an unrelated chat',async()=>{
 const rows=new Map(),calls=[];let n=0,ownerStatus='creator',title='Gsport Fitness',type='supergroup',pin;
 const db={read:async k=>rows.get(k)||null,write:async(k,v,e)=>{assert.equal(rows.get(k)?.etag,e);rows.set(k,{profile:structuredClone(v),etag:String(++n)})}};
 const send=async(t,m,b)=>{calls.push({m,b});if(m==='getChat')return {id:b.chat_id,title,type,...(pin?{pinned_message:{message_id:pin}}:{})};if(m==='getChatMember')return {status:ownerStatus};if(m==='getMe')return {username:'FitBot',has_main_web_app:true};if(m==='sendMessage')return {message_id:12};if(m==='pinChatMessage'){pin=b.message_id;return true}throw Error(m)};
 const options={owner:99,db,send};
 assert.equal((await pinBoundGroupApp('t',options)).status,'not_bound');
 await bindDestination('t',{chatId:-100,owner:99},db);
 title='Other';assert.equal((await pinBoundGroupApp('t',options)).status,'different_group');
 title='Gsport Fitness';ownerStatus='member';assert.equal((await pinBoundGroupApp('t',options)).status,'owner_not_admin');
 ownerStatus='creator';assert.equal((await pinBoundGroupApp('t',options)).status,'pinned');
 assert.equal((await pinBoundGroupApp('t',options)).status,'already_pinned');
 const post=calls.filter(x=>x.m==='sendMessage');assert.equal(post.length,1);assert.equal(post[0].b.reply_markup.inline_keyboard.length,1);
 assert.equal(post[0].b.reply_markup.inline_keyboard[0][0].url,'https://t.me/FitBot?startapp');
 assert.equal(calls.filter(x=>x.m==='pinChatMessage').length,1);
 assert.equal(appGroupKeyboard({username:'FitBot'}).keyboard.inline_keyboard[0][0].url,'https://t.me/FitBot?start=app');
 assert.equal(appHereCommand('/app_here@OtherBot','FitBot'),false);
 assert.equal(appHereCommand('/app_here@FitBot','FitBot'),true);
 assert.equal(appStartCommand('/start app'),true);
});
test('private fallback opens the existing app and normal group messages stay silent',async()=>{
 const oldToken=process.env.TELEGRAM_BOT_TOKEN,oldFetch=globalThis.fetch;process.env.TELEGRAM_BOT_TOKEN='test';let calls=0;
 globalThis.fetch=async(url,o)=>{calls++;assert.match(url,/sendMessage$/);const body=JSON.parse(o.body);assert.equal(body.reply_markup.inline_keyboard[0][0].web_app.url,'https://fitness-ai-bot-kappa.vercel.app/app/');return Response.json({ok:true,result:{}})};
 const run=message=>webhook.fetch(new Request('https://example.test/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':secretFor('test')},body:JSON.stringify({message})}));
 try{
  assert.equal((await run({chat:{type:'private',id:7},from:{id:7},message_id:1,text:'/start app'})).status,200);
  assert.equal((await run({chat:{type:'supergroup',id:-7},from:{id:7},message_id:2,text:'/start app'})).status,200);
  assert.equal((await run({chat:{type:'supergroup',id:-7},from:{id:7},message_id:3,text:'/app_here'})).status,200);
  assert.equal(calls,1);
 }finally{globalThis.fetch=oldFetch;if(oldToken===undefined)delete process.env.TELEGRAM_BOT_TOKEN;else process.env.TELEGRAM_BOT_TOKEN=oldToken;}
});

test('bound private Gsport Fitness channel gets exactly one verified app pin',async()=>{
 const rows=new Map(),calls=[];let n=0,mid,rights=true,publicName=false;
 const db={read:async k=>rows.get(k)||null,write:async(k,v,e)=>{assert.equal(rows.get(k)?.etag,e);rows.set(k,{profile:structuredClone(v),etag:String(++n)})}};
 const send=async(t,m,b)=>{calls.push({m,b});if(m==='getChat')return {id:-100222,title:'Gsport Fitness',type:'channel',...(publicName?{username:'public'}:{}),...(mid?{pinned_message:{message_id:mid}}:{})};if(m==='getChatMember')return b.user_id===99?{status:'creator'}:{status:'administrator',can_post_messages:rights,can_edit_messages:rights};if(m==='getMe')return {id:123,username:'FitBot',has_main_web_app:true};if(m==='sendMessage')return {message_id:42};if(m==='pinChatMessage'){mid=b.message_id;return true}throw Error(m)};
 const opts={owner:99,db,send};
 await bindDestination('t',{chatId:-100222,owner:99,chatType:'channel'},db);
 publicName=true;assert.equal((await pinBoundGroupApp('t',opts)).status,'not_private_channel');
 publicName=false;rights=false;assert.equal((await pinBoundGroupApp('t',opts)).status,'bot_not_admin');
 rights=true;const result=await pinBoundGroupApp('t',opts);assert.equal(result.status,'pinned');assert.equal(result.pinConfirmed,true);
 assert.equal((await pinBoundGroupApp('t',opts)).status,'already_pinned');
 assert.equal(calls.filter(c=>c.m==='sendMessage').length,1);
 assert.equal(calls.filter(c=>c.m==='pinChatMessage').length,1);
});

test('pin checker repairs an unpin, replaces only definitely deleted post, and never duplicates on transient errors',async()=>{
 const rows=new Map(),calls=[];let n=0,pin,live=new Set(),failure=false,seq=40;
 const db={read:async k=>rows.get(k)||null,write:async(k,v,e)=>{assert.equal(rows.get(k)?.etag,e);rows.set(k,{profile:structuredClone(v),etag:String(++n)})}};
 const send=async(t,m,b)=>{
  calls.push({m,b});if(m==='getChat')return {id:-100222,title:'Gsport Fitness',type:'channel',...(pin?{pinned_message:{message_id:pin}}:{})};
  if(m==='getChatMember')return b.user_id===99?{status:'creator'}:{status:'administrator',can_post_messages:true,can_edit_messages:true};
  if(m==='getMe')return {id:123,username:'FitBot'};
  if(m==='sendMessage'){const message_id=++seq;live.add(message_id);return {message_id};}
  if(m==='pinChatMessage'){if(failure)throw new Error('timeout');if(!live.has(b.message_id)){const e=new Error('telegram_pinChatMessage_400');e.telegramMessageMissing=true;throw e;}pin=b.message_id;return true}
  throw Error(m);
 };
 const opts={owner:99,db,send};await bindDestination('t',{chatId:-100222,owner:99,chatType:'channel'},db);
 const first=await pinBoundGroupApp('t',opts);assert.equal(first.status,'pinned');assert.equal(first.pinConfirmed,true);
 pin=undefined;const repin=await pinBoundGroupApp('t',opts);assert.equal(repin.messageId,first.messageId);assert.equal(repin.pinConfirmed,true);
 assert.equal(calls.filter(c=>c.m==='sendMessage').length,1);
 pin=undefined;failure=true;assert.equal((await pinBoundGroupApp('t',opts)).status,'posted_not_pinned');
 assert.equal(calls.filter(c=>c.m==='sendMessage').length,1);
 failure=false;live.delete(first.messageId);const second=await pinBoundGroupApp('t',opts);
 assert.notEqual(second.messageId,first.messageId);assert.equal(second.pinConfirmed,true);
 assert.equal((await pinBoundGroupApp('t',opts)).status,'already_pinned');
 assert.equal(calls.filter(c=>c.m==='sendMessage').length,2);
});
test('pin keeper shares authenticated 15-minute reminders schedule',async()=>{
 const {default:handler}=await import('../api/reminders.js');
 const {readFile}=await import('node:fs/promises');
 assert.equal((await handler.fetch(new Request('https://example.test/api/reminders'))).status,401);
 const cfg=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.equal(cfg.schedules['booking-reminders'].schedule,'*/15 * * * *');
 assert.match(await readFile(new URL('../api/reminders.js',import.meta.url),'utf8'),/pinBoundGroupApp\(token\)/);
});
test('legacy channel post 21 is replaced once and only unpinned after verification',async()=>{
 let pin=21,n=0,record={profile:{status:'pinned',messageId:21,direct:false},etag:'old'};
 const db={read:async()=>record,write:async(k,v,e)=>{assert.equal(e,record.etag);record={profile:v,etag:String(++n)}}};
 let posts=0,unpins=0;
 const send=async(t,m,b)=>{
  if(m==='getChat')return {id:-100222,title:'Gsport Fitness',type:'channel',pinned_message:{message_id:pin,text:'Gsport Fitness'}};
  if(m==='getMe')return {id:123,username:'FitBot'};
  if(m==='getChatMember')return b.user_id===99?{status:'creator'}:{status:'administrator',can_post_messages:true,can_edit_messages:true};
  if(m==='sendMessage'){posts++;assert.ok(b.text.includes('https://t.me/FitBot?start=app'));return {message_id:24}}
  if(m==='pinChatMessage'){pin=b.message_id;return true}
  if(m==='unpinChatMessage'){assert.equal(pin,24);assert.equal(b.message_id,21);unpins++;return true}
  throw Error(m)
 };
 const run=()=>pinGroupApp('t',-100222,{db,send,owner:99});
 assert.equal((await run()).pinConfirmed,true);assert.equal((await run()).status,'already_pinned');
 assert.equal(posts,1);assert.equal(unpins,1);
});
test('Main Mini App activation switches both channel links in place',async()=>{
 let edited;
 const db={read:async()=>({profile:{status:'pinned',direct:false,messageId:24},etag:'old'}),write:async()=>{}};
 const send=async(t,m,b)=>{
 if(m==='getChat')return {id:-100222,title:'Gsport Fitness',type:'channel',pinned_message:{message_id:24}};
 if(m==='getMe')return {id:123,username:'FitBot',has_main_web_app:true};
 if(m==='getChatMember')return b.user_id===99?{status:'creator'}:{status:'administrator',can_post_messages:true,can_edit_messages:true};
 if(m==='editMessageText'){edited=b;return {message_id:24}}
 if(m==='pinChatMessage')return true;
 throw Error(m)};
 const result=await pinGroupApp('t',-100222,{db,send,owner:99});
 assert.equal(result.direct,true);assert.equal(edited.message_id,24);
 assert.ok(edited.text.endsWith('https://t.me/FitBot?startapp'));
 assert.equal(edited.reply_markup.inline_keyboard[0][0].url,'https://t.me/FitBot?startapp');
});
