import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {journalAction,journalDashboard,journalPath,parseTrainingPlan} from '../lib/journal.mjs';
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
 try{for(const action of ['journal_dashboard','journal_save','journal_delete']){const r=await handler.fetch(new Request('https://example.com/api/miniapp',{method:'POST',body:JSON.stringify({action,id:1})}));assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store')}}
 finally{if(old===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=old}
});
