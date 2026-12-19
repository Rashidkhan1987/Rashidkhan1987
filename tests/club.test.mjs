import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clubUpdate,clubPath,parseSlot,parseSlots,morningReminders,bookingReminders,bookingRoute} from '../lib/club.mjs';
import {fitnessPath} from '../lib/fitness.mjs';
import {validTechniqueVideo,analyzeTechniqueVideo} from '../lib/video.mjs';
import {default as morningHandler} from '../api/morning.js';
function fake(){
 const rows=new Map(),sent=[];let n=0;
 const db={read:async k=>rows.get(k)??null,write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})},remove:async(k,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}};
 const send=async(t,method,body)=>{sent.push({method,...body});return {}};
 const token='club-secret',adminId=99;
 const cb=(action,id=1,type='private')=>({callback_query:{id:String(++n),data:action.startsWith('fit:')?action:'club:'+action,from:{id,is_bot:false},message:{chat:{type,id:type==='private'?id:-10},message_id:n}}});
 const msg=(text,id=1,extras={})=>({message:{text,from:{id,is_bot:false},chat:{type:'private',id},message_id:++n,...extras}});
 const run=(u,fetcher)=>clubUpdate(u,token,{db,send,fetcher,adminId});
 const record=()=>rows.get(clubPath(token))?.profile;
 return {rows,sent,db,send,token,adminId,cb,msg,run,record};
}
test('club consent, no group registration or non-admin coach access, optional summary',async()=>{
 const f=fake();
 assert.equal(await f.run(f.cb('join',1,'group')),false);assert.equal(f.rows.size,0);
 await f.run(f.cb('slots'));assert.equal(f.rows.size,0);
 await f.run(f.cb('coach'));assert.match(f.sent.at(-1).text,/только владельцу/);
 await f.run(f.cb('join'));const [code,m]=Object.entries(f.record().members)[0];assert.equal(m.share,false);assert.equal(m.remind,false);
 await f.db.write(fitnessPath(f.token,1),{expiresAt:Date.now()+10000,workouts:[{date:'2099-01-01',sets:4,exercise:'PRIVATE RECORD'}]});
 await f.run(f.cb('co:client:'+code,99));assert.match(f.sent.at(-1).text,/Сводка не разрешена/);
 await f.run(f.cb('share_terms'));assert.equal(f.record().members[code].share,false);await f.run(f.cb('share_yes'));
 await f.run(f.cb('co:client:'+code,99));assert.match(f.sent.at(-1).text,/4 подходов/);assert.doesNotMatch(f.sent.at(-1).text,/PRIVATE RECORD/);
 await f.run(f.cb('share_terms'));assert.equal(f.record().members[code].share,false);
});
test('trainer creates appointment and assigns programme without joining; clients cannot book twice or cancel others',async()=>{
 const f=fake();const when=new Date(Date.now()+3*86400000);const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(when)+' 18:00';
 assert.ok(parseSlot(parts));assert.equal(parseSlot('2099-02-30 18:00'),null);
 await f.run(f.cb('co:addslot',99));await f.run(f.msg(parts,99));const slot=f.record().slots[0];assert.ok(slot);
 await f.run(f.cb('join',1));await f.run(f.cb('join',2));const code=Object.keys(f.record().members)[0];
 await f.run(f.cb('book:'+slot.id,1));assert.equal(f.record().slots[0].booked,code);
 await f.run(f.cb('book:'+slot.id,2));assert.equal(f.record().slots[0].booked,code);assert.match(f.sent.at(-1).text,/занято/);
 await f.run(f.cb('cancel:'+slot.id,2));assert.equal(f.record().slots[0].booked,code);
 await f.run(f.cb('co:plan:'+code,99));await f.run(f.msg('Разминка, жим, заминка.',99));
 await f.run(f.cb('program',1));assert.match(f.sent.at(-1).text,/Разминка/);
 await f.run(f.cb('program',2));assert.doesNotMatch(f.sent.at(-1).text,/Разминка/);
 await f.run(f.cb('leave_yes',1));assert.equal(f.record().slots[0].booked,null);assert.ok(!f.record().members[code]);
});
test('recovery private, HYROX results personal, challenge opt-in and unique dates, reminders deduplicated',async()=>{
 const f=fake();await f.run(f.cb('join',1));await f.run(f.cb('join',2));const [k1,k2]=Object.keys(f.record().members);
 await f.run(f.cb('rec_add',1));await f.run(f.cb('rec:tired',1));assert.equal(f.record().members[k1].recovery[0].score,'tired');
 await f.run(f.cb('rec_history',2));assert.doesNotMatch(f.sent.at(-1).text,/устал/);
 await f.run(f.cb('hy_add',1));await f.run(f.msg('Бег 1 км; 5:10',1));assert.equal(f.record().members[k1].hyrox.length,1);
 await f.run(f.cb('challenge_toggle',1));await f.run(f.cb('challenge_mark',1));await f.run(f.cb('challenge_mark',1));assert.equal(f.record().members[k1].marks.length,1);
 await f.run(f.cb('challenge_board',2));assert.match(f.sent.at(-1).text,/Только для участников/);
 await f.run(f.cb('remind',1));const options={db:f.db,send:f.send,enabledFor:()=>true};
 assert.deepEqual(await morningReminders(f.token,options),{sent:1});assert.deepEqual(await morningReminders(f.token,options),{sent:0});
 const reminders=f.sent.filter(x=>x.text?.startsWith('Доброе утро'));assert.equal(reminders.length,1);assert.equal(reminders[0].chat_id,1);assert.equal(f.record().members[k2].remind,false);
});
test('club prompts do not intercept normal AI requests and no routine sends without authorization',async()=>{
 const f=fake();await f.run(f.cb('join'));await f.run(f.cb('hy_add'));assert.equal(await f.run(f.msg('Составь план тренировки на грудь')),false);
 assert.equal(Object.values(f.record().members)[0].state,null);
 const r=await morningHandler.fetch(new Request('https://test.example/api/morning'));assert.equal(r.status,401);
});
test('short video byte-only download rejects bad input and does not persist video',async()=>{
 assert.equal(validTechniqueVideo({file_id:'x',duration:13}),false);
 assert.equal(validTechniqueVideo({file_id:'x',duration:12,file_size:3000001}),false);
 let calls=0;
 const request=await analyzeTechniqueVideo('secret-test',{file_id:'private-video-id',duration:3,file_size:16},'fake',async(url,opts)=>{
  if(url.endsWith('/getFile'))return Response.json({ok:true,result:{file_path:'videos/file_1.mp4',file_size:16}});
  if(url.includes('/file/bot'))return new Response(Buffer.from('0000ftyp00000000'));
  if(url.includes('ai-gateway')){calls++;assert.ok(!opts.body.includes('secret-test'));assert.ok(!opts.body.includes('private-video-id'));const b=JSON.parse(opts.body);assert.match(JSON.stringify(b),/video\/mp4/);return Response.json({content:[{type:'text',text:'Ракурс позволяет увидеть часть движения.'}],finishReason:{unified:'stop'},usage:{inputTokens:{total:50},outputTokens:{total:10}},warnings:[]})}
  throw Error('unexpected');
 });
 assert.equal(calls,1);assert.match(request,/Ракурс/);
});

test('booking start lists open time before consent, reserves for ordinary clients and hides occupied slots',async()=>{
 const f=fake();const when=new Date(Date.now()+3*86400000);const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(when)+' 18:00';
 await f.run(f.cb('co:addslot',99));await f.run(f.msg(date,99));const slot=f.record().slots[0];
 const run=u=>clubUpdate(u,f.token,{db:f.db,send:f.send,adminId:f.adminId,bookingOnly:true});
 const start=f.msg('/start book',1);assert.ok(bookingRoute(start));assert.ok(await run(start));
 assert.match(f.sent.at(-1).text,/Свободное время/);assert.match(f.sent.at(-1).text,/18:00/);assert.equal(Object.keys(f.record().members).length,0);
 assert.ok(bookingRoute(f.cb('join_booking')));await run(f.cb('join_booking'));await run(f.cb('book:'+slot.id));
 assert.equal(f.record().slots[0].booked,Object.keys(f.record().members)[0]);assert.equal(f.sent.at(-1).chat_id,99);
 await run(f.msg('/start book',2));assert.match(f.sent.at(-1).text,/нет свободных/);assert.doesNotMatch(f.sent.at(-1).text,/18:00/);
 assert.equal(bookingRoute(f.cb('coach',2)),false);await run(f.cb('cancel:'+slot.id));assert.equal(f.record().slots[0].booked,null);
});

test('weekly schedule batch input, week navigation and one independent reservation',async()=>{
 const f=fake(),date=n=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+n*86400000));
 const batch=date(1)+' 10:00, 14:00\n'+date(8)+' 19:00';
 assert.equal(parseSlots(batch).length,3);
 assert.equal(parseSlots(batch+'\nневерная строка'),null);
 await f.run(f.cb('co:addslot',99));await f.run(f.msg(batch,99));assert.equal(f.record().slots.length,3);
 await f.run(f.cb('co:addslot',99));await f.run(f.msg(batch,99));assert.equal(f.record().slots.length,3);
 const run=u=>clubUpdate(u,f.token,{db:f.db,send:f.send,adminId:f.adminId,bookingOnly:true});
 await run(f.msg('/start book',1));assert.match(f.sent.at(-1).text,/10:00, 14:00/);assert.doesNotMatch(f.sent.at(-1).text,/19:00/);
 assert.ok(bookingRoute(f.cb('week:1:0')));await run(f.cb('week:1:0'));assert.match(f.sent.at(-1).text,/19:00/);assert.doesNotMatch(f.sent.at(-1).text,/14:00/);
 assert.ok(bookingRoute(f.cb('join_booking:1:0')));await run(f.cb('join_booking:1:0'));
 assert.match(f.sent.at(-1).text,/19:00/);
 const slot=f.record().slots.find(x=>x.at===parseSlot(date(8)+' 19:00'));
 await run(f.cb('book:'+slot.id));assert.equal(f.record().slots.filter(x=>x.booked).length,1);assert.equal(f.record().slots.filter(x=>!x.booked).length,2);
 await run(f.cb('week:1:0',2));assert.match(f.sent.at(-1).text,/нет свободных/);
 await f.run(f.cb('schedule',99));assert.match(f.sent.at(-1).text,/10:00, 14:00/);assert.doesNotMatch(f.sent.at(-1).text,/19:00/);
 await f.run(f.cb('co:week:1:0',99));assert.match(f.sent.at(-1).text,/19:00 \(занято\)/);
});


import {loadFinance,account,recordFinance,parsePackage,monthlyReport} from '../lib/finance.mjs';
import remindersHandler from '../api/reminders.js';
test('manual coach finance, private balance, idempotent attendance and payment',async()=>{
 const f=fake();await f.run(f.cb('join',1));await f.run(f.cb('join',2));const [code,other]=Object.keys(f.record().members);
 await f.run(f.cb('co:pack:'+code,1));assert.match(f.sent.at(-1).text,/только владельцу/);
 await f.run(f.cb('co:pack:'+code,99));await f.run(f.msg('10 15000 10000',99));
 const click='co:finconfirm:'+f.record().coachState.nonce;await f.run(f.cb(click,99));await f.run(f.cb(click,99));
 let ledger=await loadFinance(f.token,f.db);assert.equal(account(ledger,code).units,10);assert.equal(account(ledger,code).price-account(ledger,code).paid,5000);
 await f.run(f.cb('pass',1));assert.match(f.sent.at(-1).text,/Осталось тренировок: 10/);
 await f.run(f.cb('pass',2));assert.match(f.sent.at(-1).text,/Осталось тренировок: 0/);
 await f.run(f.cb('co:pay:'+code,99));await f.run(f.msg('5000',99));await f.run(f.cb('co:finconfirm:'+f.record().coachState.nonce,99));
 let row=await f.db.read(clubPath(f.token));let r=structuredClone(row.profile);r.slots.push({id:'pastslot',at:Date.now()-60000,booked:code,attended:false});await f.db.write(clubPath(f.token),r,row.etag);
 await f.run(f.cb('co:att:pastslot',99));await f.run(f.cb('co:att:pastslot',99));
 ledger=await loadFinance(f.token,f.db);assert.equal(account(ledger,code).units,9);assert.equal(account(ledger,code).visits,1);assert.equal(account(ledger,code).paid,15000);assert.equal(account(ledger,other).paid,0);
 assert.match(monthlyReport(ledger),/15.?000/);
 assert.equal((await recordFinance(f.token,code,'over','payment',{paid:1},f.db)).status,'invalid_payment');assert.equal(parsePackage('0 1000'),null);
});
test('move booking is atomic, no cross-client moves, coach move notifies client; reminders opt-in and two phases',async()=>{
 const f=fake();await f.run(f.cb('join',1));await f.run(f.cb('join',2));const [code,other]=Object.keys(f.record().members);
 const now=Date.now();let row=await f.db.read(clubPath(f.token)),r=structuredClone(row.profile);
 r.slots.push({id:'old',at:now+86400000,booked:code,attended:false},{id:'next',at:now+20*3600000,booked:null,attended:false},{id:'coach',at:now+22*3600000,booked:null,attended:false},{id:'busy',at:now+3600000,booked:other,attended:false});
 await f.db.write(clubPath(f.token),r,row.etag);
 await f.run(f.cb('move_to:old:next',2));assert.equal(f.record().slots[0].booked,code);
 await f.run(f.cb('move_to:old:busy',1));assert.equal(f.record().slots[0].booked,code);
 await f.run(f.cb('move_to:old:next',1));assert.equal(f.record().slots[0].booked,null);assert.equal(f.record().slots[1].booked,code);
 await f.run(f.cb('co:move_to:next:coach',99));assert.equal(f.record().slots[2].booked,code);assert.equal(f.sent.at(-1).chat_id,1);
 assert.equal((await bookingReminders(f.token,{db:f.db,send:f.send,now})).sent,0);
 await f.run(f.cb('booking_remind_toggle',1));assert.equal((await bookingReminders(f.token,{db:f.db,send:f.send,now})).sent,1);assert.equal(f.sent.at(-1).chat_id,1);
 assert.equal((await bookingReminders(f.token,{db:f.db,send:f.send,now})).sent,0);
 assert.equal((await bookingReminders(f.token,{db:f.db,send:f.send,now:now+21*3600000})).sent,1);
 assert.equal((await bookingReminders(f.token,{db:f.db,send:f.send,now:now+21*3600000})).sent,0);
 assert.equal((await remindersHandler.fetch(new Request('https://test.example/api/reminders'))).status,401);
});


test('owner can add an offline client, record subscription, book and record attendance without Telegram',async()=>{
 const f=fake();await f.run(f.cb('coach',99));
 assert.ok(f.sent.at(-1).reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='club:co:new_client'));
 await f.run(f.cb('co:new_client',1));assert.match(f.sent.at(-1).text,/только владельцу/);assert.equal(f.record(),undefined);
 await f.run(f.cb('co:new_client',99));await f.run(f.msg('@private',99));assert.match(f.sent.at(-1).text,/без контактов/);
 await f.run(f.msg('Тестовый клиент',99));const confirm='co:new_confirm:'+f.record().coachState.nonce;
 await f.run(f.cb(confirm,99));await f.run(f.cb(confirm,99));
 const [code,client]=Object.entries(f.record().members)[0];assert.equal(Object.keys(f.record().members).length,1);assert.equal(client.manual,true);assert.equal(client.id,null);
 await f.run(f.cb('co:client:'+code,2));assert.match(f.sent.at(-1).text,/только владельцу/);
 await f.run(f.cb('co:pack:'+code,99));await f.run(f.msg('10 15000',99));await f.run(f.cb('co:finconfirm:'+f.record().coachState.nonce,99));
 const visit='co:visit_manual:'+code;await f.run(f.cb(visit,99));const v='co:visit_confirm:'+f.record().coachState.nonce;await f.run(f.cb(v,99));await f.run(f.cb(v,99));
 let acc=account(await loadFinance(f.token,f.db),code);assert.equal(acc.units,9);assert.equal(acc.visits,1);
 const now=Date.now();const row=await f.db.read(clubPath(f.token)),r=structuredClone(row.profile);r.slots.push({id:'available',at:now+3600000,booked:null,attended:false},{id:'available2',at:now+7200000,booked:null,attended:false});await f.db.write(clubPath(f.token),r,row.etag);
 await f.run(f.cb('co:book_for:'+code,99));await f.run(f.cb('co:book_confirm:'+code+':available',99));assert.equal(f.record().slots[0].booked,code);
 await f.run(f.cb('co:move_to:available:available2',99));assert.equal(f.record().slots[1].booked,code);assert.equal(f.record().slots[0].booked,null);
 await f.run(f.cb('co:plan:'+code,99));await f.run(f.msg('Тестовая программа',99));assert.equal(f.record().members[code].program,'Тестовая программа');
 await f.run(f.cb('co:client:'+code,99));assert.match(f.sent.at(-1).text,/Ручная карточка/);assert.match(f.sent.at(-1).text,/Тестовая программа/);
 assert.equal((await bookingReminders(f.token,{db:f.db,send:f.send,now})).sent,0);
 assert.equal((await morningReminders(f.token,{db:f.db,send:f.send,now,enabledFor:()=>true})).sent,0);
 assert.ok(f.sent.filter(x=>x.method==='sendMessage').every(x=>Number.isSafeInteger(x.chat_id)&&x.chat_id>0));
 await f.run(f.cb('join',2));assert.equal(Object.keys(f.record().members).length,2);
 await f.run(f.cb('pass',2));assert.match(f.sent.at(-1).text,/Осталось тренировок: 0/);
});
