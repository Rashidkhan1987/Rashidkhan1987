import {weekCatalog,weekVersion,prepareWeek,weekAIChoices,validateWeekAI} from './coach-week.mjs';
import {meteredGatewayFetch,aiUsageReport} from './ai-usage.mjs';
import {programRequestKey,withProgramGeneration} from './ai-request-guard.mjs';
import {runningWorkouts,parseRunningWorkout,parseRunningResult,MAX_RUNNING_WORKOUTS} from './running-plan.mjs';
import {cardPhotoActive,cardPhotoPath,cardPhotoDays,validCardPhoto,discardCardPhoto} from './coach-card-photo.mjs';
import {getBoundDestination,destinationPath} from './daily.mjs';
import {personalAction} from './personal.mjs';
import {benchmarks,formats,parseHyroxPlan} from './hyrox.mjs';
import {parseTrainingPlan,parseTrainingProgram,journalPath} from './journal.mjs';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {clubPath,normalize,parseSlots} from './club.mjs';
import {storage} from './memory.mjs';
import {readSnapshot} from './supabase.mjs';
import {administratorId} from './privacy.mjs';
import {telegram,model} from './bot.mjs';
import {boundedBody} from './request-body.mjs';
import {activeVisits,slotVisitState,account,loadFinance,financePath,recordFinance,parsePackage,parsePayment,financeDate,paymentMethod,receiptStates,receiptDetails,lastVoidable,financeMonth,financeDailyIndex,financeCurrentPeriods,financeMonthSeries} from './finance.mjs';
import {coachDaySuggestion,parseAIProgramRequest,generateWeeklyProgram,validateAIProgram} from './ai-program.mjs';
import {reserveAI} from './fitness.mjs';
import {backupBusiness} from './backup.mjs';
import {sharedRecovery,reviewTopics,reviewInput,validateReview,generateCoachReview} from './coach-insights.mjs';
const DAY=86400000,TTL=90;
const dayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'});
const dateKey=(now=Date.now())=>dayFormatter.format(now);
const label=(m,c)=>m.label||'Клиент '+c.slice(0,8);
const slotTime=s=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Sakhalin',dateStyle:'short',timeStyle:'short'}).format(s.at)+' (Сахалин)';
export class CoachError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(m,s)=>{throw new CoachError(m,s)};
function owner(id){if(!Number.isSafeInteger(id)||id!==administratorId())fail('Раздел доступен только владельцу.',403)}
const validName=s=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=40&&!/[@\r\n\u0000-\u001f\u007f]|\d{5,}/u.test(s);
const planVersion=p=>p?createHash('sha256').update(JSON.stringify(p)).digest('hex'):null;
const validProgram=s=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=1800&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(s);
const shiftDay=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&shiftDay(d,0)===d;
const subscriptionOf=(m,a,today,receipts)=>{
 const cfg=m.coachSubscription||{},packs=receipts.filter(r=>r.event.kind==='pack'&&!r.voided),last=packs.at(-1)?.event;
 const expires=validDay(cfg.expires)?cfg.expires:null,freezeUntil=validDay(cfg.freezeUntil)&&cfg.freezeUntil>=today?cfg.freezeUntil:null;
 const status=!last&&a.units<=0?'none':freezeUntil?'frozen':a.units<=0||expires&&expires<today?'expired':a.units<=1||expires&&expires<=shiftDay(today,7)?'ending':'active';
 return {status,expires,freezeUntil,capacity:Math.max(a.units,last?.units||0),version:planVersion(cfg)};
};
const tariffOf=value=>value&&Number.isInteger(value.units)&&value.units>=1&&value.units<=100&&Number.isInteger(value.price)&&value.price>=0&&value.price<=1000000?{units:value.units,price:value.price}:null;
function financeMonthPage(ledger,month,receiptIndex,visibleClients,getAccount,offset=0){
 const {operations,...totals}=financeMonth(ledger,month,receiptIndex);
 const ordered=operations.slice().reverse().sort((a,b)=>b.date.localeCompare(a.date));
 const revision=planVersion(ordered.map(e=>[e,receiptIndex.get(e.id)?.version,visibleClients.get(e.code)?.name]));
 return {...totals,revision,operationCount:ordered.length,operations:ordered.slice(offset,offset+20).map(e=>{
  const c=visibleClients.get(e.code),receipt=c&&e.paid>0?receiptDetails(receiptIndex.get(e.id),getAccount(e.code)):null;
  return {date:e.date,kind:e.kind,client:c?{code:c.code,name:c.name}:null,units:e.units||0,price:e.price||0,paid:e.paid||0,...(paymentMethod(e.method)&&e.method!=='unspecified'?{method:e.method}:{}),...(receipt?{receipt}:{})};
 })};
}
export async function coachFinanceHistory(token,id,body,db=storage,now=Date.now()){
 owner(id);
 if(typeof body.month!=='string'||!/^\d{4}-\d{2}$/.test(body.month)||!financeDate(body.month+'-01',now)||!Number.isInteger(body.offset)||body.offset<20||body.offset>5000||body.offset%20||typeof body.revision!=='string')fail('Обнови историю финансов.');
 if(typeof db.readMany==='function')db=await readSnapshot(db,[clubPath(token),financePath(token)]);
 const [row,ledger]=await Promise.all([db.read(clubPath(token)),loadFinance(token,db)]);
 const clients=new Map(Object.entries(normalize(row?.profile,now).members).map(([code,m])=>[code,{code,name:label(m,code)}]));
 const accounts=new Map(),getAccount=code=>{if(!accounts.has(code))accounts.set(code,account(ledger,code));return accounts.get(code)};
 const page=financeMonthPage(ledger,body.month,receiptStates(ledger.events),clients,getAccount,body.offset);
 if(page.revision!==body.revision)fail('История изменилась. Обнови финансы.',409);
 return {month:page.month,revision:page.revision,operationCount:page.operationCount,operations:page.operations};
}
export async function coachDashboard(token,id,db=storage,now=Date.now()){
 owner(id);
 const quotaPath='fitness-quota/v1/'+new Date(now).toISOString().slice(0,7)+'/total.json';
 if(typeof db.readMany==='function')db=await readSnapshot(db,[clubPath(token),financePath(token),quotaPath,destinationPath(token)]);
 const [row,ledger,quota,publication]=await Promise.all([db.read(clubPath(token)),loadFinance(token,db),db.read(quotaPath),
  getBoundDestination(token,db).then(dest=>dest?.owner===id&&Number.isSafeInteger(dest.chatId)&&dest.chatId<0?(dest.chatType==='channel'?'channel':'group'):'none').catch(()=>'unknown')
 ]);
 const r=normalize(row?.profile,now),today=dateKey(now),month=today.slice(0,7),receiptIndex=receiptStates(ledger.events);
 // Index once, keeping event order and the existing account calculation. Deleted
 // clients' ledger entries remain included in total debt.
 const eventGroups=new Map(),accounts=new Map();
 for(const e of ledger.events){if(!eventGroups.has(e.code))eventGroups.set(e.code,[]);eventGroups.get(e.code).push(e)}
 const getAccount=code=>{if(!accounts.has(code))accounts.set(code,account({events:eventGroups.get(code)||[]},code));return accounts.get(code)};
 const emptyWeekVersion=weekVersion({},'');
 const clients=Object.entries(r.members).map(([code,m])=>{
  const runs=runningWorkouts(m),a=getAccount(code),receipts=[...receiptStates(a.events).values()],last=receipts.filter(r=>!r.voided&&(r.event.kind==='pack'||r.paid>0)).at(-1)||null,visits=activeVisits(a.events); 
  return {code,lastVisit:visits.map(e=>e.date).sort().at(-1)||null,name:label(m,code),manual:!!m.manual,coachWeeks:weekCatalog(m,now),emptyWeekVersion,runWorkouts:runs,runVersion:planVersion(runs),tariff:tariffOf(m.coachTariff),subscription:subscriptionOf(m,a,today,receipts),program:m.program||'',trainingPlan:m.trainingPlan||null,trainingPlanVersion:planVersion(m.trainingPlan),planReviewed:Object.fromEntries(['strength','hyrox'].filter(k=>typeof m.planReviewed?.[k]==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(m.planReviewed[k])&&Number.isFinite(Date.parse(m.planReviewed[k]))&&m.planReviewed[k]<=today).map(k=>[k,m.planReviewed[k]])),hyroxPlan:m.hyroxPlan||null,progress:m.coachProgressOptIn===true?m.coachProgressSnapshot||null:null,strengthShared:!m.manual&&m.coachStrengthOptIn===true,journalGrant:!m.manual&&typeof m.coachJournalGrant==='string'?m.coachJournalGrant:null,hyroxShared:!m.manual&&m.coachHyroxOptIn===true,bodyShared:!m.manual&&m.coachBodyOptIn===true,progressPhotoShared:!m.manual&&m.coachProgressPhotoOptIn===true,photoShared:!m.manual&&m.coachPhotoOptIn===true,customPhoto:cardPhotoActive(m,now),recovery:sharedRecovery(m,now),aiShared:!m.manual&&m.coachAIOptIn===true,monthVisits:visits.filter(e=>e.date.startsWith(month)&&e.date<=today).length,hasSubscription:a.events.some(e=>e.kind==='pack'&&!receiptIndex.get(e.id)?.voided),units:a.units,paid:a.paid,debt:a.price-a.paid,visits:a.visits,history:a.events.slice(-30).reverse().map(e=>{const {id,date,kind,units,price,paid,method}=e,state=receiptIndex.get(id),receipt=receiptDetails(state,a);return {id,date,kind,units,price,paid,...(paymentMethod(method)?{method}:{}),...(receipt?{receipt}:{}),...(state&&state.version!==id?{receiptAdjusted:{paid:state.paid,date:state.date,method:state.method}}:{}),...(kind==='receipt_change'?{previousPaid:e.previousPaid,newPaid:e.newPaid,receiptDate:e.receiptDate,receiptMethod:e.receiptMethod}:{})}}),voidable:last?.event.id||null,voidVersion:last?.version||null};
 }).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
 const slots=r.slots.filter(s=>s.at>now||s.booked).sort((a,b)=>a.at-b.at).map(s=>{
  const v=slotVisitState(eventGroups.get(s.booked)||[],s.id,s.booked),attended=v.known?!!v.active:!!s.attended;
  return {id:s.id,at:s.at,client:s.booked||null,attended,visitVersion:v.version,canUndo:!!v.active,...(s.booked&&s.missed===true&&!attended?{missed:true}:{})};
 });
 const debt=[...eventGroups.keys()].reduce((n,c)=>{const a=getAccount(c);return n+Math.max(0,a.price-a.paid)},0);
 const visibleClients=new Map(clients.map(c=>[c.code,c]));
 // Cash is grouped by effective receipt date, while charges/visits stay on
 // their original dates. Old reversals retain their historical adjustment date.
 const dailyFinance=financeDailyIndex(ledger,receiptIndex),financePeriods=financeCurrentPeriods(dailyFinance,today);
 const months=Array.from({length:6},(_,i)=>{
  const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()-5+i);
  const key=d.toISOString().slice(0,7);
  return {...financeMonthPage(ledger,key,receiptIndex,visibleClients,getAccount),series:financeMonthSeries(dailyFinance,key,today)};
 });
 const activeDebt=clients.reduce((n,c)=>n+Math.max(0,c.debt),0);
 const snapshot={publication,clients,slots,months,financePeriods,templates:Array.isArray(r.templates)?r.templates.map(t=>({...t,revision:planVersion(t)})):[],summary:{receipts:months.at(-1).receipts,debt,activeDebt,archivedDebt:Math.max(0,debt-activeDebt),month,visits:months.at(-1).visits,aiRequests:quota?.profile?.count||0}};
 // A fresh owner-authorized read can omit the full snapshot if its content
 // and time-sensitive booking status are unchanged. Never cache on the server.
 return {...snapshot,revision:planVersion([snapshot,today,slots.filter(s=>s.at<=now).length]),now};
}
export async function coachDashboardRead(token,id,knownRevision,db=storage,now=Date.now()){
 const coach=await coachDashboard(token,id,db,now);
 if(typeof knownRevision==='string'&&knownRevision===coach.revision)return {unchanged:true,revision:coach.revision,now:coach.now};
 return {coach};
}
// Permission-checked thumbnails for the selected card and its immediate neighbours.
// The bot token, Telegram ID and file URL never reach the browser; only a bounded JPEG thumbnail is returned.
export async function coachClientPhoto(token,id,code,{db=storage,fetcher=fetch,send=telegram,now=Date.now(),checkOnly=false,versioned=false,knownRevision=null}={}){
 owner(id);
 const lookup=async()=>{
  if(typeof code!=='string'||!/^[a-f0-9]{16}$/.test(code))return null;
  // Read just the selected member from the registry snapshot; no cloning of
  // every client's plans, schedule and history on each photo authorization.
  const r=(await db.read(clubPath(token)))?.profile,m=r?.version===1?r.members?.[code]:null;
  return m&&(m.manual||Number.isFinite(m.until)&&m.until>now)?m:null;
 };
 const result=(photo,revision)=>versioned?{photo,revision}:{photo};
 const selected=await lookup();
 if(cardPhotoActive(selected,now)){
  const ref=selected.cardPhoto.ref;
  if(checkOnly)return {revision:ref};
  if(versioned&&knownRevision===ref)return {revision:ref,unchanged:true};
  const row=await db.read(cardPhotoPath(token,code,ref)),latest=await lookup();
  if(!cardPhotoActive(latest,now)||latest.cardPhoto.ref!==ref)fail('Фото изменилось. Обнови карточку.',409);
  return result(validCardPhoto(row?.profile?.jpeg)?row.profile.jpeg:null,ref);
 }
 const member=m=>{
  if(!m||m.manual||!Number.isSafeInteger(m.id)||m.id<=0||m.coachPhotoOptIn!==true||createHmac('sha256',token).update('club-member/v1:'+m.id).digest('hex').slice(0,16)!==code)fail('Фото не разрешено.',403);
  return m;
 };
 const m=member(selected),limit=160000;
 if(checkOnly)return {revision:'telegram'};
 if(versioned&&knownRevision==='telegram')return {revision:'telegram',unchanged:true};
 let photo=null;
 try{
  const result=await send(token,'getUserProfilePhotos',{user_id:m.id,limit:1},fetcher);
  const sizes=Array.isArray(result?.photos?.[0])?result.photos[0]:[];
  const chosen=sizes.filter(x=>typeof x?.file_id==='string'&&x.file_id.length<=200&&Number.isFinite(x.width)&&Number.isFinite(x.height)&&x.width>0&&x.height>0&&Math.max(x.width,x.height)<=640&&(x.file_size===undefined||Number.isFinite(x.file_size)&&x.file_size<=limit)).sort((a,b)=>Math.min(320,b.width,b.height)-Math.min(320,a.width,a.height)||Math.max(a.width,a.height)-Math.max(b.width,b.height))[0];
  if(chosen){
   const file=await send(token,'getFile',{file_id:chosen.file_id},fetcher);
   if(typeof file?.file_path==='string'&&/^photos\/[a-zA-Z0-9_.-]+\.jpg$/i.test(file.file_path)&&!(file.file_size>limit)){
    const response=await fetcher('https://api.telegram.org/file/bot'+token+'/'+file.file_path,{signal:AbortSignal.timeout(8000),redirect:'error',cache:'no-store'});
    if(response.ok){const bytes=await boundedBody(response,limit);if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217)photo=bytes.toString('base64')}
   }
  }
 }catch{/* A missing/unavailable photo must not block the card. */}
 const latest=member(await lookup());if(latest.id!==m.id||cardPhotoActive(latest,now))fail('Фото изменилось. Обнови карточку.',409);
 return result(photo,'telegram');
}
// Separate opt-in: the existing weekly summary never implies access to weights.
function strengthMember(token,code,c){
 return !!(c&&!c.manual&&Number.isSafeInteger(c.id)&&c.id>0&&c.coachStrengthOptIn===true&&createHmac('sha256',token).update('club-member/v1:'+c.id).digest('hex').slice(0,16)===code);
}
function coachStrengthSessions(row,now){
 const sessions=row?.profile?.version===1&&Array.isArray(row.profile.sessions)?row.profile.sessions:[],today=dateKey(now);
 return sessions.filter(s=>typeof s?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s.date)&&s.date<=today&&Array.isArray(s.exercises)).sort((a,b)=>a.date.localeCompare(b.date)||(a.savedAt||0)-(b.savedAt||0)).slice(-60).map(s=>({
  date:s.date,exercises:s.exercises.filter(e=>typeof e?.name==='string'&&Array.isArray(e.sets)).map(e=>({name:e.name,sets:e.sets.filter(x=>Number.isFinite(x?.weight)&&x.weight>=0&&Number.isInteger(x.reps)&&x.reps>0).map(x=>({weight:x.weight,reps:x.reps}))}))
 }));
}
export async function coachStrengthProgress(token,id,code,db=storage,now=Date.now(),{versioned=false,knownRevision=null}={}){
 owner(id);
 const member=async()=>{
  const c=typeof code==='string'&&/^[a-f0-9]{16}$/.test(code)?normalize((await db.read(clubPath(token)))?.profile,now).members[code]:null;
  if(!strengthMember(token,code,c))fail('Клиент не разрешил просмотр рабочих весов.',403);
  return c;
 };
 const m=await member(),row=await db.read(journalPath(token,m.id));
 // Re-check the permission after reading the diary; do not cache shared data.
 if((await member()).id!==m.id)fail('Карточка недоступна.',403);
 const visible=coachStrengthSessions(row,now);
 if(!versioned)return {sessions:visible};
 const revision=planVersion([code,visible]);
 return knownRevision===revision?{unchanged:true,revision}:{sessions:visible,revision};
}

// Separate permissions for detailed HYROX, measurements and progress photos.
// Never infer them from a Telegram avatar, strength or weekly-summary consent.
export async function coachAthleteProgress(token,id,body,db=storage,now=Date.now()){
 owner(id);const {code,mode}=body;
 if(typeof code!=='string'||!/^[a-f0-9]{16}$/.test(code)||!['attendance','hyrox','body','photo'].includes(mode))fail('Выбери клиента и раздел.');
 const read=async(store=db)=>{const r=normalize((await store.read(clubPath(token)))?.profile,now),m=r.members[code];if(!m)fail('Карточка недоступна.',409);return {r,m}};
 const initial=mode==='attendance'&&typeof db.readMany==='function'?await readSnapshot(db,[clubPath(token),financePath(token)]):db;
 const [{r,m},ledger]=await Promise.all([read(initial),mode==='attendance'?loadFinance(token,initial):null]),today=dateKey(now);
 if(mode==='attendance'){
  const events=ledger.events.filter(e=>e.code===code),visits=activeVisits(ledger.events).filter(e=>e.code===code&&validDay(e.date)&&e.date<=today).map(e=>({date:e.date}));
  const slots=r.slots.filter(s=>s.booked===code&&s.at<=now).map(s=>{const v=slotVisitState(events,s.id,code);return {date:dateKey(s.at),state:(v.known?!!v.active:s.attended)?'attended':s.missed?'missed':'pending'}});
  await read();return {visits,slots,slotHistoryFrom:shiftDay(today,-29)};
 }
 const flag={hyrox:'coachHyroxOptIn',body:'coachBodyOptIn',photo:'coachProgressPhotoOptIn'}[mode];
 const authorized=x=>!x.manual&&Number.isSafeInteger(x.id)&&x.id>0&&createHmac('sha256',token).update('club-member/v1:'+x.id).digest('hex').slice(0,16)===code&&x[flag]===true&&(mode!=='photo'||x.coachBodyOptIn===true);
 if(!authorized(m))fail('Клиент не разрешил просмотр этого раздела.',403);
 if(mode==='hyrox'){
  const entries=(m.hyrox||[]).slice(-60).filter(e=>validDay(e.date)&&e.date<=today&&Number.isInteger(e.seconds)&&e.seconds>0&&e.seconds<=36000);
  const results=entries.filter(e=>Object.hasOwn(benchmarks,e.benchmark)&&(!benchmarks[e.benchmark].weighted||Number.isFinite(e.load))&&(!benchmarks[e.benchmark].format||Object.hasOwn(formats,e.format))).map(e=>({date:e.date,key:[e.benchmark,e.load??'',e.format??''].join(':'),name:benchmarks[e.benchmark].label+(e.load!=null?' · '+e.load+' кг':'')+(e.format?' · '+formats[e.format]:''),seconds:e.seconds}));
  const latest=(await read()).m;if(latest.id!==m.id||!authorized(latest))fail('Доступ закрыт.',403);
  // Only results belonging to the currently assigned HYROX plan can verify
  // a particular day; a benchmark or WOD on the same day is not proof.
  const planResults=entries.filter(e=>e.benchmark==='plan'&&typeof latest.hyroxPlan?.id==='string'&&e.planId===latest.hyroxPlan.id&&Number.isInteger(e.dayIndex)&&latest.hyroxPlan.days?.[e.dayIndex]?.title===e.title&&['complete','partial'].includes(e.completion)).map(e=>({date:e.date,day:e.dayIndex,completion:e.completion,seconds:e.seconds}));
  return {results,planResults,planId:latest.hyroxPlan?.id??null,completedDates:[...new Set(entries.filter(e=>e.completion==='complete'||Object.hasOwn(benchmarks,e.benchmark)).map(e=>e.date))]};
 }
 const p=(await personalAction(token,m.id,'personal_dashboard',{}, {db,now})).personal;
 if(!p.adult)fail('Раздел доступен только взрослым.',403);
 let out;
 if(mode==='photo'){
  if(typeof body.photoId!=='string'||!p.photos.some(x=>x.id===body.photoId))fail('Фото недоступно.',404);
  out=await personalAction(token,m.id,'photo_get',{id:body.photoId},{db,now});
 }else{
  out={measurements:p.measurements.filter(x=>validDay(x.date)&&x.date<=today).map(x=>({date:x.date,...Object.fromEntries(['weight','waist','chest','hips'].filter(k=>Number.isFinite(x[k])&&x[k]>0).map(k=>[k,x[k]]))})),photos:[]};
  // The measurement grant is not permission to access progress photographs.
  if(m.coachProgressPhotoOptIn===true)out.photos=p.photos.map(x=>({date:x.date,id:x.id}));
 }
 const latest=(await read()).m;if(latest.id!==m.id||!authorized(latest))fail('Доступ закрыт.',403);
 if(mode==='body'&&latest.coachProgressPhotoOptIn!==true)out.photos=[];
 return out;
}
// Report is generated on demand: no automatic message, saved report or extra consent.
const shiftDate=(key,n)=>new Date(Date.parse(key+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
export function coachReportRange(now,period){
 const today=dateKey(now),monday=shiftDate(today,-(new Date(today+'T00:00:00Z').getUTCDay()+6)%7);
 const start=period==='previous'?shiftDate(monday,-7):monday;
 return {start,end:shiftDate(start,6),today};
}
export function weeklyStrengthReport(sessions,{start,end,today}){
 const inRange=date=>date>=start&&date<=end&&date<=today;
 let count=0,sets=0,reps=0,volume=0;
 const moves=new Map();
 for(const session of sessions){
  if(!session?.date||session.date>today||!Array.isArray(session.exercises))continue;
  const included=inRange(session.date);
  if(included)count++;
  for(const exercise of session.exercises){
   const label=exercise.name?.trim();if(!label||!Array.isArray(exercise.sets))continue;
   const valid=exercise.sets.filter(x=>Number.isFinite(x?.weight)&&x.weight>=0&&Number.isInteger(x.reps)&&x.reps>0);
   if(included){sets+=valid.length;for(const x of valid){reps+=x.reps;volume+=x.weight*x.reps}}
   const best=Math.max(0,...valid.map(x=>x.weight));
   if(!best||session.date>end)continue;
   // Only the same recorded name (case/ё insensitive), without guessing aliases.
   const key=label.toLocaleLowerCase('ru').replace(/ё/g,'е');
   const m=moves.get(key)||{name:label,previous:null,best:null};
   if(included)m.best=Math.max(m.best||0,best);
   else if(session.date<start)m.previous=Math.max(m.previous||0,best);
   moves.set(key,m);
  }
 }
 const compared=[...moves.values()].filter(x=>x.previous!==null&&x.best!==null).map(x=>({...x,delta:Math.round((x.best-x.previous)*100)/100}));
 compared.sort((a,b)=>b.delta-a.delta||a.name.localeCompare(b.name,'ru'));
 return {count,sets,reps,volume:Math.round(volume*100)/100,records:compared.filter(x=>x.delta>0).length,compared:compared.length,changes:compared.slice(0,6)};
}
export async function coachWeeklyReport(token,id,code,period='current',db=storage,now=Date.now(),{delivery=false}={}){
 return (await coachWeekReports(token,id,code,[period],db,now,{delivery}))[0];
}
// Compute both weeks from the same authorized snapshot. All permission checks
// before and after the private diary read still use the original live store.
async function coachWeekReports(token,id,code,periods,db,now,{delivery=false}={}){
 owner(id);
 if(periods.some(p=>!['current','previous'].includes(p))||typeof code!=='string'||!/^[a-f0-9]{16}$/.test(code))fail('Выбери клиента и неделю.');
 const readClub=async()=>normalize((await db.read(clubPath(token)))?.profile,now);
 const initial=typeof db.readMany==='function'?await readSnapshot(db,[clubPath(token),financePath(token)]):db;
 const [r,ledger]=await Promise.all([initial.read(clubPath(token)).then(row=>normalize(row?.profile,now)),loadFinance(token,initial)]);
 const member=r.members[code];if(!member)fail('Карточка недоступна.',409);
 let strengthRow=null,strengthAllowed=false;
 if(strengthMember(token,code,member)){
  // The report itself has a final live consent check. Reuse that check
  // rather than reading the registry a second time inside a nested report.
  const before=(await readClub()).members[code];
  if(before?.id===member.id&&strengthMember(token,code,before)){
   strengthRow=await db.read(journalPath(token,before.id));strengthAllowed=true;
  }
 }
 // Always recheck against live permissions, not the initial batched snapshot.
 const latest=(await readClub()).members[code];if(!latest||latest.id!==member.id||!!latest.manual!==!!member.manual)fail('Карточка недоступна.',409);
 const strengthSessions=strengthAllowed&&strengthMember(token,code,latest)?coachStrengthSessions(strengthRow,now):null;
 const visits=activeVisits(ledger.events).filter(e=>e.code===code),clientEvents=ledger.events.filter(e=>e.code===code),slots=r.slots.filter(s=>s.booked===code);
 return periods.map(period=>{
  const range=coachReportRange(now,period),{start,end,today}=range,within=key=>key>=start&&key<=end;
  const booking={booked:0,attended:0,missed:0,pending:0,upcoming:0};
  for(const s of slots){
   if(!within(dateKey(s.at)))continue;
   booking.booked++;
   if(s.at>now)booking.upcoming++;
   else if((v=>v.known?!!v.active:s.attended)(slotVisitState(clientEvents,s.id,code)))booking.attended++;
   else if(s.missed===true)booking.missed++;
   else booking.pending++;
  }
  const strength=strengthSessions?weeklyStrengthReport(strengthSessions,range):null;
  const snap=!latest.manual&&latest.coachProgressOptIn===true&&latest.coachProgressSnapshot?.week===start?latest.coachProgressSnapshot:null;
  const activity=snap?{week:snap.week,strength:snap.strength,hyrox:snap.hyrox,at:snap.at}:null;
  return {start,end,today,visits:visits.filter(e=>within(e.date)&&e.date<=today).length,booking,activity,strength,...(delivery?{delivery:reportDeliveryTotals(latest,range,strengthSessions,now)}:{})};
 });
}
// Conservative plan/fact for the outgoing report. Match identical recorded
// exercise names (case/ё insensitive); never infer completion from a booking.
function reportDeliveryTotals(m,{start,end,today},sessions,now){
 const entries=weekCatalog(m,now).find(w=>w.start===start)?.entries||[],runs=runningWorkouts(m).filter(w=>w.date>=start&&w.date<=end&&w.type!=='rest');
 const plan={total:0,done:0,unknown:0},nameKey=n=>n.trim().toLocaleLowerCase('ru').replace(/ё/g,'е');
 for(const [i,e] of entries.entries()){
  if(!e||!['strength','hyrox'].includes(e.kind))continue;
  plan.total++;const date=shiftDay(start,i);if(date>today)continue;
  if(e.available===false){plan.unknown++;continue}
  if(e.kind==='strength'){
   if(!sessions){plan.unknown++;continue}
   const days=Array.isArray(m.trainingPlan?.days)?m.trainingPlan.days:[m.trainingPlan],day=days[e.day],required=new Map();
   if(!day?.exercises?.length||day.exercises.some(x=>typeof x.name!=='string'||!Number.isInteger(x.sets)||x.sets<1)){plan.unknown++;continue}
   for(const x of day.exercises){const k=nameKey(x.name);required.set(k,(required.get(k)||0)+x.sets)}
   if(sessions.filter(x=>x.date===date).some(x=>{
    const actual=new Map();for(const a of x.exercises){const k=nameKey(a.name);actual.set(k,(actual.get(k)||0)+a.sets.length)}
    return [...required].every(([k,n])=>(actual.get(k)||0)>=n);
   }))plan.done++;
  }else{
   if(m.coachHyroxOptIn!==true){plan.unknown++;continue}
   if((m.hyrox||[]).slice(-60).some(x=>x.date===date&&x.benchmark==='plan'&&x.planId===m.hyroxPlan?.id&&x.dayIndex===e.day&&x.title===e.title&&x.completion==='complete'&&Number.isInteger(x.seconds)&&x.seconds>0&&x.seconds<=36000))plan.done++;
  }
 }
 let km=0,count=0;
 for(const w of runs){plan.total++;if(w.date<=today&&w.result){km+=w.result.km;count++;if(w.km?w.result.km>=w.km:w.minutes?w.result.minutes>=w.minutes:true)plan.done++}}
 return {plan,running:{km:Math.round(km*100)/100,count},hyroxShared:!m.manual&&m.coachHyroxOptIn===true};
}
function reportMessage(report,comment){
 const fmt=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2}),date=d=>d.split('-').reverse().join('.'),p=report.delivery.plan,r=report.delivery.running;
 const lines=['GSPORT. FITNESS CLUB','Персональный отчёт за неделю',date(report.start)+' — '+date(report.end),''];
 if(p.total){lines.push('Подтверждено по плану: '+p.done+' из '+p.total+' ('+(p.unknown?'не менее ':'')+Math.floor(p.done/p.total*100)+'%)');if(p.unknown)lines.push('Без проверки: '+p.unknown);lines.push('Силовые — совпадение названий и подходов; отсутствие записи не равно пропуску.')}
 else lines.push('Недельный план не назначен.');
 if(report.strength){const st=report.strength;lines.push('Силовые тренировки: '+st.count,'Новые максимумы: '+st.records)}
 if(r.count)lines.push('Бег: '+fmt(r.km)+' км · '+r.count+' записей');
 if(report.activity)lines.push('Сводка активности: силовые '+report.activity.strength+' дн., HYROX '+report.activity.hyrox+' дн.');
 lines.push('Посещения по учёту: '+report.visits);
 if(report.strength?.changes?.length){lines.push('','Рабочие веса (лучший до недели → лучший за неделю):');for(const x of report.strength.changes.slice(0,6))lines.push(x.name+': '+fmt(x.previous)+' → '+fmt(x.best)+' кг ('+(x.delta>0?'+':'')+fmt(x.delta)+' кг)')}
 if(comment)lines.push('','Комментарий тренера:',comment);
 return lines.join('\n');
}
// A preview is bound to the exact client and text, including the comment.
// A conditional claim before Telegram send prevents duplicate delivery across
// retries or tabs. Only a digest and delivery status are retained, not the text.
export async function coachReportMessage(token,id,body,{db=storage,send=telegram,now=Date.now()}={}){
 owner(id);const {code,period,mode}=body;
 if(!['preview','send'].includes(mode)||!['current','previous'].includes(period)||typeof code!=='string'||!/^[a-f0-9]{16}$/.test(code))fail('Выбери клиента и неделю.');
 if(typeof body.comment!=='string'||body.comment.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(body.comment))fail('Комментарий — до 500 символов.');
 const comment=body.comment.trim(),readMember=async()=>{
  const m=normalize((await db.read(clubPath(token)))?.profile,now).members[code];
  if(!m||m.manual||!Number.isSafeInteger(m.id)||m.id<=0||createHmac('sha256',token).update('club-member/v1:'+m.id).digest('hex').slice(0,16)!==code)fail('Клиент не подключён к Telegram.',403);
  return m;
 };
 const before=await readMember();
 const digest=text=>createHmac('sha256',token).update('coach-report-message/v1:'+code+':'+text).digest('hex');
 const path=revision=>'coach-report-delivery/v1/'+digest('lock:'+revision)+'.json';
 const status=old=>old?.profile?.state==='sent'?{status:'sent',message:'Отчёт уже отправлен.'}:{status:'uncertain',message:'Подтверждения доставки нет. Повторная отправка заблокирована; проверь личный чат клиента.'};
 let key,old;
 if(mode==='send'){
  if(body.confirm!==true||typeof body.revision!=='string'||!/^[a-f0-9]{64}$/.test(body.revision))fail('Сначала проверь и подтверди предпросмотр.');
  key=path(body.revision);old=await db.read(key);if(old&&old.profile?.state!=='rejected')return status(old);
 }
 const report=await coachWeeklyReport(token,id,code,period,db,now,{delivery:true}),text=reportMessage(report,comment),revision=digest(text);
 const latest=await readMember();
 const allowed=m=>m.id===before.id&&(!report.strength||m.coachStrengthOptIn===true)&&(!report.activity||m.coachProgressOptIn===true)&&(!report.delivery.hyroxShared||m.coachHyroxOptIn===true);
 if(!allowed(latest))fail('Доступ изменился. Подготовь отчёт заново.',409);
 if(mode==='preview')return {text,revision,report:{start:report.start,end:report.end,plan:report.delivery.plan,running:report.delivery.running,records:report.strength?.records??null,changes:report.strength?.changes||[],strength:report.strength?.count??null},recipient:label(latest,code)};
 if(revision!==body.revision)fail('Отчёт изменился. Подготовь новый предпросмотр.',409);
 try{await db.write(key,{state:'pending',at:now},old?.etag,90)}catch(e){const claimed=await db.read(key);if(claimed)return status(claimed);throw e}
 const setState=async state=>{try{const claimed=await db.read(key);if(claimed?.etag&&claimed.profile?.state==='pending')await db.write(key,{state,at:now},claimed.etag,90)}catch{}};
 try{
  const current=await readMember();if(!allowed(current))fail('Доступ изменился. Подготовь отчёт заново.',409);
 }catch(e){await setState('rejected');throw e}
 let delivered;
 try{delivered=await send(token,'sendMessage',{chat_id:latest.id,text,protect_content:true,link_preview_options:{is_disabled:true}})}
 catch(e){if(e.telegramRejected){await setState('rejected');fail('Telegram отклонил сообщение. Проверь связь с клиентом и повтори после подтверждения.',502)}return status(null)}
 if(!Number.isSafeInteger(delivered?.message_id))return status(null);
 await setState('sent');return {status:'sent',message:'Отчёт отправлен клиенту.'};
}
// Read-only analysis. A separate, revocable client opt-in is required for the model.
export async function coachInsights(token,id,body,{db=storage,now=Date.now(),auth=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN,quota=reserveAI,generate=generateCoachReview}={}){
 owner(id);
 const {code}=body;
 const read=async()=>{
  const m=typeof code==='string'&&/^[a-f0-9]{16}$/.test(code)?normalize((await db.read(clubPath(token)))?.profile,now).members[code]:null;
  if(!m)fail('Карточка недоступна.',409);
  return m;
 };
 const before=await read();
 const assertSame=m=>{if(m.id!==before.id||!!m.manual!==!!before.manual)fail('Карточка недоступна.',409)};
 if(body.ai===true&&(before.manual||before.coachAIOptIn!==true))fail('Клиент не разрешил анализ статистики ИИ.',403);
 if(body.ai===true&&body.confirm!==true)fail('Подтверди запрос ИИ.');
 const [current,previous]=await coachWeekReports(token,id,code,['current','previous'],db,now);
 const latest=await read();assertSame(latest);
 // Never retain diary/activity data after the corresponding permission was revoked.
 const scrub=m=>{
  for(const r of [current,previous]){
   if(m.manual||m.coachStrengthOptIn!==true)r.strength=null;
   if(m.manual||m.coachProgressOptIn!==true||m.coachProgressSnapshot?.week!==r.start||m.coachProgressSnapshot?.at!==r.activity?.at)r.activity=null;
  }
 };
 scrub(latest);
 let topics=reviewTopics(current,previous),priorities=null;
 if(body.ai===true){
  if(latest.manual||latest.coachAIOptIn!==true)fail('Клиент не разрешил анализ статистики ИИ.',403);
  if(!auth)fail('ИИ временно недоступен.',503);
  const key=programRequestKey(token,id,body.requestId);
  return withProgramGeneration(token,id,key,db,async()=>{
  if(!await quota(token,id,'program',db,new Date(now),{accessChecked:true}))fail('Общий лимит ИИ исчерпан или сервис временно недоступен.',429);
  const justBefore=await read();assertSame(justBefore);
  if(justBefore.coachAIOptIn!==true)fail('Разрешение ИИ отозвано.',403);
  scrub(justBefore);topics=reviewTopics(current,previous);
  const input=reviewInput(current,previous,topics);
  let value;
  try{value=await generate(input,auth,meteredGatewayFetch(fetch,{token,db,kind:'coach_insights'}))}catch{fail('ИИ временно недоступен. Статистика остаётся доступной.',503)}
  const after=await read();assertSame(after);
  if(after.coachAIOptIn!==true)fail('Разрешение ИИ отозвано.',403);
  scrub(after);
  if(JSON.stringify(reviewInput(current,previous,reviewTopics(current,previous)))!==JSON.stringify(input))fail('Доступ к данным изменился. Обнови карточку.',409);
  priorities=validateReview(value,topics);
  if(!priorities)fail('ИИ не вернул корректный анализ. Статистика остаётся доступной.',422);
  return {current,previous,topics,priorities,recovery:sharedRecovery(after,now),aiShared:true};
  });
 }
 return {current,previous,topics,priorities,recovery:sharedRecovery(latest,now),aiShared:!latest.manual&&latest.coachAIOptIn===true};
}
export async function coachRefineDay(token,id,body,{db=storage,auth=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN,quota=reserveAI,generate}={}){
 owner(id);
 const requestKey=programRequestKey(token,id,body.requestId);
 const r=normalize((await db.read(clubPath(token)))?.profile);
 const m=typeof body.code==='string'&&/^[a-f0-9]{16}$/.test(body.code)?r.members[body.code]:null;
 const p=m?.trainingPlan,version=planVersion(p);
 if(!p||body.expectedPlanVersion!==version)fail('План изменился. Обнови карточку клиента.',409);
 const plan=Array.isArray(p.days)?parseTrainingProgram(p.title,p.days):parseTrainingProgram(p.title,[p]);
 if(!Number.isInteger(body.day)||!plan.days[body.day])fail('Выбери тренировочный день.');
 parseAIProgramRequest({goal:body.goal,days:1,level:body.level,equipment:body.equipment,consent:body.consent,adult:body.adult});
 if(/@|\d{5,}/u.test(body.goal))fail('Не указывай персональные данные клиента.');
 if(body.withInsights===true&&(m.manual||m.coachAIOptIn!==true))fail('Клиент не разрешил анализ статистики ИИ.',403);
 if(!auth)fail('ИИ временно недоступен.',503);
 const snapshot=async()=>{
  const x=await coachInsights(token,id,{code:body.code},{db});
  if(!x.aiShared)fail('Клиент не разрешил анализ статистики ИИ.',403);
  return reviewInput(x.current,x.previous,x.topics);
 };
 return withProgramGeneration(token,id,requestKey,db,async()=>{
 const reportContext=body.withInsights===true?await snapshot():undefined;
 if(!await quota(token,id,'program',db,new Date(),{accessChecked:true}))fail('Общий лимит ИИ исчерпан или сервис временно недоступен.',429);
 const workout=await coachDaySuggestion(plan,body.day,body,{auth,generate,reportContext,fetcher:meteredGatewayFetch(fetch,{token,db,kind:'refine'})});
 if(reportContext){
  if(JSON.stringify(await snapshot())!==JSON.stringify(reportContext))fail('Данные или разрешения изменились. Повтори анализ.',409);
 }
 const current=normalize((await db.read(clubPath(token)))?.profile).members[body.code];
 if(!current||body.withInsights===true&&current.coachAIOptIn!==true||planVersion(current.trainingPlan)!==version)fail('План или разрешение изменились. Обнови карточку.',409);
 // This is a preview; not a write to the client plan or personal AI plan.
 return {workout,expectedPlanVersion:version};
 });
}
// Generic coach draft previews never write to the athlete or personal AI plan.
export async function coachTemplateAI(token,id,body,{db=storage,auth=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN,quota=reserveAI,generate=generateWeeklyProgram}={}){
 owner(id);const input=parseAIProgramRequest({goal:body.goal,days:body.mode==='refine'?1:body.days,level:body.level,equipment:body.equipment,consent:body.consent,adult:body.adult});
 if(/@|\d{5,}/u.test(input.goal))fail('Не указывай персональные данные.');
 const req=programRequestKey(token,id,body.requestId);
 let plan;if(body.mode==='refine'){plan=parseTrainingProgram(body.title,body.planDays);if(!Number.isInteger(body.day)||!plan.days[body.day])fail('Выбери день.')}
 else if(body.mode!=='create')fail('Неизвестное действие.');
 if(!auth)fail('ИИ временно недоступен.',503);
 return withProgramGeneration(token,id,req,db,async()=>{
  if(!await quota(token,id,'program',db,new Date(),{accessChecked:true}))fail('Общий лимит ИИ исчерпан.',429);
  const fetcher=meteredGatewayFetch(fetch,{token,db,kind:plan?'refine':'weekly'});
  if(plan)return {workout:await coachDaySuggestion(plan,body.day,body,{auth,generate,fetcher})};
  const result=validateAIProgram(await generate(input,auth,fetcher),input);
  return {plan:{title:'Программа тренера',days:result.days}};
 });
}
export async function coachWeekAI(token,id,body,{db=storage,auth=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN,quota=reserveAI,generate=async(input,auth,fetcher)=>{
 const r=await fetcher('https://ai-gateway.vercel.sh/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+auth,'content-type':'application/json'},body:JSON.stringify({model,messages:[{role:'system',content:'Распредели уже существующие тренировочные дни на семь дней. Не меняй упражнения, веса, объём. Используй только choices; fixed=true: только none (бег уже запланирован). Не повторяй силовые и HYROX дни, максимум 6 активных дней, минимум один rest. Предлагай разумное чередование; не увеличивай нагрузку автоматически. Ответ JSON {"days":["none",...]} длиной 7.'},{role:'user',content:JSON.stringify(input)}],response_format:{type:'json_object'},max_tokens:180,temperature:0}),signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('AI unavailable');const x=await r.json();return JSON.parse(x.choices?.[0]?.message?.content);
}}={}){
 owner(id);if(body.confirm!==true)fail('Подтверди запрос ИИ.');
 const read=async()=>{const m=typeof body.code==='string'&&/^[a-f0-9]{16}$/.test(body.code)?normalize((await db.read(clubPath(token)))?.profile).members[body.code]:null;if(!m)fail('Карточка недоступна.',409);return m};
 const m=await read(),version=planVersion([m.trainingPlan,m.hyroxPlan,runningWorkouts(m),m.coachWeeks]),input=(()=>{try{return weekAIChoices(m,body.start,body.days)}catch(e){fail(e.message)}})();
 if(!input.strength&&!input.hyrox)fail('Сначала назначь силовые или HYROX-дни.');
 if(input.fixed.filter(Boolean).length>=6)fail('На неделе уже много беговых дней. Отредактируй вручную.');
 if(!auth)fail('ИИ временно недоступен.',503);
 const key=programRequestKey(token,id,body.requestId);
 return withProgramGeneration(token,id,key,db,async()=>{
  if(!await quota(token,id,'program',db,new Date(),{accessChecked:true}))fail('Общий лимит ИИ исчерпан.',429);
  let value;try{value=await generate(input,auth,meteredGatewayFetch(fetch,{token,db,kind:'coach_week'}))}catch{fail('ИИ временно недоступен.',503)}
  const latest=await read();if(planVersion([latest.trainingPlan,latest.hyroxPlan,runningWorkouts(latest),latest.coachWeeks])!==version)fail('План изменился. Обнови карточку.',409);
  const days=validateWeekAI(value,input);if(!days)fail('ИИ не предложил корректный вариант. Составь неделю вручную.',422);return {days};
 });
}
export async function coachAction(token,id,body,{db=storage,send=telegram}={}){
 owner(id);
 const action=body.op;
 if(!['contact','remove_client','new_client','card_photo_set','card_photo_clear','rename','program','training_plan','training_plan_clear','hyrox_plan','hyrox_plan_clear','run_workout_save','run_workout_delete','run_workout_result','run_workout_result_clear','slots_add','book','book_repeat','cancel_booking','move','delete_slot','attend','attend_undo','missed','missed_clear','manual_visit','pack','payment','void','receipt_edit','receipt_delete','tariff_set','tariff_clear','subscription_set','subscription_freeze','subscription_unfreeze','balance_adjust','backup','template_save','template_apply','template_delete','template_edit','template_write','template_apply_many','copy_plan','plan_review','week_plan_save'].includes(action))fail('Неизвестное действие.');
 if(body.confirm!==true)fail('Подтверди действие.');
 const now=Date.now(),path=clubPath(token);
 if(action==='backup'){const b=await backupBusiness(token,{db});return {message:b.status==='empty'?'Пока нет данных для копии.':'Резервная копия проверена: '+b.day+' (Сахалин).',coach:await coachDashboard(token,id,db)}}
 const row=await db.read(path),r=normalize(row?.profile,now),client=typeof body.code==='string'&&/^[a-f0-9]{16}$/.test(body.code)?r.members[body.code]:null;
 const needClient=()=>{if(!client)fail('Карточка недоступна.',409);return client};
 const nonce=()=>{if(typeof body.nonce!=='string'||!/^[a-f0-9-]{16,64}$/i.test(body.nonce))fail('Обнови форму.');return body.nonce};
 const save=async()=>{r.updated=Date.now();await db.write(path,r,row?.etag,TTL)};
 const reviewed=(m,kind)=>{m.planReviewed={...m.planReviewed,[kind]:dateKey(now)}};
 const forgetReview=(m,kind)=>{if(m.planReviewed)delete m.planReviewed[kind]};
 const notify=async(m,text)=>{if(m&&!m.manual&&Number.isSafeInteger(m.id)&&m.id>0)try{await send(token,'sendMessage',{chat_id:m.id,text,protect_content:true})}catch{}};
 const getSlot=id=>r.slots.find(s=>s.id===id);
 const future=s=>s&&s.at>now;
 let message='Сохранено.';
 if(action==='contact'){
  const m=needClient();
  if(m.manual||!Number.isSafeInteger(m.id)||m.id<=0)fail('Нет подключения к Telegram.');
  if(!validProgram(body.text)||body.text.length>500)fail('Введите сообщение до 500 символов.');
  const coach=await coachDashboard(token,id,db);
  try{await send(token,'sendMessage',{chat_id:m.id,text:'От тренера Gsport Fitness\n'+body.text.trim(),protect_content:true})}
  catch{fail('Доставка не подтверждена. Проверьте связь с клиентом.',502)}
  return {message:'Сообщение отправлено.',coach};
 }
 if(action==='card_photo_set'||action==='card_photo_clear'){
  const m=needClient(),previous=m.cardPhoto?.ref;
  if(action==='card_photo_set'){
   if(body.photoConsent!==true||!validCardPhoto(body.photo))fail('Нужна согласованная фотография JPEG.');
   const ref=randomUUID(),until=now+cardPhotoDays*DAY;
   // Unique version: a late request can neither overwrite nor delete another photo.
   await db.write(cardPhotoPath(token,body.code,ref),{jpeg:body.photo},undefined,cardPhotoDays);
   m.cardPhoto={ref,until};await save();
   message='Фото сохранено.';
  }else{delete m.cardPhoto;await save();message='Фото удалено.'}
  await discardCardPhoto(token,body.code,previous,db);
 }else if(action==='remove_client'){
  const m=needClient(),code=body.code;
  // The owner role is independent of club membership.
  if(body.expectedName!==label(m,code))fail('Имя изменилось. Обнови кабинет.',409);
  delete r.members[code];
  delete r.notified[code];
  if(r.coachState?.target===code)r.coachState=null;
  for(const slot of r.slots)if(slot.booked===code){
   slot.booked=null;slot.attended=false;delete slot.missed;delete slot.reminders;
  }
  await save();await discardCardPhoto(token,code,m.cardPhoto?.ref,db);
  message='Карточка удалена. Финансовый учёт сохранён.';
 }else if(action==='new_client'){
  if(!validName(body.name))fail('Укажи короткое согласованное имя или псевдоним без контактов.');
  const code=createHmac('sha256',token).update('mini-manual-client/v1:'+nonce()).digest('hex').slice(0,16),name=body.name.trim();
  if(r.members[code]){if(r.members[code].label!==name)fail('Эта заявка уже использована. Обнови форму.',409);message='Карточка уже создана.'}
  else{if(Object.keys(r.members).length>=100)fail('Достигнут лимит 100 карточек.');
   if(Object.values(r.members).some(m=>m.label?.toLowerCase()===name.toLowerCase()))fail('Карточка с таким именем уже есть. Проверь список или уточни псевдоним.',409);
   r.members[code]={manual:true,id:null,label:name,until:now+TTL*DAY,share:false,remind:false,bookingRemind:false,challenge:false,recovery:[],hyrox:[],marks:[],program:null,state:null};
   await save();message='Клиент добавлен.'}
 }else if(['subscription_set','subscription_freeze','subscription_unfreeze'].includes(action)){
  const m=needClient(),cfg=m.coachSubscription||{},today=dateKey(now);
  if(body.expectedVersion!==planVersion(cfg))fail('Абонемент изменился. Обнови карточку.',409);
  const acc=account(await loadFinance(token,db),body.code);
  if(![...receiptStates(acc.events).values()].some(e=>e.event.kind==='pack'&&!e.voided)&&acc.units<=0)fail('Сначала добавь абонемент.');
  if(action==='subscription_set'){
   if(cfg.freezeUntil>=today)fail('Сначала завершите заморозку.',409);
   if(body.expires!==''&&(!validDay(body.expires)||body.expires>shiftDay(today,730)))fail('Проверь срок действия.');
   m.coachSubscription={...cfg,expires:body.expires||null};
  }else if(action==='subscription_freeze'){
   const days=Number(body.days);
   if(!Number.isInteger(days)||days<1||days>90||acc.units<=0||cfg.freezeUntil>=today||cfg.expires&&cfg.expires<today)fail('Заморозка доступна для действующего абонемента на 1–90 дней.');
   m.coachSubscription={...cfg,freezeUntil:shiftDay(today,days-1),expires:cfg.expires?shiftDay(cfg.expires,days):null};
  }else{
   if(!cfg.freezeUntil||cfg.freezeUntil<today)fail('Абонемент не заморожен.',409);
   const unused=Math.round((Date.parse(cfg.freezeUntil)-Date.parse(today))/DAY)+1;
   m.coachSubscription={...cfg,freezeUntil:null,expires:cfg.expires?shiftDay(cfg.expires,-unused):null};
  }
  await save();message='Срок и статус сохранены. Оплаты и остаток не изменены.';
 }else if(action==='tariff_set'||action==='tariff_clear'){
  const m=needClient();
  if(action==='tariff_set'){
   const parsed=parsePackage([body.units,body.price,'0'].join(' '));
   if(!parsed)fail('Укажи количество занятий и стоимость тарифа.');
   m.coachTariff={units:parsed.units,price:parsed.price};message='Индивидуальный тариф сохранён. Финансовых записей нет.';
  }else{delete m.coachTariff;message='Индивидуальный тариф удалён.'}
  await save();
 }else if(action==='rename'||action==='program'){
  const m=needClient();
  if(action==='rename'){if(!validName(body.name))fail('Укажи короткое имя или псевдоним без контактов.');m.label=body.name.trim();await save();message='Имя обновлено.'}
  else{if(!validProgram(body.program))fail('Введи программу до 1800 символов без медицинских данных.');const value=body.program.trim();if(m.program!==value){m.program=value;await save();await notify(m,'Тренер назначил или обновил твою программу. Открой Gsport Fitness → Профиль.')}message='Программа сохранена.'}
 }else if(['template_save','template_apply','template_delete','template_edit','template_write','template_apply_many','copy_plan'].includes(action)){
  const templates=Array.isArray(r.templates)?r.templates:[];r.templates=templates;
  const kind=body.kind;if(!['strength','hyrox','running'].includes(kind)||kind==='running'&&action==='copy_plan')fail('Выбери направление.');
  const prop=kind==='strength'?'trainingPlan':'hyroxPlan';
  const validated=p=>kind==='strength'?(Array.isArray(p?.days)?parseTrainingProgram(p.title,p.days):parseTrainingPlan(p?.title,p?.exercises)):parseHyroxPlan(p?.title,p?.days);
  const t=templates.find(t=>t.id===body.templateId&&t.kind===kind);
  if((['template_edit','template_apply_many'].includes(action)||action==='template_write'&&body.templateId!==undefined)&&(!t||body.revision!==planVersion(t)))fail('Шаблон изменился. Обнови библиотеку.',409);
  if(action==='template_write'){
   if(!validName(body.name))fail('Укажи название шаблона.');
   if(!t&&templates.length>=20)fail('До 20 шаблонов.');
   let plan;if(kind==='running'){
    if(!Array.isArray(body.workouts)||body.workouts.length<1||body.workouts.length>7)fail('Укажи 1–7 тренировочных дней.');
    const seen=new Set(),workouts=body.workouts.map(x=>{
     if(!Number.isInteger(x?.offset)||x.offset<0||x.offset>6||seen.has(x.offset))fail('Проверь дни недели.');seen.add(x.offset);
     const p=parseRunningWorkout({...x,date:shiftDay(dateKey(now),x.offset)},now);if(!p)fail('Проверь параметры бега.');
     const {date,...rest}=p;return {...rest,offset:x.offset};
    });plan={workouts:workouts.sort((a,b)=>a.offset-b.offset)};
   }else plan=kind==='strength'?parseTrainingProgram(body.title,body.days):parseHyroxPlan(body.title,body.days);
   const next={id:t?.id??randomUUID(),kind,name:body.name.trim(),plan};
   r.templates=t?templates.map(x=>x===t?next:x):[...templates,next];await save();message='Шаблон сохранён. Назначенные программы не изменены.';
  }else if(action==='template_delete'){r.templates=templates.filter(t=>t.id!==body.templateId||t.kind!==kind);await save();message='Шаблон удалён.'}
  else if(action==='template_save'||action==='template_edit'){
   if(!validName(body.name))fail('Укажи название шаблона.');
   if(action==='template_save'&&templates.length>=20)fail('До 20 шаблонов.');
   let plan=t?.plan;
   if(action==='template_save'||body.code){
    const m=needClient();
    if(kind==='running'){
     if(!validDay(body.startDate))fail('Укажи начало недели.');
     const end=shiftDay(body.startDate,6),workouts=runningWorkouts(m).filter(x=>x.date>=body.startDate&&x.date<=end).map(({date,result,...x})=>({...x,offset:Math.round((Date.parse(date)-Date.parse(body.startDate))/DAY)}));
     if(!workouts.length)fail('В выбранной неделе нет беговых планов.');
     plan={workouts};
    }else{if(!m[prop])fail('У клиента нет плана.');plan=validated(m[prop])}
   }
   const next={id:t?.id??randomUUID(),kind,name:body.name.trim(),plan};
   r.templates=action==='template_edit'?templates.map(x=>x===t?next:x):[...templates,next];await save();message='Шаблон сохранён.';
  }else{
   const batch=action==='template_apply_many';
   const targets=batch?body.targets:[{code:body.code,expectedPlanVersion:body.expectedPlanVersion,expectedPlanId:body.expectedPlanId,expectedVersion:body.expectedVersion}];
   if(!Array.isArray(targets)||targets.length<1||targets.length>20||targets.some(x=>!x||typeof x.code!=='string'||!/^[a-f0-9]{16}$/.test(x.code))||new Set(targets.map(x=>x.code)).size!==targets.length)fail('Выбери от 1 до 20 разных клиентов.');
   let source;
   if(action==='copy_plan'){const from=typeof body.source==='string'&&/^[a-f0-9]{16}$/.test(body.source)?r.members[body.source]:null;source=from?.[prop]}
   else {if(body.revision!==undefined&&(!t||body.revision!==planVersion(t)))fail('Шаблон изменился. Обнови библиотеку.',409);source=t?.plan}
   if(!source)fail('Исходный план недоступен.',409);
   // Validate all targets before writing the registry once.
   const changes=targets.map(target=>{
    const m=r.members[target.code];if(!m)fail('Карточка недоступна.',409);
    if(kind==='running'){
     const runs=runningWorkouts(m);if(target.expectedVersion!==planVersion(runs))fail('Беговой план изменился. Обнови кабинет.',409);
     if(!validDay(body.startDate)||!Array.isArray(source.workouts)||!source.workouts.length||source.workouts.length>7)fail('Выбери дату начала.');
     const added=source.workouts.map(x=>Number.isInteger(x.offset)&&x.offset>=0&&x.offset<7?parseRunningWorkout({...x,date:shiftDay(body.startDate,x.offset)},now):null);
     if(added.some(x=>!x)||new Set(added.map(x=>x.date)).size!==added.length)fail('Проверь даты бегового плана.');
     if(runs.length+added.length>MAX_RUNNING_WORKOUTS||added.some(x=>runs.some(y=>y.date===x.date)))fail('У клиента «'+label(m,target.code)+'» уже есть тренировка на эти даты или достигнут лимит. Ничего не назначено.',409);
     return {m,plan:[...runs,...added].sort((a,b)=>a.date.localeCompare(b.date))};
    }
    if(kind==='strength'&&(batch||target.expectedPlanVersion!==undefined)&&target.expectedPlanVersion!==planVersion(m.trainingPlan)||kind==='hyrox'&&(batch||target.expectedPlanId!==undefined)&&target.expectedPlanId!==(m.hyroxPlan?.id??null))fail('План изменился. Обнови карточку клиента.',409);
    const plan=validated(source);
    if(body.clearWeights===true||batch){if(kind==='strength')for(const d of plan.days||[plan])for(const x of d.exercises)x.weight=null;else for(const d of plan.days)for(const x of d.blocks)x.load=null;}
    return {m,plan};
   });
   for(const {m,plan} of changes){if(kind==='running')m.runWorkouts=plan;else{m[prop]=kind==='hyrox'?{...plan,id:randomUUID()}:plan;reviewed(m,kind)}}
   await save();await Promise.all(changes.map(({m})=>notify(m,'Тренер назначил новую программу '+({hyrox:'HYROX',strength:'силовых тренировок',running:'бега'}[kind])+'. Открой Gsport Fitness.')));message=batch?'Назначено клиентам: '+changes.length+'.':'Программа назначена.';
  }
 }else if(action==='week_plan_save'){
  const m=needClient();let next;try{next=prepareWeek(m,body,now)}catch(e){fail(e.message,e.status||400)}
  m.coachWeeks=next.weeks;m.runWorkouts=next.runs;await save();message='Недельный план назначен.';
 }else if(action==='plan_review'){
  const m=needClient(),kind=body.kind;
  if(!['strength','hyrox'].includes(kind))fail('Выбери направление.');
  if(kind==='strength'?(!m.trainingPlan||body.expectedPlanVersion!==planVersion(m.trainingPlan)):(!m.hyroxPlan||body.expectedPlanId!==(m.hyroxPlan.id??null)))fail('План изменился или недоступен. Обнови карточку.',409);
  reviewed(m,kind);await save();message='Дата проверки обновлена. Программа не изменена.';
 }else if(action==='training_plan'||action==='training_plan_clear'){
  const m=needClient();
  if(action==='training_plan_clear'){delete m.trainingPlan;forgetReview(m,'strength');await save();message='План удалён.'}
  else{if(Object.hasOwn(body,'expectedPlanVersion')&&body.expectedPlanVersion!==planVersion(m.trainingPlan))fail('План изменился. Обнови карточку клиента.',409);m.trainingPlan=Object.hasOwn(body,'days')?parseTrainingProgram(body.title,body.days):parseTrainingPlan(body.title,body.exercises);reviewed(m,'strength');await save();const count=m.trainingPlan.days?.length||1;await notify(m,'Тренер назначил программу: '+count+' трен. дн. Открой Gsport Fitness → Тренировки → Дневник и выбери день.');message='Программа назначена. Дней: '+count+'.'}
 }else if(action==='hyrox_plan'||action==='hyrox_plan_clear'){
  const m=needClient();
  if(action==='hyrox_plan_clear'){delete m.hyroxPlan;forgetReview(m,'hyrox');await save();message='План HYROX удалён.'}
  else{if(Object.hasOwn(body,'expectedPlanId')&&body.expectedPlanId!==(m.hyroxPlan?.id??null))fail('План HYROX изменился. Обнови карточку.',409);m.hyroxPlan={...parseHyroxPlan(body.title,body.days),id:randomUUID()};reviewed(m,'hyrox');await save();await notify(m,'Тренер назначил программу HYROX. Открой Gsport Fitness → HYROX → Мой план.');message='План HYROX назначен. Дней: '+m.hyroxPlan.days.length+'.'}
 }else if(['run_workout_save','run_workout_delete','run_workout_result','run_workout_result_clear'].includes(action)){
  const m=needClient(),runs=runningWorkouts(m);
  if(body.expectedVersion!==planVersion(runs))fail('Беговой план изменился. Обнови карточку.',409);
  const previous=runs.find(x=>x.date===body.originalDate);
  if(action==='run_workout_save'){
   const next=parseRunningWorkout(body,now);if(!next)fail('Проверь дату (±90 дней), дистанцию, время и описание. Для отдыха оставь спортивные параметры пустыми.');
   if(body.originalDate&&!previous)fail('Тренировка уже недоступна.',409);
   if(runs.some(x=>x.date===next.date&&x!==previous))fail('На эту дату уже есть беговая тренировка. Открой её для редактирования.',409);
   if(previous?.result&&(next.date!==previous.date||next.type==='rest'))fail('Сначала удали записанный результат, чтобы перенести тренировку или заменить её отдыхом.',409);
   if(!previous&&runs.length>=MAX_RUNNING_WORKOUTS)fail('До 40 беговых тренировок на клиента. Удали ненужную запись.',409);
   if(previous?.result)next.result=previous.result;
   m.runWorkouts=[...runs.filter(x=>x!==previous),next].sort((a,b)=>a.date.localeCompare(b.date));
   await save();message='Беговая тренировка сохранена.';
  }else{
   if(!previous)fail('Тренировка уже недоступна.',409);
   if(action==='run_workout_delete'){m.runWorkouts=runs.filter(x=>x!==previous);message='Беговая тренировка удалена.'}
   else if(action==='run_workout_result'){
    if(previous.type==='rest'||previous.date>dateKey(now))fail('Результат можно записать только за прошедшую или сегодняшнюю тренировку.');
    const result=parseRunningResult(body);if(!result)fail('Укажи фактическую дистанцию и время.');
    previous.result=result;m.runWorkouts=runs;message='Результат пробежки записан. Абонемент не изменён.';
   }else{delete previous.result;m.runWorkouts=runs;message='Результат удалён. Назначенная тренировка осталась.'}
   await save();
  }
 }else if(action==='slots_add'){
  const times=parseSlots(body.times,now);if(!times)fail('Введи даты и время по Сахалину в пределах 90 дней.');
  const added=times.filter(at=>!r.slots.some(x=>x.at===at));
  if(r.slots.length+added.length>200)fail('Достигнут лимит 200 занятий.');
  if(added.length){r.slots.push(...added.map(at=>({id:randomUUID().slice(0,12),at,booked:null,attended:false})));await save()}
  message='Добавлено занятий: '+added.length+'. Уже было: '+(times.length-added.length)+'.';
 }else if(action==='book'){
  const m=needClient(),s=getSlot(body.slot);if(!future(s)||s.booked&&s.booked!==body.code)fail('Время уже занято или недоступно.',409);
  if(!s.booked){s.booked=body.code;s.attended=false;delete s.reminders;m.until=now+TTL*DAY;await save();await notify(m,'Тренер записал тебя: '+slotTime(s))}
  message='Запись сохранена.';
 }else if(action==='book_repeat'){
  const m=needClient(),s=getSlot(body.slot),weeks=Number(body.weeks);
  if(!future(s)||s.booked&&s.booked!==body.code||!Number.isInteger(weeks)||weeks<2||weeks>12)fail('Выбери будущую запись и 2–12 недель.',409);
  const times=Array.from({length:weeks},(_,i)=>s.at+i*7*DAY);
  if(times.at(-1)>now+90*DAY)fail('Серия выходит за пределы 90 дней.');
  const targets=times.map(at=>r.slots.find(x=>x.at===at));
  if(targets.some(x=>x?.booked&&x.booked!==body.code))fail('Одно из времён занято. Серия не изменена.',409);
  if(r.slots.length+targets.filter(x=>!x).length>200)fail('Достигнут лимит 200 занятий.');
  let added=0;
  for(let i=0;i<times.length;i++){let x=targets[i];if(!x){x={id:randomUUID().slice(0,12),at:times[i],booked:null,attended:false};r.slots.push(x)}if(!x.booked){x.booked=body.code;x.attended=false;delete x.reminders;added++}}
  if(added){m.until=now+TTL*DAY;await save();await notify(m,'Тренер добавил еженедельные занятия: '+times.map(at=>slotTime({at})).join('; '))}
  message='Серия сохранена. Добавлено записей: '+added+'.';
 }else if(action==='cancel_booking'){
  const m=needClient(),s=getSlot(body.slot);
  if(!future(s)||s.booked!==body.code)fail('Запись изменилась или уже началась.',409);
  s.booked=null;s.attended=false;delete s.reminders;await save();await notify(m,'Тренер отменил тренировку: '+slotTime(s));message='Запись отменена. Время свободно.';
 }else if(action==='move'){
  const old=getSlot(body.slot),next=getSlot(body.next);
  if(!future(old)||!old.booked||!future(next)||next.booked||old===next)fail('Время недоступно. Обнови расписание.',409);
  if(old.booked!==body.code)fail('Запись изменилась. Обнови расписание.',409);
  const m=needClient();next.booked=old.booked;next.attended=false;delete next.reminders;old.booked=null;old.attended=false;delete old.reminders;await save();await notify(m,'Тренер перенёс тренировку: '+slotTime(old)+' → '+slotTime(next));message='Тренировка перенесена.';
 }else if(action==='delete_slot'){
  const s=getSlot(body.slot);if(!s)message='Слот уже удалён.';else{if(s.booked||!future(s))fail('Удалить можно только свободное будущее время.',409);r.slots=r.slots.filter(x=>x!==s);await save();message='Свободное время удалено.'}
 }else if(action==='missed'||action==='missed_clear'){
  const s=getSlot(body.slot);needClient();
  if(!s?.booked||s.at>now||s.booked!==body.code)fail('Пропуск можно отметить только для прошедшей записи этого клиента.',409);
  if(action==='missed'){
   // Accounting is authoritative if an attendance write and slot update were
   // previously interrupted. A missed flag must never alter a finance record.
   const ledger=await loadFinance(token,db);
   if((v=>v.known?!!v.active:s.attended)(slotVisitState(ledger.events,s.id,body.code)))fail('Посещение уже учтено. Пропуск не отмечен.',409);
   if(s.missed!==true){s.missed=true;await save()}
   message='Пропуск отмечен. Абонемент не изменён.';
  }else{
   if(s.missed===true){delete s.missed;await save()}
   message='Отметка пропуска снята. Абонемент не изменён.';
  }
 }else if(action==='attend'||action==='attend_undo'){
  const s=getSlot(body.slot);if(!s?.booked||s.at>now||s.booked!==body.code)fail('Отметка доступна после начала записанного занятия.',409);
  needClient();
  const state=slotVisitState((await loadFinance(token,db)).events,s.id,body.code);
  if(action==='attend_undo'){
   if(!state.active||body.expectedVersion!==state.version)fail('Посещение изменилось. Обнови расписание.',409);
   const out=await recordFinance(token,body.code,'undo:'+randomUUID(),'visit_undo',{slot:s.id,expectedVersion:state.version},db);
   if(out.status==='stale_visit')fail('Посещение изменилось.',409);
   s.attended=false;delete s.missed;await save();message='Отметка снята. Возвращено занятий: '+out.event.units+'.';
  }else{
   if(s.missed===true&&!state.active)fail('Сначала сними отметку пропуска.',409);
   if(!state.known&&s.attended)message='Посещение уже отмечено, повторного списания нет.';
   else{
    const visit=await recordFinance(token,s.booked,'visit-next:'+randomUUID(),'slot_visit',{slot:s.id,...(Object.hasOwn(body,'expectedVersion')?{expectedVersion:body.expectedVersion}:{})},db);
    if(visit.status==='stale_visit')fail('Посещение изменилось. Обнови расписание.',409);
    s.attended=true;delete s.missed;await save();message='Посещение отмечено. Осталось: '+visit.account.units;
   }
  }
 }else{
  const m=needClient();const kind=action==='manual_visit'?'visit':['receipt_edit','receipt_delete'].includes(action)?'receipt_change':action;
  if(action==='manual_visit'&&!m.manual)fail('Отметка без записи доступна только для ручных карточек.');
  const eventId='mini:'+body.code+':'+nonce(),ledger=await loadFinance(token,db),existing=ledger.events.find(e=>e.id===eventId);
  let data={};
  if(action==='balance_adjust'){const units=Number(body.units),expectedUnits=body.expectedUnits;if(!Number.isInteger(units)||!Number.isInteger(expectedUnits))fail('Проверь остаток.');data={units,expectedUnits}}
  if(action==='pack'){data=parsePackage([body.units,body.price,body.paid].join(' '));if(!data)fail('Проверь число занятий, стоимость и фактическую оплату.')}
  if(action==='payment'){const paid=parsePayment(body.paid);if(!paid)fail('Укажи полученную сумму в рублях.');data={paid}}
  if(kind==='receipt_change'){
   if(typeof body.target!=='string'||!body.target||body.target.length>100||typeof body.expectedVersion!=='string'||!body.expectedVersion||body.expectedVersion.length>100)fail('Обнови финансовую запись.');
   data={target:body.target,expectedVersion:body.expectedVersion,newPaid:0};
   if(action==='receipt_edit'){
    const paid=parsePayment(body.paid),date=financeDate(body.date,now),method=paymentMethod(body.method);
    if(!paid||!date||!method)fail('Проверь сумму, дату и способ оплаты.');
    Object.assign(data,{newPaid:paid,receiptDate:date,receiptMethod:method});
   }
  }
  if(action==='pack'||action==='payment'){
   if(body.date!==undefined){const date=financeDate(body.date,now);if(!date)fail('Выбери дату не позднее сегодня и не старше года (Сахалин).');data.date=date}
   if(body.method!==undefined){const method=paymentMethod(body.method);if(!method)fail('Выбери способ оплаты.');data.method=data.paid>0?method:'unspecified'}
  }
  const same=e=>e.code===body.code&&e.kind===kind&&
   (action!=='pack'||e.units===data.units&&e.price===data.price&&e.paid===data.paid)&&
   (action!=='balance_adjust'||e.units===data.units&&e.expectedUnits===data.expectedUnits)&&(action!=='payment'||e.paid===data.paid)&&(action!=='void'||e.target===body.target)&&
   (kind!=='receipt_change'||e.target===data.target&&e.expectedVersion===data.expectedVersion&&e.newPaid===data.newPaid&&(action==='receipt_delete'||e.receiptDate===data.receiptDate&&e.receiptMethod===data.receiptMethod))&&
   (data.date===undefined||e.date===data.date)&&(data.method===undefined||(e.method||'unspecified')===data.method);
  const conflict=()=>fail('Заявка уже использована. Проверь историю и открой новую форму.',409);
  if(existing){if(!same(existing))conflict();message='Операция уже сохранена.'}
  else{
   if(action==='void'){const a=account(ledger,body.code),last=lastVoidable(a.events);if(!last||last.event.id!==body.target||body.expectedVersion!==undefined&&last.version!==body.expectedVersion)fail('Последняя операция изменилась. Обнови кабинет.',409);data={target:last.event.id,expectedVersion:last.version}}
   const out=await recordFinance(token,body.code,eventId,kind,data,db);
   if(out.status==='duplicate'&&!same(out.event))conflict();
   if(out.status==='stale_receipt')fail('Поступление уже изменилось или удалено. Обнови финансы.',409);
   if(['invalid_balance','stale_balance'].includes(out.status))fail('Остаток изменился или недопустим. Обнови карточку.',409);
   if(out.status==='invalid_payment')fail('Сумма превышает текущую задолженность.',409);
   if(out.status==='invalid_void')fail('Отмена невозможна: есть связанные занятия или оплаты.',409);
   message=kind==='receipt_change'?(action==='receipt_delete'?'Поступление удалено. Абонемент и посещения сохранены.':'Поступление изменено.'):(action==='manual_visit'?'Посещение отмечено. '+(out.event.units===-1?'Списана 1 тренировка.':'Нет остатка — без списания.'):'Финансовая запись сохранена.')+' Осталось: '+out.account.units;
  }
 }
 return {message,coach:await coachDashboard(token,id,db)};
}

export async function coachAIUsage(token,id,period,db=storage){owner(id);if(!['week','month'].includes(period))fail('Выбери период.');return aiUsageReport(token,period,db)}
