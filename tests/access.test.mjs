import {test} from 'node:test';
import assert from 'node:assert/strict';
import {memberAccess,claimConsultation} from '../lib/access.mjs';
import {bindDestination} from '../lib/daily.mjs';
import {storage} from '../lib/memory.mjs';
import {secretFor,localConsultationReply} from '../lib/bot.mjs';
import handler from '../api/telegram.js';
function fake(){
 const rows=new Map();let version=0;
 return {db:{read:async p=>rows.get(p)||null,write:async(p,profile,etag)=>{if(rows.get(p)?.etag!==etag)throw Error('stale');rows.set(p,{profile:structuredClone(profile),etag:String(++version)})},remove:async(p,etag)=>{assert.equal(rows.get(p)?.etag,etag);rows.delete(p)}},rows};
}
test('membership checks use the bound destination, reject departed users and fail closed',async()=>{
 const {db}=fake(),token='test-token',env={FITNESS_MEMBERS_ONLY:'1',ADMIN_TELEGRAM_CHAT_ID:'99'};
 const send=async(t,method,body)=>{assert.equal(method,'getChatMember');assert.equal(body.chat_id,-100123);return body.user_id===1?{status:'member'}:body.user_id===2?{status:'restricted',is_member:true}:body.user_id===3?{status:'left'}:{status:'restricted',is_member:false}};
 assert.equal(await memberAccess(token,99,{db,send,env}),'allowed');
 assert.equal(await memberAccess(token,1,{db,send,env}),'unavailable');
 await bindDestination(token,{chatId:-100123,owner:99,chatType:'channel'},db);
 assert.equal(await memberAccess(token,1,{db,send,env}),'allowed');
 assert.equal(await memberAccess(token,2,{db,send,env}),'allowed');
 assert.equal(await memberAccess(token,3,{db,send,env}),'denied');
 assert.equal(await memberAccess(token,4,{db,send,env}),'denied');
 assert.equal(await memberAccess(token,1,{db,send:async()=>{throw Error('network')},env}),'unavailable');
});
test('parallel duplicate consultation claims allow exactly one call',async()=>{
 const {db,rows}=fake();
 const results=await Promise.all([claimConsultation('test',100,db),claimConsultation('test',100,db)]);
 assert.deepEqual(results.sort(),['claimed','duplicate']);
 assert.equal(rows.size,1);
 assert.equal(await claimConsultation('test',101,db),'claimed');
 assert.equal(await claimConsultation('other-token',100,db),'claimed');
});
test('legacy clients have membership, deduplication and per-user quota at the real webhook',async()=>{
 const {db}=fake(),oldStorage={...storage},oldEnv={...process.env},oldFetch=globalThis.fetch;
 const token='test-token',sent=[];let calls=0;
 Object.assign(storage,db);
 Object.assign(process.env,{TELEGRAM_BOT_TOKEN:token,AI_GATEWAY_API_KEY:'fake',FITNESS_MEMBERS_ONLY:'1',ADMIN_TELEGRAM_CHAT_ID:'99',FITNESS_TEXT_DAILY_LIMIT:'1'});
 delete process.env.FITNESS_V2_ENABLED;delete process.env.FITNESS_V2_PILOT;
 await bindDestination(token,{chatId:-100123,owner:99,chatType:'channel'},db);
 globalThis.fetch=async(url,opts)=>{
  if(url.endsWith('/getMe'))return Response.json({ok:true,result:{username:'FitBot'}});
  if(url.endsWith('/getChatMember'))return Response.json({ok:true,result:{status:JSON.parse(opts.body).user_id===1?'member':'left'}});
  if(url.endsWith('/sendMessage')){sent.push(JSON.parse(opts.body));return Response.json({ok:true,result:{}})}
  if(url.includes('ai-gateway')){calls++;return Response.json({choices:[{message:{content:'Ответ'}}]})}
  throw Error('unexpected');
 };
 const run=(id,update_id)=>handler.fetch(new Request('https://test.example/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':secretFor(token)},body:JSON.stringify({update_id,message:{message_id:update_id,chat:{type:'private',id},from:{id},text:'Креатин'}})}));
 try{
  await run(2,1);assert.equal(calls,0);assert.match(sent.at(-1).text,/участникам/);
  await run(1,2);assert.equal(calls,1);
  const before=sent.length;await run(1,2);assert.equal(calls,1);assert.equal(sent.length,before);
  await run(1,3);assert.equal(calls,1);assert.match(sent.at(-1).text,/Лимит/);
 }finally{Object.assign(storage,oldStorage);globalThis.fetch=oldFetch;for(const k of ['TELEGRAM_BOT_TOKEN','AI_GATEWAY_API_KEY','FITNESS_MEMBERS_ONLY','ADMIN_TELEGRAM_CHAT_ID','FITNESS_TEXT_DAILY_LIMIT','FITNESS_V2_ENABLED','FITNESS_V2_PILOT']){if(oldEnv[k]===undefined)delete process.env[k];else process.env[k]=oldEnv[k]}}
});

test('simple greetings and thanks are answered locally, but follow-up confirmations reach AI',()=>{
 assert.ok(localConsultationReply('Привет!'));
 assert.ok(localConsultationReply('Спасибо большое!'));
 assert.equal(localConsultationReply('Да'),null);
 assert.equal(localConsultationReply('Привет, сколько нужно тренироваться?'),null);
});
