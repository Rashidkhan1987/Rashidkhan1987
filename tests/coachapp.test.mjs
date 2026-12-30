import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {coachDashboard,coachDashboardRead,coachFinanceHistory,coachAction,coachClientPhoto,coachStrengthProgress,coachAthleteProgress,coachTemplateAI,coachRefineDay,coachInsights} from '../lib/coachapp.mjs';
import {coachExercises} from '../lib/coach-exercises.mjs';
import {miniDashboard} from '../lib/miniapp.mjs';
import {clubPath,clubUpdate} from '../lib/club.mjs';
import {loadFinance,account,financePath,financeMonth,monthlyReport,financeDailyIndex,financeCurrentPeriods,financeMonthSeries} from '../lib/finance.mjs';
import {communityAction} from '../lib/community.mjs';
import {journalPath} from '../lib/journal.mjs';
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
  for(const action of ['coach_dashboard','coach_finance_history','coach_action','coach_strength_progress','coach_athlete_progress','coach_template_ai','coach_exercises','coach_refine_day','coach_weekly_report','coach_report_message','coach_insights','coach_week_ai','coach_journal_save']){const r=await handler.fetch(new Request('https://test.example/api/miniapp',{method:'POST',body:JSON.stringify({initData:p.toString(),action,op:'new_client',id:99,confirm:true})}));assert.equal(r.status,403);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(Object.keys(await r.json()),['error'])}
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

test('client must separately authorize read-only weights; summary consent is not enough, revocation stops access',()=>withOwner(async()=>{
 const {db,run}=fake(),now=Date.now();
 for(const id of [1,2])await clubUpdate({callback_query:{id:'x',data:'club:join',from:{id},message:{chat:{type:'private',id},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 const code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const session={title:'Private title',date:day,id:'private',savedAt:now,exercises:[{name:'Жим',sets:[{weight:60,reps:8,private:'secret'}]}]};
 await db.write(journalPath(token,1),{version:1,sessions:[session],planned:[{date:day,kind:'personal'}]});
 await db.write(journalPath(token,2),{version:1,sessions:[{...session,exercises:[{name:'Тяга',sets:[{weight:99,reps:1}]}]}]});
 const opt=(action,enabled,confirm=true)=>communityAction(token,1,action,{enabled,confirm},{db,now});
 const read=(id=99,c=code(1))=>coachStrengthProgress(token,id,c,db,now);
 await opt('community_coach',true);await assert.rejects(read(),{status:403});
 await assert.rejects(opt('community_coach_strength',true,false),{status:400});
 await opt('community_coach_strength',true);
 assert.equal((await coachDashboard(token,99,db,now)).clients.find(c=>c.code===code(1)).strengthShared,true);
 const out=await read();assert.deepEqual(out,{sessions:[{date:day,exercises:[{name:'Жим',sets:[{weight:60,reps:8}]}]}]});
 await assert.rejects(read(2),{status:403});await assert.rejects(read(99,code(2)),{status:403});await assert.rejects(read(99,'unknown'),{status:403});
 const versioned=await coachStrengthProgress(token,99,code(1),db,now,{versioned:true});
 assert.match(versioned.revision,/^[a-f0-9]{64}$/);assert.deepEqual(versioned.sessions,out.sessions);
 const options={versioned:true,knownRevision:versioned.revision};
 assert.deepEqual(await coachStrengthProgress(token,99,code(1),db,now,options),{unchanged:true,revision:versioned.revision});
 await assert.rejects(coachStrengthProgress(token,99,code(2),db,now,options),{status:403});
 await db.write(journalPath(token,1),{version:1,sessions:[{...session,exercises:[{name:'Жим',sets:[{weight:65,reps:8}]}]}]},(await db.read(journalPath(token,1))).etag);
 const changed=await coachStrengthProgress(token,99,code(1),db,now,options);assert.notEqual(changed.revision,versioned.revision);assert.equal(changed.sessions[0].exercises[0].sets[0].weight,65);
 await db.write(journalPath(token,1),{version:1,sessions:[session],planned:[{date:day,kind:'personal'}]},(await db.read(journalPath(token,1))).etag);
 await opt('community_coach_strength',false);await assert.rejects(read(),{status:403});
 await assert.rejects(coachStrengthProgress(token,99,code(1),db,now,options),{status:403});
 assert.deepEqual((await db.read(journalPath(token,1))).profile.sessions,[session]);
 assert.equal((await opt('community_coach',true)).community.coachOptIn,true);
 assert.equal((await coachDashboard(token,99,db,now)).clients.find(c=>c.code===code(1)).strengthShared,false);
}));
test('month visits are computed from all finance events, not the last 30 operations',()=>withOwner(async()=>{
 const {db,run}=fake();await run('new_client',{name:'Тестовый',nonce:randomUUID()});
 const c=(await coachDashboard(token,99,db)).clients[0].code,now=Date.parse('2026-12-28T05:00:00Z');
 const events=Array.from({length:32},(_,i)=>({id:'v'+i,code:c,date:'2026-12-01',kind:'visit',units:0,paid:0,price:0}));
 events.unshift({id:'old',code:c,date:'2026-11-30',kind:'visit',units:0,paid:0,price:0});await db.write(financePath(token),{version:1,events});
 const item=(await coachDashboard(token,99,db,now)).clients[0];
 assert.equal(item.monthVisits,32);assert.equal(item.visits,33);assert.equal(item.history.length,30);
}));

test('owner-only AI day refinement returns an anonymized preview; applying requires unchanged client plan',()=>withOwner(async()=>{
 const {db,run}=fake();await run('new_client',{name:'Пример',nonce:randomUUID()});
 const c=(await coachDashboard(token,99,db)).clients[0].code;
 const exercises=['Жим штанги лёжа','Тяга верхнего блока','Горизонтальная тяга сидя','Разгибание рук на блоке','Сгибание рук с гантелями'].map(name=>({name,sets:2,reps:8,weight:30}));
 const original={title:'Личный заголовок',days:[{title:'День 1',exercises},{title:'День 2',exercises}]};
 const saved=await run('training_plan',{code:c,...original});
 const version=saved.coach.clients[0].trainingPlanVersion;
 const body={code:c,expectedPlanVersion:version,day:0,goal:'Добавь упражнение',adult:true,consent:true,level:'intermediate',equipment:'gym'};
 let calls=0,claims=0;
 const opts={db,auth:'test',quota:async(t,id)=>{assert.equal(id,99);claims++;return true},generate:async input=>{calls++;assert.equal(input.edit.day,0);assert.ok(!JSON.stringify(input).includes('Личный заголовок'));assert.ok(!JSON.stringify(input).includes('weight'));assert.equal(input.edit.week[0][0].id,'bench');return {ok:true,add:[{id:'lateral',sets:2,reps:10}],changes:[]}}};
 const ask=(id=99,fields={})=>coachRefineDay(token,id,{...body,...fields},opts);
 await assert.rejects(ask(1),{status:403});await assert.rejects(ask(99,{consent:false}),{status:400});await assert.rejects(ask(99,{goal:'@name Добавь'}),{status:400});
 assert.equal(calls,0);assert.equal(claims,0);
 const result=await ask();assert.equal(calls,1);assert.equal(claims,1);assert.equal(result.workout.exercises.length,6);assert.equal(result.workout.exercises[0].weight,30);assert.equal(result.workout.exercises.at(-1).weight,null);
 assert.deepEqual((await coachDashboard(token,99,db)).clients[0].trainingPlan,{version:2,...original});
 const applied=await run('training_plan',{code:c,title:original.title,days:[result.workout,original.days[1]],expectedPlanVersion:version});
 assert.equal(applied.coach.clients[0].trainingPlan.days[0].exercises.length,6);assert.deepEqual(applied.coach.clients[0].trainingPlan.days[1],original.days[1]);
 await assert.rejects(run('training_plan',{code:c,...original,expectedPlanVersion:version}),{status:409});await assert.rejects(ask(),{status:409});
}));

test('confirmed no-show is owner-only, reversible and never debits an abonnement',()=>withOwner(async()=>{
 const {db,run}=fake();await run('new_client',{name:'Тест пропуска',nonce:randomUUID()});const c=(await coachDashboard(token,99,db)).clients[0].code;
 await run('pack',{code:c,nonce:randomUUID(),units:'3',price:'3000',paid:'3000'});
 const now=Date.now(),row=await db.read(clubPath(token));
 row.profile.slots.push({id:'old-missed',at:now-3600000,booked:c,attended:false},{id:'future-missed',at:now+3600000,booked:c,attended:false});
 await db.write(clubPath(token),row.profile,row.etag);
 const fields={code:c,slot:'old-missed'};
 await assert.rejects(coachAction(token,1,{op:'missed',...fields,confirm:true},{db}),{status:403});
 await assert.rejects(coachAction(token,99,{op:'missed',...fields},{db}),{status:400});
 await assert.rejects(run('missed',{code:c,slot:'future-missed'}),{status:409});
 const a=()=>loadFinance(token,db).then(ledger=>account(ledger,c));
 const out=await run('missed',fields);assert.equal(out.coach.slots.find(s=>s.id===fields.slot).missed,true);
 await run('missed',fields);assert.equal((await a()).units,3);assert.equal((await a()).visits,0);
 await assert.rejects(run('attend',fields),{status:409});
 // A stale button in the older Telegram cabinet cannot debit a missed slot.
 await clubUpdate({callback_query:{id:'x',data:'club:co:att:old-missed',from:{id:99},message:{chat:{type:'private',id:99},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 assert.equal((await a()).units,3);
 await run('missed_clear',fields);
 const attended=await run('attend',fields);assert.equal(attended.coach.slots.find(s=>s.id===fields.slot).missed,undefined);assert.equal((await a()).units,2);
 await run('attend',fields);assert.equal((await a()).units,2);await assert.rejects(run('missed',fields),{status:409});
}));

test('weekly report uses all attendance events, correct local week, separate permissions, previous comparisons and no writes',()=>withOwner(async()=>{
 const {coachWeeklyReport,coachReportRange}=await import('../lib/coachapp.mjs');
 const {db}=fake(),now=Date.parse('2026-12-30T04:00:00Z'),code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16),c=code(1),other=code(2);
 const member={id:1,until:now+10*86400000,coachProgressOptIn:true,coachProgressSnapshot:{week:'2026-12-28',strength:2,hyrox:1,at:now-1000}};
 const slot=(id,suffix,extra={})=>({id,at:Date.parse('2026-12-'+suffix+':00+11:00'),booked:c,attended:false,...extra});
 await db.write(clubPath(token),{version:1,members:{[c]:member,[other]:{id:2,until:member.until}},slots:[slot('done','28T10:00',{attended:true}),slot('missed','29T10:00',{missed:true}),slot('pending','30T09:00'),slot('future','31T18:00'),slot('old','24T11:00',{attended:true})],notified:{}});
 const visit=(id,date,code=c)=>({id,code,date,kind:'visit',units:0,price:0,paid:0});
 await db.write(financePath(token),{version:1,events:[visit('visit:done','2026-12-28'),visit('manual','2026-12-29'),visit('visit:old','2026-12-24'),visit('other','2026-12-29',other),visit('future','2026-12-31')]});
 const sess=(date,weight)=>({date,title:'Private title',exercises:[{name:'Жим',sets:[{weight,reps:10}]},{name:'Планка',sets:[{weight:0,reps:8}]}]});
 await db.write(journalPath(token,1),{version:1,sessions:[sess('2026-12-20',40),sess('2026-12-24',50),sess('2026-12-28',55),sess('2026-12-29',60),sess('2026-12-31',100)]});
 await db.write(journalPath(token,2),{version:1,sessions:[sess('2026-12-29',999)]});
 const read=(period='current',owner=99,client=c,store=db)=>coachWeeklyReport(token,owner,client,period,store,now);
 await assert.rejects(read('current',1),{status:403});
 assert.equal(coachReportRange(Date.parse('2026-12-27T13:30:00Z'),'current').start,'2026-12-28');
 const no=await read();assert.equal(no.visits,2);assert.deepEqual(no.booking,{booked:4,attended:1,missed:1,pending:1,upcoming:1});assert.equal(no.strength,null);assert.equal(no.activity.hyrox,1);
 const p=await read('previous');assert.equal(p.visits,1);assert.equal(p.activity,null);
 let row=await db.read(clubPath(token));row.profile.members[c].coachStrengthOptIn=true;await db.write(clubPath(token),row.profile,row.etag);
 const before=await Promise.all([db.read(clubPath(token)),db.read(financePath(token)),db.read(journalPath(token,1))]);
 const yes=await read();assert.equal(yes.strength.count,2);assert.equal(yes.strength.sets,4);assert.equal(yes.strength.volume,1150);assert.equal(yes.strength.records,1);assert.deepEqual(yes.strength.changes,[{name:'Жим',previous:50,best:60,delta:10}]);
 assert.ok(!JSON.stringify(yes).includes('Private title'));assert.equal((await read('previous')).strength.changes[0].previous,40);
 assert.deepEqual(await Promise.all([db.read(clubPath(token)),db.read(financePath(token)),db.read(journalPath(token,1))]),before);
 const revoked={...db,read:async path=>{
  if(path===journalPath(token,1)){const latest=await db.read(clubPath(token));latest.profile.members[c].coachStrengthOptIn=false;await db.write(clubPath(token),latest.profile,latest.etag)}
  return db.read(path)
 }};
 assert.equal((await read('current',99,c,revoked)).strength,null);
 assert.equal((await read('current',99,other)).strength,null);
 await assert.rejects(read('bad'),{status:400});
}));

test('GS AI COACH uses only separately consented, aggregate data, validates priorities and discards revoked results',()=>withOwner(async()=>{
 const {db}=fake(),now=Date.parse('2026-12-30T04:00:00Z'),code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16),c=code(1);
 const original={id:1,label:'PrivateClientName',until:now+86400000,coachStrengthOptIn:true,coachRecoveryOptIn:true,recovery:[{date:'2026-12-30',score:'tired',sleep:'tired',energy:'medium',wellbeing:'good'}],trainingPlan:{title:'Private plan',exercises:[{name:'PrivateExercise',sets:3,reps:10,weight:90}]}};
 await db.write(clubPath(token),{version:1,members:{[c]:original,[code(2)]:{id:2,until:original.until,coachAIOptIn:true}},slots:[],notified:{}});
 await db.write(journalPath(token,1),{version:1,sessions:[{title:'Private diary',date:'2026-12-29',exercises:[{name:'PrivateExercise',sets:[{weight:50,reps:10}]}]}]});
 let calls=0,quotaCalls=0;
 const quota=async()=>{quotaCalls++;return true};
 const generate=async input=>{calls++;const str=JSON.stringify(input);for(const forbidden of ['Private','2026-',c,'sleep','tired','wellbeing','recovery'])assert.ok(!str.includes(forbidden),forbidden);assert.equal(input.current.strength.sets,1);assert.equal(input.currentWeekIncomplete,true);return {priorities:['load','diary']}};
 const opts={db,now,auth:'fake',quota,generate};
 const run=(ai=false,more={},o=opts)=>coachInsights(token,99,{code:c,ai,confirm:true,...more},o);
 const basic=await run();assert.equal(basic.priorities,null);assert.equal(basic.recovery.latest.score,'tired');assert.equal(basic.aiShared,false);
 assert.equal((await coachDashboard(token,99,db,now)).clients.find(x=>x.code===c).recovery.latest.sleep,'tired');
 await assert.rejects(run(true),{status:403});assert.equal(calls,0);assert.equal(quotaCalls,0);
 await communityAction(token,1,'community_coach_ai',{confirm:true,enabled:true},{db,now});
 await assert.rejects(run(true,{confirm:false}),{status:400});
 const before=structuredClone(await db.read(clubPath(token)));
 const requestId=randomUUID();let enter,release;const started=new Promise(r=>enter=r),wait=new Promise(r=>release=r);
 const first=run(true,{requestId},{...opts,generate:async input=>{enter();await wait;return generate(input)}});
 await started;
 await assert.rejects(run(true,{requestId}),{status:409});
 await assert.rejects(run(true,{requestId:randomUUID()}),{status:409});
 assert.equal(quotaCalls,1);
 release();const yes=await first;assert.deepEqual(yes.priorities,['load','diary']);assert.equal(calls,1);assert.equal(quotaCalls,1);assert.deepEqual(await db.read(clubPath(token)),before);
 await assert.rejects(run(true,{requestId}),{status:409});assert.equal(quotaCalls,1);
 await assert.rejects(run(true,{}, {...opts,generate:async()=>({priorities:['invented', 'load']})}),{status:422});
 await assert.rejects(run(true,{}, {...opts,generate:async()=>{await communityAction(token,1,'community_coach_strength',{confirm:true,enabled:false},{db,now});return {priorities:['load']}}}),{status:409});
 await communityAction(token,1,'community_coach_recovery',{confirm:true,enabled:false},{db,now});
 assert.equal((await run()).recovery,null);
 assert.equal((await coachDashboard(token,99,db,now)).clients.find(x=>x.code===c).recovery,null);
 await assert.rejects(run(true,{}, {...opts,generate:async()=>{await communityAction(token,1,'community_coach_ai',{confirm:true,enabled:false},{db,now});return {priorities:['diary']}}}),{status:403});
 assert.equal((await run()).current.strength,null);
 assert.deepEqual((await db.read(clubPath(token))).profile.members[c].trainingPlan,original.trainingPlan);
}));

test('refinement from GS AI COACH adds only authorized aggregate progress, preserves plan and rejects revoked consent',()=>withOwner(async()=>{
 const {db,run}=fake(),now=Date.now(),day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 await clubUpdate({callback_query:{id:'refine',data:'club:join',from:{id:1},message:{chat:{type:'private',id:1},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 const c=(await coachDashboard(token,99,db)).clients[0].code;
 const exercises=['Жим штанги лёжа','Тяга верхнего блока','Горизонтальная тяга сидя','Разгибание рук на блоке','Сгибание рук с гантелями'].map(name=>({name,sets:2,reps:8,weight:30}));
 const saved=await run('training_plan',{code:c,title:'Private plan',days:[{title:'First day',exercises}]});
 const version=saved.coach.clients[0].trainingPlanVersion;
 await db.write(journalPath(token,1),{version:1,sessions:[{date:day,title:'Secret title',exercises:[{name:'Secret lift',sets:[{weight:65,reps:8}]}]}]});
 const body={code:c,expectedPlanVersion:version,day:0,goal:'Проверь объём',adult:true,consent:true,level:'intermediate',equipment:'gym',withInsights:true};
 let calls=0;
 const generate=async input=>{calls++;assert.equal(input.reportContext.current.strength.volumeKg,520);assert.ok(!JSON.stringify(input).includes('Secret'));assert.ok(!JSON.stringify(input).includes('Private'));assert.ok(!JSON.stringify(input).includes(c));return {ok:true,add:[],changes:[{index:0,sets:1,reps:8}]}};
 const opts={db,auth:'fake',quota:async()=>true,generate};
 await assert.rejects(coachRefineDay(token,99,body,opts),{status:403});assert.equal(calls,0);
 for(const action of ['community_coach_strength','community_coach_ai'])await communityAction(token,1,action,{confirm:true,enabled:true},{db});
 const x=await coachRefineDay(token,99,body,opts);assert.equal(x.workout.exercises[0].sets,1);assert.equal(calls,1);
 assert.equal((await coachDashboard(token,99,db)).clients[0].trainingPlanVersion,version);
 await assert.rejects(coachRefineDay(token,99,body,{...opts,generate:async input=>{const x=await generate(input);await communityAction(token,1,'community_coach_ai',{confirm:true,enabled:false},{db});return x}}),{status:403});
 assert.equal((await coachDashboard(token,99,db)).clients[0].trainingPlanVersion,version);
}));

test('template assignment with clearWeights preserves source and template, records review date, and review is owner-only without notification',()=>withOwner(async()=>{
 const {db,run,sent}=fake();await run('new_client',{name:'Первый',nonce:randomUUID()});await run('new_client',{name:'Второй',nonce:randomUUID()});
 const before=await coachDashboard(token,99,db),a=before.clients.find(c=>c.name==='Первый').code,b=before.clients.find(c=>c.name==='Второй').code;
 const days=[{title:'Ноги',exercises:[{name:'Присед',sets:3,reps:8,weight:80}]}];
 await run('training_plan',{code:a,title:'План',days});const saved=await run('template_save',{code:a,kind:'strength',name:'База'}),t=saved.coach.templates[0];
 const out=await run('template_apply',{code:b,kind:'strength',templateId:t.id,clearWeights:true,expectedPlanVersion:null});
 const source=out.coach.clients.find(c=>c.code===a),target=out.coach.clients.find(c=>c.code===b);
 assert.equal(source.trainingPlan.days[0].exercises[0].weight,80);assert.equal(target.trainingPlan.days[0].exercises[0].weight,null);assert.equal(out.coach.templates[0].plan.days[0].exercises[0].weight,80);
 assert.match(target.planReviewed.strength,/^\d{4}-\d{2}-\d{2}$/);
 await assert.rejects(run('template_apply',{code:b,kind:'strength',templateId:t.id,expectedPlanVersion:null}),{status:409});
 await assert.rejects(coachAction(token,1,{op:'plan_review',confirm:true,code:b,kind:'strength',expectedPlanVersion:target.trainingPlanVersion},{db}),{status:403});
 await assert.rejects(run('plan_review',{code:b,kind:'strength',expectedPlanVersion:'wrong'}),{status:409});
 const n=sent.length,review=await run('plan_review',{code:b,kind:'strength',expectedPlanVersion:target.trainingPlanVersion});
 assert.equal(sent.length,n);assert.deepEqual(review.coach.clients.find(c=>c.code===b).trainingPlan,target.trainingPlan);
 const clear=await run('training_plan_clear',{code:b});assert.equal(clear.coach.clients.find(c=>c.code===b).planReviewed.strength,undefined);
}));

test('dashboard indexed balances retain the ledger order, voidable entries, and debt for removed clients',()=>withOwner(async()=>{
 const {db,run}=fake();await run('new_client',{name:'Проверка',nonce:randomUUID()});const c=(await coachDashboard(token,99,db)).clients[0].code;
 const events=[{id:'p1',code:c,date:'2026-12-01',kind:'pack',price:2000,paid:500,units:4},{id:'p2',code:c,date:'2026-12-02',kind:'payment',price:0,paid:500,units:0},{id:'v',code:c,date:'2026-12-03',kind:'void',target:'p2',price:0,paid:-500,units:0},{id:'old',code:'cccccccccccccccc',date:'2026-12-03',kind:'pack',price:700,paid:100,units:2}];
 await db.write(financePath(token),{version:1,events});
 const result=await coachDashboard(token,99,db);
 assert.equal(result.clients[0].units,4);assert.equal(result.clients[0].debt,1500);assert.equal(result.clients[0].voidable,'p1');assert.deepEqual(result.clients[0].history.map(e=>e.id),['v','p2','p1']);assert.equal(result.summary.debt,2100);
}));

test('coach card photo is opt-in, owner-only, bound to selected client and rechecked after fetch without saving image or Telegram identifiers',()=>withOwner(async()=>{
 const {db}=fake(),now=Date.now(),uid=1,code=createHmac('sha256',token).update('club-member/v1:'+uid).digest('hex').slice(0,16);
 await clubUpdate({callback_query:{id:'x',data:'club:join',from:{id:uid},message:{chat:{type:'private',id:uid},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 const opt=enabled=>communityAction(token,uid,'community_coach_photo',{confirm:true,enabled},{db,now});
 const calls=[],jpeg=Buffer.from([255,216,255,224,1,255,217]);
 let revoke=false,badPath=false;
 const send=async(t,method,body)=>{calls.push([method,body]);return method==='getUserProfilePhotos'?{photos:[[{file_id:'thumb',width:320,height:320,file_size:50},{file_id:'large',width:640,height:640,file_size:50000}]]}:{file_path:badPath?'../secret.jpg':'photos/file_1.jpg',file_size:7}};
 const fetcher=async(url)=>{assert.equal(url,'https://api.telegram.org/file/bot'+token+'/photos/file_1.jpg');if(revoke)await opt(false);return new Response(jpeg,{headers:{'content-type':'image/jpeg'}})};
 const read=(id=99,c=code)=>coachClientPhoto(token,id,c,{db,now,send,fetcher});
 await assert.rejects(read(),{status:403});assert.equal(calls.length,0);
 const allowed=await opt(true);assert.equal(allowed.community.photoOptIn,true);
 assert.equal((await coachDashboard(token,99,db,now)).clients[0].photoShared,true);
 assert.deepEqual(await coachClientPhoto(token,99,code,{db,now,send,fetcher,checkOnly:true}),{revision:'telegram'});assert.equal(calls.length,0);
 await assert.rejects(read(2),{status:403});await assert.rejects(read(99,'bcdef01234567890'),{status:403});assert.equal(calls.length,0);
 assert.deepEqual(await read(),{photo:jpeg.toString('base64')});assert.deepEqual(calls[0],['getUserProfilePhotos',{user_id:uid,limit:1}]);assert.deepEqual(calls[1],['getFile',{file_id:'thumb'}]);assert.ok(!JSON.stringify((await db.read(clubPath(token))).profile).includes(jpeg.toString('base64')));
 badPath=true;assert.deepEqual(await read(),{photo:null});badPath=false;revoke=true;await assert.rejects(read(),{status:403});assert.equal((await coachDashboard(token,99,db,now)).clients[0].photoShared,false);await assert.rejects(coachClientPhoto(token,99,code,{db,now,send,fetcher,checkOnly:true}),{status:403});
}));

test('finance monthly read model reconciles cash, charges and reversals, anonymizes missing cards and leaves ledger unchanged',()=>withOwner(async()=>{
 const {db,run,sent}=fake();await run('new_client',{name:'Финансовый тест',nonce:randomUUID()});const c=(await coachDashboard(token,99,db)).clients[0].code;
 const other='eeeeeeeeeeeeeeee',events=[
  {id:'previous',code:c,date:'2026-11-28',kind:'pack',price:5000,paid:2000,units:4},
  {id:'payment',code:c,date:'2026-12-01',kind:'payment',price:0,paid:1000,units:0},
  {id:'undo',code:c,date:'2026-12-02',kind:'void',target:'payment',price:0,paid:-1000,units:0},
  {id:'pack',code:c,date:'2026-12-03',kind:'pack',price:3000,paid:1000,units:3},
  {id:'visit',code:c,date:'2026-12-04',kind:'visit',price:0,paid:0,units:-1},
  {id:'archived',code:other,date:'2026-12-05',kind:'pack',price:700,paid:200,units:1}
 ];
 await db.write(financePath(token),{version:1,events},undefined);
 const snapshot=structuredClone(await db.read(financePath(token))),result=await coachDashboard(token,99,db,Date.parse('2026-12-29T05:00:00Z'));
 const prior=result.months.find(m=>m.month==='2026-11'),current=result.months.at(-1);
 assert.equal(current.month,'2026-12');assert.equal(prior.receipts,2000);assert.equal(prior.charged,5000);
 assert.equal(current.receipts,1200);assert.equal(current.received,2200);assert.equal(current.correction,-1000);assert.equal(current.charged,3700);assert.equal(current.visits,1);
 assert.equal(current.operationCount,4);assert.equal(current.operations.length,4);assert.equal(current.operations[0].client,null);
 assert.deepEqual(current.operations.map(e=>e.kind),['pack','pack','void','payment']);assert.equal(current.operations[1].client.code,c);
 assert.equal(result.summary.debt,5500);assert.equal(result.summary.activeDebt,5000);assert.equal(result.summary.archivedDebt,500);
 assert.equal(JSON.stringify(current.operations).includes(other),false);
 assert.deepEqual(await db.read(financePath(token)),snapshot);assert.equal(sent.length,0);
 const expanded=[...events,...Array.from({length:24},(_,i)=>({id:'l'+i,code:c,date:'2026-12-06',kind:'payment',price:0,paid:1,units:0}))];
 await db.write(financePath(token),{version:1,events:expanded},snapshot.etag);
 const bounded=(await coachDashboard(token,99,db,Date.parse('2026-12-29T05:00:00Z'))).months.at(-1);
 assert.equal(bounded.operationCount,28);assert.equal(bounded.operations.length,20);assert.equal(bounded.receipts,1224);
}));

test('owner enters historical payments and methods, independently saves individual tariff, legacy ledger unchanged and duplicate metadata protected',()=>withOwner(async()=>{
 const {db,run,sent}=fake();await run('new_client',{name:'Ручная оплата',nonce:randomUUID()});const code=(await coachDashboard(token,99,db)).clients[0].code;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const prev=new Date(today.slice(0,7)+'-01T00:00:00Z');prev.setUTCDate(0);const date=prev.toISOString().slice(0,10);
 await run('pack',{code,nonce:randomUUID(),units:'2',price:'500',paid:'500'});
 const baseline=structuredClone(await db.read(financePath(token)));
 await assert.rejects(coachAction(token,1,{op:'tariff_set',code,units:'10',price:'15000',confirm:true},{db}),{status:403});
 await assert.rejects(run('tariff_set',{code,units:'0',price:'15000'}),{status:400});
 await run('tariff_set',{code,units:'10',price:'15000'});
 let dashboard=await coachDashboard(token,99,db);
 assert.deepEqual(dashboard.clients[0].tariff,{units:10,price:15000});
 assert.equal(dashboard.clients[0].units,2);assert.deepEqual(await db.read(financePath(token)),baseline);
 const pack={code,nonce:randomUUID(),units:'10',price:'15000',paid:'10000',date,method:'cash'};
 await run('pack',pack);await run('pack',pack);await assert.rejects(run('pack',{...pack,method:'sbp'}),{status:409});await assert.rejects(run('pack',{...pack,date:today}),{status:409});
 for(const invalid of [{date:'2099-01-01'},{date:'2026-02-30'},{method:'bad'}])await assert.rejects(run('payment',{code,nonce:randomUUID(),paid:'1000',date,method:'sbp',...invalid}),{status:400});
 const pay={code,nonce:randomUUID(),paid:'2000',date,method:'sbp'};await run('payment',pay);await run('payment',pay);await assert.rejects(run('payment',{...pay,method:'transfer'}),{status:409});
 dashboard=await coachDashboard(token,99,db);const client=dashboard.clients[0],past=dashboard.months.find(m=>m.month===date.slice(0,7));
 assert.equal(client.units,12);assert.equal(client.debt,3000);assert.equal(client.paid,12500);
 assert.equal(past.receipts,12000);assert.equal(past.charged,15000);assert.deepEqual(past.operations.map(e=>e.method),['sbp','cash']);
 assert.deepEqual((await db.read(financePath(token))).profile.events[0],baseline.profile.events[0]);
 assert.equal(client.history.find(e=>e.kind==='payment').date,date);assert.equal(client.history.find(e=>e.kind==='payment').method,'sbp');
 const ledger=structuredClone(await db.read(financePath(token)));
 await run('tariff_clear',{code});assert.equal((await coachDashboard(token,99,db)).clients[0].tariff,null);assert.deepEqual(await db.read(financePath(token)),ledger);assert.equal(sent.length,0);
}));

test('trainer creates dated running plans and results privately, without changing strength or finance',()=>withOwner(async()=>{
 const {db,run,sent}=fake();
 for(const id of [1,2])await clubUpdate({callback_query:{id:'x',data:'club:join',from:{id},message:{chat:{type:'private',id},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 const code=createHmac('sha256',token).update('club-member/v1:1').digest('hex').slice(0,16);
 const get=async()=>(await coachDashboard(token,99,db)).clients.find(c=>c.code===code);
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const tomorrow=new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
 await run('training_plan',{code,title:'Силовая',days:[{title:'Ноги',exercises:[{name:'Присед',sets:3,reps:8,weight:0}]}]});
 await run('pack',{code,nonce:randomUUID(),units:'5',price:'5000',paid:'5000'});
 const before=await get(),ledger=structuredClone(await db.read(financePath(token))),notifications=sent.length;
 const workout={code,date,type:'interval',km:'7.5',minutes:'40',pace:'5:20',details:'Разминка 2 км\n5 × 600 м',expectedVersion:before.runVersion,originalDate:null};
 await assert.rejects(coachAction(token,2,{...workout,op:'run_workout_save',confirm:true},{db}),{status:403});
 await assert.rejects(run('run_workout_save',{...workout,date:'2026-02-30'}),{status:400});
 await run('run_workout_save',workout);
 let saved=await get();assert.equal(saved.runWorkouts[0].km,7.5);assert.equal(saved.runWorkouts[0].details,workout.details);
 await assert.rejects(run('run_workout_save',workout),{status:409});
 await assert.rejects(run('run_workout_save',{...workout,expectedVersion:saved.runVersion}),{status:409});
 await run('run_workout_save',{code,date:tomorrow,type:'rest',expectedVersion:saved.runVersion});
 saved=await get();assert.equal(saved.runWorkouts.length,2);
 await assert.rejects(run('run_workout_result',{code,originalDate:tomorrow,expectedVersion:saved.runVersion,actualKm:'7',actualMinutes:'40'}),{status:400});
 await run('run_workout_result',{code,originalDate:date,expectedVersion:saved.runVersion,actualKm:'7.25',actualMinutes:'42',resultNote:'Готово'});
 saved=await get();assert.deepEqual(saved.runWorkouts[0].result,{km:7.25,minutes:42,note:'Готово'});
 assert.deepEqual((await miniDashboard(token,1,db)).runWorkouts,saved.runWorkouts);
 assert.deepEqual((await miniDashboard(token,2,db)).runWorkouts,[]);assert.deepEqual((await miniDashboard(token,3,db)).runWorkouts,[]);
 assert.deepEqual(saved.trainingPlan,before.trainingPlan);assert.equal(saved.units,5);
 await run('run_workout_result_clear',{code,originalDate:date,expectedVersion:saved.runVersion});
 saved=await get();assert.equal(saved.runWorkouts[0].result,undefined);
 await run('run_workout_delete',{code,originalDate:date,expectedVersion:saved.runVersion});
 assert.equal((await get()).runWorkouts[0].date,tomorrow);
 assert.deepEqual(await db.read(financePath(token)),ledger);assert.equal(sent.length,notifications);
}));

test('owner edits and deletes any active receipt, moving cash month without changing charges or attended workouts, with durable audit and stale checks',()=>withOwner(async()=>{
 const {db,run,sent}=fake(),now=Date.now(),current=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const previous=new Date(current.slice(0,7)+'-01T00:00:00Z');previous.setUTCDate(0);const prior=previous.toISOString().slice(0,10);
 await run('new_client',{name:'Первый',nonce:randomUUID()});await run('new_client',{name:'Второй',nonce:randomUUID()});
 const clients=(await coachDashboard(token,99,db)).clients,code=clients.find(x=>x.name==='Первый').code,other=clients.find(x=>x.name==='Второй').code;
 await run('pack',{code,nonce:randomUUID(),units:'5',price:'10000',paid:'4000',date:prior,method:'cash'});
 await run('payment',{code,nonce:randomUUID(),paid:'2000',date:current,method:'transfer'});
 await run('manual_visit',{code,nonce:randomUUID()});await run('pack',{code:other,nonce:randomUUID(),units:'2',price:'2000',paid:'1000',date:current});
 const before=structuredClone(await loadFinance(token,db)),clubBefore=structuredClone(await db.read(clubPath(token)));
 const pack=before.events.find(e=>e.code===code&&e.kind==='pack'),pay=before.events.find(e=>e.code===code&&e.kind==='payment');
 const edit={code,target:pack.id,expectedVersion:pack.id,nonce:randomUUID(),paid:'3000',date:current,method:'sbp'};
 await assert.rejects(coachAction(token,1,{...edit,op:'receipt_edit',confirm:true},{db}),{status:403});
 await assert.rejects(run('receipt_edit',{...edit,confirm:false}),{status:400});
 await assert.rejects(run('receipt_edit',{...edit,code:other,nonce:randomUUID()}),{status:409});
 await assert.rejects(run('receipt_edit',{...edit,paid:'9000',nonce:randomUUID()}),{status:409});
 await assert.rejects(run('receipt_edit',{...edit,date:'2099-01-01'}),{status:400});
 await run('receipt_edit',edit);await run('receipt_edit',edit);
 await assert.rejects(run('receipt_edit',{...edit,paid:'3100'}),{status:409});
 await assert.rejects(run('receipt_edit',{...edit,nonce:randomUUID()}),{status:409});
 let ledger=await loadFinance(token,db);assert.deepEqual(ledger.events.slice(0,before.events.length),before.events);
 let a=account(ledger,code);assert.deepEqual([a.units,a.visits,a.price,a.paid],[4,1,10000,5000]);
 assert.equal(financeMonth(ledger,prior.slice(0,7)).receipts,0);assert.equal(financeMonth(ledger,prior.slice(0,7)).charged,10000);
 assert.equal(financeMonth(ledger,current.slice(0,7)).receipts,6000);assert.match(monthlyReport(ledger,current.slice(0,7)),/6[\s\u00a0]?000/);
 let dashboard=await coachDashboard(token,99,db),receipt=dashboard.months.at(-1).operations.find(x=>x.receipt?.id===pack.id).receipt;
 assert.equal(receipt.paid,3000);assert.equal(receipt.date,current);assert.equal(receipt.method,'sbp');assert.notEqual(receipt.version,pack.id);
 const del={code,target:pack.id,expectedVersion:receipt.version,nonce:randomUUID()};
 await run('receipt_delete',del);await run('receipt_delete',del);
 await assert.rejects(run('receipt_delete',{...del,nonce:randomUUID()}),{status:409});
 await run('receipt_delete',{code,target:pay.id,expectedVersion:pay.id,nonce:randomUUID()});
 ledger=await loadFinance(token,db);a=account(ledger,code);assert.deepEqual([a.units,a.visits,a.price,a.paid],[4,1,10000,0]);
 dashboard=await coachDashboard(token,99,db);assert.equal(dashboard.clients.find(x=>x.code===code).debt,10000);assert.equal(dashboard.summary.receipts,1000);
 assert.ok(dashboard.months.at(-1).operations.every(x=>x.client?.code!==code||!x.receipt));
 assert.equal(account(ledger,other).paid,1000);assert.deepEqual(await db.read(clubPath(token)),clubBefore);assert.equal(sent.length,0);
 assert.equal(ledger.events.filter(x=>x.kind==='receipt_change').length,3);
}));
test('finance pages expose older active receipts, never archived identifiers, and conflict if snapshot changes',()=>withOwner(async()=>{
 const {db,run}=fake();await run('new_client',{name:'История',nonce:randomUUID()});const code=(await coachDashboard(token,99,db)).clients[0].code;
 const now=Date.parse('2026-12-29T01:00:00Z'),date='2026-12-01';
 const events=[{id:'pack',kind:'pack',code,date,units:5,price:10000,paid:100},...Array.from({length:25},(_,i)=>({id:'pay'+i,kind:'payment',code,date,units:0,price:0,paid:100})),{id:'archived-secret',kind:'payment',code:'ffffffffffffffff',date:'2026-12-02',units:0,price:0,paid:100}];
 await db.write(financePath(token),{version:1,events});const month=(await coachDashboard(token,99,db,now)).months.at(-1);
 assert.equal(month.operations.length,20);assert.equal(month.operationCount,27);assert.equal(month.operations[0].client,null);assert.equal(month.operations[0].receipt,undefined);
 const request={month:month.month,offset:20,revision:month.revision};
 await assert.rejects(coachFinanceHistory(token,1,request,db,now),{status:403});
 const page=await coachFinanceHistory(token,99,request,db,now);assert.equal(page.operations.length,7);assert.ok(page.operations.every(e=>e.receipt?.id));
 await run('receipt_delete',{code,target:'pay0',expectedVersion:'pay0',nonce:randomUUID()});
 await assert.rejects(coachFinanceHistory(token,99,request,db,now),{status:409});
}));
test('legacy full reversal uses corrected receipt amount instead of original and does not reverse it twice',()=>withOwner(async()=>{
 const {db,run}=fake();await run('new_client',{name:'Проверка отмены',nonce:randomUUID()});const code=(await coachDashboard(token,99,db)).clients[0].code;
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now());
 await run('pack',{code,nonce:randomUUID(),units:'4',price:'4000',paid:'1000'});
 let c=(await coachDashboard(token,99,db)).clients[0];const target=c.voidable,version=c.voidVersion;
 await run('receipt_edit',{code,target,expectedVersion:version,nonce:randomUUID(),paid:'1500',date,method:'cash'});
 c=(await coachDashboard(token,99,db)).clients[0];
 await assert.rejects(run('void',{code,target,expectedVersion:version,nonce:randomUUID()}),{status:409});
 await run('void',{code,target,expectedVersion:c.voidVersion,nonce:randomUUID()});
 const ledger=await loadFinance(token,db),a=account(ledger,code);assert.deepEqual([a.units,a.price,a.paid],[0,0,0]);assert.equal(financeMonth(ledger,date.slice(0,7)).receipts,0);
}));

test('finance periods reconcile corrected cash by Sakhalin date, including cross-month weeks and negative adjustments',()=>{
 const code='aaaaaaaaaaaaaaaa',ledger={version:1,events:[
  {id:'pack',code,date:'2026-11-30',kind:'pack',units:4,price:3000,paid:1000,method:'cash'},
  {id:'move',code,date:'2026-11-30',kind:'payment',units:0,price:0,paid:500,method:'transfer'},
  {id:'later-delete',code,date:'2026-11-30',kind:'payment',units:0,price:0,paid:300,method:'cash'},
  {id:'edit',code,date:'2026-12-01',kind:'receipt_change',units:0,price:0,paid:200,target:'move',newPaid:700,receiptDate:'2026-12-01',receiptMethod:'sbp'},
  {id:'new',code,date:'2026-12-01',kind:'payment',units:0,price:0,paid:200,method:'cash'},
  {id:'void',code,date:'2026-12-01',kind:'void',units:0,price:0,paid:-300,target:'later-delete'},
  {id:'visit',code,date:'2026-12-01',kind:'visit',units:-1,price:0,paid:0}
 ]};
 const index=financeDailyIndex(ledger),periods=financeCurrentPeriods(index,'2026-12-01');
 assert.deepEqual({receipts:periods.day.receipts,received:periods.day.received,correction:periods.day.correction,visits:periods.day.visits,methods:periods.day.methods},{receipts:600,received:900,correction:-300,visits:1,methods:{cash:200,transfer:0,sbp:700,unspecified:0}});
 assert.equal(periods.week.start,'2026-11-30');assert.equal(periods.week.end,'2026-12-01');
 assert.equal(periods.week.receipts,1900);assert.equal(periods.week.charged,3000);
 assert.deepEqual(periods.week.days,[{date:'2026-11-30',receipts:1300},{date:'2026-12-01',receipts:600}]);
 for(const m of ['2026-11','2026-12'])assert.equal(financeMonthSeries(index,m,'2026-12-01').reduce((n,e)=>n+e.receipts,0),financeMonth(ledger,m).receipts);
 assert.deepEqual(financeMonthSeries(index,'2026-12','2026-12-01'),[{start:'2026-12-01',end:'2026-12-01',receipts:600}]);
 const empty=financeCurrentPeriods(new Map(),'2026-12-06');assert.equal(empty.week.days.length,7);assert.equal(empty.week.receipts,0);
});
test('dashboard period totals respect Sakhalin midnight and distinguish clients without an abonnement',()=>withOwner(async()=>{
 const {db,run}=fake();await run('new_client',{name:'Новый',nonce:randomUUID()});await run('new_client',{name:'Действующий',nonce:randomUUID()});
 const before=await coachDashboard(token,99,db),code=before.clients.find(c=>c.name==='Действующий').code,now=Date.parse('2026-11-30T13:30:00Z');
 const events=[{id:'p1',code,date:'2026-11-30',kind:'pack',units:1,price:1000,paid:1000},{id:'p2',code,date:'2026-12-01',kind:'pack',units:1,price:500,paid:500}];
 await db.write(financePath(token),{version:1,events});const result=await coachDashboard(token,99,db,now);
 assert.equal(result.financePeriods.day.start,'2026-12-01');assert.equal(result.financePeriods.day.receipts,500);assert.equal(result.financePeriods.week.receipts,1500);
 assert.equal(result.months.at(-1).series.reduce((n,e)=>n+e.receipts,0),500);
 assert.equal(result.clients.find(c=>c.name==='Новый').hasSubscription,false);assert.equal(result.clients.find(c=>c.code===code).hasSubscription,true);
}));

test('attendance reversal returns exactly the charged unit and allows one new mark, without changing cash',()=>withOwner(async()=>{
 const {db,run}=fake();await run('new_client',{name:'Новый',nonce:randomUUID()});
 const code=(await coachDashboard(token,99,db)).clients[0].code;
 await run('pack',{code,nonce:randomUUID(),units:'5',price:'5000',paid:'4000'});
 const row=await db.read(clubPath(token));row.profile.slots.push({id:'past',at:Date.now()-3600000,booked:code,attended:false});await db.write(clubPath(token),row.profile,row.etag);
 let r=await run('attend',{code,slot:'past',expectedVersion:null});
 assert.equal(r.coach.clients[0].units,4);const version=r.coach.slots[0].visitVersion;
 r=await run('attend_undo',{code,slot:'past',expectedVersion:version});assert.equal(r.coach.clients[0].units,5);assert.equal(r.coach.clients[0].visits,0);assert.equal(r.coach.clients[0].paid,4000);assert.equal(r.coach.slots[0].attended,false);
 await assert.rejects(run('attend_undo',{code,slot:'past',expectedVersion:version}),{status:409});
 await assert.rejects(run('attend',{code,slot:'past',expectedVersion:null}),{status:409});
 const next=r.coach.slots[0].visitVersion;r=await run('attend',{code,slot:'past',expectedVersion:next});assert.equal(r.coach.clients[0].units,4);assert.equal(r.coach.clients[0].visits,1);
 assert.equal((await run('attend',{code,slot:'past',expectedVersion:next})).coach.clients[0].units,4);
}));
test('weekly repeat is atomic on conflicts, idempotent, and cancel frees the slot',()=>withOwner(async()=>{
 const {db,run}=fake();for(const name of ['Первый','Второй'])await run('new_client',{name,nonce:randomUUID()});
 const [a,b]=(await coachDashboard(token,99,db)).clients.map(c=>c.code);
 const row=await db.read(clubPath(token)),at=Date.now()+86400000;row.profile.slots=[{id:'start',at,booked:a},{id:'busy',at:at+7*86400000,booked:b}];await db.write(clubPath(token),row.profile,row.etag);
 await assert.rejects(run('book_repeat',{code:a,slot:'start',weeks:4}),{status:409});assert.equal((await coachDashboard(token,99,db)).slots.length,2);
 await run('cancel_booking',{code:b,slot:'busy'});let out=await run('book_repeat',{code:a,slot:'start',weeks:4});assert.equal(out.coach.slots.length,4);assert.ok(out.coach.slots.every(s=>s.client===a));
 out=await run('book_repeat',{code:a,slot:'start',weeks:4});assert.equal(out.coach.slots.length,4);
}));
test('subscription expiry, freeze and adjustment preserve payments and prevent stale changes',()=>withOwner(async()=>{
 const {db,run}=fake();await run('new_client',{name:'Тест',nonce:randomUUID()});
 const code=(await coachDashboard(token,99,db)).clients[0].code;
 let r=await run('pack',{code,nonce:randomUUID(),units:'5',price:'5000',paid:'4000'});
 const expires=new Date(Date.now()+30*86400000).toISOString().slice(0,10),get=()=>r.coach.clients[0];
 r=await run('subscription_set',{code,expectedVersion:get().subscription.version,expires});assert.equal(get().subscription.expires,expires);
 const v=get().subscription.version;r=await run('subscription_freeze',{code,expectedVersion:v,days:7});assert.equal(get().subscription.status,'frozen');
 await assert.rejects(run('subscription_freeze',{code,expectedVersion:v,days:7}),{status:409});
 r=await run('subscription_unfreeze',{code,expectedVersion:get().subscription.version});assert.equal(get().subscription.expires,expires);
 const adjustment={code,nonce:randomUUID(),units:'-2',expectedUnits:5};r=await run('balance_adjust',adjustment);assert.equal(get().units,3);assert.equal(get().paid,4000);assert.equal(get().visits,0);r=await run('balance_adjust',adjustment);assert.equal(get().units,3);
 await assert.rejects(run('balance_adjust',{...adjustment,nonce:randomUUID()}),{status:409});
}));

test('HYROX revision rejects stale drafts and copied plan can clear source loads without touching source',()=>withOwner(async()=>{
 const {db,run}=fake();for(const name of ['Источник','Получатель'])await run('new_client',{name,nonce:randomUUID()});
 const [a,b]=(await coachDashboard(token,99,db)).clients.map(c=>c.code),days=[{title:'HYROX',blocks:[{name:'Wall Balls',unit:'reps',amount:25,rounds:2,load:9}]}];
 const first=await run('hyrox_plan',{code:a,title:'План',days,expectedPlanId:null}),pid=first.coach.clients.find(c=>c.code===a).hyroxPlan.id;
 await assert.rejects(run('hyrox_plan',{code:a,title:'Старый черновик',days,expectedPlanId:null}),{status:409});
 const second=await run('copy_plan',{code:b,source:a,kind:'hyrox',clearWeights:true,expectedPlanId:null});
 assert.equal(second.coach.clients.find(c=>c.code===b).hyroxPlan.days[0].blocks[0].load,null);
 assert.equal(second.coach.clients.find(c=>c.code===a).hyroxPlan.days[0].blocks[0].load,9);
 assert.equal(second.coach.clients.find(c=>c.code===a).hyroxPlan.id,pid);
}));

test('running library stores only plans, applies a relative week to multiple clients atomically and never overwrites results',()=>withOwner(async()=>{
 const {db,run}=fake();
 for(const name of ['Алекс','Борис','Виктор'])await run('new_client',{name,nonce:randomUUID()});
 let [a,b,c]=(await coachDashboard(token,99,db)).clients;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now());
 const start=new Date(Date.parse(today)+7*86400000).toISOString().slice(0,10);
 await run('run_workout_save',{code:a.code,expectedVersion:a.runVersion,date:today,type:'easy',km:5,minutes:30});
 a=(await coachDashboard(token,99,db)).clients[0];
 await run('run_workout_result',{code:a.code,expectedVersion:a.runVersion,originalDate:today,actualKm:5,actualMinutes:28,resultNote:'private'});
 const saved=await run('template_save',{code:a.code,kind:'running',name:'Бег',startDate:today}),t=saved.coach.templates[0];
 assert.equal(t.plan.workouts[0].offset,0);assert.equal(t.plan.workouts[0].result,undefined);assert.ok(!JSON.stringify(t).includes('private'));
 const targets=[b,c].map(x=>({code:x.code,expectedVersion:x.runVersion}));
 await run('run_workout_save',{code:c.code,expectedVersion:c.runVersion,date:start,type:'easy',km:3});
 c=(await coachDashboard(token,99,db)).clients[2];
 targets[1].expectedVersion=c.runVersion;
 await assert.rejects(run('template_apply_many',{kind:'running',templateId:t.id,revision:t.revision,startDate:start,targets}),{status:409});
 assert.equal((await coachDashboard(token,99,db)).clients[1].runWorkouts.length,0);
 const later=new Date(Date.parse(start)+7*86400000).toISOString().slice(0,10);
 const applied=await run('template_apply_many',{kind:'running',templateId:t.id,revision:t.revision,startDate:later,targets});
 assert.equal(applied.coach.clients[1].runWorkouts[0].date,later);assert.equal(applied.coach.clients[2].runWorkouts.length,2);
 const renamed=await run('template_edit',{kind:'running',templateId:t.id,revision:t.revision,name:'Неделя бега'});
 assert.equal(renamed.coach.templates[0].name,'Неделя бега');
 await assert.rejects(run('template_edit',{kind:'running',templateId:t.id,revision:t.revision,name:'Старый'}),{status:409});
}));

test('athlete HYROX details require separate revocable permission and never contain personal notes',()=>withOwner(async()=>{
 const {db}=fake();await clubUpdate({callback_query:{id:'x',data:'club:join',from:{id:1},message:{chat:{type:'private',id:1},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 const code=(await coachDashboard(token,99,db)).clients[0].code;
 const row=await db.read(clubPath(token)),date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now());
 row.profile.members[code].hyroxPlan={id:'current-plan',title:'План',days:[{title:'День',blocks:[{name:'Бег',unit:'meters',amount:1000,rounds:1,load:null}]}]};
 row.profile.members[code].hyrox=[{date,benchmark:'push',seconds:100,load:50,text:'private'},{date,benchmark:'push',seconds:90,load:60,text:'private'},
 {date,benchmark:'plan',planId:'old-plan',dayIndex:0,title:'День',completion:'complete',seconds:80,text:'private'},
 {date,benchmark:'plan',planId:'current-plan',dayIndex:0,title:'День',completion:'partial',seconds:60,text:'private'},
 {date,benchmark:'plan',planId:'current-plan',dayIndex:0,title:'День',completion:'complete',seconds:90,text:'private'}];await db.write(clubPath(token),row.profile,row.etag);
 await assert.rejects(coachAthleteProgress(token,99,{code,mode:'hyrox'},db),{status:403});
 await communityAction(token,1,'community_coach_hyrox',{enabled:true,confirm:true},{db});
 const result=await coachAthleteProgress(token,99,{code,mode:'hyrox'},db);
 assert.equal(result.results.length,2);assert.notEqual(result.results[0].key,result.results[1].key);assert.ok(!JSON.stringify(result).includes('private'));assert.equal(result.planId,'current-plan');assert.deepEqual(result.planResults,[{date,day:0,completion:'partial',seconds:60},{date,day:0,completion:'complete',seconds:90}]);
 await assert.rejects(coachAthleteProgress(token,99,{code,mode:'body'},db),{status:403});
 await communityAction(token,1,'community_coach_hyrox',{enabled:false,confirm:true},{db});
 await assert.rejects(coachAthleteProgress(token,99,{code,mode:'hyrox'},db),{status:403});
}));

test('standalone trainer library creates and edits three directions without altering any client plans',()=>withOwner(async()=>{
 const {db,run,sent}=fake();await run('new_client',{name:'Алекс',nonce:randomUUID()});
 const c=(await coachDashboard(token,99,db)).clients[0];
 await run('training_plan',{code:c.code,title:'Старый план',exercises:[{name:'Жим',sets:3,reps:8,weight:50}]});
 const original=(await coachDashboard(token,99,db)).clients[0].trainingPlan;
 const days=[{title:'Грудь',exercises:[{name:'Жим',sets:3,reps:8,weight:20,restSeconds:75}]}];
 let out=await run('template_write',{kind:'strength',title:'Новый',name:'Новый',days}),t=out.coach.templates[0];
 assert.equal(t.plan.days[0].exercises[0].restSeconds,75);
 out=await run('template_write',{kind:'strength',templateId:t.id,revision:t.revision,title:'Изменён',name:'Изменён',days});
 assert.deepEqual(out.coach.clients[0].trainingPlan,original);
 await assert.rejects(run('template_write',{kind:'strength',templateId:t.id,revision:t.revision,title:'Старый',name:'Старый',days}),{status:409});
 await assert.rejects(run('template_write',{kind:'strength',title:'Bad',name:'Bad',days:[{title:'День',exercises:[{name:'Жим',sets:3,reps:8,weight:20,restSeconds:601}]}]}),{status:400});
 await run('template_write',{kind:'hyrox',title:'HYROX',name:'HYROX',days:[{title:'День',blocks:[{name:'Бег',unit:'meters',amount:500,rounds:2,load:null}]}]});
 out=await run('template_write',{kind:'running',name:'Бег',workouts:[{offset:3,type:'easy',km:5,minutes:30,pace:'',details:'',result:{km:3}}]});
 assert.equal(out.coach.templates.length,3);assert.equal(out.coach.templates[2].plan.workouts[0].result,undefined);
 assert.equal(out.coach.clients[0].runWorkouts.length,0);assert.equal(sent.length,0);
}));

test('coach custom exercises are owner-only, validated, separate, revision guarded and photo fetched explicitly',()=>withOwner(async()=>{
 const {db}=fake();const initial=await coachExercises(token,99,{op:'list'},db);assert.deepEqual(initial.items,[]);
 await assert.rejects(coachExercises(token,1,{op:'list'},db),{status:403});
 const fields={op:'save',confirm:true,revision:initial.revision,name:'Своё упражнение',muscles:'Грудь',equipment:'Зал'};
 await assert.rejects(coachExercises(token,99,{...fields,photo:'invalid'},db),{status:400});
 // Small bounded JPEG fixture: valid SOI, SOF, SOS and EOI, no metadata.
 const photo=Buffer.from([255,216,255,192,0,11,8,0,1,0,1,1,1,17,0,255,218,0,8,1,1,0,0,63,0,255,217]).toString('base64');
 const saved=await coachExercises(token,99,{...fields,photo},db);assert.equal(saved.items[0].hasPhoto,true);assert.equal(saved.items[0].photo,undefined);
 const exerciseId=saved.items[0].id;assert.deepEqual(await coachExercises(token,99,{op:'photo',exerciseId},db),{image:photo});
 await assert.rejects(coachExercises(token,1,{op:'photo',exerciseId},db),{status:403});
 await assert.rejects(coachExercises(token,99,fields,db),{status:409});
 const result=await coachExercises(token,99,{op:'delete',exerciseId,revision:saved.revision,confirm:true},db);assert.equal(result.items.length,0);
 await assert.rejects(coachExercises(token,99,{op:'photo',exerciseId},db),{status:404});
 assert.equal((await coachDashboard(token,99,db)).templates.length,0);
}));

test('generic trainer AI creates an unsaved preview, enforces allowed movements and avoids all client records',()=>withOwner(async()=>{
 const {db}=fake(),body={mode:'create',goal:'Сила',days:1,level:'beginner',equipment:'gym',adult:true,consent:true,requestId:randomUUID()};
 const generate=async input=>{assert.equal(input.weeks,undefined);assert.equal(input.bodyKg,undefined);return {ok:true,days:[{focus:'full',exercises:['squat','bench','lat','row','triceps'].map(id=>({id,sets:2,reps:8}))}]}};
 const out=await coachTemplateAI(token,99,body,{db,auth:'test',quota:async()=>true,generate});
 assert.equal(out.plan.days[0].exercises.length,5);assert.equal(out.plan.days[0].exercises[0].weight,null);assert.equal((await coachDashboard(token,99,db)).templates.length,0);
 await assert.rejects(coachTemplateAI(token,1,body,{db,auth:'test',quota:async()=>true,generate}),{status:403});
 await assert.rejects(coachTemplateAI(token,99,{...body,requestId:randomUUID(),consent:false},{db,auth:'test',quota:async()=>true,generate}),{status:400});
}));

test('dated weekly plan assigns existing days atomically, copies no workout results, and exposes only own calendar',()=>withOwner(async()=>{
 const {db,run}=fake();
 const {weekMonday,weekShift}=await import('../lib/coach-week.mjs');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now()),start=weekMonday(today);
 for(const id of [1,2])await clubUpdate({callback_query:{id:'x',data:'club:join',from:{id},message:{chat:{type:'private',id},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 const code=createHmac('sha256',token).update('club-member/v1:1').digest('hex').slice(0,16);
 await run('training_plan',{code,title:'Силовые',days:[{title:'Ноги',exercises:[{name:'Присед',sets:3,reps:8,weight:30}]}]});
 let c=(await coachDashboard(token,99,db)).clients.find(x=>x.code===code);
 // A completed run is an existing, independent record.
 await run('run_workout_save',{code,date:today,type:'easy',km:5,expectedVersion:c.runVersion});
 c=(await coachDashboard(token,99,db)).clients.find(x=>x.code===code);
 await run('run_workout_result',{code,originalDate:today,actualKm:5,actualMinutes:31,expectedVersion:c.runVersion});
 c=(await coachDashboard(token,99,db)).clients.find(x=>x.code===code);
 const runIndex=Math.round((Date.parse(today)-Date.parse(start))/86400000),strengthIndex=(runIndex+1)%7;
 const days=Array.from({length:7},(_,i)=>({kind:i===strengthIndex?'strength':'none',day:0,run:i===runIndex?c.runWorkouts[0]:null}));
 const body={code,start,days,expectedWeekVersion:c.emptyWeekVersion,expectedRunVersion:c.runVersion,expectedStrengthVersion:c.trainingPlanVersion,expectedHyroxId:null};
 const original=JSON.stringify(c.trainingPlan);
 await assert.rejects(coachAction(token,2,{op:'week_plan_save',confirm:true,...body},{db}),{status:403});
 await assert.rejects(run('week_plan_save',{...body,days:days.map(x=>({...x,run:null}))}),/результатом/);
 await run('week_plan_save',body);
 c=(await coachDashboard(token,99,db)).clients.find(x=>x.code===code);
 assert.equal(JSON.stringify(c.trainingPlan),original);assert.equal(c.runWorkouts[0].result.minutes,31);assert.equal(c.coachWeeks[0].entries[strengthIndex].title,'Ноги');
 assert.equal((await miniDashboard(token,1,db)).activity.coachPlan[0].date,weekShift(start,strengthIndex));assert.deepEqual((await miniDashboard(token,2,db)).activity.coachPlan,[]);
 await assert.rejects(run('week_plan_save',body),{status:409});
}));
test('weekly AI uses generic options, no personal data, returns a validated preview without assigning',()=>withOwner(async()=>{
 const {coachWeekAI}=await import('../lib/coachapp.mjs'),{weekMonday}=await import('../lib/coach-week.mjs');
 const {db,run}=fake();await run('new_client',{name:'Секретный клиент',nonce:randomUUID()});let c=(await coachDashboard(token,99,db)).clients[0];
 await run('training_plan',{code:c.code,title:'Приватный заголовок',days:[{title:'Приватный день',exercises:[{name:'Присед',sets:3,reps:8,weight:30}]}]});
 c=(await coachDashboard(token,99,db)).clients[0];const start=weekMonday(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now()));
 const body={code:c.code,start,days:Array.from({length:7},(_,i)=>({run:i===1})),confirm:true,requestId:randomUUID()};
 const out=await coachWeekAI(token,99,body,{db,auth:'test',quota:async()=>true,generate:async input=>{assert.deepEqual(Object.keys(input),['choices','fixed','strength','hyrox']);assert.doesNotMatch(JSON.stringify(input),/Приват|Секрет|Присед|30/);return {days:['strength:0','none','rest','none','none','none','none']}}});
 assert.equal(out.days[0],'strength:0');assert.deepEqual((await coachDashboard(token,99,db)).clients[0].coachWeeks,[]);
 await assert.rejects(coachWeekAI(token,99,{...body,requestId:randomUUID()},{db,auth:'test',quota:async()=>true,generate:async()=>({days:['strength:0','strength:0','rest','none','none','none','none']})}),{status:422});
}));

test('weekly Telegram report previews exact allowed data, requires explicit confirm, and sends only to selected private client once',()=>withOwner(async()=>{
 const {coachReportMessage}=await import('../lib/coachapp.mjs'),{db}=fake(),now=Date.parse('2026-12-30T04:00:00Z'),code=n=>createHmac('sha256',token).update('club-member/v1:'+n).digest('hex').slice(0,16),c=code(1),other=code(2),sent=[];
 const member={id:1,label:'Анна',until:now+86400000,coachStrengthOptIn:true,trainingPlan:{title:'План',days:[{title:'День',exercises:[{name:'Жим',sets:2,reps:8,weight:null}]}]},coachWeeks:{'2026-12-28':[{kind:'strength',day:0,title:'День'},null,null,null,null,null,null]},runWorkouts:[{date:'2026-12-29',type:'easy',km:5,minutes:null,pace:'',details:'',result:{km:5,minutes:31,note:'private running note'}}]};
 await db.write(clubPath(token),{version:1,members:{[c]:member,[other]:{id:2,until:member.until}},slots:[],notified:{}});
 await db.write(journalPath(token,1),{version:1,sessions:[{date:'2026-12-21',exercises:[{name:'Жим',sets:[{weight:40,reps:8}]}]},{date:'2026-12-28',title:'private title',exercises:[{name:'Жим',sets:[{weight:45,reps:8},{weight:45,reps:8}]}]}]});
 const send=async(t,method,body)=>{sent.push({method,body});return {message_id:42}};
 const args={code:c,period:'current',comment:'Хорошая работа!',mode:'preview'},opts={db,send,now};
 await assert.rejects(coachReportMessage(token,1,args,opts),{status:403});
 const preview=await coachReportMessage(token,99,args,opts);
 assert.equal(sent.length,0);assert.equal(preview.recipient,'Анна');assert.deepEqual(preview.report.plan,{total:2,done:2,unknown:0});assert.equal(preview.report.running.km,5);assert.equal(preview.report.records,1);assert.match(preview.text,/Хорошая работа!/);assert.ok(!preview.text.includes('private'));assert.ok(!preview.text.includes('undefined'));
 const submit={...args,mode:'send',revision:preview.revision};
 await assert.rejects(coachReportMessage(token,99,submit,opts),{status:400});
 await assert.rejects(coachReportMessage(token,99,{...submit,confirm:true,code:other},opts),{status:409});
 await assert.rejects(coachReportMessage(token,99,{...submit,confirm:true,comment:'Изменено'},opts),{status:409});
 const delivered=await Promise.all([coachReportMessage(token,99,{...submit,confirm:true,chat_id:2,text:'tampered'},opts),coachReportMessage(token,99,{...submit,confirm:true},opts)]);
 assert.ok(delivered.some(x=>x.status==='sent'));assert.equal(sent.length,1);assert.deepEqual(sent[0],{method:'sendMessage',body:{chat_id:1,text:preview.text,protect_content:true,link_preview_options:{is_disabled:true}}});
 assert.equal((await coachReportMessage(token,99,{...submit,confirm:true},opts)).status,'sent');assert.equal(sent.length,1);
}));
test('weekly Telegram report rejects stale consent, and uncertain delivery cannot be sent a second time',()=>withOwner(async()=>{
 const {coachReportMessage}=await import('../lib/coachapp.mjs'),{db}=fake(),now=Date.parse('2026-12-30T04:00:00Z'),c=createHmac('sha256',token).update('club-member/v1:1').digest('hex').slice(0,16);
 await db.write(clubPath(token),{version:1,members:{[c]:{id:1,until:now+86400000,coachStrengthOptIn:true}},slots:[],notified:{}});
 await db.write(journalPath(token,1),{version:1,sessions:[{date:'2026-12-29',exercises:[{name:'Жим',sets:[{weight:50,reps:8}]}]}]});
 let calls=0;const send=async()=>{calls++;throw Error('ambiguous timeout')},opts={db,send,now},args={code:c,period:'current',comment:'Комментарий',mode:'preview'};
 const old=await coachReportMessage(token,99,args,opts);
 const row=await db.read(clubPath(token));row.profile.members[c].coachStrengthOptIn=false;await db.write(clubPath(token),row.profile,row.etag);
 await assert.rejects(coachReportMessage(token,99,{...args,mode:'send',confirm:true,revision:old.revision},opts),{status:409});assert.equal(calls,0);
 const preview=await coachReportMessage(token,99,args,opts);assert.equal(preview.report.records,null);assert.ok(!preview.text.includes('Жим'));
 const submit={...args,mode:'send',confirm:true,revision:preview.revision};
 assert.equal((await coachReportMessage(token,99,submit,opts)).status,'uncertain');assert.equal((await coachReportMessage(token,99,submit,opts)).status,'uncertain');assert.equal(calls,1);
}));
test('an explicit Telegram rejection may be retried via a new explicit confirmation; manual recipient is rejected',()=>withOwner(async()=>{
 const {coachReportMessage}=await import('../lib/coachapp.mjs'),{db}=fake(),now=Date.parse('2026-12-30T04:00:00Z'),c=createHmac('sha256',token).update('club-member/v1:1').digest('hex').slice(0,16),manual='a000000000000001';
 await db.write(clubPath(token),{version:1,members:{[c]:{id:1,until:now+86400000},[manual]:{manual:true,label:'Без Telegram'}},slots:[],notified:{}});
 let calls=0;const opts={db,now,send:async()=>{if(++calls===1)throw Object.assign(Error('forbidden'),{telegramRejected:true});return {message_id:12}}};
 const args={code:c,period:'current',comment:'',mode:'preview'};
 await assert.rejects(coachReportMessage(token,99,{...args,code:manual},opts),{status:403});
 const preview=await coachReportMessage(token,99,args,opts),submit={...args,mode:'send',confirm:true,revision:preview.revision};
 await assert.rejects(coachReportMessage(token,99,submit,opts),{status:502});assert.equal(calls,1);
 assert.equal((await coachReportMessage(token,99,submit,opts)).status,'sent');assert.equal(calls,2);
}));

test('conditional cabinet read returns a small authorized response only for unchanged data and booking time',()=>withOwner(async()=>{
 const {db,run}=fake(),now=Date.parse('2026-12-30T03:00:00Z');
 await run('new_client',{name:'Тест обновления',nonce:randomUUID()});
 const code=(await coachDashboard(token,99,db,now)).clients[0].code;
 const row=await db.read(clubPath(token));row.profile.slots.push({id:'due',at:now+30000,booked:code,attended:false});await db.write(clubPath(token),row.profile,row.etag);
 const first=await coachDashboardRead(token,99,null,db,now);
 assert.match(first.coach.revision,/^[a-f0-9]{64}$/);
 const same=await coachDashboardRead(token,99,first.coach.revision,db,now+10000);
 assert.deepEqual(same,{unchanged:true,revision:first.coach.revision,now:now+10000});
 assert.ok(JSON.stringify(same).length<JSON.stringify(first).length*.05);
 await assert.rejects(coachDashboardRead(token,1,first.coach.revision,db,now),{status:403});
 const due=await coachDashboardRead(token,99,first.coach.revision,db,now+30000);
 assert.ok(due.coach);assert.notEqual(due.coach.revision,first.coach.revision);
 const latest=await db.read(clubPath(token));latest.profile.members[code].label='Новое имя';await db.write(clubPath(token),latest.profile,latest.etag);
 const changed=await coachDashboardRead(token,99,due.coach.revision,db,now+31000);
 assert.equal(changed.coach.clients[0].name,'Новое имя');
 assert.notEqual(changed.coach.revision,due.coach.revision);
 assert.ok((await coachDashboardRead(token,99,'bad',db,now)).coach);
}));

test('coach dashboard batches four independent records only after owner check, with identical finance and schedule data',()=>withOwner(async()=>{
 const {db,run}=fake(),now=Date.now(),{destinationPath}=await import('../lib/daily.mjs');
 await run('new_client',{name:'Тест пакетного чтения',nonce:randomUUID()});
 const code=(await coachDashboard(token,99,db,now)).clients[0].code;
 await run('pack',{code,nonce:randomUUID(),units:'5',price:'5000',paid:'3000'});
 const expected=await coachDashboard(token,99,db,now),calls=[];
 const batched={readMany:async paths=>{calls.push(paths);return Promise.all(paths.map(db.read))},read:async p=>{throw Error('Unexpected individual read '+p)}};
 await assert.rejects(coachDashboard(token,1,batched,now),{status:403});assert.equal(calls.length,0);
 assert.deepEqual(await coachDashboard(token,99,batched,now),expected);
 assert.deepEqual(calls,[[clubPath(token),financePath(token),'fitness-quota/v1/'+new Date(now).toISOString().slice(0,7)+'/total.json',destinationPath(token)]]);
}));

test('two-week coach analysis reads diary and ledger once, batches initial data and never skips fresh consent',()=>withOwner(async()=>{
 const {db}=fake(),now=Date.parse('2026-12-30T04:00:00Z'),c=createHmac('sha256',token).update('club-member/v1:1').digest('hex').slice(0,16),club=clubPath(token),finance=financePath(token),diary=journalPath(token,1);
 await db.write(club,{version:1,members:{[c]:{id:1,until:now+86400000,coachStrengthOptIn:true}},slots:[],notified:{}});
 await db.write(finance,{version:1,events:[]});
 await db.write(diary,{version:1,sessions:[{date:'2026-12-28',exercises:[{name:'Жим',sets:[{weight:50,reps:8}]}]},{date:'2026-12-21',exercises:[{name:'Жим',sets:[{weight:40,reps:8}]}]}]});
 const expected=await coachInsights(token,99,{code:c},{db,now}),calls=[];
 const batched={...db,read:async p=>{calls.push(p);return db.read(p)},readMany:async paths=>{calls.push([...paths]);return Promise.all(paths.map(db.read))}};
 await assert.rejects(coachInsights(token,1,{code:c},{db:batched,now}),{status:403});assert.deepEqual(calls,[]);
 assert.deepEqual(await coachInsights(token,99,{code:c},{db:batched,now}),expected);
 assert.equal(expected.current.strength.sets,1);assert.equal(expected.previous.strength.sets,1);
 assert.equal(calls.filter(p=>p===diary).length,1);assert.equal(calls.filter(p=>Array.isArray(p)).length,1);assert.deepEqual(calls.find(Array.isArray),[club,finance]);assert.equal(calls.length,6);
 const revoking={...batched,read:async p=>{if(p===diary){const r=await db.read(club);await db.write(club,{...r.profile,members:{[c]:{...r.profile.members[c],coachStrengthOptIn:false}}},r.etag)}return db.read(p)}};
 const denied=await coachInsights(token,99,{code:c},{db:revoking,now});assert.equal(denied.current.strength,null);assert.equal(denied.previous.strength,null);
 // The batched snapshot still allowed the read, but permission changes before
 // the fresh pre-read check. Never fetch the private diary.
 const r=await db.read(club);await db.write(club,{...r.profile,members:{[c]:{...r.profile.members[c],coachStrengthOptIn:true}}},r.etag);
 let diaryReads=0;
 const beforeRevoked={...batched,readMany:async paths=>{const result=await Promise.all(paths.map(db.read));const fresh=await db.read(club);await db.write(club,{...fresh.profile,members:{[c]:{...fresh.profile.members[c],coachStrengthOptIn:false}}},fresh.etag);return result},read:async p=>{if(p===diary)diaryReads++;return db.read(p)}};
 const unavailable=await coachInsights(token,99,{code:c},{db:beforeRevoked,now});assert.equal(unavailable.current.strength,null);assert.equal(diaryReads,0);
}));

test('attendance batches club and finance reads but verifies client still exists against live storage',()=>withOwner(async()=>{
 const {db}=fake(),now=Date.now(),code=createHmac('sha256',token).update('club-member/v1:1').digest('hex').slice(0,16),club=clubPath(token),finance=financePath(token);
 await db.write(club,{version:1,members:{[code]:{id:1,until:now+86400000}},slots:[{id:'slot-a',booked:code,at:now-60000,attended:false}],notified:{}});
 await db.write(finance,{version:1,events:[{id:'visit:slot-a',slot:'slot-a',kind:'visit',code,date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now),units:0,price:0,paid:0}]});
 const expected=await coachAthleteProgress(token,99,{code,mode:'attendance'},db,now),calls=[];
 const batch={...db,read:async p=>{calls.push(p);return db.read(p)},readMany:async paths=>{calls.push(paths);return Promise.all(paths.map(db.read))}};
 await assert.rejects(coachAthleteProgress(token,1,{code,mode:'attendance'},batch,now),{status:403});assert.deepEqual(calls,[]);
 assert.deepEqual(await coachAthleteProgress(token,99,{code,mode:'attendance'},batch,now),expected);assert.deepEqual(calls,[[club,finance],club]);assert.equal(expected.visits.length,1);assert.equal(expected.slots[0].state,'attended');
 const deleted={...batch,readMany:async paths=>{const result=await Promise.all(paths.map(db.read));const r=await db.read(club);await db.write(club,{...r.profile,members:{}},r.etag);return result}};
 await assert.rejects(coachAthleteProgress(token,99,{code,mode:'attendance'},deleted,now),{status:409});
}));
