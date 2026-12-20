import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindDaily} from '../lib/daily.mjs';
import {publishBoundEntry,publishGroupEntry,entryCommand,refreshBoundChannelEntry} from '../lib/entry.mjs';
test('only bound group gets one entry message and silent pin; no unpin',async()=>{
 const rows=new Map(),calls=[];let seq=0;
 const db={read:async k=>rows.get(k)||null,write:async(k,v,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(v),etag:String(++seq)})}};
 const send=async(token,method,body)=>{calls.push({method,body});if(method==='getChatMember')return {status:'administrator'};if(method==='getMe')return {id:123,username:'FitBot'};if(method==='sendMessage')return {message_id:42};if(method==='pinChatMessage')return true;throw Error('unexpected')};
 const orig=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{
  assert.equal((await publishBoundEntry('test',{db,send})).status,'not_bound');
  await bindDaily({from:{id:99},chat:{type:'supergroup',id:-123},message_thread_id:6},'test',db,send);
  assert.equal((await publishBoundEntry('test',{db,send})).status,'pinned');
  const post=calls.find(x=>x.method==='sendMessage');assert.equal(post.body.chat_id,-123);assert.equal(post.body.message_thread_id,undefined);assert.equal(post.body.reply_markup.inline_keyboard[0][0].url,'https://t.me/FitBot?start=consult');
  assert.deepEqual(calls.find(x=>x.method==='pinChatMessage').body,{chat_id:-123,message_id:42,disable_notification:true});
  assert.equal((await publishBoundEntry('test',{db,send})).status,'already_pinned');
  assert.equal(calls.filter(x=>x.method==='sendMessage').length,1);
 }finally{if(orig===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=orig}
});
test('failed pin keeps the message and retries it without creating duplicate; no unauthorized post',async()=>{
 const rows=new Map();let seq=0,sent=0,pins=0,allow=false;
 const db={read:async k=>rows.get(k)||null,write:async(k,v,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(v),etag:String(++seq)})}};
 const send=async(token,method)=>{if(method==='getChatMember')return {status:'administrator'};if(method==='getMe')return {id:123,username:'FitBot'};if(method==='sendMessage'){sent++;return {message_id:77}}if(method==='pinChatMessage'){pins++;if(!allow)throw Error('no right');return true}};
 assert.equal((await publishGroupEntry('t',-1,{db,send,owner:null})).status,'not_bound');assert.equal(sent,0);
 assert.equal((await publishGroupEntry('t',-1,{db,send,owner:99})).status,'posted_not_pinned');
 allow=true;assert.equal((await publishGroupEntry('t',-1,{db,send,owner:99,manual:true})).status,'pinned');assert.equal(sent,1);assert.equal(pins,2);assert.equal(entryCommand('/pin_entry@Other','FitBot'),false);
});

test('existing channel menu is edited in place exactly once, adds booking deep link',async()=>{
 const rows=new Map(),calls=[];let seq=0;
 const db={read:async k=>rows.get(k)||null,write:async(k,v,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(v),etag:String(++seq)})}};
 const send=async(token,method,body)=>{calls.push({method,body});if(method==='getChat')return {id:-100222,type:'channel'};if(method==='getChatMember')return body.user_id===99?{status:'creator'}:{status:'administrator',can_post_messages:true,can_edit_messages:true};if(method==='getMe')return {id:123,username:'FitBot'};if(method==='sendMessage')return {message_id:42};if(method==='pinChatMessage')return true;if(method==='editMessageText')return {message_id:42};throw Error('unexpected')};
 const {bindDestination}=await import('../lib/daily.mjs');
 await bindDestination('test',{chatId:-100222,chatType:'channel',owner:99},db);await publishGroupEntry('test',-100222,{db,send,owner:99,channel:true});
 const key=[...rows.keys()].find(k=>k.startsWith('entry/'));delete rows.get(key).profile.menuVersion;
 assert.equal((await refreshBoundChannelEntry('test',{db,send,owner:99})).status,'pinned');
 const edit=calls.find(x=>x.method==='editMessageText');assert.equal(edit.body.message_id,42);assert.equal(edit.body.reply_markup.inline_keyboard[2][0].url,'https://t.me/FitBot?start=book');assert.equal(calls.filter(x=>x.method==='sendMessage').length,1);
 assert.equal((await refreshBoundChannelEntry('test',{db,send,owner:99})).status,'already_pinned');assert.equal(calls.filter(x=>x.method==='editMessageText').length,1);
});


test('legacy menu cleanup targets only the known bot message and is idempotent',async()=>{
 const {removeLegacyEntry}=await import('../lib/entry.mjs');
 const rows=new Map(),calls=[];let seq=0;
 const db={read:async k=>rows.get(k)||null,write:async(k,v,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(v),etag:String(++seq)})}};
 const send=async(t,method,body)=>{calls.push({method,body});if(method==='getChatMember')return {status:'creator'};if(method==='getMe')return {id:123,username:'FitBot'};if(method==='sendMessage')return {message_id:42};if(method==='pinChatMessage')return true;if(method==='deleteMessage')throw Error('too old');if(method==='unpinChatMessage'||method==='editMessageReplyMarkup'){assert.equal(body.message_id,42);assert.equal(body.chat_id,-123);return true}throw Error('unexpected')};
 await publishGroupEntry('test',-123,{db,send,owner:99});
 assert.equal((await removeLegacyEntry('test',-123,{db,send,owner:99})).status,'unpinned');
 assert.equal((await removeLegacyEntry('test',-123,{db,send,owner:99})).status,'removed');
 assert.equal(calls.filter(c=>c.method==='unpinChatMessage').length,1);
 assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);
 assert.equal((await removeLegacyEntry('test',-555,{db,send,owner:99})).status,'not_found');
});
