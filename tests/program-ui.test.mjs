import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../public/app/journal.js',import.meta.url),'utf8');
class Node{
 constructor(tag,text){this.tag=tag;this.textContent=text??'';this.children=[];this.value='';this.listeners={};this.attributes={};this.dataset={};this.classList={toggle(){}}}
 append(...v){for(const n of v){n.parent=this;this.children.push(n)}}
 replaceChildren(...v){this.children=[];this.append(...v)}
 insertBefore(n,b){if(n.parent){const old=n.parent.children.indexOf(n);if(old>=0)n.parent.children.splice(old,1)}const i=this.children.indexOf(b);n.parent=this;this.children.splice(i,0,n)}
 remove(){this.parent.children.splice(this.parent.children.indexOf(this),1)}
 setAttribute(k,v){this.attributes[k]=v}
 addEventListener(k,f){this.listeners[k]=f}
 click(){this.listeners.click?.()}
}
const all=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(x=>all(x,p))];
const find=(n,t)=>all(n,v=>v.textContent===t)[0];
function setup(){
 const sent=[],root=new Node('div');
 const ctx=vm.createContext({el:(tag,text)=>new Node(tag,text),card:()=>new Node('div'),coachBusy:false,confirmCoach:(s,fn)=>fn(),mutate:(op,values)=>sent.push({op,values}),$:()=>root,nonce:()=> '12345678901234567890123456789012',dayKey:()=> '2026-12-19',Date,console});
 vm.runInContext(src,ctx);return {ctx,root,sent,run:s=>vm.runInContext(s,ctx)};
}
const days=Array.from({length:5},(_,i)=>({title:'Тренировка '+(i+1),exercises:[{name:'Упражнение '+(i+1),sets:i+1,reps:8,weight:i*10}]}));
test('weekly editor opens existing days, adds to five, removes and submits complete program at once',()=>{
 const {ctx,run,sent}=setup();ctx.client={code:'c',trainingPlan:{title:'Неделя',days:days.slice(0,3)}};
 const view=run('trainingPlanEditor(client)');assert.equal(all(view,n=>n.tag==='details').length,3);
 const add=find(view,'＋ Добавить день');add.click();add.click();add.click();assert.equal(all(view,n=>n.tag==='details').length,5);assert.equal(add.disabled,true);
 let dates=all(view,n=>n.tag==='details');
 // Remove only the fifth day, preserving already entered days and their data.
 find(dates[4],'Убрать день').click();assert.equal(all(view,n=>n.tag==='details').length,4);
 dates=all(view,n=>n.tag==='details');
 const inputs=all(dates[3],n=>n.tag==='input');inputs[0].value='День 4';all(all(dates[3],n=>n.className?.includes('plan-quick-row'))[0],n=>n.tag==='input')[0].value='Тяга';
 const form=all(view,n=>n.tag==='form')[0];form.listeners.submit({preventDefault(){}});
 assert.equal(sent[0].op,'training_plan');assert.equal(sent[0].values.days.length,4);assert.equal(sent[0].values.days[0].exercises[0].name,'Упражнение 1');assert.equal(sent[0].values.days[3].title,'День 4');
});
test('client may choose any day in any order; legacy single day opens unchanged',()=>{
 const {ctx,run}=setup();ctx.plan={title:'Неделя',days};ctx.panel=new Node('div');const started=[];ctx.capture=d=>started.push(d);
 run('startJournal=capture;renderPlanChoices(panel,plan)');find(ctx.panel,'День 5').click();find(ctx.panel,'Начать день 5').click();find(ctx.panel,'День 2').click();find(ctx.panel,'Начать день 2').click();
 assert.deepEqual(started.map(x=>x.title),['Тренировка 5','Тренировка 2']);assert.equal(started[0].exercises[0].sets,5);
 ctx.legacy=days[0];ctx.panel=new Node('div');run('renderPlanChoices(panel,legacy)');find(ctx.panel,'Начать по плану').click();assert.equal(started.at(-1).title,'Тренировка 1');
});
test('HYROX editor has independent blocks/units and sends the separate operation',()=>{
 const {ctx,run,sent}=setup();vm.runInContext(readFileSync(new URL('../public/app/hyrox-plan.js',import.meta.url),'utf8'),ctx);
 ctx.client={code:'c',trainingPlan:{title:'Strength',days},hyroxPlan:{title:'HYROX',days:[{title:'Бег',blocks:[{name:'Бег',unit:'meters',amount:800,rounds:2,load:null}]}]}};
 const view=run('hyroxPlanEditor(client)');assert.equal(all(view,n=>n.tag==='details').length,1);
 const form=all(view,n=>n.tag==='form')[0];form.listeners.submit({preventDefault(){}});
 assert.equal(sent[0].op,'hyrox_plan');assert.equal(sent[0].values.days[0].blocks[0].unit,'meters');assert.equal(sent[0].values.days[0].blocks[0].amount,800);
 assert.equal(sent[0].values.days[0].exercises,undefined);
});
test('HYROX client sees only HYROX plan, can select day 2 and clear without touching strength',()=>{
 const {ctx,root,run}=setup();vm.runInContext(readFileSync(new URL('../public/app/hyrox-plan.js',import.meta.url),'utf8'),ctx);
 ctx.hyData={member:true,plan:{id:'plan',title:'HYROX',days:[{title:'Run',blocks:[{name:'Бег',unit:'meters',amount:500,rounds:1,load:null}]},{title:'Wall',blocks:[{name:'Wall Balls',unit:'reps',amount:20,rounds:2,load:6}]}]}};
 ctx.$=id=>id==='hy-plan'?root:null;ctx.hyBusy=false;run('renderHyroxPlan()');find(root,'День 2').click();assert.ok(find(root,'Wall Balls · 2 × 20 повторений · 6 кг'));assert.equal(find(root,'Бег · 500 метров'),undefined);
 run('clearHyroxPlan()');assert.equal(root.children.length,0);
});
test('client can record personal HYROX without coach plan, select exercises and submit actual workload',async()=>{
 const {ctx,root,run,sent}=setup();vm.runInContext(readFileSync(new URL('../public/app/hyrox-plan.js',import.meta.url),'utf8'),ctx);
 ctx.hyData={member:true,plan:null};ctx.hyBusy=false;ctx.dayms=86400000;ctx.hyNewNonce=()=> 'custom-test-nonce';ctx.document={createTextNode:t=>new Node('text',t)};ctx.hyRequest=async(action,values)=>{sent.push({action,values});return true};
 run('renderHyroxPlan()');find(root,'＋ Своя тренировка').click();
 let form=all(root,n=>n.tag==='form')[0];assert.ok(form);const inputs=all(form,n=>n.tag==='input');const selects=all(form,n=>n.tag==='select');
 inputs[0].value='Самостоятельная тренировка';inputs[2].value='Бег';inputs[3].value='1000';inputs[4].value='2';selects[1].value='meters';inputs.at(-1).checked=true;
 run('renderHyroxPlan()');assert.equal(all(root,n=>n.tag==='form')[0],form);
 await form.listeners.submit({preventDefault(){}});
 assert.equal(sent[0].action,'hyrox_custom_save');assert.equal(sent[0].values.title,'Самостоятельная тренировка');assert.equal(sent[0].values.blocks[0].name,'Бег');assert.equal(sent[0].values.blocks[0].amount,1000);assert.equal(sent[0].values.blocks[0].rounds,2);assert.equal(sent[0].values.seconds,null);
 run('clearHyroxPlan()');assert.equal(root.children.length,0);assert.equal(run('hyCustomForm'),null);
});
test('AI form sends selected days, goal, equipment and consent; separate plan day opens actual diary',async()=>{
 const {ctx,root,run,sent}=setup();ctx.document={createTextNode:t=>new Node('text',t)};
 ctx.$=id=>root;ctx.journalRequestStub=async(action,body)=>{sent.push({action,body});return true};
 ctx.renderStub=()=>{};
 run('journalRequest=journalRequestStub;renderJournal=renderStub;renderAIProgramForm(journalRoot())');
 const form=all(root,n=>n.tag==='form')[0];all(form,n=>n.tag==='textarea')[0].value='Нужна программа на силу';
 const selectors=all(form,n=>n.tag==='select');selectors[0].value='5';selectors[1].value='advanced';selectors[2].value='gym';
 for(const x of all(form,n=>n.tag==='input'))x.checked=true;
 await form.listeners.submit({preventDefault(){}});
 assert.equal(sent[0].action,'ai_program_generate');assert.equal(sent[0].body.days,5);assert.equal(sent[0].body.goal,'Нужна программа на силу');assert.equal(sent[0].body.adult,true);assert.equal(sent[0].body.consent,true);
 ctx.plan={title:'Мой план',days,generatedAt:Date.now()};ctx.panel=new Node('div');ctx.started=[];ctx.capture=d=>ctx.started.push(d);
 run('startJournal=capture;renderPlanChoices(panel,plan,"ai")');find(ctx.panel,'День 3').click();find(ctx.panel,'Начать день 3').click();
 assert.equal(ctx.started[0].title,'Тренировка 3');assert.equal(run('journalAIDay'),2);assert.equal(run('journalPlanDay'),0);
});
test('journal shows training and set counts only in lower period statistics, not duplicate counters above plans',()=>{
 const {ctx,root,run}=setup();ctx.dayms=86400000;ctx.dayKey=at=>new Date(at).toISOString().slice(0,10);
 ctx.fixture={member:true,plan:null,aiPlan:null,sessions:[]};
 run('journalData=fixture;renderJournal()');
 assert.equal(root.children[0].children[0].textContent,'Начать тренировку');
 assert.equal(root.children[1].children[0].textContent,'План тренера');
 assert.equal(find(root,'Тренировок в дневнике'),undefined);assert.equal(find(root,'Выполнено подходов'),undefined);
 const stat=root.children.find(x=>x.children[0]?.textContent==='Статистика тренировок');
 assert.ok(stat);assert.ok(find(stat,'Неделя'));assert.ok(find(stat,'Месяц'));assert.ok(find(stat,'Год'));
 assert.equal(all(root,n=>n.textContent==='Тренировок').length,1);assert.equal(all(root,n=>n.textContent==='Подходов').length,1);
 ctx.sessions=[{date:ctx.dayKey(Date.now()),exercises:[{sets:[{reps:8,weight:20},{reps:10,weight:25}]}]},{date:ctx.dayKey(Date.now()-35*ctx.dayms),exercises:[{sets:[{reps:8,weight:20}]}]}];
 const analytics=run('trainingAnalytics(sessions)');
 assert.equal(find(analytics,'Тренировок').parent.children[1].textContent,'1');assert.equal(find(analytics,'Подходов').parent.children[1].textContent,'2');
 find(analytics,'Год').click();
 assert.equal(find(analytics,'Тренировок').parent.children[1].textContent,'2');assert.equal(find(analytics,'Подходов').parent.children[1].textContent,'3');
});

test('quick start follows chosen day and repeats actual sets without carrying completion',()=>{
 const {ctx,root,run}=setup();
 ctx.dayms=86400000;ctx.window={scrollTo(){}};
 ctx.fixture={member:true,plan:{title:'План',days},aiPlan:null,sessions:[{title:'Вчера',date:'2026-12-18',exercises:[{name:'Жим',sets:[{weight:25,reps:10},{weight:35,reps:8}]}]}]};
 run('journalData=fixture;renderJournal()');
 const repeat=find(root,'Повторить · Вчера');
 run('renderJournal=()=>{}');
 find(root,'День 3').click();find(root,'План тренера · Тренировка 3').click();
 assert.equal(run('journalDraft.title'),days[2].title);
 repeat.click();
 assert.deepEqual(JSON.parse(run('JSON.stringify(journalDraft.exercises)')),ctx.fixture.sessions[0].exercises);
 assert.deepEqual(JSON.parse(run('JSON.stringify(workoutTotals(journalDraft.exercises))')),{sets:2,reps:18,volume:530});
 run('startJournal({title:"Жим",exercises:[{name:"Жим",sets:2,weight:null,reps:6}]})');
 assert.equal(run('journalDraft.exercises[0].sets[0].weight'),25);
 assert.equal(run('journalDraft.exercises[0].sets[1].weight'),35);
 assert.equal(run('journalDraft.exercises[0].sets[1].reps'),6);
});
test('one tap starts rest, undo resets it, only marked sets count',()=>{
 const {ctx,run}=setup();const form=new Node('form'),container=new Node('div');
 ctx.form=form;ctx.container=container;form.isConnected=true;
 form.contains=()=>true;
 form.querySelectorAll=selector=>all(container,x=>x.attributes['aria-pressed']!==undefined&&(!selector.includes('true')||x.attributes['aria-pressed']==='true'));
 ctx.setInterval=()=>1;ctx.clearInterval=()=>{};
 run("const tracker=restTracker(form,{});const read=trainingFields(container,[{name:'Жим',sets:[{weight:20,reps:8}]}],false,tracker)");
 all(container,n=>n.tag==='input').forEach(i=>i.checkValidity=()=>true);
 const mark=find(container,'✓ Подход');
 assert.equal(run('read()[0].sets.length'),0);mark.click();
 assert.ok(find(form,'01:30'));assert.ok(find(form,'1 / 1'));assert.equal(run('read()[0].sets.length'),1);
 mark.click();assert.ok(find(form,'00:00'));assert.ok(find(form,'0 / 1'));assert.equal(run('read()[0].sets.length'),0);
});
test('workout launcher offers manual or single AI session without weekly selectors',async()=>{
 const {ctx,root,run}=setup();ctx.window={scrollTo(){}};ctx.dayms=86400000;
 ctx.document={createTextNode:t=>new Node('text',t)};
 ctx.started=[];ctx.capture=plan=>ctx.started.push(plan);
 ctx.request=async(action,body)=>{assert.equal(action,'ai_program_generate');assert.equal(body.days,1);assert.equal(body.single,true);return days[0]};
 run('startJournal=capture;journalRequest=request;journalData={member:true,sessions:[]};renderJournal()');
 find(root,'Начать тренировку').click();find(root,'Составить самому').click();
 assert.deepEqual(ctx.started,[undefined]);
 run('renderJournal()');find(root,'Начать тренировку').click();find(root,'Составить с ИИ').click();
 const form=all(root,n=>n.tag==='form')[0];
 assert.equal(all(form,n=>n.tag==='select').length,2);
 all(form,n=>n.tag==='textarea')[0].value='Силовая на ноги';
 await form.listeners.submit({preventDefault(){}});
 assert.equal(ctx.started[1],days[0]);
});
test('primary button launches saved AI day directly and respects day switch',()=>{
 const {ctx,root,run}=setup();ctx.dayms=86400000;ctx.dayKey=at=>new Date(at).toISOString().slice(0,10);
 ctx.fixture={member:true,plan:null,aiPlan:{title:'План',generatedAt:Date.now(),days},sessions:[]};
 const started=[];ctx.capture=d=>started.push(d);
 run('startJournal=capture;journalData=fixture;renderJournal()');
 find(root,'Начать тренировку').click();
 assert.equal(started[0],days[0]);
 find(root,'День 2').click();find(root,'Начать тренировку').click();
 assert.equal(started[1],days[1]);
 find(root,'Другая тренировка').click();assert.ok(find(root,'Составить самому'));
});

test('saved AI preview and both launches agree, original and trainer launches preserve targets',()=>{
 const {ctx,root,run}=setup();
 ctx.dayms=86400000;ctx.dayKey=at=>new Date(at).toISOString().slice(0,10);ctx.window={scrollTo(){}};
 const day={title:'День А',exercises:[{name:'Жим',sets:2,reps:8,weight:null}]};
 const sessions=[3,10].map(n=>({date:ctx.dayKey(Date.now()-n*ctx.dayms),savedAt:Date.now()-n*ctx.dayms,title:day.title,
  exercises:[{name:'Жим',sets:[{reps:8,weight:40},{reps:8,weight:40}]}]}));
 ctx.fixture={member:true,aiPlan:{title:'ИИ',generatedAt:Date.now()-12*ctx.dayms,days:[day]},sessions};
 run('journalData=fixture;renderJournal()');
 assert.ok(find(root,'По дневнику · 2 × 9 · 40 кг (в плане 8)'));
 run('renderJournal=()=>{}');
 for(const [label,reps] of [['Начать тренировку',9],['Начать по плану',9],['Начать без прибавки',8]]){
  find(root,label).click();
  assert.equal(run('journalDraft.exercises[0].sets[0].reps'),reps);
  assert.equal(run('journalDraft.exercises[0].sets[1].weight'),40);
 }
 run('startJournal(JSON.parse(JSON.stringify(fixture.aiPlan.days[0])))');
 assert.equal(run('journalDraft.exercises[0].sets[0].reps'),8);
 assert.equal(day.exercises[0].reps,8);
 assert.equal(sessions[0].exercises[0].sets[0].reps,8);
});
test('blank rows do not block a workout, repeated add focuses the empty field and deletion updates draft',()=>{
 const {ctx,run}=setup(),container=new Node('div');
 ctx.el=(tag,text)=>Object.assign(new Node(tag,text),{checkValidity:()=>true});
 ctx.container=container;let persisted=0,approve=false;
 ctx.window={confirm:()=>approve};ctx.track={refresh(){},previous(){return []},persist(){persisted++},notice(){}};
 run("const read=trainingFields(container,[{name:'Жим',sets:[{reps:5,weight:50,done:true}]}],false,track)");
 const fields=()=>all(container,n=>n.tag==='input');
 assert.equal(fields()[0].required,true);
 const add=find(container,'＋ Упражнение');add.click();add.click();
 assert.equal(run('read().length'),2);assert.equal(fields()[3].required,false);
 const remove=find(container,'Убрать');remove.click();
 assert.equal(run('read()[0].sets[0].weight'),50);assert.equal(persisted,0);
 approve=true;remove.click();assert.equal(persisted,1);assert.equal(run('read().length'),1);
});
test('AI day save switches with the first checkmark and does not log an empty session',async()=>{
 const {ctx,run,root}=setup(),sent=[];
 ctx.el=(tag,text)=>Object.assign(new Node(tag,text),{checkValidity:()=>true,contains:()=>true,isConnected:true,querySelectorAll:()=>[]});
 ctx.document={createTextNode:t=>new Node('text',t)};ctx.window={scrollTo(){}};
 ctx.setInterval=()=>1;ctx.clearInterval=()=>{};ctx.capture=(a,b)=>{sent.push([a,b]);return true};
 ctx.fixture={member:true,sessions:[],aiPlan:{generatedAt:42,days:[{title:'Ноги',exercises:[{name:'Подъём на носки',sets:1,reps:8,weight:null}]}]}};
 run("journalData=fixture;journalDraft=buildJournalDraft(journalData.aiPlan.days[0]);journalDraft.programRef={generatedAt:42,day:0};journalDraft.exercises[0].sets[0].weight=25;renderJournalForm(journalRoot());journalRequest=capture;renderJournal=()=>{}");
 const plan=find(root,'Сохранить программу'),finish=find(root,'Завершить и сохранить'),mark=find(root,'✓ Подход');
 assert.equal(plan.type,'button');assert.equal(plan.hidden,false);assert.equal(finish.hidden,true);
 mark.click();assert.equal(plan.hidden,true);assert.equal(finish.hidden,false);
 mark.click();assert.equal(plan.hidden,false);assert.equal(finish.hidden,true);
 await plan.listeners.click();
 assert.equal(sent.length,1);assert.equal(sent[0][0],'ai_program_save_day');
 assert.equal(sent[0][1].exercises[0].weight,null);
 assert.equal(sent[0][1].exercises[0].reps,8);assert.equal(run('journalDraft'),null);
});
test('swipe reveals a dedicated delete action, ignores scroll and closes on right swipe or cancellation',()=>{
 const {ctx,run}=setup();let removed=0;
 ctx.el=(tag,text)=>Object.assign(new Node(tag,text),{style:{}});
 ctx.list=new Node('div');ctx.box=ctx.el('div');ctx.box.querySelector=()=>null;
 ctx.box.closest=()=>null;ctx.removeRow=()=>removed++;
 const row=run('swipeExercise(list,box,removeRow)'),button=find(row,'Удалить'),handlers=ctx.box.listeners;
 function swipe(dx,dy,end='pointerup'){
  const e={pointerId:1,button:0,target:ctx.box,clientX:180,clientY:110};
  handlers.pointerdown(e);e.clientX+=dx;e.clientY+=dy;handlers.pointermove(e);handlers[end](e);
 }
 for(const [dx,dy,end] of [[-68,120],[-20,1],[-70,2,'pointercancel'],[68,0]]){
  swipe(dx,dy,end);assert.equal(button.attributes['aria-hidden'],'true');
 }
 swipe(-60,2);assert.equal(button.attributes['aria-hidden'],'false');
 assert.equal(removed,0);swipe(63,0);assert.equal(button.attributes['aria-hidden'],'true');
 swipe(-77,0);button.click();assert.equal(removed,1);
});
test('swipe removal updates only the selected saved day, preserves the last exercise and keeps failed edits',async()=>{
 const {ctx,run}=setup();ctx.day={revision:2,exercises:[{name:'Жим'},{name:'Икры'},{name:'Мост'}]};
 ctx.ref={generatedAt:44,day:0,revision:2};ctx.calls=[];
 run("journalData={aiPlan:{generatedAt:44,days:[day]}};journalRequest=async(action,body)=>{calls.push(action);journalData.aiPlan.days[0]={exercises:body.exercises,revision:body.revision+1};return true}");
 assert.equal(await run("removePreviewExercise(ref,'Икры',day)"),true);
 assert.equal(ctx.ref.revision,3);assert.equal(ctx.day.exercises.length,2);
 run('journalRequest=async()=>false');
 assert.equal(await run("removePreviewExercise(ref,'Жим',day)"),false);
 assert.equal(ctx.day.exercises.length,2);ctx.day.exercises.pop();
 assert.equal(await run("removePreviewExercise(ref,'Жим',day)"),false);
 assert.deepEqual(ctx.calls,['ai_program_save_day']);assert.equal(run('journalDraft'),null);
});
test('saved strength days stay marked in the upper calendar across weeks without a second activity grid',()=>{
 const {ctx,root,run}=setup();
 ctx.dayms=86400000;ctx.dayKey=at=>new Date(at).toISOString().slice(0,10);
 ctx.sessions=['2026-12-27','2026-12-27','2026-12-15'].map(date=>({date,title:'Ноги',exercises:[]}));
 assert.equal(find(run('trainingAnalytics(sessions)'),'Активность · последние 28 дней'),undefined);
 ctx.dayKey=()=> '2026-12-27';
 ctx.el=(tag,text)=>{const n=new Node(tag,text);n.classList.toggle=(key,on)=>n[key]=on;return n};
 root.prepend=node=>root.children.unshift(node);
 run(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'));
 run('programView.week($(),[],sessions)');
 const logged=()=>all(root,n=>n.logged);
 assert.equal(logged().length,1);assert.equal(logged()[0].attributes['aria-pressed'],'true');
 assert.ok(find(logged()[0],'27'));
 find(root,'‹').click();assert.ok(find(logged()[0],'15'));
 logged()[0].click();assert.equal(logged()[0].attributes['aria-pressed'],'true');
 find(root,'Сегодня').click();assert.ok(find(logged()[0],'27'));
});
test('manual 3 × 10 at 50 kg saves copied sets, supports a retry and never silently drops a partial set',async()=>{
 const {ctx,root,run}=setup();
 ctx.el=(tag,text)=>Object.assign(new Node(tag,text),{checkValidity:()=>true,contains:()=>true,isConnected:true,querySelectorAll:()=>[]});
 ctx.document={createTextNode:t=>new Node('text',t)};ctx.window={scrollTo(){}};
 ctx.setInterval=()=>1;ctx.clearInterval=()=>{};
 const sent=[];ctx.capture=(a,b)=>{sent.push([a,b]);return sent.length>1};
 run("journalData={member:true,sessions:[]};journalDraft=buildJournalDraft();renderJournalForm(journalRoot());journalRequest=capture;renderJournal=()=>{};showWorkoutResult=()=>{}");
 const form=root.children[0],inputs=()=>all(form,n=>n.tag==='input'),submit=()=>form.listeners.submit({preventDefault(){}});
 const [, ,name,reps,weight,consent]=inputs();
 name.value='Жим лёжа';consent.checked=true;
 reps.value='10';weight.value='50';weight.listeners.input();
 find(form,'＋ Подход').click();find(form,'＋ Подход').click();
 assert.ok(find(form,'Завершить и сохранить · 3 подхода'));
 find(form,'✓ Учтён · начать отдых').click();
 const last=inputs().at(-2);last.value='';last.listeners.input();await submit();
 assert.equal(sent.length,0);
 last.value='50';last.listeners.input();await submit();
 assert.ok(run('journalDraft'));assert.equal(sent[0][0],'journal_save');
 assert.equal(sent[0][1].consent,true);
 assert.deepEqual(JSON.parse(JSON.stringify(sent[0][1].exercises)),[{name:'Жим лёжа',sets:Array.from({length:3},()=>({reps:10,weight:50}))}]);
 await submit();assert.equal(sent[0][1].id,sent[1][1].id);assert.equal(run('journalDraft'),null);
});
test('restored manual draft includes full unchecked rows and zero weights while a planned set remains unchecked',()=>{
 const {ctx,run}=setup();
 ctx.el=(tag,text)=>Object.assign(new Node(tag,text),{checkValidity:()=>true});
 ctx.rows=[{name:'Отжимания',sets:[{reps:'10',weight:'0',done:false,manual:true},{reps:'',weight:'',done:false,manual:true}]}];
 ctx.t={manualEntry:true,previous:()=>[],refresh(){}};ctx.container=new Node('div');
 run('const manual=trainingFields(container,rows,false,t)');
 assert.equal(run('manual()[0].sets.length'),1);assert.equal(run('manual()[0].sets[0].weight'),0);
 ctx.t.manualEntry=false;
 assert.equal(run('trainingFields(container,rows,false,t)()[0].sets.length'),0);
});
test('plus below the AI plan opens an inline row on the selected day without starting a session',()=>{
 const {ctx,run,root}=setup();
 ctx.el=(tag,text,cls)=>Object.assign(new Node(tag,text),{cls,checkValidity:()=>true,isConnected:true,querySelectorAll:()=>[]});
 ctx.document={createTextNode:t=>new Node('text',t)};
 ctx.setInterval=()=>1;ctx.clearInterval=()=>{};
 ctx.dayms=86400000;ctx.exerciseCatalog=[];
 root.prepend=n=>root.children.unshift(n);
 ctx.fixture={member:true,aiPlan:{title:'ИИ',generatedAt:123,days:days.slice(0,2)},sessions:[]};
 run(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'));
 run('programView.live=(form,preview,draft,exercises,tracker)=>{form.ref=draft.programRef;tracker.decorateExercise=field=>{field.source.pending=!field.name.value}};journalData=fixture;renderJournal()');
 find(root,'День 2').click();
 const action=all(root,n=>n.cls==='pv-actions')[0];
 ctx.window={scrollTo(){}};
 find(action,'✦ Доработать с ИИ').click();
 assert.ok(find(root,'Тренировка 2'));assert.ok(find(root,'Предложить изменения'));
 find(root,'Отмена').click();
 find(all(root,n=>n.cls==='pv-actions')[0],'＋ Упражнение').click();
 const form=all(root,n=>n.tag==='form')[0];
 assert.equal(form.ref.day,1);
 assert.equal(all(form,n=>n.cls==='journal-exercise').length,2);
 assert.equal(run('journalDraft'),null);
 assert.ok(find(root,'Отдельная тренировка вручную'));
 assert.equal(find(root,'Отдельная тренировка с ИИ'),undefined);
});
test('rest dial accepts an exact interval, rejects zero, preserves cancellation and switches to stopwatch',()=>{
 const {ctx,run}=setup(),body=new Node('body'),form=new Node('form');
 let now=0,tick;
 ctx.Date={now:()=>now};ctx.setInterval=f=>{tick=f;return 1};ctx.clearInterval=()=>{};
 ctx.form=form;form.isConnected=true;ctx.document={body};
 ctx.el=(tag,t)=>Object.assign(new Node(tag,t),{focus(){},select(){},showModal(){},close(){this.listeners.close()}});
 run('restTracker(form,{})');
 assert.equal(all(form,n=>n.tag==='select').length,0);
 const edit=all(form,n=>n.tag==='button')[1];
 edit.click();
 const [m,s]=all(body,n=>n.tag==='input');
 const submit=()=>all(body,n=>n.tag==='form')[0].listeners.submit({preventDefault(){}});
 m.value=s.value='0';submit();assert.equal(body.children.length,1);
 m.value='2';s.value='07';submit();assert.ok(find(form,'02:07'));
 all(form,n=>n.tag==='button')[0].click();now=1000;tick();assert.ok(find(form,'02:06'));
 edit.click();find(body,'Отмена').click();assert.ok(find(form,'02:06'));
 edit.click();find(body,'↑ Секундомер').click();now=4000;tick();assert.ok(find(form,'00:03'));
 edit.click();assert.deepEqual(all(body,n=>n.tag==='input').map(n=>n.value),['02','07']);
 submit();now+=127000;tick();assert.ok(find(form,'Отдых завершён'));
});
test('one exercise check records all visible targets, starts one rest and undoes the whole exercise',()=>{
 const {ctx,run}=setup(),form=new Node('form'),container=new Node('div');
 Object.assign(ctx,{form,container,clearInterval(){},starts:0});
 ctx.setInterval=()=>++ctx.starts;
 form.isConnected=true;form.contains=()=>true;
 form.querySelectorAll=selector=>all(container,x=>x.attributes['aria-pressed']!==undefined&&(!selector.includes('true')||x.attributes['aria-pressed']==='true'));
 ctx.el=(tag,text)=>Object.assign(new Node(tag,text),{checkValidity:()=>true,focus(){}});
 run(`const tracker=restTracker(form,{});tracker.wholeExercise=true;tracker.decorateSet=()=>{};
 const read=trainingFields(container,[
 {name:'Жим',sets:[{reps:10,weight:50},{reps:8,weight:''},{reps:8,weight:25}]},
 {name:'Отжимания',sets:[{reps:8,weight:0,done:true},{reps:9,weight:0}]}
 ],false,tracker)`);
 const marks=all(container,n=>n.textContent==='✓');
 marks[0].click();
 assert.equal(ctx.starts,1);assert.ok(find(form,'4 / 5'));
 assert.deepEqual(JSON.parse(run('JSON.stringify(read()[0].sets)')),Array(3).fill({reps:10,weight:50}));
 assert.equal(run('tracker.snapshot()[0].sets.every(s=>s.done)'),true);
 marks[2].click();assert.ok(find(form,'1 / 5'));assert.ok(find(form,'00:00'));
 assert.equal(run('read()[0].sets.length'),0);
 marks[4].click();assert.ok(find(form,'2 / 5'));assert.equal(ctx.starts,2);
 assert.equal(run('read()[1].sets.map(s=>s.reps).join()'),'8,9');
});

test('refining a day previews changes and submits only after confirmation',async()=>{
 const {ctx,root,run,sent}=setup();
 ctx.window={scrollTo(){}};ctx.document={createTextNode:t=>new Node('text',t)};
 root.contains=n=>root.children.includes(n);
 ctx.plan={generatedAt:123,days};ctx.stub=async(action,body)=>{
  sent.push({action,body});return {exercises:days.map(x=>x.exercises[0])};
 };
 run('journalData={aiPlan:plan};journalRequest=stub;renderJournal=()=>{};refineProgramDay(journalRoot(),1)');
 const form=root.children[0];
 all(form,n=>n.tag==='textarea')[0].value='Добавь упражнения';
 all(form,n=>n.tag==='input')[0].checked=true;
 await form.listeners.submit({preventDefault(){}});
 assert.equal(sent.length,1);assert.equal(sent[0].body.refine.day,1);
 assert.equal(sent[0].body.single,true);
 await find(root,'Применить изменения').listeners.click();
 assert.equal(sent[1].action,'ai_program_save_day');assert.equal(sent[1].body.day,1);
 assert.equal(sent[1].body.exercises.length,5);
});
test('empty calendar has one weekly AI action and no empty menu',()=>{
 const {ctx,run,root}=setup();
 ctx.dayms=86400000;
 ctx.el=(tag,text,cls)=>Object.assign(new Node(tag,text),{cls});
 ctx.document={createTextNode:t=>new Node('text',t)};
 ctx.window={scrollTo(){}};
 root.prepend=n=>root.children.unshift(n);
 run(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'));
 run('journalData={member:true,sessions:[]};renderJournal()');
 const more=all(root,n=>n.cls==='pv-more')[0];
 assert.equal(more,undefined);
 assert.equal(find(root,'Отдельная тренировка с ИИ'),undefined);
 assert.equal(all(root,n=>n.cls==='panel ai-program-panel').length,0);
 find(root,'✦ План на неделю с ИИ').click();
 assert.ok(find(root,'Дней в неделю'));
 find(root,'Отмена').click();
 assert.ok(find(root,'＋ Вручную'));
 assert.ok(find(root,'✦ План на неделю с ИИ'));
});

test('active strength drafts autosave immediately per account, restore edits, and allow opt-out without changing the plan',()=>{
 const {ctx,root,run}=setup(),store=new Map();
 ctx.el=(tag,text)=>Object.assign(new Node(tag,text),{checkValidity:()=>true,contains:()=>true,isConnected:true,querySelectorAll:()=>[]});
 ctx.document={createTextNode:t=>new Node('text',t)};ctx.window={scrollTo(){}};
 ctx.setInterval=()=>1;ctx.clearInterval=()=>{};
 ctx.localStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)||null,removeItem:k=>store.delete(k)};
 const exercise={name:'Жим штанги лёжа',sets:2,reps:8,weight:null};
 ctx.fixture={member:true,draftKey:'member-a',sessions:[{id:'old',exercises:[{name:exercise.name,sets:[{reps:7,weight:42.5}]}]}],plan:{days:[{title:'Грудь',exercises:[exercise]}]}};
 run('journalData=fixture;journalDraft=buildJournalDraft(fixture.plan.days[0]);renderJournalForm(journalRoot())');
 const key='gsport:strength:member-a',form=root.children[0],saved=()=>JSON.parse(store.get(key));
 assert.equal(saved().exercises[0].sets[0].weight,42.5);
 const auto=all(form,n=>n.tag==='input'&&n.type==='checkbox')[0];
 assert.equal(auto.checked,true);
 const weight=all(form,n=>n.tag==='input'&&n.type==='number'&&n.max===1000)[0];
 weight.value='47.5';form.listeners.input();
 assert.equal(saved().exercises[0].sets[0].weight,'47.5');
 assert.equal(run('restoreStrengthDraft().exercises[0].sets[0].weight'),'47.5');
 assert.equal(exercise.weight,null);
 run("journalData.draftKey='member-b'");weight.value='55';form.listeners.input();
 assert.equal(saved().exercises[0].sets[0].weight,'47.5');
 assert.equal(store.has('gsport:strength:member-b'),false);
 run("journalData.draftKey='member-a'");auto.checked=false;auto.listeners.change();
 assert.equal(store.has(key),false);weight.value='50';form.listeners.input();
 assert.equal(store.has(key),false);assert.equal(run('journalDraft.exercises[0].sets[0].weight'),'50');
});

test('a staged preview never writes a workout until an actual start',()=>{
 const {ctx,root,run}=setup(),store=new Map();
 ctx.el=(tag,text)=>Object.assign(new Node(tag,text),{checkValidity:()=>true,contains:()=>true,isConnected:true,querySelectorAll:()=>[]});
 ctx.document={createTextNode:t=>new Node('text',t)};ctx.setInterval=()=>1;ctx.clearInterval=()=>{};
 ctx.localStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)||null,removeItem:k=>store.delete(k)};
 ctx.fixture={member:true,draftKey:'member-a',sessions:[]};
 run('journalData=fixture;const staged=buildJournalDraft({title:"Тест",exercises:[{name:"Жим",sets:2,reps:8,weight:30}]});renderJournalForm(journalRoot(),{label:"День"},staged)');
 root.children[0].listeners.input();
 assert.equal(store.size,0);assert.equal(run('journalDraft'),null);
});

test('copy a day with unsaved values, move a row, replace without carrying old weight, and preserve program revision',()=>{
 const {ctx,run,sent}=setup();let selection;
 ctx.Event=class{constructor(type){this.type=type}};
 ctx.el=(tag,t,cls)=>Object.assign(new Node(tag,t),{className:cls||'',dispatchEvent(e){this.listeners[e.type]?.(e)},isConnected:true});
 ctx.openExerciseSelection=options=>{selection=options};
 ctx.client={code:'c',trainingPlanVersion:'rev-7',trainingPlan:{title:'Неделя',days:[{title:'Спина',exercises:[{name:'Тяга',sets:3,reps:9,weight:50},{name:'Подтягивания',sets:2,reps:8,weight:10}]}]}};
 const view=run('trainingPlanEditor(client)'),first=all(view,n=>n.tag==='details')[0];
 const rows=all(first,n=>n.className.includes('plan-sort-row'));
 const inputs=all(rows[0],n=>n.tag==='input');inputs[2].value=12;
 find(rows[0],'↓').click();
 find(rows[0],'Заменить').click();assert.equal(selection.single,true);
 selection.onApply([{id:'row',name:'Тяга блока'}]);
 assert.equal(inputs[0].value,'Тяга блока');assert.equal(inputs[2].value,12);assert.equal(inputs[3].value,'');
 find(first,'Копировать день').click();
 const second=all(view,n=>n.tag==='details')[1];
 assert.ok(second);
 find(second,'＋ Из библиотеки').click();
 assert.equal(selection.limit,10);
 selection.onApply([{id:'curl',name:'Сгибание рук'},{id:'fly',name:'Разведение'}]);
 const form=all(view,n=>n.tag==='form')[0];form.listeners.submit({preventDefault(){}});
 const result=sent[0].values;assert.equal(result.expectedPlanVersion,'rev-7');assert.equal(result.days.length,2);
 assert.equal(result.days[0].exercises.map(x=>x.name).join(','),'Подтягивания,Тяга блока');
 assert.equal(result.days[0].exercises[1].reps,12);assert.equal(result.days[0].exercises[1].weight,null);
 assert.equal(result.days[1].exercises.map(x=>x.name).join(','),'Подтягивания,Тяга блока,Сгибание рук,Разведение');
 assert.equal(result.days[1].exercises[2].sets,3);
});
test('multi-add reuses an empty row and respects maximum daily sets without sending a request',()=>{
 const {ctx,run,sent}=setup();let selection=null;
 ctx.Event=class{constructor(type){this.type=type}};
 ctx.el=(tag,t,cls)=>Object.assign(new Node(tag,t),{className:cls||'',dispatchEvent(e){this.listeners[e.type]?.(e)},isConnected:true});
 ctx.openExerciseSelection=options=>{selection=options};
 ctx.container=new Node('div');ctx.container.className='';
 const read=run('trainingFields(container,[{name:"Тяга",sets:10,reps:10},{name:"Жим",sets:10,reps:10},{name:"Присед",sets:10,reps:10},{name:"",sets:3,reps:10}],true)');
 read.openBatch();assert.equal(selection.limit,3);
 selection.onApply([{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}]);
 assert.equal(read().length,6);assert.equal(read()[3].name,'A');assert.equal(read().reduce((n,x)=>n+x.sets,0),39);
 selection=null;read.openBatch();assert.equal(selection,null);assert.equal(sent.length,0);
});
test('AI day editor batch opens the chosen day and saves with its revision, never as a workout',async()=>{
 const {ctx,run,root}=setup();let selection,request;
 ctx.Event=class{constructor(type){this.type=type}};
 ctx.el=(tag,t,cls)=>Object.assign(new Node(tag,t),{className:cls||'',dispatchEvent(e){this.listeners[e.type]?.(e)},isConnected:true});
 ctx.openExerciseSelection=options=>{selection=options};
 ctx.window={scrollTo(){}};
 ctx.fixture={member:true,aiPlan:{title:'ИИ',generatedAt:123,days:[days[0],{...days[1],revision:4}]},sessions:[]};
 ctx.capture=async (op,values)=>{request={op,values};return true};
 run('journalData=fixture;journalRequest=capture;renderJournal=()=>{};editAIProgramDay(journalRoot(),1,true)');
 assert.ok(selection);assert.equal(selection.limit,11);
 selection.onApply([{id:'curl',name:'Бицепс'}]);
 const form=all(root,n=>n.tag==='form')[0];
 await form.listeners.submit({preventDefault(){}});
 assert.equal(request.op,'ai_program_save_day');assert.equal(request.values.day,1);
 assert.equal(request.values.revision,4);assert.equal(request.values.generatedAt,123);
 assert.equal(request.values.exercises.map(x=>x.name).join(','),'Упражнение 2,Бицепс');
 assert.equal(run('journalDraft'),null);assert.equal(run('journalData.sessions.length'),0);
});
test('completion shows real totals, actual elapsed start time and genuine new records',()=>{
 const {ctx,root,run}=setup();ctx.el=(tag,text,cls)=>Object.assign(new Node(tag,text),{className:cls});
 root.prepend=n=>{n.parent=root;root.children.unshift(n)};
 ctx.window={scrollTo(){}};ctx.visits=[];ctx.openStrengthProgress=back=>ctx.visits.push(back);
 ctx.dayKey=t=>new Date(t).toISOString().slice(0,10);
 ctx.rows=[{name:'Жим',sets:[{weight:60,reps:10},{weight:60,reps:8}]},{name:'Отжимания',sets:[{weight:0,reps:12}]}];
 ctx.start=Date.parse('2026-12-28T10:00:00Z');
 assert.equal(run("workoutElapsed({startedAt:start},'2026-12-28',start+2750*1000)"),2750);
 assert.equal(run("workoutElapsed({},'2026-12-28',start+2750*1000)"),null);
 assert.equal(run("workoutElapsed({startedAt:start},'2026-12-27',start+2750*1000)"),null);
 assert.equal(run("workoutElapsed({startedAt:start},'2026-12-28',start-1)"),null);
 run("showWorkoutResult($(),rows,['Жим 60 кг'],{title:'Грудь',date:'2026-12-28',elapsed:2750})");
 const result=root.children[0],metric=label=>all(result,n=>n.className==='wr-metric').find(n=>n.children[0].textContent===label)?.children[1].textContent;
 assert.equal(metric('Упражнения'),'2');assert.equal(metric('Подходы'),'3');assert.equal(metric('Повторения'),'30');assert.equal(metric('С момента старта'),'45 мин');
 assert.equal(all(result,n=>n.className==='wr-volume')[0].children[1].textContent.replace(/\s/g,''),'1080');
 assert.ok(find(result,'Жим 60 кг'));assert.ok(find(result,'60 кг × 10 · 60 кг × 8'));
 find(result,'Мой прогресс →').click();assert.deepEqual(ctx.visits,['journal']);assert.equal(root.children.length,0);
 run("showWorkoutResult($(),rows,[],{title:'Старая запись',date:'2026-12-27',local:true})");
 assert.ok(find(root,'27.12.2026 · На устройстве'));assert.equal(find(root,'С момента старта'),undefined);assert.equal(find(root,'Новые личные рекорды'),undefined);
 find(root,'Готово').click();assert.equal(root.children.length,0);
});
test('personal records merge catalog aliases, ignore a first positive weight and do not duplicate an achievement',()=>{
 const {ctx,run}=setup();ctx.resolveExercise=name=>/жим/i.test(name)?{id:'bench'}:null;
 ctx.past=[{exercises:[{name:'Жим штанги',sets:[{weight:50,reps:10}]},{name:'Отжимания',sets:[{weight:0,reps:10}]}]}];
 ctx.now=[{name:'Жим лёжа',sets:[{weight:55,reps:8}]},{name:'Жим',sets:[{weight:60,reps:6}]},{name:'Отжимания',sets:[{weight:5,reps:10}]},{name:'Тяга',sets:[{weight:80,reps:8}]}];
 assert.equal(run('personalRecords(past,now).join(",")'),'Жим 60 кг');
});
test('startJournal records the actual start while a staged preview carries no start time',()=>{
 const {ctx,run}=setup();ctx.window={scrollTo(){}};ctx.Date={now:()=>123456789};
 run('renderJournal=()=>{};startJournal()');
 assert.equal(run('journalDraft.startedAt'),123456789);
 assert.equal(run('buildJournalDraft().startedAt'),undefined);
});

test('coach chooses sequential supersets and circuits in day editor; copied days preserve blocks and can be reordered',()=>{
 const {ctx,run,sent}=setup();
 ctx.client={code:'c',trainingPlanVersion:'v1',trainingPlan:{title:'Неделя',days:[{title:'День А',exercises:['Жим','Тяга','Присед','Выпад','Икры'].map(name=>({name,sets:2,reps:10,weight:20}))},{title:'День Б',exercises:[{name:'Тяга',sets:2,reps:10,weight:null}]}]}};
 const view=run('trainingPlanEditor(client)'),first=all(view,n=>n.tag==='details')[0], select=name=>all(first,n=>n.attributes['aria-label']===name)[0];
 find(first,'＋ Суперсет / круг').click();find(first,'Объединить').click();
 const type=select('Формат блока'),start=select('Первое упражнение блока');
 type.value='C';type.listeners.change();start.value='2';find(first,'Объединить').click();
 find(first,'Копировать день').click();
 const copy=all(view,n=>n.tag==='details')[2];find(copy,'↑ День').click();
 const form=all(view,n=>n.tag==='form')[0];form.listeners.submit({preventDefault(){}});
 assert.equal(sent.length,1);
 const d=JSON.parse(JSON.stringify(sent[0].values.days));
 assert.deepEqual(d.map(x=>x.title),['День А','День А · копия','День Б']);
 assert.deepEqual(d[0].exercises.map(x=>x.block),['S1','S1','C1','C1','C1']);
 assert.deepEqual(d[0].exercises,d[1].exercises);
 assert.equal(sent[0].values.expectedPlanVersion,'v1');
});
test('block metadata follows a staged and restored workout while actual logged sets remain exercise-based',()=>{
 const {ctx,run}=setup();ctx.plan={title:'Круг',exercises:['Жим','Тяга','Присед'].map(name=>({name,sets:2,reps:8,weight:20,block:'C1'}))};
 run('journalData={sessions:[]}');
 const d=JSON.parse(run('JSON.stringify(buildJournalDraft(plan))'));
 assert.deepEqual(d.exercises.map(x=>x.block),['C1','C1','C1']);
 assert.deepEqual(d.exercises[0].sets,[{reps:8,weight:20},{reps:8,weight:20}]);
 assert.equal(run('planExerciseText(plan.exercises[0])'),'Круг 1 · Жим · 2 × 8 · 20 кг');
 assert.equal(run("validStrengthBlocks([{block:'S1',sets:1},{block:'S1',sets:2}])"),false);
});

test('coach bulk selection edits only selected rows, respects blocks and undo restores previous values',()=>{
 const {ctx,run,sent}=setup();
 ctx.el=(tag,t,cls)=>Object.assign(new Node(tag,t),{className:cls||''});
 ctx.client={code:'a000000000000001',trainingPlanVersion:'v1',trainingPlan:{title:'Неделя',days:[{title:'День',exercises:[{name:'Жим',sets:3,reps:10,weight:50,block:'S1'},{name:'Тяга',sets:3,reps:10,weight:40,block:'S1'},{name:'Присед',sets:4,reps:8,weight:70}]}]}};
 const view=run('trainingPlanEditor(client)');
 const rows=()=>all(view,n=>n.className?.includes('plan-quick-row'));
 const rowInputs=i=>all(rows()[i],n=>n.tag==='input');
 const bulk=()=>all(view,n=>n.className==='plan-quick-bulk')[0];
 const bulkInputs=()=>all(bulk(),n=>n.tag==='input');
 find(view,'Изменить несколько').click();
 assert.equal(rows()[0].children[0].children.at(-1).hidden,false);
 find(rows()[0],'○').click();bulkInputs()[0].value='4';find(view,'Применить к выбранным').click();
 assert.equal(Number(rowInputs(0)[1].value),3);assert.ok(find(view,'До 40 подходов в день. Для блока выбери все упражнения с одинаковым числом подходов.'));
 find(rows()[1],'○').click();bulkInputs()[1].value='12';find(view,'Применить к выбранным').click();
 assert.equal(Number(rowInputs(0)[1].value),4);assert.equal(Number(rowInputs(1)[1].value),4);assert.equal(Number(rowInputs(2)[1].value),4);
 assert.equal(Number(rowInputs(0)[2].value),12);assert.equal(Number(rowInputs(2)[2].value),8);assert.equal(Number(rowInputs(0)[3].value),50);
 assert.equal(sent.length,0);find(view,'↶ Отменить правку').click();
 assert.equal(Number(rowInputs(0)[1].value),3);assert.equal(Number(rowInputs(1)[2].value),10);
 find(view,'Изменить несколько').click();find(view,'Выбрать все').click();bulkInputs()[0].value='10';bulkInputs()[2].value='0';find(view,'Применить к выбранным').click();
 assert.ok(rows().every(r=>Number(all(r,n=>n.tag==='input')[1].value)===10));
 assert.ok(rows().every(r=>String(all(r,n=>n.tag==='input')[3].value)==='0'));
 assert.equal(sent.length,0);
});

test('trainer program draft is local, client and owner scoped, revision checked, restored after reopening and cleared only after successful save',()=>{
 const {ctx,run,sent}=setup(),store=new Map();
 ctx.el=(tag,t,cls)=>Object.assign(new Node(tag,t),{className:cls||''});
 ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 ctx.data={isOwner:true,runKey:'owner-a'};ctx.coachEditor={op:'training_plan'};
 ctx.client={code:'a000000000000001',trainingPlanVersion:'v1',trainingPlan:{title:'Неделя',days:[{title:'День',exercises:[{name:'Жим',sets:3,reps:10,weight:50}]}]}};
 const rows=v=>all(v,n=>n.className?.includes('plan-quick-row'));
 const dataRows=v=>all(rows(v)[0],n=>n.tag==='input');
 let view=run('trainingPlanEditor(client)');assert.equal(store.size,0);
 dataRows(view)[2].value='12';dataRows(view)[2].listeners.input();assert.equal(store.size,1);assert.equal(sent.length,0);
 assert.equal(ctx.coachEditor.draftSafe,true);
 const key=[...store.keys()][0];const raw=JSON.parse(store.get(key));assert.equal(raw.days[0].exercises[0].reps,'12');assert.equal(raw.base,'v1');
 view=run('trainingPlanEditor(client)');assert.equal(dataRows(view)[2].value,'12');
 ctx.other={...ctx.client,code:'b000000000000002'};assert.equal(Number(dataRows(run('trainingPlanEditor(other)'))[2].value),10);
 ctx.data.runKey='owner-b';assert.equal(Number(dataRows(run('trainingPlanEditor(client)'))[2].value),10);
 ctx.data.runKey='owner-a';ctx.client.trainingPlanVersion='v2';
 assert.equal(Number(dataRows(run('trainingPlanEditor(client)'))[2].value),10);
 ctx.client.trainingPlanVersion='v1';view=run('trainingPlanEditor(client)');
 let savedCallback;ctx.mutate=(op,values,cb)=>{sent.push({op,values});savedCallback=cb};
 const form=all(view,n=>n.tag==='form')[0];form.listeners.submit({preventDefault(){}});
 assert.equal(sent[0].values.days[0].exercises[0].reps,12);assert.equal(sent[0].values.expectedPlanVersion,'v1');assert.ok(store.has(key));
 savedCallback();assert.equal(store.has(key),false);
});

test('trainer defaults are remembered for new rows without changing existing weights or crossing owner scope',()=>{
 const {ctx,run}=setup(),store=new Map();
 ctx.el=(tag,t,cls)=>Object.assign(new Node(tag,t),{className:cls||''});
 ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 ctx.data={isOwner:true,runKey:'owner-a'};
 ctx.client={code:'a000000000000001',trainingPlanVersion:'v1',trainingPlan:{title:'Неделя',days:[{title:'День',exercises:[{name:'Жим',sets:3,reps:10,weight:50}]}]}};
 const view=run('trainingPlanEditor(client)'),preset=all(view,n=>n.className==='plan-quick-presets')[0],inputs=all(preset,n=>n.tag==='input');
 inputs[0].value='4';inputs[1].value='8';find(view,'Запомнить параметры').click();
 find(view,'＋ Вручную').click();const rows=all(view,n=>n.className?.includes('plan-quick-row'));
 const a=all(rows[0],n=>n.tag==='input'),b=all(rows[1],n=>n.tag==='input');
 assert.equal(Number(a[3].value),50);assert.equal(Number(b[1].value),4);assert.equal(Number(b[2].value),8);assert.equal(b[3].value,'');
 assert.equal(run("coachQuickDefaults('owner-a').sets"),4);assert.equal(run("coachQuickDefaults('owner-b').sets"),3);
});

test('strength history is explicitly loaded for one client, fills only empty weights, copies last session into a draft and ignores late replies',async()=>{
 const {ctx,run,sent}=setup(),calls=[],resolvers=[];
 ctx.data={isOwner:true,runKey:'owner'};ctx.tg={initData:'signed'};ctx.coachEditor={op:'training_plan'};ctx.coachClient='aaaaaaaaaaaaaaaa';
 ctx.client={code:'aaaaaaaaaaaaaaaa',strengthShared:true,trainingPlanVersion:null,trainingPlan:{title:'План',days:[{title:'Ноги',exercises:[{name:'Присед',sets:3,reps:8,weight:null},{name:'Жим',sets:2,reps:6,weight:70}]}]}};
 ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return await new Promise(r=>resolvers.push(r))};
 const response={ok:true,json:async()=>({sessions:[{date:'2026-12-12',exercises:[{name:'Присед',sets:[{weight:150,reps:2}]}]},{date:'2026-12-18',exercises:[{name:'Присед',sets:[{weight:90,reps:4},{weight:80,reps:8}]},{name:'Жим',sets:[{weight:60,reps:6}]}]}]})};
 const view=run('trainingPlanEditor(client)');assert.equal(calls.length,0);
 const load=find(view,'Загрузить прошлые рабочие веса');load.click();assert.deepEqual(calls[0],{initData:'signed',action:'coach_strength_progress',code:'aaaaaaaaaaaaaaaa'});
 resolvers[0](response);await new Promise(r=>setImmediate(r));
 find(view,'Подставить прошлые веса в пустые поля').click();
 find(view,'Копировать последнюю тренировку в день').click();assert.equal(sent.length,0);
 all(view,n=>n.tag==='form')[0].listeners.submit({preventDefault(){}});
 assert.equal(sent[0].values.days[0].exercises[0].weight,80);assert.equal(sent[0].values.days[0].exercises[1].weight,70);
 assert.deepEqual(JSON.parse(JSON.stringify(sent[0].values.days[1].exercises[0])),{name:'Присед',sets:2,reps:8,weight:80});
 find(view,'Обновить прошлые веса').click();ctx.coachClient='bbbbbbbbbbbbbbbb';ctx.coachEditor={op:'training_plan'};resolvers[1](response);await new Promise(r=>setImmediate(r));assert.equal(sent.length,1);
 ctx.client={...ctx.client,code:'bbbbbbbbbbbbbbbb',strengthShared:false};assert.equal(find(run('trainingPlanEditor(client)'),'Загрузить прошлые рабочие веса'),undefined);
});

test('finishing a workout offline shows a real queued status, persists exact completed sets, and permits returning before sending',async()=>{
 const {ctx,root,run}=setup(),store=new Map();
 ctx.el=(tag,text)=>Object.assign(new Node(tag,text),{checkValidity:()=>true,contains:()=>true,isConnected:true,querySelectorAll:()=>[]});
 ctx.document={createTextNode:t=>new Node('text',t),hidden:false};ctx.window={scrollTo(){}};
 ctx.setInterval=()=>1;ctx.clearInterval=()=>{};
 ctx.tg={initData:'signed'};ctx.navigator={onLine:false};ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 ctx.createScreenReadState=()=>({same:()=>true,rendered(){}});
 ctx.capture=()=>{throw Error('should not attempt a network request offline')};
 run("journalData={member:true,draftKey:'signed-draft',sessions:[]};journalDraft=buildJournalDraft();renderJournalForm(journalRoot());journalRequest=capture");
 const form=root.children[0];
 const entries=all(form,n=>n.tag==='input');
 const [, ,auto,name,reps,weight,consent]=entries;
 assert.equal(auto.checked,true);name.value='Жим лёжа';reps.value='10';weight.value='50';consent.checked=true;weight.listeners.input();
 await form.listeners.submit({preventDefault(){}});
 assert.ok(find(root,'Ожидает сохранения'));assert.equal(run('journalDraft.pendingSave.payload.exercises[0].sets[0].weight'),50);
 const saved=JSON.parse(store.get('gsport:strength:signed-draft'));assert.equal(saved.pendingSave.payload.consent,true);assert.equal(saved.pendingSave.attempted,false);
 find(root,'Вернуться к тренировке').click();assert.equal(run('journalDraft.pendingSave'),undefined);
 assert.equal(JSON.parse(store.get('gsport:strength:signed-draft')).pendingSave,undefined);
 assert.ok(find(root,'Завершить и сохранить · 1 подход'));
});

test('compact plan shows one day, expands one exercise, confirms swipe deletion and imports a day without foreign weights',()=>{
 const {ctx,run,sent}=setup();ctx.el=(tag,t,cls)=>Object.assign(new Node(tag,t),{className:cls||''});
 ctx.client={code:'a000000000000001',trainingPlanVersion:'v1',trainingPlan:{title:'Неделя',days:[{title:'Первый',exercises:[{name:'Жим',sets:3,reps:10,weight:50},{name:'Тяга',sets:2,reps:8,weight:30}]},{title:'Второй',exercises:[{name:'Ноги',sets:3,reps:8,weight:60}]}]}};
 ctx.coachData={clients:[ctx.client,{code:'b000000000000002',name:'Другой',trainingPlan:{title:'Чужой',days:[{title:'Сила',exercises:[{name:'Присед',sets:3,reps:8,weight:150}]}]}}],templates:[]};
 const view=run('trainingPlanEditor(client)'),days=()=>all(view,n=>n.tag==='details'),rows=()=>all(days()[0],n=>n.className?.includes('plan-quick-row')),summaries=()=>all(days()[0],n=>n.className==='plan-compact-summary');
 assert.equal(days()[0].hidden,false);assert.equal(days()[1].hidden,true);
 find(view,'День 2').click();assert.equal(days()[0].hidden,true);assert.equal(days()[1].hidden,false);
 find(view,'День 1').click();summaries()[1].click();
 assert.equal(summaries()[0].attributes['aria-expanded'],'false');assert.equal(summaries()[1].attributes['aria-expanded'],'true');
 const sm=summaries()[1];sm.listeners.pointerdown({pointerType:'touch',pointerId:2,clientX:150,clientY:20});sm.listeners.pointerup({pointerId:2,clientX:50,clientY:25});
 const del=find(rows()[1],'Удалить');assert.equal(del.hidden,false);ctx.confirmCoach=(m,fn)=>{};del.click();assert.equal(rows().length,2);ctx.confirmCoach=(m,fn)=>fn();del.click();assert.equal(rows().length,1);assert.equal(sent.length,0);
 find(view,'Копировать день из другой программы').click();find(view,'Добавить в черновик').click();assert.equal(days().length,3);assert.equal(days()[2].hidden,false);
 all(view,n=>n.tag==='form')[0].listeners.submit({preventDefault(){}});
 assert.equal(sent[0].values.days[2].exercises[0].weight,null);assert.equal(sent[0].values.days[2].exercises[0].name,'Присед');assert.equal(sent[0].values.days[0].exercises.length,1);
});

test('HYROX draft is scoped, restored only for matching plan ID, and copied days do not assign until explicit save',()=>{
 const {ctx,run,sent}=setup(),store=new Map();ctx.el=(tag,t,cls)=>Object.assign(new Node(tag,t),{className:cls||''});
 ctx.localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 ctx.data={isOwner:true,runKey:'owner-a'};ctx.coachEditor={op:'hyrox_plan'};
 vm.runInContext(readFileSync(new URL('../public/app/hyrox-plan.js',import.meta.url),'utf8'),ctx);
 ctx.client={code:'a000000000000001',hyroxPlan:{id:'p1',title:'HYROX',days:[{title:'Бег',blocks:[{name:'Бег',unit:'meters',amount:800,rounds:2,load:null}]}]}};
 let view=run('hyroxPlanEditor(client)');find(view,'Копировать день').click();assert.equal(store.size,1);assert.equal(sent.length,0);
 view=run('hyroxPlanEditor(client)');assert.equal(all(view,n=>n.tag==='details').length,2);all(view,n=>n.tag==='form')[0].listeners.submit({preventDefault(){}});assert.equal(sent[0].values.expectedPlanId,'p1');assert.equal(sent[0].values.days.length,2);
 ctx.client.hyroxPlan.id='p2';assert.equal(all(run('hyroxPlanEditor(client)'),n=>n.tag==='details').length,1);
});

test('same strength editor saves standalone template with rest prescription and no client code',()=>{
 const {ctx,run,sent}=setup();ctx.template={kind:'strength',id:'template',revision:'previous',name:'Свой план',plan:{title:'Свой план',days:[{title:'День',exercises:[{name:'Жим',sets:2,reps:10,weight:null,restSeconds:60}]}]}};
 ctx.client={manual:true,trainingPlan:ctx.template.plan,trainingPlanVersion:'previous'};
 const view=run('trainingPlanEditor(client,template)');assert.ok(find(view,'Сохранить в библиотеку'));
 all(view,n=>n.tag==='form')[0].listeners.submit({preventDefault(){}});
 assert.equal(sent[0].op,'template_write');assert.equal(sent[0].values.templateId,'template');assert.equal(sent[0].values.revision,'previous');assert.equal(sent[0].values.code,undefined);assert.equal(sent[0].values.days[0].exercises[0].restSeconds,60);
});

test('rest clock pauses rendering away from journal and in background, preserving elapsed time and completion',()=>{
 const {ctx,run}=setup(),form=new Node('form'),intervals=new Map();let now=0,serial=0;
 ctx.form=form;form.isConnected=true;ctx.Date={now:()=>now};ctx.tab='journal';ctx.document={hidden:false};
 ctx.setInterval=fn=>{intervals.set(++serial,fn);return serial};ctx.clearInterval=id=>intervals.delete(id);
 run('restTracker(form,{})');all(form,n=>n.tag==='button')[0].click();
 assert.equal(intervals.size,1);assert.ok(find(form,'01:30'));
 now=10000;[...intervals.values()][0]();assert.ok(find(form,'01:20'));
 ctx.tab='run';run('syncRestClocks()');assert.equal(intervals.size,0);
 now=20000;ctx.tab='journal';run('syncRestClocks()');assert.equal(intervals.size,1);assert.ok(find(form,'01:10'));
 ctx.document.hidden=true;run('syncRestClocks()');assert.equal(intervals.size,0);
 now=100000;ctx.document.hidden=false;run('syncRestClocks()');assert.equal(intervals.size,0);assert.ok(find(form,'Отдых завершён'));assert.ok(find(form,'00:00'));
 assert.equal(run('activeRestClocks.size'),0);
});
