import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {coachDashboard,coachAction} from '../lib/coachapp.mjs';
import {miniDashboard} from '../lib/miniapp.mjs';
import {clubPath,clubUpdate} from '../lib/club.mjs';
import {loadFinance,account} from '../lib/finance.mjs';
import handler from '../api/miniapp.js';
const token='coach-test-token';
const withOwner=async fn=>{const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';try{await fn()}finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}};
function fake(){const rows=new Map();let n=0;const sent=[];const db={read:async k=>rows.get(k),write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})}};const send=async(t,method,body)=>{sent.push(body);return {}};const run=(op,fields={})=>coachAction(token,99,{op,confirm:true,...fields},{db,send});return {db,sent,run}}
test('owner only, signed Telegram non-owner cannot access or mutate coach API',()=>withOwner(async()=>{
 const {db}=fake();await assert.rejects(coachDashboard(token,1,db),{status:403});await assert.rejects(coachAction(token,1,{op:'new_client',name:'X',confirm:true},{db}),{status:403});
 const oldToken=process.env.TELEGRAM_BOT_TOKEN,oldEnv=process.env.VERCEL_ENV;process.env.TELEGRAM_BOT_TOKEN=token;process.env.VERCEL_ENV='production';
 try{
  const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:1})});
  p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(token).digest()).update([...p].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));
  for(const action of ['coach_dashboard','coach_action']){const r=await handler.fetch(new Request('https://test.example/api/miniapp',{method:'POST',body:JSON.stringify({initData:p.toString(),action,op:'new_client',id:99,confirm:true})}));assert.equal(r.status,403);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(Object.keys(await r.json()),['error'])}
 }finally{if(oldToken===undefined)delete process.env.TELEGRAM_BOT_TOKEN;else process.env.TELEGRAM_BOT_TOKEN=oldToken;if(oldEnv===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=oldEnv}
}));
test('manual card created once, no duplicate by name, finance idempotency and attendance shared with bot',()=>withOwner(async()=>{
 const {db,run}=fake();const nonce=randomUUID();await run('new_client',{name:'Алекс',nonce});const c=(await coachDashboard(token,99,db)).clients[0].code;
 await run('new_client',{name:'Алекс',nonce});await assert.rejects(run('new_client',{name:'Алекс',nonce:randomUUID()}),{status:409});assert.equal((await coachDashboard(token,99,db)).clients.length,1);
 await assert.rejects(coachAction(token,99,{op:'pack',code:c},{db}),{status:400});
 const p={code:c,nonce:randomUUID(),units:'5',price:'5000',paid:'3000'};await run('pack',p);await run('pack',p);await assert.rejects(run('pack',{...p,paid:'4000'}),{status:409});
 const pay={code:c,nonce:randomUUID(),paid:'2000'};await run('payment',pay);await run('payment',pay);
 await assert.rejects(run('payment',{...pay,nonce:randomUUID()}),{status:409});
 const row=await db.read(clubPath(token));row.profile.slots.push({id:'past',at:Date.now()-3600000,booked:c,attended:false});await db.write(clubPath(token),row.profile,row.etag);
 await run('attend',{code:c,slot:'past'});await run('attend',{code:c,slot:'past'});
 // Marking the same slot via the old Telegram cabinet cannot charge again.
 await clubUpdate({callback_query:{id:'x',data:'club:co:att:past',from:{id:99},message:{chat:{type:'private',id:99},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 const a=account(await loadFinance(token,db),c);assert.equal(a.units,4);assert.equal(a.paid,5000);assert.equal(a.visits,1);
 const manual={code:c,nonce:randomUUID()};await run('manual_visit',manual);await run('manual_visit',manual);assert.equal(account(await loadFinance(token,db),c).units,3);
}));
test('owner edits shared schedule, assigns program, does not expose other account data',()=>withOwner(async()=>{
 const {db,run,sent}=fake();await clubUpdate({callback_query:{id:'x',data:'club:join',from:{id:1},message:{chat:{type:'private',id:1},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 const code=(await coachDashboard(token,99,db)).clients[0].code;await run('program',{code,program:'Тренировка A'});assert.equal((await miniDashboard(token,1,db)).program,'Тренировка A');assert.equal((await miniDashboard(token,2,db)).program,null);
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now()+86400000*2);
 await run('slots_add',{times:day+' 10:00, 12:00'});await run('slots_add',{times:day+' 10:00, 12:00'});
 let slots=(await coachDashboard(token,99,db)).slots;assert.equal(slots.length,2);
 await run('book',{code,slot:slots[0].id});await assert.rejects(run('attend',{code,slot:slots[0].id}),{status:409});
 assert.equal((await miniDashboard(token,2,db)).slots.length,1);await assert.rejects(run('delete_slot',{slot:slots[0].id}),{status:409});
 await run('move',{code,slot:slots[0].id,next:slots[1].id});slots=(await coachDashboard(token,99,db)).slots;assert.equal(slots[0].client,null);assert.equal(slots[1].client,code);
 await run('delete_slot',{slot:slots[0].id});assert.equal((await coachDashboard(token,99,db)).slots.length,1);assert.equal(sent.length,3);assert.ok(sent.every(x=>x.chat_id===1))
}));

test('publication status is owner-only and does not include the Telegram destination ID',()=>withOwner(async()=>{
 const {bindDestination}=await import('../lib/daily.mjs');
 const {db}=fake();
 assert.equal((await coachDashboard(token,99,db)).publication,'none');
 await bindDestination(token,{owner:99,chatId:-10012345,chatType:'channel'},db);
 const result=await coachDashboard(token,99,db);
 assert.equal(result.publication,'channel');
 assert.ok(!JSON.stringify(result).includes('-10012345'));
 assert.equal((await miniDashboard(token,1,db)).publication,undefined);
}));
