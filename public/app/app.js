'use strict';
const tg=window.Telegram?.WebApp;
const $=id=>document.getElementById(id);
let data=null,busy=false,week=0,tab=(new URLSearchParams(location.search).get('tab')==='hyrox'||location.hash==='#hyrox')?'hyrox':'home';
const zone='Asia/Sakhalin',dayms=86400000;
const date=(at,opts)=>new Intl.DateTimeFormat('ru-RU',{timeZone:zone,...opts}).format(new Date(at));
const dayKey=at=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
const rub=value=>value==null?'—':new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:0}).format(value);
const status=t=>{$('status').textContent=t||''};
function selectTab(name){if(name==='feed')name='social';if(name==='coach'&&!data?.isOwner)name='home';tab=name;for(const t of ['home','run','schedule','pass','hyrox','profile','garmin','journal','exercises','coach','personal','community','social'])$(t).hidden=t!==name;for(const b of document.querySelectorAll('nav button'))b.classList.toggle('active',b.dataset.tab===(['garmin','pass','personal','community'].includes(name)?'profile':['run','journal','exercises','hyrox'].includes(name)?'home':name));window.scrollTo(0,0);if(name==='social'&&typeof enterSocial==='function')enterSocial(name);else if(typeof exitSocial==='function')exitSocial();if(name==='home'&&typeof loadStories==='function')loadStories();if(name==='personal'&&typeof loadPersonal==='function')loadPersonal();if(name==='community'&&typeof loadCommunity==='function')loadCommunity();if(name==='coach'&&typeof loadCoach==='function')loadCoach();if(name==='hyrox'&&typeof loadHyrox==='function')loadHyrox();if(name==='garmin'&&typeof loadGarmin==='function')loadGarmin();if(name==='journal'&&typeof loadJournal==='function')loadJournal();if(name==='exercises'&&typeof renderExerciseCatalog==='function')renderExerciseCatalog()}
function coach(){if(data?.coachUrl)tg.openTelegramLink(data.coachUrl)}
function buildSlots(){
 const start=Date.parse(dayKey(Date.now())+'T00:00:00+11:00')+week*7*dayms,end=start+7*dayms;
 $('week-label').textContent=date(start,{day:'numeric',month:'short'})+' — '+date(end-dayms,{day:'numeric',month:'short'});
 $('prev').disabled=busy||week===0;$('next').disabled=busy||week===12;
 const list=$('slots');list.replaceChildren();let last='';
 const matching=data.slots.filter(s=>s.at>=start&&s.at<end);
 if(!matching.length){const p=document.createElement('div');p.className='empty';p.textContent='На эту неделю свободных тренировок пока нет.';list.append(p);return}
 for(const slot of matching){
  const d=dayKey(slot.at);
  if(d!==last){const title=document.createElement('div');title.className='day-title';title.textContent=date(slot.at,{weekday:'long',day:'numeric',month:'long'});list.append(title);last=d}
  const row=document.createElement('div');row.className='slot'+(slot.mine?' mine':'');
  const time=document.createElement('strong');time.textContent=date(slot.at,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const btn=document.createElement('button');btn.textContent=slot.mine?'Отменить':'Записаться';btn.disabled=busy||!data.member;
  btn.addEventListener('click',()=>confirmAction(slot.mine?'cancel':'book',slot));
  row.append(time,btn);list.append(row)
 }
}
function confirmAction(action,slot){
 const text=(action==='cancel'?'Отменить тренировку':'Записаться на тренировку')+' '+date(slot.at,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+'?';
 try{if(tg?.showConfirm){tg.showConfirm(text,ok=>{if(ok)request(action,{slot:slot.id})});return}}catch{}if(confirm(text))request(action,{slot:slot.id});
}
function renderHomeProgress(progress){
 const valid=progress&&progress.month===dayKey(Date.now()).slice(0,7);
 $('home-sessions').textContent=valid?progress.sessions:'—';$('home-sets').textContent=valid?progress.sets:'—';
 $('home-period').textContent=valid?'Силовые · '+date(Date.now(),{month:'long'}):'Силовые · текущий месяц';
}
function render(){
 if(!data)return;
 $('nav').hidden=false;$('outside').hidden=true;$('coach-nav').hidden=!data.isOwner;$('nav').classList.toggle('owner',!!data.isOwner);if(!data.isOwner&&typeof clearCoach==='function')clearCoach();if(!data.member&&typeof clearHyrox==='function')clearHyrox();
 renderHomeProgress(data.progress);
 const a=data.account,mine=data.slots.filter(s=>s.mine),first=mine[0];
 const next=data.slots.filter(s=>s.at>Date.now()&&(s.mine||data.member)).sort((a,b)=>Number(b.mine)-Number(a.mine)||a.at-b.at)[0];
 $('quick-label').textContent=next?(next.mine?'Твоя запись · Сахалин':'Свободно · Сахалин'):'Тренировки с тренером';
 $('quick-time').textContent=next?date(next.at,{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}):'Выбрать время';
 $('quick-action').textContent=next?(next.mine?'Изменить':'Записаться'):'Календарь';
 $('quick-action').disabled=busy;
 const calendar=()=>{week=next?Math.max(0,Math.min(12,Math.floor((Date.parse(dayKey(next.at))-Date.parse(dayKey(Date.now())))/(7*dayms)))):0;buildSlots();selectTab('schedule')};
 $('quick-action').onclick=()=>next&&!next.mine?confirmAction('book',next):calendar();
 $('quick-date').onclick=calendar;
 $('avatar').textContent=Array.from(tg?.initDataUnsafe?.user?.first_name||'G')[0].toUpperCase();
 $('next-caption').textContent=first?'Ближайшая тренировка':'Запись на тренировки';
 $('next-value').textContent=first?date(first.at,{weekday:'short',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):'Нет предстоящих записей';
 $('profile-units').textContent=a?.units??'—';$('profile-visits').textContent=a?.visits??'—';
 $('pass-units').textContent=a?.units??'—';$('pass-paid').textContent=rub(a?.paid);$('pass-debt').textContent=rub(a?.debt);
 $('profile-code').textContent=data.code||'Не подключён';$('program').textContent=data.program||'Тренер пока не назначил программу.';
 $('join-box').hidden=data.member;$('reminder').setAttribute('aria-checked',String(!!data.remind));$('reminder').disabled=busy||!data.member;
 $('join').disabled=busy||!$('consent').checked;$('refresh').disabled=busy;buildSlots();
}
async function request(action,extra={}){
 if(busy)return;busy=true;status('Загружаем…');render();
 try{const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...extra}),cache:'no-store'});const out=await r.json();if(!r.ok)throw Error(out.error||'Ошибка соединения');data=out.dashboard;$('refresh').hidden=true;status(action==='dashboard'?'':out.message||'Сохранено');render();selectTab(tab)}
 catch(e){status(e.message||'Не удалось подключиться.');$('refresh').hidden=false}finally{busy=false;$('refresh').disabled=false;render()}
}
for(const b of document.querySelectorAll('[data-tab]'))b.addEventListener('click',()=>selectTab(b.dataset.tab));
$('prev').addEventListener('click',()=>{week=Math.max(0,week-1);buildSlots()});$('next').addEventListener('click',()=>{week=Math.min(12,week+1);buildSlots()});
$('refresh').addEventListener('click',()=>request('dashboard'));$('consent').addEventListener('change',()=>{$('join').disabled=busy||!$('consent').checked});
$('join').addEventListener('click',()=>request('join',{consent:$('consent').checked}));
$('reminder').addEventListener('click',()=>request(data?.remind?'remind_off':'remind_on'));
$('close-app').addEventListener('click',()=>tg?.close());$('coach-main').addEventListener('click',coach);$('coach-pass').addEventListener('click',coach);
if(!tg?.initData){$('outside').hidden=false;status('');$('refresh').hidden=true}
else{tg.ready();try{tg.expand();tg.setHeaderColor('#0d0d0d');tg.setBackgroundColor('#0d0d0d')}catch{}request('dashboard')}


$('quick-ai').addEventListener('click',()=>openJournalAI());
document.addEventListener?.('visibilitychange',()=>{
 if(!document.hidden&&tg?.initData&&!busy&&['home','schedule'].includes(tab))request('dashboard');
});
const runStages=['Разминка · 2 км · 5:40–6:00',...['4:45','4:40','4:35','4:30','4:30'].flatMap((pace,i)=>['Отрезок '+(i+1)+' · 1 км · '+pace,...(i<4?['Трусца · 250 м · 6:00']:[])]),'Заминка · 2 км · 5:40–6:00'];
let runIndex=-1;
function advanceRun(){
 runIndex++;
 const done=runIndex===runStages.length;
 $('run-start').hidden=!done;
 $('run-next').hidden=done;
 $('run-stage').textContent=done?'Все этапы пройдены':runStages[runIndex]+' мин/км';
 $('run-next').textContent=runIndex===runStages.length-1?'Завершить тренировку':'Следующий этап';
 $('run-list').replaceChildren();
 runStages.forEach((stage,i)=>{const li=document.createElement('li');li.textContent=stage;li.classList.toggle('current',i===runIndex);$('run-list').append(li)});
 if(done){runIndex=-1;$('run-start').textContent='Начать заново'}
}
$('run-start').addEventListener('click',advanceRun);
$('run-next').addEventListener('click',advanceRun);
runStages.forEach(stage=>{const li=document.createElement('li');li.textContent=stage;$('run-list').append(li)});
