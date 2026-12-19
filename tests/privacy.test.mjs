import {test} from 'node:test';import assert from 'node:assert/strict';import {administratorId,personalChat,groupEntry,sharePath,handleShare,copyConsultation} from '../lib/privacy.mjs';
function mockDb(){const rows=new Map();let i=0;return{read:async p=>rows.get(p)||null,write:async(p,profile,etag,ttl)=>{assert.equal(rows.get(p)?.etag,etag);assert.ok(p.startsWith('fitness-quota/')?[2,40].includes(ttl):ttl===1||ttl===30);rows.set(p,{profile:structuredClone(profile),etag:String(++i)})},remove:async(p,etag)=>{assert.equal(rows.get(p)?.etag,etag);rows.delete(p)}}}
test('administrator is a positive private chat id',()=>{assert.equal(administratorId('-100'),null);assert.equal(administratorId('123'),123);assert.equal(personalChat({chat:{type:'private',id:3},from:{id:3}}),true);assert.equal(personalChat({chat:{type:'group',id:-3},from:{id:3}}),false);assert.equal(groupEntry({text:'/consult@OtherBot'},'FitBot'),false)});
test('no forwarding until explicit consent; recipient bound to consent; revocable',async()=>{
 const db=mockDb(),sent=[],send=async(token,method,body)=>sent.push(body),path=sharePath('test',1);
 assert.equal(await copyConsultation('test',99,1,'Вопрос','Ответ',db,send),false);
 await handleShare('share_confirm',path,99,db);
 assert.equal(await copyConsultation('test',99,1,'Вопрос','Ответ',db,send),false);
 await handleShare('share_on',path,99,db);
 assert.equal(await copyConsultation('test',99,1,'Вопрос','Ответ',db,send),false);
 await handleShare('share_confirm',path,99,db);
 assert.equal(await copyConsultation('test',100,1,'Вопрос','Ответ',db,send),false);
 assert.equal(await copyConsultation('test',99,2,'Вопрос','Ответ',db,send),false);
 assert.equal(await copyConsultation('test',99,1,'Вопрос','Ответ',db,send),true);
 assert.equal(sent[0].chat_id,99);assert.match(sent[0].text,/Вопрос:\nВопрос/);assert.match(sent[0].text,/Ответ:\nОтвет/);assert.equal(sent[0].protect_content,true);
 await handleShare('share_off',path,99,db);
 assert.equal(await copyConsultation('test',99,1,'Вопрос','Ответ',db,send),false);assert.equal(sent.length,1);
});
test('API sends replies only privately and admin copies only after consent',async()=>{
 const {default:handler}=await import('../api/telegram.js'),{storage}=await import('../lib/memory.mjs'),{secretFor}=await import('../lib/bot.mjs');
 const oldStorage={...storage},oldFetch=globalThis.fetch,oldEnv={...process.env};Object.assign(storage,mockDb());
 process.env.TELEGRAM_BOT_TOKEN='test-token';process.env.AI_GATEWAY_API_KEY='test-auth';process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 const sent=[];let calls=0;
 globalThis.fetch=async(url,opts)=>{
 if(url.endsWith('/getMe'))return Response.json({ok:true,result:{username:'FitBot'}});
 if(url.endsWith('/sendMessage')){sent.push(JSON.parse(opts.body));return Response.json({ok:true,result:{}})}
 if(url.includes('ai-gateway')){calls++;return Response.json({choices:[{message:{content:'Общий спортивный совет.'}}]})}
 throw Error('unexpected');
 };
 const run=(id,text,type='private')=>handler.fetch(new Request('https://example.test/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':secretFor('test-token')},body:JSON.stringify({message:{message_id:1,chat:{type,id:type==='private'?id:-42},from:{id,is_bot:false},text}})}));
 try{
  await run(1,'Питание');assert.equal(sent.filter(m=>m.chat_id===99).length,0);assert.equal(sent[0].chat_id,1);
  await run(1,'/share_on');await run(1,'/share_confirm');await run(1,'Питание');
  assert.equal(sent.filter(m=>m.chat_id===99).length,1);
  await run(2,'Питание');assert.equal(sent.filter(m=>m.chat_id===99).length,1);
  await run(1,'/share_off');await run(1,'Питание');assert.equal(sent.filter(m=>m.chat_id===99).length,1);
  const before=sent.length;await run(1,'Питание','group');assert.equal(calls,4);assert.equal(sent.length,before);assert.equal(sent.filter(m=>m.chat_id===99).length,1);
  await run(99,'/myid');assert.match(sent.at(-1).text,/99/);
 }finally{Object.assign(storage,oldStorage);globalThis.fetch=oldFetch;for(const k of ['TELEGRAM_BOT_TOKEN','AI_GATEWAY_API_KEY','ADMIN_TELEGRAM_CHAT_ID']){if(oldEnv[k]===undefined)delete process.env[k];else process.env[k]=oldEnv[k];}}
});

