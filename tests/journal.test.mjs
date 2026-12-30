import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {journalAction,journalDashboard,journalPath,journalProgress,strengthProgress,parseTrainingPlan,parseTrainingProgram} from '../lib/journal.mjs';
import {coachAction,coachDashboard} from '../lib/coachapp.mjs';
import {clubPath} from '../lib/club.mjs';
import handler from '../api/miniapp.js';
const token='journal-test',now=Date.now();
function fixture(){
 const rows=new Map();let n=0;
 const db={read:async k=>structuredClone(rows.get(k)),write:async(k,profile,etag,ttl)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n),ttl})},remove:async(k,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}};
 const code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
 const members=Object.fromEntries([1,2].map(id=>[code(id),{id,until:now+86400000,program:'Старый текст'}]));
 rows.set(clubPath(token),{profile:{version:1,members,slots:[],notified:{}},etag:'0'});
 return {db,rows,code};
}
const workout=()=>({id:randomUUID(),title:'Спина',date:'2020-01-01',consent:true,exercises:[{name:'Тяга',sets:[{reps:10,weight:40.5},{reps:8,weight:45}]}]});
test('private journal, consent, retry, limit validation, deletion and no membership requirement for deleting',async()=>{
 const {db,rows}=fixture(),a=workout(),run=(id,body,op='journal_save')=>journalAction(token,id,op,body,{db,now});
 await assert.rejects(run(1,{...a,consent:false}),{status:400});await assert.rejects(run(3,a),{status:403});
 await assert.rejects(run(1,{...a,date:'2020-02-30'}),{status:400});await assert.rejects(run(1,{...a,exercises:[{name:'Тяга',sets:[{reps:0,weight:20}]}]}),{status:400});
 await run(1,a);await run(1,a);assert.equal((await journalDashboard(token,1,db,now)).sessions.length,1);
 assert.equal(rows.get(journalPath(token,1)).ttl,90);assert.deepEqual((await journalDashboard(token,2,db,now)).sessions,[]);
 await assert.rejects(run(1,{...a,title:'Изменено'}),{status:409});
 await run(2,{id:a.id,confirm:true},'journal_delete');assert.equal((await journalDashboard(token,1,db,now)).sessions.length,1);
 rows.delete(clubPath(token));await run(1,{id:'all',confirm:true},'journal_delete');assert.equal(rows.has(journalPath(token,1)),false);
});
test('coach can assign structured plan only as owner, old program untouched, other clients cannot see plan or personal results',async()=>{
 const {db,code}=fixture(),old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{
 const body={op:'training_plan',confirm:true,code:code(1),title:'День ног',exercises:[{name:'Присед',sets:3,reps:8,weight:null}]};
 const sent=[];const ctx={db,send:async(t,m,b)=>{sent.push(b)}};
 await assert.rejects(coachAction(token,2,body,ctx),{status:403});
 await coachAction(token,99,body,ctx);
 assert.equal((await journalDashboard(token,1,db,now)).plan.title,'День ног');assert.equal((await journalDashboard(token,2,db,now)).plan,null);
 assert.equal(sent[0].chat_id,1);assert.equal((await coachDashboard(token,99,db)).clients.find(c=>c.code===code(1)).program,'Старый текст');
 await journalAction(token,1,'journal_save',workout(),{db,now});assert.ok(!JSON.stringify(await coachDashboard(token,99,db)).includes('40.5'));
 await coachAction(token,99,{op:'training_plan_clear',confirm:true,code:code(1)},ctx);const d=await journalDashboard(token,1,db,now);assert.equal(d.plan,null);assert.equal(d.sessions.length,1);
 assert.throws(()=>parseTrainingPlan('План',Array.from({length:5},()=>({name:'Присед',sets:10,reps:8,weight:null}))),{status:400});
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
test('unsigned diary API not accessible',async()=>{
 const old=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';
 try{for(const action of ['journal_dashboard','journal_history','journal_save','journal_delete','coach_journal_save']){const r=await handler.fetch(new Request('https://example.com/api/miniapp',{method:'POST',body:JSON.stringify({action,id:1})}));assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store')}}
 finally{if(old===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=old}
});
test('one atomic program for 2, 3 or 5 days, validates each day, cannot assign across clients, preserves history',async()=>{
 const {db,code}=fixture(),old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{
  const trainingDays=Array.from({length:5},(_,i)=>({title:'День '+(i+1),exercises:[{name:'Упражнение '+(i+1),sets:3,reps:8,weight:i*10}]}));
  const sent=[];const ctx={db,send:async(t,m,b)=>sent.push(b)};
  const body={op:'training_plan',confirm:true,code:code(1),title:'Неделя',days:trainingDays};
  await assert.rejects(coachAction(token,2,body,ctx),{status:403});
  for(const n of [2,3,5]){
   await coachAction(token,99,{...body,days:trainingDays.slice(0,n)},ctx);
   const d=await journalDashboard(token,1,db,now);
   assert.equal(d.plan.version,2);assert.equal(d.plan.days.length,n);assert.equal(d.plan.days[n-1].exercises[0].weight,(n-1)*10);assert.equal((await journalDashboard(token,2,db,now)).plan,null);
  }
  assert.equal(sent.length,3);
  const before=(await journalDashboard(token,1,db,now)).plan;
  await assert.rejects(coachAction(token,99,{...body,days:[...trainingDays,{title:'Лишний',exercises:[]}]},ctx),{status:400});
  await assert.rejects(coachAction(token,99,{...body,days:[trainingDays[0],{title:'Неверный',exercises:[]}]},ctx),/День 2/);
  await assert.rejects(coachAction(token,99,{...body,days:null},ctx),{status:400});
  assert.deepEqual((await journalDashboard(token,1,db,now)).plan,before);
  assert.throws(()=>parseTrainingProgram('Неделя',[]),{status:400});
  const selected=before.days[4];
  await journalAction(token,1,'journal_save',{...workout(),title:selected.title,exercises:selected.exercises.map(x=>({name:x.name,sets:[{reps:x.reps,weight:x.weight}]}))},{db,now});
  assert.equal((await journalDashboard(token,1,db,now)).sessions[0].title,'День 5');
  await coachAction(token,99,{...body,days:trainingDays.slice(0,3)},ctx);
  assert.equal((await journalDashboard(token,1,db,now)).sessions.length,1);
  await coachAction(token,99,{op:'training_plan_clear',confirm:true,code:code(1)},ctx);
  assert.equal((await journalDashboard(token,1,db,now)).plan,null);assert.equal((await journalDashboard(token,1,db,now)).sessions.length,1);
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
test('large program payload still requires valid Telegram signature and owner; other actions keep old size cap',async()=>{
 const oldEnv=process.env.VERCEL_ENV,oldToken=process.env.TELEGRAM_BOT_TOKEN,oldOwner=process.env.ADMIN_TELEGRAM_CHAT_ID;
 process.env.VERCEL_ENV='production';process.env.TELEGRAM_BOT_TOKEN=token;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:2})});
 p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(token).digest()).update([...p].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));
 const days=Array.from({length:5},()=>({title:'День',exercises:Array.from({length:12},()=>({name:'Я'.repeat(60),sets:3,reps:8,weight:20}))}));
 const body={initData:p.toString(),action:'coach_action',op:'training_plan',confirm:true,title:'Неделя',days,padding:'x'.repeat(3000)};
 assert.ok(Buffer.byteLength(JSON.stringify(body))>12000);
 const run=b=>handler.fetch(new Request('https://test.example/api/miniapp',{method:'POST',body:JSON.stringify(b)}));
 assert.equal((await run(body)).status,403);
 assert.equal((await run({...body,initData:'forged'})).status,401);
 assert.equal((await run({...body,action:'dashboard'})).status,400);
 assert.equal((await run({...body,padding:'x'.repeat(33000)})).status,413);
 }finally{for(const [k,v] of Object.entries({VERCEL_ENV:oldEnv,TELEGRAM_BOT_TOKEN:oldToken,ADMIN_TELEGRAM_CHAT_ID:oldOwner})){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});
test('monthly strength progress counts saved sessions and sets only for that athlete',async()=>{
 const {db}=fixture(),at=Date.parse('2026-12-01T00:30:00+11:00');
 const s=(date,sets)=>({date,exercises:[{sets:Array.from({length:sets},()=>({reps:8,weight:12}))}]});
 const rows=[s('2026-11-30',3),s('2026-12-01',4),s('2026-12-02',6)];
 assert.deepEqual(journalProgress(rows,at),{month:'2026-12',sessions:1,sets:4});
 await db.write(journalPath(token,1),{version:1,sessions:rows});
 assert.deepEqual(await strengthProgress(token,1,db,at),{month:'2026-12',sessions:1,sets:4});
 assert.deepEqual(await strengthProgress(token,2,db,at),{month:'2026-12',sessions:0,sets:0});
});

test('solo calendar entries are private and survive workout writes without counting as strength',async()=>{
 const {planSolo,calendarProgress}=await import('../lib/journal.mjs');
 const {db}=fixture(),date=new Date(now+11*3600000).toISOString().slice(0,10);
 const body={date,kind:'Бег',action:'solo_add',confirm:true};
 const read=id=>calendarProgress(token,id,db,now);
 await assert.rejects(planSolo(token,1,{...body,confirm:false},db,now));
 await assert.rejects(planSolo(token,1,{...body,date:'invalid'},db,now));
 await planSolo(token,1,body,db,now);await planSolo(token,1,body,db,now);
 assert.equal((await read(1)).planned.length,1);assert.deepEqual((await read(2)).planned,[]);
 await planSolo(token,1,{...body,action:'solo_done'},db,now);
 assert.equal((await read(1)).progress.sessions,0);
 const w=workout();await journalAction(token,1,'journal_save',w,{db,now});
 assert.equal((await read(1)).planned[0].done,true);
 await journalAction(token,1,'journal_delete',{id:w.id,confirm:true},{db,now});
 assert.equal((await read(1)).planned.length,1);
 await planSolo(token,1,{...body,action:'solo_remove'},db,now);
 assert.deepEqual((await read(1)).planned,[]);
});

test('strength blocks survive assignment, copy and templates; invalid rounds and separated groups never replace the plan',async()=>{
 const {db,code}=fixture(),old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{
  const e=(name,block,sets=3)=>({name,sets,reps:8,weight:20,...(block?{block}:{})});
  const exercises=[e('Жим','S1'),e('Тяга','S1'),e('Присед','C1',2),e('Выпад','C1',2),e('Планка','C1',2),e('Икры',null,1)];
  const plan={title:'Неделя',days:[{title:'День',exercises}]};
  const run=(op,fields)=>coachAction(token,99,{op,confirm:true,...fields},{db,send:async()=>({})});
  const first=await run('training_plan',{code:code(1),...plan});
  assert.deepEqual((await journalDashboard(token,1,db,now)).plan.days[0].exercises,exercises);
  for(const bad of [
   [e('Жим','S1')],
   [e('Жим','S1'),e('Тяга','S1',2)],
   [e('Жим','S1'),e('Присед'),e('Тяга','S1')],
   [e('Жим','C1'),e('Тяга','C1')],
   [e('Жим','bad'),e('Тяга','bad')],
   Array.from({length:7},(_,i)=>e('Круг '+i,'C1',1))
  ])await assert.rejects(run('training_plan',{code:code(1),title:'Неверный',days:[{title:'День',exercises:bad}]}),{status:400});
  assert.deepEqual((await journalDashboard(token,1,db,now)).plan.days[0].exercises,exercises);
  const saved=await run('template_save',{code:code(1),kind:'strength',name:'Блоки'});
  await run('template_apply',{code:code(2),kind:'strength',templateId:saved.coach.templates[0].id});
  assert.deepEqual((await journalDashboard(token,2,db,now)).plan.days[0].exercises,exercises);
  await run('copy_plan',{code:code(2),kind:'strength',source:code(1)});
  assert.deepEqual((await journalDashboard(token,2,db,now)).plan.days[0].exercises,exercises);
  await assert.rejects(run('training_plan',{code:code(1),expectedPlanVersion:'stale',...plan}),{status:409});
  assert.equal(first.coach.clients.find(c=>c.code===code(1)).trainingPlan.days[0].exercises[0].block,'S1');
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});

test('concurrent reconnect retries with the same workout ID commit once without overwriting other workouts',async()=>{
 const {db}=fixture(),original=workout(),queued=workout(),another=workout();
 const save=w=>journalAction(token,1,'journal_save',w,{db,now});
 await save(original);
 await Promise.all([save(queued),save(queued),save(another)]);
 const {sessions}=await journalDashboard(token,1,db,now);
 assert.equal(sessions.length,3);
 assert.equal(sessions.filter(s=>s.id===queued.id).length,1);
 assert.ok(sessions.some(s=>s.id===original.id));
 assert.ok(sessions.some(s=>s.id===another.id));
});

test('trainer session requires a separate revocable write grant; retries append once and never change finance, personal entries or other clients',async()=>{
 const {coachJournalSave}=await import('../lib/journal.mjs'),{communityAction}=await import('../lib/community.mjs'),{financePath}=await import('../lib/finance.mjs');
 const {db,rows,code}=fixture(),old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{
  const base=workout(),body={...base,code:code(1),confirm:true},run=(b=body,id=99)=>coachJournalSave(token,id,b,{db,now});
  await journalAction(token,1,'journal_save',workout(),{db,now});
  const personal=structuredClone(rows.get(journalPath(token,1)).profile.sessions[0]);
  await communityAction(token,1,'community_coach_strength',{confirm:true,enabled:true},{db,now});
  await assert.rejects(run(),{status:403});
  await assert.rejects(communityAction(token,1,'community_coach_journal',{enabled:true},{db,now}),{status:400});
  await communityAction(token,1,'community_coach_journal',{confirm:true,enabled:true},{db,now});
  const c=(await coachDashboard(token,99,db,now)).clients.find(x=>x.code===code(1));const grant=c.journalGrant;
  assert.equal(typeof grant,'string');
  const payload={...body,grant};
  await assert.rejects(run(payload,2),{status:403});
  await assert.rejects(run({...payload,code:code(2)}),{status:403});
  const before=rows.get(financePath(token)),result=await run(payload);
  assert.deepEqual(Object.keys(result).sort(),['id','message','saved']);assert.equal(result.saved,true);
  await run(payload);const diary=await journalDashboard(token,1,db,now);
  assert.equal(diary.sessions.length,2);assert.equal(diary.sessions.find(x=>x.id===base.id).source,'coach');
  assert.deepEqual(diary.sessions.find(x=>x.id===personal.id),personal);
  assert.equal((await journalDashboard(token,2,db,now)).sessions.length,0);assert.deepEqual(rows.get(financePath(token)),before);
  await assert.rejects(run({...payload,title:'Другая запись'}),{status:409});
  await communityAction(token,1,'community_coach_journal',{confirm:true,enabled:false},{db,now});
  await assert.rejects(run({...payload,id:randomUUID()}),{status:403});
  await communityAction(token,1,'community_coach_journal',{confirm:true,enabled:true},{db,now});
  await assert.rejects(run({...payload,id:randomUUID()}),{status:403});
  assert.equal((await journalDashboard(token,1,db,now)).sessions.length,2);
  await journalAction(token,1,'journal_delete',{id:base.id,confirm:true},{db,now});assert.equal((await journalDashboard(token,1,db,now)).sessions.length,1);
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
test('trainer write consent revoked after reading journal prevents append; permission does not imply read access',async()=>{
 const {coachJournalSave}=await import('../lib/journal.mjs'),{communityAction}=await import('../lib/community.mjs'),{coachStrengthProgress}=await import('../lib/coachapp.mjs');
 const {db,rows,code}=fixture(),old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{
  await communityAction(token,1,'community_coach_journal',{confirm:true,enabled:true},{db,now});const grant=rows.get(clubPath(token)).profile.members[code(1)].coachJournalGrant;
  await assert.rejects(coachStrengthProgress(token,99,code(1),db,now),{status:403});
  const read=db.read;let revoke=true;const race={...db,read:async k=>{const row=await read(k);if(k===journalPath(token,1)&&revoke){revoke=false;await communityAction(token,1,'community_coach_journal',{confirm:true,enabled:false},{db,now})}return row}};
  await assert.rejects(coachJournalSave(token,99,{...workout(),code:code(1),grant,confirm:true},{db:race,now}),{status:403});assert.equal(rows.has(journalPath(token,1)),false);
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});

test('journal dashboard reads registry, journal and AI program in one batch without changing response or write path',async()=>{
 const {db}=fixture(),{aiProgramPath}=await import('../lib/journal.mjs');
 await journalAction(token,1,'journal_save',workout(),{db,now});
 const expected=await journalDashboard(token,1,db,now),calls=[];
 const batched={readMany:async paths=>{calls.push(paths);return Promise.all(paths.map(db.read))},read:async p=>{throw Error('Unexpected individual read '+p)}};
 assert.deepEqual(await journalDashboard(token,1,batched,now),expected);
 assert.deepEqual(calls,[[clubPath(token),journalPath(token,1),aiProgramPath(token,1)]]);
});

test('history uses one athlete-keyed read; unchanged revision omits diary but changes on save, membership expiry and deletion',async()=>{
 const {db,rows,code}=fixture(),{journalHistory,journalDashboardRead}=await import('../lib/journal.mjs');
 const a=workout();await journalAction(token,1,'journal_save',a,{db,now});await journalAction(token,2,'journal_save',{...workout(),title:'Other athlete'},{db,now});
 const full=await journalDashboardRead(token,1,null,db,now),calls=[];
 const measured={...db,read:async p=>{calls.push(p);return db.read(p)}};
 assert.deepEqual(await journalHistory(token,1,measured),{sessions:full.journal.sessions});assert.deepEqual(calls,[journalPath(token,1)]);
 assert.ok(!JSON.stringify(full).includes('Other athlete'));
 assert.deepEqual(await journalDashboardRead(token,1,full.journal.revision,db,now),{unchanged:true,revision:full.journal.revision});
 const exp=await journalDashboardRead(token,1,full.journal.revision,db,now+2*86400000);assert.equal(exp.journal.member,false);
 await journalAction(token,1,'journal_save',workout(),{db,now});const saved=await journalDashboardRead(token,1,full.journal.revision,db,now);assert.equal(saved.journal.sessions.length,2);
 await journalAction(token,1,'journal_delete',{id:'all',confirm:true},{db,now});const cleared=await journalDashboardRead(token,1,saved.journal.revision,db,now);assert.deepEqual(cleared.journal.sessions,[]);
 assert.equal((await journalHistory(token,2,db)).sessions.length,1);
});
