'use strict';
let coachData=null,coachBusy=false,coachTab='today',coachClient=null,coachClientTab='overview',coachScheduleDay=null,coachClientReturn=null,coachPendingOpen=false,coachQuery='',coachFilter='all',coachClientSort='default',coachEditor=null,coachProgressGeneration=0,coachTemplatesOpen=false,coachDeckMode='cards',coachDeckCode=null,coachPhotoGeneration=0;
let coachFinanceMonth=null,coachFinancePeriod='month',coachFinanceFilter='attention',coachFinanceQuery='';
// Memory-only snapshot for the signed owner. Never persist client records to disk.
const COACH_FRESH_MS=20000;
let coachLiveClockStop=null;
const stopCoachLiveClock=()=>{coachLiveClockStop?.();coachLiveClockStop=null};
let coachDataAt=0,coachDataSession=null,coachReadEpoch=0,coachBackground=null,coachDeckGestureActive=false;
const coachVisible=()=>typeof tab==='undefined'||tab==='coach';
const coachRefreshSafe=()=>!coachEditor&&!['progress','report','insights','weekfact'].includes(coachClientTab)&&coachTab!=='ai-usage';
const coachSameSnapshot=(a,b)=>{
 if(!a||!b)return false;
 const {now:oldTime,...old}=a,{now:newTime,...fresh}=b;
 // A booked slot becoming due or a new Sakhalin day can change the screen
 // even when the underlying stored record remains identical.
 if(Number.isFinite(oldTime)&&Number.isFinite(newTime)&&(dayKey(oldTime)!==dayKey(newTime)||a.slots.some(s=>s.at>oldTime&&s.at<=newTime)))return false;
 return JSON.stringify(old)===JSON.stringify(fresh);
};
// Attendance is the owner's operational record (not a client's consented diary).
// Keep at most six short-lived reads in RAM, scoped to the signed owner and
// snapshot. Shared weights are only versioned within the current visible view.
const coachAttendanceCache=new Map(),coachAttendancePending=new Map();
let coachHistoryEpoch=0,coachAttendanceSession=null,coachClearStrengthRead=null,coachProgressLifecycle=null;
const COACH_ATTENDANCE_MS=15000;
function clearCoachHistoryReads(){
 coachHistoryEpoch++;coachAttendanceSession=null;coachAttendanceCache.clear();coachAttendancePending.clear();coachClearStrengthRead?.();
}
function coachHistoryCurrent(session){return !!session&&tg?.initData===session&&data?.isOwner&&!data.limited&&(!coachDataSession||coachDataSession===session)&&coachVisible()&&!document.hidden}
function coachAttendanceRead(code,force=false){
 const session=typeof tg!=='undefined'?tg?.initData:null;
 if(!coachHistoryCurrent(session)||!coachData?.clients.some(c=>c.code===code))return Promise.reject(Error('Карточка недоступна.'));
 if(coachAttendanceSession!==session){clearCoachHistoryReads();coachAttendanceSession=session}
 const now=Date.now(),entry=coachAttendanceCache.get(code),snapshot=coachData,epoch=coachHistoryEpoch;
 const valid=()=>coachHistoryCurrent(session)&&epoch===coachHistoryEpoch&&coachData===snapshot&&snapshot.clients.some(c=>c.code===code);
 if(!force&&entry&&entry.snapshot===snapshot&&now>=entry.at&&now<entry.until&&entry.day===dayKey(now)){
  coachAttendanceCache.delete(code);coachAttendanceCache.set(code,entry);return Promise.resolve(entry.value);
 }
 coachAttendanceCache.delete(code);
 if(coachAttendancePending.has(code))return coachAttendancePending.get(code);
 const pending=(async()=>{
  const r=await coachDashboardFetch(session,'coach_athlete_progress',{code,mode:'attendance'}),out=await r.json();
  if(!valid())throw Error('Карточка изменилась. Обнови данные.');
  if(!r.ok)throw Error(out.error||'Не удалось загрузить посещения.');
  if(!Array.isArray(out.visits)||!Array.isArray(out.slots))throw Error('Не удалось загрузить посещения.');
  // A future booking becoming due must not retain yesterday's/pending state.
  const next=snapshot.slots.filter(s=>s.client===code&&s.at>now).reduce((min,s)=>Math.min(min,s.at),Infinity);
  const until=Math.min(now+COACH_ATTENDANCE_MS,next);
  if(Date.now()<until&&dayKey(Date.now())===dayKey(now)){
   coachAttendanceCache.set(code,{snapshot,value:out,until,at:now,day:dayKey(now)});
   while(coachAttendanceCache.size>6)coachAttendanceCache.delete(coachAttendanceCache.keys().next().value);
  }
  return out;
 })();
 coachAttendancePending.set(code,pending);
 const cleanup=()=>{if(coachAttendancePending.get(code)===pending)coachAttendancePending.delete(code)};
 pending.then(cleanup,cleanup);return pending;
}
const coachPhotoCache=new Map(),coachPhotoPending=new Map();let coachPhotoEpoch=0;
function cancelCoachPhotoRequests(keep=new Set()){
 for(const [code,job] of coachPhotoPending)if(!keep.has(code)){coachPhotoPending.delete(code);job.controller?.abort()}
}
function clearCoachPhotos(){coachPhotoEpoch++;coachPhotoCache.clear();cancelCoachPhotoRequests()}
function retainCoachPhotos(next,session){
 if(coachDataSession!==session||!coachData){clearCoachPhotos();return}
 // Reuse bytes, never authorization. Any new display still calls the server,
 // which checks consent and returns the current photo version.
 coachPhotoEpoch++;cancelCoachPhotoRequests();
 const old=new Map(coachData.clients.map(c=>[c.code,c])),fresh=new Map(next.clients.map(c=>[c.code,c]));
 for(const [code] of coachPhotoCache){
  const a=old.get(code),b=fresh.get(code);
  if(!a||!b||!coachPhotoEnabled(b)||a.customPhoto!==b.customPhoto||a.photoShared!==b.photoShared||a.manual!==b.manual)coachPhotoCache.delete(code);
 }
}
// Preserve uncertain attempts across reopening a coach screen, but never
// across signed Telegram sessions. No persistence or new client data storage.
const coachAITrackers=new Map();let coachAITrackerSession=null;
function clearCoachAITrackers(){coachAITrackers.clear();coachAITrackerSession=null}
function coachAITracker(scope){
 if(typeof createAIRequestTracker!=='function'||typeof tg==='undefined'||!tg?.initData)return null;
 if(coachAITrackerSession!==tg.initData){clearCoachAITrackers();coachAITrackerSession=tg.initData}
 let tracker=coachAITrackers.get(scope);
 if(!tracker)tracker=createAIRequestTracker();
 coachAITrackers.delete(scope);coachAITrackers.set(scope,tracker);
 while(coachAITrackers.size>8)coachAITrackers.delete(coachAITrackers.keys().next().value);
 return tracker;
}
const rootCoach=()=>$('coach-content');
const cs=t=>{$('coach-status').textContent=t||''};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const btn=(text,fn,cls='secondary')=>{const b=el('button',text,cls);b.type='button';b.disabled=coachBusy;b.addEventListener('click',fn);return b};
const card=()=>el('div',undefined,'coach-card');
const empty=text=>el('div',text,'empty');
const nonce=()=>{if(crypto.randomUUID)return crypto.randomUUID();return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5')};
const cdate=at=>date(at,{day:'numeric',month:'short',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clientName=code=>coachData?.clients.find(c=>c.code===code)?.name||'Клиент';
function clearCoach(){stopCoachLiveClock();clearCoachHistoryReads();coachClearStrengthRead=null;coachProgressLifecycle=null;clearCoachAITrackers();if(typeof clearCoachExerciseLibrary==='function')clearCoachExerciseLibrary();coachDeckGestureActive=false;coachReadEpoch++;coachBackground=null;coachDataAt=0;coachDataSession=null;coachFinanceMonth=null;coachFinancePeriod='month';coachFinanceFilter='attention';coachFinanceQuery='';clearCoachPhotos();coachProgressGeneration++;coachPhotoGeneration++;coachDeckCode=null;coachDeckMode='cards';coachData=null;coachClient=null;coachClientTab='overview';coachEditor=null;coachTab='today';coachScheduleDay=null;coachClientReturn=null;coachPendingOpen=false;coachClientSort='default';coachTemplatesOpen=false;rootCoach().replaceChildren()}
function coachAccessLost(message){
 clearCoach();data.isOwner=false;$('coach-nav').hidden=true;if(typeof renderProfileRole==='function')renderProfileRole(false);selectTab('home');status(message);
}
function coachDashboardFetch(session,action='coach_dashboard',extra={}){
 return appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:session,action,...extra}),cache:'no-store'});
}
function coachValidSnapshot(out){return out?.coach&&Array.isArray(out.coach.clients)&&Array.isArray(out.coach.slots)&&out.coach.summary}
function acceptCoachSnapshot(out,session){
 clearCoachHistoryReads();retainCoachPhotos(out.coach,session);coachData=out.coach;coachDataAt=Date.now();coachDataSession=session;
 Promise.resolve().then(coachLiveSyncPending);
}
async function coachRequest(action,extra={}){
 if(coachBusy||!data?.isOwner||!tg?.initData)return false;
 const session=tg.initData,epoch=++coachReadEpoch,current=()=>epoch===coachReadEpoch&&data?.isOwner&&tg.initData===session;
 coachBackground=null;clearCoachHistoryReads();if(action!=='coach_dashboard')coachDataAt=0;
 coachBusy=true;cs('Загрузка…');const controls=[...$('coach').querySelectorAll('button,input,select,textarea')].map(b=>[b,b.disabled]);for(const [b] of controls)b.disabled=true;
 try{
  const r=await coachDashboardFetch(session,action,extra),out=await r.json();
  if(!current())return false;
  if(!r.ok){if(r.status===401||r.status===403){coachAccessLost(out.error);return false}throw Error(out.error||'Ошибка запроса')}
  if(!coachValidSnapshot(out))throw Error('Не удалось получить данные кабинета.');
  acceptCoachSnapshot(out,session);cs(out.message||'');if(action==='coach_action'&&typeof gsUI!=='undefined')gsUI.feedback('success');return true;
 }catch(e){if(current())cs(e.message||'Ошибка соединения. Перед повтором проверь записи.');return false}
 finally{coachBusy=false;for(const [b,disabled] of controls)if(b.isConnected)b.disabled=disabled}
}
async function refreshCoachInBackground(){
 if(!data?.isOwner||typeof tg==='undefined'||!tg?.initData||!coachData||coachDataSession!==tg.initData||coachBusy||!coachVisible()||!coachRefreshSafe()||document.hidden)return;
 if(Date.now()-coachDataAt<COACH_FRESH_MS||coachBackground)return;
 const session=tg.initData,epoch=coachReadEpoch,view=coachProgressGeneration,photoView=coachPhotoGeneration,ticket={};
 coachBackground=ticket;
 const current=()=>coachBackground===ticket&&epoch===coachReadEpoch&&data?.isOwner&&tg.initData===session;
 const paintable=()=>current()&&coachVisible()&&!document.hidden&&coachRefreshSafe()&&!coachDeckGestureActive&&view===coachProgressGeneration&&photoView===coachPhotoGeneration&&!(document.activeElement?.matches?.('input,textarea,select,[contenteditable="true"]')&&rootCoach().contains?.(document.activeElement));
 try{
  const revision=coachData.revision;
  const r=await coachDashboardFetch(session,'coach_dashboard',revision?{knownRevision:revision}:{}),out=await r.json();
  if(!current())return;
  if(!r.ok){if(r.status===401||r.status===403){coachAccessLost(out.error);return}throw Error(out.error||'Обновление недоступно.')}
  if(out.unchanged===true){
   if(!revision||out.revision!==revision||!Number.isFinite(out.now))throw Error('Не удалось получить данные кабинета.');
   if(paintable()&&coachData.revision===revision){coachDataAt=Date.now();coachData.now=out.now;cs('')}
   return;
  }
  if(!coachValidSnapshot(out))throw Error('Не удалось получить данные кабинета.');
  // If the user navigated, started typing/swiping or opened an editor, keep their
  // screen and event handlers intact. Refresh on the next safe entry instead.
  if(!paintable())return;
  if(coachSameSnapshot(coachData,out.coach)){coachDataAt=Date.now();coachData.now=out.coach.now;cs('');return}
  acceptCoachSnapshot(out,session);cs('');renderCoach();
 }catch(e){if(paintable())cs('Не удалось обновить. Показаны последние данные.')}
 finally{if(coachBackground===ticket)coachBackground=null}
}
async function loadCoach(){
 if(!data?.isOwner||!tg?.initData||coachBusy)return;
 if(coachData&&coachDataSession!==tg.initData)clearCoach();
 if(coachEditor&&coachData){if(coachEditor.op==='live_session')coachLiveSyncPending();if(coachEditor.op==='weekplan'&&!coachEditor.aiBusy||coachEditor.op==='live_session'&&!coachEditor.saveBusy)renderCoach();return;}
 const contact=typeof coachContactEntry!=='undefined'&&coachContactEntry;
 if(coachData&&!contact){
  coachLiveSyncPending();
  if(coachRefreshSafe())renderCoach();
  return refreshCoachInBackground();
 }
 if(await coachRequest('coach_dashboard')){
  if(typeof coachContactEntry!=='undefined'&&coachContactEntry){coachTab='clients';coachDeckMode='cards';coachDeckCode=coachData.clients.some(c=>c.code===coachContactEntry)?coachContactEntry:null;coachQuery='';coachFilter='all';coachClient=null;coachContactEntry=null}
  if(coachVisible())renderCoach();
 }
}
async function mutate(op,extra={},onSaved){
 if(await coachRequest('coach_action',{op,confirm:true,...extra})){onSaved?.();coachEditor=null;renderCoach();return true}return false;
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
 if(op==='new_client'){
  wrap.append(coachContactControls(null,wrap,coachEditor),btn('Отмена',()=>{coachEditor=null;renderCoach()},'text-button'));return wrap;
 }
 const form=el('form',undefined,'coach-form'),inputs={};
 for(const field of fields){
  const lab=el('label',field.label),input=el(field.options?'select':field.multiline?'textarea':'input');
  if(field.options){for(const [value,name] of field.options){const option=el('option',name);option.value=value;input.append(option)}}else if(!field.multiline){input.type=field.type||'text';if(field.type==='number'){input.min=field.min??0;input.max=field.max??1000000;input.step=field.step??1}else if(field.type==='date'){input.min=field.min;input.max=field.max}}
  input.required=field.required!==false;if(field.maxLength)input.maxLength=field.maxLength;if(field.placeholder)input.placeholder=field.placeholder;if(field.value!==undefined)input.value=field.value;inputs[field.key]=input;lab.append(input);form.append(lab);
 }
 if(op==='pack'){
  const balance=el('div',undefined,'coach-payment-preview'),amount=el('strong');
  const update=()=>{const price=Number(inputs.price.value),paid=Number(inputs.paid.value);amount.textContent=String(inputs.price.value??'').trim()===''?'—':Number.isFinite(price)&&Number.isFinite(paid)&&price>=paid&&paid>=0?rub(price-paid):'Проверь сумму';};
  balance.append(el('span','К оплате по этому абонементу'),amount);form.append(balance);
  inputs.price.addEventListener('input',update);inputs.paid.addEventListener('input',update);update();
 }
 if(op==='rename')wrap.append(coachContactControls(inputs.name,form,coachEditor));
 const submit=el('button',op==='contact'?'Отправить':'Сохранить','primary');submit.type='submit';form.append(submit,btn('Отмена',()=>{coachEditor=null;renderCoach()}));
 form.addEventListener('submit',e=>{e.preventDefault();if(coachBusy)return;const values={...base};for(const [k,input] of Object.entries(inputs))values[k]=input.value;
  if(op==='pack'&&Number(values.paid)>Number(values.price)){cs('Оплата не может превышать стоимость абонемента.');return}
  if(op==='template_apply'||op==='copy_plan'){
   const target=coachData.clients.find(c=>c.code===values.code);
   if(!target){cs('Клиент недоступен. Обнови кабинет.');return}
   if(values.kind==='strength'&&Object.hasOwn(target,'trainingPlanVersion'))values.expectedPlanVersion=target.trainingPlanVersion;
   if(values.kind==='hyrox')values.expectedPlanId=target.hyroxPlan?.id??null;
   if(values.kind==='running')values.expectedVersion=target.runVersion;
  }
  const message=op==='book_repeat'?'Создать еженедельную серию на '+values.weeks+' недель? Клиент получит уведомление, если подключён Telegram.':op==='balance_adjust'?'Изменить остаток занятий на '+values.units+'? Оплаты и посещения не изменятся.':op==='receipt_edit'?'Исправить поступление клиента «'+clientName(values.code)+'» на '+values.paid+' ₽'+financeConfirmDetails(values)+'? Абонемент и посещения сохранятся.':op==='run_workout_save'?'Сохранить беговую тренировку клиента «'+clientName(values.code)+'» на '+values.date+'?':op==='run_workout_result'?'Записать результат пробежки клиента «'+clientName(values.code)+'»? Абонемент не изменится.':op==='contact'?'Отправить сообщение клиенту «'+title+'» через бота?':op==='pack'?'Добавить абонемент клиенту «'+clientName(values.code)+'»: '+values.units+' занятий, '+values.price+' ₽, получено '+values.paid+' ₽'+financeConfirmDetails(values)+'?':op==='payment'?'Записать фактически полученные '+values.paid+' ₽ от клиента «'+clientName(values.code)+'»'+financeConfirmDetails(values)+'?':op==='tariff_set'?'Сохранить тариф клиента «'+clientName(values.code)+'»: '+values.units+' занятий за '+values.price+' ₽? Оплата не записывается.':op==='book'?'Подтвердить согласованную запись?':op==='move'?'Подтвердить согласованный перенос?':op==='template_apply'?'Назначить шаблон клиенту «'+clientName(values.code)+'»? '+(values.kind==='running'?'Беговые записи будут добавлены без замены существующих. ':'Текущая программа этого направления будет заменена. ')+(values.clearWeights?'Силовые веса будут пустыми.':'Проверь параметры перед назначением.'):op==='template_save'?'Сохранить программу клиента «'+clientName(values.code)+'» как шаблон?':'Сохранить изменения?';
  confirmCoach(message,()=>mutate(op,values))
 });wrap.append(form);return wrap;
}
const freeOptions=()=>coachData.slots.filter(s=>s.at>Date.now()&&!s.client).map(s=>[s.id,cdate(s.at)]);
function openCoachClient(code,section='overview'){
 coachClientReturn=['schedule','today','programs','settings','finance','subscriptions'].includes(coachTab)?coachTab:null;coachDeckCode=code;coachTemplatesOpen=false;coachTab='clients';coachClient=code;coachClientTab=section;coachEditor=null;renderCoach();
}
function coachOpenTab(name){
 if(name!=='clients')clearCoachPhotos();coachTemplatesOpen=false;coachTab=name;coachClient=null;coachClientReturn=null;coachClientTab='overview';coachEditor=null;renderCoach();refreshCoachInBackground();
}
// Only two entry points. Native phone picker when exposed, otherwise the
// owner's private bot chat can receive one contact chosen using Telegram's attachment menu.
function coachContactName(value){
 return String(value||'').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,40);
}
function coachPickContactLink(kind,target){
 const safe=/^[a-f0-9]{16}$/.test(target||'')?'_'+target:'';
 const url='https://t.me/rashid1987_coach40_helper_bot?start=gsport_'+kind+safe;
 try{if(tg?.openTelegramLink){tg.openTelegramLink(url);return}}catch{}
 window.location.href=url;
}
function coachContactControls(input,host,editorRef){
 const box=el('div',undefined,'coach-contact-tools'),target=editorRef.op==='rename'?editorRef.base.code:null;
 const active=()=>coachEditor===editorRef&&host.isConnected!==false&&data?.isOwner&&coachTab==='clients'&&(typeof tab==='undefined'||tab==='coach');
 let picking=false;
 const choose=value=>{
  const name=coachContactName(value);
  if(!active()||coachBusy)return;
  if(!name||/@|\d{5,}/u.test(name)){cs('Выбери контакт с именем, а не только с номером.');return}
  if(input){input.value=name;input.focus?.();cs('Проверь имя и сохрани карточку.');return}
  confirmCoach('Добавить клиента «'+name+'»? Сохраняется только имя.',()=>{
   if(!active()||coachBusy)return;
   mutate('new_client',{name,nonce:editorRef.base.nonce},()=>{
    coachDeckMode='cards';coachQuery='';coachFilter='all';coachDeckCode=coachData.clients.find(c=>c.name===name)?.code||null;
   });
  });
 };
 const telegramButton=btn('Контакты Telegram',()=>{if(active()&&!coachBusy&&!picking)coachPickContactLink('client',target)},'secondary');
 const phone=btn('Контакты телефона',async()=>{
  if(coachBusy||!active()||picking)return;
  if(typeof navigator==='undefined'||typeof navigator.contacts?.select!=='function'){coachPickContactLink('phone',target);return}
  picking=true;phone.disabled=true;telegramButton.disabled=true;
  try{const picked=await navigator.contacts.select(['name'],{multiple:false});if(!active())return;const name=Array.isArray(picked?.[0]?.name)?picked[0].name[0]:null;if(name)choose(name)}
  catch(e){if(active()&&e.name!=='AbortError')coachPickContactLink('phone',target)}
  finally{picking=false;if(active()){phone.disabled=coachBusy;telegramButton.disabled=coachBusy}}
 },'secondary');
 box.append(telegramButton,phone);
 const help=el('small','Выбери один контакт. Если телефонная книга недоступна в Mini App, откроется личный чат с ботом. В карточке сохраняется только имя.','coach-contact-help');box.append(help);return box;
}
function addCoachClient(){
 coachTab='clients';coachClient=null;coachClientTab='overview';
 showEditor('Новый клиент',[],'new_client');
}
function addCoachSlots(selected){
 const today=dayKey(Date.now()),day=typeof selected==='string'&&selected>=today?selected:today;
 coachScheduleDay=day;coachTab='schedule';coachClient=null;coachClientReturn=null;coachClientTab='overview';
 showEditor('Добавить свободное время',[{key:'times',label:'Дата и время по Сахалину',multiline:true,maxLength:1800,value:day+' ',placeholder:day+' 10:00, 14:00'}],'slots_add',{},'Впиши время после даты (например, 10:00, 14:00). Для нескольких дней добавь строки с датами. Только будущее время в пределах 90 дней.');
}
function coachStats(items,cls='stats'){
 const stats=el('div',undefined,cls);for(const [name,val] of items){const a=el('article');a.append(el('span',name),el('strong',val));stats.append(a)}return stats;
}
function pendingAttendance(){return coachData.slots.filter(s=>s.client&&!s.attended&&!s.missed&&s.at<=Date.now()).sort((a,b)=>b.at-a.at)}
function missedAction(s,clear=false){return action(clear?'Снять пропуск':'Отметить пропуск',clear?'Снять отметку пропуска? Запись снова будет ожидать отметки.':'Подтвердить, что клиент не посетил тренировку? Абонемент не изменится.',clear?'missed_clear':'missed',{code:s.client,slot:s.id})}
function attendanceCard(s){
 const c=card();c.classList.add('coach-attendance');const h=el('div',undefined,'coach-row-head');h.append(el('h3',clientName(s.client)),el('span',cdate(s.at),'coach-time'));c.append(h,action('Отметить посещение','Подтвердить проведённую тренировку? Будет списано не более одного занятия.','attend',{code:s.client,slot:s.id,...(Object.hasOwn(s,'visitVersion')?{expectedVersion:s.visitVersion}:{})}),missedAction(s));return c;
}
// Attendance and diary activity are distinct. A past booking without a mark
// is not a confirmed absence; never debit or notify anyone from this dashboard.
function coachActivityModel(clients,slots,now){
 const today=dayKey(now),week=dayKey(coachMonday(today));
 return {recent:clients.filter(c=>visitFilter(c,'recent',today)).length,inactive:clients.filter(c=>visitFilter(c,'inactive',today)).length,unmarked:clients.filter(c=>visitFilter(c,'unmarked',today)).length,
  pending:slots.filter(s=>s.client&&!s.attended&&!s.missed&&s.at<=now).length,missed:slots.filter(s=>s.client&&s.missed&&!s.attended&&s.at<=now&&dayKey(s.at)>=dayKey(now-6*dayms)).sort((a,b)=>b.at-a.at),shared:clients.filter(c=>!c.manual&&c.strengthShared===true),
  snapshots:clients.filter(c=>!c.manual&&c.progress?.week===week).length};
}
function coachActivityPanel(now){
 const stats=coachActivityModel(coachData.clients,coachData.slots,now),panel=el('div',undefined,'coach-card ca-insights');
 panel.append(el('h2','Активность клиентов'),el('small','Посещения клуба за 7 дней','muted'));
 const tiles=el('div',undefined,'ca-tiles');
 for(const [filter,label,value] of [['recent','Посещали',stats.recent],['inactive','Пауза 7+ дней',stats.inactive],['unmarked','Без отметок',stats.unmarked]]){
  const b=btn(undefined,()=>{coachFilter=filter;coachQuery='';coachOpenTab('clients')},'ca-tile');
  b.append(el('strong',String(value)),el('span',label));b.setAttribute('aria-label',label+': '+value);tiles.append(b);
 }
 panel.append(tiles);
 if(stats.pending){
  const pending=btn('Прошедшие записи без отметки · '+stats.pending,()=>{coachScheduleDay=dayKey(Date.now());coachPendingOpen=true;coachOpenTab('schedule')},'secondary ca-pending');
  panel.append(pending,el('small','Это неподтверждённые записи, а не установленные пропуски.','muted'));
 }
 const misses=el('details',undefined,'ca-rec-panel');misses.append(el('summary','Подтверждённые пропуски · '+stats.missed.length));
 if(!stats.missed.length)misses.append(el('p','За последние 7 дней подтверждённых пропусков нет.','muted'));
 for(const s of stats.missed){
  const row=btn(undefined,()=>{coachScheduleDay=dayKey(s.at);coachOpenTab('schedule')},'ca-record-row'),meta=el('span',undefined,'ca-record-meta');
  meta.append(el('strong',clientName(s.client)),el('small',cdate(s.at)));row.append(meta,el('span','›','ca-record-score'));misses.append(row);
 }
 panel.append(misses);
 panel.append(el('small','Сводки клиентов за текущую неделю: '+stats.snapshots+' (обновляются самими клиентами).','muted'));
 const records=el('details',undefined,'ca-rec-panel'),content=el('div',undefined,'ca-records'),notice=el('p','Доступ к рабочим весам разрешили: '+stats.shared.length+'.','muted');
 records.append(el('summary','Личные рекорды за 7 дней'),notice);
 if(!stats.shared.length){panel.append(records);return panel}
 const controls=el('div',undefined,'ca-record-controls'),generation=coachProgressGeneration,perPage=6;
 let page=0,loading=false;
 const current=()=>data?.isOwner&&generation===coachProgressGeneration&&coachTab==='settings'&&(typeof tab==='undefined'||tab==='coach');
 const refresh=btn('Проверить рекорды',()=>load(0),'secondary');
 const prev=btn('‹ Назад',()=>load(page-1),'secondary'),next=btn('Далее ›',()=>load(page+1),'secondary');
 prev.hidden=next.hidden=true;controls.append(refresh,prev,next);
 async function load(index){
  if(!current()||loading||coachBusy||index<0||index*perPage>=stats.shared.length)return;
  loading=true;page=index;refresh.disabled=prev.disabled=next.disabled=true;
  content.replaceChildren();notice.textContent='Проверяем доступ и сохранённые тренировки…';
  const chunk=stats.shared.slice(index*perPage,(index+1)*perPage);
  const found=await Promise.all(chunk.map(async c=>{
   try{
    const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'coach_strength_progress',code:c.code})}),out=await r.json();
    if(!r.ok||!Array.isArray(out.sessions)||typeof strengthProgressModel!=='function')return {c,unavailable:true};
    const today=dayKey(now),m=strengthProgressModel(out.sessions,today,7,strengthProgressExercise);
    const latest=out.sessions.map(s=>s.date).filter(d=>typeof d==='string'&&d<=today).sort().at(-1);
    return {c,records:m.newRecords,count:m.count,latest};
   }catch{return {c,unavailable:true}}
  }));
  if(!current())return;
  loading=false;refresh.disabled=false;prev.hidden=page===0;next.hidden=(page+1)*perPage>=stats.shared.length;
  prev.disabled=prev.hidden;next.disabled=next.hidden;refresh.textContent='Обновить рекорды';
  notice.textContent='Клиенты '+(index*perPage+1)+'–'+(index*perPage+chunk.length)+' из '+stats.shared.length+'.';
  for(const x of found.sort((a,b)=>(b.records??-1)-(a.records??-1)||a.c.name.localeCompare(b.c.name,'ru'))){
   const row=btn(undefined,()=>openCoachClient(x.c.code,'progress'),'ca-record-row');
   const meta=el('span',undefined,'ca-record-meta');meta.append(el('strong',x.c.name),el('small',x.unavailable?'Доступ закрыт или недоступен':x.count+' трен. за 7 дней'+(x.latest?' · '+x.latest.split('-').reverse().join('.'):'· Нет записей')));
   row.append(meta,el('span',x.unavailable?'—':x.records+' ★',x.records?'ca-record-score earned':'ca-record-score'));row.setAttribute('aria-label','Прогресс клиента '+x.c.name);content.append(row);
  }
  content.append(el('p','★ Число упражнений с улучшенным прежним максимумом. Нет данных — не значит, что клиент не тренировался.','muted'));
 }
 records.append(controls,content);panel.append(records);return panel;
}
function coachMonitorPanel(now){
 const panel=card();panel.classList.add('gs-ai-monitor');
 panel.append(el('h2','GS AI COACH'),el('small','Кому уделить внимание','muted'));
 const clients=coachData.clients,missed=new Set(coachData.slots.filter(s=>s.client&&s.missed&&!s.attended&&s.at<=now&&s.at>=now-7*86400000).map(s=>s.client));
 const focus=clients.map(c=>{
  const reasons=[];
  if(c.recovery?.latest?.score==='tired')reasons.push('Последняя самооценка: усталость / плохое самочувствие');
  if(missed.has(c.code))reasons.push('Подтверждённый пропуск за 7 дней');
  if(visitFilter(c,'inactive',dayKey(now)))reasons.push('Нет отмеченного посещения 7+ дней');
  return {c,reasons};
 }).filter(x=>x.reasons.length).sort((a,b)=>b.reasons.length-a.reasons.length||a.c.name.localeCompare(b.c.name,'ru'));
 if(!focus.length)panel.append(el('p','Нет отмеченных сигналов. Отсутствие отметок не означает хорошее восстановление.','muted'));
 else {
  const list=el('div',undefined,'gs-ai-monitor-list');
  function show(limit){
   list.replaceChildren();
   for(const {c,reasons} of focus.slice(0,limit)){
    const row=btn(undefined,()=>openCoachClient(c.code,'insights'),'ca-record-row'),info=el('span',undefined,'ca-record-meta');info.append(el('strong',c.name),el('small',reasons.join(' · ')));row.append(info,el('span','›'));list.append(row);
   }
   if(limit<focus.length)list.append(btn('Показать всех · '+focus.length,()=>show(focus.length)));
  }
  show(4);panel.append(list);
 }
 panel.append(el('small','Только отметки клиентов и учёт клуба, не диагноз и не оценка дисциплины.','muted'),btn('Все клиенты',()=>{coachFilter='all';coachQuery='';coachOpenTab('clients')},'secondary'));
 return panel;
}
const gsReviewLabels={
 attendance:'Обсудить подтверждённые пропуски и удобное расписание.',
 marking:'Сверить прошедшие записи без отметок. Не считать их пропусками.',
 records:'Обсудить новые записанные максимумы, технику и сопоставимость подходов.',
 load:'Проверить распределение объёма и отдыха по дням. Не увеличивать нагрузку автоматически.',
 diary:'Уточнить полноту дневника перед выводами о прогрессе.',
 schedule:'Согласовать следующий тренировочный цикл и удобные дни.'
};
function renderClientInsights(c,root){
 const generation=coachProgressGeneration,box=el('div',undefined,'gs-ai-insights'),tracker=coachAITracker('insights:'+c.code);let serial=0,inFlight=false;
 const current=()=>data?.isOwner&&generation===coachProgressGeneration&&coachClient===c.code&&coachClientTab==='insights'&&(typeof tab==='undefined'||tab==='coach');
 const fmt=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const metric=(label,prev,cur)=>{const row=el('div',undefined,'gs-ai-metric');row.append(el('span',label),el('strong',prev==null?'—':fmt(prev)),el('strong',cur==null?'—':fmt(cur)));return row};
 function paint(out){
  const a=out.current,b=out.previous,stats=card();stats.classList.add('gs-ai-compare');
  stats.append(el('h3','Прогресс · две недели'),el('p','Предыдущая: '+b.start+' — '+b.end+' · текущая: '+a.start+' — '+a.end,'muted'));
  const heads=el('div',undefined,'gs-ai-metric gs-ai-metric-header');heads.append(el('span','Показатель'),el('span','Прошлая'),el('span','Текущая'));stats.append(heads,
   metric('Посещения',b.visits,a.visits),metric('Пропуски',b.booking.missed,a.booking.missed),metric('Без отметки',b.booking.pending,a.booking.pending),metric('Силовые записи',b.strength?.count,a.strength?.count),metric('Подходы',b.strength?.sets,a.strength?.sets),metric('Объём, кг',b.strength?.volume,a.strength?.volume),metric('Новые максимумы',b.strength?.records,a.strength?.records),metric('HYROX, дни',b.activity?.hyrox,a.activity?.hyrox),el('small','— нет разрешённых данных. Текущая неделя может быть неполной. Отсутствие записей не равно отсутствию тренировок.','muted'));
  const recovery=card();recovery.append(el('h3','Восстановление · 7 дней'));
  if(out.recovery?.latest){
   const x=out.recovery.latest,names={good:'Хорошо',medium:'Средне',tired:'Требует внимания'};
   recovery.append(el('p','Последняя отметка · '+x.date),el('strong',names[x.score],x.score==='tired'?'gs-ai-caution':'accent'),el('p','Отметок: '+out.recovery.count+' · с низкой самооценкой: '+out.recovery.tired));
   if(x.sleep)recovery.append(el('p','Сон: '+names[x.sleep]+' · энергия: '+names[x.energy]+' · самочувствие: '+names[x.wellbeing]));
   if(x.score==='tired')recovery.append(el('p','Обсуди самочувствие до нагрузки; при плохом самочувствии тренировку лучше отложить.','gs-ai-caution'));
  }else recovery.append(el('p',out.recovery?'Нет отметок за последние 7 дней.':'Клиент не поделился самооценкой.','muted'));
  recovery.append(el('small','Самооценка, не медицинская диагностика. Не передаётся ИИ.','muted'));
  const suggestions=card();suggestions.classList.add('gs-ai-topics');suggestions.append(el('h3',out.priorities?'Приоритеты ИИ':'Что проверить тренеру'));
  for(const key of out.priorities||out.topics||[])if(gsReviewLabels[key])suggestions.append(el('p','• '+gsReviewLabels[key]));
  suggestions.append(el('small','Только рекомендации. Программа не меняется автоматически.','muted'));
  if(out.aiShared)suggestions.append(btn(out.priorities?'Обновить анализ ИИ':'Проанализировать с ИИ',()=>confirmCoach('Запросить ИИ-анализ обезличенных показателей с учётом разрешений клиента? Используется общий лимит ИИ.',()=>load(true)),'primary'));
  else suggestions.append(el('p','Анализ ИИ доступен после отдельного разрешения клиента: Профиль → Достижения и сводка тренеру → GS AI COACH.','muted'));
  if(c.trainingPlan&&c.trainingPlanVersion)suggestions.append(btn('Доработать день программы',()=>{
   coachClientTab='strength';coachEditor={op:'refine_day',withInsights:out.aiShared===true,goal:'Проверь распределение подходов и повторений, сохрани упражнения и не увеличивай нагрузку без необходимости.'};renderCoach();
  },'secondary'));
  else suggestions.append(btn('Открыть программу',()=>clientSection('plans'),'secondary'));
  box.replaceChildren(stats,recovery,suggestions,btn('Отчёт за неделю и PDF',()=>clientSection('report'),'secondary'));
 }
 async function load(ai=false){
  if(!current()||inFlight)return;inFlight=true;const n=++serial;
  if(!ai)box.replaceChildren(el('p','Загружаем актуальную статистику…','muted'));
  // Replace the pending panel to prevent accidental double paid requests.
  if(ai)box.replaceChildren(el('p','ИИ анализирует статистику…','muted'));
  try{
   const base={code:c.code,ai,confirm:ai},payload=ai&&tracker?tracker.prepare(base):base;
   const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'coach_insights',...payload})}),out=await r.json();
   if(ai)tracker?.received(r.status,out.error,payload.requestId);
   if(!current()||n!==serial)return;if(!r.ok||!out.current?.booking||!out.previous?.booking)throw Error(out.error||'Не удалось загрузить анализ.');paint(out);
  }catch(e){if(current()&&n===serial)box.replaceChildren(el('p',e.message||'Анализ недоступен.','muted'),btn('Вернуться к статистике',()=>load(false)))}finally{inFlight=false}
 }
 root.append(box);load(false);
}
// The daily agenda and weekly calendar use the same slot status and mutations.
function coachDailyModel(slots,now){
 const today=dayKey(now),items=slots.filter(s=>dayKey(s.at)===today&&coachScheduleStatus(s,now)).sort((a,b)=>a.at-b.at);
 const count=state=>items.filter(s=>coachScheduleStatus(s,now)===state).length;
 return {items,booked:items.filter(s=>s.client).length,done:count('done'),pending:count('pending'),upcoming:count('booked'),missed:count('missed'),free:count('free')};
}
function coachPlanReview(c,now=Date.now()){
 const today=dayKey(now),result=[];
 for(const [kind,prop,label] of [['strength','trainingPlan','Силовые'],['hyrox','hyroxPlan','HYROX']]){
  if(!c[prop])continue;
  const at=c.planReviewed?.[kind],valid=typeof at==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(at)&&Number.isFinite(Date.parse(at))&&at<=today;
  if(!valid)result.push({kind,label,reason:'Дата проверки неизвестна'});
  else if(Date.parse(today)-Date.parse(at)>=28*dayms)result.push({kind,label,reason:'28+ дней с проверки'});
 }
 if(!c.trainingPlan&&!c.hyroxPlan&&!c.runWorkouts?.length)result.push({kind:'plans',label:'Программа',reason:'Нет назначенного плана'});
 return result;
}
function coachOpenTemplates(){
 coachTab='programs';coachClient=null;coachClientReturn=null;coachClientTab='overview';coachEditor=null;coachTemplatesOpen=true;renderCoach();
}
// Read-only summary from the signed coach snapshot. Reuse the finance ledger
// totals and the same client predicates as the full finance screen.
function coachFinanceNeedsRenewal(c){return Number.isFinite(c.units)&&c.units<=1&&c.hasSubscription!==false}
function coachTodayFinanceModel(snapshot){
 const s=snapshot.summary||{},clients=snapshot.clients||[],debtors=clients.filter(c=>c.debt>0),activeDebt=debtors.reduce((sum,c)=>sum+c.debt,0);
 const debt=Number.isFinite(s.debt)?s.debt:null;
 return {month:s.month,receipts:Number.isFinite(s.receipts)?s.receipts:null,debt,debtorCount:debtors.length,
  renewalCount:clients.filter(coachFinanceNeedsRenewal).length,archivedDebt:Number.isFinite(s.archivedDebt)?s.archivedDebt:debt===null?null:Math.max(0,debt-activeDebt)};
}
function coachTodayOpenFinance(target){
 if(coachBusy||!data?.isOwner||!coachData)return;
 coachFinancePeriod='month';coachFinanceMonth=coachData.summary.month;coachFinanceQuery='';
 coachFinanceFilter=target==='debt'?'debt':target==='renew'?'renew':'attention';
 coachOpenTab('finance');
 document.getElementById?.(target==='receipts'?'coach-finance-operations':'coach-finance-accounts')?.scrollIntoView?.({block:'start'});
}
function coachTodayFinancePanel(){
 const m=coachTodayFinanceModel(coachData),panel=el('div',undefined,'coach-today-finance');
 const receipts=btn(undefined,()=>coachTodayOpenFinance('receipts'),'coach-today-finance-total');
 receipts.setAttribute('aria-label','Открыть поступления за месяц: '+(m.receipts===null?'нет данных':rub(m.receipts)));
 receipts.append(el('span','Поступления · '+financeMonthLabel(m.month)),el('strong',m.receipts===null?'—':rub(m.receipts)),el('span','›','coach-today-finance-arrow'));
 panel.append(receipts);
 const row=(label,value,target,detail)=>{
  const b=btn(undefined,()=>coachTodayOpenFinance(target),'coach-today-finance-row '+target+(target==='debt'&&m.debt>0?' overdue':''));
  b.setAttribute('aria-label',label+': '+value+(detail?', '+detail:''));
  const copy=el('span',undefined,'coach-today-finance-copy');copy.append(el('strong',label));if(detail)copy.append(el('small',detail));
  b.append(copy,el('strong',value,'coach-today-finance-value'),el('span','›','coach-today-finance-arrow'));return b;
 };
 panel.append(row('Задолженность',m.debt===null?'—':rub(m.debt),'debt','Клиенты с долгом: '+m.debtorCount),row('Заканчиваются абонементы',String(m.renewalCount),'renew','0–1 занятие'));
 if(m.archivedDebt>0)panel.append(el('small','В долге '+rub(m.archivedDebt)+' без активных карточек.','coach-today-finance-archive'));
 panel.append(btn('Управление абонементами',()=>coachOpenTab('subscriptions'),'text-button coach-today-finance-manage'));
 return panel;
}
function renderCoachToday(root){
 const now=Date.now(),today=dayKey(now),daily=coachDailyModel(coachData.slots,now),older=pendingAttendance().filter(s=>dayKey(s.at)!==today);
 const heading=el('div',undefined,'coach-today-heading');heading.append(el('h2',date(now,{weekday:'long',day:'numeric',month:'long'})),el('span','Сахалин','muted'));root.append(heading);
 root.append(coachStats([['Записано',daily.booked],['Проведено',daily.done],['Осталось',daily.upcoming]],'stats coach-today-stats coach-day-metrics'));
 const meta=el('div',undefined,'coach-day-legend');meta.append(el('span','Ожидают отметки'),el('strong',String(daily.pending)),el('span','Свободно'),el('strong',String(daily.free)));
 if(daily.missed)meta.append(el('span','Пропуски'),el('strong',String(daily.missed)));root.append(meta);
 const drafts=coachData.clients.map(c=>[c,clRead(c)]).filter(([,st])=>st);if(drafts.length){const panel=card();panel.append(el('h3','Незавершённые тренировки'));for(const [c,st] of drafts)panel.append(btn(c.name+' · '+(st.pending?'ожидает синхронизации':clCount(st)+' отмеч. подходов'),()=>{openCoachClient(c.code);coachLiveOpen(c)},'secondary'));root.append(panel)}
 root.append(coachTodayFinancePanel());
 const section=el('div',undefined,'section-title coach-day-section');section.append(el('h2','Расписание'),btn('Неделя',()=>{coachScheduleDay=today;coachOpenTab('schedule')},'text-button'));root.append(section);
 const list=el('div',undefined,'coach-calendar-list coach-day-list');
 if(!daily.items.length){list.append(empty('На сегодня записей нет.'));const next=coachData.slots.find(s=>s.at>now);if(next)list.append(el('p','Ближайшее время: '+cdate(next.at),'muted'))}
 for(const s of daily.items)list.append(coachScheduleSlot(s,now,{daily:true}));
 root.append(list);
 if(older.length){
  const other=el('details',undefined,'coach-calendar-pending');other.append(el('summary','Ожидают отметки в другие дни · '+older.length));
  for(const s of older)other.append(coachScheduleSlot(s,now,{showDate:true,daily:true}));root.append(other);
 }
 root.append(btn('＋ Добавить время',()=>addCoachSlots(today),'secondary'));
}
function renderCoachPrograms(root){
 if(coachEditor){
  if(coachTemplatesOpen&&coachEditor.op==='template_strength'){const t=coachEditor.template;root.append(trainingPlanEditor({trainingPlan:t.plan,trainingPlanVersion:t.revision??null,manual:true},t));return}
  if(coachTemplatesOpen&&coachEditor.op==='template_hyrox'){const t=coachEditor.template;root.append(hyroxPlanEditor({hyroxPlan:t.plan,manual:true},t));return}
  if(coachTemplatesOpen&&coachEditor.op==='template_running'){root.append(coachRunningTemplateEditor(coachEditor.template));return}
  root.append(editor());return}
 if(coachTemplatesOpen){renderCoachTemplates(root);return}
 const now=Date.now(),heading=el('div',undefined,'section-title');heading.append(el('h2','Программы клиентов'),btn('Мои шаблоны',coachOpenTemplates,'text-button'));root.append(heading);
 const clients=coachData.clients,search=el('input',undefined,'coach-search'),list=el('div',undefined,'coach-stack');
 search.type='search';search.placeholder='Найти клиента';search.setAttribute('aria-label','Поиск программы');root.append(search);
 const update=()=>{list.replaceChildren();const q=String(search.value||'').trim().toLowerCase();
  for(const c of clients.filter(x=>x.name.toLowerCase().includes(q))){
   const b=btn(undefined,()=>openCoachClient(c.code,'plans'),'ca-record-row'),copy=el('span',undefined,'ca-record-meta');copy.append(el('strong',c.name),el('small',[c.trainingPlan?.title,c.hyroxPlan?.title,c.runWorkouts?.length?'Бег · '+c.runWorkouts.length:null].filter(Boolean).join(' · ')||'Нет назначенного плана'));b.append(copy,el('span','›'));list.append(b)
  }
  if(!list.children.length)list.append(empty('Клиенты не найдены.'));
 };
 search.addEventListener('input',update);
 const reviews=coachData.clients.map(c=>({c,reasons:coachPlanReview(c,now)})).filter(x=>x.reasons.length);
 if(reviews.length){
  const panel=el('details',undefined,'coach-card coach-review-panel');panel.append(el('summary','Проверить программы · '+reviews.length),el('p','Напоминание через 4 недели после назначения или проверки. Для старых планов дата может быть неизвестна.','muted'));
  for(const {c,reasons} of reviews.slice(0,5)){
   const b=btn(undefined,()=>openCoachClient(c.code,reasons.length===1?reasons[0].kind:'plans'),'ca-record-row'),copy=el('span',undefined,'ca-record-meta');copy.append(el('strong',c.name),el('small',reasons.map(x=>x.label+': '+x.reason).join(' · ')));b.append(copy,el('span','›'));panel.append(b);
  }
  panel.append(btn('Все на проверку · '+reviews.length,()=>{coachFilter='review';coachQuery='';coachOpenTab('clients')},'secondary'));root.append(panel);
 }
 root.append(list);update();
}
function renderCoachSettings(root){
 const now=Date.now(),heading=el('div',undefined,'section-title');heading.append(el('h2','Настройки и аналитика'),btn('Назад',()=>coachOpenTab('today'),'text-button'));root.append(heading,btn('Обновить кабинет',async()=>{if(!coachBusy&&await coachRequest('coach_dashboard'))renderCoach()},'secondary'));
 root.append(btn('Расходы ИИ · запросы и токены',()=>coachOpenTab('ai-usage'),'secondary'),coachMonitorPanel(now),coachActivityPanel(now));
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
function clientSection(section){
 coachClientTab=section;coachEditor=null;renderCoach();window.scrollTo?.(0,0);
}
function clientLink(title,description,section){
 const b=btn(undefined,()=>clientSection(section),'coach-client-link'),copy=el('span',undefined,'coach-link-copy'),arrow=el('span','›','coach-client-arrow');
 copy.append(el('strong',title),el('small',description));arrow.setAttribute('aria-hidden','true');b.append(copy,arrow);b.setAttribute('aria-label',title);return b;
}
function clientMessage(c){
 return btn('Написать клиенту',()=>showEditor(c.name,[{key:'text',label:'Сообщение через бота',multiline:true,maxLength:500}],'contact',{code:c.code},'Без медицинских данных и контактов.'),'secondary');
}
function clientPending(c){return pendingAttendance().filter(s=>s.client===c.code)}
function clientUpcoming(c){return coachData.slots.filter(s=>s.client===c.code&&s.at>Date.now()).sort((a,b)=>a.at-b.at)}
function clientManualVisit(c,label='Посещение без записи'){
 const requestId=nonce();
 return btn(label,()=>confirmCoach('Подтвердить одно уже проведённое занятие? Если оно есть в расписании, отметь посещение там. Будет списано не более одного занятия.',()=>mutate('manual_visit',{code:c.code,nonce:requestId})),'primary');
}
function quickCoachBook(c){
 const options=freeOptions();coachClientTab='schedule';
 if(!options.length){coachEditor=null;renderCoach();return}
 showEditor('Выбрать время',[{key:'slot',label:'Свободное время (Сахалин)',options}],'book',{code:c.code});
}
const financeMethods=[['unspecified','Не указан'],['cash','Наличные'],['transfer','Перевод'],['sbp','СБП']];
function financeMethodLabel(method){return financeMethods.find(x=>x[0]===method)?.[1]||'Не указан'}
function financeConfirmDetails(values){return (values.date?' · '+values.date:'')+(Number(values.paid)>0?' · '+financeMethodLabel(values.method):'')}
function financeDateField(label){
 const max=dayKey(Date.now()),min=new Date(Date.parse(max+'T00:00:00Z')-365*86400000).toISOString().slice(0,10);
 return {key:'date',label,type:'date',value:max,min,max};
}
function financeMethodField(){return {key:'method',label:'Способ оплаты',options:financeMethods,value:'unspecified'}}
function receiptActions(c,r){
 const actions=el('div',undefined,'coach-finance-actions coach-receipt-actions');
 const base={code:c.code,target:r.id,expectedVersion:r.version};
 actions.append(btn('Редактировать',()=>{
  if(coachBusy)return;
  showEditor('Редактировать поступление',[{key:'paid',label:'Полученная сумма, ₽',type:'number',min:1,max:r.maxPaid,value:r.paid},{...financeDateField('Дата оплаты (Сахалин)'),value:r.date},{...financeMethodField(),value:r.method}],'receipt_edit',base,c.name+' · Сейчас '+rub(r.paid)+'. Количество занятий и стоимость абонемента не изменятся.');
  window.scrollTo?.(0,0);
 }),btn('Удалить',()=>{
  if(coachBusy)return;
  const values={...base,nonce:nonce()};
  confirmCoach('Удалить поступление '+rub(r.paid)+' от клиента «'+c.name+'» за '+r.date+'? Долг пересчитается. Абонемент и посещения сохранятся. Это не возврат денег.',()=>mutate('receipt_delete',values));
 },'coach-receipt-delete'));
 return actions;
}
function coachPackEditor(c){
 coachClientTab='billing';
 showEditor('Добавить абонемент',[{key:'units',label:'Количество занятий',type:'number',min:1,max:100,value:c.tariff?.units},{key:'price',label:'Стоимость, ₽',type:'number',value:c.tariff?.price},{key:'paid',label:'Получено, ₽',type:'number',value:0},financeDateField('Дата абонемента и оплаты (Сахалин)'),financeMethodField()],'pack',{code:c.code},'Сумму и количество можно менять. Укажи только фактически полученные деньги. Если заплатили в другой день, запиши оплату отдельно. Срок действия и скидку можно задать вручную: стоимость — здесь, срок — в разделе абонемента.');
}
function coachPaymentEditor(c){
 if(c.debt<=0)return;
 coachClientTab='billing';
 showEditor('Полученная оплата',[{key:'paid',label:'Сумма, ₽',type:'number',min:1,max:Math.min(1000000,c.debt)},financeDateField('Дата оплаты (Сахалин)'),financeMethodField()],'payment',{code:c.code},'К оплате '+rub(c.debt)+'. Укажи только фактически полученную сумму.');
}
function coachTariffEditor(c){
 coachClientTab='billing';
 showEditor('Индивидуальный тариф',[{key:'units',label:'Количество занятий',type:'number',min:1,max:100,value:c.tariff?.units},{key:'price',label:'Стоимость, ₽',type:'number',value:c.tariff?.price}],'tariff_set',{code:c.code},'Тариф подставляется при оформлении нового абонемента. Это не начисление и не оплата.');
}
function quickCoachPayment(c){
 if(c.debt>0)coachPaymentEditor(c);else coachPackEditor(c);
}
function quickCoachPlan(c){coachClientTab='strength';coachEditor={op:'training_plan'};renderCoach()}
function coachCloseEditor(go){
 if(coachEditor?.op==='live_session'&&coachEditor.saveBusy){cs('Дождись подтверждения сохранения.');return}
 if(coachEditor?.op==='live_session'&&coachEditor.phase==='active'&&!coachEditor.saved&&clPersist(coachEditor)){go();return}
 if(coachEditor?.op==='live_session'&&coachEditor.pending){confirmCoach('Подтверждение сохранения не получено. Запись могла сохраниться. Лучше повторить этот же запрос; выйти из тренировки?',go);return}
 if(!coachEditor||coachEditor.op==='live_session'&&(coachEditor.phase==='choose'||coachEditor.saved)||coachEditor.op==='weekplan'&&!coachEditor.dirty||['training_plan','hyrox_plan','template_strength','template_hyrox'].includes(coachEditor.op)&&coachEditor.draftSafe===true){go();return}
 confirmCoach('Закрыть редактор без сохранения последних изменений?',go);
}
// Device-local, owner/client-scoped live draft. Only explicitly confirmed
// results are queued; past diary data and Telegram credentials stay in memory.
const clSetValid=x=>String(x.weight??'').trim()!==''&&String(x.reps??'').trim()!==''&&Number.isFinite(Number(x.weight))&&Number(x.weight)>=0&&Number(x.weight)<=1000&&Math.abs(Number(x.weight)*100-Math.round(Number(x.weight)*100))<1e-6&&Number.isInteger(Number(x.reps))&&Number(x.reps)>=1&&Number(x.reps)<=100;
function clExercise(x={}){return {name:x.name||'',sets:Array.from({length:Math.min(10,Math.max(1,Number(x.sets)||3))},()=>({weight:x.weight??'',reps:x.reps??'',done:false}))}}
function clRows(st){return st.rows.filter(x=>x.sets.some(v=>v.done)).map(x=>({name:x.name.trim(),sets:x.sets.filter(v=>v.done).map(v=>({weight:Number(v.weight),reps:Number(v.reps)}))}))}
const clCount=st=>st.rows.reduce((n,x)=>n+x.sets.filter(v=>v.done).length,0);
const clTotal=st=>st.rows.reduce((n,x)=>n+x.sets.length,0);
const clNameKey=n=>{const e=typeof resolveExercise==='function'?resolveExercise(n):null;return e?.id||String(n||'').trim().toLocaleLowerCase('ru').replace(/ё/g,'е')};
const CL_TTL=7*86400000,clFlights=new Map();
function clKey(c){
 const owner=data?.isOwner&&data.runKey;
 return typeof owner==='string'&&/^[a-f0-9]{32}$/.test(owner)&&/^[a-f0-9]{16}$/.test(c?.code||'')&&typeof tg!=='undefined'&&tg?.initData&&coachDataSession===tg.initData?'gsport:coach-live:v1:'+owner+':'+c.code:null;
}
function clRaw(key){try{return key?JSON.parse(localStorage.getItem(key)||'null'):null}catch{return null}}
function clRemove(key,id){try{if(key&&clRaw(key)?.id===id)localStorage.removeItem(key);return true}catch{return false}}
function clPayload(st){return {code:st.code,grant:st.grant,id:st.id,title:st.title.trim(),date:st.date,exercises:clRows(st),confirm:true}}
function clRead(c){
 const key=clKey(c),x=clRaw(key);if(!x)return null;
 const valid=c.journalGrant&&x.grant===c.journalGrant&&x.code===c.code&&x.version===1&&typeof x.id==='string'&&/^[a-f0-9-]{36}$/i.test(x.id)&&Number.isFinite(x.at)&&x.at<=Date.now()+60000&&Date.now()-x.at<=CL_TTL&&Number.isFinite(x.started)&&typeof x.title==='string'&&x.title.length<=80&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Array.isArray(x.rows)&&x.rows.length<=12&&x.rows.every(r=>typeof r?.name==='string'&&r.name.length<=60&&Array.isArray(r.sets)&&r.sets.length>=1&&r.sets.length<=10&&r.sets.every(v=>v&&['string','number'].includes(typeof v.weight)&&String(v.weight).length<=32&&['string','number'].includes(typeof v.reps)&&String(v.reps).length<=32&&typeof v.done==='boolean'&&(!v.done||clSetValid(v))));
 if(!valid){clRemove(key,x.id);return null}
 const st={op:'live_session',phase:'active',draftKey:key,code:x.code,grant:x.grant,id:x.id,date:x.date,started:x.started,title:x.title,rows:x.rows,active:Math.max(0,Math.min(x.rows.length-1,Number.isInteger(x.active)?x.active:0)),pending:null};
 if(x.pending){const payload=clPayload(st);if(JSON.stringify(payload)!==JSON.stringify(x.pending)||!payload.exercises.length||!payload.title||payload.exercises.some(e=>!e.name)||clTotal(st)>40){clRemove(key,x.id);return null}st.pending=payload}
 st.localSafe=true;return st;
}
function clPersist(st){
 const c=coachData?.clients.find(x=>x.code===st.code),key=clKey(c);if(!key||key!==st.draftKey||c.journalGrant!==st.grant||st.saved||st.phase!=='active')return st.localSafe=false;
 try{
  const prev=clRaw(key);if(prev&&prev.id!==st.id)return st.localSafe=false;
  const value={version:1,code:st.code,grant:st.grant,id:st.id,date:st.date,started:st.started,title:st.title,rows:st.rows,active:st.active,pending:st.pending||null};
  const {at,...old}=prev||{};if(JSON.stringify(value)!==JSON.stringify(old))localStorage.setItem(key,JSON.stringify({at:Date.now(),...value}));
  return st.localSafe=true;
 }catch{return st.localSafe=false}
}
function clOnline(){return typeof navigator==='undefined'||navigator.onLine!==false}
async function clSend(st){
 const c=coachData?.clients.find(x=>x.code===st.code),session=typeof tg!=='undefined'?tg?.initData:null;
 if(!data?.isOwner||!session||!c||c.journalGrant!==st.grant||!st.pending||st.saved||st.saveBusy||st.draftKey&&clKey(c)!==st.draftKey)return;
 const key=st.draftKey;if(key&&clFlights.has(key))return;
 if(!clOnline()){st.syncError='Нет сети. '+(st.localSafe?'Результат в очереди на устройстве.':'Не закрывай приложение: локальное сохранение недоступно.');return}
 st.saveBusy=true;st.syncError='';clearCoachHistoryReads();if(key)clFlights.set(key,st);
 try{
  const payload=st.pending,r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:session,action:'coach_journal_save',...payload})}),out=await r.json();
  if(!r.ok){if(r.status===400)st.pending=null;throw Error(out.error||'Не удалось сохранить.')}
  if(out.saved!==true||out.id!==st.id)throw Error('Не получено подтверждение сохранения.');
  st.saved=true;st.pending=null;clRemove(key,st.id);coachDataAt=0;
 }catch(e){st.syncError=e.message||'Нет подтверждения сохранения.';if(data?.isOwner&&tg.initData===session)clPersist(st)}
 finally{st.saveBusy=false;if(key&&clFlights.get(key)===st)clFlights.delete(key)}
}
let clSyncing=false;
async function coachLiveSyncPending(){
 if(clSyncing||!data?.isOwner||!coachData||typeof tg==='undefined'||!tg?.initData||coachDataSession!==tg.initData||!clOnline())return;
 clSyncing=true;const session=tg.initData;
 try{for(const c of coachData.clients){
  if(!data?.isOwner||tg.initData!==session||coachDataSession!==session)break;
  const active=coachEditor?.op==='live_session'&&coachEditor.code===c.code?coachEditor:null;
  const st=active||clRead(c);if(!st?.pending||st.saveBusy)continue;
  await clSend(st);
  if(data?.isOwner&&tg.initData===session&&coachVisible()&&(coachEditor===st||!coachEditor))renderCoach();
 }}finally{clSyncing=false}
}
function clDraftButton(c){const st=clRead(c);return st?(st.pending?'Ожидает синхронизации':'Продолжить тренировку'):'Провести тренировку'}
function coachLiveOpen(c){
 if(c.manual){cs('Для записи в личный дневник клиент должен быть подключён через Telegram.');return}
 const key=clKey(c),flight=key&&clFlights.get(key);
 coachEditor=flight&&flight.grant===c.journalGrant?flight:clRead(c)||{op:'live_session',phase:'choose',draftKey:key,code:c.code,grant:c.journalGrant||null,rows:[],active:0};renderCoach();
}
function coachLiveEditor(c){
 const st=coachEditor,wrap=el('div',undefined,'cl-workout'),status=el('p',undefined,'muted cl-status'),generation=coachProgressGeneration;
 const current=()=>data?.isOwner&&coachEditor===st&&coachClient===c.code&&coachVisible()&&generation===coachProgressGeneration;
 if(!st.grant||st.grant!==c.journalGrant){
  wrap.append(el('h3','Нужно разрешение клиента'),el('p','Клиенту нужно открыть Профиль → Достижения и сводка тренеру → Запись тренировок тренером, затем разрешить запись. Это отдельное разрешение, не доступ к старым тренировкам.','muted'),btn('Проверить разрешение',async()=>{if(await coachRequest('coach_dashboard')&&current()){const fresh=coachData.clients.find(x=>x.code===c.code);if(fresh)coachLiveOpen(fresh)}},'primary'));return wrap;
 }
 const days=c.trainingPlan?planDays(c.trainingPlan):[];
 if(st.phase==='choose'){
  const select=el('select'),title=el('label','Выбери день программы');select.setAttribute('aria-label','День персональной тренировки');
  const manual=el('option','Составить вручную');manual.value='manual';select.append(manual);days.forEach((x,i)=>{const opt=el('option',x.title);opt.value=String(i);select.append(opt)});
  const today=dayKey(Date.now()),week=(c.coachWeeks||[]).find(w=>w.start===cwMonday(today)),assigned=week?.entries?.[Math.round((Date.parse(today)-Date.parse(week.start))/dayms)];
  select.value=assigned?.kind==='strength'&&assigned.available!==false&&days[assigned.day]?String(assigned.day):days.length?'0':'manual';title.append(select);
  wrap.append(title,el('p','Сохраняются только подтверждённые подходы. План и абонемент не изменяются.','muted'),btn('Начать тренировку',()=>{if(!current())return;const d=select.value==='manual'?null:days[Number(select.value)];st.phase='active';st.id=nonce();st.date=today;st.started=Date.now();st.title=d?.title||'Персональная тренировка';st.rows=(d?.exercises||[]).slice(0,12).map(clExercise);st.active=0;clPersist(st);renderCoach()},'primary'));return wrap;
 }
 if(st.saved){wrap.append(el('h2','✓ Тренировка сохранена'),el('p',st.title+' · '+clCount(st)+' подходов'),el('p','Результат в дневнике клиента. Списание занятия не выполнено.','muted'),btn('Перейти к отметке посещения',()=>{coachEditor=null;clientSection('schedule')},'secondary'),btn('Вернуться в карточку',()=>{coachEditor=null;clientSection('overview')},'primary'));return wrap}
 let history=[],historyEpoch=0,historyStatus=c.strengthShared?'Загрузка прошлых весов…':'Просмотр прошлых весов закрыт клиентом.';
 const prior=name=>{const k=clNameKey(name);for(const s of history.slice().reverse())for(const e of s.exercises||[])if(clNameKey(e.name)===k&&e.sets?.length)return {date:s.date,sets:e.sets};return null};
 const list=el('div',undefined,'cl-list'),count=el('strong'),bar=el('div',undefined,'cl-bar-fill'),timer=el('strong',undefined,'cl-time'),metrics=el('div',undefined,'cl-metrics'),progress=el('div',undefined,'cl-bar');
 progress.append(bar);metrics.append(el('div',undefined,'cl-time-wrap'),el('div',undefined,'cl-count-wrap'));metrics.children[0].append(el('small','Время тренировки'),timer);metrics.children[1].append(el('small','Упражнения'),count);
 const tick=()=>{const n=Math.max(0,Math.floor((Date.now()-st.started)/1000));timer.textContent=Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};tick();
 st.stopTimer?.();stopCoachLiveClock();
 if(typeof gsTickers!=='undefined'){coachLiveClockStop=gsTickers.start({tick,delay:1000,valid:current});st.stopTimer=coachLiveClockStop}
 const draftStatus=el('p',undefined,'muted cl-draft-status');
 function persist(){draftStatus.textContent=clPersist(st)?(st.pending?'✓ Результат в очереди на устройстве':'✓ Черновик сохранён на устройстве'):'Автосохранение недоступно. Не закрывай приложение.'}
 const title=el('input');title.value=st.title;title.maxLength=80;title.setAttribute('aria-label','Название тренировки');title.addEventListener('input',()=>{if(current()&&!st.pending){st.title=title.value;persist()}});
 function update(){const done=st.rows.filter(x=>x.sets.length&&x.sets.every(v=>v.done)).length;count.textContent=done+' / '+st.rows.length;bar.style.setProperty('width',(st.rows.length?done/st.rows.length*100:0)+'%')}
 function chooseExercise(replace=null){
  if(st.pending||!current())return;
  const use=items=>{if(!current()||st.pending)return false;
   if(replace!==null){const row=st.rows[replace];if(!row||row.sets.some(x=>x.done))return false;st.rows[replace]=clExercise({name:items[0].name,sets:row.sets.length})}
   else{for(const x of items){if(st.rows.length>=12||clTotal(st)+1>40)break;st.rows.push(clExercise({name:x.name,sets:Math.min(3,40-clTotal(st))}))}st.active=st.rows.length-1}paint();return true};
  if(typeof openExerciseSelection==='function')openExerciseSelection({limit:replace===null?Math.min(12-st.rows.length,Math.floor((40-clTotal(st))/3)||1):1,single:replace!==null,allowCustom:true,title:replace!==null?'Заменить упражнение':'Добавить упражнение',onApply:use});
  else if(replace===null&&st.rows.length<12&&clTotal(st)<40){st.rows.push(clExercise({sets:Math.min(3,40-clTotal(st))}));st.active=st.rows.length-1;paint()}
 }
 function paint(){
  update();persist();list.replaceChildren();title.disabled=!!st.pending;
  if(st.pending){list.append(el('p','Запрос уже подготовлен. При повторе отправятся точно те же данные, без второй записи.','muted'));return}
  st.rows.forEach((row,i)=>{
   const panel=el('article',undefined,'cl-exercise'),header=el('div',undefined,'cl-exercise-head'),pick=btn(undefined,()=>{st.active=i;paint()},'cl-exercise-select'),label=el('span',undefined,'cl-exercise-title');
   const e=typeof resolveExercise==='function'?resolveExercise(row.name):null;if(e&&typeof programView==='function'&&programView.thumbnail)header.append(programView.thumbnail(e,true));
   label.append(el('strong',row.name||'Новое упражнение'),el('small',row.sets.filter(x=>x.done).length+' / '+row.sets.length+' подходов'));pick.append(label,el('span',row.sets.every(x=>x.done)?'✓':'›','cl-mark'));header.append(pick);panel.append(header);
   if(i===st.active){
    const previous=prior(row.name),pastLine=el('p',previous?'Прошлый результат: '+previous.sets.map(x=>x.weight+' кг × '+x.reps).join(' · '):historyStatus,'muted');panel.append(pastLine);
    const name=el('input');name.value=row.name;name.maxLength=60;name.placeholder='Название упражнения';name.setAttribute('aria-label','Название упражнения '+(i+1));name.disabled=row.sets.some(x=>x.done);name.addEventListener('input',()=>{if(!current()||st.pending)return;row.name=name.value;label.children[0].textContent=row.name||'Новое упражнение';const x=prior(row.name);pastLine.textContent=x?'Прошлый результат: '+x.sets.map(z=>z.weight+' кг × '+z.reps).join(' · '):historyStatus;persist()});panel.append(name);
    const table=el('div',undefined,'cl-sets'),head=el('div',undefined,'cl-set-row cl-set-head');for(const x of ['№','Вес, кг','Повторы',''])head.append(el('small',x));table.append(head);
    row.sets.forEach((set,j)=>{
     const line=el('div',undefined,'cl-set-row'),weight=el('input'),reps=el('input'),mark=btn(set.done?'✓':'○',()=>{if(!current()||st.pending)return;if(!set.done&&(!row.name.trim()||!clSetValid(set))){status.textContent='Укажи название, фактический вес и повторения.';return}set.done=!set.done;status.textContent='';paint()},set.done?'cl-set-check checked':'cl-set-check');
     line.append(el('span',String(j+1)));for(const [field,input] of [['weight',weight],['reps',reps]]){input.type='number';input.inputMode=field==='weight'?'decimal':'numeric';input.min=field==='weight'?0:1;input.max=field==='weight'?1000:100;input.step=field==='weight'?'.01':'1';input.value=set[field];input.setAttribute('aria-label',(field==='weight'?'Вес':'Повторы')+' · подход '+(j+1));input.addEventListener('input',()=>{if(!current()||st.pending)return;set[field]=input.value;if(set.done){set.done=false;mark.textContent='○';mark.classList.toggle('checked',false);label.children[1].textContent=row.sets.filter(x=>x.done).length+' / '+row.sets.length+' подходов';update()}persist()});line.append(input)}
     mark.setAttribute('aria-label','Подход '+(j+1)+(set.done?' отмечен, отменить':' · отметить'));line.append(mark);table.append(line);
    });panel.append(table);
    if(previous&&row.sets.some(x=>!x.done&&String(x.weight??'')===''))panel.append(btn('Подставить прошлые веса',()=>{row.sets.forEach((x,j)=>{if(!x.done&&String(x.weight??'')==='')x.weight=previous.sets[Math.min(j,previous.sets.length-1)].weight});paint()},'secondary'));
    const allDone=row.sets.every(x=>x.done);
    panel.append(btn(allDone?'↶ Снять отметки упражнения':'✓ Завершить упражнение',()=>{if(!current()||st.pending)return;if(!allDone&&(!row.name.trim()||row.sets.some(x=>!clSetValid(x)))){status.textContent='Проверь вес и повторы всех подходов или отметь выполненные отдельно.';return}for(const x of row.sets)x.done=!allDone;status.textContent='';if(!allDone&&i+1<st.rows.length)st.active=i+1;paint()},'primary'));
    const tools=el('div',undefined,'cl-set-tools');const plus=btn('＋ Подход',()=>{const prev=row.sets.at(-1);row.sets.push({weight:prev?.weight??'',reps:prev?.reps??'',done:false});paint()});plus.disabled=row.sets.length>=10||clTotal(st)>=40;
    const minus=btn('− Подход',()=>{if(row.sets.length>1&&!row.sets.at(-1).done){row.sets.pop();paint()}});minus.disabled=row.sets.length<=1||row.sets.at(-1).done;
    const replace=btn('Заменить',()=>chooseExercise(i)),remove=btn('Удалить упражнение',()=>confirmCoach('Удалить упражнение из текущего черновика?',()=>{if(current()&&!st.pending&&!row.sets.some(x=>x.done)){st.rows.splice(i,1);st.active=Math.max(0,i-1);paint()}}));replace.disabled=remove.disabled=row.sets.some(x=>x.done);tools.append(plus,minus,replace,remove);panel.append(tools);
   }
   list.append(panel);
  });
  const add=btn('＋ Добавить упражнение',()=>chooseExercise(),'secondary');add.disabled=st.rows.length>=12||clTotal(st)>=40;list.append(add);
  if(typeof openExerciseSelection==='function'){const manual=btn('＋ Вручную',()=>{if(st.rows.length<12&&clTotal(st)<40){st.rows.push(clExercise({sets:Math.min(3,40-clTotal(st))}));st.active=st.rows.length-1;paint()}},'secondary');manual.disabled=add.disabled;list.append(manual)}
 }
 const submit=btn(st.pending?'Проверить сохранение':'Завершить тренировку',()=>{
  if(!current()||st.saveBusy)return;
  const send=async payload=>{
   if(!current()||st.saveBusy)return;st.pending=payload;paint();submit.disabled=true;status.textContent='Сохраняем тренировку…';
   await clSend(st);
   if(!current())return;
   if(st.saved){st.stopTimer?.();renderCoach();return}
   status.textContent=st.syncError||'Ожидает синхронизации.';submit.textContent=st.pending?'Проверить сохранение':'Завершить тренировку';submit.disabled=false;paint();
  };
  if(st.pending)return send(st.pending);
  const completed=clRows(st);if(!st.title.trim()||completed.length===0||completed.some(x=>!x.name)||st.rows.some(x=>x.sets.some(v=>v.done&&!clSetValid(v)))){status.textContent='Укажи название тренировки и отметь хотя бы один фактический подход.';return}
  const payload={code:c.code,grant:st.grant,id:st.id,title:st.title.trim(),date:st.date,exercises:completed,confirm:true};
  confirmCoach('Сохранить '+clCount(st)+' отмеченных подходов в дневнике клиента? Неотмеченные подходы не записываются. Абонемент не списывается.',()=>send(payload));
 },'primary');submit.disabled=st.saveBusy===true;
 wrap.append(metrics,progress,title,list,draftStatus,status,submit);paint();
 if(st.syncError)status.textContent=st.syncError;
 const pause=btn('Сохранить и к клиентам',()=>coachCloseEditor(()=>coachOpenTab('clients')),'secondary');pause.disabled=!!st.saveBusy;wrap.append(pause);
 if(!st.pending&&!st.saveBusy)wrap.append(btn('Удалить черновик',()=>confirmCoach('Удалить только незавершённую тренировку с этого устройства?',()=>{if(current()&&clRemove(st.draftKey,st.id)){st.saved=true;st.stopTimer?.();coachEditor=null;renderCoach()}}),'text-button'));
 st.clearHistory=()=>{historyEpoch++;history=[];historyStatus='Прошлые веса можно загрузить повторно при открытии.';st.stopTimer?.();if(coachEditor===st)paint()};
 if(c.strengthShared&&typeof tg!=='undefined'&&tg?.initData&&typeof appFetch==='function'&&!st.pending){
  (async()=>{const epoch=historyEpoch;try{const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'coach_strength_progress',code:c.code})}),out=await r.json();if(!current()||historyEpoch!==epoch)return;if(!r.ok)throw Error(out.error);history=Array.isArray(out.sessions)?out.sessions:[];historyStatus='Нет предыдущих подходов.';if(!list.contains?.(document.activeElement))paint()}catch{if(current()&&historyEpoch===epoch){historyStatus='Прошлые веса недоступны.';paint()}}})();
 }
 return wrap;
}
function renderClientOverview(c,root){
 const profile=el('div',undefined,'coach-client-summary'),avatar=el('span',(c.name||'К').trim().slice(0,1).toUpperCase(),'coach-client-avatar'),name=el('div',undefined,'coach-client-identity');
 avatar.setAttribute('aria-hidden','true');
 name.append(el('h2',c.name),el('span',c.units>0?'Абонемент активен':'Нет занятий на абонементе',c.units>0?'coach-client-state active':'coach-client-state'),el('small',visitLabel(c)));profile.append(avatar,name);root.append(profile);
 root.append(coachStats([['Осталось занятий',c.units],['Посещений за месяц',c.monthVisits??'—']],'stats coach-client-metrics'));
 const pending=clientPending(c),attendance=el('div',undefined,'coach-client-attend');
 if(pending.length===1){
  const s=pending[0];attendance.append(el('small','Ожидает отметки · '+cdate(s.at)),btn('✓ Отметить посещение',()=>confirmCoach('Подтвердить проведённую тренировку '+cdate(s.at)+'? Будет списано не более одного занятия.',()=>mutate('attend',{code:c.code,slot:s.id,...(Object.hasOwn(s,'visitVersion')?{expectedVersion:s.visitVersion}:{})})),'primary'));
 }else if(pending.length>1){attendance.append(el('small','Ожидают отметки: '+pending.length),btn('✓ Отметить посещение',()=>clientSection('schedule'),'primary'))}
 else if(c.manual)attendance.append(clientManualVisit(c,'✓ Отметить посещение'));
 else {const b=btn('✓ Отметить посещение',()=>{},'primary');b.disabled=true;attendance.append(b,el('small','Нет записанных занятий, ожидающих отметки.'))}
 const quick=el('div',undefined,'coach-client-quick-grid');
 quick.append(attendance,btn(c.trainingPlan?'Редактировать силовые':'＋ Силовая программа',()=>quickCoachPlan(c),'coach-client-quick-tile'),btn('＋ Записать',()=>quickCoachBook(c),'coach-client-quick-tile'),btn(c.debt>0?'Записать оплату':'＋ Абонемент',()=>quickCoachPayment(c),'coach-client-quick-tile'));
 root.append(quick);
 if(!c.manual)root.append(btn(clDraftButton(c),()=>coachLiveOpen(c),'primary'));
 const shortcuts=el('div',undefined,'coach-client-shortcuts'),upcoming=clientUpcoming(c),planCount=Number(!!c.trainingPlan)+Number(!!c.hyroxPlan)+Number(!!c.runWorkouts?.length);
 shortcuts.append(clientLink('План / факт недели','Выполнение назначенных тренировок','weekfact'),clientLink('Программа тренировок',planCount?['','1 направление','2 направления','3 направления'][planCount]+' · редактирование':'Назначить план','plans'),clientLink('Прогресс',c.strengthShared?'Рабочие веса и динамика':c.progress?'Сводка активности':'Доступ по согласию клиента','progress'),clientLink('Отчёт за неделю','Посещения и динамика по данным клиента','report'),clientLink('GS AI COACH','Анализ прогресса и восстановление','insights'),clientLink('Расписание',upcoming.length?cdate(upcoming[0].at):'Нет ближайших записей','schedule'),clientLink('Абонемент',c.debt>0?'К оплате '+rub(c.debt):'Оплата и история','billing'));
 root.append(shortcuts);
 if(!c.manual)root.append(clientMessage(c));
 const detail=el('details',undefined,'profile-disclosure coach-client-settings');detail.append(el('summary','Настройки клиента'),el('p',c.manual?'Ручная карточка · без Telegram':'Подключён через Telegram','muted'),el('p','Код: '+c.code.slice(0,8),'muted'),btn('Изменить имя',()=>showEditor('Имя клиента',[{key:'name',label:'Имя или псевдоним',maxLength:40,value:c.name}],'rename',{code:c.code})));
 const remove=btn('Удалить клиента',()=>removeCoachClient(c),'secondary');remove.setAttribute('style','color:#ff9696');detail.append(coachPhotoControls(c),remove);root.append(detail);
}
const coachRunTypes=[['easy','Лёгкий бег'],['interval','Интервалы'],['tempo','Темповый бег'],['long','Длительный бег'],['rest','Отдых'],['other','Другая тренировка']];
const coachRunLabel=type=>coachRunTypes.find(x=>x[0]===type)?.[1]||'Бег';
function coachRunEditor(c,workout=null,copy=false){
 coachClientTab='running';
 const today=dayKey(Date.now()),at=Date.parse(today+'T00:00:00Z'),min=new Date(at-90*dayms).toISOString().slice(0,10),max=new Date(at+90*dayms).toISOString().slice(0,10);
 let chosen=today;if(!workout||copy){const dates=new Set((c.runWorkouts||[]).map(x=>x.date));while(dates.has(chosen)&&chosen<max)chosen=new Date(Date.parse(chosen)+dayms).toISOString().slice(0,10)}
 showEditor(copy?'Копировать беговую тренировку':workout?'Редактировать бег':'Добавить беговую тренировку',[
  {key:'date',label:'Дата (Сахалин)',type:'date',min,max,value:copy?chosen:workout?.date||chosen},
  {key:'type',label:'Вид тренировки',options:coachRunTypes,value:workout?.type||'easy'},
  {key:'km',label:'Дистанция, км (необязательно)',type:'number',min:.1,max:100,step:.01,required:false,value:workout?.km??''},
  {key:'minutes',label:'Время, мин (необязательно)',type:'number',min:1,max:1440,required:false,value:workout?.minutes??''},
  {key:'pace',label:'Темп / км (необязательно)',maxLength:36,required:false,placeholder:'Например, 4:30–4:45',value:workout?.pace||''},
  {key:'details',label:'Разминка, интервалы, отдых и заминка',multiline:true,maxLength:800,required:false,value:workout?.details||'',placeholder:'Опиши тренировку по этапам'}
 ],'run_workout_save',{code:c.code,originalDate:copy?null:workout?.date||null,expectedVersion:c.runVersion},'Укажи дистанцию, время или описание. Для дня отдыха оставь дистанцию, время и темп пустыми.');
}
function coachRunResultEditor(c,w){
 showEditor('Результат пробежки',[
  {key:'actualKm',label:'Фактическая дистанция, км',type:'number',min:.01,max:100,step:.01,value:w.result?.km},
  {key:'actualMinutes',label:'Фактическое время, мин',type:'number',min:1,max:1440,value:w.result?.minutes},
  {key:'resultNote',label:'Заметка (необязательно)',multiline:true,maxLength:300,required:false,value:w.result?.note||''}
 ],'run_workout_result',{code:c.code,originalDate:w.date,expectedVersion:c.runVersion},'Результат не списывает занятия с абонемента.');
}
function renderCoachRun(c,root){
 root.append(btn('＋ Добавить беговую тренировку',()=>coachRunEditor(c),'primary'));
 const runs=c.runWorkouts||[],today=dayKey(Date.now());
 if(!runs.length){root.append(empty('Беговых тренировок пока нет.'));return}
 const list=el('div',undefined,'coach-run-list');
 const ordered=[...runs.filter(x=>x.date>=today),...runs.filter(x=>x.date<today).reverse()];
 for(const w of ordered){
  const block=card();block.classList.add('coach-run-workout');
  const title=el('div',undefined,'coach-run-heading');title.append(el('h3',coachRunLabel(w.type)),el('small',w.date.split('-').reverse().join('.')));block.append(title);
  const metrics=[w.km!==null?w.km+' км':null,w.minutes!==null?w.minutes+' мин':null,w.pace?w.pace+' /км':null].filter(Boolean);if(metrics.length)block.append(el('strong',metrics.join(' · '),'coach-run-metrics'));
  if(w.details)block.append(el('p',w.details,'coach-run-details'));
  if(w.result){const seconds=Math.round(w.result.minutes*60/w.result.km);block.append(el('small','Выполнено: '+w.result.km+' км · '+w.result.minutes+' мин · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+'/км','coach-run-result'));if(w.result.note)block.append(el('p',w.result.note,'coach-run-details'))}
  const tools=el('div',undefined,'coach-run-actions');tools.append(btn('Редактировать',()=>coachRunEditor(c,w),'secondary'));
  if(w.type!=='rest'&&w.date<=today)tools.append(btn(w.result?'Изменить результат':'Записать результат',()=>coachRunResultEditor(c,w),'secondary'));
  block.append(tools);
  const extras=el('details',undefined,'coach-run-extra');extras.append(el('summary','Ещё'));
  if(w.result)extras.append(action('Удалить результат','Удалить только результат? План останется.','run_workout_result_clear',{code:c.code,originalDate:w.date,expectedVersion:c.runVersion}));
  extras.append(btn('Копировать на другую дату',()=>coachRunEditor(c,w,true),'secondary'));
  extras.append(action('Удалить тренировку','Удалить эту беговую тренировку и её записанный результат?','run_workout_delete',{code:c.code,originalDate:w.date,expectedVersion:c.runVersion}));block.append(extras);list.append(block);
 }
 root.append(list);
}
const cwShift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*dayms).toISOString().slice(0,10);
const cwMonday=d=>cwShift(d,-(new Date(d+'T00:00:00Z').getUTCDay()+6)%7);
const cwDate=d=>d.slice(5).split('-').reverse().join('.');
const cwRun=w=>w?{type:w.type,km:w.km??'',minutes:w.minutes??'',pace:w.pace||'',details:w.details||'',...(w.result?{result:w.result}:{})}:null;
function cwDraft(c,start){
 const entries=(c.coachWeeks||[]).find(w=>w.start===start)?.entries||[];
 return Array.from({length:7},(_,i)=>{const e=entries[i];return {kind:e?.kind||'none',day:e?.day??0,unavailable:e?.available===false,run:cwRun((c.runWorkouts||[]).find(w=>w.date===cwShift(start,i)))}});
}
function cwOpen(c,start=cwMonday(dayKey(Date.now()))){coachEditor={op:'weekplan',start,days:cwDraft(c,start),dirty:false};renderCoach()}
function coachWeekEditor(c){
 const st=coachEditor,wrap=el('div',undefined,'cw-editor'),today=dayKey(Date.now()),monday=cwMonday(today),status=el('p',undefined,'muted'),list=el('div',undefined,'cw-list'),navigation=el('div',undefined,'cw-nav');
 const S=planDays(c.trainingPlan),H=c.hyroxPlan?.days||[],tracker=coachAITracker('week:'+c.code+':'+st.start);
 const current=()=>data?.isOwner&&coachEditor===st&&coachClient===c.code&&coachVisible();
 const dirty=()=>{st.dirty=true;status.textContent='Черновик · клиент пока не видит изменений.'};
 const changeWeek=n=>{const next=cwShift(st.start,n*7);if(Math.abs(Date.parse(next)-Date.parse(monday))>84*dayms)return;const go=()=>cwOpen(c,next);if(st.dirty)confirmCoach('Перейти без сохранения черновика недели?',go);else go()};
 const prev=btn('‹',()=>changeWeek(-1),'secondary'),next=btn('›',()=>changeWeek(1),'secondary');prev.disabled=Date.parse(st.start)<=Date.parse(monday)-84*dayms;next.disabled=Date.parse(st.start)>=Date.parse(monday)+84*dayms;
 navigation.append(prev,el('strong',cwDate(st.start)+' — '+cwDate(cwShift(st.start,6))),next);
 wrap.append(navigation,el('small','Дни по Сахалину · выбери тренировку нажатием.','muted'),status,list);
 const assigned=(d)=>d.kind==='strength'?S[d.day]:d.kind==='hyrox'?H[d.day]:null;
 const label=d=>d.unavailable?'День программы изменён':d.kind==='strength'?'STRENGTH':d.kind==='hyrox'?'HYROX':d.kind==='rest'?'REST DAY':d.run?'RUNNING':'Не назначено';
 const dates={strength:new Set(),hyrox:new Set()};let historyEpoch=0;
 const summaryNodes=[];
 st.clearHistory=()=>{historyEpoch++;dates.strength.clear();dates.hyrox.clear();summaryNodes.forEach((n,i)=>mark(i,n))};
 function mark(i,node){const d=st.days[i],date=cwShift(st.start,i),done=d.run?.result||dates[d.kind]?.has(date);node.classList.toggle('cw-done',!!done);node.textContent=done?'✓ Есть запись':''}
 function paint(open=-1){
  list.replaceChildren();summaryNodes.length=0;
  st.days.forEach((d,i)=>{
   const date=cwShift(st.start,i),row=el('details',undefined,'cw-day'),head=el('summary',undefined,'cw-row'),day=el('span',undefined,'cw-date'),copy=el('span',undefined,'cw-copy'),state=el('small',undefined,'cw-completed');
   day.append(el('small',['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'][i]),el('strong',date.slice(-2)));
   const parts=[assigned(d)?.title,d.run?coachRunLabel(d.run.type)+(d.run.km?' · '+d.run.km+' км':''):null].filter(Boolean);
   copy.append(el('strong',label(d),'cw-'+(d.kind==='none'&&d.run?'running':d.kind)),el('small',parts.join(' · ')||(d.kind==='rest'?'Восстановление':'Выбрать тренировку')));mark(i,state);summaryNodes.push(state);
   head.append(day,copy,state,el('span','›','cw-arrow'));row.append(head);row.open=i===open;
   const body=el('div',undefined,'cw-fields'),select=el('select');select.setAttribute('aria-label','Тренировка '+cwDate(date));
   const opts=[['none','Не назначено'],['rest','Отдых'],...S.map((x,i)=>['strength:'+i,'STRENGTH · '+x.title]),...H.map((x,i)=>['hyrox:'+i,'HYROX · '+x.title])];
   if(d.unavailable)opts.push(['stale','День изменён — выбери заново']);
   opts.forEach(([k,v])=>{const o=el('option',v);o.value=k;select.append(o)});select.value=d.unavailable?'stale':d.kind==='strength'||d.kind==='hyrox'?d.kind+':'+d.day:d.kind;
   select.addEventListener('change',()=>{const [kind,index]=select.value.split(':');if(kind==='stale')return;d.kind=kind;d.day=Number(index)||0;d.unavailable=false;dirty();paint(i)});
   body.append(select);
   if(assigned(d)&&!d.unavailable){
    const plan=assigned(d),details=el('details');details.append(el('summary',d.kind==='strength'?'Упражнения · '+(plan.exercises?.length||0):'Блоки · '+(plan.blocks?.length||0)));
    for(const x of d.kind==='strength'?plan.exercises||[]:plan.blocks||[])details.append(el('p',d.kind==='strength'?planExerciseText(x):hyroxBlockText(x),'muted'));body.append(details,btn('Редактировать тренировку',()=>{const go=()=>{coachClientTab=d.kind;coachEditor={op:d.kind==='strength'?'training_plan':'hyrox_plan',initialDay:d.day};renderCoach()};if(st.dirty)confirmCoach('Закрыть черновик недели без сохранения и открыть день программы?',go);else go()},'secondary'));
   }
   if(d.run){
    const r=d.run;body.append(el('strong','RUNNING'));
    if(r.result)body.append(el('small','✓ Результат записан. Перенос и изменение заблокированы.','muted'));
    else{
     const fields=[['type','Вид','select'],['km','Дистанция, км','number'],['minutes','Время, мин','number'],['pace','Темп / км','text'],['details','Описание','textarea']];
     for(const [key,name,type] of fields){const field=el('label',name),input=el(type==='select'?'select':type==='textarea'?'textarea':'input');if(type==='select')for(const [k,v] of coachRunTypes){const o=el('option',v);o.value=k;input.append(o)}else if(type!=='textarea')input.type=type;
      if(key==='km'){input.min='.1';input.max='100';input.step='.01'}if(key==='minutes'){input.min='1';input.max='1440'}if(key==='pace')input.maxLength=36;if(key==='details')input.maxLength=800;
      input.value=r[key]??'';input.addEventListener(type==='select'?'change':'input',()=>{r[key]=input.value;dirty()});field.append(input);body.append(field)}
     body.append(btn('Убрать бег из недели',()=>confirmCoach('Убрать назначенную пробежку? Результатов в этой записи нет.',()=>{d.run=null;dirty();paint(i)}),'secondary'));
    }
   }else body.append(btn('＋ Беговая тренировка',()=>{if(d.kind==='rest')d.kind='none';d.run={type:'easy',km:'',minutes:'',pace:'',details:''};dirty();paint(i)},'secondary'));
   const move=el('select');move.setAttribute('aria-label','Перенести день '+cwDate(date));const placeholder=el('option','Перенести / поменять местами');placeholder.value='';move.append(placeholder);
   for(let j=0;j<7;j++)if(j!==i){const opt=el('option',cwDate(cwShift(st.start,j)));opt.value=String(j);move.append(opt)}move.value='';
   move.addEventListener('change',()=>{if(move.value==='')return;const j=Number(move.value);if(d.run?.result||st.days[j].run?.result){cs('День с записанным результатом бега нельзя переносить.');move.value='';return}const tmp=st.days[j];st.days[j]=d;st.days[i]=tmp;dirty();paint(j)});
   if(!d.run?.result)body.append(move);row.append(body);list.append(row);
  });
 }
 paint();
 if(!st.dirty)status.textContent='Изменения сохраняются после назначения недели.';
 const copyWeek=btn('Копировать предыдущую неделю',()=>confirmCoach('Копировать план прошлой недели? Существующие пробежки с результатами останутся, результаты прошлой недели не копируются.',()=>{
  const prior=cwDraft(c,cwShift(st.start,-7));for(let i=0;i<7;i++){const x=prior[i],existing=st.days[i].run;st.days[i]={...x,run:existing|| (x.run?{type:x.run.type,km:x.run.km,minutes:x.run.minutes,pace:x.run.pace,details:x.run.details}:null)};if(st.days[i].run&&st.days[i].kind==='rest'&&st.days[i].run.type!=='rest')st.days[i].kind='none'}dirty();paint()
 }),'secondary');
 const ai=btn('✦ Составить неделю с ИИ',()=>confirmCoach('ИИ распределит только уже созданные силовые и HYROX-дни, не меняя бег, упражнения и веса. Отправляются только обезличенные варианты. Используется общий лимит ИИ.',async()=>{
  if(!current()||st.aiBusy)return;st.aiBusy=true;ai.disabled=true;status.textContent='ИИ готовит черновик…';const snapshot=JSON.stringify(st.days);
  try{const base={code:c.code,start:st.start,days:st.days.map(x=>({run:!!x.run})),confirm:true},payload=tracker?tracker.prepare(base):{...base,requestId:nonce()};
   const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'coach_week_ai',...payload})}),out=await r.json();tracker?.received(r.status,out.error,payload.requestId);if(!current())return;if(!r.ok||!Array.isArray(out.days)||out.days.length!==7)throw Error(out.error||'ИИ недоступен.');if(snapshot!==JSON.stringify(st.days))throw Error('Черновик изменился. Повтори запрос.');
   out.days.forEach((key,i)=>{if(st.days[i].run)return;const [kind,index]=key.split(':');st.days[i]={kind,day:Number(index)||0,run:null,unavailable:false}});dirty();paint();status.textContent='Предложение ИИ · проверь и назначь программу.';
  }catch(e){if(current())status.textContent=e.message||'ИИ временно недоступен.'}finally{st.aiBusy=false;if(current())ai.disabled=false}
 }),'secondary');ai.disabled=!S.length&&!H.length||st.aiBusy===true;
 const save=btn('Назначить программу',()=>{if(!current()||coachBusy)return;if(st.days.some(x=>x.unavailable)){cs('Выбери новый день вместо изменённого.');return}
  const weekRow=(c.coachWeeks||[]).find(w=>w.start===st.start),days=st.days.map(x=>({kind:x.kind,day:x.day,run:x.run?{type:x.run.type,km:x.run.km,minutes:x.run.minutes,pace:x.run.pace,details:x.run.details}:null}));
  confirmCoach('Назначить неделю '+cwDate(st.start)+' — '+cwDate(cwShift(st.start,6))+' клиенту? Силовые и HYROX-программы, дневник, абонемент и оплаты не изменятся.',async()=>{
   if(!current())return;
   if(await coachRequest('coach_action',{op:'week_plan_save',confirm:true,code:c.code,start:st.start,days,expectedWeekVersion:weekRow?.revision??c.emptyWeekVersion,expectedRunVersion:c.runVersion,expectedStrengthVersion:c.trainingPlanVersion??null,expectedHyroxId:c.hyroxPlan?.id??null})){
    const fresh=coachData.clients.find(x=>x.code===c.code);if(fresh&&current())cwOpen(fresh,st.start);
   }
  });
 },'primary');
 wrap.append(copyWeek,ai,save);
 // Read permitted date summaries only; no automatic AI call. Late replies never repaint another client.
 if(typeof tg!=='undefined'&&tg?.initData&&typeof appFetch==='function')for(const [kind,allowed] of [['strength',c.strengthShared],['hyrox',c.hyroxShared]])if(allowed&&!c.manual){
  (async()=>{const epoch=historyEpoch;try{const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,code:c.code,...(kind==='strength'?{action:'coach_strength_progress'}:{action:'coach_athlete_progress',mode:'hyrox'})})}),out=await r.json();if(!current()||epoch!==historyEpoch||!r.ok)return;dates[kind]=new Set(kind==='strength'?(out.sessions||[]).map(x=>x.date):out.completedDates||[]);summaryNodes.forEach((n,i)=>mark(i,n))}catch{}})();
 }
 return wrap;
}
// Read-only weekly plan/fact: absence of a result is not proof of a missed visit.
function cwStrengthFact(day,sessions){
 const required=new Map();
 for(const e of day?.exercises||[]){
  if(!e.name||!Number.isInteger(e.sets)||e.sets<1)return null;
  const k=clNameKey(e.name);required.set(k,(required.get(k)||0)+e.sets);
 }
 if(!required.size)return null;
 let best=0,recorded=false,bestRows=[];const total=[...required.values()].reduce((a,b)=>a+b,0);
 // Do not merge unrelated workouts or separate attempts on the same day.
 for(const s of sessions){
  const actual=new Map(),details=[];
  for(const e of s.exercises||[]){
   if(typeof e?.name!=='string'||!Array.isArray(e.sets))continue;
   const k=clNameKey(e.name),sets=e.sets.filter(v=>Number.isFinite(v?.weight)&&v.weight>=0&&Number.isInteger(v.reps)&&v.reps>0),n=sets.length;
   if(n){recorded=true;actual.set(k,(actual.get(k)||0)+n);if(required.has(k))details.push({name:e.name,sets})}
  }
  const matched=[...required].reduce((n,[k,v])=>n+Math.min(v,actual.get(k)||0),0);if(matched>best){best=matched;bestRows=details}
 }
 return {matched:best,total,recorded,exercises:bestRows};
}
function cwWeekFactModel(c,start,today,source={}){
 const rows=[],entries=(c.coachWeeks||[]).find(w=>w.start===start)?.entries||[],S=planDays(c.trainingPlan),H=c.hyroxPlan?.days||[];
 const make=(kind,title,date,detail,extra={})=>({kind,title,date,detail,state:date>today?'planned':'unrecorded',...extra});
 for(let i=0;i<7;i++){
  const date=cwShift(start,i),e=entries[i],run=(c.runWorkouts||[]).find(w=>w.date===date),items=[];
  if(e&&['strength','hyrox'].includes(e.kind)){
   const kind=e.kind,day=(kind==='strength'?S:H)[e.day],item=make(kind,e.title||day?.title||'',date,kind==='strength'&&day?.exercises?.length?'Упражнений: '+day.exercises.length:kind==='hyrox'&&day?.blocks?.length?'Блоков: '+day.blocks.length:'');
   if(e.available===false||!day||day.title!==e.title){item.state='changed';item.detail='День программы изменён'}
   else if(date<=today){
    const history=source[kind];
    if(history?.state!=='ready'){item.state=history?.state||'locked'}
    else if(kind==='strength'){
     const f=cwStrengthFact(day,(history.sessions||[]).filter(s=>s.date===date));
     if(!f){item.state='changed';item.detail='Нет состава назначенного дня'}
     else if(f.matched){item.state=f.matched===f.total?'done':'partial';item.detail=f.matched+' из '+f.total+' назначенных подходов';item.exercises=f.exercises}
     else if(f.recorded){item.state='other';item.detail='Есть другая силовая запись'}
    }else if(history.planId!==c.hyroxPlan?.id){item.state='changed';item.detail='План изменён · обнови карточку'}
    else{
     const matches=(history.planResults||[]).filter(r=>r.date===date&&r.day===e.day),r=matches.find(x=>x.completion==='complete')||matches.find(x=>x.completion==='partial');
     if(r){item.state=r.completion==='complete'?'done':'partial';item.detail='Время · '+athleteTime(r.seconds)}
     else if((history.completedDates||[]).includes(date)){item.state='other';item.detail='Есть другая HYROX-запись'}
    }
   }
   items.push(item);
  }
  if(run&&run.type!=='rest'){
   const item=make('running',coachRunLabel(run.type),date,[run.km?cpFmt(run.km)+' км':'',run.minutes?run.minutes+' мин':''].filter(Boolean).join(' · '));
   if(date<=today&&run.result&&Number.isFinite(run.result.km)&&run.result.km>0&&Number.isFinite(run.result.minutes)&&run.result.minutes>0){
    const r=run.result,full=run.km? r.km>=run.km:run.minutes?r.minutes>=run.minutes:true;item.state=full?'done':'partial';
    item.detail=(run.km?'План '+cpFmt(run.km)+' км · ':run.minutes?'План '+run.minutes+' мин · ':'')+'Факт '+cpFmt(r.km)+' км · '+r.minutes+' мин';
   }
   items.push(item);
  }
  rows.push({date,items,rest:!items.length&&(e?.kind==='rest'||run?.type==='rest')});
 }
 const all=rows.flatMap(x=>x.items),done=all.filter(x=>x.state==='done').length,unknown=all.filter(x=>['locked','loading','error','changed'].includes(x.state)).length;
 return {rows,total:all.length,done,unknown,percent:all.length?Math.floor(100*done/all.length):null};
}
function renderCoachWeekFact(c,root){
 const today=dayKey(Date.now()),monday=cwMonday(today),generation=coachProgressGeneration,session=typeof tg!=='undefined'?tg?.initData:null;
 let start=monday,serial=0,source={};
 const panel=el('div',undefined,'wf-panel'),nav=el('div',undefined,'cw-nav'),range=el('strong'),body=el('div',undefined,'wf-body');
 const current=()=>data?.isOwner&&coachClient===c.code&&coachClientTab==='weekfact'&&coachVisible()&&generation===coachProgressGeneration&&typeof tg!=='undefined'&&tg?.initData===session;
 const move=n=>{const next=cwShift(start,n*7);if(Math.abs(Date.parse(next)-Date.parse(monday))<=84*dayms){start=next;load()}};
 const prev=btn('‹',()=>move(-1)),next=btn('›',()=>move(1));prev.setAttribute('aria-label','Предыдущая неделя');next.setAttribute('aria-label','Следующая неделя');nav.append(prev,range,next);
 const paint=()=>{
  const m=cwWeekFactModel(c,start,today,source);
  range.textContent=cwDate(start)+' — '+cwDate(cwShift(start,6));prev.disabled=Date.parse(start)<=Date.parse(monday)-84*dayms;next.disabled=Date.parse(start)>=Date.parse(monday)+84*dayms;
  const score=el('div',undefined,'wf-score'),head=el('div',undefined,'wf-score-head'),bar=el('div',undefined,'wf-bar'),fill=el('span');
  head.append(el('strong','Подтверждённое выполнение'),el('b',m.percent===null?'—':(m.unknown?'≥':'')+m.percent+'%'));fill.style.setProperty('width',(m.percent??0)+'%');bar.append(fill);
  score.append(head,bar,el('small',m.total?m.done+' из '+m.total+' тренировок подтверждено':'Нет назначенных тренировок','muted'));
  if(m.unknown)score.append(el('small','Не проверено: '+m.unknown+' · процент является нижней оценкой.','muted'));
  const list=el('div',undefined,'wf-list');
  const labels={done:'✓ Выполнено',partial:'Частично',planned:'Запланировано',unrecorded:'Нет записи',locked:'Нет доступа',loading:'Проверяем…',error:'Данные недоступны',changed:'План изменён',other:'Другая запись'};
  for(const [i,d] of m.rows.entries()){
   const row=el('article',undefined,'wf-day'),date=el('div',undefined,'cw-date'),content=el('div',undefined,'wf-day-items');
   date.append(el('small',['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'][i]),el('strong',d.date.slice(-2)));row.append(date,content);
   if(!d.items.length)content.append(el('strong',d.rest?'Отдых':'Не назначено','muted'));
   for(const item of d.items){const block=el('div',undefined,'wf-item');block.append(el('strong',({strength:'STRENGTH',hyrox:'HYROX',running:'RUNNING'})[item.kind]+(item.title?' · '+item.title:'')),el('small',labels[item.state],'wf-state '+item.state));if(item.detail)block.append(el('small',item.detail,'muted'));if(item.exercises?.length){const details=el('details',undefined,'wf-exercises');details.append(el('summary','Фактические подходы'));for(const x of item.exercises)details.append(el('small',x.name+' · '+x.sets.map(v=>cpFmt(v.weight)+' кг × '+v.reps).join(' / '),'muted'));block.append(details)}content.append(block)}
   list.append(row);
  }
  body.replaceChildren(score,list,el('small','Силовые: совпадение названий и количества подходов в одной записи, без проверки веса и повторов. HYROX: результат текущего плана. Бег: дистанция (или длительность, если дистанция не назначена). Нет записи — не пропуск.','muted'));
 };
 async function load(force=false){
  const ticket=++serial,weekStart=start,assigned=(c.coachWeeks||[]).find(w=>w.start===start)?.entries||[];
  source={};
  const jobs=[];
  for(const [kind,allowed] of [['strength',c.strengthShared],['hyrox',c.hyroxShared]]){
   const needed=assigned.some((e,i)=>e?.kind===kind&&e.available!==false&&cwShift(start,i)<=today);
   if(!needed)continue;
   if(c.manual||!session||(!allowed&&!force)){source[kind]={state:'locked'};continue}
   source[kind]={state:'loading'};
   jobs.push((async()=>{
    let value;
    try{
     const action=kind==='strength'?{action:'coach_strength_progress'}:{action:'coach_athlete_progress',mode:'hyrox'};
     const r=await appFetch('/api/miniapp',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:session,code:c.code,...action})}),out=await r.json();
     if(!r.ok)value={state:r.status===403?'locked':'error'};
     else if(kind==='strength'&&Array.isArray(out.sessions))value={state:'ready',sessions:out.sessions};
     else if(kind==='hyrox'&&Array.isArray(out.planResults))value={state:'ready',planId:out.planId,planResults:out.planResults,completedDates:out.completedDates||[]};
     else value={state:'error'};
    }catch{value={state:'error'}}
    if(current()&&ticket===serial&&start===weekStart){source[kind]=value;paint()}
   })());
  }
  paint();await Promise.all(jobs);
 }
 panel.append(nav,body,btn('Редактировать программу',()=>{coachClientTab='plans';cwOpen(c,start)},'primary'),btn('Проверить данные',()=>load(true),'secondary'));root.append(panel);load();
}
function renderClientPlans(c,root){
 root.append(btn('Недельный план',()=>cwOpen(c),'primary'));
 const shortcuts=el('div',undefined,'coach-client-shortcuts coach-plan-directions');
 shortcuts.append(clientLink('Силовые',c.trainingPlan?.title||'Назначить план','strength'),clientLink('HYROX',c.hyroxPlan?.title||'Назначить план','hyrox'),clientLink('Бег',c.runWorkouts?.length?'Тренировок: '+c.runWorkouts.length:'Назначить план','running'));root.append(shortcuts);
 root.append(btn('Редактировать силовые',()=>quickCoachPlan(c),'primary'),btn('Редактировать HYROX',()=>{coachClientTab='hyrox';coachEditor={op:'hyrox_plan'};renderCoach()},'secondary'),btn('＋ Добавить беговую тренировку',()=>coachRunEditor(c),'secondary'));
}
function renderClientSchedule(c,root){
 const free=freeOptions(),upcoming=clientUpcoming(c),pending=clientPending(c);
 if(free.length)root.append(btn('＋ Записать на тренировку',()=>showEditor('Выбрать время',[{key:'slot',label:'Свободное время (Сахалин)',options:free}],'book',{code:c.code}),'primary'));
 else root.append(el('p','Нет свободных слотов. Добавить время можно в общем разделе «Запись».','muted'));
 if(pending.length){root.append(el('h3','Ожидают отметки'));for(const s of pending)root.append(attendanceCard(s))}
 const missed=coachData.slots.filter(s=>s.client===c.code&&s.missed&&!s.attended).sort((a,b)=>b.at-a.at);
 if(missed.length){const list=card();list.append(el('h3','Подтверждённые пропуски'));for(const s of missed){const row=el('div',undefined,'coach-booking-row');row.append(el('strong',cdate(s.at)),missedAction(s,true));list.append(row)}root.append(list)}
 const bookings=card();bookings.append(el('h3','Ближайшие тренировки'));
 if(!upcoming.length)bookings.append(el('p','Записей пока нет.'));
 for(const s of upcoming){const row=el('div',undefined,'coach-booking-row');row.append(el('strong',cdate(s.at)));if(free.length)row.append(btn('Перенести',()=>showEditor('Перенос записи',[{key:'next',label:'Новое свободное время (Сахалин)',options:free}],'move',{code:c.code,slot:s.id},'Сначала согласуй время с клиентом.'),'secondary'));bookings.append(row)}
 root.append(bookings);
 if(c.manual)root.append(clientManualVisit(c));
}
function athletePeriod(root,render){
 let period=30;const filters=el('div',undefined,'sp-filters'),content=el('div',undefined,'coach-athlete-content');
 const update=()=>{for(const b of filters.children){const active=Number(b.dataset.days)===period;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))}content.replaceChildren();const today=dayKey(Date.now()),first=new Date(Date.parse(today+'T00:00:00Z')-(period-1)*dayms).toISOString().slice(0,10);render(content,first,today)};
 for(const [n,label] of [[7,'Неделя'],[30,'Месяц'],[90,'3 месяца']]){const b=btn(label,()=>{period=n;update()},'sp-filter');b.dataset.days=String(n);filters.append(b)}
 root.replaceChildren(filters,content);update();
}
const athleteTime=seconds=>Math.floor(Math.round(seconds)/60)+':'+String(Math.round(seconds)%60).padStart(2,'0');
function athleteSeries(root,groups,{format=v=>String(v),unit='',lower=false}={}){
 const panel=card(),items=groups.filter(g=>g.points.length);panel.append(el('h3','Динамика'));
 if(!items.length){panel.append(empty('За этот период нет записей.'));root.append(panel);return}
 const pick=el('select'),plot=el('div',undefined,'coach-athlete-plot');pick.setAttribute('aria-label','Показатель');
 items.forEach((g,i)=>{const o=el('option',g.name);o.value=String(i);pick.append(o)});pick.value='0';
 const draw=()=>{const g=items[Number(pick.value)]||items[0],points=g.points.slice().sort((a,b)=>a.date.localeCompare(b.date)),last=points.at(-1),best=points.reduce((a,b)=>lower?Math.min(a,b.value):Math.max(a,b.value),points[0].value);plot.replaceChildren(el('h2',format(last.value)+(unit?' '+unit:'')),el('p',lower?'Лучший результат за период: '+format(best):'Последняя запись · '+last.date,'muted'));
  if(typeof strengthProgressSvg==='function'&&typeof document.createElementNS==='function')plot.append(strengthProgressSvg(points,{unit,format,label:g.name}));
  if(points.length>1){const change=last.value-points[0].value;plot.append(el('small','Изменение с первой записи: '+(change>0?'+':'')+(lower?((change<0?'−':'')+athleteTime(Math.abs(change))):String(Math.round(change*10)/10))+(unit?' '+unit:''),'muted'))}
  const detail=el('details');detail.append(el('summary','История · '+points.length));for(const p of points.slice().reverse())detail.append(el('p',p.date+' · '+format(p.value)+(unit?' '+unit:'')));plot.append(detail);
 };
 pick.addEventListener('change',draw);panel.append(pick,plot);root.append(panel);draw();
}
function renderRunningAthlete(root,c){
 athletePeriod(root,(out,first,today)=>{
  const planned=(c.runWorkouts||[]).filter(x=>x.type!=='rest'&&x.date>=first&&x.date<=today),done=planned.filter(x=>x.result&&x.result.km>0&&x.result.minutes>0);
  out.append(coachStats([['Запланировано',planned.length],['С результатом',done.length],['Дистанция',Math.round(done.reduce((n,x)=>n+x.result.km,0)*100)/100+' км']]));
  const groups=new Map();for(const x of done){const distance=x.result.km,key=String(distance);if(!groups.has(key))groups.set(key,{name:distance+' км',points:[]});groups.get(key).points.push({date:x.date,value:x.result.minutes*60})}
  athleteSeries(out,[...groups.values()],{format:athleteTime,lower:true});out.append(el('p','Время сравнивается только на одинаковой фактической дистанции. Данные из беговых записей тренера, не из Garmin.','muted'));
 });
}
// Overview uses only permission-checked saved diary results, never prescribed loads.
function coachProgressOverviewModel(attendance,sessions,today){
 const first=new Date(Date.parse(today+'T00:00:00Z')-29*dayms).toISOString().slice(0,10);
 const within=d=>typeof d==='string'&&d>=first&&d<=today;
 const visitDates=new Set((attendance?.visits||[]).map(x=>x.date).filter(within));
 const slots=(attendance?.slots||[]).filter(x=>within(x.date));
 const attended=slots.filter(x=>x.state==='attended').length,missed=slots.filter(x=>x.state==='missed').length;
 const diary=sessions===null?null:sessions.filter(x=>within(x.date));
 // Include earlier saved history to distinguish a true new maximum from
 // the first result of the current month.
 const model=sessions===null?null:strengthProgressModel(sessions,today,30,strengthProgressExercise);
 const active=new Set([...visitDates,...slots.filter(x=>x.state==='attended').map(x=>x.date),...(diary||[]).map(x=>x.date)]);
 const days=Array.from({length:30},(_,i)=>{const date=new Date(Date.parse(first+'T00:00:00Z')+i*dayms).toISOString().slice(0,10);return {date,active:active.has(date)}});
 return {first,today,days,count:model?.count??null,newRecords:model?.newRecords??null,records:model?.records||[],series:model?.series||[],attendance:attendance&&attended+missed?Math.round(100*attended/(attended+missed)):null,visits:attendance?attendance.visits.filter(x=>within(x.date)).length:null,pending:slots.filter(x=>x.state==='pending').length};
}
const cpFmt=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
const cpDelta=n=>(n>0?'+':'')+cpFmt(n);
const cpWeightChange=points=>points.length>1?Math.round((points.at(-1).value-points[0].value)*100)/100:null;
function cpSavedSessions(sessions,today){
 // The existing API returns chronological sessions without private titles or IDs.
 // Keep separate workouts on the same day separate and label their ordinal.
 const items=sessions.filter(s=>typeof s?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s.date)&&s.date<=today&&Array.isArray(s.exercises)).sort((a,b)=>a.date.localeCompare(b.date));
 const counts=new Map(),seen=new Map();
 for(const s of items)counts.set(s.date,(counts.get(s.date)||0)+1);
 return items.map(s=>{const ordinal=(seen.get(s.date)||0)+1;seen.set(s.date,ordinal);return {date:s.date,label:s.date.split('-').reverse().join('.')+(counts.get(s.date)>1?' · №'+ordinal:''),exercises:s.exercises}});
}
function cpSessionComparison(a,b){
 const summarize=s=>{
  const groups=new Map();
  for(const e of s?.exercises||[]){
   if(typeof e?.name!=='string'||!e.name.trim()||!Array.isArray(e.sets))continue;
   const actual=e.sets.filter(v=>Number.isFinite(v?.weight)&&v.weight>=0&&Number.isInteger(v.reps)&&v.reps>0);
   if(!actual.length)continue;
   const {id,name}=strengthProgressExercise(e.name),g=groups.get(id)||{id,name,weight:0,reps:0,sets:0,bestReps:0};
   for(const v of actual){if(v.weight>g.weight){g.weight=v.weight;g.bestReps=v.reps}else if(v.weight===g.weight)g.bestReps=Math.max(g.bestReps,v.reps);g.sets++;g.reps+=v.reps}
   groups.set(id,g);
  }
  return groups;
 };
 const left=summarize(a),right=summarize(b);
 return [...left.values()].filter(x=>right.has(x.id)).map(x=>{const y=right.get(x.id);return {name:x.name,before:x,after:y,delta:Math.round((y.weight-x.weight)*100)/100}});
}
function renderCoachSessionComparison(panel,sessions,today){
 const items=cpSavedSessions(sessions,today);
 panel.replaceChildren(el('h3','Сравнение тренировок'));
 if(items.length<2){panel.append(el('p','Нужны минимум две сохранённые тренировки.','muted'));return}
 const inputs=el('div',undefined,'cp-compare-inputs'),before=el('select'),after=el('select');
 for(const [label,select] of [['Первая тренировка',before],['Вторая тренировка',after]]){
  select.setAttribute('aria-label',label);
  items.forEach((s,i)=>{const o=el('option',s.label);o.value=String(i);select.append(o)});
  const field=el('label',label);field.append(select);inputs.append(field);
 }
 before.value=String(items.length-2);after.value=String(items.length-1);
 const result=el('div',undefined,'cp-comparison-results');
 const paint=()=>{
  if(before.value===after.value){result.replaceChildren(el('p','Выбери две разные тренировки.','muted'));return}
  const rows=cpSessionComparison(items[Number(before.value)],items[Number(after.value)]);
  if(!rows.length){result.replaceChildren(el('p','Нет общих упражнений. Выбери другие тренировки.','muted'));return}
  result.replaceChildren();
  const head=el('div',undefined,'cp-compare-head');head.append(el('small','Первая'),el('small','Вторая'),el('small','Δ вес'));result.append(head);
  for(const r of rows){
   const row=el('article',undefined,'cp-compare-row'),values=el('div',undefined,'cp-compare-values');
   const value=x=>{const cell=el('div');cell.append(el('strong',cpFmt(x.weight)+' кг × '+x.bestReps),el('small',x.sets+' подх. · '+x.reps+' повт.'));return cell};
   const delta=el('strong',cpDelta(r.delta)+' кг','cp-change '+(r.delta>0?'up':r.delta<0?'down':'flat'));
   values.append(value(r.before),value(r.after),delta);row.append(el('strong',r.name),values);result.append(row);
  }
  result.append(el('small','Максимальный записанный вес и повторы в лучшем подходе. Сравниваются только одинаковые упражнения; изменение веса не равно оценке силы.','muted'));
 };
 before.addEventListener('change',paint);after.addEventListener('change',paint);
 panel.append(inputs,result,el('small','По доступному дневнику (до 60 тренировок).','muted'));paint();
}
function renderCoachProgressOverview(root,c,attendance,sessions,{failed=false,strengthDenied=false,retry}={}){
 const today=dayKey(Date.now()),model=coachProgressOverviewModel(attendance,sessions,today);
 const metric=(label,value)=>{const x=el('div',undefined,'cp-metric');x.append(el('span',label),el('strong',value));return x};
 const stats=el('div',undefined,'cp-metrics');
 stats.append(metric('Силовые тренировки',model.count===null?'—':String(model.count)),metric('Новые личные рекорды',model.newRecords===null?'—':String(model.newRecords)));
 const chart=el('article',undefined,'cp-panel cp-weight-chart'),plot=el('div',undefined,'cp-plot');
 chart.append(el('h3','Динамика веса'));
 const weights=el('article',undefined,'cp-panel cp-weights'),list=el('div',undefined,'cp-weight-list');
 const nodes=[el('p','Последние 30 дней · '+strengthProgressDate(model.first)+' — '+strengthProgressDate(today),'cp-period'),stats];
 if(model.series.length){
  const select=el('select');select.setAttribute('aria-label','Упражнение для графика');
  model.series.forEach((x,i)=>{const opt=el('option',x.name);opt.value=String(i);select.append(opt)});select.value='0';
  let showAll=false;
  const paintRows=()=>{
   list.replaceChildren();
   model.series.slice(0,showAll?undefined:5).forEach((x,i)=>{
    const points=x.points,change=cpWeightChange(points),row=btn(undefined,()=>{select.value=String(i);draw();chart.scrollIntoView?.({block:'nearest',behavior:'auto'})},'cp-weight-row');
    row.setAttribute('aria-pressed',String(Number(select.value)===i));
    const meta=el('span',undefined,'cp-weight-meta');meta.append(el('span',x.name),el('strong',cpFmt(points.at(-1).value)+' кг'));
    row.append(meta,el('span',change===null?'—':cpDelta(change)+' кг','cp-change '+(change>0?'up':change<0?'down':'flat')),el('span','›','cp-chevron'));list.append(row);
   });
   if(model.series.length>5)list.append(btn(showAll?'Свернуть':'Все упражнения · '+model.series.length,()=>{showAll=!showAll;paintRows()},'secondary'));
  };
  const draw=()=>{
   const x=model.series[Number(select.value)]||model.series[0],points=x.points,last=points.at(-1),change=cpWeightChange(points);
   const top=el('div',undefined,'cp-chart-top');top.append(el('strong',cpFmt(last.value)+' кг','cp-last'));
   if(change!==null){const percent=Math.round(change/points[0].value*1000)/10;top.append(el('span',cpDelta(percent)+'%','cp-change '+(change>0?'up':change<0?'down':'flat')))}
   plot.replaceChildren(top,el('small',change===null?'Одна запись — сравнивать пока не с чем.':'Первый → последний максимум за период','muted'));
   if(typeof document.createElementNS==='function')plot.append(strengthProgressSvg(points,{label:x.name}));
   const axis=el('div',undefined,'cp-axis');axis.append(el('span',strengthProgressDate(points[0].date)),el('span',strengthProgressDate(last.date)));plot.append(axis);paintRows();
  };
  select.addEventListener('change',draw);chart.append(select,plot);weights.append(el('h3','Рабочие веса'),list);draw();nodes.push(chart,weights);
 }else{chart.append(el('p',sessions===null?(strengthDenied?'Рабочие веса доступны с согласия клиента.':'Дневник пока недоступен.'):'За последние 30 дней нет сохранённых записей с отягощением.','muted'));nodes.push(chart)}
 if(sessions!==null){
  const comparison=el('article',undefined,'cp-panel cp-compare'),toggle=btn('Сравнение тренировок',()=>{
   comparison.hidden=!comparison.hidden;toggle.setAttribute('aria-expanded',String(!comparison.hidden));
   if(!comparison.hidden){renderCoachSessionComparison(comparison,sessions,today);comparison.scrollIntoView?.({block:'nearest',behavior:'auto'})}
  },'primary');comparison.hidden=true;toggle.setAttribute('aria-expanded','false');nodes.push(toggle,comparison);
  const recent=model.records.filter(r=>r.newInPeriod);
  if(recent.length){const records=el('details',undefined,'cp-details cp-records');records.append(el('summary','Новые личные рекорды · '+recent.length));
   for(const r of recent){const row=el('div',undefined,'cp-record-row');row.append(el('span',r.name),el('strong',cpFmt(r.value)+' кг'),el('small',strengthProgressDate(r.date)));records.append(row)}nodes.push(records)}
  nodes.push(el('small','Рекорд — улучшение прежнего максимума по упражнению в доступном дневнике, до 60 тренировок. Первый результат не считается новым рекордом.','muted'));
 }
 const calendar=el('article',undefined,'cp-panel'),grid=el('div',undefined,'cp-calendar');
 calendar.append(el('h3','Активность · 30 дней'),el('p',model.attendance===null?'Посещаемость: —':'Посещаемость: '+model.attendance+'%','cp-attendance'));
 for(const d of model.days){const dot=el('span',String(Number(d.date.slice(-2))),d.active?'cp-day active':'cp-day');dot.setAttribute('aria-label',d.date+(d.active?' · есть отметка':' · нет данных об активности'));grid.append(dot)}
 calendar.append(grid,el('small','Зелёный — посещение или запись в силовом дневнике. Пустой день не означает пропуск.','muted'),el('small',model.visits===null?'Посещения недоступны.':('Посещений: '+model.visits+' · без отметки: '+model.pending+'. Процент только среди подтверждённых и пропущенных записей.'),'muted'));
 const ai=el('article',undefined,'cp-panel cp-ai');ai.append(el('h3','✦ GS AI COACH'),el('p','Анализ динамики и рекомендации тренеру.','muted'),btn('Проанализировать клиента',()=>clientSection('insights'),'primary'));
 nodes.push(calendar,ai,btn('Редактировать программу',()=>clientSection('plans'),'secondary'));
 if(failed||strengthDenied)nodes.push(btn(failed?'Обновить данные':'Проверить доступ',retry,'secondary'));
 root.replaceChildren(...nodes);
}
function renderClientProgress(c,root){
 const summary=card();summary.append(el('h3','Сводка активности'));
 if(c.progress)summary.append(el('p','Неделя с '+c.progress.week+' · силовые: '+c.progress.strength+' дн. · HYROX: '+c.progress.hyrox+' дн.'),el('p','Обновлено: '+cdate(c.progress.at)));
 else summary.append(el('p','Сводка активности не предоставлена.'));
 const nav=el('div',undefined,'coach-athlete-tabs'),content=el('div',undefined,'coach-strength-progress'),generation=coachProgressGeneration,session=typeof tg!=='undefined'?tg?.initData:null;
 let mode='overview',serial=0,strengthCache=null,strengthEpoch=0,strengthSerial=0;
 const current=()=>coachHistoryCurrent(session)&&generation===coachProgressGeneration&&coachClient===c.code&&coachClientTab==='progress';
 const clear=()=>{strengthCache=null;strengthEpoch++;strengthSerial++};coachClearStrengthRead=clear;
 const request=async (action,force=false)=>{
  if(action.mode==='attendance')return coachAttendanceRead(c.code,force);
  const strength=action.action==='coach_strength_progress',previous=strength&&!force?strengthCache:null,epoch=strengthEpoch,ticket=strength?++strengthSerial:0;
  // Even with a local revision, the server must freshly verify the client's
  // permission. Never display cached weights without its explicit response.
  try{
   const r=await coachDashboardFetch(session,action.action,{code:c.code,...action,...(strength?{versioned:true,...(previous?{knownRevision:previous.revision}:{})}:{})}),out=await r.json();
   if(!current()||epoch!==strengthEpoch)throw Error('Карточка изменилась. Обнови данные.');
   if(!r.ok)throw Error(out.error||'Не удалось загрузить данные.');
   if(!strength)return out;
   if(out.unchanged===true){
    if(!previous||out.revision!==previous.revision||strengthCache!==previous)throw Error('История изменилась. Повтори запрос.');
    return {sessions:previous.sessions};
   }
   if(!Array.isArray(out.sessions))throw Error('Нет данных.');
   if(ticket===strengthSerial)strengthCache=typeof out.revision==='string'&&/^[a-f0-9]{64}$/.test(out.revision)?{revision:out.revision,sessions:out.sessions}:null;
   return out;
  }catch(e){if(strength&&current()&&ticket===strengthSerial)clear();throw e}
 };
 const load=async(kind,force=false)=>{
  if(!current())return;const ticket=++serial;content.replaceChildren(el('p','Загружаем данные…','muted'));
  const valid=()=>current()&&mode===kind&&ticket===serial;
  try{
   const out=await request(kind==='strength'?{action:'coach_strength_progress'}:{action:'coach_athlete_progress',mode:kind},force);
   if(!valid())return;
   if(kind==='strength'){if(!Array.isArray(out.sessions))throw Error('Нет данных.');renderStrengthProgress(content,out.sessions,{coachView:true});return}
   if(kind==='attendance'){athletePeriod(content,(view,first,today)=>{
    const visits=out.visits.filter(x=>x.date>=first&&x.date<=today).length,slots=out.slots.filter(x=>x.date>=first&&x.date<=today),count=k=>slots.filter(x=>x.state===k).length,marked=count('attended')+count('missed');
    view.append(coachStats([['Посещений',visits],['Подтверждено',count('attended')],['Пропуски',count('missed')],['Без отметки',count('pending')]]),el('p',marked?'Посещаемость среди отмеченных: '+Math.round(count('attended')/marked*100)+'%':'Нет отмеченных записей.','strong'),el('small','История расписания доступна с '+out.slotHistoryFrom+'. Неотмеченные записи исключены из процента.','muted'));
   });return}
   if(kind==='hyrox'){athletePeriod(content,(view,first,today)=>{
    const groups=new Map();for(const x of out.results.filter(x=>x.date>=first&&x.date<=today)){if(!groups.has(x.key))groups.set(x.key,{name:x.name,points:[]});groups.get(x.key).points.push({date:x.date,value:x.seconds})}
    view.append(coachStats([['Дни с результатом',out.completedDates.filter(d=>d>=first&&d<=today).length]]));athleteSeries(view,[...groups.values()],{format:athleteTime,lower:true});view.append(el('small','Сравниваются только одинаковые станции, вес и формат.','muted'));
   });return}
   if(kind==='body'){athletePeriod(content,(view,first,today)=>{
    const groups=[['weight','Вес, кг'],['waist','Талия, см'],['chest','Грудь, см'],['hips','Бёдра, см']].map(([key,name])=>({name,points:out.measurements.filter(x=>x.date>=first&&x.date<=today&&Number.isFinite(x[key])).map(x=>({date:x.date,value:x[key]}))}));
    athleteSeries(view,groups);if(out.photos.length){const photos=card(),imageBox=el('div');photos.append(el('h3','Фото прогресса'));let photoSerial=0;for(const p of out.photos.filter(x=>x.date>=first&&x.date<=today))photos.append(btn('Посмотреть · '+p.date,async()=>{const n=++photoSerial;imageBox.replaceChildren(el('p','Загрузка…'));try{const result=await request({action:'coach_athlete_progress',mode:'photo',photoId:p.id});if(!valid()||n!==photoSerial||imageBox.isConnected===false)return;const img=el('img');img.src='data:image/jpeg;base64,'+result.image;img.alt='Фото прогресса '+p.date;imageBox.replaceChildren(img)}catch(e){if(valid()&&n===photoSerial)imageBox.replaceChildren(el('p',e.message))}},'secondary'));photos.append(imageBox);view.append(photos)}
   });return}
  }catch(e){if(valid())content.replaceChildren(el('p',e.message||'Недоступно.','muted'),btn('Повторить',()=>load(kind,true)))}
 };
 async function overview(force=false){
  const ticket=++serial,valid=()=>current()&&mode==='overview'&&ticket===serial;
  content.replaceChildren(el('p','Загружаем прогресс…','muted'));
  const canRead=!c.manual&&(c.strengthShared||force);
  const results=await Promise.allSettled([request({action:'coach_athlete_progress',mode:'attendance'},force),canRead?request({action:'coach_strength_progress'},force):Promise.resolve(null)]);
  if(!valid())return;
  const a=results[0],s=results[1],attendance=a.status==='fulfilled'&&Array.isArray(a.value?.visits)&&Array.isArray(a.value?.slots)?a.value:null;
  const sessions=s.status==='fulfilled'&&Array.isArray(s.value?.sessions)?s.value.sessions:null;
  renderCoachProgressOverview(content,c,attendance,sessions,{failed:!attendance||canRead&&!sessions,strengthDenied:!c.manual&&!canRead,retry:()=>overview(true)});
 }
 const buttons=new Map();const choose=kind=>{
  mode=kind;serial++;for(const [key,b] of buttons){b.classList.toggle('active',key===mode);b.setAttribute('aria-pressed',String(key===mode))}
  content.replaceChildren();
  if(kind==='overview'){overview();return}
  if(kind==='running'){renderRunningAthlete(content,c);return}
  const shared={strength:c.strengthShared,hyrox:c.hyroxShared,body:c.bodyShared,attendance:true}[kind];
  if(shared)load(kind);
  else if(c.manual)content.append(empty('Данные доступны для подключённых клиентов с разрешением.'));
  else content.append(el('p',kind==='strength'?'Рабочие веса закрыты. Клиент может разрешить доступ: Профиль → Достижения и сводка тренеру → Рабочие веса тренеру.':'Клиент может разрешить просмотр в профиле, раздел «Достижения и сводка тренеру».','muted'),btn('Проверить доступ',()=>load(kind,true)));
 };
 for(const [kind,label] of [['overview','Обзор'],['strength','Strength'],['running','Running'],['hyrox','HYROX'],['attendance','Посещения'],['body','Замеры']]){const b=btn(label,()=>{choose(kind);content.scrollIntoView?.({block:'start',behavior:'smooth'})},'sp-section');nav.append(b);buttons.set(kind,b)}
 const details=el('details',undefined,'cp-details');details.append(el('summary','Все показатели'),nav,summary);root.append(content,details);choose('overview');
 coachProgressLifecycle={suspend(){serial++;content.replaceChildren(el('p','Обновим при возвращении…','muted'))},resume(){if(current())choose(mode)}};
 const m=card(),out=el('p','Профиль показывается только с согласия клиента.','muted');
 m.append(el('h3','Спортивная память'),btn('Посмотреть профиль',async()=>{out.textContent='Загрузка…';try{const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action:'coach_memory',code:c.code}),cache:'no-store'});const x=await r.json();if(!r.ok)throw Error(x.error);if(current())out.textContent=x.shared?Object.entries(x.attrs).map(([k,v])=>(sportMemoryLabels[k]||k)+': '+v).join(' · ')||'Профиль пока пуст.':'Клиент не предоставил доступ.'}catch(e){if(current())out.textContent=e.message||'Недоступно.'}}),out);root.append(m);
}

function coachReportSendPanel(c,period,valid){
 const panel=el('div',undefined,'coach-report-message'),notice=el('p',undefined,'muted'),previewBox=el('div',undefined,'crm-preview'),comment=el('textarea');
 panel.append(el('h3','Отправить клиенту в Telegram'));
 if(c.manual){panel.append(el('p','Ручная карточка: клиент не подключён к Telegram. Можно сохранить PDF.','muted'));return panel}
 const label=el('label','Комментарий тренера');comment.value='';comment.rows=3;comment.maxLength=500;comment.placeholder='Напиши клиенту пару слов…';comment.setAttribute('aria-label','Комментарий к отчёту');label.append(comment);
 let preview=null,busy=false,serial=0,closed=false;
 const call=async fields=>{const r=await appFetch('/api/miniapp',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action:'coach_report_message',code:c.code,period,...fields})}),out=await r.json();if(!r.ok){const error=Error(out.error||'Не удалось подготовить отчёт.');error.status=r.status;throw error}return out};
 const invalidate=()=>{preview=null;serial++;previewBox.replaceChildren();sendButton.hidden=true};
 const prepare=btn('Предпросмотр сообщения',async()=>{
  if(busy||closed||!valid())return;
  busy=true;prepare.disabled=true;comment.disabled=true;invalidate();const ticket=serial;notice.textContent='Проверяем актуальную статистику…';
  try{
   const value=comment.value.trim(),out=await call({mode:'preview',comment:value});
   if(!valid()||ticket!==serial)return;
   if(typeof out.text!=='string'||typeof out.revision!=='string'||!out.report)throw Error('Предпросмотр недоступен.');
   preview={...out,comment:value};
   const heading=el('div',undefined,'crm-heading');heading.append(el('strong','GSPORT.'),el('small','Личный чат · '+(out.recipient||c.name),'muted'));
   const metrics=el('div',undefined,'crm-metrics'),report=out.report,p=report.plan;
   for(const [name,value] of [['Тренировки по плану',p?.total?p.done+' / '+p.total:'—'],['Выполнение',p?.total?(p.unknown?'≥':'')+Math.floor(p.done/p.total*100)+'%':'—'],['Бег',report.running?.count?cpFmt(report.running.km)+' км':'—'],['Новые максимумы',report.records===null?'—':String(report.records)]]){
    const item=el('div',undefined,'crm-metric');item.append(el('small',name),el('strong',value));metrics.append(item);
   }
   const message=el('p',out.text,'crm-message');previewBox.replaceChildren(heading,metrics,message);notice.textContent='Это точный текст сообщения. Отправка только в личный чат клиента.';sendButton.hidden=false;
  }catch(e){if(valid()&&ticket===serial)notice.textContent=e.message||'Не удалось подготовить отчёт.'}
  finally{busy=false;if(valid()&&ticket===serial){prepare.disabled=false;comment.disabled=false}}
 },'secondary');
 const sendButton=btn('Отправить клиенту',()=>{
  if(busy||closed||!preview||!valid())return;const selected=preview;
  confirmCoach('Отправить этот отчёт клиенту «'+c.name+'» в личный Telegram?',async()=>{
   if(busy||closed||!valid()||preview!==selected||comment.value.trim()!==selected.comment)return;
   busy=true;sendButton.disabled=prepare.disabled=comment.disabled=true;notice.textContent='Отправляем отчёт…';
   try{
    const out=await call({mode:'send',comment:selected.comment,revision:selected.revision,confirm:true});
    if(!valid())return;
    if(!['sent','uncertain'].includes(out.status))throw Error('Подтверждения доставки нет. Проверь личный чат перед повтором.');
    closed=true;notice.textContent=out.message;sendButton.hidden=true;prepare.hidden=true;comment.disabled=true;
   }catch(e){if(valid()){notice.textContent=e.message||'Подтверждения доставки нет. Проверь связь.';if(e.status===409||e.status===403){invalidate()}else if(!e.status){closed=true;sendButton.hidden=true;prepare.hidden=true;notice.textContent='Подтверждения доставки нет. Проверь личный чат клиента перед повторной отправкой.'}}}
   finally{busy=false;if(valid()&&!closed){sendButton.disabled=prepare.disabled=comment.disabled=false}}
  });
 },'primary');sendButton.hidden=true;
 comment.addEventListener('input',()=>{if(!busy&&!closed){invalidate();notice.textContent='Комментарий изменён. Подготовь новый предпросмотр.'}});
 panel.append(label,prepare,previewBox,notice,sendButton);return panel;
}
function renderClientReport(c,root){
 const generation=coachProgressGeneration,session=typeof tg!=='undefined'?tg?.initData:null,filters=el('div',undefined,'coach-report-filters'),result=el('div',undefined,'coach-report-result');
 let request=0,period='current';
 const current=()=>data?.isOwner&&generation===coachProgressGeneration&&coachClient===c.code&&coachClientTab==='report'&&(typeof tab==='undefined'||tab==='coach')&&typeof tg!=='undefined'&&tg?.initData===session;
 const fmt=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2}),short=d=>d.split('-').reverse().join('.');
 const choices=[['current','Эта неделя'],['previous','Прошлая неделя']];
 const paint=out=>{
  const b=out.booking||{},attendance=card();attendance.classList.add('coach-report-card');
  attendance.append(el('h3','Посещаемость'),coachStats([['Посещений по учёту',out.visits],['Подтверждено из записей',b.attended],['Пропуски',b.missed],['Без отметки',b.pending]],'stats coach-report-stats'),el('p','Записей: '+b.booked+' · предстоящих: '+b.upcoming,'muted'),el('small','Посещения по учёту могут включать занятия без записи. Без отметки — не пропуск.','muted'));
  const diary=card();diary.classList.add('coach-report-card');diary.append(el('h3','Выполненные тренировки'));
  if(out.strength){const st=out.strength;
   diary.append(coachStats([['Силовых тренировок',st.count],['Подходов',st.sets],['Повторений',st.reps],['Объём, кг',fmt(st.volume)]],'stats coach-report-stats'),el('small','Только сохранённые записи дневника.','muted'));
  }else diary.append(el('p',c.manual?'Ручная карточка: личный дневник не подключён.':'Личный дневник недоступен: клиент не предоставил доступ к рабочим весам.','muted'));
  if(out.activity){diary.append(el('p','Сводка клиента: силовые '+out.activity.strength+' дн. · HYROX '+out.activity.hyrox+' дн.'),el('small','Сводка по дням, обновлена '+cdate(out.activity.at)+'.','muted'))}
  else diary.append(el('small','Сводки активности за эту неделю нет.','muted'));
  result.replaceChildren(el('p',short(out.start)+' — '+short(out.end)+' · Сахалин','coach-report-range'),attendance,diary);
  if(out.strength){const st=out.strength,trend=card();trend.classList.add('coach-report-card');
   trend.append(el('h3','Рабочие веса'),el('p','Новых максимумов: '+st.records+' · сравнимых упражнений: '+st.compared,'muted'));
   if(!st.changes?.length)trend.append(el('p','Недостаточно записей до и в выбранную неделю для сравнения.','muted'));
   else for(const x of st.changes){const row=el('div',undefined,'coach-report-trend'),meta=el('div'),value=el('strong',(x.delta>0?'+':'')+fmt(x.delta)+' кг',x.delta>0?'coach-report-gain':'muted');meta.append(el('strong',x.name),el('small',fmt(x.previous)+' → '+fmt(x.best)+' кг','muted'));row.append(meta,value);trend.append(row)}
   trend.append(el('small','Лучший вес недели относительно прежнего максимума в сохранённой истории, не тест силы. Сопоставлены одинаковые названия упражнений. До 6 сравнений.','muted'));result.append(trend);
  }
  const chosenPeriod=period,chosenRequest=request;result.append(coachReportSendPanel(c,chosenPeriod,()=>current()&&request===chosenRequest));
  const exportPanel=el('div',undefined,'coach-report-export'),notice=el('p','','muted');
  const prepare=btn('Подготовить PDF',async()=>{
   const serial=request;prepare.disabled=true;notice.textContent='Проверяем актуальный доступ…';
   try{
    const response=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'coach_weekly_report',code:c.code,period})}),fresh=await response.json();
    if(!current()||request!==serial)return;
    if(!response.ok||!fresh.booking||typeof fresh.visits!=='number')throw Error(fresh.error||'Отчёт недоступен.');
    const pdf=coachReportPdf(c.name,fresh),filename='GSPORT-report-'+fresh.start+'.pdf';
    const download=btn('Скачать PDF',()=>{if(current()&&request===serial)downloadCoachPdf(pdf,filename)},'primary');
    exportPanel.replaceChildren(download,notice);notice.textContent='PDF готов. Содержит имя клиента и только доступные показатели. Храни конфиденциально.';
    if(canShareCoachPdf(pdf,filename))exportPanel.append(btn('Поделиться PDF',()=>{if(current()&&request===serial)shareCoachPdf(pdf,filename,notice)},'secondary'));
   }catch(e){if(current()&&request===serial){notice.textContent=e.message||'Не удалось подготовить PDF.';prepare.disabled=false}}
  },'secondary');exportPanel.append(prepare,notice);result.append(exportPanel);
 };
 const load=async next=>{
  period=next;const serial=++request;
  for(const b of filters.children){const active=b.dataset.period===period;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))}
  result.replaceChildren(el('p','Формируем отчёт…','muted'));
  try{
   const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'coach_weekly_report',code:c.code,period})}),out=await r.json();
   if(!current()||request!==serial)return;
   if(!r.ok||!out.booking||typeof out.visits!=='number')throw Error(out.error||'Не удалось загрузить отчёт.');
   paint(out);
  }catch(e){if(current()&&request===serial)result.replaceChildren(el('p',e.message||'Отчёт недоступен.','muted'),btn('Повторить',()=>load(period)))}
 };
 for(const [id,label] of choices){const b=btn(label,()=>load(id),'coach-report-period');b.dataset.period=id;filters.append(b)}
 root.append(filters,result);load(period);
}
function leaveCoachProgress(){
 stopCoachLiveClock();clearCoachHistoryReads();coachClearStrengthRead=null;coachProgressLifecycle=null;coachDeckGestureActive=false;clearCoachPhotos();coachProgressGeneration++;coachPhotoGeneration++;for(const img of rootCoach().querySelectorAll?.('.coach-player-photo img')||[])img.remove();coachEditor?.clearHistory?.();
 if(['progress','report','insights','weekfact'].includes(coachClientTab)||coachTab==='today'&&!coachEditor){coachClientTab='overview';rootCoach().replaceChildren()}
}
function removeCoachClient(c){
 const question='Удалить клиента «'+c.name+'» ('+c.code.slice(0,8)+')? Карточка, планы и записи в клубе будут удалены без отмены. Финансовый учёт сохранится.';
 confirmCoach(question,async()=>{
  if(coachClient!==c.code||!await coachRequest('coach_action',{op:'remove_client',code:c.code,expectedName:c.name,confirm:true}))return;
  coachClient=null;coachClientReturn=null;coachClientTab='overview';coachEditor=null;coachQuery='';coachFilter='all';
  renderCoach();window.scrollTo(0,0);
 });
}
function coachRefineEditor(c){
 const tracker=coachAITracker('refine:'+c.code);
 const wrap=card(),form=el('form',undefined,'coach-form'),days=planDays(c.trainingPlan),withInsights=coachEditor?.withInsights===true;
 const day=aiSelect('Тренировочный день',days.map((d,i)=>[i,d.title]),coachEditor?.day??0),
  level=aiSelect('Опыт клиента',[['beginner','Новичок'],['intermediate','Средний'],['advanced','Опытный']],'intermediate'),
  equipment=aiSelect('Оборудование',[['gym','Зал'],['dumbbells','Гантели'],['bodyweight','Без инвентаря']],'gym');
 const prompt=el('label','Что изменить?'),goal=el('textarea');goal.required=true;goal.minLength=3;goal.maxLength=500;goal.rows=3;goal.placeholder='Добавь упражнение на плечи';if(coachEditor?.goal)goal.value=coachEditor.goal;prompt.append(goal);
 const consent=el('input'),check=el('label',undefined,'check');consent.type='checkbox';consent.required=true;check.append(consent,document.createTextNode('Клиенту 18+. Согласен передать ИИ обезличенный план: только упражнения из каталога, подходы и повторения, без имён и весов.'+(withInsights?' Также разрешённую суммарную статистику клиента за две недели, без самочувствия и личных сведений.':'')));
 const submit=el('button','Предложить изменения','primary'),notice=el('p','','status');submit.type='submit';notice.setAttribute('role','status');
 const cancel=()=>{coachEditor=null;renderCoach()};
 wrap.append(el('h2',withInsights?'Доработать день по прогрессу':'Доработать день с ИИ'),el('p','Минимум 5 упражнений. Сначала покажем предложение, а назначение останется прежним до подтверждения.'));
 form.append(day.wrap,prompt,level.wrap,equipment.wrap,el('p','Не указывай персональные и медицинские сведения. Запрос засчитывается в общий лимит ИИ.','muted'),check,submit,notice,btn('Отмена',cancel));wrap.append(form);
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(coachBusy||submit.disabled)return;
  const generation=coachProgressGeneration,index=Number(day.input.value);
  const current=()=>generation===coachProgressGeneration&&data?.isOwner&&coachClient===c.code&&coachEditor?.op==='refine_day'&&(typeof tab==='undefined'||tab==='coach');
  submit.disabled=true;notice.textContent='ИИ дорабатывает день…';
  try{
   const payload={withInsights,code:c.code,expectedPlanVersion:c.trainingPlanVersion,day:index,goal:goal.value.replace(/\s+/g,' ').trim(),level:level.input.value,equipment:equipment.input.value,adult:consent.checked,consent:consent.checked};
   const request=tracker?tracker.prepare(payload):payload;
   const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'coach_refine_day',...request})});
   const out=await r.json();tracker?.received(r.status,out.error,request.requestId);if(!current())return;if(!r.ok||!Array.isArray(out.workout?.exercises)||out.expectedPlanVersion!==c.trainingPlanVersion)throw Error(out.error||'Нет предложения ИИ.');
   const preview=card();preview.append(el('h2',days[index].title),el('p','Предложение ИИ · '+out.workout.exercises.length+' упражнений'));
   out.workout.exercises.forEach((x,i)=>{const old=days[index].exercises[i],changed=old&&(old.sets!==x.sets||old.reps!==x.reps);preview.append(el('p',(!old?'＋ Новое · ':'')+x.name+' · '+(changed?old.sets+' × '+old.reps+' → ':'')+x.sets+' × '+x.reps,changed||!old?'accent':'muted'))});
   const next=days.map((d,i)=>i===index?{title:d.title,exercises:out.workout.exercises}:d);
   preview.append(el('p','План клиента пока не изменён. Проверь предложение.','muted'),btn('Назначить изменения',()=>confirmCoach('Назначить обновлённый день клиенту? Остальные дни и дневник сохранятся.',()=>{if(current())mutate('training_plan',{code:c.code,title:c.trainingPlan.title,days:next,expectedPlanVersion:c.trainingPlanVersion})}),'primary'),btn('Уточнить запрос',()=>{if(current()){notice.textContent='';wrap.replaceChildren(form)}}),btn('Отмена',cancel));
   wrap.replaceChildren(preview);
  }catch(e){if(current())notice.textContent=e.message||'ИИ недоступен.'}finally{submit.disabled=false}
 });
 return wrap;
}
function renderClientPlan(c,root,kind){
 const strength=kind==='strength',prop=strength?'trainingPlan':'hyroxPlan',op=strength?'training_plan':'hyrox_plan',plan=c[prop],title=strength?'Силовые тренировки':'HYROX';
 const p=card();p.append(el('h2',title));
 if(plan){p.append(el('p',plan.title+' · '+(strength?planDays(plan).length:plan.days.length)+' дн.','strong'));
  const days=strength?planDays(plan):plan.days;
  for(const [i,d] of days.entries()){const group=el('details',undefined,'program-day-editor');group.append(el('summary','День '+(i+1)+' · '+d.title));for(const x of strength?d.exercises:d.blocks)group.append(el('p',strength?planExerciseText(x):hyroxBlockText(x)));p.append(group)}
 }else p.append(el('p','План пока не назначен.'));
 if(plan){
  const review=coachPlanReview(c).find(x=>x.kind===kind),last=c.planReviewed?.[kind];
  p.append(el('small',review?review.reason:last?'Проверен '+last.split('-').reverse().join('.'):'Дата проверки неизвестна','muted'));
  p.append(action('Отметить программу проверенной','Подтвердить, что ты проверил назначенную программу? Клиенту ничего не отправляется.','plan_review',{code:c.code,kind,...(strength?{expectedPlanVersion:c.trainingPlanVersion??null}:{expectedPlanId:plan.id??null})}));
 }
 p.append(btn(plan?'Редактировать план':'＋ Назначить план',()=>{coachEditor={op};renderCoach()},'primary'));
 if(strength&&plan&&c.trainingPlanVersion)p.append(btn('Доработать день с ИИ',()=>{coachEditor={op:'refine_day'};renderCoach()}));
 if(plan)p.append(action('Убрать план','Удалить только назначенную программу? История клиента останется.',op+'_clear',{code:c.code}));
 root.append(p);
 const tools=card();tools.append(el('h3','Шаблоны и копирование'));
 const actions=el('div',undefined,'row-actions'),sources=coachData.clients.filter(x=>x.code!==c.code&&x[prop]).map(x=>[x.code,x.name]),templates=(coachData.templates||[]).filter(t=>t.kind===kind).map(t=>[t.id,t.name]);
 if(sources.length)actions.append(btn('Копировать у клиента',()=>showEditor('Копировать программу',[{key:'source',label:'Из карточки клиента',options:sources}],'copy_plan',{code:c.code,kind,clearWeights:true},'Текущий план будет заменён. История тренировок останется. Рабочие веса не переносятся.')));
 if(plan)actions.append(btn('Сохранить шаблон',()=>showEditor('Сохранить шаблон',[{key:'name',label:'Название',maxLength:40}],'template_save',{code:c.code,kind})));
 if(templates.length)actions.append(btn('Назначить шаблон',()=>showEditor('Назначить шаблон',[{key:'templateId',label:'Шаблон',options:templates}],'template_apply',{code:c.code,kind},'Текущий план будет заменён.')));
 if(!actions.children.length)tools.append(el('p','Создай план, чтобы сохранить его как шаблон.'));else tools.append(actions);root.append(tools);
 if(strength){const note=card();note.append(el('h3','Заметка тренера'),el('p',c.program||'Нет заметки.','program'),btn(c.program?'Изменить заметку':'Добавить заметку',()=>showEditor('Заметка клиента',[{key:'program',label:'Дополнительные рекомендации',multiline:true,maxLength:1800,value:c.program}],'program',{code:c.code},'Не включай медицинские и чувствительные данные.')));root.append(note)}
}
function subscriptionStatus(c){
 return c.subscription?.status||(c.hasSubscription===false?'none':c.units<=0?'expired':c.units<=1?'ending':'active');
}
const subscriptionLabels={active:'Активный',ending:'Заканчивается',expired:'Закончился',frozen:'Заморожен',none:'Нет абонемента'};
function subscriptionDates(c){return c.subscription?.freezeUntil?'Заморожен до '+c.subscription.freezeUntil:c.subscription?.expires?'Действует до '+c.subscription.expires:'Без указанного срока'}
function renderSubscriptions(root){
 if(coachEditor){root.append(editor());return}
 root.append(btn('‹ Сегодня',()=>coachOpenTab('today'),'text-button'));
 const list=coachData.clients,stats=el('div',undefined,'coach-sub-stats'),cards=el('div',undefined,'coach-sub-list');
 let filter='all';
 const draw=()=>{cards.replaceChildren();for(const c of list.filter(c=>filter==='all'||subscriptionStatus(c)===filter)){
  const state=subscriptionStatus(c),item=el('article',undefined,'coach-sub-card '+state),top=el('div',undefined,'coach-sub-head'),avatar=el('span',coachCardInitials(c.name),'coach-client-avatar'),meta=el('div',undefined,'coach-sub-meta');
  meta.append(el('strong',c.name),el('small',subscriptionLabels[state]+' · '+subscriptionDates(c)));top.append(avatar,meta,el('strong',String(c.units)+' зан.','coach-sub-balance'));item.append(top);
  if(c.subscription?.capacity>0){const progress=el('progress');progress.max=c.subscription.capacity;progress.value=Math.max(0,c.units);progress.setAttribute('aria-label','Остаток занятий');item.append(progress)}
  const buttons=el('div',undefined,'coach-sub-actions');buttons.append(btn(state==='none'?'Оформить':'Продлить',()=>{openCoachClient(c.code,'billing');coachPackEditor(c)},'primary'),btn('Управлять',()=>openCoachClient(c.code,'billing'),'secondary'));
  item.append(buttons);if(!c.manual&&(state==='ending'||state==='expired'))item.append(btn('Напомнить',()=>{openCoachClient(c.code,'billing');subscriptionReminder(c)},'text-button'));cards.append(item);
 }if(!cards.children.length)cards.append(empty('Нет клиентов в этой категории.'))};
 for(const [key,label] of [['active','Активные'],['ending','Заканчиваются'],['expired','Закончились'],['frozen','Заморожены'],['none','Без абонемента'],['all','Все']]){
  const b=btn(undefined,()=>{filter=filter===key?'all':key;draw()},'coach-sub-stat '+key);b.append(el('strong',String(key==='all'?list.length:list.filter(c=>subscriptionStatus(c)===key).length)),el('small',label));stats.append(b)}
 root.append(stats,cards);draw();
}
function subscriptionReminder(c){
 if(c.manual){cs('Ручная карточка: напоминание можно отправить самостоятельно.');return}
 showEditor(c.name,[{key:'text',label:'Сообщение клиенту',multiline:true,maxLength:500,value:'Привет! '+(subscriptionStatus(c)==='expired'?'Абонемент закончился.':'Абонемент скоро заканчивается.')+' Давай согласуем продление.'}],'contact',{code:c.code},'Сообщение будет отправлено только после подтверждения.');
}
function renderSubscriptionControls(c,root){
 if(!c.subscription)return;
 const panel=card();panel.append(el('h3','Срок и остаток'),el('p',subscriptionLabels[subscriptionStatus(c)]+' · '+subscriptionDates(c)));
 const base={code:c.code,expectedVersion:c.subscription.version},today=dayKey(Date.now());
 if(subscriptionStatus(c)!=='none'){
  if(subscriptionStatus(c)!=='frozen')panel.append(btn('Изменить срок',()=>showEditor('Срок абонемента',[{key:'expires',label:'Действует до (пусто — без срока)',type:'date',required:false,value:c.subscription.expires||'',max:dayKey(Date.now()+730*dayms)}],'subscription_set',base,'Срок не удаляет оплаченные занятия автоматически.')));
  if(subscriptionStatus(c)==='frozen')panel.append(action('Разморозить','Завершить заморозку досрочно? Неиспользованные дни будут вычтены из продления срока.','subscription_unfreeze',base));
  else if(['active','ending'].includes(subscriptionStatus(c)))panel.append(btn('Заморозить',()=>showEditor('Заморозка',[{key:'days',label:'На сколько дней',type:'number',min:1,max:90,value:7}],'subscription_freeze',base,'Срок продлевается на выбранное число дней. Занятия не сгорают. Заморозка не отменяет брони и не блокирует ручную отметку посещения.')));
 }
 panel.append(btn('Корректировать остаток',()=>showEditor('Коррекция остатка',[{key:'units',label:'Добавить (+) или убрать (−) занятий',type:'number',min:-Math.min(1000,c.units),max:Math.max(0,1000-c.units),value:0}],'balance_adjust',{code:c.code,expectedUnits:c.units},'Изменяется только остаток занятий. Оплаты и посещения сохраняются.')));
 if(!c.manual&&['ending','expired'].includes(subscriptionStatus(c)))panel.append(btn('Напомнить о продлении',()=>subscriptionReminder(c),'secondary'));
 root.append(panel);
}
function renderClientBilling(c,root){
 root.append(coachStats([['Осталось занятий',c.units],['Посещено',c.visits],['Оплачено',rub(c.paid)],['К оплате',rub(c.debt)]]));
 const panel=card();panel.append(el('h3','Абонемент и оплата'),btn('＋ Добавить абонемент',()=>coachPackEditor(c),'primary'));
 const pay=btn('Записать оплату',()=>coachPaymentEditor(c));pay.disabled=coachBusy||c.debt<=0;panel.append(pay);root.append(panel);renderSubscriptionControls(c,root);
 const tariff=card();tariff.append(el('h3','Индивидуальный тариф'),el('p',c.tariff?c.tariff.units+' зан. · '+rub(c.tariff.price):'Не задан.'),btn(c.tariff?'Изменить тариф':'Задать тариф',()=>coachTariffEditor(c),'secondary'));
 if(c.tariff)tariff.append(action('Удалить тариф','Удалить только тариф? Абонементы и оплаты сохранятся.','tariff_clear',{code:c.code}));root.append(tariff);
 const history=card();history.append(el('h3','История операций'));
 for(const e of c.history){
  if(e.kind==='receipt_change'){
   history.append(el('p',e.date+' · '+(e.newPaid===0?'Поступление удалено':'Поступление исправлено')+' · '+rub(e.previousPaid)+' → '+rub(e.newPaid)+(e.newPaid>0?' · '+e.receiptDate+' · '+financeMethodLabel(e.receiptMethod):''),'muted'));continue;
  }
  const paid=e.receiptAdjusted?.paid??e.paid,method=e.receiptAdjusted?.method??e.method;
  history.append(el('p',e.date+' · '+({pack:'Абонемент '+e.units+' занятий',payment:'Оплата',visit:e.units?'Посещение · списано 1':'Посещение · без списания',visit_undo:'Отмена посещения · возвращено '+e.units,balance_adjust:'Коррекция остатка '+(e.units>0?'+':'')+e.units,void:'Отмена записи'}[e.kind]||'Операция')+(e.kind==='pack'?' · начислено '+rub(e.price)+' · получено '+rub(paid):paid?' · '+rub(paid):'')+(paid>0&&['pack','payment'].includes(e.kind)?' · '+financeMethodLabel(method):'')+(e.receiptAdjusted?(paid?' · исправлено, оплата '+e.receiptAdjusted.date:' · поступление удалено'):'')));
  if(e.receipt)history.append(receiptActions(c,e.receipt));
 }
 if(!c.history.length)history.append(el('p','Операций пока нет.'));
 if(c.voidable)history.append(action('Отменить последнюю оплату или абонемент','Отменить последнюю финансовую запись? Это корректировка учёта, не возврат денег.','void',{code:c.code,target:c.voidable,...(c.voidVersion?{expectedVersion:c.voidVersion}:{}),nonce:nonce()}));root.append(history);
}
function renderClient(c,root){
 const titles={overview:'Клиент',weekfact:'План / факт',plans:'Программа тренировок',strength:'Силовые',hyrox:'HYROX',running:'Бег',billing:'Абонемент',schedule:'Расписание',progress:'Прогресс',report:'Отчёт за неделю',insights:'GS AI COACH'};
 const heading=el('div',undefined,'coach-detail-head coach-client-header'),back=btn('‹',()=>{
  const go=()=>{if(coachEditor){coachEditor=null;renderCoach()}else if(coachClientTab==='overview'||coachClientTab==='billing'&&['finance','subscriptions'].includes(coachClientReturn)){const destination=coachClientReturn;coachClient=null;coachClientReturn=null;if(['schedule','today','programs','settings','finance','subscriptions'].includes(destination))coachTab=destination;renderCoach()}else clientSection(['strength','hyrox','running'].includes(coachClientTab)?'plans':'overview');window.scrollTo?.(0,0)};
  coachCloseEditor(go);
 },'coach-back');
 back.setAttribute('aria-label',(coachClientTab==='overview'||coachClientTab==='billing'&&['finance','subscriptions'].includes(coachClientReturn))&&!coachEditor?(coachClientReturn==='subscriptions'?'К абонементам':coachClientReturn==='finance'?'К финансам':coachClientReturn==='schedule'?'К расписанию':coachClientReturn==='today'?'К рабочему дню':coachClientReturn==='programs'?'К программам':coachClientReturn==='settings'?'К настройкам':'К списку клиентов'):'Назад');
 const caption=el('div',undefined,'coach-client-header-copy');caption.append(el('h2',coachEditor?.op==='live_session'?'Тренировка клиента':coachEditor?.op==='weekplan'?'План тренировок':coachEditor?.op==='training_plan'?'Редактор программы':coachEditor?'Редактирование':titles[coachClientTab]||'Клиент'));
 if(coachClientTab!=='overview'||coachEditor)caption.append(el('small',c.name));heading.append(back,caption);
 if(!coachEditor){const refresh=btn('↻',async()=>{if(await coachRequest('coach_dashboard'))renderCoach()},'coach-client-refresh');refresh.setAttribute('aria-label','Обновить карточку');heading.append(refresh)}
 root.append(heading);
 if(coachData.clients.length>1&&!coachEditor){
  const switcher=el('select',undefined,'coach-client-switch');switcher.setAttribute('aria-label','Переключить клиента');
  for(const x of coachData.clients){const o=el('option',x.name);o.value=x.code;switcher.append(o)}switcher.value=c.code;
  switcher.addEventListener('change',()=>{if(coachBusy||!coachData.clients.some(x=>x.code===switcher.value))return;coachClient=switcher.value;coachDeckCode=coachClient;coachEditor=null;renderCoach();window.scrollTo?.(0,0)});root.append(switcher);
 }
 if(coachEditor){root.append(coachEditor.op==='live_session'?coachLiveEditor(c):coachEditor.op==='weekplan'?coachWeekEditor(c):coachEditor.op==='training_plan'?trainingPlanEditor(c):coachEditor.op==='hyrox_plan'?hyroxPlanEditor(c):coachEditor.op==='refine_day'?coachRefineEditor(c):editor());return}
 if(coachClientTab==='billing')renderClientBilling(c,root);
 else if(coachClientTab==='weekfact')renderCoachWeekFact(c,root);
 else if(coachClientTab==='plans')renderClientPlans(c,root);
 else if(coachClientTab==='strength'||coachClientTab==='hyrox')renderClientPlan(c,root,coachClientTab);
 else if(coachClientTab==='running')renderCoachRun(c,root);
 else if(coachClientTab==='schedule')renderClientSchedule(c,root);
 else if(coachClientTab==='progress')renderClientProgress(c,root);
 else if(coachClientTab==='report')renderClientReport(c,root);
 else if(coachClientTab==='insights')renderClientInsights(c,root);
 else renderClientOverview(c,root);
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
function coachMembershipStatus(c){
 if(c.subscription?.status==='frozen')return {text:'Заморожен',kind:'low'};
 if(c.subscription?.status==='expired'&&c.units>0)return {text:'Срок истёк',kind:'empty'};
 if(c.subscription?.status==='ending')return {text:'Заканчивается',kind:'low'};
 if(c.units<=0)return {text:'Нет занятий',kind:'empty'};
 if(c.units<=1)return {text:'Заканчивается',kind:'low'};
 return {text:'Есть занятия',kind:'ok'};
}
function coachCardInitials(name){
 return String(name||'Клиент').trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]||'').join('').toUpperCase()||'К';
}
function coachSearchKey(value){
 return String(value||'').normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[\s-]+/g,' ').trim();
}
function coachMatchesClient(c,query){
 const hay=coachSearchKey(c.name+' '+c.code);
 return coachSearchKey(query).split(' ').every(part=>hay.includes(part));
}
function coachDeckIndex(items,code){
 const i=items.findIndex(c=>c.code===code);return i<0?0:i;
}
// Re-encode locally: never send the original image, EXIF or its filename.
async function coachPreparePhoto(file){
 if(!file||file.size>20*1024*1024||(file.type&&!/^image\//i.test(file.type)))throw Error('Выбери изображение до 20 МБ.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  if(!img.naturalWidth||!img.naturalHeight)throw Error('Не удалось открыть изображение.');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Фото недоступно на этом устройстве.');
  for(const limit of [480,360,280,200]){
   const ratio=Math.min(1,limit/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
   ctx.fillStyle='#222222';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   for(const q of [.8,.65,.5,.35]){
    const encoded=canvas.toDataURL('image/jpeg',q).replace(/^data:image\/jpeg;base64,/,'');
    if(/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)&&encoded.length<=26668)return encoded;
   }
  }
  throw Error('Не удалось подготовить фото. Выбери другое.');
 }finally{URL.revokeObjectURL(url)}
}
function coachPhotoControls(c,{compact=false}={}){
 const wrap=el('div',undefined,compact?'coach-photo-tools compact':'coach-photo-tools'),input=el('input');
 input.type='file';input.accept='image/*';input.hidden=true;input.setAttribute('aria-label','Выбрать фото клиента');
 const active=()=>data?.isOwner&&coachData?.clients.some(x=>x.code===c.code)&&coachTab==='clients'&&(typeof tab==='undefined'||tab==='coach')&&(coachClient===c.code||!coachClient&&coachDeckCode===c.code)&&wrap.isConnected!==false;
 const trigger=btn(compact?'📷':c.customPhoto?'Заменить фото':'Добавить фото',()=>{if(active()&&!coachBusy)input.click()},compact?'coach-photo-camera':'secondary');
 trigger.setAttribute('aria-label',c.customPhoto?'Заменить фото клиента':'Добавить фото клиента');
 input.addEventListener('change',async()=>{
  const file=input.files?.[0];input.value='';if(!file||!active()||coachBusy)return;
  trigger.disabled=true;
  try{cs('Подготавливаем фото…');const photo=await coachPreparePhoto(file);if(!active())return;
   cs('');confirmCoach('Сохранить согласованное с клиентом фото «'+c.name+'» в закрытой карточке на срок до 90 дней?',()=>{if(active()&&!coachBusy)mutate('card_photo_set',{code:c.code,photo,photoConsent:true})});
  }catch(e){if(active())cs(e.message||'Не удалось загрузить фото.')}
  finally{if(wrap.isConnected!==false)trigger.disabled=coachBusy}
 });
 wrap.append(trigger,input);
 if(c.customPhoto){const remove=btn(compact?'×':'Удалить фото',()=>confirmCoach('Удалить загруженное фото клиента «'+c.name+'»?',()=>{if(active()&&!coachBusy)mutate('card_photo_clear',{code:c.code})}),compact?'coach-photo-remove':'secondary');remove.setAttribute('aria-label','Удалить загруженное фото');wrap.append(remove)}
 return wrap;
}
function coachDeckSwipe(dx,dy){return Math.abs(dx)>=48&&Math.abs(dx)>Math.abs(dy)*1.3?(dx<0?1:-1):0}
const coachPhotoEnabled=c=>Boolean(c&&(c.customPhoto||c.photoShared&&!c.manual));
const coachPhotoScope=()=>Boolean(!document.hidden&&data?.isOwner&&coachTab==='clients'&&!coachClient&&coachDeckMode==='cards'&&(typeof tab==='undefined'||tab==='coach')&&typeof tg!=='undefined'&&tg?.initData);
const validCoachImage=photo=>typeof photo==='string'&&photo.length<=220000&&/^[A-Za-z0-9+/]+={0,2}$/.test(photo);
function coachCachedPhoto(code){
 const entry=coachPhotoCache.get(code);if(entry&&entry.until>Date.now())return entry;if(entry)coachPhotoCache.delete(code);return null;
}
async function coachPhotoRequest(c,knownRevision,signal){
 const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action:'coach_client_photo',code:c.code,versioned:true,...(knownRevision?{knownRevision}:{})}),cache:'no-store',...(signal?{signal}:{})},15000);
 const out=await r.json();if(!r.ok)throw Error('Фото недоступно.');
 return out;
}
function coachPhotoFetch(c,cached=null){
 if(!coachPhotoEnabled(c)||!coachPhotoScope())return Promise.resolve(null);
 if(coachPhotoPending.has(c.code))return coachPhotoPending.get(c.code).promise;
 const epoch=coachPhotoEpoch,session=tg.initData,job={controller:typeof AbortController==='function'?new AbortController():null,promise:null};
 const valid=()=>coachPhotoPending.get(c.code)===job&&epoch===coachPhotoEpoch&&tg.initData===session&&coachPhotoScope()&&coachPhotoEnabled(coachData?.clients.find(x=>x.code===c.code));
 const pending=(async()=>{
  try{
   const out=await coachPhotoRequest(c,cached?.photo?cached.revision:null,job.controller?.signal);
   if(!valid())return null;
   const revision=out.revision;if(typeof revision!=='string'||revision!=='telegram'&&!/^[a-f0-9-]{36}$/.test(revision))throw Error('Фото недоступно.');
   const unchanged=cached&&out.unchanged===true&&revision===cached.revision;
   if(out.unchanged===true&&!unchanged)throw Error('Фото недоступно.');
   const photo=unchanged?cached.photo:validCoachImage(out.photo)?out.photo:null;
   const entry={photo,revision,until:Date.now()+(photo?60000:10000)};
   coachPhotoCache.delete(c.code);coachPhotoCache.set(c.code,entry);while(coachPhotoCache.size>6)coachPhotoCache.delete(coachPhotoCache.keys().next().value);
   return entry;
  }catch{if(valid())coachPhotoCache.delete(c.code);return null}
 })();
 job.promise=pending;coachPhotoPending.set(c.code,job);pending.finally(()=>{if(coachPhotoPending.get(c.code)===job)coachPhotoPending.delete(c.code)});return pending;
}
function coachPrefetchPhoto(c){
 if(coachPhotoScope()&&coachPhotoEnabled(c)&&!coachCachedPhoto(c.code)&&!coachPhotoPending.has(c.code)&&coachPhotoPending.size<2)coachPhotoFetch(c);
}
async function coachDeckPhoto(c,host,generation,photoStatus){
 if(!coachPhotoEnabled(c)||!coachPhotoScope()){photoStatus.textContent='Нет фото';return}
 const current=()=>coachPhotoScope()&&coachDeckCode===c.code&&generation===coachPhotoGeneration&&host.isConnected!==false;
 photoStatus.textContent='Загрузка фото…';
 // A cached image still requires a fresh authorization. A concurrent check or
 // download for this exact client can be shared, never a result for another card.
 const entry=await coachPhotoFetch(c,coachCachedPhoto(c.code));
 if(!current())return;
 if(!entry?.photo){photoStatus.textContent='Фото недоступно';return}
 const img=el('img');img.alt='';img.src='data:image/jpeg;base64,'+entry.photo;img.decoding='async';
 img.addEventListener('error',()=>{img.remove();if(current())photoStatus.textContent='Фото недоступно'});
 // Decode before reveal so the placeholder remains stable, including on slow devices.
 if(typeof img.decode==='function'){try{await img.decode()}catch{if(current())photoStatus.textContent='Фото недоступно';return}}
 if(!current())return;host.append(img);photoStatus.textContent='';
}
function renderCoachDeck(list,items){
 const deck=el('div',undefined,'coach-player-deck'),viewport=el('div',undefined,'coach-player-viewport'),nav=el('div',undefined,'coach-player-navigation');
 const indicator=el('span','','coach-player-index'),jump=el('select',undefined,'coach-player-jump');
 const bookedByClient=new Map();for(const slot of coachData.slots){if(!slot.client)continue;if(!bookedByClient.has(slot.client))bookedByClient.set(slot.client,[]);bookedByClient.get(slot.client).push(slot)}
 for(const slots of bookedByClient.values())slots.sort((a,b)=>a.at-b.at);
 jump.setAttribute('aria-label','Выбрать клиента из карточек');
 for(const c of items){const option=el('option',c.name);option.value=c.code;jump.append(option)}
 jump.addEventListener('change',()=>{const next=items.findIndex(c=>c.code===jump.value);if(!coachBusy&&next>=0&&next!==index){const direction=Math.sign(next-index);index=next;paint(direction);if(typeof gsUI!=='undefined')gsUI.feedback('selection')}});indicator.setAttribute('aria-live','polite');
 viewport.setAttribute('aria-label','Карточки клиентов, листай влево или вправо');viewport.tabIndex=0;
 let index=coachDeckIndex(items,coachDeckCode),gesture=null,activeCard=null,dragFrame=null,dragDx=0;coachDeckGestureActive=false;
 function step(delta){if(coachBusy)return false;const n=Math.max(0,Math.min(items.length-1,index+delta));if(n===index)return false;index=n;paint(delta);if(typeof gsUI!=='undefined')gsUI.feedback('selection');return true}
 function cancelDragFrame(){if(dragFrame!==null){window.cancelAnimationFrame?.(dragFrame);dragFrame=null}}
 function drag(dx){
  if(!activeCard)return;dragDx=dx;
  activeCard.dataset.direction='0';activeCard.dataset.dragging='true';
  const target=activeCard,apply=()=>{
   dragFrame=null;if(target!==activeCard||!gesture||gesture.axis!=='x'||target.isConnected===false)return;
   const d=dragDx,edge=d>0&&index===0||d<0&&index===items.length-1,offset=Math.max(-150,Math.min(150,d*(edge ? 0.22 : 0.72)));
   target.style?.setProperty('--swipe-x',offset+'px');target.style?.setProperty('--swipe-rotation',Math.max(-7,Math.min(7,offset/22))+'deg');
  };
  // A burst of pointer events can update at most once per rendered frame.
  if(typeof window.requestAnimationFrame!=='function')apply();
  else if(dragFrame===null)dragFrame=window.requestAnimationFrame(apply);
 }
 function settle(){cancelDragFrame();if(activeCard){activeCard.dataset.dragging='false';activeCard.style?.setProperty('--swipe-x','0px');activeCard.style?.setProperty('--swipe-rotation','0deg')}}
 function cancel(e){if(!gesture||e?.pointerId!==undefined&&gesture.id!==e.pointerId)return;gesture=null;coachDeckGestureActive=false;settle()}

 function paint(direction=0){
  cancelDragFrame();const c=items[index];coachDeckCode=c.code;jump.value=c.code;const generation=++coachPhotoGeneration;
  const item=el('article',undefined,'coach-player-card');activeCard=item;item.dataset.direction=String(direction);item.dataset.code=c.code;item.dataset.dragging='false';
  const photo=el('div',undefined,'coach-player-photo'),photoStatus=el('span','','coach-photo-status');photoStatus.setAttribute('aria-live','polite');photo.append(el('span',coachCardInitials(c.name),'coach-player-initials'),photoStatus);
  const header=el('div',undefined,'coach-player-name');header.append(el('h2',c.name),el('small',c.manual?'Ручная карточка':'Telegram'));photo.append(header,coachPhotoControls(c,{compact:true}));
  item.append(photo);
  const balance=el('div',undefined,'coach-player-metrics'),membership=el('div'),visits=el('div');
  membership.append(el('strong',String(c.units)),el('span','Осталось занятий'));visits.append(el('strong',String(c.monthVisits??'—')),el('span','За месяц'));balance.append(membership,visits);item.append(balance);
  const plans=[c.trainingPlan?'Силовые':null,c.hyroxPlan?'HYROX':null,c.runWorkouts?.length?'Бег':null].filter(Boolean);
  const info=el('div',undefined,'coach-player-info');info.append(el('span',plans.join(' · ')||'Нет программы'));
  const next=bookedByClient.get(c.code)?.find(slot=>slot.at>Date.now());info.append(el('small',next?'Ближайшая · '+cdate(next.at):visitLabel(c)));
  if(c.debt>0)info.append(el('small','К оплате '+rub(c.debt),'coach-player-debt'));item.append(info);
  viewport.replaceChildren(item);indicator.textContent=(index+1)+' / '+items.length;
  const neighbour=items[index+(direction<0?-1:1)]||items[index+(direction<0?1:-1)];
  // Keep only the visible card and its likely next neighbour. Fast jumps
  // cancel obsolete downloads without weakening per-card authorization.
  cancelCoachPhotoRequests(new Set([c.code,neighbour?.code]));
  coachDeckPhoto(c,photo,generation,photoStatus);
  coachPrefetchPhoto(neighbour);
 }
 viewport.addEventListener('pointerdown',e=>{if(coachBusy||e.isPrimary===false||e.button!==0||e.target?.closest?.('.coach-photo-tools'))return;coachDeckGestureActive=true;gesture={id:e.pointerId,x:e.clientX,y:e.clientY,axis:null};viewport.setPointerCapture?.(e.pointerId)});
 viewport.addEventListener('pointermove',e=>{
  if(!gesture||gesture.id!==e.pointerId||coachBusy)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y,ax=Math.abs(dx),ay=Math.abs(dy);
  if(!gesture.axis&&Math.max(ax,ay)>=8){if(ax>ay*1.3)gesture.axis='x';else if(ay>ax*1.2)gesture.axis='y'}
  if(gesture.axis==='x')drag(dx);
 });
 viewport.addEventListener('pointerup',e=>{if(!gesture||gesture.id!==e.pointerId)return;const delta=gesture.axis==='y'?0:coachDeckSwipe(e.clientX-gesture.x,e.clientY-gesture.y);gesture=null;coachDeckGestureActive=false;if(!delta||!step(delta))settle()});
 viewport.addEventListener('pointercancel',cancel);viewport.addEventListener('lostpointercapture',cancel);
 viewport.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}});
 nav.append(indicator);if(items.length>1)nav.append(jump);
 const open=btn('Открыть клиента',()=>{const c=items[index];if(c&&coachData.clients.some(x=>x.code===c.code))openCoachClient(c.code)},'primary');
 const plan=btn('Программа',()=>{const c=items[index];if(c&&coachData.clients.some(x=>x.code===c.code))openCoachClient(c.code,'plans')},'secondary');
 const actions=el('div',undefined,'coach-player-actions');actions.append(open,plan);deck.append(viewport,nav,actions);list.append(deck);paint();
}
function renderClients(root){
 const c=coachData.clients.find(c=>c.code===coachClient);if(c){renderClient(c,root);return}
 if(coachEditor){root.append(editor());return}
 const header=el('div',undefined,'coach-player-toolbar'),toggle=btn(coachDeckMode==='cards'?'Список':'Карточки',()=>{clearCoachPhotos();coachDeckMode=coachDeckMode==='cards'?'list':'cards';coachPhotoGeneration++;renderCoach()},'secondary');toggle.setAttribute('aria-label',coachDeckMode==='cards'?'Показать списком':'Показать карточками');
 header.append(btn('＋ Клиент',addCoachClient,'primary'),toggle);root.append(header);
 const search=el('input',undefined,'coach-search');search.type='search';search.setAttribute('aria-label','Поиск клиента');search.placeholder='Найти клиента';search.value=coachQuery;root.append(search);
 const list=el('div',undefined,'coach-stack coach-client-results'),count=el('span',undefined,'coach-list-count'),summary=el('summary',undefined,'coach-filter-summary');
 const sort=el('select',undefined,'coach-client-sort');sort.setAttribute('aria-label','Сортировка клиентов');
 const sortChoices=[['default','По умолчанию'],['name','По имени'],['units','Меньше занятий'],['debt','Сначала с долгом']];
 for(const [key,label] of sortChoices){const o=el('option',label);o.value=key;sort.append(o)}
 sort.value=coachClientSort;
 let limit=24;
 const choices=[['all','Все'],['recent','За 7 дней'],['inactive','Пауза 7+ дней'],['unmarked','Без отметок'],['low','Заканчивается'],['debt','К оплате'],['review','Проверить план']];
 const filter=el('select',undefined,'coach-client-filter');filter.setAttribute('aria-label','Фильтр клиентов');
 for(const [id,label] of choices){const o=el('option',label);o.value=id;filter.append(o)}filter.value=coachFilter;
 const filterLabel=el('label','Показать'),sortLabel=el('label','Сортировать');filterLabel.append(filter);sortLabel.append(sort);
 const summaryLabel=el('span','Фильтры');
 let previousResults=null;
 const update=()=>{
  const today=dayKey(Date.now()),query=coachSearchKey(coachQuery),filtered=coachData.clients.filter(c=>coachMatchesClient(c,query)&&(coachFilter==='all'||visitFilter(c,coachFilter,today)||coachFilter==='low'&&c.units<=1||coachFilter==='debt'&&c.debt>0||coachFilter==='review'&&coachPlanReview(c).length>0));
  if(sort.value==='name')filtered.sort((a,b)=>a.name.localeCompare(b.name,'ru'));
  if(sort.value==='units')filtered.sort((a,b)=>a.units-b.units||a.name.localeCompare(b.name,'ru'));
  if(sort.value==='debt')filtered.sort((a,b)=>(b.debt||0)-(a.debt||0)||a.name.localeCompare(b.name,'ru'));
  count.textContent=filtered.length+' / '+coachData.clients.length;summaryLabel.textContent=coachFilter==='all'&&sort.value==='default'?'Фильтры':(choices.find(x=>x[0]===coachFilter)?.[1]||'Все')+(sort.value==='default'?'':' · '+(sortChoices.find(x=>x[0]===sort.value)?.[1]||'Сортировка'));
  const resultKey=JSON.stringify([coachDeckMode,limit,filtered.map(c=>c.code)]);
  if(resultKey===previousResults)return;previousResults=resultKey;
  coachPhotoGeneration++;list.replaceChildren();
  if(coachDeckMode==='cards'&&filtered.length)renderCoachDeck(list,filtered);
  else {cancelCoachPhotoRequests();for(const c of filtered.slice(0,limit)){
   const item=btn(undefined,()=>openCoachClient(c.code),'coach-client-row'),initial=el('span',(c.name||'К').trim().slice(0,1).toUpperCase(),'coach-client-avatar'),main=el('span',undefined,'coach-client-main'),right=el('span',undefined,'coach-client-right');
   initial.setAttribute('aria-hidden','true');main.append(el('strong',c.name),el('small',(c.manual?'Ручная карточка':'Telegram')+' · '+c.code.slice(0,8)),el('small',visitLabel(c)));const membership=coachMembershipStatus(c);right.append(el('strong',String(c.units)+' зан.'),el('small',membership.text,'coach-membership-state '+membership.kind),el('small',c.debt>0?'Долг '+rub(c.debt):'Нет долга',c.debt>0?'coach-debt-state':''));item.append(initial,main,right,el('span','›','coach-client-arrow'));list.append(item)
  }}
  if(!filtered.length)list.append(empty('Клиентов не найдено.'));
  if(coachDeckMode==='list'&&filtered.length>limit)list.append(btn('Показать ещё · '+(filtered.length-limit),()=>{limit+=24;update()},'secondary'));
 };
 filter.addEventListener('change',()=>{coachFilter=filter.value;limit=24;update()});
 search.addEventListener('input',()=>{coachQuery=search.value;limit=24;update()});sort.addEventListener('change',()=>{coachClientSort=sort.value;limit=24;update()});
 const controls=el('div',undefined,'coach-filter-controls'),panel=el('details',undefined,'coach-player-filter-panel');
 const reset=btn('Сбросить',()=>{coachFilter='all';coachClientSort='default';filter.value='all';sort.value='default';limit=24;update();panel.open=false},'secondary coach-filter-reset');
 controls.append(filterLabel,sortLabel,reset);summary.append(summaryLabel,count);panel.open=false;panel.append(summary,controls);root.append(panel,list);update();

}
// Uses the same validated editors as the client cabinet, but writes only a library template.
function coachRunningTemplateEditor(t){
 const wrap=card(),form=el('form',undefined,'coach-form'),title=el('input'),notice=el('p','','status'),rows=[];
 title.value=t.name||'Беговая неделя';title.required=true;title.maxLength=40;title.setAttribute('aria-label','Название шаблона');
 wrap.append(el('h2','Беговая неделя'));form.append(title);
 for(let i=0;i<7;i++){
  const d=t.plan?.workouts?.find(x=>x.offset===i),group=el('details',undefined,'program-day-editor'),summary=el('summary','День '+(i+1)+(d?' · '+coachRunLabel(d.type):''));group.append(summary);group.open=!!d;
  const kind=el('select');for(const [k,label] of [['','Не планировать'],...coachRunTypes]){const o=el('option',label);o.value=k;kind.append(o)}kind.value=d?.type||'';
  const fields=[['km','Километры','number'],['minutes','Минуты','number'],['pace','Темп','text'],['details','Описание','textarea']].map(([key,label,type])=>{const l=el('label',label),input=el(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;if(type==='number'){input.min='0';input.step=key==='km'?'.01':'1';input.max=key==='km'?'100':'1440'}input.maxLength=key==='details'?800:36;input.value=d?.[key]??'';l.append(input);group.append(l);return [key,input]});
  group.insertBefore(kind,group.children[1]);kind.setAttribute('aria-label','Вид тренировки, день '+(i+1));const update=()=>{for(const [k,v] of fields)v.disabled=!kind.value||kind.value==='rest'&&k!=='details';summary.textContent='День '+(i+1)+(kind.value?' · '+coachRunLabel(kind.value):'')};kind.addEventListener('change',update);update();rows.push({offset:i,kind,fields});form.append(group);
 }
 const submit=el('button','Сохранить в библиотеку','primary');submit.type='submit';
 form.append(notice,submit,btn('Отмена',()=>coachCloseEditor(()=>{coachEditor=null;renderCoach()})));
 form.addEventListener('submit',e=>{e.preventDefault();const workouts=rows.filter(r=>r.kind.value).map(r=>({offset:r.offset,type:r.kind.value,...Object.fromEntries(r.fields.map(([k,v])=>[k,v.disabled?'':v.value]))}));if(!workouts.length){notice.textContent='Выбери хотя бы один день.';return}confirmCoach('Сохранить шаблон бега без назначения?',()=>mutate('template_write',{kind:'running',name:title.value,workouts,...(t.id?{templateId:t.id,revision:t.revision}:{})}))});wrap.append(form);return wrap;
}
function coachTemplatePrompt(mode,plan,day,onApply){
 const tracker=coachAITracker('template');
 const session=tg.initData,state=coachEditor,dialog=el('dialog',undefined,'exercise-batch-dialog'),form=el('form',undefined,'coach-form'),status=el('p','','status'),goal=el('textarea');
 const current=()=>data?.isOwner&&tg.initData===session&&coachEditor===state&&dialog.isConnected!==false&&dialog.open;
 goal.placeholder=mode==='create'?'Например, 3 дня на всё тело':'Например, добавь упражнение на плечи';goal.required=true;goal.minLength=3;goal.maxLength=500;
 const level=aiSelect('Опыт',[['beginner','Новичок'],['intermediate','Средний'],['advanced','Опытный']],'intermediate'),equipment=aiSelect('Инвентарь',[['gym','Зал'],['dumbbells','Гантели'],['bodyweight','Без инвентаря']],'gym'),days=aiSelect('Дней',[1,2,3,4,5].map(n=>[n,String(n)]),3);
 const consent=el('input'),label=el('label',undefined,'check');consent.type='checkbox';consent.required=true;label.append(consent,document.createTextNode('Программа для взрослых 18+. Согласен отправить обезличенный запрос ИИ. Не указывай имена и сведения о здоровье.'));
 const submit=el('button','Получить предложение','primary');submit.type='submit';const close=btn('Отмена',()=>dialog.close());
 form.append(el('h2',mode==='create'?'Создать программу с ИИ':'Доработать день с ИИ'),goal,level.wrap,equipment.wrap);if(mode==='create')form.append(days.wrap);form.append(label,submit,status,close);dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(submit.disabled||!current())return;submit.disabled=true;status.textContent='ИИ составляет предложение…';
  try{
   const payload={mode,goal:goal.value.replace(/\s+/g,' ').trim(),days:Number(days.input.value),level:level.input.value,equipment:equipment.input.value,consent:consent.checked,adult:consent.checked,...(mode==='refine'?{title:plan.title,planDays:plan.days,day}:{})};
   const request=tracker?tracker.prepare(payload):{...payload,requestId:nonce()};
   const r=await coachDashboardFetch(session,'coach_template_ai',request),out=await r.json();tracker?.received(r.status,out.error,request.requestId);if(!current())return;if(!r.ok)throw Error(out.error||'ИИ недоступен.');
   const result=mode==='create'?out.plan?.days:[out.workout];if(!Array.isArray(result)||!result.length||result.some(d=>!Array.isArray(d?.exercises)))throw Error('Нет предложения.');
   const view=el('div');view.append(el('h2','Предложение ИИ'));for(const d of result){view.append(el('strong',d.title));for(const x of d.exercises)view.append(el('p',x.name+' · '+x.sets+' × '+x.reps))}view.append(el('p','Это черновик: ни один клиент не получит программу автоматически.','muted'),btn('Применить в черновик',()=>{if(current()){onApply(out);dialog.close()}},'primary'),btn('Уточнить запрос',()=>dialog.replaceChildren(form)),close);dialog.replaceChildren(view);
  }catch(e){if(current())status.textContent=e.message||'Не удалось получить программу.'}finally{submit.disabled=false}
 });
}
function renderCoachTemplates(root){
 const header=el('div',undefined,'section-title');header.append(el('h2','Библиотека тренера'),btn('Назад',()=>{coachTemplatesOpen=false;renderCoach()},'text-button'));root.append(header);
 const templates=coachData.templates||[],clients=coachData.clients,labels={strength:'Strength',hyrox:'HYROX',running:'Running'},today=dayKey(Date.now());
 const dateField=(label='Начало недели')=>({key:'startDate',label,type:'date',value:today,min:dayKey(Date.now()-90*dayms),max:dayKey(Date.now()+84*dayms)});
 const sourceOptions=kind=>clients.filter(c=>kind==='running'?c.runWorkouts?.length:kind==='strength'?c.trainingPlan:c.hyroxPlan).map(c=>[c.code,c.name]);
 const save=(kind,t=null)=>{const options=sourceOptions(kind);if(!options.length)return;showEditor(t?'Обновить шаблон':'Новый шаблон',[{key:'code',label:'Из программы клиента',options},{key:'name',label:'Название шаблона',maxLength:40,value:t?.name||''},...(kind==='running'?[dateField('Начало недели исходного плана')]:[])],t?'template_edit':'template_save',{kind,...(t?{templateId:t.id,revision:t.revision}:{})},'Копируется только назначенный план. История и результаты не включаются.')};
 const start=(kind,t=null)=>{coachEditor={op:'template_'+kind,template:t||{kind}};renderCoach()};
 const buttons=el('div',undefined,'coach-athlete-tabs');for(const kind of ['strength','running','hyrox']){const b=btn('＋ '+labels[kind],()=>start(kind),'secondary');b.disabled=coachBusy||templates.length>=20;buttons.append(b)}root.append(buttons,btn('Свои упражнения',()=>{if(typeof openCoachExerciseLibrary==='function')openCoachExerciseLibrary()},'secondary'));
 const fromClient=el('details');fromClient.append(el('summary','Сохранить программу клиента как шаблон'));for(const kind of ['strength','running','hyrox']){const b=btn(labels[kind],()=>save(kind),'secondary');b.disabled=!sourceOptions(kind).length||templates.length>=20;fromClient.append(b)}root.append(fromClient);
 const search=el('input');search.type='search';search.placeholder='Найти шаблон';search.setAttribute('aria-label','Поиск шаблонов');
 const filters=el('div',undefined,'coach-athlete-tabs'),list=el('div',undefined,'coach-athlete-content');let kindFilter='all';const filterButtons=new Map();
 const update=()=>{for(const [k,b] of filterButtons){b.classList.toggle('active',kindFilter===k);b.setAttribute('aria-pressed',String(kindFilter===k))}
 list.replaceChildren();const query=String(search.value||'').trim().toLocaleLowerCase('ru'),found=templates.filter(t=>(kindFilter==='all'||t.kind===kindFilter)&&(!query||[t.name,t.plan?.title,labels[t.kind]].join(' ').toLocaleLowerCase('ru').includes(query)));
 if(!found.length)list.append(empty(templates.length?'Шаблонов по этому запросу нет.':'Шаблонов пока нет. Сохрани готовую программу клиента.'));
 for(const t of found){
  const item=card();item.classList.add('coach-template-card');const n=t.plan?.workouts?.length||t.plan?.days?.length||(t.plan?.exercises?1:0);
  item.append(el('h3',t.name),el('small',(labels[t.kind]||t.kind)+(n?' · '+n+' дн.':''),'muted'));
  if(t.plan){const preview=el('details');preview.append(el('summary','Посмотреть состав'));if(t.kind==='running'){for(const x of t.plan.workouts||[])preview.append(el('p','День '+(x.offset+1)+' · '+({easy:'Лёгкий бег',interval:'Интервалы',tempo:'Темповый',long:'Длительный',rest:'Отдых',other:'Другой'}[x.type]||x.type)+(x.km?' · '+x.km+' км':'')+(x.minutes?' · '+x.minutes+' мин':'')+(x.details?' · '+x.details:'')))}else for(const d of t.kind==='strength'?planDays(t.plan):t.plan.days||[]){preview.append(el('strong',d.title));for(const x of t.kind==='strength'?d.exercises:d.blocks)preview.append(el('p',t.kind==='strength'?x.name+' · '+x.sets+' × '+x.reps:hyroxBlockText(x)))}item.append(preview)}
  const base={kind:t.kind,templateId:t.id,revision:t.revision,...(t.kind==='strength'?{clearWeights:true}:{})},apply=btn('Выбрать клиента',()=>showEditor('Назначить шаблон «'+t.name+'»',[{key:'code',label:'Клиент',options:clients.map(c=>[c.code,c.name])},...(t.kind==='running'?[dateField()]:[])],'template_apply',base,t.kind==='running'?'Тренировки добавятся на свободные даты.':'План заменяется только после подтверждения. '+(t.kind==='strength'?'Силовые веса не переносятся между клиентами.':'Проверь нагрузку HYROX после назначения.')),'primary');apply.disabled=coachBusy||!clients.length;
  const batch=el('details');batch.append(el('summary','Назначить нескольким клиентам'));const chosen=new Set(),choices=el('div',undefined,'coach-template-clients'),submit=btn('Назначить (0)',()=>{if(!chosen.size||chosen.size>20)return;const targets=clients.filter(c=>chosen.has(c.code)).map(c=>({code:c.code,expectedPlanVersion:c.trainingPlanVersion,expectedPlanId:c.hyroxPlan?.id??null,expectedVersion:c.runVersion}));confirmCoach('Назначить «'+t.name+'» клиентам ('+targets.length+')? '+(t.kind==='running'?'Существующие записи не заменяются.':'Текущие планы этого направления будут заменены, рабочие веса очищены.'),()=>mutate('template_apply_many',{...base,targets,...(start?{startDate:start.value}:{})}))},'primary');submit.disabled=true;
  for(const c of clients){const lab=el('label'),check=el('input');check.type='checkbox';check.addEventListener('change',()=>{if(check.checked)chosen.add(c.code);else chosen.delete(c.code);submit.textContent='Назначить ('+chosen.size+')';submit.disabled=coachBusy||!chosen.size||chosen.size>20});lab.append(check,el('span',c.name));choices.append(lab)}
  let start=null;if(t.kind==='running'){const lab=el('label','Начало недели');start=el('input');start.type='date';start.value=today;lab.append(start);batch.append(lab)}batch.append(choices,submit);
  const rename=btn('Переименовать',()=>showEditor('Редактировать шаблон',[{key:'name',label:'Название',maxLength:40,value:t.name}],'template_edit',{kind:t.kind,templateId:t.id,revision:t.revision}),'secondary');
  const replace=btn('Обновить из программы',()=>save(t.kind,t),'secondary');replace.disabled=!sourceOptions(t.kind).length;
  item.append(btn('Редактировать шаблон',()=>start(t.kind,t),'secondary'),apply,batch,rename,replace,action('Удалить шаблон','Удалить только шаблон? Назначенные программы останутся.','template_delete',{kind:t.kind,templateId:t.id}));list.append(item);
 }
 };
 for(const [k,label] of [['all','Все'],...Object.entries(labels)]){const b=btn(label,()=>{kindFilter=k;update()},'sp-section');filterButtons.set(k,b);filters.append(b)}
 search.addEventListener('input',update);root.append(search,filters,list);update();
}

// Dates follow the club's existing Sakhalin time zone, not the phone's local clock.
const coachDateAt=key=>Date.parse(key+'T00:00:00+11:00');
function coachMonday(key){
 const at=coachDateAt(key),weekday=new Date(key+'T00:00:00Z').getUTCDay();
 return at-((weekday+6)%7)*dayms;
}
function coachScheduleRange(now){
 return {today:dayKey(now),min:dayKey(now-30*dayms),max:dayKey(now+90*dayms)};
}
function coachScheduleStatus(slot,now){
 if(slot.client)return slot.attended?'done':slot.missed&&slot.at<=now?'missed':slot.at<=now?'pending':'booked';
 return slot.at>now?'free':null;
}
function coachScheduleSlots(now){
 return coachData.slots.filter(s=>coachScheduleStatus(s,now)).sort((a,b)=>a.at-b.at);
}
function coachPickDay(key){
 const {min,max}=coachScheduleRange(Date.now());
 coachScheduleDay=key<min?min:key>max?max:key;
 renderCoach();
}
function coachScheduleSlot(s,now,{showDate=false,daily=false}={}){
 const state=coachScheduleStatus(s,now),labels={done:'Посещение отмечено',missed:'Пропуск отмечен',pending:'Ожидает отметки',booked:'Записан',free:coachData.clients.length?'Записать клиента':'Свободное время'};
 const row=el('article',undefined,'coach-calendar-slot '+state);
 row.dataset.slot=s.id;row.dataset.state=state;
 const select=()=>{if(main.coachSuppressClick&&Date.now()-main.coachSuppressClick<500){main.coachSuppressClick=false;return}if(s.client)openCoachClient(s.client);else if(coachData.clients.length){if(daily){coachTab='schedule';coachScheduleDay=dayKey(s.at)}showEditor('Запись клиента',[{key:'code',label:'Клиент',options:coachData.clients.map(c=>[c.code,c.name])}],'book',{slot:s.id},cdate(s.at)+' · Сахалин')}};
 const main=s.client||coachData.clients.length?btn(undefined,select,'coach-slot-main'):el('div',undefined,'coach-slot-main');
 const time=el('span',undefined,'coach-slot-time');time.append(el('strong',date(s.at,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})));
 if(showDate)time.append(el('small',date(s.at,{day:'numeric',month:'short'})));
 const copy=el('span',undefined,'coach-slot-copy');copy.append(el('strong',s.client?clientName(s.client):'Свободно'),el('small',labels[state],'coach-slot-status'));
 const dailyClient=daily&&s.client?coachData.clients.find(c=>c.code===s.client):null;
 if(dailyClient)copy.append(el('small','Осталось '+dailyClient.units+' зан.',dailyClient.units<=1?'coach-day-low':'coach-day-balance'));
 main.append(time,copy);
 if(s.client||coachData.clients.length){const arrow=el('span','›','coach-slot-arrow');arrow.setAttribute('aria-hidden','true');main.append(arrow);main.setAttribute('aria-label',s.client?'Карточка клиента '+clientName(s.client)+' · '+cdate(s.at):'Записать клиента · '+cdate(s.at))}
 row.append(main);
 if(dailyClient){const plan=btn('План',()=>openCoachClient(s.client,'plans'),'coach-slot-action coach-day-plan');plan.setAttribute('aria-label','Программа клиента '+dailyClient.name);row.append(plan)}
 if(state==='pending'){
  const mark=action('Отметить','Подтвердить проведённую тренировку '+cdate(s.at)+'? Будет списано не более одного занятия.','attend',{code:s.client,slot:s.id,...(Object.hasOwn(s,'visitVersion')?{expectedVersion:s.visitVersion}:{})});mark.className='coach-slot-action mark';mark.setAttribute('aria-label','Отметить посещение');const actions=el('div',undefined,'coach-slot-actions');const miss=missedAction(s);miss.className='coach-slot-action';miss.textContent='Пропуск';miss.setAttribute('aria-label','Отметить пропуск');actions.append(mark,miss);row.append(actions);
 }else if(state==='missed'){const clear=missedAction(s,true);clear.className='coach-slot-action';row.append(clear);
 }else if(state==='done'&&s.canUndo){
  const undo=action('Отменить отметку','Снять отметку посещения? Списанное занятие вернётся, если оно было списано.','attend_undo',{code:s.client,slot:s.id,expectedVersion:s.visitVersion});undo.className='coach-slot-action';row.append(undo);
 }else if(state==='booked'&&!daily){
  const free=freeOptions();if(free.length){const move=btn('Перенести',()=>showEditor('Перенос записи',[{key:'next',label:'Новое свободное время (Сахалин)',options:free}],'move',{code:s.client,slot:s.id},'Сначала согласуй время с клиентом.'),'coach-slot-action');row.append(move)}
 }else if(state==='free'&&!daily){
  const remove=action('Удалить','Удалить свободное время '+cdate(s.at)+'?','delete_slot',{slot:s.id});remove.className='coach-slot-action';remove.setAttribute('aria-label','Удалить свободное время');row.append(remove);
 }
 if(state==='booked'){
  const menu=el('details',undefined,'coach-slot-menu'),summary=el('summary','⋯'),options=el('div',undefined,'coach-slot-menu-options');
  summary.setAttribute('aria-label','Управление записью');
  options.append(btn('Повторять каждую неделю',()=>{if(daily){coachTab='schedule';coachScheduleDay=dayKey(s.at)}showEditor('Еженедельная запись',[{key:'weeks',label:'Количество недель (включая текущую запись)',type:'number',min:2,max:12,value:4}],'book_repeat',{code:s.client,slot:s.id},'Та же дата недели и время. При любом конфликте серия не создаётся.')}));
  if(daily&&freeOptions().length)options.append(btn('Перенести',()=>{coachTab='schedule';coachScheduleDay=dayKey(s.at);showEditor('Перенос записи',[{key:'next',label:'Новое время',options:freeOptions()}],'move',{code:s.client,slot:s.id})}));
  options.append(action('Отменить запись','Отменить согласованную запись '+cdate(s.at)+'? Время снова станет свободным.','cancel_booking',{code:s.client,slot:s.id,...(Object.hasOwn(s,'visitVersion')?{expectedVersion:s.visitVersion}:{})}));
  menu.append(summary,options);row.append(menu);
  bindScheduleSwipe(main,()=>{menu.open=true},null);
 }else if(state==='pending')bindScheduleSwipe(main,null,()=>confirmCoach('Подтвердить проведённую тренировку? Будет списано не более одного занятия.',()=>mutate('attend',{code:s.client,slot:s.id,...(Object.hasOwn(s,'visitVersion')?{expectedVersion:s.visitVersion}:{})})));
 return row;
}
function bindScheduleSwipe(node,left,right){
 let start=null;
 node.classList.add('coach-swipeable');
 node.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'||coachBusy)return;start={x:e.clientX,y:e.clientY,id:e.pointerId};node.coachSuppressClick=false;});
 node.addEventListener('pointercancel',()=>{start=null});
 node.addEventListener('pointerup',e=>{if(!start||e.pointerId!==start.id)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;start=null;if(Math.abs(dx)<65||Math.abs(dx)<Math.abs(dy)*1.6)return;const act=dx<0?left:right;if(!act)return;node.coachSuppressClick=Date.now();act()});

}
function renderSchedule(root){
 if(coachEditor){root.append(editor());return}
 const now=Date.now(),{today,min,max}=coachScheduleRange(now);
 if(!coachScheduleDay||coachScheduleDay<min||coachScheduleDay>max)coachScheduleDay=today;
 const selected=coachScheduleDay,selectedAt=coachDateAt(selected),start=coachMonday(selected),end=start+6*dayms,slots=coachScheduleSlots(now);
 const daySlots=slots.filter(s=>dayKey(s.at)===selected);
 const calendar=el('div',undefined,'coach-calendar');
 const header=el('div',undefined,'coach-calendar-week'),prev=btn('‹',()=>coachPickDay(dayKey(selectedAt-7*dayms)),'coach-week-arrow'),next=btn('›',()=>coachPickDay(dayKey(selectedAt+7*dayms)),'coach-week-arrow');
 prev.disabled=coachBusy||dayKey(start)<=min;next.disabled=coachBusy||dayKey(end)>=max;prev.setAttribute('aria-label','Предыдущая неделя');next.setAttribute('aria-label','Следующая неделя');
 const title=el('div',undefined,'coach-week-label');
 title.append(el('strong',date(start,{day:'numeric',month:'short'})+' — '+date(end,{day:'numeric',month:'short',...(dayKey(start).slice(0,4)!==dayKey(end).slice(0,4)?{year:'numeric'}:{})})),el('small','Сахалин'));
 header.append(prev,title,next);calendar.append(header);
 const days=el('div',undefined,'coach-calendar-days'),names=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
 days.setAttribute('aria-label','Дни недели');
 for(let i=0;i<7;i++){
  const at=start+i*dayms,key=dayKey(at),items=slots.filter(s=>dayKey(s.at)===key),active=key===selected,day=btn(undefined,()=>coachPickDay(key),'coach-calendar-day'+(active?' active':'')+(key===today?' today':''));
  day.disabled=coachBusy||key<min||key>max;day.dataset.date=key;day.setAttribute('aria-pressed',String(active));day.setAttribute('aria-label',date(at,{weekday:'long',day:'numeric',month:'long',year:'numeric'})+(key===today?' · сегодня':'')+' · '+items.length+' записей и слотов');
  day.append(el('span',names[i]),el('strong',String(Number(key.slice(-2)))));
  day.append(el('small',String(items.filter(s=>s.client).length||'–'),'coach-day-count'));
  const dot=el('span',undefined,'coach-day-dot'+(items.some(s=>coachScheduleStatus(s,now)==='pending')?' pending':items.some(s=>coachScheduleStatus(s,now)==='booked')?' booked':items.some(s=>coachScheduleStatus(s,now)==='done')?' done':items.some(s=>coachScheduleStatus(s,now)==='missed')?' missed':items.length?' free':' empty'));dot.setAttribute('aria-hidden','true');day.append(dot);days.append(day);
 }
 calendar.append(days);
 const tools=el('div',undefined,'coach-calendar-tools');tools.append(el('strong',date(selectedAt,{weekday:'long',day:'numeric',month:'long'})));
 if(selected!==today)tools.append(btn('Сегодня',()=>coachPickDay(today),'text-button'));
 const refresh=btn('↻',async()=>{if(await coachRequest('coach_dashboard'))renderCoach()},'coach-calendar-refresh');refresh.setAttribute('aria-label','Обновить расписание');tools.append(refresh);calendar.append(tools);
 const count=state=>daySlots.filter(s=>coachScheduleStatus(s,now)===state).length,metrics=el('div',undefined,'coach-calendar-metrics');
 for(const [label,value,state] of [['Записано',daySlots.filter(s=>s.client).length,'booked'],['Свободно',count('free'),'free'],['Проведено',count('done'),'done']]){
  const metric=el('article',undefined,state);metric.append(el('span',label),el('strong',String(value)));metrics.append(metric);
 }
 calendar.append(metrics);
 const list=el('div',undefined,'coach-calendar-list');list.setAttribute('aria-label','Записи выбранного дня');
 if(!daySlots.length)list.append(empty('На этот день записей нет.'));
 for(const s of daySlots)list.append(coachScheduleSlot(s,now));
 calendar.append(list);
 const add=btn('＋ Добавить свободное время',()=>addCoachSlots(selected),'primary');add.disabled=coachBusy||selected<today;calendar.append(add);
 if(selected<today)calendar.append(el('p','Для новой записи выбери сегодня или будущий день.','muted coach-past-note'));
 const pending=slots.filter(s=>coachScheduleStatus(s,now)==='pending'&&dayKey(s.at)!==selected).sort((a,b)=>b.at-a.at);
 if(pending.length){
  const other=el('details',undefined,'coach-calendar-pending');other.open=coachPendingOpen;other.addEventListener('toggle',()=>{coachPendingOpen=other.open});other.append(el('summary','Ожидают отметки в другие дни · '+pending.length));
  for(const s of pending)other.append(coachScheduleSlot(s,now,{showDate:true}));calendar.append(other);
 }
 root.append(calendar);
}
function financeMonthLabel(key){return /^\d{4}-\d{2}$/.test(key||'')?new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(key+'-01T12:00:00Z')):key||'—'}
function financeOperationLabel(e){
 if(e.kind==='pack')return e.price===0&&e.paid>0?'Оплата абонемента':'Абонемент · '+e.units+' зан.';
 if(e.kind==='payment')return 'Оплата';
 return 'Корректировка';
}
function financeOpen(c,mode){
 if(coachBusy||!coachData.clients.some(x=>x.code===c.code))return;
 openCoachClient(c.code,'billing');
 if(mode==='pay')coachPaymentEditor(c);else if(mode==='pack')coachPackEditor(c);window.scrollTo?.(0,0);
}
function financeShortDate(key){return key?.slice(8,10).replace(/^0/,'')+'.'+key?.slice(5,7)}
function financeRangeLabel(value){
 if(!value?.start||!value?.end)return '';
 return value.start===value.end?financeShortDate(value.start):financeShortDate(value.start)+' — '+financeShortDate(value.end);
}
function financeChart(hero,period,stats){
 let points=[];
 if(period==='day'&&stats.methods){
  points=[['cash','Нал.'],['transfer','Перевод'],['sbp','СБП'],['unspecified','Прочее']].map(([key,label])=>({label,value:stats.methods[key]||0,full:financeMethodLabel(key)}));
  if(stats.correction)points.push({label:'Корр.',value:stats.correction,full:'Корректировки'});
 }else if(period==='week'&&Array.isArray(stats.days)){
  points=stats.days.map(d=>({label:financeShortDate(d.date),value:d.receipts,full:d.date}));
 }else if(period==='month'&&Array.isArray(stats.series)){
  points=stats.series.map(d=>({label:Number(d.start.slice(8))+'–'+Number(d.end.slice(8)),value:d.receipts,full:financeRangeLabel(d)}));
 }
 if(!points.length)return;
 const scale=Math.max(1,...points.map(p=>Math.abs(p.value))),negative=points.some(p=>p.value<0);
 const chart=el('div',undefined,'coach-finance-chart'+(negative?' has-negative':''));
 chart.setAttribute('role','group');chart.setAttribute('aria-label',period==='day'?'Поступления по способу оплаты':period==='week'?'Поступления по дням недели':'Поступления по неделям месяца');
 const caption=el('small',period==='day'?'По способу оплаты':period==='week'?'По дням':'По неделям месяца','coach-finance-chart-caption');
 const detail=el('small','Выбери столбец, чтобы увидеть сумму.','coach-finance-chart-detail');detail.setAttribute('role','status');
 const fmt=new Intl.NumberFormat('ru-RU',{notation:'compact',maximumFractionDigits:1});
 for(const p of points){
  const col=btn(undefined,()=>{detail.textContent=p.full+' · '+rub(p.value)},'coach-finance-chart-col');
  col.setAttribute('aria-label',p.full+' · '+rub(p.value));col.title=p.full+' · '+rub(p.value);
  const value=el('small',fmt.format(p.value),'coach-finance-chart-value'),plot=el('span',undefined,'coach-finance-chart-plot');
  const positive=el('span',undefined,'coach-finance-chart-up'),bar=el('span',undefined,'coach-finance-chart-bar');
  if(p.value>0)bar.style.setProperty('--bar-height',Math.abs(p.value)/scale*100+'%');else bar.style.setProperty('--bar-height','0%');
  positive.append(bar);plot.append(positive);
  if(negative){const down=el('span',undefined,'coach-finance-chart-down'),neg=el('span',undefined,'coach-finance-chart-bar negative');neg.style.setProperty('--bar-height',p.value<0?Math.abs(p.value)/scale*100+'%':'0%');down.append(neg);plot.append(down)}
  col.append(value,plot,el('small',p.label,'coach-finance-chart-label'));chart.append(col);
 }
 hero.append(caption,chart,detail);
}
function renderFinance(root){
 if(coachEditor){root.append(editor());return}
 const s=coachData.summary,clients=coachData.clients||[],months=coachData.months?.length?coachData.months:[{month:s.month,receipts:s.receipts,visits:s.visits}];
 const selected=months.find(m=>m.month===coachFinanceMonth)||months.at(-1);coachFinanceMonth=selected.month;
 const dashboard=el('div',undefined,'coach-finance');
 const hero=el('div',undefined,'coach-finance-hero'),period=el('div',undefined,'coach-finance-period'),monthPicker=el('select');
 const stats=coachFinancePeriod==='month'?selected:coachData.financePeriods?.[coachFinancePeriod]||null;
 const segments=el('div',undefined,'coach-finance-segments');
 for(const [key,label] of [['day','День'],['week','Неделя'],['month','Месяц']]){
  const b=btn(label,()=>{coachFinancePeriod=key;if(key!=='month')coachFinanceMonth=months.at(-1).month;renderCoach()},'coach-finance-segment'+(coachFinancePeriod===key?' active':''));
  b.setAttribute('aria-pressed',String(coachFinancePeriod===key));b.disabled=coachBusy||key!=='month'&&!coachData.financePeriods?.[key];segments.append(b);
 }
 monthPicker.setAttribute('aria-label','Месяц финансов');
 for(const m of months.slice().reverse()){const option=el('option',financeMonthLabel(m.month));option.value=m.month;monthPicker.append(option)}monthPicker.value=selected.month;
 monthPicker.addEventListener('change',()=>{coachFinanceMonth=monthPicker.value;coachFinancePeriod='month';renderCoach()});
 const refresh=btn('↻',async()=>{if(await coachRequest('coach_dashboard'))renderCoach()},'coach-finance-refresh');refresh.setAttribute('aria-label','Обновить финансы');
 if(coachFinancePeriod==='month')period.append(monthPicker);
 else period.append(el('span',financeRangeLabel(stats)+' · Сахалин','coach-finance-period-caption'));
 period.append(refresh);
 hero.append(segments,period,el('span','Поступления с учётом корректировок','coach-finance-eyebrow'),el('strong',stats?rub(stats.receipts):'—','coach-finance-total'));
 if(stats)financeChart(hero,coachFinancePeriod,stats);
 const metrics=el('div',undefined,'coach-finance-metrics');
 for(const [caption,value] of [['Начислено',stats?rub(stats.charged):'—'],['Посещений',String(stats?.visits??'—')]]){const tile=el('div');tile.append(el('span',caption),el('strong',value));metrics.append(tile)}hero.append(metrics);
 if(stats?.correction)hero.append(el('small','Получено '+rub(stats.received)+' · корректировки '+rub(stats.correction),'coach-finance-correction'));dashboard.append(hero);
 const debt=clients.filter(c=>c.debt>0),renew=clients.filter(coachFinanceNeedsRenewal),activeDebt=s.activeDebt??debt.reduce((n,c)=>n+c.debt,0),archivedDebt=s.archivedDebt??Math.max(0,s.debt-activeDebt);
 const balances=el('div',undefined,'coach-finance-balances');
 const due=btn(undefined,()=>{coachFinanceFilter='debt';coachFinanceQuery='';renderCoach()},'coach-finance-balance');due.append(el('span','Всего к оплате'),el('strong',rub(s.debt)),el('small',debt.length+' клиентов с долгом'));
 const ending=btn(undefined,()=>{coachFinanceFilter='renew';coachFinanceQuery='';renderCoach()},'coach-finance-balance');ending.append(el('span','Абонементы заканчиваются'),el('strong',String(renew.length)),el('small','0–1 занятие'));
 balances.append(due,ending);dashboard.append(balances);
 if(archivedDebt>0)dashboard.append(el('small','В том числе '+rub(archivedDebt)+' в учёте без активных карточек.','coach-finance-archive'));
 const accounts=el('section',undefined,'coach-finance-section'),head=el('div',undefined,'coach-finance-heading');accounts.id='coach-finance-accounts';
 head.append(el('h2',coachFinanceFilter==='all'?'Все клиенты':'Требуют внимания'));accounts.append(head);
 const filters=el('div',undefined,'coach-finance-filters');filters.setAttribute('aria-label','Фильтр абонементов');
 for(const [key,label] of [['attention','Внимание'],['debt','Долги'],['renew','Абонементы'],['all','Все']]){
  const b=btn(label,()=>{coachFinanceFilter=key;renderCoach()},'coach-finance-filter'+(coachFinanceFilter===key?' active':''));
  b.setAttribute('aria-pressed',String(coachFinanceFilter===key));filters.append(b);
 }
 accounts.append(filters);
 const search=el('input',undefined,'coach-search coach-finance-search');search.type='search';search.placeholder='Найти клиента';search.value=coachFinanceQuery;search.setAttribute('aria-label','Поиск клиента в финансах');accounts.append(search);
 const list=el('div',undefined,'coach-finance-list');
 function updateAccounts(){
  list.replaceChildren();
  const values=(coachFinanceFilter==='debt'?debt:coachFinanceFilter==='renew'?renew:coachFinanceFilter==='attention'?clients.filter(c=>c.debt>0||coachFinanceNeedsRenewal(c)):clients).filter(c=>coachMatchesClient(c,coachFinanceQuery)).slice().sort((a,b)=>coachFinanceFilter==='debt'?b.debt-a.debt||a.name.localeCompare(b.name,'ru'):coachFinanceFilter==='renew'?a.units-b.units||a.name.localeCompare(b.name,'ru'):coachFinanceFilter==='attention'?Number(b.debt>0)-Number(a.debt>0)||b.debt-a.debt||a.units-b.units||a.name.localeCompare(b.name,'ru'):a.name.localeCompare(b.name,'ru'));
  if(!values.length){list.append(empty(coachFinanceQuery?'Клиентов не найдено.':coachFinanceFilter==='debt'?'Задолженностей по активным карточкам нет.':coachFinanceFilter==='renew'?'Нет абонементов с остатком 0–1.':coachFinanceFilter==='attention'?'Нет клиентов, требующих внимания.':'Нет клиентов.'));return}
  for(const c of values){
   const row=el('article',undefined,'coach-finance-client'),identity=btn(undefined,()=>financeOpen(c),'coach-finance-client-name');
   const avatar=el('span',c.name.split(/\s+/).filter(Boolean).slice(0,2).map(n=>n[0]).join('').toUpperCase(),'coach-finance-initials');
   avatar.setAttribute('aria-hidden','true');const copy=el('span',undefined,'coach-finance-client-copy');
   copy.append(el('strong',c.name),el('small',c.hasSubscription===false?'Нет абонемента':c.units<=0?'Абонемент закончился':c.units===1?'Осталось 1 занятие':c.units+' зан. осталось'));
   identity.append(avatar,copy);row.append(identity);
   if(c.debt>0){const amount=el('strong',rub(c.debt),'coach-finance-due');row.append(amount)}else row.append(el('small',c.units<=1&&c.hasSubscription!==false?Math.max(0,c.units)+' зан.':'Нет долга','coach-finance-settled'));
   const actions=el('div',undefined,'coach-finance-actions');
   if(c.debt>0)actions.append(btn('Записать оплату',()=>financeOpen(c,'pay'),'primary'));
   actions.append(btn('＋ Абонемент',()=>financeOpen(c,'pack'),'secondary'));row.append(actions);list.append(row);
  }
 }
 search.addEventListener('input',()=>{coachFinanceQuery=search.value;updateAccounts()});
 accounts.append(list);updateAccounts();dashboard.append(accounts);
 const history=el('section',undefined,'coach-finance-section'),histHead=el('div',undefined,'coach-finance-heading');history.id='coach-finance-operations';histHead.append(el('h2','Операции'),el('small',financeMonthLabel(selected.month)));history.append(histHead);
 const operations=selected.operations||[],operationList=el('div',undefined,'coach-finance-operation-list');
 if(!operations.length)operationList.append(empty('Финансовых операций за этот месяц нет.'));
 function appendOperation(e){
  const row=el('article',undefined,'coach-finance-operation'),copy=el('div');copy.append(el('strong',e.client?.name||'Без активной карточки'),el('small',financeOperationLabel(e)+' · '+e.date.split('-').reverse().join('.')+(e.paid>0&&['pack','payment'].includes(e.kind)?' · '+financeMethodLabel(e.method):'')));
  if(e.kind==='pack'&&e.price>0)copy.append(el('small','Начислено '+rub(e.price)));row.append(copy,el('strong',rub(e.paid),e.paid<0?'coach-finance-negative':e.paid>0?'coach-finance-positive':''));
  if(e.client&&e.receipt)row.append(receiptActions(e.client,e.receipt));
  operationList.append(row);
 }
 operations.forEach(appendOperation);history.append(operationList);
 if(selected.operationCount>operations.length&&selected.revision){
  let offset=operations.length,loading=false;
  const generation=coachProgressGeneration,snapshot=coachData,session=typeof tg!=='undefined'?tg?.initData:null;
  const more=btn('Показать ещё операции',async()=>{
   if(loading||coachBusy||!session)return;
   loading=true;more.disabled=true;
   const current=()=>data?.isOwner&&tg.initData===session&&coachData===snapshot&&coachTab==='finance'&&coachProgressGeneration===generation&&coachFinanceMonth===selected.month;
   try{
    const res=await coachDashboardFetch(session,'coach_finance_history',{month:selected.month,revision:selected.revision,offset}),out=await res.json();
    if(!current())return;
    if(!res.ok){if([401,403].includes(res.status)){coachAccessLost(out.error);return}throw Error(out.error||'Не удалось загрузить операции.')}
    if(out.month!==selected.month||out.revision!==selected.revision||!Array.isArray(out.operations)||!out.operations.length)throw Error('История изменилась. Обнови финансы.');
    out.operations.forEach(appendOperation);offset+=out.operations.length;
    more.hidden=offset>=out.operationCount;cs('');
   }catch(e){if(current())cs(e.message||'Не удалось загрузить операции.')}
   finally{loading=false;if(current())more.disabled=false}
  });history.append(more);
 }else if(selected.operationCount>operations.length)history.append(el('small','Последние '+operations.length+' из '+selected.operationCount+' операций.','muted'));
 dashboard.append(history);
 const trend=el('section',undefined,'coach-finance-section');trend.append(el('h2','Поступления за 6 месяцев'));
 const scale=Math.max(1,...months.map(m=>Math.abs(m.receipts)));
 for(const m of months){const row=btn(undefined,()=>{coachFinanceMonth=m.month;coachFinancePeriod='month';renderCoach();window.scrollTo?.(0,0)},'coach-finance-trend-row'+(m.month===selected.month?' selected':''));row.setAttribute('aria-pressed',String(m.month===selected.month));const label=el('div');label.append(el('span',financeMonthLabel(m.month)),el('strong',rub(m.receipts)));const bar=el('progress');bar.max=scale;bar.value=Math.abs(m.receipts);bar.className=m.receipts<0?'negative':'';bar.setAttribute('aria-label',financeMonthLabel(m.month)+': '+rub(m.receipts));row.append(label,bar);trend.append(row)}dashboard.append(trend);
 const details=el('details',undefined,'coach-finance-details');details.append(el('summary','Учёт и резервная копия'),el('p','Ручной учёт: не банковская выписка и не прибыль. Поступления показаны за вычетом корректировок, задолженность — на текущий момент.','muted'),el('p','Запросов, учтённых общим лимитом за месяц (UTC): '+(s.aiRequests??'—'),'muted'),btn('Расходы ИИ',()=>coachOpenTab('ai-usage'),'secondary'),action('Проверить резервную копию','Проверить или создать сегодняшнюю зашифрованную копию?','backup'));dashboard.append(details);root.append(dashboard);
}
function renderCoachAIUsage(root){
 const generation=coachProgressGeneration,active=()=>data?.isOwner&&coachTab==='ai-usage'&&generation===coachProgressGeneration;
 const heading=el('div',undefined,'section-title');heading.append(el('h2','Расходы ИИ'),btn('Назад',()=>coachOpenTab('settings'),'text-button'));root.append(heading);
 const controls=card(),period=el('select'),content=el('div',undefined,'coach-ai-usage');period.setAttribute('aria-label','Период статистики');
 for(const [value,title] of [['week','Последние 7 дней'],['month','Текущий месяц']]){const o=el('option',title);o.value=value;period.append(o)}
 const num=n=>Number(n||0).toLocaleString('ru-RU'),cost=v=>v.costReports?'$'+(v.costNanoUsd/1e9).toFixed(6):'—';
 let seq=0;
 async function load(){
  if(!active()||!tg?.initData)return;
  const serial=++seq;content.replaceChildren(el('p','Загрузка статистики…','muted'));const current=()=>active()&&serial===seq;
  try{
   const response=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'coach_ai_usage',period:period.value})}),out=await response.json();
   if(!response.ok)throw Error(out.error||'Не удалось получить статистику.');
   if(!current())return;
   const report=out.usage,t=report.totals,summary=card();content.replaceChildren();
   summary.append(el('h3','За выбранный период'),coachStats([['Запросы',num(t.requests)],['Токены',t.tokenReports?num(t.inputTokens+t.outputTokens):'—'],['Расход, USD',cost(t)]]),
    el('p','Вход: '+(t.tokenReports?num(t.inputTokens):'—')+' · Выход: '+(t.tokenReports?num(t.outputTokens):'—')+' · Ошибки: '+num(t.failed),'muted'),
    el('p','Токены получены для '+num(t.tokenReports)+' из '+num(t.requests)+' запросов. Стоимость получена для '+num(t.costReports)+' из '+num(t.requests)+'.','muted'));
   if(!t.requests)summary.append(empty('Пока нет зарегистрированных обращений к ИИ.'));
   content.append(summary);
   const section=(title,rows,key)=>{const c=card();c.append(el('h3',title));for(const v of rows){const row=el('div',undefined,'ca-record-row'),copy=el('div',undefined,'ca-record-meta');copy.append(el('strong',key(v)),el('small',v.requests?num(v.requests)+' запросов · '+(v.tokenReports?num(v.inputTokens+v.outputTokens)+' токенов':'нет данных о токенах'):'Нет записей'));row.append(copy,el('strong',cost(v)));c.append(row)}return c};
   if(report.byKind.length)content.append(section('По задачам',report.byKind,v=>v.label));
   content.append(section('По дням · Сахалин',report.byDay,v=>v.date.split('-').reverse().join('.')));
  }catch(e){if(current())content.replaceChildren(el('p',e.message||'Статистика недоступна.','muted'))}
 }
 controls.append(period,btn('Обновить',load),el('p','Учёт с момента обновления. Сумма включает только стоимость, сообщённую AI Gateway; не банковская выписка. Пропуски не считаются нулевым расходом.','muted'));period.addEventListener('change',load);root.append(controls,content);load();
}
function renderCoach(){
 stopCoachLiveClock();coachClearStrengthRead?.();coachClearStrengthRead=null;coachProgressLifecycle=null;
 if(!coachData||!data?.isOwner)return;
 if(coachTab!=='clients'&&(coachPhotoCache.size||coachPhotoPending.size))clearCoachPhotos();
 if(coachClient||coachEditor)cancelCoachPhotoRequests();
 for(const b of document.querySelectorAll('[data-coach-tab]')){const active=b.dataset.coachTab===coachTab||(b.dataset.coachTab==='today'&&coachTab==='schedule');b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))}
 const title=document.getElementById?.('coach-title');if(title)title.textContent=({today:'Кабинет тренера',clients:'Клиенты',programs:'Программы',schedule:'Расписание',finance:'Финансы',subscriptions:'Абонементы',settings:'Кабинет тренера','ai-usage':'Расходы ИИ'})[coachTab]||'Кабинет тренера';
 coachDeckGestureActive=false;coachProgressGeneration++;coachPhotoGeneration++;const root=rootCoach();root.replaceChildren();
 if(typeof gsUI!=='undefined')gsUI.enter(root,[coachTab,coachClient,coachClientTab,coachEditor?.op,coachTemplatesOpen].join('|'));
 if(coachTab==='clients'&&coachData.clients.some(c=>c.code===coachClient)){renderClients(root);return}
 if(coachTab==='schedule'){if(!coachEditor)root.append(btn('‹ Сегодня',()=>coachOpenTab('today'),'text-button'));renderSchedule(root);return}
 if(coachTab==='today')renderCoachToday(root);else if(coachTab==='clients')renderClients(root);else if(coachTab==='programs')renderCoachPrograms(root);else if(coachTab==='subscriptions')renderSubscriptions(root);else if(coachTab==='settings')renderCoachSettings(root);else if(coachTab==='ai-usage')renderCoachAIUsage(root);else renderFinance(root);
}
for(const b of document.querySelectorAll('[data-coach-tab]'))b.addEventListener('click',()=>{if(coachBusy)return;if(coachEditor){coachCloseEditor(()=>coachOpenTab(b.dataset.coachTab));return}coachOpenTab(b.dataset.coachTab)});

document.getElementById?.('coach-settings-button')?.addEventListener('click',()=>{if(coachBusy)return;coachCloseEditor(()=>coachOpenTab('settings'))});

document.addEventListener?.('visibilitychange',()=>{
 if(document.hidden){clearCoachHistoryReads();coachProgressLifecycle?.suspend();clearCoachPhotos();coachPhotoGeneration++;for(const img of rootCoach().querySelectorAll?.('.coach-player-photo img')||[])img.remove();return}
 if(data?.isOwner&&coachData&&(typeof gsTickers==='undefined'||gsTickers.visible()))coachLiveSyncPending();
 if(!data?.isOwner||!coachVisible()||coachBusy||!coachData)return;
 if(coachClientTab==='progress'&&coachProgressLifecycle){coachProgressLifecycle.resume();return}
 if(!coachRefreshSafe())return;
 if(coachTab==='clients'&&!coachClient&&coachDeckMode==='cards')renderCoach();
 refreshCoachInBackground();
});

if(typeof window!=='undefined')window.addEventListener?.('online',()=>{if(!document.hidden&&(typeof gsTickers==='undefined'||gsTickers.visible()))coachLiveSyncPending()});
