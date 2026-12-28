import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {personalAction,personalPath} from '../lib/personal.mjs';
import {fitnessPath} from '../lib/fitness.mjs';
import {communityAction,weekStart} from '../lib/community.mjs';
import {clubPath} from '../lib/club.mjs';
import {journalPath} from '../lib/journal.mjs';
import {coachAction,coachDashboard} from '../lib/coachapp.mjs';
import handler from '../api/personal.js';
const token='new-tests',now=Date.parse('2026-12-19T10:00:00Z'),day='2026-12-19';
const code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
function setup(){const rows=new Map();let n=0;const db={read:async k=>structuredClone(rows.get(k)),write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})}};const m=id=>({id,until:now+86400000,manual:false,hyrox:[],recovery:[],marks:[]});rows.set(clubPath(token),{profile:{version:1,members:{[code(1)]:m(1),[code(2)]:m(2)},slots:[],notified:{}},etag:'initial'});return {db,rows,p:(id,action,b)=>personalAction(token,id,action,b,{db,now}),c:(id,action,b)=>communityAction(token,id,action,b,{db,now})}}
test('personal entries are private, adult-only numerical data, meal shares bot diary and photo encryption',async()=>{
 const {db,rows,p}=setup(),id=randomUUID(),image=Buffer.from([255,216,...Array(30).fill(42),255,217]).toString('base64');
 await assert.rejects(p(1,'measurement_save',{confirm:true,id,date:day,weight:70}),{status:400});
 await p(1,'meal_save',{confirm:true,id,date:day,description:'Рис'});
 assert.equal(rows.get(fitnessPath(token,1)).profile.meals[0].description,'Рис');
 await p(1,'personal_adult',{confirm:true,adult:true});
 await p(1,'measurement_save',{confirm:true,id,date:day,weight:70,waist:80});
 const photoId=randomUUID();await p(1,'photo_save',{confirm:true,id:photoId,date:day,image});
 assert.doesNotMatch(JSON.stringify(rows.get(personalPath(token,1))),new RegExp(image.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.equal((await p(1,'photo_get',{id:photoId})).image,image);
 assert.equal((await p(2,'personal_dashboard',{})).personal.measurements.length,0);
 await assert.rejects(p(2,'photo_get',{id:photoId}),{status:403});
 await p(1,'personal_delete',{confirm:true,id:photoId,kind:'photos'});assert.equal((await p(1,'personal_dashboard',{})).personal.photos.length,0);
});
test('AI requires member, explicit consent, valid image and existing quota before call',async()=>{
 const {db}=setup(),image=Buffer.from([255,216,...Array(30).fill(42),255,217]).toString('base64');let calls=0;
 const opts={db,now,auth:'test',quota:async()=>true,recognize:async()=>{calls++;return 'Рис'}};
 await assert.rejects(personalAction(token,1,'food_recognize',{image,confirm:false},opts),{status:400});
 await assert.rejects(personalAction(token,3,'food_recognize',{image,confirm:true},opts),{status:403});
 await assert.rejects(personalAction(token,1,'food_recognize',{image,confirm:true},{...opts,quota:async()=>false}),{status:429});
 assert.equal(calls,0);assert.equal((await personalAction(token,1,'food_recognize',{image,confirm:true},opts)).description,'Рис');assert.equal(calls,1);
});
test('ranking publishes capped anonymous weekly scores only with consent, revocation removes snapshot',async()=>{
 const {db,c}=setup();await db.write(journalPath(token,1),{version:1,sessions:[{date:'2026-12-18'},{date:day}]});
 const initial=(await c(1,'community_dashboard',{})).community;assert.equal(initial.stats.strength,2);assert.equal(initial.strengthBoard.length,0);
 await c(1,'community_rank',{confirm:true,enabled:true});const other=(await c(2,'community_dashboard',{})).community;
 assert.equal(other.strengthBoard[0].score,2);assert.ok(!JSON.stringify(other).includes(code(1)));
 await c(1,'community_coach',{confirm:true,enabled:true});assert.equal((await c(1,'community_dashboard',{})).community.coachSnapshot.week,weekStart(now));
 await c(1,'community_rank',{confirm:true,enabled:false});assert.equal((await c(2,'community_dashboard',{})).community.strengthBoard.length,0);
 await c(1,'community_coach',{confirm:true,enabled:false});assert.equal((await c(1,'community_dashboard',{})).community.coachSnapshot,null);
});
test('unsigned personal API is rejected',async()=>{const prev=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';try{const r=await handler.fetch(new Request('https://test/api/personal',{method:'POST',body:JSON.stringify({action:'personal_dashboard',id:1})}));assert.equal(r.status,401)}finally{if(prev===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=prev}});
test('coach copies and templates only as owner; copied HYROX plan has new identity',async()=>{
 const {db,rows}=setup(),old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';try{
 const m=rows.get(clubPath(token)).profile.members[code(1)];for(const x of Object.values(rows.get(clubPath(token)).profile.members))x.until=Date.now()+86400000;
 m.hyroxPlan={id:'original',title:'Run',days:[{title:'Day',blocks:[{name:'Бег',unit:'meters',amount:500,rounds:1,load:null}]}]};
 const opts={db,send:async()=>{}},save={confirm:true,op:'template_save',kind:'hyrox',code:code(1),name:'План'};
 await assert.rejects(coachAction(token,1,save,opts),{status:403});const result=await coachAction(token,99,save,opts),template=result.coach.templates[0];
 await coachAction(token,99,{confirm:true,op:'template_apply',kind:'hyrox',code:code(2),templateId:template.id},opts);
 const c=(await coachDashboard(token,99,db)).clients.find(x=>x.code===code(2));assert.notEqual(c.hyroxPlan.id,m.hyroxPlan.id);assert.equal(c.hyroxPlan.title,'Run');
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});

test('daily nutrition totals use Sakhalin, include older rows and preserve private goals',async()=>{
 const {db,rows,p}=setup();
 const goals={kcal:2200,protein:135},opts={confirm:true,goals};
 await assert.rejects(p(1,'food_goals',opts),{status:403});
 await p(1,'personal_adult',{confirm:true,adult:true});
 await p(2,'personal_adult',{confirm:true,adult:true});
 await assert.rejects(p(1,'food_goals',{confirm:true,goals:{protein:-1}}));
 await p(1,'food_goals',opts);
 const meal={confirm:true,id:randomUUID(),date:day,description:'Рис',nutrients:{kcal:[100,130],protein:[3,5],fat:[1,1],carbs:[22,29]}};
 await p(1,'meal_save',meal);
 await p(1,'meal_save',{...meal,id:randomUUID(),date:'2026-12-18'});
 await p(1,'meal_save',{...meal,id:randomUUID(),nutrients:null});
 const state=rows.get(fitnessPath(token,1)).profile;
 for(let i=0;i<100;i++)state.meals.push({date:'2026-12-18',description:'Суп'});
 const read=async id=>(await p(id,'personal_dashboard',{})).personal.daily;
 const daily=await read(1);
 assert.equal(daily.count,2);assert.equal(daily.missing,1);assert.deepEqual(daily.totals,meal.nutrients);
 assert.deepEqual(daily.goals,goals);assert.deepEqual((await read(2)).goals,{});
 const tomorrow=(await personalAction(token,1,'personal_dashboard',{},{db,now:now+3*3600000})).personal.daily;
 assert.equal(tomorrow.date,'2026-12-20');assert.equal(tomorrow.count,0);assert.deepEqual(tomorrow.goals,goals);
 await p(1,'meal_delete',{confirm:true,date:day,index:0,description:'Рис'});
 assert.deepEqual((await read(1)).totals.kcal,[0,0]);
 await p(1,'food_goals_clear',{confirm:true});assert.deepEqual((await read(1)).goals,{});
});

test('recovery check-in is private by default, one per day, isolated, editable and independently revocable',async()=>{
 const {db,c}=setup();
 const initial=(await c(1,'community_dashboard',{})).community;assert.deepEqual(initial.recovery,[]);assert.equal(initial.aiOptIn,false);assert.equal(initial.recoveryOptIn,false);
 const body={confirm:true,sleep:'good',energy:'medium',wellbeing:'good'};
 await assert.rejects(c(1,'community_recovery_save',{...body,confirm:false}),{status:400});
 await assert.rejects(c(1,'community_recovery_save',{...body,sleep:'bad'}),{status:400});
 const first=(await c(1,'community_recovery_save',body)).community.recovery;
 assert.equal(first.length,1);assert.equal(first[0].score,'medium');
 const updated=(await c(1,'community_recovery_save',{...body,energy:'tired'})).community.recovery;assert.equal(updated.length,1);assert.equal(updated[0].score,'tired');
 assert.deepEqual((await c(2,'community_dashboard',{})).community.recovery,[]);
 await c(1,'community_coach_recovery',{confirm:true,enabled:true});
 assert.equal((await c(1,'community_dashboard',{})).community.aiOptIn,false);
 await c(1,'community_coach_ai',{confirm:true,enabled:true});
 await c(1,'community_coach_recovery',{confirm:true,enabled:false});
 const out=(await c(1,'community_dashboard',{})).community;assert.equal(out.recoveryOptIn,false);assert.equal(out.aiOptIn,true);assert.equal(out.recovery.length,1);
 assert.deepEqual((await c(1,'community_recovery_clear',{confirm:true})).community.recovery,[]);
});
