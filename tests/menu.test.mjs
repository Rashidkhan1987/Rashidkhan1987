import {test} from 'node:test';
import assert from 'node:assert/strict';
import {default as handler} from '../api/telegram.js';
import {secretFor} from '../lib/bot.mjs';
import {storage,profilePath} from '../lib/memory.mjs';
import {dialogPath} from '../lib/dialog.mjs';
import {sharePath,mayShare} from '../lib/privacy.mjs';
import {labels} from '../lib/menu.mjs';

test('private onboarding without commands or keyboard: independent consent, no AI or storage on entry',async()=>{
 const oldStorage={...storage},oldFetch=globalThis.fetch,oldEnv={...process.env},rows=new Map();
 let seq=0,calls=0,mid=0;
 Object.assign(storage,{
  read:async k=>rows.get(k)||null,
  write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++seq)})},
  remove:async(k,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}
 });
 const token='test-token',sent=[];
 process.env.TELEGRAM_BOT_TOKEN=token;process.env.AI_GATEWAY_API_KEY='fake';process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 globalThis.fetch=async(url,opts)=>{
  if(url.endsWith('/getMe'))return Response.json({ok:true,result:{username:'FitBot'}});
  if(url.endsWith('/sendMessage')){sent.push(JSON.parse(opts.body));return Response.json({ok:true,result:{}})}
  if(url.includes('ai-gateway')){calls++;return Response.json({choices:[{message:{content:'Спортивный совет.'}}]})}
  throw Error('unexpected');
 };
 const run=async(text,id=1,type='private')=>{
  const r=await handler.fetch(new Request('https://test.example/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':secretFor(token)},body:JSON.stringify({message:{message_id:++mid,chat:{type,id:type==='private'?id:-42},from:{id,is_bot:false},text}})}));
  assert.equal(r.status,200);
 };
 const pp=profilePath(token,1,1),dp=dialogPath(token,1,1),sp=sharePath(token,1);
 const personalRows=()=>[...rows.keys()].filter(k=>!k.startsWith('fitness-quota/')&&!k.startsWith('ai-usage/')).length;
 const noKeyboard=()=>assert.ok(sent.at(-1).reply_markup.remove_keyboard||sent.at(-1).reply_markup.inline_keyboard[0][0].callback_data==='context:settings');
 try{
  await run('/start consult');
  assert.equal(personalRows(),0);assert.equal(calls,0);assert.match(sent.at(-1).text,/Просто напиши свой вопрос/);noKeyboard();assert.doesNotMatch(sent.at(-1).text,/\/(?:ask|start|memory|dialog|share)|администратор/i);
  await run('Как связаться с тренером?');assert.match(sent.at(-1).text,/https:\/\/t\.me\/Rashidos/);assert.equal(personalRows(),0);assert.equal(calls,0);noKeyboard();
  await run('Для чего нужен креатин?');assert.equal(calls,1);assert.equal(personalRows(),0);assert.equal(sent.at(-1).chat_id,1);noKeyboard();
  await run(labels.memoryOn,1,'group');assert.equal(personalRows(),0);
  await run(labels.memoryOn);assert.equal(personalRows(),0);assert.match(sent.at(-1).text,/90 дней/);noKeyboard();await run(labels.memoryConsent);assert.ok(rows.has(pp));assert.ok(rows.has(dp));assert.ok(!rows.has(sp));
  await run('Креатин');assert.equal(calls,2);assert.match(rows.get(dp).profile.reply,/Спортивный совет/);
  await run(labels.memoryConsent);assert.match(rows.get(dp).profile.reply,/Спортивный совет/);
  await run(labels.shareConfirm);assert.ok(!rows.has(sp));
  await run(labels.shareOn);assert.equal(rows.get(sp).profile.active,false);noKeyboard();assert.match(sent.at(-1).text,/напиши «Согласен на передачу»/);assert.match(sent.at(-1).text,/30 дней/);
  await run('Питание');assert.equal(sent.filter(x=>x.chat_id===99).length,0);
  await run(labels.shareConfirm,2);assert.equal(rows.get(sp).profile.active,false);
  await run(labels.shareConfirm);assert.ok(mayShare(rows.get(sp).profile,99));
  await run(labels.memoryOff);assert.ok(!rows.has(pp));assert.ok(!rows.has(dp));assert.ok(mayShare(rows.get(sp).profile,99));
  await run('Питание');assert.equal(sent.filter(x=>x.chat_id===99).length,1);
  await run(labels.shareOff);assert.ok(!rows.has(sp));await run('Креатин');assert.equal(sent.filter(x=>x.chat_id===99).length,1);
  await run('/start consult');assert.equal(personalRows(),0);assert.equal(calls,5);noKeyboard();const metrics=[...rows].filter(([k])=>k.startsWith('ai-usage/'));assert.equal(metrics.length,1);assert.doesNotMatch(JSON.stringify(metrics),/креатин|Спортивный совет|Питание/i);
 }finally{Object.assign(storage,oldStorage);globalThis.fetch=oldFetch;for(const k of ['TELEGRAM_BOT_TOKEN','AI_GATEWAY_API_KEY','ADMIN_TELEGRAM_CHAT_ID']){if(oldEnv[k]===undefined)delete process.env[k];else process.env[k]=oldEnv[k];}}
});

