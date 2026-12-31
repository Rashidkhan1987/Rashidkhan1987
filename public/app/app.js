'use strict';
const tg=window.Telegram?.WebApp;
const $=id=>document.getElementById(id);
let lastDashboardAt=0,dashboardSession=null;
// Only a server-confirmed dashboard for the current signed Telegram session
// can unlock a device-scoped workout queue. Never store the signed payload.
function verifiedDraftKey(){return tg?.initData&&dashboardSession===tg.initData&&(data?.member||data?.isOwner)&&!data.limited?data.draftKey||null:null}
function resumeWorkoutQueues(){
 if(document.hidden||typeof gsTickers!=='undefined'&&!gsTickers.visible()||!verifiedDraftKey())return;
 if(typeof resumeQueuedStrength==='function')resumeQueuedStrength();
 if(typeof syncPendingHyrox==='function')syncPendingHyrox();
}
let data=null,busy=false,week=0,tab=(new URLSearchParams(location.search).get('tab')==='hyrox'||location.hash==='#hyrox')?'hyrox':'home';
let coachContactEntry=null;
const initialCoachParams=new URLSearchParams(location.search);
if(initialCoachParams.get('tab')==='coach'){const code=initialCoachParams.get('client');coachContactEntry=/^[a-f0-9]{16}$/.test(code||'')?code:'clients';tab='coach'}
const zone='Asia/Sakhalin',dayms=86400000;
const dateFormats=new Map(),dayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}),rubFormatter=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:0});
const date=(at,opts)=>{const key=JSON.stringify(opts);let fmt=dateFormats.get(key);if(!fmt){fmt=new Intl.DateTimeFormat('ru-RU',{timeZone:zone,...opts});if(dateFormats.size>=32)dateFormats.delete(dateFormats.keys().next().value);dateFormats.set(key,fmt)}return fmt.format(new Date(at))};
const dayKey=at=>dayFormatter.format(new Date(at));
const rub=value=>value==null?'—':rubFormatter.format(value);
const status=t=>{$('status').textContent=t||''};
function selectTab(name){const previous=tab;if(tab==='personal'&&name!==tab&&typeof leavePersonal==='function')leavePersonal();if(tab==='coach'&&name!==tab&&typeof leaveCoachProgress==='function')leaveCoachProgress();if(tab==='strength-progress'&&name!==tab&&typeof leaveStrengthProgress==='function')leaveStrengthProgress();if(name==='feed')name='home';if(name==='coach'&&!data?.isOwner)name='home';if(name==='pass'&&data?.isOwner)name='profile';if(name==='schedule'&&tab!==name){const back=$('calendar-back');if(back)back.dataset.tab=tab==='home'?'home':'profile'}if(name==='personal'&&tab!==name){const back=$('personal-back');if(back)back.dataset.tab=tab==='home'?'home':'profile'}// Commit the visible route before optional render/refresh work.
 tab=name;for(const t of ['home','run','schedule','pass','hyrox','profile','garmin','journal','exercises','coach','personal','community','social','strength-progress']){const screen=$(t);if(screen)screen.hidden=t!==name}
 if(previous==='social'&&name!=='social'&&typeof exitSocial==='function')exitSocial();
 if(name==='home')renderHomeWorkout();if(name==='schedule'&&data&&!data.limited)buildSlots();if(name==='run'&&typeof runIndex!=='undefined'&&runIndex<0){refreshRun();refreshDashboardIfStale(20000)}if(typeof syncRestClocks==='function')syncRestClocks();if(typeof gsTickers!=='undefined')gsTickers.sync();if(typeof programView!=='undefined')programView.refreshThumbnails?.();window.scrollTo(0,0);if(name==='social'&&previous!=='social'&&typeof enterSocial==='function')enterSocial(previous);if(name==='personal'&&typeof loadPersonal==='function')loadPersonal();if(name==='community'&&typeof loadCommunity==='function')loadCommunity();if(name==='coach'&&typeof loadCoach==='function')loadCoach();if(name==='hyrox'&&typeof loadHyrox==='function'){
 if(data?.limited){hyData={limited:true,member:false,workout:data.workout};hySelectTab('hub');hyRender();$('wod-content').querySelector('button')?.remove();$('hy-join').hidden=true;hyStatus('Доступна общая тренировка дня. Личные результаты временно недоступны.')}
 else return loadHyrox();
}if(name==='garmin'&&typeof loadGarmin==='function')loadGarmin();if(name==='journal'&&typeof loadJournal==='function')return loadJournal();if(name==='exercises'&&typeof renderExerciseCatalog==='function')renderExerciseCatalog();if(name==='strength-progress'&&typeof loadStrengthProgress==='function')loadStrengthProgress()}
function coach(){if(data?.coachUrl)tg.openTelegramLink(data.coachUrl)}
let pickedDay=null,moving=null;
function calButton(label,handler){
 const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=busy;b.addEventListener('click',handler);return b;
}
async function openCoachCalendarDay(x){
 const strength=x.kind==='strength',target=strength?'journal':'hyrox';await selectTab(target);
 if(tab!==target||!Number.isInteger(x.day))return;
 if(strength&&typeof journalData!=='undefined'&&journalData&&!journalDraft&&!journalAIEditing){
  const p=planDays(journalData.plan);if(p[x.day]?.title===x.title){journalPlanDay=x.day;renderJournal(false)}
 }else if(!strength&&typeof hyData!=='undefined'&&hyData&&!hyHasEditor()&&hyData.plan?.days?.[x.day]?.title===x.title){hyPlanDay=x.day;hySelectTab('training');hyRender()}
}
function calendarDays(start){
 const days=$('cal-days'),info=$('cal-info'),today=dayKey(Date.now()),a=data.activity||{},owner=data.isOwner===true;
 days.replaceChildren();info.replaceChildren();
 if(!pickedDay&&week>=0&&data.member&&!moving){
  const hint=document.createElement('small');hint.className='muted';hint.textContent='Нажми на день, чтобы добавить своё занятие.';info.append(hint);
 }
 const change=(action,date,kind)=>{
  const prompt=action==='solo_remove'?'Удалить отметку из личного календаря?':action==='solo_done'?'Отметить занятие выполненным?':'Сохранить личный план в дневнике до 90 дней после изменения? Записи к тренеру не будет.';
  const send=()=>request(action,{date,kind,confirm:true});
  if(tg?.showConfirm)tg.showConfirm(prompt,ok=>{if(ok)send()});else if(confirm(prompt))send();
 };
 for(let i=0;i<7;i++){
  const at=start+i*dayms,d=dayKey(at),plans=(a.planned||[]).filter(x=>x.date===d),assigned=data.runWorkouts?.find(x=>x.date===d),coachPlan=a.coachPlan?.find(x=>x.date===d);
  const done=[['strength','Силовые'],['hyrox','HYROX'],['visits','С тренером']].filter(([key])=>(!owner||key!=='visits')&&a[key]?.includes(d)).map(x=>x[1]);
  if(assigned?.result||typeof runnerProfile!=='undefined'&&runnerProfile?.logs.some(x=>x.date===d))done.push('Бег');
  const marked=plans.some(x=>x.done)||done.length>0;
  const booked=!owner&&data.slots.some(x=>x.mine&&dayKey(x.at)===d);
  const label=date(at,{weekday:'short'})+'\n'+d.slice(-2);
  const button=calButton(label+(marked?' ✓':booked||plans.length||coachPlan&&coachPlan.kind!=='rest'||assigned&&assigned.type!=='rest'?' •':''),()=>{pickedDay=pickedDay===d?null:d;buildSlots()});
  button.className=[marked?'finished':'',d===today?'today':'',pickedDay===d?'picked':''].join(' ');
  button.setAttribute('aria-pressed',String(pickedDay===d));days.append(button);
  if(pickedDay&&pickedDay!==d)continue;
  if(done.length||plans.length||assigned||coachPlan||pickedDay){
   const row=document.createElement('div');row.className='cal-entry';
   const title=document.createElement('strong');title.textContent=date(at,{day:'numeric',month:'short'})+(done.length?' · ✓ '+done.join(', '):'');row.append(title);
   if(coachPlan){const line=document.createElement('div'),kind=coachPlan.kind==='strength'?'Силовые':coachPlan.kind==='hyrox'?'HYROX':'Отдых';line.textContent='План тренера · '+kind+(coachPlan.title?' · '+coachPlan.title:'');if(coachPlan.available===false)line.textContent+=' · день изменён, уточни у тренера';else if(coachPlan.kind==='strength'||coachPlan.kind==='hyrox')line.append(calButton('Открыть программу',()=>openCoachCalendarDay(coachPlan)));row.append(line)}
   if(assigned){const line=document.createElement('div');line.textContent=(assigned.result?'✓ ':'')+(assigned.type==='rest'?'Отдых · тренер':'Бег · тренер')+(assigned.km!=null?' · '+assigned.km+' км':'');row.append(line)}
   for(const x of plans){
    if(done.includes(x.kind))continue;
    const line=document.createElement('div');line.textContent=(x.done?'✓ ':'План · ')+x.kind;
    if(!x.done&&d===today)line.append(calButton('Выполнено',()=>change('solo_done',d,x.kind)));
    line.append(calButton('Убрать',()=>change('solo_remove',d,x.kind)));row.append(line);
   }
   if(pickedDay&&data.member&&d>=today&&at<Date.parse(today+'T00:00:00+11:00')+90*dayms&&!moving){
    const choices=['Силовые','HYROX','Бег'].filter(k=>!plans.some(x=>x.kind===k)&&!done.includes(k)&&!(k==='Бег'&&assigned));
    if(choices.length){
     const line=document.createElement('div');line.textContent='Самостоятельно';
     for(const kind of choices)line.append(calButton('+ '+kind,()=>change('solo_add',d,kind)));row.append(line);
    }
   }
   info.append(row);
  }
 }
 $('cal-controls').hidden=false;
 $('cal-alert').hidden=owner||!data.member;
 $('cal-alert').textContent=data.remind?'С тренером · напоминания вкл.':'Напомнить о записи';
 $('cal-alert').disabled=busy;
 const move=$('cal-move');move.hidden=!moving;
 if(moving){
  move.textContent='Перенос с '+slotLabel(moving)+'. Выбери свободное время.';
  move.append(calButton('Выйти из переноса',()=>{moving=null;buildSlots()}));
 }
}
const slotLabel=s=>date(s.at,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function changeWeek(n){week=n;pickedDay=null;buildSlots()}
$('cal-today').onclick=()=>changeWeek(0);
$('cal-alert').onclick=()=>request(data.remind?'remind_off':'remind_on');
function buildSlots(){
 const start=Date.parse(dayKey(Date.now())+'T00:00:00+11:00')+week*7*dayms,end=start+7*dayms;
 $('week-label').textContent=date(start,{day:'numeric',month:'short'})+' — '+date(end-dayms,{day:'numeric',month:'short'});
 $('prev').disabled=busy||week===-12;$('next').disabled=busy||week===12;
 const list=$('slots');list.replaceChildren();list.hidden=data.isOwner===true;let last='';
 if(data.isOwner){moving=null;$('booking-summary').hidden=true;calendarDays(start);$('schedule-contact').hidden=true;return}
 if(moving&&!data.slots.some(x=>x.mine&&x.id===moving.id))moving=null;
 $('booking-summary').hidden=moving!==null||week!==0||pickedDay!==null||!data.slots.some(x=>x.mine||data.member);
 calendarDays(start);
 const matching=data.slots.filter(s=>s.at>=start&&s.at<end&&(!pickedDay||dayKey(s.at)===pickedDay)&&(!moving||!s.mine));
 $('schedule-contact').hidden=week<0||matching.some(slot=>!slot.mine);
 if(week<0&&$('cal-info').children.length)return;
 if(!matching.length){const p=document.createElement('div');p.className='empty';p.textContent=week<0?'Прошедшая неделя':pickedDay?'На этот день свободного времени нет.':'На эту неделю свободных тренировок пока нет.';list.append(p);return}
 for(const slot of matching){
  const d=dayKey(slot.at);
  if(d!==last){const title=document.createElement('div');title.className='day-title';title.textContent=date(slot.at,{weekday:'long',day:'numeric',month:'long'});list.append(title);last=d}
  const row=document.createElement('div');row.className='slot'+(slot.mine?' mine':'');
  const time=document.createElement('strong');time.textContent=date(slot.at,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const btn=document.createElement('button');btn.textContent=slot.mine?'Отменить':'Записаться';btn.disabled=busy||!data.member;
  btn.addEventListener('click',()=>confirmAction(slot.mine?'cancel':'book',slot));
  row.append(time);
  if(slot.mine){
   row.append(calButton('Перенести',()=>{moving=slot;pickedDay=null;buildSlots();$('cal-move').scrollIntoView({block:'center'})}));
  }
  if(moving)btn.textContent='Выбрать';
  row.append(btn);list.append(row)
 }
}
function confirmAction(action,slot){
 const from=moving;
 const send=()=>from?request('move',{slot:{from:from.id,to:slot.id}}):request(action,{slot:slot.id});
 const text=from?'Перенести с '+slotLabel(from)+' на '+slotLabel(slot)+'?':(action==='cancel'?'Отменить тренировку':'Записаться на тренировку')+' '+date(slot.at,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+'?';
 try{if(tg?.showConfirm){tg.showConfirm(text,ok=>{if(ok)send()});return}}catch{}if(confirm(text))send();
}
// The home shortcut represents saved/assigned work, never starts a workout
// or fabricates a date. A stored draft is only a hint; the journal validates it.
function homeDraftHint(d,now){
 if(!d?.draftKey||!d.member&&!d.isOwner&&!d.limited)return null;
 if(typeof journalData!=='undefined'&&journalData?.draftKey===d.draftKey&&typeof journalDraft!=='undefined'&&journalDraft)return journalDraft;
 try{
  const x=JSON.parse(localStorage.getItem('gsport:strength:'+d.draftKey)||'null');
  return x&&Number.isFinite(x.until)&&x.until>now&&typeof x.title==='string'&&Array.isArray(x.exercises)&&x.exercises.length<=12?x:null;
 }catch{return null}
}
function homeWorkoutChoice(d,now,draft=null,activeRun=false){
 const today=dayKey(now),a=d?.activity||{},plans=(a.planned||[]).filter(x=>x.date===today&&!x.done),assigned=(d?.runWorkouts||[]).find(x=>x.date===today);
 if(draft)return {kind:'journal',label:draft.pendingSave?'Не отправленная тренировка':'Незавершённая тренировка',title:draft.title||'Силовая тренировка',button:draft.pendingSave?'Проверить сохранение':'Продолжить тренировку'};
 if(activeRun)return {kind:'run',label:'Незавершённая тренировка',title:'Running',button:'Продолжить тренировку'};
 const plan=plans[0]?.kind;
 if(plan==='Силовые')return {kind:'journal',label:'Сегодня · Strength',title:d.homePlan?.aiToday||d.homePlan?.strength||'Силовые тренировки',button:'Открыть программу'};
 if(plan==='HYROX')return {kind:'hyrox',label:'Сегодня',title:'HYROX',button:'Открыть тренировку'};
 if(assigned&&!assigned.result&&assigned.type!=='rest'||plan==='Бег'&&!assigned?.result&&assigned?.type!=='rest')return {kind:'run',label:'Сегодня · Running',title:assigned?(assigned.type==='interval'?'Интервалы':assigned.type==='tempo'?'Темповый бег':assigned.type==='long'?'Длительный бег':'Беговая тренировка')+(assigned.km?' · '+assigned.km+' км':''):'Беговая тренировка',button:'Открыть тренировку'};
 if(d?.homePlan?.aiToday&&!plans.length&&!a.planned?.some(x=>x.date===today&&x.kind==='Силовые'&&x.done))return {kind:'journal',label:'Сегодня · Strength',title:d.homePlan.aiToday,button:'Открыть программу'};
 if(assigned?.type==='rest')return {kind:'run',label:'План тренера · сегодня',title:'Отдых от бега',button:'Посмотреть план'};
 if(d?.homePlan?.strength)return {kind:'journal',label:'План тренера',title:d.homePlan.strength,button:'Открыть программу'};
 return {kind:'journal',label:'Тренировки',title:'Выбери свою тренировку',button:'Открыть силовые'};
}
function renderHomeWorkout(){
 if(!data)return;
 // Status belongs to the existing workout card, not another home action.
 const now=Date.now(),draft=homeDraftHint(data,now),choice=homeWorkoutChoice(data,now,draft,typeof runIndex!=='undefined'&&runIndex>=0);
 const strength=$('strength-summary'),hyrox=$('hyrox-summary');
 const strengthStatus=draft?choice.button:choice.kind==='journal'&&choice.label.startsWith('Сегодня')?choice.title:'';
 const hyroxStatus=typeof pendingHyroxHint==='function'&&pendingHyroxHint()?'Ожидает сохранения':choice.kind==='hyrox'?'Сегодня по плану':'';
 for(const [node,label] of [[strength,strengthStatus],[hyrox,hyroxStatus]])if(node){node.textContent=label;node.hidden=!label}
}
function renderHomeProgress(progress){
 const valid=progress&&progress.month===dayKey(Date.now()).slice(0,7);
 $('home-sessions').textContent=valid?progress.sessions:'—';$('home-sets').textContent=valid?progress.sets:'—';
 $('home-period').textContent=valid?'Силовые · '+date(Date.now(),{month:'long'}):'Силовые · текущий месяц';
}
function renderProfileRole(owner){
 $('profile-title').textContent=owner?'Профиль тренера':'Мой профиль';
 for(const id of ['client-profile-booking','client-profile-membership','client-profile-note','client-profile-code','client-profile-reminders','coach-main'])$(id).hidden=owner;
 $('owner-calendar-link').hidden=!owner;
 $('profile-community-label').textContent=owner?'Достижения':'Достижения и сводка тренеру';
 $('calendar-title').textContent=owner?'Личный календарь':'Запись к тренеру';
 $('join-title').textContent=owner?'Подключить личное участие':'Запись в клуб';
 $('join-description').textContent=owner?'Для личного календаря и тренировочных результатов нужно участие в клубе. Будет сохранена клубная карточка (Telegram ID, код и данные клуба) до 90 дней после активности. Это не бронирование тренировки. Удаление данных доступно в боте.':'Для записи мы сохраняем Telegram ID, код клиента и бронирования до 90 дней после активности. Тренер видит код и время записи. Финансовый учёт хранится отдельно; зашифрованные резервные копии — до 30 дней. Удаление данных доступно в боте.';
 $('join-consent-label').textContent=owner?'Согласен на личное участие в клубе и обработку указанных данных.':'Согласен на участие и обработку данных для бронирования.';
 $('join').textContent=owner?'Подключить участие':'Подключить запись';
}
function render(){
 if(!data)return;
 renderHomeWorkout();
 renderProfileRole(data.isOwner===true&&!data.limited);
 const localVPN=$('gf-local');if(localVPN)localVPN.hidden=!data.limited;
 const contact=$('direct-contact');if(contact){contact.hidden=!data.limited||!data.coachUrl;contact.onclick=contact.hidden?null:coach}
 if(data.limited){
  $('outside').hidden=true;$('avatar').hidden=$('coach-nav').hidden=true;
  $('refresh').hidden=false;
  status(data.coachUrl?'Планы ИИ временно недоступны. Тренировки можно сохранить на телефоне.':'Планы ИИ и кабинет тренера недоступны. Превышен лимит хранилища.');
  return;
 }
 $('avatar').hidden=false;$('outside').hidden=true;$('coach-nav').hidden=!data.isOwner;if(!data.isOwner&&typeof clearCoach==='function')clearCoach();if(!data.member&&typeof clearHyrox==='function')clearHyrox();

 renderHomeProgress(data.progress);
 const a=data.account,mine=data.slots.filter(s=>s.mine),first=mine[0];
 const next=data.slots.filter(s=>s.at>Date.now()&&(s.mine||data.member)).sort((a,b)=>Number(b.mine)-Number(a.mine)||a.at-b.at)[0];
 $('booking-summary').hidden=!next;
 $('quick-label').textContent=next?(next.mine?'Твоя запись · Сахалин':'Свободно · Сахалин'):'Тренировки с тренером';
 $('quick-time').textContent=next?date(next.at,{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}):'Выбрать время';
 $('quick-action').textContent=next?(next.mine?'К записи':'Записаться'):'Календарь';
 $('quick-action').disabled=busy;
 const calendar=()=>{week=next?Math.max(0,Math.min(12,Math.floor((Date.parse(dayKey(next.at))-Date.parse(dayKey(Date.now())))/(7*dayms)))):0;selectTab('schedule')};
 $('quick-action').onclick=()=>next&&!next.mine?confirmAction('book',next):calendar();
 $('quick-date').onclick=calendar;
 $('next-caption').textContent=first?'Ближайшая тренировка':'Запись на тренировки';
 $('next-value').textContent=first?date(first.at,{weekday:'short',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):'Нет предстоящих записей';
 $('profile-units').textContent=a?.units??'—';$('profile-visits').textContent=a?.visits??'—';
 $('pass-units').textContent=a?.units??'—';$('pass-paid').textContent=rub(a?.paid);$('pass-debt').textContent=rub(a?.debt);
 $('profile-code').textContent=data.code||'Не подключён';$('program').textContent=data.program||'Тренер пока не назначил программу.';
 $('join-box').hidden=data.member;$('reminder').setAttribute('aria-checked',String(!!data.remind));$('reminder').disabled=busy||!data.member;
 $('join').disabled=busy||!$('consent').checked;$('refresh').disabled=busy;$('slots').hidden=data.isOwner===true;$('cal-alert').hidden=data.isOwner===true||!data.member;if(tab==='schedule')buildSlots();
}
async function request(action,extra={}){
 if(busy)return;const previous=data,session=tg?.initData;let navigate=false,accepted=false;busy=true;status('Загружаем…');$('refresh').disabled=true;if(action!=='dashboard')render();
 try{const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:session,action,...extra}),cache:'no-store'});const out=await r.json();if(tg?.initData!==session)return;if(!r.ok)throw Error(action==='dashboard'&&r.status===503?'Кабинет временно недоступен. Попробуй открыть «Силовые» напрямую или нажми ↻.':out.error||'Ошибка соединения');if(out.dashboard?.limited&&data&&!data.limited)throw Error('Обновление недоступно. Показаны предыдущие данные.');
 data=out.dashboard;dashboardSession=session;accepted=true;lastDashboardAt=Date.now();navigate=!previous||!!previous.limited!==!!data.limited||previous.isOwner!==data.isOwner;if(!data.isOwner)coachContactEntry=null;if(typeof syncRunner==='function')syncRunner();if(typeof updateClubRun==='function')updateClubRun();$('refresh').hidden=!data.financeUnavailable;status(data.financeUnavailable?'Абонемент временно недоступен. Остальные разделы открыты.':action==='dashboard'?'':out.message||'Сохранено')}
 catch(e){
  if(action==='dashboard'&&!data&&tg?.initData&&tab==='home')$('home').hidden=false;
  status(e.message||'Не удалось подключиться.');$('refresh').hidden=false
 }finally{busy=false;$('refresh').disabled=false;render();if(navigate)selectTab(tab);if(accepted)resumeWorkoutQueues()}
}
// Only automatic navigation/focus refreshes are throttled; explicit refresh
// and every mutation always go to the server.
function refreshDashboardIfStale(maxAge=5000){if(tg?.initData&&!busy&&(!data||Date.now()-lastDashboardAt>=maxAge||dayKey(lastDashboardAt)!==dayKey(Date.now())))return request('dashboard')}
for(const b of document.querySelectorAll('[data-tab]'))b.addEventListener('click',()=>{if(b.dataset.tab==='schedule'){moving=null;pickedDay=null;week=0;refreshDashboardIfStale()}selectTab(b.dataset.tab)});
$('prev').addEventListener('click',()=>{changeWeek(Math.max(-12,week-1))});$('next').addEventListener('click',()=>{changeWeek(Math.min(12,week+1))});
$('refresh').addEventListener('click',()=>request('dashboard'));$('consent').addEventListener('change',()=>{$('join').disabled=busy||!$('consent').checked});
$('join').addEventListener('click',()=>request('join',{consent:$('consent').checked}));
$('reminder').addEventListener('click',()=>request(data?.remind?'remind_off':'remind_on'));
$('schedule-contact').onclick=coach;
$('coach-main').addEventListener('click',coach);$('coach-pass').addEventListener('click',coach);
if(!tg?.initData){$('outside').hidden=false;status('');$('refresh').hidden=true}
else{tg.ready();try{tg.expand();tg.setHeaderColor('#0d0d0d');tg.setBackgroundColor('#0d0d0d')}catch{}request('dashboard')}


window.addEventListener?.('online',()=>{if(document.hidden||typeof gsTickers!=='undefined'&&!gsTickers.visible())return;if(!verifiedDraftKey())refreshDashboardIfStale(0);else resumeWorkoutQueues()});
document.addEventListener?.('visibilitychange',()=>{
 if(!document.hidden&&(typeof gsTickers==='undefined'||gsTickers.visible())){resumeWorkoutQueues();if(['home','schedule'].includes(tab)||tab==='run'&&runIndex<0)refreshDashboardIfStale(tab==='run'?20000:5000);else if(tab==='journal'&&typeof loadJournal==='function')loadJournal();else if(tab==='hyrox'&&typeof loadHyrox==='function'&&!data?.limited)loadHyrox();else if(tab==='personal'&&typeof loadPersonal==='function')loadPersonal()}
});
function dailyRun(at){
 const day=Date.parse(dayKey(at))/dayms;
 const index=(new Date(day*dayms).getUTCDay()+6)%7;
 const cycle=((Math.floor((day-Date.UTC(2026,11,21)/dayms)/7)%4)+4)%4;
 const minutes=[[25,30,25,20],[30,35,30,25],[0,0,0,0],[20,20,25,15],[30,25,30,20],[40,45,50,35],[0,0,0,0]][index][cycle];
 if(index===6)return {title:'День отдыха',desc:'Сегодня без бега. Если хочется движения, прогуляйся 15–20 минут в спокойном темпе. При усталости отдохни полностью. Пропущенные километры завтра наверстывать не нужно.',stages:[]};
 if(index===2){
  const count=[5,4,5,3][cycle],km=4+count+(count-1)*0.25;
  const stages=['Разминка · 2 км — начни с медленной трусцы, затем плавно выйди на разговорный темп.'];
  for(let i=0;i<count;i++){
   stages.push('Отрезок '+(i+1)+' · 1 км · ориентир '+['4:45','4:40','4:35','4:30','4:30'][i]+' мин/км. '+(i===0?'Начни с запасом, не ускоряйся на старте.':i===count-1?'Сохрани технику до конца, без спринта.':'Держи ровный ритм. Если тяжело, замедлись.'));
   if(i<count-1)stages.push('Восстановление · 250 м — беги медленно или перейди на шаг. Дай дыханию выровняться.');
  }
  stages.push('Заминка · 2 км — снижай темп постепенно, последние 200 м пройди пешком.');
  return {title:'Интервалы · '+String(km).replace('.',',')+' км',desc:count+' × 1 км через 250 м трусцы. Для подготовленных бегунов. Не быстрее 4:30 мин/км. Если тяжело, замени интервалы лёгким бегом.',stages};
 }
 const type=['Лёгкий бег','Ровный бег','','Восстановительный бег','Лёгкий бег','Длительный бег'][index];
 const cues=[
  ['Мягко начни неделю. Выбери ровный маршрут и темп, при котором можешь говорить целыми предложениями.','Беги короткими естественными шагами, расслабь плечи.','Проверь дыхание. Если говорить трудно, сбавь темп.'],
  ['Сегодня задача — удерживать ровное усилие и оставить запас на завтра.','Найди комфортный ритм на ровном участке.','Сохрани усилие. На подъёмах замедляйся, на спусках не ускоряйся.'],
  null,
  ['Сегодня восстановление после интервалов. При тяжести в ногах замени бег прогулкой.','Начни с очень медленной трусцы. Чередуй её с ходьбой по необходимости.','Дыши свободно. Если усталость нарастает, продолжай пешком.'],
  ['Лёгкая пробежка перед длительной. Не гонись за темпом.','Расслабь кисти и плечи, беги спокойно.','Удерживай разговорный темп. Заверши с запасом сил.'],
  ['Задача — провести больше времени в движении. Выбери знакомый маршрут с возможностью сократить дистанцию.','Начни медленнее обычного лёгкого бега. Сохраняй спокойное дыхание.','Держи то же усилие, переходи на шаг при необходимости. Без ускорения на финише.']
 ][index];
 const first=Math.floor((minutes-10)/2);
 return {title:type+' · '+minutes+' мин',desc:cues[0],stages:[
 'Разминка · 5 мин — 2 мин спокойной ходьбы, затем 3 мин бодрым шагом.',
 'Начало · '+first+' мин — '+cues[1],
 'Основная часть · '+(minutes-10-first)+' мин — '+cues[2],
 'Заминка · 5 мин — перейди на шаг и постепенно замедляйся до спокойного дыхания.'
 ]};
}
let runStages=[],runIndex=-1,runDay='',runSignature='';
function drawStages(){
 $('run-list').replaceChildren();
 runStages.forEach((stage,i)=>{const li=document.createElement('li');li.textContent=stage;li.classList.toggle('current',i===runIndex);$('run-list').append(li)});
}
function refreshRun(at=Date.now()){
 const key=dayKey(at),plan=(typeof runnerToday==='function'&&runnerToday(key))||dailyRun(at);
 $('run-summary').textContent=runIndex>=0?'Продолжить тренировку':plan.title;
 const signature=JSON.stringify([plan,data?.runWorkouts||[]]);
 if(runDay===key&&runSignature===signature||runIndex>=0)return;
 runDay=key;runSignature=signature;runStages=plan.stages;if(typeof renderRunner==='function')renderRunner(key,plan);
 $('run-date').textContent=date(at,{weekday:'long',day:'numeric',month:'long'})+' · Сахалин';
 $('run-title').textContent=plan.title;$('run-desc').textContent=plan.desc;
 $('run-start').hidden=$('run-hint').hidden=!runStages.length;
 $('run-start').textContent='Начать тренировку';$('run-stage').textContent='';$('run-next').hidden=true;
 drawStages();

}
function advanceRun(){
 if(!runStages.length)return;
 runIndex++;
 const done=runIndex===runStages.length;
 $('run-start').hidden=!done;$('run-next').hidden=done;
 $('run-stage').textContent=done?'Все этапы пройдены':runStages[runIndex];
 $('run-next').textContent=runIndex===runStages.length-1?'Завершить тренировку':'Следующий этап';
 if(done){runIndex=-1;$('run-start').textContent='Начать заново'}
 drawStages();if(typeof runnerStep==='function')runnerStep(done,runDay);refreshRun();
}
$('run-start').addEventListener('click',advanceRun);
$('run-next').addEventListener('click',advanceRun);
refreshRun();
if(typeof gsTickers!=='undefined')gsTickers.start({active:()=>tab==='home'||tab==='run',tick:()=>{if(dayKey(Date.now())!==runDay)refreshRun()},delay:()=>{const now=Date.now();return gsNextClubDayCheck(now,dayKey(now))}});
else document.addEventListener?.('visibilitychange',()=>{if(!document.hidden)refreshRun()});
