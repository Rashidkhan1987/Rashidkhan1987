import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {aiProgramAction,generateWeeklyProgram,parseAIProgramRequest,validateAIProgram} from '../lib/ai-program.mjs';
import {aiProgramPath,journalAction,journalDashboard} from '../lib/journal.mjs';
import {reserveAI} from '../lib/fitness.mjs';
import {clubPath} from '../lib/club.mjs';
import handler from '../api/miniapp.js';
const token='test-program-token',now=Date.parse('2026-12-20T00:00:00Z');
const request={goal:'Общая форма и ноги',days:3,level:'beginner',equipment:'bodyweight',adult:true,consent:true};
const sample=(n=3)=>({ok:true,days:Array.from({length:n},()=>({focus:'full',exercises:['airsquat','wallpushup','bridge','birddog','deadbug'].map(id=>({id,sets:2,reps:10}))}))});
function fixture(){
 const rows=new Map();let n=0;
 const db={read:async k=>structuredClone(rows.get(k)),write:async(k,profile,etag,ttl)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n),ttl})},remove:async(k,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}};
 const code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
 const trainer={title:'Назначенный тренером',exercises:[{name:'Присед',sets:3,reps:8,weight:30}]};
 rows.set(clubPath(token),{profile:{members:{[code(1)]:{id:1,until:now+86400000,trainingPlan:trainer},[code(2)]:{id:2,until:now+86400000}},slots:[]},etag:'0'});
 const calls=[];const ctx={db,now,auth:'secret-auth',access:async()=> 'allowed',quota:async(...args)=>{calls.push(['quota',args[2]]);return true},generate:async input=>{calls.push(['model',input.days]);return sample(input.days)}};
 return {db,rows,trainer,calls,ctx,run:(id,body=request,action='ai_program_generate',overrides={})=>aiProgramAction(token,id,action,body,{...ctx,...overrides})};
}
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {hyroxAction,hyroxDashboard} from '../lib/hyrox.mjs';
const ctx=vm.createContext({data:null,hyTypes:{push:{weighted:true,name:'Push'},ski:{name:'SkiErg'}},dayKey:at=>new Date(at).toISOString().slice(0,10)});
for(const file of ['runner','hyrox-live','balance'])vm.runInContext(readFileSync('public/app/'+file+'.js','utf8'),ctx);
const start='2026-12-20';
test('race format is validated, private and cleared with date',async()=>{
 const f=fixture(),r=f.rows.get(clubPath(token));Object.assign(r.profile,{version:1,notified:{}});
 const save=(format,date='2027-02-20')=>hyroxAction(token,1,'hyrox_race_date',{confirm:true,date,format},f.ctx);
 await assert.rejects(save('bad'),{status:400});
 await save('doubles_pro');
 assert.equal((await hyroxDashboard(token,1,f.db,now)).raceFormat,'doubles_pro');
 assert.equal((await hyroxDashboard(token,2,f.db,now)).raceDate,null);
 await save(undefined,null);
 assert.equal((await hyroxDashboard(token,1,f.db,now)).raceFormat,'solo_open');
});
test('compare like stations and estimate only same format',()=>{
 const row=(benchmark,seconds,load=null,format=null)=>({benchmark,seconds,load,format,date:start});
 const list=[row('push',90,60),row('push',120,80),row('ski',220),row('ski',242),row('race',3600,null,'solo_pro'),row('race',4200,null,'doubles_open')];
 let s=ctx.raceStats(list,'solo_pro');assert.equal(s.ranks.length,1);assert.equal(s.estimate,null);
 list.push(row('simulation',3900,null,'solo_pro'),row('push',144,80));
 s=ctx.raceStats(list,'solo_pro');assert.equal(s.ranks[0].code,'push');assert.equal(s.estimate,3750);
 assert.match(ctx.raceSession(35,'doubles_pro','ski'),/сменитесь/);
 assert.match(ctx.raceSession(1,'solo_open','ski'),/Отдых/);
 assert.match(ctx.racePhase(0),/День старта/);
});
test('calendar gives priority to bookings and race recovery and leaves rest day',()=>{
 const source={slots:[{mine:true,at:now}],activity:{raceDate:'2026-12-23'}};
 const plan=ctx.clubWeek(start,4,source,null);
 assert.equal(plan.week[0].kind,'coach');assert.equal(plan.week[3].kind,'race');
 assert.equal(plan.week[2].kind,'recover');assert.ok(plan.week.some(x=>x.kind==='free'));
 const runner={days:3,goal:10,base:4,start,logs:[]};
 const normal=ctx.clubWeek(start,3,{activity:{}},runner);
 assert.equal(normal.week[0].kind,'run');assert.equal(normal.picks.length,3);
 assert.equal(normal.week.filter(x=>x.kind==='free').length,1);
});
test('opt-in plan uses actual dates, strips arbitrary data, caps sets and preserves coach plan',async()=>{
 const f=fixture(),balance={start,slots:['run','strength','free','hyrox','strength','free','coach'],runs:1,runKm:4,hyrox:1,meals:2,private:'secret'};
 const body={...request,days:2,balance,useBalance:true};
 const result=await f.run(1,body,'ai_program_generate',{generate:async input=>{
  assert.equal(input.balance.private,undefined);assert.equal(input.calendar[0],'Пн 21.12');
  const plan=sample(2);plan.days[0].exercises[0].sets=3;return plan;
 }});
 assert.deepEqual(result.journal.aiPlan.dates,['2026-12-21','2026-12-24']);
 assert.equal(result.journal.aiPlan.days[0].exercises[0].sets,2);
 assert.deepEqual(result.journal.plan,f.trainer);
 assert.doesNotMatch(JSON.stringify(result.journal.aiPlan),/runKm|meals|secret/);
 await assert.rejects(f.run(1,{...body,balance:{...balance,start:'2026-12-19'}}),{status:400});
 await f.run(1,{...body,useBalance:false},'ai_program_generate',{generate:async input=>{assert.equal(input.balance,undefined);return sample(2)}});
});
test('race UI renders settings, today, agenda, and station comparison',()=>{
 class Node{
  constructor(tag,text){this.tag=tag;this.text=text;this.children=[]}
  append(...xs){this.children.push(...xs)}
  replaceChildren(){this.children=[]}
  addEventListener(k,f){this[k]=f}
  querySelector(){return new Node('summary')}
 }
 const ids={},el=(tag,t)=>new Node(tag,t);
 const race=ctx.dayKey(Date.now()+17*86400000);
 const ui=vm.createContext({
  el,$:id=>ids[id]??=el('div'),data:{activity:{raceDate:race}},runnerProfile:null,runIndex:0,
  hyTypes:Object.fromEntries(['ski','push','pull','burpee','row','carry','lunges','wall'].map(k=>[k,{name:k}])),
  hyData:{member:true,raceDate:race,raceFormat:'doubles_pro',results:[]},
  dayKey:ctx.dayKey,dayms:86400000,hyDate:s=>s,
  submitButton:t=>el('button',t),jbutton:t=>el('button',t),jfield:()=>({wrap:el('label')})
 });
 for(const name of ['hyrox-plan','hyrox-live','balance'])vm.runInContext(readFileSync('public/app/'+name+'.js','utf8'),ui);
 ui.renderHyroxLive();
 assert.match(JSON.stringify(ids['hy-live']),/Ближайшие дни/);
 assert.match(JSON.stringify(ids['race-today']),/Doubles Pro/);
 assert.equal(ids['club-wod'].open,false);
 ui.hyData.raceDate=null;ui.renderHyroxLive();assert.equal(ids['club-wod'].open,true);
});
