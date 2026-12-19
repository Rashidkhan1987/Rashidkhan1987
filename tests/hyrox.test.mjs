import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {hyroxAction,hyroxDashboard,parseBenchmark} from '../lib/hyrox.mjs';
import {clubUpdate,clubPath} from '../lib/club.mjs';
import {coachDashboard} from '../lib/coachapp.mjs';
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
