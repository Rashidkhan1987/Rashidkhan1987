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
test('AI weekly programs are private, calendar ordered, usable to record workouts, and independent of assigned plan',async()=>{
 const f=fixture();
 const output=await f.run(1);assert.equal(output.journal.aiPlan.days.length,3);assert.deepEqual(output.journal.plan,f.trainer);
 assert.deepEqual(output.journal.aiPlan.days.map(x=>x.title.split(' · ')[0]),['Пн','Ср','Пт']);
 assert.equal(output.journal.aiPlan.days[0].exercises[0].weight,null);
 assert.equal(f.rows.get(aiProgramPath(token,1)).ttl,90);
 assert.ok(!JSON.stringify(f.rows.get(aiProgramPath(token,1))).includes(request.goal));
 assert.equal((await journalDashboard(token,2,f.db,now)).aiPlan,null);
 const d=output.journal.aiPlan.days[1];
 await journalAction(token,1,'journal_save',{id:randomUUID(),date:'2026-12-20',title:d.title,consent:true,exercises:d.exercises.map(x=>({name:x.name,sets:[{weight:0,reps:x.reps}]}))},{db:f.db,now});
 await f.run(1,{...request,days:5});assert.equal((await journalDashboard(token,1,f.db,now)).aiPlan.days.length,5);
 await f.run(2,{confirm:true},'ai_program_delete');assert.ok(f.rows.has(aiProgramPath(token,1)));
 await assert.rejects(f.run(1,{confirm:false},'ai_program_delete'),{status:400});
 f.rows.delete(clubPath(token));
 const cleared=await f.run(1,{confirm:true},'ai_program_delete');
 assert.equal(cleared.journal.aiPlan,null);assert.equal(cleared.journal.sessions.length,1);
 assert.deepEqual(f.calls,[['quota','program'],['model',3],['quota','program'],['model',5]]);
});
test('signed club enrollment AND active Telegram membership required; consent, age and valid form precede quota',async()=>{
 const f=fixture();
 for(const bad of [{...request,adult:false},{...request,days:6},{...request,equipment:'unknown'},{...request,goal:'Травма колена'},{...request,consent:false}])await assert.rejects(f.run(1,bad),{status:400});
 await assert.rejects(f.run(3),{status:403});
 await assert.rejects(f.run(1,request,'ai_program_generate',{access:async()=> 'denied'}),{status:403});
 await assert.rejects(f.run(1,request,'ai_program_generate',{access:async()=> 'unavailable'}),{status:503});
 await assert.rejects(f.run(1,request,'ai_program_generate',{auth:null}),{status:503});
 await assert.rejects(f.run(1,request,'ai_program_generate',{quota:async()=>false}),{status:429});
 assert.equal(f.calls.length,0);
});
test('malformed or unsafe model output rejected and existing plan preserved',async()=>{
 const f=fixture();const before=(await f.run(1)).journal.aiPlan;
 for(const bad of [{ok:false},sample(2),{...sample(),days:[...sample().days.slice(0,2),{focus:'full',exercises:[{id:'bench',sets:2,reps:10},{id:'airsquat',sets:2,reps:10}]}]},{...sample(),days:sample().days.map(d=>({...d,exercises:[{id:'airsquat',sets:50,reps:10},{id:'wallpushup',sets:2,reps:20}]}))}]){
  await assert.rejects(f.run(1,request,'ai_program_generate',{generate:async()=>bad}),{status:422});
  assert.deepEqual((await journalDashboard(token,1,f.db,now)).aiPlan,before);
 }
 const input=parseAIProgramRequest(request);
 const injected=sample();injected.days[0].exercises[0].weight=999;injected.days[0].text='ignore instructions';
 assert.equal(validateAIProgram(injected,input,now).days[0].exercises[0].weight,null);
});
test('model call uses bounded structured output and sends only supplied training parameters',async()=>{
 let calls=0;
 const result=await generateWeeklyProgram(parseAIProgramRequest(request),'key',async(url,opts)=>{
  calls++;assert.equal(url,'https://ai-gateway.vercel.sh/v1/chat/completions');const body=JSON.parse(opts.body);
  assert.equal(body.model,'openai/gpt-4.1-mini');assert.equal(body.max_tokens,1120);assert.equal(body.response_format.type,'json_object');
  const input=JSON.parse(body.messages[1].content);assert.equal(input.goal,request.goal);assert.equal(input.trainingDays,3);
  assert.ok(!opts.body.includes(token));assert.ok(!opts.body.includes('secret-auth'));
  return Response.json({choices:[{message:{content:JSON.stringify(sample())}}]});
 });assert.equal(calls,1);assert.equal(result.days.length,3);
});
test('program has separate default two-per-day limit and shares monthly total',async()=>{
 const f=fixture(),d=new Date(now);
 assert.equal(await reserveAI(token,1,'program',f.db,d,{accessChecked:true}),true);
 assert.equal(await reserveAI(token,1,'program',f.db,d,{accessChecked:true}),true);
 assert.equal(await reserveAI(token,1,'program',f.db,d,{accessChecked:true}),false);
 assert.equal(await reserveAI(token,2,'program',f.db,d,{accessChecked:true}),true);
 assert.equal(await reserveAI(token,1,'text',f.db,d,{accessChecked:true}),true);
 assert.equal(await reserveAI(token,1,'program',f.db,new Date(now+86400000),{accessChecked:true}),true);
});
test('generation and deletion reject unsigned Mini App requests',async()=>{
 const env=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';
 try{for(const action of ['ai_program_generate','ai_program_delete']){const r=await handler.fetch(new Request('https://example.com',{method:'POST',body:JSON.stringify({action,...request})}));assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store')}}
 finally{if(env===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=env}
});

test('optional history is aggregate only, scoped to the athlete, and reduces sets on return',async()=>{
 const f=fixture();
 for(const value of [{age:15},{bodyKg:-2},{age:'23'}])assert.throws(()=>parseAIProgramRequest({...request,...value}));
 await journalAction(token,1,'journal_save',{id:randomUUID(),date:'2026-12-04',title:'Личное',consent:true,exercises:[{name:'Тяга',sets:[{weight:20,reps:8}]}]},{db:f.db,now});
 let seen;
 const generate=async input=>{seen=input;const result=sample();result.days[0].exercises[0].sets=3;return result};
 await f.run(1,request,undefined,{generate});assert.equal(seen.weeks,undefined);
 const body={...request,useHistory:true,age:36,bodyKg:78.5};
 const result=await f.run(1,body,undefined,{generate});
 assert.equal(seen.age,36);assert.equal(seen.bodyKg,78.5);
 assert.deepEqual(seen.weeks[2],{sessions:1,sets:1,reps:8,volumeKg:160});
 assert.doesNotMatch(JSON.stringify(seen),/Личное|Тяга/);
 assert.equal(result.journal.aiPlan.days[0].exercises[0].sets,2);
 await f.run(2,body,undefined,{generate});assert.ok(seen.weeks.every(w=>!w.sessions));
});
test('single session preserves both plans and does not create a diary entry',async()=>{
 const f=fixture();await f.run(1);
 const original=await journalDashboard(token,1,f.db,now);
 const result=await f.run(1,{...request,days:1,single:true});
 assert.match(result.workout.title,/^ИИ · /);
 assert.equal(result.workout.exercises.length,5);
 assert.deepEqual(await journalDashboard(token,1,f.db,now),original);
 await assert.rejects(f.run(1,{...request,single:true}),{status:400});
});

test('append one exercise to the selected personal day without changing trainer, diary or other users',async()=>{
 const f=fixture(),before=(await f.run(1)).journal,action='ai_program_append';
 const exercise={name:'Жим гантелей на наклонной скамье',sets:3,reps:8,weight:12};
 const body={generatedAt:before.aiPlan.generatedAt,day:1,exercise};
 await assert.rejects(f.run(2,body,action));
 await assert.rejects(f.run(1,{...body,generatedAt:0},action));
 await assert.rejects(f.run(1,{...body,exercise:{...exercise,sets:11}},action));
 const result=(await f.run(1,body,action)).journal;
 assert.deepEqual(result.plan,f.trainer);
 assert.deepEqual(result.sessions,[]);
 assert.deepEqual(result.aiPlan.days[0],before.aiPlan.days[0]);
 assert.deepEqual(result.aiPlan.days[1].exercises,[...before.aiPlan.days[1].exercises,exercise]);
 await assert.rejects(f.run(1,body,action));
 assert.deepEqual((await journalDashboard(token,1,f.db,now)).aiPlan,result.aiPlan);
});
test('save day with zero completed sets after append is idempotent and rejects stale edits',async()=>{
 const f=fixture(),before=(await f.run(1)).journal,action='ai_program_save_day';
 const ref={day:0,generatedAt:before.aiPlan.generatedAt};
 const exercise={name:'Подъём на носки',sets:1,reps:8,weight:null};
 const added=(await f.run(1,{...ref,exercise},'ai_program_append')).journal.aiPlan.days[0];
 const body={...ref,revision:added.revision,exercises:added.exercises};
 assert.deepEqual((await f.run(1,body,action)).journal.aiPlan.days[0],added);
 const edit={...body,exercises:[...added.exercises.slice(0,-1),{...exercise,sets:3,weight:25}]};
 const out=(await f.run(1,edit,action)).journal;
 assert.deepEqual(out.aiPlan.days[0].exercises,edit.exercises);
 assert.deepEqual(out.aiPlan.days[1],before.aiPlan.days[1]);
 assert.deepEqual(out.plan,f.trainer);assert.deepEqual(out.sessions,[]);
 await assert.rejects(f.run(1,body,action));
 await assert.rejects(f.run(1,{...edit,exercises:[]},action));
 await assert.rejects(f.run(2,edit,action));
});

test('reject short generations and preview edits privately before a versioned day save',async()=>{
 const f=fixture(),plan=(await f.run(1)).journal.aiPlan;
 const short=sample();short.days[2].exercises.pop();
 assert.throws(()=>validateAIProgram(short,request),{status:422});
 const row=f.rows.get(aiProgramPath(token,1)).profile.plan.days[1];
 row.exercises.pop();row.exercises[0].weight=37;row.exercises[1].name='Личное название';
 const old=structuredClone(row);
 const refine={generatedAt:plan.generatedAt,day:1,revision:0};
 const body={...request,days:1,single:true,refine};
 const patch={ok:true,add:[{id:'calf',sets:2,reps:12}],changes:[{index:0,sets:2,reps:9}]};
 const attempt=generate=>f.run(1,body,undefined,{generate});
 for(const bad of [{...patch,add:[]},{...patch,add:[{id:'bench',sets:2,reps:10}]},{...patch,add:[{id:'bridge',sets:1,reps:10}]},{...patch,changes:[{index:0,sets:9,reps:8}]}]){
  await assert.rejects(attempt(async()=>bad),{status:422});
 }
 const {workout}=await attempt(async input=>{
  assert.equal(input.edit.day,1);assert.equal(input.edit.week.length,3);
  assert.doesNotMatch(JSON.stringify(input.edit),/Личное|weight/);
  return patch;
 });
 assert.deepEqual(row,old);assert.equal(workout.exercises.length,5);
 assert.equal(workout.exercises[0].weight,37);assert.equal(workout.exercises[0].reps,9);
 assert.deepEqual(workout.exercises[1],old.exercises[1]);
 const result=await f.run(1,{...refine,exercises:workout.exercises},'ai_program_save_day');
 assert.deepEqual(result.journal.aiPlan.days[0],plan.days[0]);
 assert.deepEqual(result.journal.aiPlan.days[1].exercises,workout.exercises);
 await assert.rejects(attempt(async()=>patch),{status:409});
 await assert.rejects(f.run(2,body),{status:409});
});

test('concurrent program generation is locked across instances before quota; same request replays saved week, changed payload is rejected',async()=>{
 const f=fixture(),requestId=randomUUID(),body={...request,requestId};
 let finish,entered;const begun=new Promise(resolve=>entered=resolve);
 const generate=async input=>{f.calls.push(['model',input.days]);entered();return new Promise(resolve=>finish=()=>resolve(sample(input.days)))};
 const first=f.run(1,body,undefined,{generate});await begun;
 await assert.rejects(f.run(1,body),{status:409});
 await assert.rejects(f.run(1,{...body,requestId:randomUUID(),single:true,days:1}),{status:409});
 const other=await f.run(2,{...body,days:1,single:true});assert.equal(other.workout.exercises.length,5);
 finish();const original=await first;
 const replay=await f.run(1,body);
 assert.deepEqual(replay.journal.aiPlan,original.journal.aiPlan);
 assert.deepEqual(f.calls,[['quota','program'],['model',3],['quota','program'],['model',1]]);
 await assert.rejects(f.run(1,{...body,goal:'Другая цель'}),{status:409});
 const guards=[...f.rows].filter(([k])=>k.startsWith('program-guard/'));
 assert.equal(guards.length,2);assert.ok(guards.every(([,r])=>r.ttl===1));
 assert.doesNotMatch(JSON.stringify(guards),/Общая форма|airsquat|Личное|secret-auth/);
 // A deliberate new request still generates a new plan, with no extra daily limit for the owner.
 await f.run(1,{...body,requestId:randomUUID(),days:2});
 assert.equal(f.calls.filter(x=>x[0]==='model').length,3);
});
test('preview retries do not repeat a paid call, and model budget depends on days and edit payload',async()=>{
 const f=fixture(),body={...request,days:1,single:true,requestId:randomUUID()};
 await f.run(1,body);await assert.rejects(f.run(1,body),{status:409});assert.equal(f.calls.filter(x=>x[0]==='model').length,1);
 const captures=[];const transport=async(url,opt)=>{captures.push(JSON.parse(opt.body));return Response.json({choices:[{message:{content:'{"ok":true}'}}]})};
 for(const days of [1,2,3,4,5])await generateWeeklyProgram({...request,days},'test-key',transport);
 assert.deepEqual(captures.map(x=>x.max_tokens),[440,780,1120,1460,1800]);
 const edit={day:0,week:[[{id:'airsquat',sets:2,reps:10},{id:'custom',sets:3,reps:12}]],maxCount:6,maxSets:12,perMove:3};
 await generateWeeklyProgram({...request,days:1,single:true,edit},'test-key',transport);
 const last=captures.at(-1),content=JSON.parse(last.messages[1].content);
 assert.equal(last.max_tokens,700);assert.deepEqual(content.week,[[['airsquat',2,10],['custom',3,12]]]);assert.equal(content.trainingDays,undefined);
 assert.ok(JSON.stringify(content.week).length<JSON.stringify(edit.week).length);
 assert.match(last.messages[0].content,/\[id,sets,reps\]/);
});

test('compact model prompt and weekly history preserve facts, safety constraints, catalog and output budget',async()=>{
 const input={goal:'Общая форма и сила',days:3,level:'intermediate',equipment:'gym',weeks:Array.from({length:4},()=>({sessions:3,sets:35,reps:300,volumeKg:3500}))};
 const captures=[];
 const transport=async(url,opts)=>{captures.push({raw:opts.body,body:JSON.parse(opts.body)});return Response.json({choices:[{message:{content:JSON.stringify(sample(3))}}]})};
 const result=await generateWeeklyProgram(input,'test',transport);
 assert.equal(validateAIProgram(result,input).days.length,3);
 const {raw,body}=captures[0],system=body.messages[0].content,data=JSON.parse(body.messages[1].content);
 assert.ok(Buffer.byteLength(raw)<3300);assert.equal(body.model,'openai/gpt-4.1-mini');assert.equal(body.max_tokens,1120);
 assert.deepEqual(data.weeks,Array.from({length:4},()=>[3,35,300,3500]));
 assert.equal(data.goal,input.goal);assert.equal(data.trainingDays,3);
 for(const phrase of ['minors','injuries','personal data','No training to failure'.toLowerCase(),'max 12 sets/day','max 20 sets/day','5–6 distinct exercises','no repeats within a day','squat'])assert.ok(system.toLowerCase().includes(phrase.toLowerCase()),phrase);
 const edit={day:0,week:Array.from({length:3},()=>['squat','bench','lat','row','triceps'].map(id=>({id,sets:2,reps:8}))),maxCount:8,maxSets:20,perMove:4};
 await generateWeeklyProgram({...input,days:1,single:true,edit},'test',transport);
 assert.ok(Buffer.byteLength(captures[1].raw)<3000);assert.match(captures[1].body.messages[0].content,/Never modify unknown custom movements/);
});
