import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {workoutFor,workoutCount,workoutCaption} from '../lib/workouts.mjs';
import {publishWorkout,workoutImage,workoutRoute,replyWorkout} from '../lib/workout-publish.mjs';
import {bindDestination} from '../lib/daily.mjs';
import {clubPath} from '../lib/club.mjs';
import {hyroxAction,hyroxDashboard} from '../lib/hyrox.mjs';
import {secretFor} from '../lib/bot.mjs';
import dailyHandler from '../api/workout.js';
import webhook from '../api/telegram.js';
const token='test-workout',now=new Date('2026-12-19T22:00:00Z');
function fake(){const rows=new Map();let n=0;return {rows,db:{read:async p=>rows.get(p)||null,write:async(p,v,etag)=>{assert.equal(rows.get(p)?.etag,etag);rows.set(p,{profile:structuredClone(v),etag:String(++n)})},remove:async(p,etag)=>{assert.equal(rows.get(p)?.etag,etag);rows.delete(p)}}}}
test('daily content changes exactly at 09:00 Sakhalin, 28 workouts, no extra AI, captions fit Telegram',()=>{
 const prev=workoutFor(new Date(now.getTime()-1000)),w=workoutFor(now);
 assert.equal(prev.key,'2026-12-19');assert.equal(w.key,'2026-12-20');assert.equal(w.index,0);assert.equal(workoutCount,28);
 const seen=new Set();for(let i=0;i<28;i++){
  const workout=workoutFor(new Date(now.getTime()+i*86400000));seen.add(workout.title);
  assert.ok(workout.warmup&&workout.cooldown&&workout.beginner&&workout.steps.length>1);assert.ok(workoutCaption(workout).length<1024);
 }assert.equal(seen.size,28);
 assert.equal(workoutFor(new Date(now.getTime()+28*86400000)).title,w.title);
 assert.equal(workoutImage(w).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
});
test('publication is limited to configured verified destination and at most once per day, not before 09:00',async()=>{
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';const {db}=fake();
 let posts=0;const send=async(t,method,body)=>method==='getMe'?{username:'FitBot',id:17}:{status:'administrator'};
 const fetcher=async(url,o)=>{posts++;assert.ok(url.endsWith('/sendPhoto'));assert.equal(o.body.get('chat_id'),'-55');assert.equal(o.body.get('message_thread_id'),'8');assert.equal(o.body.get('caption'),workoutCaption(workoutFor(now)));assert.ok(o.body.get('photo') instanceof Blob);assert.match(o.body.get('reply_markup'),/start=hyrox_day/);return Response.json({ok:true})};
 try{
 assert.equal((await publishWorkout(token,now,db,send,fetcher)).status,'not_bound');
 await bindDestination(token,{chatId:-55,threadId:8,owner:99},db);
 assert.equal((await publishWorkout(token,new Date(now.getTime()-1000),db,send,fetcher)).status,'before_window');
 assert.equal((await publishWorkout(token,now,db,async()=>({status:'member'}),fetcher)).status,'owner_not_admin');
 await assert.rejects(publishWorkout(token,now,db,send,async()=>Response.json({ok:false},{status:429})));
 assert.equal((await publishWorkout(token,now,db,send,fetcher)).status,'published');
 assert.equal((await publishWorkout(token,now,db,send,fetcher)).status,'already_sent');assert.equal(posts,1);
 const next=new Date(now.getTime()+86400000);
 await assert.rejects(publishWorkout(token,next,db,send,async()=>{throw Error('timeout')}));
 assert.equal((await publishWorkout(token,next,db,send,fetcher)).status,'already_sent');
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
test('private bot serves same workout without AI or membership; ignores group request; cron requires secret',async()=>{
 const text='/start hyrox_day',message={from:{id:7},chat:{type:'private',id:7},text},sent=[];
 assert.equal(workoutRoute({message}),true);assert.equal(workoutRoute({message:{text:'креатин'}}),false);
 assert.equal(await replyWorkout({message},token,async(t,m,b)=>sent.push(b),now),true);assert.equal(sent[0].text,workoutCaption(workoutFor(now)));
 assert.equal(await replyWorkout({message:{...message,chat:{type:'group',id:-1}}},token,async()=>{throw Error('unexpected')},now),false);
 assert.equal((await dailyHandler.fetch(new Request('https://test.example/api/workout'))).status,401);
 const old=process.env.TELEGRAM_BOT_TOKEN,oldFetch=globalThis.fetch;process.env.TELEGRAM_BOT_TOKEN=token;let n=0;
 globalThis.fetch=async(url,options)=>{assert.ok(url.endsWith('/sendMessage'));assert.match(JSON.parse(options.body).text,/Тренировка дня/);n++;return Response.json({ok:true,result:{}})};
 try{const r=await webhook.fetch(new Request('https://test.example/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':secretFor(token)},body:JSON.stringify({message:{...message,message_id:1}})}));assert.equal(r.status,200);assert.equal(n,1)}finally{globalThis.fetch=oldFetch;if(old===undefined)delete process.env.TELEGRAM_BOT_TOKEN;else process.env.TELEGRAM_BOT_TOKEN=old}
});
test('daily result saved only for verified member; shared content visible to everyone, private records isolated',async()=>{
 const {db,rows}=fake();const code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
 const m=id=>({id,until:+now+86400000,manual:false,hyrox:[]});
 rows.set(clubPath(token),{profile:{version:1,members:{[code(1)]:m(1),[code(2)]:m(2)},slots:[],notified:{}},etag:'first'});
 const nonce=randomUUID(),body={nonce,confirm:true,workoutKey:workoutFor(now).key,seconds:1200,variant:'adapted',completion:'complete',detail:'2 круга'};
 assert.deepEqual((await hyroxDashboard(token,3,db,+now)).workout,workoutFor(now));
 const run=(id,fields)=>hyroxAction(token,id,'hyrox_wod',fields,{db,now:+now});
 await assert.rejects(run(3,body),{status:409});
 await assert.rejects(run(1,{...body,confirm:false}),{status:400});
 await assert.rejects(run(1,{...body,workoutKey:'2026-12-19'}),{status:409});
 const result=await run(1,body);assert.equal(result.hyrox.results[0].benchmark,'wod');assert.equal(result.hyrox.results[0].detail,'2 круга');
 assert.equal((await run(1,body)).hyrox.results.length,1);
 assert.equal((await hyroxDashboard(token,2,db,+now)).results.length,0);
 await hyroxAction(token,1,'hyrox_delete',{confirm:true,resultId:nonce},{db,now:+now});assert.equal((await hyroxDashboard(token,1,db,+now)).results.length,0);
});


test('former workout cron cannot publish to Telegram even with valid credentials',async()=>{
 const saved={};for(const k of ['CRON_SECRET','TELEGRAM_BOT_TOKEN','VERCEL_ENV'])saved[k]=process.env[k];
 Object.assign(process.env,{CRON_SECRET:'fake',TELEGRAM_BOT_TOKEN:'fake',VERCEL_ENV:'production'});
 try{const r=await dailyHandler.fetch(new Request('https://test.example/api/workout',{headers:{authorization:'Bearer fake'}}));assert.deepEqual(await r.json(),{status:'group_publication_disabled'})}
 finally{for(const k of Object.keys(saved)){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k]}}
});

test('daily HYROX running distance reflects main complex, not a competition distance',()=>{
 const now=Date.parse('2026-12-20T00:00:00Z');
 const bank=Array.from({length:28},(_,i)=>workoutFor(new Date(now+i*86400000)));
 assert.equal(bank.find(w=>w.title==='Run + Ski').runMeters,1200);
 assert.equal(bank.find(w=>w.title==='Run & Row').runMeters,1500);
 assert.equal(bank.find(w=>w.title==='Easy Engine').runMeters,null);
 assert.equal(bank.find(w=>w.title==='Ski Intervals').runMeters,null);
 assert.ok(bank.every(w=>w.runMeters===null||w.runMeters>0&&w.runMeters<8000));
});
