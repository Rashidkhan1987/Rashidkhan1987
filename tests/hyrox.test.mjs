import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {hyroxAction,hyroxDashboard,parseBenchmark,parseHyroxPlan} from '../lib/hyrox.mjs';
import {clubUpdate,clubPath} from '../lib/club.mjs';
import {coachDashboard,coachAction} from '../lib/coachapp.mjs';
import handler from '../api/miniapp.js';
const token='hyrox-test',now=Date.parse('2026-12-19T10:00:00Z');
const code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const input={benchmark:'run',seconds:300,date:day,confirm:true};
function setup(){const rows=new Map();let n=0;const db={read:async k=>rows.get(k),write:async(k,profile,etag,ttl)=>{assert.equal(rows.get(k)?.etag,etag);assert.equal(ttl,90);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})}};
 const m=id=>({id,until:now+86400000,manual:false,hyrox:[],state:null,share:false,remind:false,challenge:false,recovery:[],marks:[]});
 rows.set(clubPath(token),{profile:{version:1,members:{[code(1)]:m(1),[code(2)]:m(2)},slots:[],notified:{},coachState:null},etag:'initial'});
 return {db,rows,run:(id,action,fields)=>hyroxAction(token,id,action,fields,{db,now})}}
test('HYROX benchmark validation requires comparable load or race format, valid date and duration',()=>{
 const nonce=randomUUID();assert.equal(parseBenchmark({...input,nonce},now).text,'Бег 1 км · 5:00');
 for(const patch of [{benchmark:'bad'},{benchmark:'__proto__'},{seconds:0},{seconds:300.5},{seconds:36001},{date:'2026-02-30'},{date:'2099-01-01'},{benchmark:'push'},{benchmark:'pull',load:601},{benchmark:'race',format:'invalid'}])assert.throws(()=>parseBenchmark({...input,nonce,...patch},now),{status:400});
 assert.equal(parseBenchmark({...input,nonce,benchmark:'push',load:123.5},now).load,123.5);
 assert.equal(parseBenchmark({...input,nonce,benchmark:'race',format:'solo_open'},now).format,'solo_open')
});
test('personal results share existing club registry, preserve legacy entries, and do not leak to other clients or owner',async()=>{
 const {db,rows,run}=setup(),row=rows.get(clubPath(token));row.profile.members[code(1)].hyrox=[{date:day,text:'Старый результат'}];
 const nonce=randomUUID();const saved=await run(1,'hyrox_save',{...input,nonce});
 assert.equal(saved.hyrox.results.length,2);assert.equal(saved.hyrox.results[0].text,'Старый результат');assert.equal(saved.hyrox.results[1].seconds,300);
 assert.equal((await run(1,'hyrox_save',{...input,nonce})).hyrox.results.length,2);
 await assert.rejects(run(1,'hyrox_save',{...input,nonce,seconds:400}),{status:409});
 assert.equal((await hyroxDashboard(token,2,db,now)).results.length,0);
 await run(2,'hyrox_delete',{confirm:true,resultId:nonce});assert.equal((await hyroxDashboard(token,1,db,now)).results.length,2);
 assert.equal((await hyroxDashboard(token,3,db,now)).member,false);await assert.rejects(run(3,'hyrox_save',{...input,nonce}),{status:409});
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{const owner=await coachDashboard(token,99,db,now);assert.doesNotMatch(JSON.stringify(owner),/Старый результат|Бег 1 км/)}finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
 await run(1,'hyrox_delete',{confirm:true,resultId:nonce});assert.equal((await hyroxDashboard(token,1,db,now)).results.length,1);
 const legacy=(await hyroxDashboard(token,1,db,now)).results[0].id;await run(1,'hyrox_delete',{confirm:true,resultId:legacy});assert.equal((await hyroxDashboard(token,1,db,now)).results.length,0);
 await assert.rejects(run(1,'hyrox_save',{...input,nonce:randomUUID(),confirm:false}),{status:400})
});
test('HYROX results stop at 60, expired data cannot be read, API rejects unsigned ID',async()=>{
 const {rows,db,run}=setup(),r=rows.get(clubPath(token)).profile;
 r.members[code(1)].hyrox=Array.from({length:60},()=>({date:day,text:'legacy'}));
 await assert.rejects(run(1,'hyrox_save',{...input,nonce:randomUUID()}),{status:409});
 r.members[code(2)].until=now-1;assert.equal((await hyroxDashboard(token,2,db,now)).member,false);
 const old=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';try{const res=await handler.fetch(new Request('https://test.example/api/miniapp',{method:'POST',body:JSON.stringify({action:'hyrox_dashboard',id:1,initData:'fake'})}));assert.equal(res.status,401);assert.equal(res.headers.get('cache-control'),'no-store')}finally{if(old===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=old}
});
test('independent strength and HYROX plans, owner authorization, results and clear without altering strength',async()=>{
 const {db,rows,run}=setup(),old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{
  const live=rows.get(clubPath(token));live.profile.members[code(1)].until=Date.now()+86400000;live.profile.members[code(2)].until=Date.now()+86400000;
  const strength={title:'Силовая',exercises:[{name:'Жим',sets:3,reps:10,weight:30}]};live.profile.members[code(1)].trainingPlan=strength;
  const days=[{title:'Интервалы',blocks:[{name:'Бег',unit:'meters',amount:500,rounds:3,load:null},{name:'Wall Balls',unit:'reps',amount:20,rounds:3,load:6}]},{title:'Гребля',blocks:[{name:'RowErg',unit:'seconds',amount:120,rounds:4,load:null}]}];
  const request={op:'hyrox_plan',confirm:true,code:code(1),title:'HYROX неделя',days},sent=[];
  const ctx={db,send:async(t,m,b)=>sent.push(b)};
  await assert.rejects(coachAction(token,2,request,ctx),{status:403});await coachAction(token,99,request,ctx);
  const d=await hyroxDashboard(token,1,db,now);assert.equal(d.plan.days.length,2);assert.equal(d.plan.days[1].blocks[0].unit,'seconds');assert.equal((await hyroxDashboard(token,2,db,now)).plan,null);assert.equal(sent[0].chat_id,1);
  assert.deepEqual(rows.get(clubPath(token)).profile.members[code(1)].trainingPlan,strength);
  const payload={confirm:true,nonce:randomUUID(),planId:d.plan.id,dayIndex:1,date:day,seconds:600,completion:'complete'};
  await assert.rejects(run(2,'hyrox_plan_save',payload),{status:409});await assert.rejects(run(1,'hyrox_plan_save',{...payload,dayIndex:5}),{status:409});
  const result=await run(1,'hyrox_plan_save',payload);assert.equal(result.hyrox.results[0].title,'Гребля');assert.equal(result.hyrox.results[0].benchmark,'plan');assert.equal(result.hyrox.results[0].dayIndex,1);
  assert.equal((await run(1,'hyrox_plan_save',payload)).hyrox.results.length,1);
  assert.equal((await hyroxDashboard(token,2,db,now)).results.length,0);
  assert.doesNotMatch(JSON.stringify(await coachDashboard(token,99,db,now)),/"seconds":600/);
  await coachAction(token,99,{op:'hyrox_plan_clear',confirm:true,code:code(1)},ctx);
  const after=await hyroxDashboard(token,1,db,now);assert.equal(after.plan,null);assert.equal(after.results.length,1);assert.deepEqual(rows.get(clubPath(token)).profile.members[code(1)].trainingPlan,strength);
  for(const bad of [{unit:'kg'},{rounds:0},{amount:0},{load:-1}])assert.throws(()=>parseHyroxPlan('План',[{title:'День',blocks:[{...days[0].blocks[0],...bad}]}]),{status:400});
  assert.throws(()=>parseHyroxPlan('План',Array(6).fill(days[0])),{status:400});
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
test('custom HYROX training without coach plan is private, validated, idempotent and deletable',async()=>{
 const {rows,db,run}=setup(),m=rows.get(clubPath(token)).profile.members[code(1)];
 m.trainingPlan={title:'Strength',exercises:[]};
 const workout={nonce:randomUUID(),title:'Свои интервалы',date:day,seconds:null,completion:'complete',confirm:true,blocks:[{name:'Бег',unit:'meters',amount:800,rounds:4,load:null},{name:'Wall Balls',unit:'reps',amount:20,rounds:2,load:6}]};
 for(const patch of [{confirm:false},{seconds:0},{date:'2099-01-01'},{title:'<script>'},{blocks:[]},{blocks:[{...workout.blocks[0],amount:0}]},{blocks:[{...workout.blocks[0],unit:'bad'}]},{blocks:Array(13).fill(workout.blocks[0])}])await assert.rejects(run(1,'hyrox_custom_save',{...workout,...patch}),{status:400});
 await assert.rejects(run(3,'hyrox_custom_save',workout),{status:409});
 const saved=await run(1,'hyrox_custom_save',workout);
 assert.equal(saved.hyrox.plan,null);assert.equal(saved.hyrox.results[0].benchmark,'custom');assert.equal(saved.hyrox.results[0].seconds,null);assert.deepEqual(saved.hyrox.results[0].blocks,workout.blocks);
 assert.equal((await run(1,'hyrox_custom_save',workout)).hyrox.results.length,1);
 await assert.rejects(run(1,'hyrox_custom_save',{...workout,seconds:600}),{status:409});
 assert.deepEqual((await hyroxDashboard(token,1,db,now)).results[0].blocks,workout.blocks);
 assert.equal((await hyroxDashboard(token,2,db,now)).results.length,0);
 const owner=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';try{assert.doesNotMatch(JSON.stringify(await coachDashboard(token,99,db,now)),/Свои интервалы/)}finally{if(owner===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=owner}
 assert.deepEqual(rows.get(clubPath(token)).profile.members[code(1)].trainingPlan,m.trainingPlan);
 await run(2,'hyrox_delete',{confirm:true,resultId:workout.nonce});assert.equal((await hyroxDashboard(token,1,db,now)).results.length,1);
 await run(1,'hyrox_delete',{confirm:true,resultId:workout.nonce});assert.equal((await hyroxDashboard(token,1,db,now)).results.length,0);
});
test('complete simulation records exactly 16 timings and race date is private',async()=>{
 const {run,db}=setup(),blocks=['SkiErg','Толкание саней','Тяга саней','Бёрпи с прыжком в длину','RowErg','Фермерская прогулка','Выпады с сэндбэгом','Wall Balls'].flatMap((name,i)=>['Бег '+(i+1)+' км',name]).map(name=>({name,unit:'seconds',amount:60,rounds:1,load:null}));
 const b={confirm:true,nonce:randomUUID(),title:'Симуляция HYROX',date:day,seconds:960,completion:'complete',blocks,simulation:true};
 await assert.rejects(run(1,'hyrox_custom_save',{...b,seconds:959}),{status:400});await assert.rejects(run(1,'hyrox_custom_save',{...b,simulation:false}),{status:400});
 const result=await run(1,'hyrox_custom_save',b);assert.equal(result.hyrox.results[0].blocks.length,16);assert.equal(result.hyrox.results[0].simulation,true);
 const race=await run(1,'hyrox_race_date',{confirm:true,date:'2027-01-01'});assert.equal(race.hyrox.raceDate,'2027-01-01');assert.equal((await hyroxDashboard(token,2,db,now)).raceDate,null);
});
