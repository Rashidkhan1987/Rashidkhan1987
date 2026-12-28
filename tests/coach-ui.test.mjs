import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
const src=readFileSync(new URL('../public/app/coach.js',import.meta.url),'utf8');
class Node{
 constructor(tag){this.tag=tag;this.textContent='';this.children=[];this.listeners={};this.dataset={};this.attributes={};this.classes=new Set();this.classList={add:k=>this.classes.add(k),toggle:(k,v)=>v?this.classes.add(k):this.classes.delete(k)};this.disabled=false}
 append(...items){this.children.push(...items)}
 replaceChildren(...items){this.children=[];this.append(...items)}
 addEventListener(k,fn){this.listeners[k]=fn}
 setAttribute(k,v){this.attributes[k]=v}
 click(){if(!this.disabled)this.listeners.click?.()}
}
const all=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(x=>all(x,p))];
const find=(n,t)=>all(n,v=>v.tag==='button'&&(v.textContent===t||v.attributes['aria-label']===t))[0];
const has=(n,t)=>all(n,v=>v.textContent===t).length>0;
function fixture(){
 const root=new Node('div'),tabs=['today','clients','schedule','finance'].map(coachTab=>Object.assign(new Node('button'),{dataset:{coachTab}}));
 const dayKey=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
 const date=(at,opts)=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Sakhalin',...opts}).format(new Date(at));
 const client=(code,name,units,debt)=>({code,name,units,debt,paid:1500,visits:3,monthVisits:2,manual:false,history:[],program:'Заметка',trainingPlan:{title:'Силовая A',days:[{title:'Ноги',exercises:[{name:'Присед'}]}]},hyroxPlan:{title:'HYROX B',days:[{title:'Бег',blocks:[{name:'Бег'}]}]}});
 const clients=[client('a000000000000001','Анна',1,0),client('b000000000000002','Борис',5,500)],now=Date.now();
 const model={clients,slots:[{id:'past',at:now-60000,client:clients[0].code,attended:false},{id:'future',at:now+60000,client:null,attended:false}],templates:[{id:'s',kind:'strength',name:'База'},{id:'h',kind:'hyrox',name:'Беговая'}],summary:{month:'2026-12',receipts:1500,debt:500,visits:3,aiRequests:2},months:[]};
 const actions=[];const ctx=vm.createContext({data:{isOwner:true},model,document:{createElement:t=>new Node(t),querySelectorAll:()=>tabs},$:()=>root,Date,dayKey,date,dayms:86400000,rub:v=>v+' ₽',crypto:webcrypto,planDays:p=>p.days,planExerciseText:x=>x.name,hyroxBlockText:x=>x.name,capture:(op,b)=>actions.push({op,b}),window:{confirm:()=>true}});
 vm.runInContext(src,ctx);vm.runInContext('coachData=model;mutate=capture;renderCoach()',ctx);
 return {ctx,root,tabs,actions,run:s=>vm.runInContext(s,ctx)};
}
test('owner opens Today and can mark attendance using exactly the booked client and slot',()=>{
 const {root,actions,run}=fixture();assert.equal(run('coachTab'),'today');assert.ok(has(root,'Ожидают отметки'));
 find(root,'Отметить посещение').click();assert.equal(actions.length,1);assert.equal(actions[0].op,'attend');assert.equal(actions[0].b.slot,'past');assert.equal(actions[0].b.code,'a000000000000001');
 find(root,'＋ Клиент').click();assert.equal(run('coachTab'),'clients');assert.equal(run('coachEditor.op'),'new_client');
});
test('client filters and separate training directions preserve all actions without mixing plans',()=>{
 const {root,tabs,run}=fixture();tabs[1].click();
 assert.equal(all(root,n=>n.className==='coach-client-row').length,2);
 find(root,'Заканчивается').click();assert.equal(all(root,n=>n.className==='coach-client-row').length,1);
 find(root,'К оплате').click();assert.equal(all(root,n=>n.className==='coach-client-row').length,1);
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


test('owner can reopen the publication picker from Today without automatic posting',()=>{
 const {ctx,root,run}=fixture();const links=[];
 ctx.tg={openTelegramLink:url=>links.push(url)};
 run("coachData.publication='none';renderCoach()");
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
 const {root,ctx,run}=fixture(),calls=[],drawn=[];let resolve;
 ctx.tg={initData:'signed'};ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(r=>resolve=r)};
 ctx.renderStrengthProgress=(...args)=>drawn.push(args);
 run("openCoachClient(model.clients[0].code)");find(root,'Прогресс').click();assert.equal(calls.length,0);find(root,'Проверить доступ').click();assert.equal(calls[0].code,'a000000000000001');assert.equal(calls[0].action,'coach_strength_progress');
 find(root,'Назад').click();resolve({ok:true,json:async()=>({sessions:[]})});await new Promise(r=>setImmediate(r));assert.equal(drawn.length,0);
 run("model.clients[0].strengthShared=true;openCoachClient(model.clients[0].code,'progress')");
 assert.equal(calls.length,2);resolve({ok:true,json:async()=>({sessions:[]})});await new Promise(r=>setImmediate(r));assert.equal(drawn.length,1);
 run('leaveCoachProgress()');assert.equal(root.children.length,0);assert.equal(run('coachClientTab'),'overview');
});
