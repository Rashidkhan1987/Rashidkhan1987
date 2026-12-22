'use strict';
let coachData=null,coachBusy=false,coachTab='today',coachClient=null,coachClientTab='overview',coachWeek=0,coachQuery='',coachFilter='all',coachEditor=null;
const rootCoach=()=>$('coach-content');
const cs=t=>{$('coach-status').textContent=t||''};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const btn=(text,fn,cls='secondary')=>{const b=el('button',text,cls);b.type='button';b.disabled=coachBusy;b.addEventListener('click',fn);return b};
const card=()=>el('div',undefined,'coach-card');
const empty=text=>el('div',text,'empty');
const nonce=()=>{if(crypto.randomUUID)return crypto.randomUUID();return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5')};
const cdate=at=>date(at,{day:'numeric',month:'short',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clientName=code=>coachData?.clients.find(c=>c.code===code)?.name||'Клиент';
function clearCoach(){coachData=null;coachClient=null;coachClientTab='overview';coachEditor=null;coachTab='today';rootCoach().replaceChildren()}
async function coachRequest(action,extra={}){
 if(coachBusy||!data?.isOwner)return false;
 coachBusy=true;cs('Загрузка…');const controls=[...$('coach').querySelectorAll('button,input,select,textarea')].map(b=>[b,b.disabled]);for(const [b] of controls)b.disabled=true;
 try{
  const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...extra}),cache:'no-store'});
  const out=await r.json();if(!r.ok){if(r.status===401||r.status===403){clearCoach();data.isOwner=false;$('coach-nav').hidden=true;selectTab('home');status(out.error)}throw Error(out.error||'Ошибка запроса')}
  if(!data?.isOwner)return false;coachData=out.coach;cs(out.message||'');return true;
 }catch(e){cs(e.message||'Ошибка соединения. Перед повтором проверь записи.');return false}
 finally{coachBusy=false;for(const [b,disabled] of controls)if(b.isConnected)b.disabled=disabled}
}
async function loadCoach(){
 if(!data?.isOwner)return;
 if(coachData)renderCoach();
 if(await coachRequest('coach_dashboard'))renderCoach();
}
async function mutate(op,extra={}){
 if(await coachRequest('coach_action',{op,confirm:true,...extra})){coachEditor=null;renderCoach()}
}
function confirmCoach(message,fn){
 try{if(tg?.showConfirm){tg.showConfirm(message,ok=>{if(ok)fn()});return}}catch{}
 if(window.confirm(message))fn()
}
function action(text,message,op,extra={}){return btn(text,()=>confirmCoach(message,()=>mutate(op,extra)))}
function showEditor(title,fields,op,base={},description=''){
 coachEditor={title,fields,op,base:{...base,nonce:nonce()},description};renderCoach();
}
function editor(){
 const {title,fields,op,base,description}=coachEditor,wrap=card();wrap.append(el('h2',title));if(description)wrap.append(el('p',description));
 const form=el('form',undefined,'coach-form'),inputs={};
 for(const field of fields){
  const lab=el('label',field.label),input=el(field.options?'select':field.multiline?'textarea':'input');
  if(field.options){for(const [value,name] of field.options){const option=el('option',name);option.value=value;input.append(option)}}else if(!field.multiline){input.type=field.type||'text';if(field.type==='number'){input.min=field.min??0;input.max=field.max??1000000;input.step=1}}
  input.required=true;if(field.maxLength)input.maxLength=field.maxLength;if(field.placeholder)input.placeholder=field.placeholder;if(field.value!==undefined)input.value=field.value;inputs[field.key]=input;lab.append(input);form.append(lab);
 }
 const submit=el('button',op==='contact'?'Отправить':'Сохранить','primary');submit.type='submit';form.append(submit,btn('Отмена',()=>{coachEditor=null;renderCoach()}));
 form.addEventListener('submit',e=>{e.preventDefault();if(coachBusy)return;const values={...base};for(const [k,input] of Object.entries(inputs))values[k]=input.value;
  const message=op==='contact'?'Отправить сообщение клиенту «'+title+'» через бота?':op==='pack'?'Добавить абонемент: '+values.units+' занятий, '+values.price+' ₽, получено '+values.paid+' ₽?':op==='payment'?'Записать фактически полученные '+values.paid+' ₽?':op==='book'?'Подтвердить согласованную запись?':op==='move'?'Подтвердить согласованный перенос?':'Сохранить изменения?';
  confirmCoach(message,()=>mutate(op,values))
 });wrap.append(form);return wrap;
}
const freeOptions=()=>coachData.slots.filter(s=>s.at>Date.now()&&!s.client).map(s=>[s.id,cdate(s.at)]);
function openCoachClient(code,section='overview'){
 coachTab='clients';coachClient=code;coachClientTab=section;coachEditor=null;renderCoach();
}
function coachOpenTab(name){
 coachTab=name;coachClient=null;coachClientTab='overview';coachEditor=null;renderCoach();
}
function addCoachClient(){
 coachTab='clients';coachClient=null;coachClientTab='overview';
 showEditor('Новый клиент',[{key:'name',label:'Согласованное имя или псевдоним',maxLength:40}],'new_client',{},'Ручная карточка — Telegram не требуется. Не указывай контакты, документы или медицинские сведения.');
}
function addCoachSlots(){
 coachTab='schedule';coachClient=null;coachClientTab='overview';
 showEditor('Расписание',[{key:'times',label:'Дата и время по Сахалину',multiline:true,maxLength:1800,placeholder:dayKey(Date.now()+dayms)+' 10:00, 14:00\n'+dayKey(Date.now()+2*dayms)+' 09:00'}],'slots_add',{},'Каждая дата с новой строки. Формат ГГГГ-ММ-ДД ЧЧ:ММ, ЧЧ:ММ.');
}
function coachStats(items,cls='stats'){
 const stats=el('div',undefined,cls);for(const [name,val] of items){const a=el('article');a.append(el('span',name),el('strong',val));stats.append(a)}return stats;
}
function pendingAttendance(){return coachData.slots.filter(s=>s.client&&!s.attended&&s.at<=Date.now()).sort((a,b)=>b.at-a.at)}
function attendanceCard(s){
 const c=card();c.classList.add('coach-attendance');const h=el('div',undefined,'coach-row-head');h.append(el('h3',clientName(s.client)),el('span',cdate(s.at),'coach-time'));c.append(h,action('Отметить посещение','Подтвердить проведённую тренировку? Будет списано не более одного занятия.','attend',{code:s.client,slot:s.id}));return c;
}
function renderCoachToday(root){
 const now=Date.now(),today=dayKey(now),slots=coachData.slots.filter(s=>dayKey(s.at)===today),pending=pendingAttendance();
 const heading=el('div',undefined,'coach-today-heading');heading.append(el('h2',date(now,{weekday:'long',day:'numeric',month:'long'})),el('span','Сахалин','muted'));root.append(heading);
 root.append(coachStats([['Записано сегодня',slots.filter(s=>s.client).length],['Ожидают отметки',pending.length],['Свободно сегодня',slots.filter(s=>!s.client&&s.at>now).length],['Клиентов',coachData.clients.length]],'stats coach-today-stats'));
 const quick=el('div',undefined,'coach-quick');quick.append(btn('＋ Клиент',addCoachClient,'primary'),btn('＋ Время',addCoachSlots,'secondary'));root.append(quick);
 if(pending.length){
  const section=el('div',undefined,'section-title');section.append(el('h2','Отметить посещение'));if(pending.length>5)section.append(btn('Все '+pending.length,()=>coachOpenTab('schedule'),'text-button'));root.append(section);
  const list=el('div',undefined,'coach-stack');for(const s of pending.slice(0,5))list.append(attendanceCard(s));root.append(list);
 }
 const section=el('div',undefined,'section-title');section.append(el('h2','Расписание сегодня'),btn('Открыть',()=>{coachWeek=0;coachOpenTab('schedule')},'text-button'));root.append(section);
 const upcoming=slots.filter(s=>s.at>now),list=el('div',undefined,'coach-stack');
 if(!upcoming.length){const c=card();c.append(el('p','На сегодня нет предстоящих тренировок.'));const next=coachData.slots.find(s=>s.at>now);if(next)c.append(el('p','Ближайшее время: '+cdate(next.at)));list.append(c)}
 for(const s of upcoming){
  const item=card(),line=el('div',undefined,'coach-today-slot');line.append(el('strong',date(s.at,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})),el('span',s.client?clientName(s.client):'Свободно',s.client?'':'coach-free'));item.append(line);
  if(s.client)item.append(btn('Карточка клиента',()=>openCoachClient(s.client),'text-button'));else if(coachData.clients.length)item.append(btn('Записать клиента',()=>{coachTab='schedule';showEditor('Запись клиента',[{key:'code',label:'Клиент',options:coachData.clients.map(c=>[c.code,c.name])}],'book',{slot:s.id})},'secondary'));
  list.append(item)
 }
 root.append(list);
 if(coachData.publication){
  const info=card(),destination={channel:'Частный канал',group:'Группа',none:'Место публикации не выбрано',unknown:'Не удалось проверить подключение'};
  info.append(el('h3','Рубрика аминокислот'),el('p',destination[coachData.publication]+' · 08:00 по Сахалину','muted'));
  if(coachData.publication!=='unknown'){
   const link='https://t.me/rashid1987_coach40_helper_bot?start=gsport_channel';
   info.append(btn(coachData.publication==='none'?'Подключить публикации':'Изменить место публикации',()=>{
    if(typeof tg?.openTelegramLink==='function')tg.openTelegramLink(link);
    else window.location.href=link;
   }));
  }
  root.append(info);
 }
}
function renderClientOverview(c,root){
 const activity=card();
 activity.append(el('h3',visitLabel(c)),el('p','Всего посещений по учёту: '+c.visits,'muted'));
 if(!c.manual)activity.append(btn('Написать клиенту',()=>showEditor(c.name,[{key:'text',label:'Сообщение через бота',multiline:true,maxLength:500}],'contact',{code:c.code},'Без медицинских данных и контактов.')));
 root.append(activity);
 const plans=card();plans.append(el('h3','Назначенные программы'));
 for(const [id,label,plan] of [['strength','Силовые',c.trainingPlan],['hyrox','HYROX',c.hyroxPlan]]){
  plans.append(btn(label+' · '+(plan?.title|| (plan?'Открыть':'Назначить'))+' →',()=>{coachClientTab=id;renderCoach()}));
 }
 root.append(plans);
 if(!c.manual){const m=card(),out=el('p','Профиль показывается только с согласия клиента.','muted');
 m.append(el('h3','Спортивная память'),btn('Посмотреть профиль',async()=>{out.textContent='Загрузка…';try{const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action:'coach_memory',code:c.code}),cache:'no-store'});const x=await r.json();if(!r.ok)throw Error(x.error);out.textContent=x.shared?Object.entries(x.attrs).map(([k,v])=>(sportMemoryLabels[k]||k)+': '+v).join(' · ')||'Профиль пока пуст.':'Клиент не предоставил доступ.'}catch(e){out.textContent=e.message||'Недоступно.'}}),out);root.append(m)}

 if(!c.manual&&!c.progress)root.append(el('p','Сводка активности не предоставлена. Клиент может открыть доступ в профиле.','muted'));
 const detail=card();detail.append(el('span',c.manual?'Ручная карточка · без Telegram':'Подключён через Telegram','coach-chip'),el('p','Код: '+c.code.slice(0,8)));
 const actions=el('div',undefined,'row-actions');actions.append(btn('Изменить имя',()=>showEditor('Имя клиента',[{key:'name',label:'Имя или псевдоним',maxLength:40,value:c.name}],'rename',{code:c.code})));
 const free=freeOptions();if(free.length)actions.append(btn('Записать на тренировку',()=>showEditor('Выбрать время',[{key:'slot',label:'Свободное время',options:free}],'book',{code:c.code})));
 if(c.manual)actions.append(action('Посещение без записи','Подтвердить одно уже проведённое занятие? Если оно есть в расписании, отметь посещение там.','manual_visit',{code:c.code,nonce:nonce()}));
 detail.append(actions);root.append(detail);
 const bookings=card();bookings.append(el('h3','Ближайшие тренировки'));const upcoming=coachData.slots.filter(s=>s.client===c.code&&s.at>Date.now());
 if(!upcoming.length)bookings.append(el('p','Записей пока нет.'));for(const s of upcoming)bookings.append(el('p',cdate(s.at)));root.append(bookings);
 const pending=pendingAttendance().filter(s=>s.client===c.code);if(pending.length){root.append(el('h3','Ожидают отметки'));for(const s of pending)root.append(attendanceCard(s))}
 if(c.progress){const p=card();p.append(el('h3','Активность · с согласия'),el('p','Неделя с '+c.progress.week+' · силовые: '+c.progress.strength+' дн. · HYROX: '+c.progress.hyrox+' дн.'),el('p','Обновлено: '+cdate(c.progress.at)));root.append(p)}
 const remove=btn('Удалить клиента',()=>removeCoachClient(c));
 remove.setAttribute('style','color:#ff9696');root.append(remove);
}
function removeCoachClient(c){
 const question='Удалить клиента «'+c.name+'» ('+c.code.slice(0,8)+')? Карточка, планы и записи в клубе будут удалены без отмены. Финансовый учёт сохранится.';
 confirmCoach(question,async()=>{
  if(coachClient!==c.code||!await coachRequest('coach_action',{op:'remove_client',code:c.code,expectedName:c.name,confirm:true}))return;
  coachClient=null;coachClientTab='overview';coachEditor=null;coachQuery='';coachFilter='all';
  renderCoach();window.scrollTo(0,0);
 });
}
function renderClientPlan(c,root,kind){
 const strength=kind==='strength',prop=strength?'trainingPlan':'hyroxPlan',op=strength?'training_plan':'hyrox_plan',plan=c[prop],title=strength?'Силовые тренировки':'HYROX';
 const p=card();p.append(el('h2',title));
 if(plan){p.append(el('p',plan.title+' · '+(strength?planDays(plan).length:plan.days.length)+' дн.','strong'));
  const days=strength?planDays(plan):plan.days;
  for(const [i,d] of days.entries()){const group=el('details',undefined,'program-day-editor');group.append(el('summary','День '+(i+1)+' · '+d.title));for(const x of strength?d.exercises:d.blocks)group.append(el('p',strength?planExerciseText(x):hyroxBlockText(x)));p.append(group)}
 }else p.append(el('p','План пока не назначен.'));
 p.append(btn(plan?'Редактировать план':'＋ Назначить план',()=>{coachEditor={op};renderCoach()},'primary'));
 if(plan)p.append(action('Убрать план','Удалить только назначенную программу? История клиента останется.',op+'_clear',{code:c.code}));
 root.append(p);
 const tools=card();tools.append(el('h3','Шаблоны и копирование'));
 const actions=el('div',undefined,'row-actions'),sources=coachData.clients.filter(x=>x.code!==c.code&&x[prop]).map(x=>[x.code,x.name]),templates=(coachData.templates||[]).filter(t=>t.kind===kind).map(t=>[t.id,t.name]);
 if(sources.length)actions.append(btn('Копировать у клиента',()=>showEditor('Копировать программу',[{key:'source',label:'Из карточки клиента',options:sources}],'copy_plan',{code:c.code,kind},'Текущий план будет заменён. История тренировок останется.')));
 if(plan)actions.append(btn('Сохранить шаблон',()=>showEditor('Сохранить шаблон',[{key:'name',label:'Название',maxLength:40}],'template_save',{code:c.code,kind})));
 if(templates.length)actions.append(btn('Назначить шаблон',()=>showEditor('Назначить шаблон',[{key:'templateId',label:'Шаблон',options:templates}],'template_apply',{code:c.code,kind},'Текущий план будет заменён.')));
 if(!actions.children.length)tools.append(el('p','Создай план, чтобы сохранить его как шаблон.'));else tools.append(actions);root.append(tools);
 if(strength){const note=card();note.append(el('h3','Заметка тренера'),el('p',c.program||'Нет заметки.','program'),btn(c.program?'Изменить заметку':'Добавить заметку',()=>showEditor('Заметка клиента',[{key:'program',label:'Дополнительные рекомендации',multiline:true,maxLength:1800,value:c.program}],'program',{code:c.code},'Не включай медицинские и чувствительные данные.')));root.append(note)}
}
function renderClientBilling(c,root){
 root.append(coachStats([['Осталось занятий',c.units],['Посещено',c.visits],['Оплачено',rub(c.paid)],['К оплате',rub(c.debt)]]));
 const panel=card();panel.append(el('h3','Абонемент и оплата'),btn('＋ Добавить абонемент',()=>showEditor('Добавить абонемент',[{key:'units',label:'Количество занятий',type:'number',min:1,max:100},{key:'price',label:'Стоимость, ₽',type:'number'},{key:'paid',label:'Получено, ₽',type:'number',value:0}],'pack',{code:c.code},'Только ручной учёт. Деньги через приложение не переводятся.'),'primary'));
 panel.append(btn('Записать оплату',()=>showEditor('Полученная оплата',[{key:'paid',label:'Сумма, ₽',type:'number',min:1,max:Math.max(1,c.debt)}],'payment',{code:c.code})));root.append(panel);
 const history=card();history.append(el('h3','История операций'));
 for(const e of c.history){history.append(el('p',e.date+' · '+({pack:'Абонемент '+e.units+' занятий',payment:'Оплата',visit:e.units?'Посещение · списано 1':'Посещение · без списания',void:'Отмена записи'}[e.kind]||'Операция')+(e.paid?' · '+rub(e.paid):'')))}
 if(!c.history.length)history.append(el('p','Операций пока нет.'));
 if(c.voidable)history.append(action('Отменить последнюю оплату или абонемент','Отменить последнюю финансовую запись? Это корректировка учёта, не возврат денег.','void',{code:c.code,target:c.voidable,nonce:nonce()}));root.append(history);
}
function renderClient(c,root){
 const heading=el('div',undefined,'coach-detail-head'),back=btn('‹',()=>{coachClient=null;coachClientTab='overview';coachEditor=null;renderCoach()},'coach-back');
 back.setAttribute('aria-label','К списку клиентов');heading.append(back,el('h2',c.name));root.append(heading);
 if(coachEditor){root.append(coachEditor.op==='training_plan'?trainingPlanEditor(c):coachEditor.op==='hyrox_plan'?hyroxPlanEditor(c):editor());return}
 const tabs=el('div',undefined,'coach-client-tabs');tabs.setAttribute('aria-label','Карточка клиента');
 for(const [id,label] of [['overview','Обзор'],['strength','Силовые'],['hyrox','HYROX'],['billing','Абонемент']]){
  const b=btn(label,()=>{coachClientTab=id;renderCoach()},id===coachClientTab?'active':'');b.setAttribute('aria-pressed',String(id===coachClientTab));tabs.append(b);
 }
 root.append(tabs);
 if(coachClientTab==='billing')renderClientBilling(c,root);
 else if(coachClientTab==='strength'||coachClientTab==='hyrox')renderClientPlan(c,root,coachClientTab);
 else{root.append(coachStats([['Осталось занятий',c.units],['К оплате',rub(c.debt)],['Посещено',c.visits],['Оплачено',rub(c.paid)]]));renderClientOverview(c,root)}
}
function visitLabel(c){
 return c.lastVisit?'Последнее посещение · '+c.lastVisit.split('-').reverse().join('.'):'Нет отметок о посещении';
}
function visitFilter(c,filter,today){
 if(filter==='unmarked')return !c.lastVisit;
 if(!c.lastVisit)return false;
 const elapsed=(Date.parse(today)-Date.parse(c.lastVisit))/86400000;
 return filter==='recent'?elapsed>=0&&elapsed<7:filter==='inactive'&&elapsed>=7;
}
function renderClients(root){
 const c=coachData.clients.find(c=>c.code===coachClient);if(c){renderClient(c,root);return}
 if(coachEditor){root.append(editor());return}
 root.append(btn('＋ Добавить клиента',addCoachClient,'primary'));
 const search=el('input',undefined,'coach-search');search.type='search';search.setAttribute('aria-label','Поиск клиента');search.placeholder='Имя или код клиента';search.value=coachQuery;root.append(search);
 const filters=el('div',undefined,'coach-filters'),list=el('div',undefined,'coach-stack'),count=el('p',undefined,'muted coach-list-count');
 const choices=[['all','Все'],['recent','За 7 дней'],['inactive','Пауза 7+ дней'],['unmarked','Без отметок'],['low','Заканчивается'],['debt','К оплате']];
 const update=()=>{
  list.replaceChildren();const today=dayKey(Date.now()),query=coachQuery.trim().toLowerCase(),filtered=coachData.clients.filter(c=>(c.name+' '+c.code).toLowerCase().includes(query)&&(coachFilter==='all'||visitFilter(c,coachFilter,today)||coachFilter==='low'&&c.units<=1||coachFilter==='debt'&&c.debt>0));
  count.textContent='Клиентов: '+filtered.length;
  for(const c of filtered){
   const item=btn(undefined,()=>openCoachClient(c.code),'coach-client-row'),initial=el('span',(c.name||'К').trim().slice(0,1).toUpperCase(),'coach-client-avatar'),main=el('span',undefined,'coach-client-main'),right=el('span',undefined,'coach-client-right');
   initial.setAttribute('aria-hidden','true');main.append(el('strong',c.name),el('small',(c.manual?'Ручная карточка':'Telegram')+' · '+c.code.slice(0,8)),el('small',visitLabel(c)));right.append(el('strong',String(c.units)+' зан.',c.units<=1?'coach-warning':''),el('small',c.debt>0?'Долг '+rub(c.debt):'Нет долга',c.debt>0?'coach-warning':''));item.append(initial,main,right,el('span','›','coach-client-arrow'));list.append(item)
  }
  if(!filtered.length)list.append(empty('Клиентов не найдено.'));
  for(const b of filters.children){const active=b.dataset.filter===coachFilter;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))}
 };
 for(const [id,label] of choices){const b=btn(label,()=>{coachFilter=id;update()},'coach-filter');b.dataset.filter=id;filters.append(b)}
 search.addEventListener('input',()=>{coachQuery=search.value;update()});root.append(filters,count,list);update();
 if(coachData.templates?.length){
  const archive=el('details',undefined,'profile-disclosure coach-template-list');archive.append(el('summary','Шаблоны программ · '+coachData.templates.length));
  for(const t of coachData.templates){const x=card();x.append(el('h3',t.name),el('p',t.kind==='hyrox'?'Шаблон HYROX':'Силовой шаблон'),action('Удалить шаблон','Удалить только шаблон? Назначенные программы останутся.','template_delete',{kind:t.kind,templateId:t.id}));archive.append(x)}root.append(archive);
 }
}
function renderSchedule(root){
 if(coachEditor){root.append(editor());return}
 root.append(btn('＋ Добавить свободное время',addCoachSlots,'primary'));
 const pending=pendingAttendance();
 if(pending.length){root.append(el('div','Ожидают отметки посещения','day-title'));for(const s of pending)root.append(attendanceCard(s))}
 const start=Date.parse(dayKey(Date.now())+'T00:00:00+11:00')+coachWeek*7*dayms,end=start+7*dayms;
 const bar=el('div',undefined,'week'),prev=btn('‹',()=>{coachWeek=Math.max(0,coachWeek-1);renderCoach()}),next=btn('›',()=>{coachWeek=Math.min(12,coachWeek+1);renderCoach()});prev.disabled=coachWeek<=0;next.disabled=coachWeek>=12;bar.append(prev,el('strong',date(start,{day:'numeric',month:'short'})+' — '+date(end-dayms,{day:'numeric',month:'short'})),next);root.append(bar);
 const slots=coachData.slots.filter(s=>s.at>=start&&s.at<end);if(!slots.length)root.append(empty('Нет занятий в эту неделю.'));
 for(const s of slots){const c=card();c.append(el('h3',cdate(s.at)),el('p',s.client?clientName(s.client)+(s.attended?' · посещено':' · записан'):'Свободно'));
 if(s.at>Date.now()){
  const a=el('div',undefined,'row-actions');if(s.client){const free=freeOptions();if(free.length)a.append(btn('Перенести',()=>showEditor('Перенос записи',[{key:'next',label:'Новое свободное время',options:free}],'move',{code:s.client,slot:s.id},'Сначала согласуй время с клиентом.')))}
  else{if(coachData.clients.length)a.append(btn('Записать клиента',()=>showEditor('Запись клиента',[{key:'code',label:'Клиент',options:coachData.clients.map(c=>[c.code,c.name])}],'book',{slot:s.id})));a.append(action('Удалить','Удалить свободное время?','delete_slot',{slot:s.id}))}c.append(a)
 }root.append(c)}
}
function renderFinance(root){
 const s=coachData.summary,stats=el('div',undefined,'stats');for(const [name,value] of [['Поступления за '+s.month,rub(s.receipts)],['Общая задолженность',rub(s.debt)],['Посещений за месяц',s.visits],['Запросов ИИ за месяц',s.aiRequests]]){const c=el('article');c.append(el('span',name),el('strong',value));stats.append(c)}root.append(stats,el('p','Ручной учёт, не банковская выписка. Запросы ИИ — не сумма расходов.','muted'));
 if(coachData.months?.length){const chart=card();chart.append(el('h2','Последние 6 месяцев'));const max=Math.max(1,...coachData.months.map(x=>Math.max(0,x.receipts)));for(const x of coachData.months){const row=el('div',undefined,'coach-month'),bar=el('progress');bar.max=max;bar.value=Math.max(0,x.receipts);row.append(el('strong',x.month),el('p',rub(x.receipts)+' · посещений: '+x.visits),bar);chart.append(row)}root.append(chart)}
 const debt=coachData.clients.filter(c=>c.debt>0);if(debt.length){root.append(el('h2','К оплате'));for(const c of debt){const x=card();x.append(el('h3',c.name),el('p',rub(c.debt)),btn('Открыть карточку',()=>openCoachClient(c.code,'billing')));root.append(x)}}
 root.append(action('Проверить резервную копию','Проверить или создать сегодняшнюю зашифрованную копию?','backup'));
}
function renderCoach(){
 if(!coachData||!data?.isOwner)return;
 for(const b of document.querySelectorAll('[data-coach-tab]')){const active=b.dataset.coachTab===coachTab;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))}
 const root=rootCoach();root.replaceChildren();
 const toolbar=el('div',undefined,'coach-toolbar');toolbar.append(btn('Обновить',async()=>{if(await coachRequest('coach_dashboard')){coachEditor=null;renderCoach()}},'text-button'));root.append(toolbar);
 if(coachTab==='today')renderCoachToday(root);else if(coachTab==='clients')renderClients(root);else if(coachTab==='schedule')renderSchedule(root);else renderFinance(root);
}
for(const b of document.querySelectorAll('[data-coach-tab]'))b.addEventListener('click',()=>{if(coachBusy)return;if(coachEditor){confirmCoach('Закрыть редактор без сохранения?',()=>coachOpenTab(b.dataset.coachTab));return}coachOpenTab(b.dataset.coachTab)});
