'use strict';
let coachData=null,coachBusy=false,coachTab='clients',coachClient=null,coachWeek=0,coachQuery='',coachEditor=null;
const rootCoach=()=>$('coach-content');
const cs=t=>{$('coach-status').textContent=t||''};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const btn=(text,fn,cls='secondary')=>{const b=el('button',text,cls);b.type='button';b.disabled=coachBusy;b.addEventListener('click',fn);return b};
const card=()=>el('div',undefined,'coach-card');
const empty=text=>el('div',text,'empty');
const nonce=()=>{if(crypto.randomUUID)return crypto.randomUUID();return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5')};
const cdate=at=>date(at,{day:'numeric',month:'short',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clientName=code=>coachData?.clients.find(c=>c.code===code)?.name||'Клиент';
function clearCoach(){coachData=null;coachClient=null;coachEditor=null;rootCoach().replaceChildren()}
async function coachRequest(action,extra={}){
 if(coachBusy||!data?.isOwner)return false;
 coachBusy=true;cs('Загрузка…');for(const b of $('coach').querySelectorAll('button,input,select,textarea'))b.disabled=true;
 try{
  const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...extra}),cache:'no-store'});
  const out=await r.json();if(!r.ok){if(r.status===401||r.status===403){clearCoach();data.isOwner=false;$('coach-nav').hidden=true;$('nav').classList.remove('owner');selectTab('home');status(out.error)}throw Error(out.error||'Ошибка запроса')}
  if(!data?.isOwner)return false;coachData=out.coach;cs(out.message||'');return true;
 }catch(e){cs(e.message||'Ошибка соединения. Перед повтором проверь записи.');return false}
 finally{coachBusy=false;for(const b of $('coach').querySelectorAll('button,input,select,textarea'))b.disabled=false}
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
 const submit=el('button','Сохранить','primary');submit.type='submit';form.append(submit,btn('Отмена',()=>{coachEditor=null;renderCoach()}));
 form.addEventListener('submit',e=>{e.preventDefault();if(coachBusy)return;const values={...base};for(const [k,input] of Object.entries(inputs))values[k]=input.value;
  const message=op==='pack'?'Добавить абонемент: '+values.units+' занятий, '+values.price+' ₽, получено '+values.paid+' ₽?':op==='payment'?'Записать фактически полученные '+values.paid+' ₽?':op==='book'?'Подтвердить согласованную запись?':op==='move'?'Подтвердить согласованный перенос?':'Сохранить изменения?';
  confirmCoach(message,()=>mutate(op,values))
 });wrap.append(form);return wrap;
}
const freeOptions=()=>coachData.slots.filter(s=>s.at>Date.now()&&!s.client).map(s=>[s.id,cdate(s.at)]);
function renderClient(c,root){
 const heading=el('div',undefined,'coach-detail-head');heading.append(btn('‹',()=>{coachClient=null;coachEditor=null;renderCoach()},'coach-back'),el('h2',c.name));root.append(heading);
 const stats=el('div',undefined,'stats');for(const [name,val] of [['Осталось занятий',c.units],['Посещено',c.visits],['Оплачено',rub(c.paid)],['К оплате',rub(c.debt)]]){const a=el('article');a.append(el('span',name),el('strong',val));stats.append(a)}root.append(stats);
 if(coachEditor){root.append(coachEditor.op==='training_plan'?trainingPlanEditor(c):coachEditor.op==='hyrox_plan'?hyroxPlanEditor(c):editor());return}
 const detail=card();detail.append(el('span',c.manual?'Ручная карточка · без Telegram':'Подключён через Telegram','coach-chip'),el('p','Код: '+c.code.slice(0,8)));
 const actions=el('div',undefined,'row-actions');
 actions.append(btn('Изменить имя',()=>showEditor('Имя клиента',[{key:'name',label:'Имя или псевдоним',maxLength:40,value:c.name}],'rename',{code:c.code})),
 btn('Абонемент',()=>showEditor('Добавить абонемент',[{key:'units',label:'Количество занятий',type:'number',min:1,max:100},{key:'price',label:'Стоимость, ₽',type:'number'},{key:'paid',label:'Получено, ₽',type:'number',value:0}],'pack',{code:c.code},'Только ручной учёт. Деньги через приложение не переводятся.')),
 btn('Записать оплату',()=>showEditor('Полученная оплата',[{key:'paid',label:'Сумма, ₽',type:'number',min:1,max:Math.max(1,c.debt)}],'payment',{code:c.code})),
 btn('Назначить программу',()=>showEditor('Программа клиента',[{key:'program',label:'Тренировочный план',multiline:true,maxLength:1800,value:c.program}],'program',{code:c.code},'Не включай медицинские и чувствительные данные.')));
 actions.append(btn('Силовая программа · 1–5 дней',()=>{coachEditor={op:'training_plan'};renderCoach()}),btn('Программа HYROX · 1–5 дней',()=>{coachEditor={op:'hyrox_plan'};renderCoach()}));
 for(const [kind,prop,label] of [['strength','trainingPlan','Силовые'],['hyrox','hyroxPlan','HYROX']]){
  const sources=coachData.clients.filter(x=>x.code!==c.code&&x[prop]).map(x=>[x.code,x.name]);
  if(sources.length)actions.append(btn(label+': копировать план',()=>showEditor('Копировать программу',[{key:'source',label:'Из карточки клиента',options:sources}],'copy_plan',{code:c.code,kind},'Текущий план будет заменён. История тренировок останется.')));
  if(c[prop])actions.append(btn(label+': сохранить шаблон',()=>showEditor('Сохранить шаблон',[{key:'name',label:'Название',maxLength:40}],'template_save',{code:c.code,kind})));
  const templates=(coachData.templates||[]).filter(t=>t.kind===kind).map(t=>[t.id,t.name]);
  if(templates.length)actions.append(btn(label+': назначить шаблон',()=>showEditor('Назначить шаблон',[{key:'templateId',label:'Шаблон',options:templates}],'template_apply',{code:c.code,kind},'Текущий план будет заменён.')));
 }

 const free=freeOptions();if(free.length)actions.append(btn('Записать на тренировку',()=>showEditor('Выбрать время',[{key:'slot',label:'Свободное время',options:free}],'book',{code:c.code})));
 if(c.manual)actions.append(action('Посещение без записи','Подтвердить одно уже проведённое занятие? Если оно есть в расписании, отметь посещение там.','manual_visit',{code:c.code,nonce:nonce()}));
 detail.append(actions);root.append(detail);if(c.progress){const p=card();p.append(el('h3','Активность (с согласия)'),el('p','Неделя с '+c.progress.week+' · силовые: '+c.progress.strength+' дн. · HYROX: '+c.progress.hyrox+' дн.'),el('p','Обновлено: '+cdate(c.progress.at)));root.append(p)}
 if(c.program){const p=card();p.append(el('h3','Программа'),el('p',c.program,'program'));root.append(p)}
 if(c.trainingPlan){const p=card();p.append(el('h3','Силовые · '+c.trainingPlan.title));const days=planDays(c.trainingPlan);for(const [i,d] of days.entries()){const group=el('details',undefined,'program-day-editor');group.append(el('summary','День '+(i+1)+' · '+d.title));for(const x of d.exercises)group.append(el('p',planExerciseText(x)));p.append(group)}p.append(action('Убрать план','Удалить назначенный план? История клиента останется.','training_plan_clear',{code:c.code}));root.append(p)}
 if(c.hyroxPlan){const p=card();p.append(el('h3','HYROX · '+c.hyroxPlan.title));for(const [i,d] of c.hyroxPlan.days.entries()){const group=el('details',undefined,'program-day-editor');group.append(el('summary','День '+(i+1)+' · '+d.title));for(const x of d.blocks)group.append(el('p',hyroxBlockText(x)));p.append(group)}p.append(action('Убрать план HYROX','Удалить только программу HYROX? Силовая программа и история останутся.','hyrox_plan_clear',{code:c.code}));root.append(p)}
 const bookings=card();bookings.append(el('h3','Ближайшие тренировки'));const upcoming=coachData.slots.filter(s=>s.client===c.code&&s.at>Date.now());
 if(!upcoming.length)bookings.append(el('p','Записей пока нет.'));for(const s of upcoming)bookings.append(el('p',cdate(s.at)));root.append(bookings);
 const history=card();history.append(el('h3','История операций'));
 for(const e of c.history){history.append(el('p',e.date+' · '+({pack:'Абонемент '+e.units+' занятий',payment:'Оплата',visit:e.units?'Посещение · списано 1':'Посещение · без списания',void:'Отмена записи'}[e.kind]||'Операция')+(e.paid?' · '+rub(e.paid):'')))}
 if(!c.history.length)history.append(el('p','Операций пока нет.'));
 if(c.voidable)history.append(action('Отменить последнюю оплату или абонемент','Отменить последнюю финансовую запись? Это корректировка учёта, не возврат денег.','void',{code:c.code,target:c.voidable,nonce:nonce()}));
 root.append(history)
}
function renderClients(root){
 const c=coachData.clients.find(c=>c.code===coachClient);if(c){renderClient(c,root);return}
 if(coachEditor){root.append(editor());return}
 for(const t of coachData.templates||[]){const x=card();x.append(el('h3',t.name),el('p',t.kind==='hyrox'?'Шаблон HYROX':'Силовой шаблон'),action('Удалить шаблон','Удалить только шаблон? Назначенные программы останутся.','template_delete',{kind:t.kind,templateId:t.id}));root.append(x)}
 root.append(btn('＋ Добавить клиента',()=>showEditor('Новый клиент',[{key:'name',label:'Согласованное имя или псевдоним',maxLength:40}],'new_client',{},'Ручная карточка — Telegram не требуется. Не указывай контакты, документы или медицинские сведения.'),'primary'));
 const search=el('input',undefined,'coach-search');search.placeholder='Поиск по имени или коду';search.value=coachQuery;root.append(search);
 const list=el('div',undefined,'coach-stack');const update=()=>{list.replaceChildren();const filtered=coachData.clients.filter(c=>(c.name+' '+c.code).toLowerCase().includes(coachQuery.toLowerCase()));for(const c of filtered){const item=card();item.append(el('h3',c.name),el('p',(c.manual?'Ручная карточка':'Telegram')+' · '+c.code.slice(0,8)),el('p','Осталось: '+c.units+' · К оплате: '+rub(c.debt),'strong'),btn('Открыть карточку',()=>{coachClient=c.code;renderCoach()}));list.append(item)}if(!filtered.length)list.append(empty('Клиентов не найдено.'))};search.addEventListener('input',()=>{coachQuery=search.value;update()});update();root.append(list)
}
function renderSchedule(root){
 if(coachEditor){root.append(editor());return}
 root.append(btn('＋ Добавить свободное время',()=>showEditor('Расписание',[{key:'times',label:'Дата и время по Сахалину',multiline:true,maxLength:1800,placeholder:dayKey(Date.now()+dayms)+' 10:00, 14:00\n'+dayKey(Date.now()+2*dayms)+' 09:00'}],'slots_add',{},'Каждая дата с новой строки. Формат ГГГГ-ММ-ДД ЧЧ:ММ, ЧЧ:ММ.'),'primary'));
 const pending=coachData.slots.filter(s=>s.client&&!s.attended&&s.at<=Date.now()).sort((a,b)=>b.at-a.at);
 if(pending.length){root.append(el('div','Ожидают отметки посещения','day-title'));for(const s of pending){const c=card();c.append(el('h3',clientName(s.client)),el('p',cdate(s.at)),action('Отметить посещение','Подтвердить проведённую тренировку? Будет списано не более одного занятия.','attend',{code:s.client,slot:s.id}));root.append(c)}}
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
 const debt=coachData.clients.filter(c=>c.debt>0);if(debt.length){root.append(el('h2','К оплате'));for(const c of debt){const x=card();x.append(el('h3',c.name),el('p',rub(c.debt)),btn('Открыть карточку',()=>{coachTab='clients';coachClient=c.code;renderCoach()}));root.append(x)}}
 root.append(action('Проверить резервную копию','Проверить или создать сегодняшнюю зашифрованную копию?','backup'));
}
function renderCoach(){
 if(!coachData||!data?.isOwner)return;
 for(const b of document.querySelectorAll('[data-coach-tab]'))b.classList.toggle('active',b.dataset.coachTab===coachTab);
 const root=rootCoach();root.replaceChildren();
 const toolbar=el('div',undefined,'section-title');toolbar.append(el('span',coachTab==='clients'?'Клиентов: '+coachData.clients.length:'', 'muted'),btn('Обновить',async()=>{if(await coachRequest('coach_dashboard')){coachEditor=null;renderCoach()}},'text-button'));root.append(toolbar);
 if(coachTab==='clients')renderClients(root);else if(coachTab==='schedule')renderSchedule(root);else renderFinance(root);
}
for(const b of document.querySelectorAll('[data-coach-tab]'))b.addEventListener('click',()=>{if(coachBusy)return;coachTab=b.dataset.coachTab;coachClient=null;coachEditor=null;renderCoach()});
