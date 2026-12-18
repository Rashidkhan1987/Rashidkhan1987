import {test} from 'node:test';import assert from 'node:assert/strict';
import {dialogPath,dialogCommand,handleDialog,priorReply,rememberReply,quotedReply} from '../lib/dialog.mjs';
function mockDb(){const rows=new Map();let n=0;return {async read(k){return rows.get(k)||null},async write(k,profile,etag,ttl){assert.equal(ttl,1);assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)});},async remove(k,etag){assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}}}
test('short dialog memory is explicitly enabled and isolated',async()=>{
 const db=mockDb(),path=dialogPath('test',-100,1);assert.notEqual(path,dialogPath('test',-100,2));assert.notEqual(path,dialogPath('test',-101,1));
 assert.equal(dialogPath('test',-100,undefined),null);assert.equal(dialogCommand('/dialog_on@Other','FitBot'),null);
 await rememberReply(path,null,'Меню',0,db);assert.equal(await db.read(path),null);
 await handleDialog('dialog_on',path,db);const old=await db.read(path);assert.equal(priorReply(old.profile),null);
 await rememberReply(path,old,'Меню на день: овсянка',4,db);
 const saved=await db.read(path);assert.equal(priorReply(saved.profile,4),'Меню на день: овсянка');assert.equal(priorReply(saved.profile,5),null);
 assert.equal(priorReply(saved.profile,4,Date.now()+3*3600000),null);
 assert.equal(await db.read(dialogPath('test',-100,2)),null);
 await handleDialog('dialog_off',path,db);assert.equal(await db.read(path),null);
});
test('Telegram reply context only from this chat and this user or bot',()=>{
 const msg={chat:{id:-100},from:{id:1},reply_to_message:{chat:{id:-100},from:{is_bot:true,username:'FitBot'},text:'Меню'}};
 assert.equal(quotedReply(msg,'FitBot'),'Меню');
 assert.equal(quotedReply({...msg,reply_to_message:{...msg.reply_to_message,chat:{id:-101}}},'FitBot'),null);
 assert.equal(quotedReply({...msg,reply_to_message:{...msg.reply_to_message,from:{id:2}}},'FitBot'),null);
 assert.equal(quotedReply({...msg,reply_to_message:{...msg.reply_to_message,from:{id:1}}},'FitBot'),'Меню');
});

test('webhook continues a separate message only for the consenting client',async()=>{
 const {storage}=await import('../lib/memory.mjs');const {secretFor}=await import('../lib/bot.mjs');const {default:handler}=await import('../api/telegram.js');
 const savedStorage={...storage},db=mockDb();Object.assign(storage,db);
 const originalFetch=globalThis.fetch,oldToken=process.env.TELEGRAM_BOT_TOKEN,oldAuth=process.env.AI_GATEWAY_API_KEY;
 process.env.TELEGRAM_BOT_TOKEN='test-token';process.env.AI_GATEWAY_API_KEY='test-auth';
 const modelMessages=[],sent=[];let next='Меню на день: овсянка, овощи.';
 globalThis.fetch=async(url,opts)=>{
  if(url.endsWith('/getMe'))return Response.json({ok:true,result:{username:'FitBot'}});
  if(url.endsWith('/sendMessage')){sent.push(JSON.parse(opts.body).text);return Response.json({ok:true,result:{}})}
  if(url.includes('ai-gateway')){modelMessages.push(JSON.parse(opts.body).messages);return Response.json({choices:[{message:{content:next}}]})}
  throw Error('unexpected network request');
 };
 let mid=0;
 const run=(text,id=1,extra={})=>handler.fetch(new Request('https://example.test/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':secretFor('test-token')},body:JSON.stringify({message:{message_id:++mid,chat:{type:'supergroup',id:-100},from:{id,is_bot:false},text,...extra}})}));
 try{
  assert.equal((await run('/dialog_on')).status,200);
  assert.equal((await run('Составь меню на день')).status,200);
  next='Рецепты этих блюд.';
  assert.equal((await run('Составь рецепты по плану выше')).status,200);
  assert.match(modelMessages[1][1].content,/Меню на день: овсянка, овощи/);
  assert.equal(modelMessages[1][2].content,'Составь рецепты по плану выше');
  assert.equal((await run('Составь рецепты по плану выше',2)).status,200);assert.equal(modelMessages[2].length,2);
  await run('/dialog_off');await run('Составь рецепты по плану выше');assert.equal(modelMessages[3].length,2);
  await run('Как приготовить?',2,{reply_to_message:{chat:{id:-100},from:{is_bot:true,username:'FitBot'},text:'Меню с гречкой'}});assert.match(modelMessages[4][1].content,/Меню с гречкой/);
 }finally{Object.assign(storage,savedStorage);globalThis.fetch=originalFetch;if(oldToken===undefined)delete process.env.TELEGRAM_BOT_TOKEN;else process.env.TELEGRAM_BOT_TOKEN=oldToken;if(oldAuth===undefined)delete process.env.AI_GATEWAY_API_KEY;else process.env.AI_GATEWAY_API_KEY=oldAuth;}
});
