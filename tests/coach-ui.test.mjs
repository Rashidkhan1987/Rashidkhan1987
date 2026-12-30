import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
const src=readFileSync(new URL('../public/app/coach.js',import.meta.url),'utf8');
const progressSrc=readFileSync(new URL('../public/app/progress.js',import.meta.url),'utf8');
class Node{
 constructor(tag){this.tag=tag;this.textContent='';this.children=[];this.listeners={};this.dataset={};this.attributes={};this.classes=new Set();this.style={setProperty:(k,v)=>{this.style[k]=v}};this.classList={add:k=>this.classes.add(k),toggle:(k,v)=>v?this.classes.add(k):this.classes.delete(k)};this.disabled=false}
 append(...items){this.children.push(...items)}
 replaceChildren(...items){this.children=[];this.append(...items)}
 addEventListener(k,fn){this.listeners[k]=fn}
 setAttribute(k,v){this.attributes[k]=v}
 querySelectorAll(selector){const tags=selector.split(',');return all(this,n=>tags.includes(n.tag));}
 click(){if(!this.disabled)this.listeners.click?.()}
}
const all=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(x=>all(x,p))];
const find=(n,t)=>all(n,v=>v.tag==='button'&&(v.textContent===t||v.attributes['aria-label']===t))[0];
const has=(n,t)=>all(n,v=>v.textContent===t).length>0;
function fixture(){
 const root=new Node('div'),tabs=['today','clients','programs','finance'].map(coachTab=>Object.assign(new Node('button'),{dataset:{coachTab}}));
 const dayKey=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
 const date=(at,opts)=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Sakhalin',...opts}).format(new Date(at));
 const client=(code,name,units,debt)=>({code,name,units,debt,paid:1500,visits:3,monthVisits:2,manual:false,history:[],program:'Заметка',trainingPlan:{title:'Силовая A',days:[{title:'Ноги',exercises:[{name:'Присед'}]}]},hyroxPlan:{title:'HYROX B',days:[{title:'Бег',blocks:[{name:'Бег'}]}]}});
 const clients=[client('a000000000000001','Анна',1,0),client('b000000000000002','Борис',5,500)],now=Date.parse('2026-12-28T04:00:00Z');
 const model={clients,slots:[{id:'past',at:now-60000,client:clients[0].code,attended:false},{id:'future',at:now+60000,client:null,attended:false}],templates:[{id:'s',kind:'strength',name:'База'},{id:'h',kind:'hyrox',name:'Беговая'}],summary:{month:'2026-12',receipts:1500,debt:500,visits:3,aiRequests:2},months:[]};
 const actions=[];const ctx=vm.createContext({data:{isOwner:true},model,document:{createElement:t=>new Node(t),querySelectorAll:()=>tabs},$:()=>root,Date:class extends Date{static now(){return now}},dayKey,date,dayms:86400000,rub:v=>v+' ₽',crypto:webcrypto,planDays:p=>p.days,planExerciseText:x=>x.name,hyroxBlockText:x=>x.name,capture:(op,b)=>actions.push({op,b}),window:{confirm:()=>true}});
 vm.runInContext(src,ctx);vm.runInContext(progressSrc,ctx);vm.runInContext('coachData=model;mutate=capture;renderCoach()',ctx);
 return {ctx,root,tabs,actions,run:s=>vm.runInContext(s,ctx)};
}
test('owner opens Today and can mark attendance using exactly the booked client and slot',()=>{
 const {root,actions,run}=fixture();assert.equal(run('coachTab'),'today');assert.ok(has(root,'Ожидают отметки'));
 find(root,'Отметить посещение').click();assert.equal(actions.length,1);assert.equal(actions[0].op,'attend');assert.equal(actions[0].b.slot,'past');assert.equal(actions[0].b.code,'a000000000000001');
 assert.equal(find(root,'＋ Клиент'),undefined);run("coachOpenTab('clients')");find(root,'＋ Клиент').click();assert.equal(run('coachTab'),'clients');assert.equal(run('coachEditor.op'),'new_client');
});
test('client filters and separate training directions preserve all actions without mixing plans',()=>{
 const {root,tabs,run}=fixture();tabs[1].click();find(root,'Показать списком').click();
 assert.equal(all(root,n=>n.className==='coach-client-row').length,2);
 const filter=all(root,n=>n.attributes['aria-label']==='Фильтр клиентов')[0];filter.value='low';filter.listeners.change();assert.equal(all(root,n=>n.className==='coach-client-row').length,1);
 filter.value='debt';filter.listeners.change();assert.equal(all(root,n=>n.className==='coach-client-row').length,1);
 const row=all(root,n=>n.className==='coach-client-row')[0];row.click();
 assert.equal(run('coachClient'),'b000000000000002');assert.ok(has(root,'Посещений за месяц'));assert.equal(find(root,'＋ Добавить абонемент'),undefined);
 find(root,'Расписание').click();assert.ok(has(root,'Ближайшие тренировки'));assert.ok(find(root,'＋ Записать на тренировку'));find(root,'Назад').click();
 find(root,'Программа тренировок').click();find(root,'Силовые').click();assert.ok(has(root,'Силовая A · 1 дн.'));assert.equal(has(root,'HYROX B · 1 дн.'),false);assert.ok(find(root,'Назначить шаблон'));
 find(root,'Назад').click();find(root,'HYROX').click();assert.ok(has(root,'HYROX B · 1 дн.'));assert.equal(has(root,'Силовая A · 1 дн.'),false);assert.ok(find(root,'Редактировать план'));
 find(root,'Назад').click();find(root,'Назад').click();find(root,'Абонемент').click();assert.ok(find(root,'＋ Добавить абонемент'));assert.ok(find(root,'Записать оплату'));assert.equal(has(root,'HYROX B · 1 дн.'),false);
});
test('owner check never opens coach content for a non-owner',()=>{
 const {root,run}=fixture();run('clearCoach();data.isOwner=false;coachData=model;renderCoach()');assert.equal(root.children.length,0);
});


test('owner can reopen the publication picker from settings without automatic posting',()=>{
 const {ctx,root,run}=fixture();const links=[];
 ctx.tg={openTelegramLink:url=>links.push(url)};
 run("coachData.publication='none';coachOpenTab('settings')");
 assert.equal(links.length,0);
 find(root,'Подключить публикации').click();
 assert.deepEqual(links,['https://t.me/rashid1987_coach40_helper_bot?start=gsport_channel']);
 run("coachData.publication='channel';renderCoach()");
 assert.ok(has(root,'Частный канал · 08:00 по Сахалину'));
});


test('compact client card confirms one exact attendance, disabled for an unbooked Telegram client, and chooses among multiple slots',()=>{
 const {root,actions,run}=fixture();
 run("openCoachClient(model.clients[0].code)");
 find(root,'✓ Отметить посещение').click();
 assert.equal(actions.length,1);assert.equal(actions[0].b.code,'a000000000000001');assert.equal(actions[0].b.slot,'past');
 run("model.slots.push({id:'earlier',at:Date.now()-120000,client:model.clients[0].code,attended:false});renderCoach()");
 find(root,'✓ Отметить посещение').click();assert.equal(run('coachClientTab'),'schedule');assert.equal(actions.length,1);
 assert.equal(all(root,n=>n.textContent==='Отметить посещение').length,2);
 run("openCoachClient(model.clients[1].code)");const b=find(root,'✓ Отметить посещение');assert.equal(b.disabled,true);b.click();assert.equal(actions.length,1);
 run("model.clients[1].manual=true;renderCoach()");const m=find(root,'✓ Отметить посещение');m.click();m.click();
 assert.equal(actions[1].op,'manual_visit');assert.equal(actions[1].b.nonce,actions[2].b.nonce);
});
test('shared weights are read only through the client-specific endpoint and a late response is discarded',async()=>{
 const {root,ctx,run}=fixture(),calls=[],drawn=[],pending=[];
 ctx.tg={initData:'signed'};ctx.appFetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push(b);if(b.mode==='attendance')return {ok:true,json:async()=>({visits:[],slots:[]})};return new Promise(r=>pending.push(r))};
 ctx.renderStrengthProgress=(...args)=>drawn.push(args);
 run("openCoachClient(model.clients[0].code)");find(root,'Прогресс').click();
 await new Promise(r=>setImmediate(r));assert.equal(calls.length,1);assert.equal(calls[0].mode,'attendance');
 find(root,'Strength').click();find(root,'Проверить доступ').click();assert.equal(calls[1].code,'a000000000000001');assert.equal(calls[1].action,'coach_strength_progress');
 find(root,'Назад').click();pending.shift()({ok:true,json:async()=>({sessions:[]})});await new Promise(r=>setImmediate(r));assert.equal(drawn.length,0);
 run("model.clients[0].strengthShared=true;openCoachClient(model.clients[0].code,'progress')");
 find(root,'Strength').click();
 assert.equal(calls.filter(x=>x.action==='coach_strength_progress').length,3);
 pending.shift()({ok:true,json:async()=>({sessions:[]})});pending.shift()({ok:true,json:async()=>({sessions:[]})});await new Promise(r=>setImmediate(r));assert.equal(drawn.length,1);
 run('leaveCoachProgress()');assert.equal(root.children.length,0);assert.equal(run('coachClientTab'),'overview');
});
test('monthly progress uses recorded weights and marked bookings, excludes pending and future dates',()=>{
 const {run}=fixture();
 const m=JSON.parse(run(`JSON.stringify(coachProgressOverviewModel({visits:[{date:'2026-12-02'}],slots:[{date:'2026-12-03',state:'attended'},{date:'2026-12-04',state:'missed'},{date:'2026-12-05',state:'pending'}]},[{date:'2026-12-03',exercises:[{name:'Жим',sets:[{weight:30,reps:5}]}]},{date:'2026-12-20',exercises:[{name:'Жим',sets:[{weight:35,reps:5}]}]},{date:'2026-12-29',exercises:[]}],'2026-12-28'))`));
 assert.equal(m.days.length,30);assert.equal(m.first,'2026-11-29');assert.equal(m.attendance,50);assert.equal(m.count,2);assert.equal(m.pending,1);assert.equal(m.days.filter(x=>x.active).length,3);assert.equal(m.series[0].points.at(-1).value,35);
 const hidden=JSON.parse(run("JSON.stringify(coachProgressOverviewModel(null,null,'2026-12-28'))"));assert.equal(hidden.count,null);assert.equal(hidden.attendance,null);assert.equal(hidden.visits,null);assert.equal(hidden.series.length,0);
});
test('progress overview opens read-only analysis and programme links, without sending an AI request',async()=>{
 const {ctx,run,root}=fixture(),calls=[];
 ctx.tg={initData:'signed'};ctx.appFetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return {ok:true,json:async()=>b.mode==='attendance'?{visits:[],slots:[]}:{sessions:[]}}};
 run("model.clients[0].strengthShared=true;openCoachClient(model.clients[0].code,'progress')");
 await new Promise(r=>setImmediate(r));assert.ok(find(root,'Проанализировать клиента'));assert.ok(find(root,'Редактировать программу'));assert.equal(calls.length,2);
 find(root,'Редактировать программу').click();assert.equal(run('coachClientTab'),'plans');assert.equal(calls.length,2);
});

function scheduleFixture(){
 const f=fixture();
 f.run(`model.slots=[
 {id:'old-pending',at:Date.parse('2026-12-27T11:00:00+11:00'),client:model.clients[1].code,attended:false},
 {id:'done',at:Date.parse('2026-12-28T09:00:00+11:00'),client:model.clients[0].code,attended:true},
 {id:'past',at:Date.parse('2026-12-28T10:00:00+11:00'),client:model.clients[0].code,attended:false},
 {id:'old-free',at:Date.parse('2026-12-28T11:00:00+11:00'),client:null,attended:false},
 {id:'booked',at:Date.parse('2026-12-28T16:00:00+11:00'),client:model.clients[1].code,attended:false},
 {id:'free',at:Date.parse('2026-12-28T17:00:00+11:00'),client:null,attended:false},
 {id:'tomorrow',at:Date.parse('2026-12-29T09:00:00+11:00'),client:model.clients[1].code,attended:false},
 {id:'jan',at:Date.parse('2027-01-03T10:00:00+11:00'),client:null,attended:false}];coachOpenTab('schedule')`);
 return f;
}
const pickDay=(root,key)=>all(root,n=>n.dataset.date===key)[0].click();
const dayRows=root=>all(all(root,n=>n.className==='coach-calendar-list')[0],n=>!!n.dataset.slot);
const slotsForDay=root=>dayRows(root).map(n=>[n.dataset.slot,n.dataset.state]);
const slotRow=(root,id)=>all(root,n=>n.dataset.slot===id)[0];
const metricValues=root=>all(root,n=>n.className==='coach-calendar-metrics')[0].children.map(n=>n.children.map(c=>c.textContent));
test('coach calendar starts on current Sakhalin Monday, filters a date and shows correct attendance states and totals',()=>{
 const {root,actions,run}=scheduleFixture();
 assert.equal(run('coachScheduleDay'),'2026-12-28');
 const dates=all(root,n=>!!n.dataset.date);assert.equal(dates.length,7);assert.equal(dates[0].dataset.date,'2026-12-28');assert.equal(dates[6].dataset.date,'2027-01-03');
 assert.deepEqual(slotsForDay(root),[['done','done'],['past','pending'],['booked','booked'],['free','free']]);
 assert.deepEqual(metricValues(root),[['Записано','3'],['Свободно','1'],['Проведено','1']]);
 assert.equal(find(slotRow(root,'done'),'Отметить посещение'),undefined);assert.equal(find(slotRow(root,'booked'),'Отметить посещение'),undefined);
 pickDay(root,'2026-12-29');assert.deepEqual(slotsForDay(root),[['tomorrow','booked']]);assert.deepEqual(metricValues(root),[['Записано','1'],['Свободно','0'],['Проведено','0']]);
 pickDay(root,'2026-12-30');assert.ok(has(root,'На этот день записей нет.'));
 assert.equal(actions.length,0);
 find(root,'Сегодня').click();assert.equal(run('coachScheduleDay'),'2026-12-28');
});
test('schedule attendance uses exact slot, explicit confirmation; pending older than selected day remains accessible',()=>{
 const {root,ctx,actions,run}=scheduleFixture();
 const older=all(root,n=>n.className==='coach-calendar-pending')[0];assert.ok(older);assert.ok(has(older,'Ожидают отметки в другие дни · 1'));
 ctx.window.confirm=()=>false;find(slotRow(root,'past'),'Отметить посещение').click();assert.equal(actions.length,0);
 ctx.window.confirm=()=>true;find(slotRow(root,'past'),'Отметить посещение').click();
 assert.equal(actions[0].op,'attend');assert.equal(actions[0].b.slot,'past');assert.equal(actions[0].b.code,'a000000000000001');
 find(slotRow(root,'old-pending'),'Отметить посещение').click();assert.equal(actions[1].b.slot,'old-pending');assert.equal(actions[1].b.code,'b000000000000002');
 run("model.slots.find(s=>s.id==='past').attended=true;renderCoach()");
 assert.equal(find(slotRow(root,'past'),'Отметить посещение'),undefined);assert.deepEqual(metricValues(root),[['Записано','3'],['Свободно','1'],['Проведено','2']]);
});
test('clicking a booked client returns to the selected day, move and free slot actions target correct IDs',()=>{
 const {root,actions,run}=scheduleFixture();
 pickDay(root,'2026-12-29');all(slotRow(root,'tomorrow'),n=>n.className==='coach-slot-main')[0].click();
 assert.equal(run('coachClient'),'b000000000000002');find(root,'К расписанию').click();
 assert.equal(run('coachTab'),'schedule');assert.equal(run('coachScheduleDay'),'2026-12-29');
 find(slotRow(root,'tomorrow'),'Перенести').click();
 assert.equal(run('coachEditor.op'),'move');assert.equal(run('coachEditor.base.slot'),'tomorrow');assert.equal(run('coachEditor.base.code'),'b000000000000002');
 assert.deepEqual(Array.from(run('coachEditor.fields[0].options.map(x=>x[0])')),['free','jan']);
 const select=all(root,n=>n.tag==='select')[0];select.value='free';all(root,n=>n.tag==='form')[0].listeners.submit({preventDefault(){}});
 assert.equal(actions[0].op,'move');assert.equal(actions[0].b.next,'free');assert.equal(actions[0].b.slot,'tomorrow');
 run("coachEditor=null;coachPickDay('2026-12-28')");
 all(slotRow(root,'free'),n=>n.className==='coach-slot-main')[0].click();
 assert.equal(run('coachEditor.op'),'book');assert.equal(run('coachEditor.base.slot'),'free');assert.equal(run('coachEditor.fields[0].key'),'code');
 find(root,'Отмена').click();find(slotRow(root,'free'),'Удалить свободное время').click();assert.equal(actions[1].op,'delete_slot');assert.equal(actions[1].b.slot,'free');
});
test('schedule week navigation covers retained history and 90-day limit; add form prefills selected date',()=>{
 const {root,run}=scheduleFixture();
 find(root,'Предыдущая неделя').click();assert.equal(run('coachScheduleDay'),'2026-12-21');
 assert.equal(find(root,'＋ Добавить свободное время').disabled,true);
 find(root,'Следующая неделя').click();pickDay(root,'2027-01-03');
 find(root,'＋ Добавить свободное время').click();assert.equal(run('coachEditor.op'),'slots_add');assert.equal(run('coachEditor.fields[0].value'),'2027-01-03 ');
 assert.equal(all(root,n=>n.tag==='textarea')[0].value,'2027-01-03 ');
 find(root,'Отмена').click();assert.equal(run('coachScheduleDay'),'2027-01-03');
 for(let i=0;i<20;i++)find(root,'Следующая неделя').click();
 assert.equal(find(root,'Следующая неделя').disabled,true);assert.ok(run('coachScheduleDay<=coachScheduleRange(Date.now()).max'));
 for(let i=0;i<30;i++)find(root,'Предыдущая неделя').click();
 assert.equal(find(root,'Предыдущая неделя').disabled,true);assert.ok(run('coachScheduleDay>=coachScheduleRange(Date.now()).min'));
});

test('coach attention links to the existing attendance filters and never labels an unmarked booking a missed workout',()=>{
 const {root,run}=fixture();
 run("model.clients[0].lastVisit='2026-12-27';model.clients[1].lastVisit='2026-12-10';coachOpenTab('settings')");
 assert.ok(find(root,'Посещали: 1'));assert.ok(find(root,'Пауза 7+ дней: 1'));
 assert.ok(has(root,'Это неподтверждённые записи, а не установленные пропуски.'));
 find(root,'Пауза 7+ дней: 1').click();assert.equal(run('coachFilter'),'inactive');find(root,'Показать списком').click();assert.equal(all(root,n=>n.className==='coach-client-row').length,1);
});
test('quick record overview reads only separately consented clients and discards late replies',async()=>{
 const {ctx,root,run}=fixture(),calls=[];let resolve;ctx.tg={initData:'signed'};
 ctx.strengthProgressModel=()=>({newRecords:2,count:3});ctx.strengthProgressExercise=()=>{};
 ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(r=>resolve=r)};
 run("model.clients[0].strengthShared=true;model.clients[1].strengthShared=false;coachOpenTab('settings')");
 find(root,'Проверить рекорды').click();assert.equal(calls.length,1);assert.equal(calls[0].code,'a000000000000001');assert.equal(calls[0].action,'coach_strength_progress');
 resolve({ok:true,json:async()=>({sessions:[{date:'2026-12-27',exercises:[]}]})});await new Promise(r=>setImmediate(r));
 assert.ok(has(root,'2 ★'));assert.ok(find(root,'Прогресс клиента Анна'));assert.equal(find(root,'Прогресс клиента Борис'),undefined);
 find(root,'Обновить рекорды').click();run("coachOpenTab('clients')");resolve({ok:true,json:async()=>({sessions:[]})});await new Promise(r=>setImmediate(r));assert.equal(has(root,'2 ★'),false);
});
test('confirmed no-shows appear separately, and both marking and undo use the exact slot without charging',()=>{
 const {root,actions,run}=scheduleFixture();
 const row=slotRow(root,'past');find(row,'Отметить пропуск').click();assert.equal(actions[0].op,'missed');assert.equal(actions[0].b.slot,'past');
 run("model.slots.find(s=>s.id==='past').missed=true;renderCoach()");
 assert.equal(slotRow(root,'past').dataset.state,'missed');assert.ok(has(slotRow(root,'past'),'Пропуск отмечен'));
 assert.equal(find(slotRow(root,'past'),'Отметить посещение'),undefined);find(slotRow(root,'past'),'Снять пропуск').click();assert.equal(actions[1].op,'missed_clear');
 run("coachOpenTab('settings')");assert.ok(has(root,'Подтверждённые пропуски · 1'));
});

test('membership labels do not confuse low balance with debt, and keep true balance',()=>{
 const {run}=fixture();
 assert.equal(run("coachMembershipStatus({units:3,debt:900}).kind"),'ok');
 assert.equal(run("coachMembershipStatus({units:1,debt:0}).kind"),'low');
 assert.equal(run("coachMembershipStatus({units:0,debt:0}).kind"),'empty');
});

test('client weekly report requests only the selected client/week and drops late results after navigation',async()=>{
 const {ctx,root,run}=fixture(),calls=[],resolvers=[];ctx.tg={initData:'signed'};
 ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return await new Promise(resolve=>resolvers.push(resolve))};
 run("openCoachClient(model.clients[0].code)");find(root,'Отчёт за неделю').click();
 assert.equal(calls[0].period,'current');assert.equal(calls[0].action,'coach_weekly_report');assert.equal(calls[0].code,'a000000000000001');
 find(root,'Прошлая неделя').click();assert.equal(calls[1].period,'previous');
 const response=(visits,strength=null)=>({ok:true,json:async()=>({start:'2026-12-21',end:'2026-12-27',visits,booking:{booked:1,attended:1,missed:0,pending:0,upcoming:0},activity:null,strength})});
 resolvers[1](response(3));await new Promise(r=>setImmediate(r));assert.ok(has(root,'Посещаемость'));assert.equal(has(root,'Рабочие веса'),false);
 resolvers[0](response(99,{count:99,sets:1,reps:1,volume:1,records:1,compared:1,changes:[]}));await new Promise(r=>setImmediate(r));assert.equal(has(root,'Рабочие веса'),false);
 find(root,'Эта неделя').click();find(root,'Назад').click();resolvers[2](response(99));await new Promise(r=>setImmediate(r));assert.equal(has(root,'Посещаемость'),false);
});

test('GS AI client analysis is read-first, AI is explicit, and late response cannot paint another client',async()=>{
 const {ctx,root,run,actions}=fixture(),calls=[],resolvers=[];ctx.tg={initData:'signed'};
 ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return await new Promise(resolve=>resolvers.push(resolve))};
 const report={start:'2026-12-28',end:'2027-01-03',visits:2,booking:{missed:0,pending:1},activity:null,strength:null};
 const result={current:report,previous:{...report,start:'2026-12-21',end:'2026-12-27'},topics:['diary','marking'],recovery:null,aiShared:true,priorities:null};
 const response=x=>({ok:true,json:async()=>x});
 run("openCoachClient(model.clients[0].code)");find(root,'GS AI COACH').click();assert.equal(calls.length,1);assert.equal(calls[0].ai,false);
 resolvers[0](response(result));await new Promise(r=>setImmediate(r));assert.ok(has(root,'Прогресс · две недели'));
 find(root,'Проанализировать с ИИ').click();assert.equal(calls[1].ai,true);assert.equal(calls[1].confirm,true);assert.equal(actions.length,0);
 run("openCoachClient(model.clients[1].code)");resolvers[1](response({...result,priorities:['diary']}));await new Promise(r=>setImmediate(r));
 assert.equal(has(root,'Приоритеты ИИ'),false);assert.equal(actions.length,0);
});
test('PDF preparation uses fresh permission-checked report and does not generate or download on opening',async()=>{
 const {ctx,root,run}=fixture(),calls=[],resolvers=[],pdfs=[];ctx.tg={initData:'signed'};
 ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return await new Promise(resolve=>resolvers.push(resolve))};
 ctx.coachReportPdf=(name,r)=>{pdfs.push([name,r]);return {}};
 ctx.canShareCoachPdf=()=>false;ctx.downloadCoachPdf=()=>pdfs.push('download');
 const response=strength=>({ok:true,json:async()=>({start:'2026-12-28',end:'2027-01-03',visits:1,booking:{booked:1,attended:1,missed:0,pending:0,upcoming:0},strength,activity:null})});
 run("openCoachClient(model.clients[0].code,'report')");resolvers[0](response({count:1,sets:1,reps:1,volume:10,records:0,compared:0,changes:[]}));await new Promise(r=>setImmediate(r));assert.equal(pdfs.length,0);
 find(root,'Подготовить PDF').click();assert.equal(calls.length,2);assert.equal(calls[1].action,'coach_weekly_report');
 resolvers[1](response(null));await new Promise(r=>setImmediate(r));assert.equal(pdfs[0][1].strength,null);
 find(root,'Скачать PDF').click();assert.equal(pdfs[1],'download');
});

test('client card quick actions target the exact client, reuse booking and finance editors, no automatic mutation',()=>{
 const {ctx,root,run,actions}=fixture();
 ctx.trainingPlanEditor=()=>new Node('form');ctx.hyroxPlanEditor=()=>new Node('form');
 run("openCoachClient(model.clients[0].code)");
 find(root,'Редактировать силовые').click();assert.equal(run('coachEditor.op'),'training_plan');assert.equal(run('coachClientTab'),'strength');
 run("openCoachClient(model.clients[0].code)");find(root,'＋ Записать').click();assert.equal(run('coachEditor.op'),'book');assert.equal(run('coachEditor.base.code'),'a000000000000001');
 run("openCoachClient(model.clients[1].code)");find(root,'Записать оплату').click();assert.equal(run('coachEditor.op'),'payment');assert.equal(run('coachEditor.base.code'),'b000000000000002');
 run("openCoachClient(model.clients[0].code)");find(root,'＋ Абонемент').click();assert.equal(run('coachEditor.op'),'pack');assert.equal(run('coachEditor.base.code'),'a000000000000001');
 assert.equal(actions.length,0);
});

test('daily workspace includes completed, pending, future and missed bookings and shows balance without charging',()=>{
 const {ctx,root,run,actions}=fixture();
 run("model.slots.push({id:'finished',at:Date.now()-120000,client:model.clients[1].code,attended:true},{id:'later',at:Date.now()+120000,client:model.clients[1].code,attended:false},{id:'miss',at:Date.now()-180000,client:model.clients[0].code,missed:true},{id:'old',at:Date.now()-86400000,client:model.clients[1].code,attended:false});renderCoach()");
 assert.deepEqual(JSON.parse(run("JSON.stringify(Object.fromEntries(Object.entries(coachDailyModel(model.slots,Date.now())).filter(([k])=>k!=='items')))")),{booked:4,done:1,pending:1,upcoming:1,missed:1,free:1});
 assert.ok(has(root,'Осталось 5 зан.'));assert.ok(has(root,'Ожидают отметки в другие дни · 1'));assert.equal(actions.length,0);
 find(slotRow(root,'later'),'Программа клиента Борис').click();assert.equal(run('coachClientTab'),'plans');assert.equal(run('coachClient'),'b000000000000002');
 const select=all(root,n=>n.attributes['aria-label']==='Переключить клиента')[0];select.value='a000000000000001';select.listeners.change();assert.equal(run('coachClient'),'a000000000000001');
 find(root,'Назад').click();find(root,'К рабочему дню').click();assert.equal(run('coachTab'),'today');
 ctx.window.confirm=()=>false;find(slotRow(root,'past'),'Отметить посещение').click();assert.equal(actions.length,0);
});
test('template library uses existing templates, prompts for exact recipient and clears strength weights only on confirmed assignment',()=>{
 const {ctx,root,run,actions}=fixture();
 run("coachOpenTab('programs')");find(root,'Мои шаблоны').click();assert.ok(has(root,'Библиотека тренера'));assert.ok(has(root,'База'));assert.ok(has(root,'Беговая'));
 const item=all(root,n=>n.classes.has('coach-template-card'))[0];find(item,'Выбрать клиента').click();
 const form=all(root,n=>n.tag==='form')[0],select=all(form,n=>n.tag==='select')[0];select.value='b000000000000002';
 ctx.window.confirm=()=>false;form.listeners.submit({preventDefault(){}});assert.equal(actions.length,0);
 ctx.window.confirm=()=>true;form.listeners.submit({preventDefault(){}});assert.equal(actions[0].op,'template_apply');assert.equal(actions[0].b.code,'b000000000000002');assert.equal(actions[0].b.templateId,'s');assert.equal(actions[0].b.clearWeights,true);
});
test('review reminder distinguishes legacy date from elapsed time and no plan; confirmation does not change attendance',()=>{
 const {root,run,actions}=fixture();
 run("model.clients[0].planReviewed={strength:'2026-12-01',hyrox:'2026-11-30'};model.clients[0].trainingPlanVersion='v1';model.clients[1].trainingPlan=null;model.clients[1].hyroxPlan=null;coachOpenTab('programs')");
 assert.equal(run("coachPlanReview(model.clients[0]).length"),1);assert.equal(run("coachPlanReview(model.clients[0])[0].kind"),'hyrox');
 assert.equal(run("coachPlanReview(model.clients[1])[0].reason"),'Нет назначенного плана');
 find(root,'Все на проверку · 2').click();assert.equal(run('coachFilter'),'review');
 run("openCoachClient(model.clients[0].code,'strength')");find(root,'Отметить программу проверенной').click();
 assert.equal(actions[0].op,'plan_review');assert.equal(actions[0].b.expectedPlanVersion,'v1');assert.equal(actions[0].b.kind,'strength');
});

test('trainer daily home is uncluttered, preserves weekly schedule, and programs and settings are reachable separately',()=>{
 const {root,run,tabs}=fixture();
 assert.ok(find(root,'Неделя'));assert.ok(find(root,'＋ Добавить время'));assert.equal(find(root,'Мои шаблоны'),undefined);assert.equal(has(root,'GS AI COACH'),false);
 find(root,'Неделя').click();assert.equal(run('coachTab'),'schedule');find(root,'‹ Сегодня').click();assert.equal(run('coachTab'),'today');
 tabs[2].click();assert.equal(run('coachTab'),'programs');assert.ok(find(root,'Мои шаблоны'));assert.ok(has(root,'Программы клиентов'));
 run("coachOpenTab('settings')");assert.ok(has(root,'GS AI COACH'));assert.ok(has(root,'Активность клиентов'));
});
test('client cards swipe without arrows, drag and vertical gestures, search and open exact client; list mode works',()=>{
 const {root,run,actions}=fixture();run("coachOpenTab('clients')");
 const current=()=>all(root,n=>n.className==='coach-player-card')[0]?.dataset.code;
 assert.equal(current(),'a000000000000001');assert.ok(has(root,'1 / 2'));
 const view=all(root,n=>n.className==='coach-player-viewport')[0];
 const down=(x,y)=>view.listeners.pointerdown({pointerId:1,clientX:x,clientY:y,button:0,isPrimary:true});
 const up=(x,y)=>view.listeners.pointerup({pointerId:1,clientX:x,clientY:y});
 down(150,100);up(145,190);assert.equal(current(),'a000000000000001');
 down(200,100);view.listeners.pointermove({pointerId:1,clientX:130,clientY:101});assert.equal(all(root,n=>n.className==='coach-player-card')[0].dataset.dragging,'true');
 assert.ok(Math.abs(parseFloat(all(root,n=>n.className==='coach-player-card')[0].style['--swipe-x'])+50.4)<0.001);up(100,104);assert.equal(current(),'b000000000000002');assert.equal(find(root,'Следующий клиент'),undefined);assert.equal(find(root,'Предыдущий клиент'),undefined);
 down(200,100);up(100,100);assert.equal(current(),'b000000000000002'); // edge clamps, not wrap
 down(80,100);up(180,105);assert.equal(current(),'a000000000000001');
 down(200,100);view.listeners.pointermove({pointerId:1,clientX:100,clientY:101});view.listeners.pointercancel({pointerId:1});assert.equal(current(),'a000000000000001');assert.equal(all(root,n=>n.className==='coach-player-card')[0].dataset.dragging,'false');
 down(200,100);up(100,100);find(root,'Открыть клиента').click();assert.equal(run('coachClient'),'b000000000000002');assert.equal(actions.length,0);
 find(root,'К списку клиентов').click();assert.equal(current(),'b000000000000002');
 const search=all(root,n=>n.attributes['aria-label']==='Поиск клиента')[0];search.value='Анна';search.listeners.input();assert.equal(current(),'a000000000000001');assert.ok(has(root,'1 / 1'));
 find(root,'Показать списком').click();assert.equal(all(root,n=>n.className==='coach-client-row').length,1);
});
test('nearby consented photos prefetch once; cached photo is checked before showing, stale replies never paint another card',async()=>{
 const {root,ctx,run}=fixture(),calls=[],resolvers=[];ctx.tg={initData:'signed'};
 ctx.appFetch=async(url,opt)=>{calls.push(JSON.parse(opt.body));return new Promise(r=>resolvers.push(r))};
 run("model.clients[0].photoShared=true;model.clients[1].photoShared=true;coachOpenTab('clients')");
 assert.equal(calls.length,2);assert.deepEqual(calls[0],{initData:'signed',action:'coach_client_photo',code:'a000000000000001',versioned:true});assert.equal(calls[1].code,'b000000000000002');
 const view=all(root,n=>n.className==='coach-player-viewport')[0],swipe=(x1,x2)=>{view.listeners.pointerdown({pointerId:1,clientX:x1,clientY:100,button:0,isPrimary:true});view.listeners.pointerup({pointerId:1,clientX:x2,clientY:100})};
 const flush=()=>new Promise(r=>setImmediate(r));
 resolvers[1]({ok:true,json:async()=>({photo:'/9j/2Q==',revision:'telegram'})});await flush();assert.equal(all(root,n=>n.tag==='img').length,0);
 swipe(200,100);assert.equal(calls.length,3);assert.equal(calls[2].knownRevision,'telegram');assert.equal(calls[2].code,'b000000000000002');
 assert.equal(all(root,n=>n.tag==='img').length,0);
 resolvers[2]({ok:true,json:async()=>({revision:'telegram',unchanged:true})});await flush();assert.equal(all(root,n=>n.tag==='img')[0].src,'data:image/jpeg;base64,/9j/2Q==');
 resolvers[0]({ok:true,json:async()=>({photo:'/9j/8Q==',revision:'telegram'})});await flush();assert.equal(all(root,n=>n.tag==='img')[0].src,'data:image/jpeg;base64,/9j/2Q==');
 swipe(100,200);assert.equal(calls[3].knownRevision,'telegram');
 resolvers[3]({ok:false,status:403,json:async()=>({error:'Фото не разрешено'})});await flush();assert.equal(all(root,n=>n.tag==='img').length,0);assert.ok(has(root,'Фото недоступно'));
 run("coachOpenTab('today')");assert.equal(run('coachPhotoCache.size'),0);assert.equal(all(root,n=>n.tag==='img').length,0);
});
test('photo-less cards make no unauthorized request and only show the initials',()=>{
 const {root,ctx,run}=fixture();ctx.tg={initData:'signed'};let calls=0;ctx.appFetch=async()=>{calls++;return null};run("coachOpenTab('clients')");assert.equal(calls,0);assert.ok(has(root,'Нет фото'));
});
test('add-client screen has only the two contact sources; native phone picker saves just chosen name after confirmation',async()=>{
 const {root,ctx,run,actions}=fixture(),links=[],calls=[];
 ctx.tg={openTelegramLink:url=>links.push(url),showConfirm:(msg,fn)=>fn(true)};ctx.navigator={contacts:{select:async(...args)=>{calls.push(args);return [{name:['Иван Контакт'],tel:['1234567890']}]}}};
 run("coachOpenTab('clients')");find(root,'＋ Клиент').click();
 assert.deepEqual(all(root,n=>n.tag==='button').map(n=>n.textContent),['Контакты Telegram','Контакты телефона','Отмена']);
 assert.equal(all(root,n=>n.tag==='input').length,0);assert.equal(all(root,n=>n.tag==='form').length,0);
 find(root,'Контакты Telegram').click();assert.match(links[0],/start=gsport_client$/);
 find(root,'Контакты телефона').click();await new Promise(r=>setImmediate(r));
 assert.equal(JSON.stringify(calls),JSON.stringify([[['name'],{multiple:false}]]));assert.equal(actions.length,1);assert.equal(actions[0].op,'new_client');assert.equal(actions[0].b.name,'Иван Контакт');assert.equal(JSON.stringify(actions).includes('1234567890'),false);
});
test('card camera opens picker, confirmed save is bound to current card, cancel/switch prevents late upload',async()=>{
 const {root,ctx,run,actions}=fixture();let resolve;ctx.tg={showConfirm:(msg,fn)=>fn(true)};
 ctx.prepare=()=>new Promise(r=>resolve=r);run("coachPreparePhoto=prepare;coachOpenTab('clients')");
 const file=()=>all(root,n=>n.tag==='input'&&n.type==='file')[0];assert.ok(find(root,'Добавить фото клиента'));
 let f=file();f.files=[{type:'image/jpeg',size:12}];f.listeners.change();resolve('encoded');await new Promise(r=>setImmediate(r));assert.equal(actions[0].op,'card_photo_set');assert.equal(actions[0].b.code,'a000000000000001');assert.equal(actions[0].b.photoConsent,true);
 f=file();f.files=[{type:'image/jpeg',size:12}];f.listeners.change();
 const view=all(root,n=>n.className==='coach-player-viewport')[0];view.listeners.pointerdown({pointerId:1,clientX:200,clientY:100,button:0,isPrimary:true});view.listeners.pointerup({pointerId:1,clientX:100,clientY:100});resolve('late');await new Promise(r=>setImmediate(r));assert.equal(actions.length,1);
});

test('client filters are collapsed by default, use bounded selects, preserve cards, and reset both settings',()=>{
 const {root,run}=fixture();run("coachOpenTab('clients')");
 const panel=all(root,n=>n.className==='coach-player-filter-panel')[0],filter=all(root,n=>n.attributes['aria-label']==='Фильтр клиентов')[0],sort=all(root,n=>n.attributes['aria-label']==='Сортировка клиентов')[0];
 assert.equal(panel.open,false);assert.equal(all(root,n=>n.className==='coach-filters').length,0);
 panel.open=true;sort.value='debt';sort.listeners.change();filter.value='debt';filter.listeners.change();assert.equal(run('coachFilter'),'debt');assert.equal(run('coachClientSort'),'debt');assert.ok(has(root,'1 / 1'));
 find(root,'Сбросить').click();assert.equal(panel.open,false);assert.equal(run('coachFilter'),'all');assert.equal(run('coachClientSort'),'default');assert.ok(has(root,'2 / 2'));assert.equal(run('coachDeckCode'),'b000000000000002');
 const css=readFileSync(new URL('../public/app/coach-quick.css',import.meta.url),'utf8');assert.match(css,/#coach #coach-content:has\(\.coach-player-toolbar\)\{grid-template-columns:minmax\(0,1fr\)/);assert.match(css,/coach-player-actions\{grid-template-columns:minmax\(0,1.3fr\) minmax\(0,1fr\)/);
});
test('embedded browser without system picker uses phone-contact attachment route, no VCF and no manual name form',async()=>{
 const {root,run,ctx}=fixture(),links=[];ctx.tg={openTelegramLink:url=>links.push(url)};
 run("coachOpenTab('clients')");find(root,'＋ Клиент').click();find(root,'Контакты телефона').click();await new Promise(r=>setImmediate(r));
 assert.match(links[0],/start=gsport_phone$/);assert.equal(all(root,n=>n.tag==='input').length,0);assert.equal(find(root,'Импорт из файла .vcf'),undefined);
 ctx.navigator={contacts:{select:async()=>{throw Object.assign(Error('not supported'),{name:'NotSupportedError'})}}};find(root,'Контакты телефона').click();await new Promise(r=>setImmediate(r));assert.equal(links.length,2);
 ctx.navigator.contacts.select=async()=>{throw Object.assign(Error('cancel'),{name:'AbortError'})};find(root,'Контакты телефона').click();await new Promise(r=>setImmediate(r));assert.equal(links.length,2);
});
test('existing client can adopt phone-book name without creating a new client',async()=>{
 const {root,ctx,run,actions}=fixture();ctx.navigator={contacts:{select:async()=>[{name:['Имя из книги']}]}};ctx.tg={showConfirm:(message,fn)=>fn(true)};
 run("coachOpenTab('clients');openCoachClient('a000000000000001')");find(root,'Изменить имя').click();find(root,'Контакты телефона').click();await new Promise(r=>setImmediate(r));
 assert.ok(find(root,'Контакты Telegram'));assert.ok(all(root,n=>n.tag==='input').some(n=>n.value==='Имя из книги'));
 all(root,n=>n.tag==='form')[0].listeners.submit({preventDefault(){}});assert.equal(actions[0].op,'rename');assert.equal(actions[0].b.code,'a000000000000001');assert.equal(actions[0].b.name,'Имя из книги');
});

test('rename uses exact client code for both Telegram fallback routes',async()=>{
 const {root,ctx,run}=fixture(),links=[];ctx.tg={openTelegramLink:url=>links.push(url)};
 run("coachOpenTab('clients');openCoachClient('a000000000000001')");find(root,'Изменить имя').click();find(root,'Контакты телефона').click();find(root,'Контакты Telegram').click();
 assert.match(links[0],/start=gsport_phone_a000000000000001$/);assert.match(links[1],/start=gsport_client_a000000000000001$/);
});

test('card selector jumps directly, search normalizes names and avoids repaint of unchanged results',()=>{
 const {root,run}=fixture();run("model.clients[0].name='Семён Иванов';coachOpenTab('clients')");
 const jump=all(root,n=>n.attributes['aria-label']==='Выбрать клиента из карточек')[0];
 jump.value='b000000000000002';jump.listeners.change();assert.equal(run('coachDeckCode'),'b000000000000002');
 const search=all(root,n=>n.attributes['aria-label']==='Поиск клиента')[0];search.value='  ИВАНОВ   семен ';search.listeners.input();
 assert.equal(run('coachDeckCode'),'a000000000000001');const generation=run('coachPhotoGeneration');
 search.value='семён иванов';search.listeners.input();assert.equal(run('coachPhotoGeneration'),generation);
});
test('changed cached photo is returned in one authorized request and replaces the old image',async()=>{
 const {root,ctx,run}=fixture(),calls=[],responses=[];ctx.tg={initData:'signed'};
 ctx.appFetch=async(url,opt)=>{calls.push(JSON.parse(opt.body));return {ok:true,json:async()=>responses.shift()}};
 const old='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',fresh='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 responses.push({revision:old,photo:'/9j/2Q=='});
 run("model.clients[0].customPhoto=true;coachOpenTab('clients')");
 await new Promise(r=>setImmediate(r));
 const jump=all(root,n=>n.attributes['aria-label']==='Выбрать клиента из карточек')[0];
 jump.value='b000000000000002';jump.listeners.change();
 responses.push({revision:fresh,photo:'/9j/8Q=='});
 jump.value='a000000000000001';jump.listeners.change();
 await new Promise(r=>setImmediate(r));assert.equal(calls.length,2);assert.equal(calls[1].knownRevision,old);
 assert.equal(all(root,n=>n.tag==='img')[0].src,'data:image/jpeg;base64,/9j/8Q==');
});

test('finance month and current debt are separate, filters and direct edit preserve client and back navigation',()=>{
 const {root,run,ctx,actions}=fixture();
 run("model.summary.activeDebt=500;model.summary.archivedDebt=300;model.summary.debt=800;model.months=[{month:'2026-11',receipts:3000,charged:4000,visits:4,operations:[],operationCount:0},{month:'2026-12',receipts:1500,charged:2000,received:1600,correction:-100,visits:3,operationCount:1,operations:[{date:'2026-12-03',kind:'pack',units:4,price:2000,paid:1500,client:{name:'Борис',code:'b000000000000002'}}]}];coachOpenTab('finance')");
 assert.ok(has(root,'1500 ₽'));assert.ok(has(root,'800 ₽'));assert.ok(has(root,'Начислено 2000 ₽'));
 const month=all(root,n=>n.attributes['aria-label']==='Месяц финансов')[0];month.value='2026-11';month.listeners.change();
 assert.ok(has(root,'3000 ₽'));assert.ok(has(root,'800 ₽'));assert.equal(run('coachFinanceMonth'),'2026-11');
 assert.ok(has(root,'Финансовых операций за этот месяц нет.'));
 assert.equal(all(root,n=>n.className==='coach-finance-client').length,2);
 find(root,'Долги').click();assert.equal(all(root,n=>n.className==='coach-finance-client').length,1);
 const pay=find(root,'Записать оплату');pay.click();
 assert.equal(run('coachEditor.op'),'payment');assert.equal(run('coachEditor.base.code'),'b000000000000002');assert.equal(run('coachEditor.fields[0].max'),500);
 const form=all(root,n=>n.tag==='form')[0],paid=all(form,n=>n.tag==='input')[0];paid.value='250';ctx.window.confirm=()=>false;form.listeners.submit({preventDefault(){}});assert.equal(actions.length,0);
 ctx.window.confirm=()=>true;form.listeners.submit({preventDefault(){}});assert.equal(actions[0].op,'payment');assert.equal(actions[0].b.code,'b000000000000002');assert.equal(actions[0].b.paid,'250');
 find(root,'Отмена').click();find(root,'К финансам').click();assert.equal(run('coachTab'),'finance');assert.equal(run('coachFinanceMonth'),'2026-11');
 find(root,'Абонементы').click();assert.equal(all(root,n=>n.className==='coach-finance-client').length,1);
 const search=all(root,n=>n.attributes['aria-label']==='Поиск клиента в финансах')[0];search.value='Борис';search.listeners.input();assert.equal(all(root,n=>n.className==='coach-finance-client').length,0);
 search.value='Анна';search.listeners.input();find(root,'＋ Абонемент').click();assert.equal(run('coachEditor.op'),'pack');assert.equal(run('coachEditor.base.code'),'a000000000000001');assert.equal(actions.length,1);
});

test('individual tariff prefills editable package, custom amount/date/method and balance preview, confirmed only',()=>{
 const {root,run,ctx,actions}=fixture();run("model.clients[0].tariff={units:10,price:15000};openCoachClient(model.clients[0].code,'billing')");
 assert.ok(has(root,'10 зан. · 15000 ₽'));find(root,'Изменить тариф').click();assert.equal(run('coachEditor.op'),'tariff_set');assert.equal(actions.length,0);
 find(root,'Отмена').click();find(root,'＋ Добавить абонемент').click();
 const form=all(root,n=>n.tag==='form')[0],inputs=all(form,n=>n.tag==='input'),select=all(form,n=>n.tag==='select')[0];
 assert.equal(inputs[0].value,10);assert.equal(inputs[1].value,15000);assert.equal(inputs[2].value,0);assert.equal(inputs[3].type,'date');assert.equal(inputs[3].value,'2026-12-28');
 inputs[0].value='8';inputs[1].value='12000';inputs[2].value='8000';inputs[2].listeners.input();assert.ok(has(root,'4000 ₽'));
 inputs[3].value='2026-12-20';select.value='cash';let confirmText='';ctx.window.confirm=m=>{confirmText=m;return false};form.listeners.submit({preventDefault(){}});assert.equal(actions.length,0);assert.match(confirmText,/Наличные/);assert.match(confirmText,/2026-12-20/);
 ctx.window.confirm=()=>true;form.listeners.submit({preventDefault(){}});assert.equal(actions[0].op,'pack');assert.equal(actions[0].b.code,'a000000000000001');assert.equal(actions[0].b.paid,'8000');assert.equal(actions[0].b.date,'2026-12-20');assert.equal(actions[0].b.method,'cash');
 inputs[2].value='13000';form.listeners.submit({preventDefault(){}});assert.equal(actions.length,1);
 find(root,'Отмена').click();find(root,'Удалить тариф').click();assert.equal(actions[1].op,'tariff_clear');
});

test('running direction supports manual plan and result for only selected client',()=>{
 const {root,run,ctx,actions}=fixture();
 run("model.clients[0].runVersion='v1';model.clients[0].runWorkouts=[];openCoachClient(model.clients[0].code,'plans')");
 assert.ok(find(root,'Бег'));find(root,'Бег').click();assert.ok(has(root,'Беговых тренировок пока нет.'));
 find(root,'＋ Добавить беговую тренировку').click();
 const form=all(root,n=>n.tag==='form')[0],inputs=all(form,n=>n.tag==='input'),select=all(form,n=>n.tag==='select')[0];
 assert.equal(inputs[0].value,'2026-12-28');select.value='interval';inputs[1].value='7.5';inputs[2].value='40';inputs[3].value='5:20';
 all(form,n=>n.tag==='textarea')[0].value='Разминка, интервалы, заминка';
 ctx.window.confirm=()=>false;form.listeners.submit({preventDefault(){}});assert.equal(actions.length,0);
 ctx.window.confirm=()=>true;form.listeners.submit({preventDefault(){}});assert.equal(actions[0].op,'run_workout_save');
 assert.equal(actions[0].b.code,'a000000000000001');assert.equal(actions[0].b.expectedVersion,'v1');assert.equal(actions[0].b.km,'7.5');
 run("model.clients[0].runWorkouts=[{date:'2026-12-28',type:'interval',km:7.5,minutes:40,pace:'5:20',details:'Разминка'}];model.clients[0].runVersion='v2';coachEditor=null;renderCoach()");
 find(root,'Записать результат').click();const result=all(root,n=>n.tag==='form')[0],actual=all(result,n=>n.tag==='input');
 actual[0].value='7.25';actual[1].value='42';result.listeners.submit({preventDefault(){}});
 assert.equal(actions[1].op,'run_workout_result');assert.equal(actions[1].b.originalDate,'2026-12-28');assert.equal(actions[1].b.expectedVersion,'v2');assert.equal(actions[1].b.actualKm,'7.25');
});

function refreshFixture(){
 const {ctx,root,run}=fixture(),calls=[],waiting=[];
 ctx.tg={initData:'signed'};ctx.tab='coach';
 ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(resolve=>waiting.push(resolve))};
 run("coachDataSession='signed';coachDataAt=Date.now()");
 const reply=(i,coach,ok=true,status=200)=>waiting[i]({ok,status,json:async()=>ok?{coach}:{error:'Нет доступа'}});
 return {ctx,root,run,calls,waiting,reply};
}
test('coach revisits fresh snapshot without requests; stale snapshot refreshes silently once and unchanged content stays mounted',async()=>{
 const {ctx,root,run,calls,reply}=refreshFixture();
 await run('loadCoach()');await run('loadCoach()');assert.equal(calls.length,0);
 run('coachDataAt=Date.now()-21000');
 const pending=run('refreshCoachInBackground()'),firstNode=root.children[0];
 assert.equal(calls.length,1);assert.equal(run('coachBusy'),false);await run('refreshCoachInBackground()');assert.equal(calls.length,1);
 reply(0,{...structuredClone(ctx.model),now:Date.now()});
 await pending;assert.equal(root.children[0],firstNode);assert.equal(run('coachDataAt'),run('Date.now()'));
});
test('background response never replaces an open editor or a later mutation snapshot',async()=>{
 const {ctx,root,run,calls,reply}=refreshFixture();run('coachDataAt=0');
 let pending=run('refreshCoachInBackground()');
 run("coachOpenTab('clients');showEditor('Тест',[{key:'name',label:'Имя'}],'rename',{code:model.clients[0].code})");
 const before=root.children[0];const stale=structuredClone(ctx.model);stale.clients[0].units=99;
 reply(0,stale);await pending;assert.equal(root.children[0],before);assert.equal(run('coachData.clients[0].units'),1);
 run("coachEditor=null;coachOpenTab('today')");
 pending=run('refreshCoachInBackground()');assert.equal(calls.length,2);
 const save=run("coachRequest('coach_action',{op:'payment',confirm:true})");assert.equal(calls.length,3);
 const saved=structuredClone(ctx.model);saved.clients[0].paid=2000;reply(2,saved);assert.equal(await save,true);
 reply(1,stale);await pending;await new Promise(r=>setImmediate(r));assert.equal(run('coachData.clients[0].paid'),2000);assert.equal(run('coachData.clients[0].units'),1);
});
test('a revoked owner background response removes private records and never renders stale data',async()=>{
 const {ctx,root,run,reply}=refreshFixture();ctx.selectTab=()=>{};ctx.status=()=>{};run('coachDataAt=0');
 const pending=run('refreshCoachInBackground()');reply(0,null,false,403);await pending;
 assert.equal(run('data.isOwner'),false);assert.equal(run('coachData'),null);assert.equal(root.children.length,0);
});
test('rapid swipe back and forth shares one pending photo authorization and never paints unvalidated cache',async()=>{
 const {root,ctx,run}=fixture(),calls=[],waiting=[];ctx.tg={initData:'signed'};
 ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(resolve=>waiting.push(resolve))};
 run("model.clients[0].customPhoto=true;coachOpenTab('clients')");
 const result=(i,body)=>waiting[i]({ok:true,json:async()=>body});
 result(0,{revision:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',photo:'/9j/2Q=='});
 await new Promise(r=>setImmediate(r));
 const jump=all(root,n=>n.attributes['aria-label']==='Выбрать клиента из карточек')[0];
 const select=code=>{jump.value=code;jump.listeners.change()};
 select('b000000000000002');select('a000000000000001');select('b000000000000002');select('a000000000000001');
 assert.equal(calls.length,2);assert.equal(all(root,n=>n.tag==='img').length,0);
 result(1,{revision:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',unchanged:true});
 await new Promise(r=>setImmediate(r));assert.equal(all(root,n=>n.tag==='img').length,1);
});

test('a private thumbnail is revealed only after decoding and cannot appear on a different card',async()=>{
 const {root,ctx,run}=fixture(),network=[],decodes=[];
 ctx.tg={initData:'signed'};ctx.appFetch=async()=>new Promise(resolve=>network.push(resolve));
 const create=ctx.document.createElement;
 ctx.document.createElement=tag=>{const n=create(tag);if(tag==='img')n.decode=()=>new Promise(resolve=>decodes.push(resolve));return n};
 run("model.clients[0].customPhoto=true;coachOpenTab('clients')");
 network[0]({ok:true,json:async()=>({revision:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',photo:'/9j/2Q=='})});
 await new Promise(r=>setImmediate(r));assert.equal(decodes.length,1);assert.equal(all(root,n=>n.tag==='img').length,0);
 const jump=all(root,n=>n.attributes['aria-label']==='Выбрать клиента из карточек')[0];
 jump.value='b000000000000002';jump.listeners.change();decodes[0]();await new Promise(r=>setImmediate(r));assert.equal(all(root,n=>n.tag==='img').length,0);
 jump.value='a000000000000001';jump.listeners.change();
 network[1]({ok:true,json:async()=>({revision:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',unchanged:true})});
 await new Promise(r=>setImmediate(r));assert.equal(decodes.length,2);assert.equal(all(root,n=>n.tag==='img').length,0);
 decodes[1]();await new Promise(r=>setImmediate(r));assert.equal(all(root,n=>n.tag==='img').length,1);
});

test('swipe drag batches pointer updates per animation frame, and cancels a pending frame on completed swipe',()=>{
 const {root,ctx,run}=fixture(),frames=new Map();let serial=0;
 ctx.window.requestAnimationFrame=fn=>{frames.set(++serial,fn);return serial};ctx.window.cancelAnimationFrame=id=>frames.delete(id);
 run("coachOpenTab('clients')");
 const view=all(root,n=>n.className==='coach-player-viewport')[0],card=()=>all(root,n=>n.className==='coach-player-card')[0];
 const down=()=>view.listeners.pointerdown({pointerId:1,clientX:200,clientY:100,button:0,isPrimary:true});
 const move=x=>view.listeners.pointermove({pointerId:1,clientX:x,clientY:100});
 down();move(175);move(140);move(120);assert.equal(frames.size,1);
 const [id,fn]=[...frames][0];frames.delete(id);fn();assert.equal(parseFloat(card().style['--swipe-x']),-57.599999999999994);
 move(100);assert.equal(frames.size,1);view.listeners.pointerup({pointerId:1,clientX:90,clientY:100});
 assert.equal(frames.size,0);assert.equal(card().dataset.code,'b000000000000002');
});

test('receipt editor and delete are available directly in finance, use the exact receipt version and require confirmation',()=>{
 const {ctx,run,root,actions}=fixture();
 run("model.months=[{month:'2026-12',receipts:1500,charged:2000,visits:3,operationCount:1,operations:[{date:'2026-12-20',kind:'pack',units:5,price:2000,paid:1500,client:{name:'Борис',code:'b000000000000002'},receipt:{id:'p1',version:'v2',paid:1500,date:'2026-12-20',method:'cash',maxPaid:2000}}]}];coachOpenTab('finance')");
 find(root,'Редактировать').click();
 assert.equal(run('coachTab'),'finance');assert.equal(run('coachEditor.op'),'receipt_edit');assert.equal(run('coachEditor.base.target'),'p1');assert.equal(run('coachEditor.base.expectedVersion'),'v2');
 const form=all(root,n=>n.tag==='form')[0],inputs=all(form,n=>n.tag==='input'),method=all(form,n=>n.tag==='select')[0];
 assert.equal(inputs[0].value,1500);assert.equal(inputs[1].value,'2026-12-20');assert.equal(method.value,'cash');
 inputs[0].value='1200';method.value='sbp';ctx.window.confirm=()=>false;form.listeners.submit({preventDefault(){}});assert.equal(actions.length,0);
 ctx.window.confirm=()=>true;form.listeners.submit({preventDefault(){}});assert.equal(actions[0].op,'receipt_edit');assert.equal(actions[0].b.paid,'1200');assert.equal(actions[0].b.code,'b000000000000002');assert.equal(actions[0].b.method,'sbp');
 find(root,'Отмена').click();ctx.window.confirm=()=>false;find(root,'Удалить').click();assert.equal(actions.length,1);
 ctx.window.confirm=()=>true;find(root,'Удалить').click();assert.equal(actions[1].op,'receipt_delete');assert.equal(actions[1].b.target,'p1');assert.equal(actions[1].b.expectedVersion,'v2');
});

test('finance period controls change real graph values without a request and attention uses debt or ending subscription',()=>{
 const {ctx,root,run,actions}=fixture();
 run("model.clients.push({code:'c000000000000003',name:'Новый',units:0,debt:0,hasSubscription:false,history:[]});model.months=[{month:'2026-12',receipts:1900,charged:3000,visits:2,operations:[],series:[{start:'2026-12-01',end:'2026-12-07',receipts:1000},{start:'2026-12-08',end:'2026-12-14',receipts:900}]}];model.financePeriods={day:{start:'2026-12-28',end:'2026-12-28',receipts:600,charged:0,visits:1,received:900,correction:-300,methods:{cash:200,sbp:700,transfer:0,unspecified:0}},week:{start:'2026-12-22',end:'2026-12-28',receipts:900,charged:0,visits:2,days:[{date:'2026-12-27',receipts:300},{date:'2026-12-28',receipts:600}]}};coachOpenTab('finance')");
 assert.ok(has(root,'1900 ₽'));assert.equal(all(root,n=>n.className==='coach-finance-chart-col').length,2);assert.ok(has(root,'Требуют внимания'));
 assert.equal(all(root,n=>n.className==='coach-finance-client').length,2);assert.equal(has(root,'Новый'),false);
 find(root,'День').click();assert.equal(run('coachFinancePeriod'),'day');assert.ok(has(root,'600 ₽'));assert.equal(all(root,n=>n.className==='coach-finance-chart-col').length,5);
 assert.ok(all(root,n=>n.className==='coach-finance-chart-bar negative').some(n=>n.style['--bar-height']!=='0%'));
 find(root,'Корректировки · -300 ₽').click();assert.ok(has(root,'Корректировки · -300 ₽'));
 find(root,'Неделя').click();assert.equal(run('coachFinancePeriod'),'week');assert.ok(has(root,'900 ₽'));assert.equal(all(root,n=>n.className==='coach-finance-chart-col').length,2);
 find(root,'Месяц').click();assert.equal(run('coachFinancePeriod'),'month');assert.ok(has(root,'1900 ₽'));assert.equal(actions.length,0);
 find(root,'Абонементы').click();assert.equal(all(root,n=>n.className==='coach-finance-client').length,1);assert.equal(has(root,'Новый'),false);
 find(root,'Все').click();assert.ok(has(root,'Новый'));assert.ok(has(root,'Нет абонемента'));assert.equal(all(root,n=>n.className==='coach-finance-client').length,3);
});

test('schedule swipe actions and subscription dashboard use the selected client',()=>{
 const {root,run,actions}=scheduleFixture();
 const main=all(slotRow(root,'past'),n=>n.className==='coach-slot-main')[0];
 main.listeners.pointerdown({pointerType:'touch',pointerId:1,clientX:30,clientY:30});
 main.listeners.pointerup({pointerId:1,clientX:130,clientY:35});assert.equal(actions[0].op,'attend');assert.equal(actions[0].b.slot,'past');
 run("model.clients[0].subscription={status:'ending',capacity:5,version:'v'};coachOpenTab('subscriptions')");
 assert.ok(has(root,'Заканчиваются'));find(root,'Управлять').click();assert.equal(run('coachClient'),'a000000000000001');assert.ok(find(root,'Корректировать остаток'));find(root,'К абонементам').click();assert.equal(run('coachTab'),'subscriptions');
});


test('Today finance card uses current ledger totals, excludes clients without packs and opens exact filtered views read-only',()=>{
 const {root,run,actions,ctx}=fixture(),scrolled=[];
 ctx.document.getElementById=id=>id.startsWith('coach-finance-')?{scrollIntoView:()=>scrolled.push(id)}:null;
 run("model.summary.receipts=185000;model.summary.debt=800;model.summary.archivedDebt=300;model.clients[0].hasSubscription=true;model.clients.push({code:'c000000000000003',name:'Без пакета',units:0,debt:0,hasSubscription:false});model.months=[{month:'2026-11',receipts:3000,charged:3000,visits:1,operations:[]},{month:'2026-12',receipts:185000,charged:185000,visits:3,operations:[]}];coachFinanceMonth='2026-11';coachFinancePeriod='week';coachFinanceQuery='старый поиск';renderCoach()");
 let panel=all(root,n=>n.className==='coach-today-finance')[0];
 assert.ok(panel);assert.ok(has(panel,'185000 ₽'));assert.ok(has(panel,'800 ₽'));assert.ok(has(panel,'В долге 300 ₽ без активных карточек.'));
 assert.equal(run('coachTodayFinanceModel(model).renewalCount'),1);assert.equal(run('coachTodayFinanceModel(model).debtorCount'),1);
 all(panel,n=>n.attributes['aria-label']?.startsWith('Задолженность:'))[0].click();assert.equal(run('coachTab'),'finance');assert.equal(run('coachFinanceFilter'),'debt');assert.equal(run('coachFinanceMonth'),'2026-12');assert.equal(run('coachFinancePeriod'),'month');assert.equal(run('coachFinanceQuery'),'');
 assert.equal(all(root,n=>n.className==='coach-finance-client').length,1);
 run("coachOpenTab('today')");panel=all(root,n=>n.className==='coach-today-finance')[0];all(panel,n=>n.attributes['aria-label']?.startsWith('Заканчиваются абонементы:'))[0].click();
 assert.equal(run('coachFinanceFilter'),'renew');assert.equal(all(root,n=>n.className==='coach-finance-client').length,1);
 run("coachOpenTab('today')");panel=all(root,n=>n.className==='coach-today-finance')[0];all(panel,n=>n.attributes['aria-label']?.startsWith('Открыть поступления за месяц:'))[0].click();assert.equal(run('coachFinanceMonth'),'2026-12');assert.equal(run('coachTab'),'finance');
 run("coachOpenTab('today')");find(root,'Управление абонементами').click();assert.equal(run('coachTab'),'subscriptions');
 assert.deepEqual(scrolled,['coach-finance-accounts','coach-finance-accounts','coach-finance-operations']);assert.equal(actions.length,0);
});
test('Today finance card distinguishes missing sums from zero amounts',()=>{
 const {root,run}=fixture();run("delete model.summary.receipts;delete model.summary.debt;renderCoach()");
 const panel=all(root,n=>n.className==='coach-today-finance')[0];assert.equal(all(panel,n=>n.textContent==='—').length,2);
 run("model.summary.receipts=0;model.summary.debt=0;renderCoach()");assert.equal(all(all(root,n=>n.className==='coach-today-finance')[0],n=>n.textContent==='0 ₽').length,2);
});

test('weekly plan day selection, move and explicit assignment target the selected client',async()=>{
 const {root,ctx,run,actions}=fixture();
 ctx.tg={initData:'signed'};
 run("model.clients[0].coachWeeks=[];model.clients[0].emptyWeekVersion='empty';model.clients[0].runVersion='runs';model.clients[0].trainingPlanVersion='s';model.clients[0].hyroxPlan.id='h';openCoachClient(model.clients[0].code,'plans')");
 run("coachRequest=async (a,b)=>{capture(a,b);return true}");
 find(root,'Недельный план').click();assert.equal(run('coachEditor.op'),'weekplan');assert.equal(all(root,n=>n.className==='cw-day').length,7);
 const select=all(root,n=>n.attributes['aria-label']==='Тренировка 28.12')[0];select.value='strength:0';select.listeners.change();assert.equal(run('coachEditor.days[0].kind'),'strength');
 const move=all(root,n=>n.attributes['aria-label']==='Перенести день 28.12')[0];move.value='2';move.listeners.change();assert.equal(run('coachEditor.days[2].kind'),'strength');
 find(root,'Назначить программу').click();await new Promise(r=>setImmediate(r));assert.equal(actions[0].b.op,'week_plan_save');assert.equal(actions[0].b.code,'a000000000000001');assert.equal(actions[0].b.days[2].kind,'strength');
});

test('live trainer session uses selected client, saves only marked actual sets, and never automatically changes attendance',async()=>{
 const {root,ctx,run,actions}=fixture(),calls=[];
 ctx.tg={initData:'signed'};ctx.appFetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return {ok:true,json:async()=>({saved:true,id:b.id})}};
 run("model.clients[0].journalGrant='grant';model.clients[0].trainingPlan.days[0].exercises=[{name:'Присед',sets:3,reps:10,weight:40}];openCoachClient(model.clients[0].code)");
 find(root,'Провести тренировку').click();find(root,'Начать тренировку').click();
 assert.equal(run('coachEditor.rows[0].sets.every(x=>!x.done)'),true);
 const weight=all(root,n=>n.attributes['aria-label']==='Вес · подход 1')[0];weight.value='45';weight.listeners.input();
 find(root,'Подход 1 · отметить').click();find(root,'Завершить тренировку').click();await new Promise(r=>setImmediate(r));
 assert.equal(calls.length,1);assert.equal(calls[0].action,'coach_journal_save');assert.equal(calls[0].code,'a000000000000001');assert.equal(calls[0].grant,'grant');assert.deepEqual(calls[0].exercises,[{name:'Присед',sets:[{weight:45,reps:10}]}]);assert.equal(actions.length,0);assert.ok(has(root,'✓ Тренировка сохранена'));
});
test('live trainer draft cannot start without grant and failed save retries same immutable payload',async()=>{
 const {root,ctx,run}=fixture(),calls=[];
 ctx.tg={initData:'signed'};ctx.appFetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push(b);if(calls.length===1)throw Error('Сеть');return {ok:true,json:async()=>({saved:true,id:b.id})}};
 run("openCoachClient(model.clients[0].code)");find(root,'Провести тренировку').click();assert.ok(has(root,'Нужно разрешение клиента'));assert.equal(find(root,'Начать тренировку'),undefined);
 run("model.clients[0].journalGrant='grant';model.clients[0].trainingPlan.days[0].exercises=[{name:'Присед',sets:2,reps:8,weight:40}];coachLiveOpen(model.clients[0])");
 find(root,'Начать тренировку').click();find(root,'✓ Завершить упражнение').click();find(root,'Завершить тренировку').click();await new Promise(r=>setImmediate(r));
 find(root,'Проверить сохранение').click();await new Promise(r=>setImmediate(r));assert.deepEqual(calls[0],calls[1]);assert.equal(calls[0].exercises[0].sets.length,2);assert.ok(has(root,'✓ Тренировка сохранена'));
});

function liveStorageFixture(){
 const f=fixture(),disk=new Map();f.ctx.tg={initData:'signed'};f.ctx.navigator={onLine:true};
 f.ctx.localStorage={getItem:k=>disk.get(k)??null,setItem:(k,v)=>disk.set(k,v),removeItem:k=>disk.delete(k)};
 f.run("data.runKey='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';coachDataSession='signed';coachDataAt=Date.now();model.clients[0].journalGrant='grant-a';model.clients[1].journalGrant='grant-b';model.clients[0].trainingPlan.days[0].exercises=[{name:'Присед',sets:2,reps:8,weight:40}];openCoachClient(model.clients[0].code)");
 return {...f,disk};
}
test('live draft persists every edit and survives closing; owner and client scope prevent cross-restoration',()=>{
 const {root,ctx,run,disk}=liveStorageFixture();
 find(root,'Провести тренировку').click();find(root,'Начать тренировку').click();
 const id=run('coachEditor.id'),weight=all(root,n=>n.attributes['aria-label']==='Вес · подход 1')[0];weight.value='47.5';weight.listeners.input();
 find(root,'Подход 1 · отметить').click();
 assert.equal(disk.size,1);assert.equal(JSON.parse([...disk.values()][0]).rows[0].sets[0].weight,'47.5');
 find(root,'Сохранить и к клиентам').click();run("openCoachClient(model.clients[1].code)");assert.ok(find(root,'Провести тренировку'));
 run("openCoachClient(model.clients[0].code)");find(root,'Продолжить тренировку').click();assert.equal(run('coachEditor.id'),id);assert.equal(run('coachEditor.rows[0].sets[0].done'),true);
 run("coachEditor=null;data.runKey='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';renderCoach()");assert.ok(find(root,'Провести тренировку'));
 run("data.runKey='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';model.clients[0].journalGrant='new-grant';renderCoach()");assert.ok(find(root,'Провести тренировку'));assert.equal(disk.size,0);
});
test('offline confirmed live session queues immutable payload; reconnect syncs once and clears draft without attendance',async()=>{
 const {root,ctx,run,disk,actions}=liveStorageFixture(),calls=[];
 ctx.navigator.onLine=false;ctx.appFetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return {ok:true,json:async()=>({saved:true,id:b.id})}};
 find(root,'Провести тренировку').click();find(root,'Начать тренировку').click();find(root,'✓ Завершить упражнение').click();find(root,'Завершить тренировку').click();await new Promise(r=>setImmediate(r));
 assert.equal(calls.length,0);const pending=JSON.parse([...disk.values()][0]).pending;assert.ok(pending.confirm);
 find(root,'Сохранить и к клиентам').click();run("coachOpenTab('today')");assert.ok(has(root,'Незавершённые тренировки'));
 ctx.navigator.onLine=true;await Promise.all([run('coachLiveSyncPending()'),run('coachLiveSyncPending()')]);
 assert.equal(calls.length,1);assert.deepEqual(calls[0],{initData:'signed',action:'coach_journal_save',...pending});assert.equal(disk.size,0);assert.equal(actions.length,0);
});
test('queued live session cannot sync after grant change or signed-account change',async()=>{
 const {root,ctx,run,disk}=liveStorageFixture();ctx.navigator.onLine=false;
 let calls=0;ctx.appFetch=async()=>{calls++;throw Error('unexpected')};
 find(root,'Провести тренировку').click();find(root,'Начать тренировку').click();find(root,'✓ Завершить упражнение').click();find(root,'Завершить тренировку').click();await new Promise(r=>setImmediate(r));
 find(root,'Сохранить и к клиентам').click();ctx.navigator.onLine=true;ctx.tg.initData='different';
 await run('coachLiveSyncPending()');assert.equal(calls,0);assert.equal(disk.size,1);
 ctx.tg.initData='signed';run("model.clients[0].journalGrant=null");await run('coachLiveSyncPending()');assert.equal(calls,0);assert.equal(disk.size,0);
});

test('monthly records use older history as baseline and do not count first result or future training',()=>{
 const {run}=fixture();
 const m=JSON.parse(run(`JSON.stringify(coachProgressOverviewModel(null,[
 {date:'2026-11-02',exercises:[{name:'Жим',sets:[{weight:40,reps:10}]},{name:'Тяга',sets:[{weight:70,reps:5}]}]},
 {date:'2026-12-01',exercises:[{name:'жим',sets:[{weight:45,reps:8}]},{name:'Тяга',sets:[{weight:65,reps:5}]},{name:'Присед',sets:[{weight:50,reps:10}]}]},
 {date:'2026-12-15',exercises:[{name:'Жим',sets:[{weight:42,reps:8}]}]},
 {date:'2026-12-29',exercises:[{name:'Жим',sets:[{weight:100,reps:5}]}]}
 ],'2026-12-28'))`));
 assert.equal(m.count,2);assert.equal(m.newRecords,1);
 assert.equal(m.records.find(r=>r.name.toLowerCase()==='жим').value,45);
 assert.equal(m.series.find(r=>r.name.toLowerCase()==='жим').points.at(-1).value,42);
 assert.equal(m.records.find(r=>r.name==='Тяга').newInPeriod,false);
 assert.equal(m.records.find(r=>r.name==='Присед').newInPeriod,false);
});
test('session comparison keeps same-date workouts separate, merges same exercise and compares only actual common sets',()=>{
 const {run,ctx}=fixture();
 ctx.resolveExercise=n=>/жим/i.test(n)?{id:'bench',name:'Жим штанги'}:null;
 const result=JSON.parse(run(`JSON.stringify((()=>{
 const rows=cpSavedSessions([
 {date:'2026-12-20',exercises:[{name:'Жим',sets:[{weight:40,reps:10},{weight:45,reps:5}]},{name:'жим лёжа',sets:[{weight:45,reps:6}]},{name:'Присед',sets:[{weight:60,reps:5}]},{name:'Планка',sets:[{weight:0,reps:5}]}]},
 {date:'2026-12-20',exercises:[{name:'Жим лёжа',sets:[{weight:50,reps:4}]},{name:'Тяга',sets:[{weight:70,reps:5}]},{name:'Планка',sets:[{weight:0,reps:6}]}]},
 {date:'2026-12-29',exercises:[]}
 ],'2026-12-28');return {labels:rows.map(x=>x.label),comparison:cpSessionComparison(rows[0],rows[1])}
 })())`));
 assert.deepEqual(result.labels,['20.12.2026 · №1','20.12.2026 · №2']);
 assert.equal(result.comparison.length,2);const j=result.comparison[0];
 assert.equal(j.name,'Жим штанги');assert.equal(j.before.weight,45);assert.equal(j.before.bestReps,6);assert.equal(j.before.sets,3);assert.equal(j.before.reps,21);assert.equal(j.after.weight,50);assert.equal(j.delta,5);assert.equal(result.comparison[1].delta,0);
});
test('coach weight cards change graph and comparison uses already authorized data without extra requests',async()=>{
 const {root,run,ctx,actions}=fixture(),calls=[];
 const diary=[{date:'2026-12-11',exercises:[{name:'Жим',sets:[{weight:40,reps:8}]},{name:'Тяга',sets:[{weight:60,reps:8}]}]},{date:'2026-12-20',exercises:[{name:'Жим',sets:[{weight:45,reps:6}]},{name:'Тяга',sets:[{weight:70,reps:8}]}]}];
 ctx.tg={initData:'signed'};ctx.appFetch=async(_,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return {ok:true,json:async()=>b.mode==='attendance'?{visits:[],slots:[]}:{sessions:diary}}};
 run("model.clients[0].strengthShared=true;openCoachClient(model.clients[0].code,'progress')");
 await new Promise(r=>setImmediate(r));
 const metrics=all(root,n=>n.className==='cp-metric');assert.equal(metrics[0].children[1].textContent,'2');assert.equal(metrics[1].children[1].textContent,'2');
 const row=all(root,n=>n.className==='cp-weight-row').find(n=>n.children[0].children[0].textContent==='Тяга');row.click();
 assert.equal(all(root,n=>n.className==='cp-last')[0].textContent,'70 кг');assert.equal(row.children[1].textContent,'+10 кг');
 find(root,'Сравнение тренировок').click();assert.equal(all(root,n=>n.className==='cp-compare-row').length,2);
 const first=all(root,n=>n.attributes['aria-label']==='Первая тренировка')[0];first.value='1';first.listeners.change();assert.ok(has(root,'Выбери две разные тренировки.'));
 assert.equal(calls.length,2);assert.equal(actions.length,0);
});
test('no weight consent never displays a comparison or invented zero records',async()=>{
 const {root,run,ctx}=fixture(),calls=[];
 ctx.tg={initData:'signed'};ctx.appFetch=async(_,opts)=>{calls.push(JSON.parse(opts.body));return {ok:true,json:async()=>({visits:[],slots:[]})}};
 run("openCoachClient(model.clients[0].code,'progress')");await new Promise(r=>setImmediate(r));
 assert.equal(calls.length,1);assert.equal(find(root,'Сравнение тренировок'),undefined);assert.equal(all(root,n=>n.className==='cp-metric')[1].children[1].textContent,'—');
});

test('weekly plan/fact counts each assigned direction separately, excludes rest and never merges unrelated strength workouts',()=>{
 const {run}=fixture();
 const m=JSON.parse(run(`JSON.stringify((()=>{
 const c=model.clients[0];c.trainingPlan.days[0].exercises=[{name:'Присед',sets:2},{name:'Жим',sets:1}];c.hyroxPlan.id='h';
 c.coachWeeks=[{start:'2026-12-28',entries:[{kind:'strength',day:0,title:'Ноги'},{kind:'strength',day:0,title:'Ноги'},{kind:'hyrox',day:0,title:'Бег'},{kind:'rest'},null,null,null]}];
 c.runWorkouts=[{date:'2026-12-29',type:'easy',km:8,result:{km:6,minutes:40}},{date:'2027-01-01',type:'tempo',km:5},{date:'2027-01-02',type:'rest'}];
 const ex=(name,count)=>({name,sets:Array.from({length:count},()=>({weight:40,reps:8}))});
 return cwWeekFactModel(c,'2026-12-28','2026-12-30',{strength:{state:'ready',sessions:[
 {date:'2026-12-28',exercises:[ex('Присед',2),ex('Жим',1)]},
 {date:'2026-12-29',exercises:[ex('Присед',2)]},{date:'2026-12-29',exercises:[ex('Жим',1)]}]},
 hyrox:{state:'ready',planId:'h',planResults:[],completedDates:['2026-12-30']}})
 })())`));
 assert.equal(m.total,5);assert.equal(m.done,1);assert.equal(m.percent,20);
 assert.equal(m.rows[0].items[0].state,'done');assert.equal(m.rows[0].items[0].exercises.length,2);
 assert.deepEqual(m.rows[1].items.map(x=>x.state),['partial','partial']);
 assert.equal(m.rows[2].items[0].state,'other');assert.equal(m.rows[3].rest,true);assert.equal(m.rows[4].items[0].state,'planned');assert.equal(m.rows[5].rest,true);
});
test('weekly plan/fact distinguishes unavailable permission, changed HYROX revision, partial and completed result',()=>{
 const {run}=fixture();
 const m=JSON.parse(run(`JSON.stringify((()=>{
 const c=model.clients[0];c.hyroxPlan.id='h';c.coachWeeks=[{start:'2026-12-28',entries:[{kind:'strength',day:0,title:'Ноги'},{kind:'hyrox',day:0,title:'Бег'}, {kind:'hyrox',day:0,title:'Бег'},null,null,null,null]}];
 const h={state:'ready',planId:'h',planResults:[{date:'2026-12-29',day:0,completion:'partial',seconds:60},{date:'2026-12-30',day:0,completion:'complete',seconds:90}]};
 const valid=cwWeekFactModel(c,'2026-12-28','2026-12-30',{strength:{state:'locked'},hyrox:h});
 const changed=cwWeekFactModel(c,'2026-12-28','2026-12-30',{strength:{state:'error'},hyrox:{...h,planId:'old'}});
 return {valid,changed}
 })())`));
 assert.equal(m.valid.done,1);assert.equal(m.valid.unknown,1);assert.equal(m.valid.percent,33);
 assert.deepEqual(m.valid.rows.slice(0,3).map(x=>x.items[0].state),['locked','partial','done']);
 assert.equal(m.changed.done,0);assert.equal(m.changed.unknown,3);
});
test('plan/fact loads only selected authorized client and ignores late replies after switching clients',async()=>{
 const {ctx,root,run,actions}=fixture(),calls=[],pending=[];
 ctx.tg={initData:'signed'};ctx.appFetch=async(_,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return new Promise(resolve=>pending.push(resolve))};
 run("model.clients[0].strengthShared=true;model.clients[0].coachWeeks=[{start:'2026-12-28',entries:[{kind:'strength',day:0,title:'Ноги'}]}];openCoachClient(model.clients[0].code)");
 find(root,'План / факт недели').click();assert.equal(calls.length,1);assert.equal(calls[0].code,'a000000000000001');
 run("openCoachClient(model.clients[1].code,'weekfact')");
 pending[0]({ok:true,json:async()=>({sessions:[{date:'2026-12-28',exercises:[{name:'Присед',sets:[{weight:99,reps:10}]}]}]})});
 await new Promise(r=>setImmediate(r));assert.ok(has(root,'Нет назначенных тренировок'));assert.equal(has(root,'99 кг × 10'),false);
 assert.equal(actions.length,0);
 find(root,'Редактировать программу').click();assert.equal(run('coachEditor.op'),'weekplan');assert.equal(run('coachEditor.start'),'2026-12-28');
});
test('plan/fact checks only needed permitted directions and avoids a write when changing week',async()=>{
 const {ctx,root,run,actions}=fixture(),calls=[];
 ctx.tg={initData:'signed'};ctx.appFetch=async(_,opts)=>{calls.push(JSON.parse(opts.body));return {ok:true,json:async()=>({sessions:[]})}};
 run("model.clients[0].trainingPlan.days[0].exercises=[{name:'Присед',sets:2}];model.clients[0].coachWeeks=[{start:'2026-12-28',entries:[{kind:'strength',day:0,title:'Ноги'}]}];openCoachClient(model.clients[0].code,'weekfact')");
 assert.ok(has(root,'Нет доступа'));assert.equal(calls.length,0);
 find(root,'Проверить данные').click();await new Promise(r=>setImmediate(r));assert.equal(calls.length,1);assert.equal(calls[0].action,'coach_strength_progress');
 assert.ok(has(root,'Нет записи'));find(root,'Следующая неделя').click();assert.ok(has(root,'Нет назначенных тренировок'));assert.equal(calls.length,1);assert.equal(actions.length,0);
});

test('weekly client message previews editable comment and requires explicit confirmation for exact client/week/revision',async()=>{
 const {ctx,root,run,actions}=fixture(),calls=[];ctx.tg={initData:'signed'};
 ctx.appFetch=async(_,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return {ok:true,json:async()=>b.action==='coach_weekly_report'?{start:'2026-12-28',end:'2027-01-03',visits:1,booking:{},strength:null}:b.mode==='preview'?{text:'GSPORT. '+b.comment,revision:'rev-'+b.comment,recipient:'Анна',report:{plan:{total:4,done:2,unknown:0},running:{count:1,km:5},records:1}}:{status:'sent',message:'Отчёт отправлен клиенту.'}}};
 run("openCoachClient(model.clients[0].code,'report')");await new Promise(r=>setImmediate(r));
 const comment=all(root,n=>n.attributes['aria-label']==='Комментарий к отчёту')[0];comment.value='Молодец';comment.listeners.input();
 find(root,'Предпросмотр сообщения').click();await new Promise(r=>setImmediate(r));assert.ok(has(root,'GSPORT. Молодец'));
 comment.value='Хорошая работа';comment.listeners.input();assert.equal(find(root,'Отправить клиенту').hidden,true);
 find(root,'Предпросмотр сообщения').click();await new Promise(r=>setImmediate(r));ctx.window.confirm=()=>false;find(root,'Отправить клиенту').click();assert.equal(calls.filter(x=>x.mode==='send').length,0);
 ctx.window.confirm=()=>true;find(root,'Отправить клиенту').click();await new Promise(r=>setImmediate(r));assert.ok(has(root,'Отчёт отправлен клиенту.'));
 const b=calls.find(x=>x.mode==='send');assert.equal(b.code,'a000000000000001');assert.equal(b.period,'current');assert.equal(b.revision,'rev-Хорошая работа');assert.equal(b.comment,'Хорошая работа');assert.equal(b.confirm,true);assert.equal(actions.length,0);
});

test('unchanged cabinet revision refresh updates its timestamp without rebuilding the screen',async()=>{
 const {ctx,root,run,calls,waiting}=refreshFixture(),revision='a'.repeat(64);
 ctx.model.revision=revision;
 run('coachDataAt=0');
 const first=root.children[0],pending=run('refreshCoachInBackground()'),now=run('Date.now()')+1000;
 assert.equal(calls[0].knownRevision,revision);
 waiting[0]({ok:true,json:async()=>({unchanged:true,revision,now})});
 await pending;
 assert.equal(root.children[0],first);assert.equal(run('coachData.now'),now);
 assert.equal(run('coachDataAt'),run('Date.now()'));
});

test('fast client jumps cancel obsolete photo requests, retain two nearest jobs and never cache late replies',async()=>{
 const {ctx,root,run}=fixture(),calls=[];
 ctx.tg={initData:'signed'};ctx.AbortController=AbortController;
 ctx.appFetch=(url,opts)=>new Promise(resolve=>calls.push({body:JSON.parse(opts.body),signal:opts.signal,resolve}));
 run("model.clients.forEach(c=>c.photoShared=true);model.clients.push({...model.clients[0],code:'c000000000000003',name:'Вера'},{...model.clients[0],code:'d000000000000004',name:'Глеб'});coachOpenTab('clients')");
 assert.equal(calls.length,2);
 const jump=all(root,n=>n.attributes['aria-label']==='Выбрать клиента из карточек')[0];
 jump.value='d000000000000004';jump.listeners.change();
 assert.equal(calls.length,4);assert.equal(calls[0].signal.aborted,true);assert.equal(calls[1].signal.aborted,true);assert.equal(run('coachPhotoPending.size'),2);
 const respond=i=>calls[i].resolve({ok:true,json:async()=>({revision:'telegram',photo:'/9j/2Q=='})});
 respond(0);respond(1);await new Promise(r=>setImmediate(r));
 assert.equal(run('coachPhotoCache.size'),0);assert.equal(all(root,n=>n.tag==='img').length,0);
 respond(2);await new Promise(r=>setImmediate(r));assert.equal(all(root,n=>n.tag==='img').length,1);
 run("coachOpenTab('today')");assert.equal(calls[3].signal.aborted,true);assert.equal(run('coachPhotoPending.size'),0);
 respond(3);await new Promise(r=>setImmediate(r));assert.equal(run('coachPhotoCache.size'),0);
});

test('coach AI retry trackers survive screen recreation, ignore late responses and isolate signed sessions',()=>{
 const {ctx,run}=fixture();ctx.tg={initData:'signed'};
 vm.runInContext(readFileSync(new URL('../public/app/network.js',import.meta.url),'utf8'),ctx);
 for(const scope of ['week:a:2026-12-28','template','refine:a','insights:a']){
  ctx.scope=scope;
  const id=run("coachAITracker(scope).prepare({goal:'Общая форма'}).requestId");
  ctx.req=id;
  run("coachAITracker(scope).received(503,'',req)");
  assert.equal(run("coachAITracker(scope).prepare({goal:'Общая форма'}).requestId"),id);
  const next=run("coachAITracker(scope).prepare({goal:'Сила'}).requestId");assert.notEqual(next,id);
  run("coachAITracker(scope).received(200,'',req)");
  assert.equal(run("coachAITracker(scope).prepare({goal:'Сила'}).requestId"),next);
 }
 const old=run("coachAITracker('template').prepare({goal:'Сила'}).requestId");
 ctx.tg.initData='other';assert.notEqual(run("coachAITracker('template').prepare({goal:'Сила'}).requestId"),old);
 assert.equal(run('coachAITrackers.size'),1);
 run('clearCoach()');assert.equal(run('coachAITrackers.size'),0);
});

test('trainer live clock stops on hidden page and leaving editor, catches up accurately without creating a second timer',()=>{
 const {ctx,run,root}=liveStorageFixture(),timers=new Map(),events={},page={};let serial=0,now=Date.parse('2026-12-28T04:00:00Z');
 ctx.Date=class extends Date{static now(){return now}};ctx.document.hidden=false;ctx.tab='coach';
 const lifecycle=vm.createContext({document:{addEventListener(){}},window:{},Date});vm.runInContext(readFileSync(new URL('../public/app/interaction.js',import.meta.url),'utf8'),lifecycle);
 ctx.gsTickers=lifecycle.createGsTickers({doc:{get hidden(){return ctx.document.hidden},addEventListener:(k,f)=>events[k]=f},win:{addEventListener:(k,f)=>page[k]=f},schedule:(fn,ms)=>{assert.equal(ms,1000);timers.set(++serial,fn);return serial},cancel:id=>timers.delete(id)});
 find(root,'Провести тренировку').click();find(root,'Начать тренировку').click();assert.equal(timers.size,1);
 const time=()=>all(root,n=>n.className==='cl-time')[0]?.textContent;assert.equal(time(),'0:00');
 now+=10000;ctx.document.hidden=true;events.visibilitychange();assert.equal(timers.size,0);assert.equal(time(),'0:00');
 now+=60000;ctx.document.hidden=false;events.visibilitychange();assert.equal(time(),'1:10');assert.equal(timers.size,1);
 run('renderCoach()');assert.equal(timers.size,1);assert.equal(time(),'1:10');
 run('leaveCoachProgress()');assert.equal(timers.size,0);now+=5000;run('renderCoach()');assert.equal(time(),'1:15');assert.equal(timers.size,1);
 run("coachOpenTab('today')");assert.equal(timers.size,0);
});

test('attendance read is reused briefly per client, never reused across account, expiry or invalidation',async()=>{
 const {ctx,run}=fixture(),calls=[];ctx.tg={initData:'signed'};ctx.tab='coach';
 const base=ctx.Date.now();let now=base;ctx.Date=class extends Date{static now(){return now}};
 ctx.appFetch=async(_,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return {ok:true,json:async()=>({visits:[{date:b.code.startsWith('a')?'2026-12-28':'2026-12-27'}],slots:[],slotHistoryFrom:'2026-11-29'})}};
 run("coachDataSession='signed';coachDataAt=Date.now();coachOpenTab('clients')");
 const a=()=>run("coachAttendanceRead(model.clients[0].code)"),b=()=>run("coachAttendanceRead(model.clients[1].code)");
 assert.equal((await a()).visits[0].date,'2026-12-28');assert.equal((await b()).visits[0].date,'2026-12-27');await a();assert.equal(calls.length,2);
 now+=15001;await a();assert.equal(calls.length,3);
 await run("coachAttendanceRead(model.clients[0].code,true)");assert.equal(calls.length,4);
 run('clearCoachHistoryReads()');await a();assert.equal(calls.length,5);
 ctx.tg.initData='other';await assert.rejects(a(),/Карточка недоступна/);assert.equal(calls.length,5);
 run("coachDataSession='other'");await a();assert.equal(calls.length,6);assert.equal(calls[5].initData,'other');
 run('leaveCoachProgress()');assert.equal(run('coachAttendanceCache.size'),0);
});
test('attendance coalesces in-flight reads for one code and rejects a result invalidated by mutation',async()=>{
 const {ctx,run}=fixture(),calls=[],waiting=[];ctx.tg={initData:'signed'};ctx.tab='coach';
 run("coachDataSession='signed'");
 ctx.appFetch=async(_,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(resolve=>waiting.push(resolve))};
 const a=()=>run("coachAttendanceRead(model.clients[0].code)");
 const one=a(),two=a();assert.equal(calls.length,1);assert.equal(one,two);
 run('clearCoachHistoryReads()');const three=a();assert.equal(calls.length,2);
 const response={ok:true,json:async()=>({visits:[],slots:[]})};
 waiting[0](response);await assert.rejects(one,/Карточка изменилась/);assert.equal(run('coachAttendanceCache.size'),0);
 waiting[1](response);await three;assert.equal(run('coachAttendanceCache.size'),1);
});
test('strength progress rechecks server before using revision, clears on denial and never carries revision to a different client',async()=>{
 const {ctx,run,root}=fixture(),calls=[],drawn=[],waiting=[];ctx.tg={initData:'signed'};ctx.tab='coach';
 const revision='a'.repeat(64),sessions=[{date:'2026-12-28',exercises:[{name:'Жим',sets:[{weight:60,reps:8}]}]}];
 ctx.renderStrengthProgress=(root,s)=>drawn.push(s);
 ctx.appFetch=async(_,opts)=>{const b=JSON.parse(opts.body);calls.push(b);if(b.mode==='attendance')return {ok:true,json:async()=>({visits:[],slots:[]})};return new Promise(resolve=>waiting.push(resolve))};
 run("coachDataSession='signed';model.clients[0].strengthShared=true;model.clients[1].strengthShared=true;openCoachClient(model.clients[0].code,'progress')");
 waiting[0]({ok:true,json:async()=>({revision,sessions})});await new Promise(r=>setImmediate(r));
 find(root,'Strength').click();assert.equal(calls.at(-1).knownRevision,revision);assert.equal(drawn.length,0);
 waiting[1]({ok:true,json:async()=>({unchanged:true,revision})});await new Promise(r=>setImmediate(r));assert.equal(drawn.length,1);
 find(root,'Strength').click();waiting[2]({ok:false,status:403,json:async()=>({error:'Доступ закрыт'})});await new Promise(r=>setImmediate(r));
 assert.equal(drawn.length,1);assert.ok(has(root,'Доступ закрыт'));
 find(root,'Повторить').click();assert.equal(calls.at(-1).knownRevision,undefined);waiting[3]({ok:true,json:async()=>({revision,sessions})});await new Promise(r=>setImmediate(r));
 run("openCoachClient(model.clients[1].code,'progress')");assert.equal(calls.at(-1).code,'b000000000000002');assert.equal(calls.at(-1).knownRevision,undefined);waiting[4]({ok:true,json:async()=>({revision:'b'.repeat(64),sessions:[]})});await new Promise(r=>setImmediate(r));
});
test('unchanged photo bytes survive unrelated owner snapshot but new authorization is required and revoked photos are purged',async()=>{
 const {ctx,run,root}=fixture(),calls=[],waiting=[];ctx.tg={initData:'signed'};ctx.tab='coach';
 ctx.appFetch=async(_,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(resolve=>waiting.push(resolve))};
 run("coachDataSession='signed';coachDataAt=Date.now();model.clients[0].customPhoto=true;coachOpenTab('clients')");
 const rev='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 waiting[0]({ok:true,json:async()=>({revision:rev,photo:'/9j/2Q=='})});await new Promise(r=>setImmediate(r));
 assert.equal(run('coachPhotoCache.size'),1);
 run("acceptCoachSnapshot({coach:{...model,summary:{...model.summary,receipts:100}}},'signed');renderCoach()");
 assert.equal(calls.at(-1).knownRevision,rev);assert.equal(all(root,n=>n.tag==='img').length,0);
 waiting[1]({ok:true,json:async()=>({revision:rev,unchanged:true})});await new Promise(r=>setImmediate(r));assert.equal(all(root,n=>n.tag==='img').length,1);
 run("acceptCoachSnapshot({coach:{...model,clients:model.clients.map(c=>({...c,customPhoto:false}))}},'signed');renderCoach()");
 assert.equal(run('coachPhotoCache.size'),0);assert.equal(all(root,n=>n.tag==='img').length,0);
});
test('returning from hidden screen reauthorizes the selected progress mode without reusing weights',async()=>{
 const {ctx,run,root}=fixture(),calls=[],drawn=[];
 ctx.tg={initData:'signed'};ctx.tab='coach';ctx.renderStrengthProgress=(r,s)=>drawn.push(s);
 ctx.appFetch=async(_,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return {ok:true,json:async()=>b.mode==='attendance'?{visits:[],slots:[]}:{revision:'a'.repeat(64),sessions:[]}}};
 run("coachDataSession='signed';model.clients[0].strengthShared=true;openCoachClient(model.clients[0].code,'progress')");await new Promise(r=>setImmediate(r));
 find(root,'Strength').click();await new Promise(r=>setImmediate(r));assert.equal(drawn.length,1);assert.equal(calls.at(-1).knownRevision,'a'.repeat(64));
 ctx.document.hidden=true;run('clearCoachHistoryReads();coachProgressLifecycle.suspend()');
 assert.ok(has(root,'Обновим при возвращении…'));
 ctx.document.hidden=false;run('coachProgressLifecycle.resume()');await new Promise(r=>setImmediate(r));assert.equal(calls.at(-1).action,'coach_strength_progress');assert.equal(calls.at(-1).knownRevision,undefined);assert.equal(drawn.length,2);
});
