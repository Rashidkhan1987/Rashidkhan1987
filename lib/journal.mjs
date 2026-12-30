import {createHmac,createHash} from 'node:crypto';
import {clubPath} from './club.mjs';
import {storage} from './memory.mjs';
import {readSnapshot} from './supabase.mjs';
import {administratorId} from './privacy.mjs';

const TTL=90, MAX=60;
export class JournalError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(m,s)=>{throw new JournalError(m,s)};
const name=(s,max=60)=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=max&&!/[\p{C}<>]/u.test(s)?s.trim():null;
const int=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const weight=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1000&&Math.abs(n*100-Math.round(n*100))<1e-6;
const day=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const idOk=s=>typeof s==='string'&&/^[a-f0-9-]{32,36}$/i.test(s);
const codeFor=(token,id)=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
export const aiProgramPath=(token,id)=>'ai-program/v1/'+createHmac('sha256',token).update('weekly-strength:'+id).digest('hex')+'.json';
export const journalPath=(token,id)=>'journal/v1/'+createHmac('sha256',token).update('strength:'+id).digest('hex')+'.json';
export function parseTrainingPlan(title,rows){
 const label=name(title,80);
 if(!label||!Array.isArray(rows)||rows.length<1||rows.length>12)fail('Укажи название и от 1 до 12 упражнений.');
 const exercises=rows.map(x=>{
  if(!x||!name(x.name)||!int(x.sets,1,10)||!int(x.reps,1,100)||!(x.weight===null||weight(x.weight)))fail('Проверь название, подходы (1–10), повторения (1–100) и вес (0–1000 кг).');
  if(x.restSeconds!==undefined&&!int(x.restSeconds,0,600))fail('Отдых: от 0 до 600 секунд.');
  const block=x.block;
  if(block!==undefined&&!(typeof block==='string'&&/^[SC](?:[1-9]|1[0-2])$/.test(block)))fail('Некорректный блок упражнений.');
  return {name:name(x.name),sets:x.sets,reps:x.reps,weight:x.weight,...(block?{block}:{}),...(x.restSeconds!==undefined?{restSeconds:x.restSeconds}:{})}
 });
 const blocks=new Map();
 exercises.forEach((x,i)=>{if(x.block){const members=blocks.get(x.block)||[];members.push({i,sets:x.sets});blocks.set(x.block,members)}});
 for(const [id,members] of blocks){
  const min=id[0]==='S'?2:3,max=id[0]==='S'?2:6;
  if(members.length<min||members.length>max||members.some((m,i)=>m.i!==members[0].i+i||m.sets!==members[0].sets))fail('Суперсет — 2 упражнения, круг — 3–6. Упражнения блока должны идти подряд и иметь одинаковое число подходов.');
 }
 if(exercises.reduce((a,x)=>a+x.sets,0)>40)fail('До 40 подходов в одной тренировке.');
 return {title:label,exercises};
}
// New multi-day programs are validated atomically. The original single-day
// schema is still supported for already assigned plans and older clients.
export function parseTrainingProgram(title,days){
 const label=name(title,80);
 if(!label||!Array.isArray(days)||days.length<1||days.length>5)fail('Укажи название программы и от 1 до 5 тренировочных дней.');
 return {version:2,title:label,days:days.map((d,i)=>{
  try{return parseTrainingPlan(d?.title,d?.exercises)}catch(e){
   if(e instanceof JournalError)fail('День '+(i+1)+': '+e.message,e.status);
   throw e;
  }
 })};
}
function parseSession(body,now){
 const title=name(body.title,80),date=body.date;
 if(!idOk(body.id)||!title||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>day(now)||date<'2000-01-01')fail('Проверь название и дату тренировки.');
 if(!Array.isArray(body.exercises)||body.exercises.length<1||body.exercises.length>12)fail('Добавь от 1 до 12 упражнений.');
 const exercises=body.exercises.map(x=>{
  if(!x||!name(x.name)||!Array.isArray(x.sets)||x.sets.length<1||x.sets.length>10)fail('Проверь упражнения и подходы.');
  return {name:name(x.name),sets:x.sets.map(s=>{if(!s||!int(s.reps,1,100)||!weight(s.weight))fail('Укажи фактические повторения и вес каждого подхода.');return {reps:s.reps,weight:s.weight}})};
 });
 if(exercises.reduce((a,x)=>a+x.sets.length,0)>40)fail('До 40 подходов в одной тренировке.');
 return {id:body.id,title,date,exercises};
}
function records(row){return row?.profile?.version===1&&Array.isArray(row.profile.sessions)?row.profile.sessions:[]}
// Aggregate only the signed-in athlete's recorded strength sessions, not appointments.
export function journalProgress(sessions,now=Date.now()){
 const today=day(now),month=today.slice(0,7),items=sessions.filter(s=>s.date?.slice(0,7)===month&&s.date<=today);
 return {month,sessions:items.length,sets:items.reduce((n,s)=>n+s.exercises.reduce((total,e)=>total+e.sets.length,0),0)};
}
function upcoming(row,now){
 return (row?.profile?.planned||[]).filter(x=>x.date>=day(now)||x.done&&x.date>=day(now-84*86400000));
}
export async function calendarProgress(token,id,db,now){
 const row=await db.read(journalPath(token,id)),items=records(row);
 return {progress:journalProgress(items,now),strength:[...new Set(items.map(x=>x.date))],planned:upcoming(row,now)};
}
export async function planSolo(token,id,body,db=storage,now=Date.now()){
 if(!await membership(token,id,db,now))fail('Сначала подключи участие в клубе.',403);
 const {date,kind}=body,path=journalPath(token,id);
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||day(Date.parse(date))!==date||date<day(now-(body.action==='solo_remove'?84:0)*86400000)||date>day(now+89*86400000)||!['Силовые','HYROX','Бег'].includes(kind)||body.confirm!==true)fail('Проверь дату и вид занятия.');
 const row=await db.read(path),list=upcoming(row,now).filter(x=>x.date!==date||x.kind!==kind);
 const previous=upcoming(row,now).find(x=>x.date===date&&x.kind===kind);
 if(body.action==='solo_done'){
  if(date!==day(now)||!previous)fail('Отметить можно только сегодняшнее занятие из плана.');
  list.push({date,kind,done:true});
 }else if(body.action==='solo_add')list.push(previous||{date,kind});
 await db.write(path,{version:1,sessions:records(row),planned:list},row?.etag,TTL);
}
export async function strengthProgress(token,id,db=storage,now=Date.now()){
 return journalProgress(records(await db.read(journalPath(token,id))),now);
}
async function membership(token,id,db,now){
 const m=(await db.read(clubPath(token)))?.profile?.members?.[codeFor(token,id)];
 return m&&!m.manual&&m.id===id&&m.until>now?m:null;
}
const sortedSessions=row=>records(row).slice().sort((a,b)=>b.date.localeCompare(a.date)||b.savedAt-a.savedAt);
// Progress needs only the signed athlete’s history, not the club and AI plan.
export async function journalHistory(token,id,db=storage){
 return {sessions:sortedSessions(await db.read(journalPath(token,id)))};
}
export async function journalDashboard(token,id,db=storage,now=Date.now()){
 if(typeof db.readMany==='function')db=await readSnapshot(db,[clubPath(token),journalPath(token,id),aiProgramPath(token,id)]);
 const [m,row,ai]=await Promise.all([membership(token,id,db,now),db.read(journalPath(token,id)),db.read(aiProgramPath(token,id))]);
 const journal={draftKey:createHmac('sha256',token).update('local-draft:'+id).digest('hex').slice(0,32),member:!!m||id===administratorId(),plan:m?.trainingPlan||null,aiPlan:ai?.profile?.version===1?ai.profile.plan:null,progress:journalProgress(records(row),now),sessions:sortedSessions(row)};
 return {...journal,revision:createHash('sha256').update(JSON.stringify(journal)).digest('hex')};
}
export async function journalDashboardRead(token,id,knownRevision,db=storage,now=Date.now()){
 const journal=await journalDashboard(token,id,db,now);
 return typeof knownRevision==='string'&&knownRevision===journal.revision?{unchanged:true,revision:journal.revision}:{journal};
}
export async function journalAction(token,id,action,body,{db=storage,now=Date.now()}={}){
 const path=journalPath(token,id);
 if(action==='journal_save'){
  if(body.consent!==true)fail('Подтверди сохранение личных результатов.');
  if(id!==administratorId()&&!await membership(token,id,db,now))fail('Сначала подключи участие в клубе.',403);
  const session=parseSession(body,now);
  for(let i=0;i<3;i++){
   const row=await db.read(path),items=records(row),old=items.find(x=>x.id===session.id);
   if(old){const {savedAt,...previous}=old;if(JSON.stringify(previous)!==JSON.stringify(session))fail('Запись уже существует. Обнови дневник.',409);return {message:'Тренировка уже сохранена.',journal:await journalDashboard(token,id,db,now)}}
   if(items.length>=MAX)fail('Лимит 60 тренировок. Удали старую запись.',409);
   try{await db.write(path,{version:1,planned:upcoming(row,now),sessions:[...items,{...session,savedAt:now}]},row?.etag,TTL)}catch(e){if(i===2)throw e;continue;}
   return {message:'Тренировка сохранена.',journal:await journalDashboard(token,id,db,now)};
  }
 }
 if(action==='journal_delete'){
  if(body.confirm!==true||!(body.id==='all'||idOk(body.id)))fail('Подтверди удаление.');
  const row=await db.read(path),items=records(row),next=body.id==='all'?[]:items.filter(x=>x.id!==body.id);
  if(row&&(next.length!==items.length||body.id==='all')){const planned=body.id==='all'?[]:upcoming(row,now);if(next.length||planned.length)await db.write(path,{version:1,planned,sessions:next},row.etag,TTL);else await db.remove(path,row.etag)}
  return {message:'Запись удалена.',journal:await journalDashboard(token,id,db,now)};
 }
 fail('Неизвестное действие.');
}



// Separate, revocable write grant. A trainer cannot read a diary via this
// endpoint, modify an existing result, impersonate a client or charge a visit.
export async function coachJournalSave(token,owner,body,{db=storage,now=Date.now()}={}){
 if(!Number.isSafeInteger(owner)||owner!==administratorId())fail('Раздел доступен только владельцу.',403);
 if(body.confirm!==true)fail('Подтверди сохранение проведённой тренировки.');
 const {code,grant}=body;
 const authorize=async()=>{
  const m=typeof code==='string'&&/^[a-f0-9]{16}$/.test(code)?(await db.read(clubPath(token)))?.profile?.members?.[code]:null;
  if(!m||m.manual||!Number.isSafeInteger(m.id)||m.id<=0||!Number.isFinite(m.until)||m.until<=now||codeFor(token,m.id)!==code||typeof grant!=='string'||grant!==m.coachJournalGrant)fail('Клиент не разрешил тренеру записывать результаты или отозвал разрешение.',403);
  return m.id;
 };
 const client=await authorize(),session={...parseSession(body,now),source:'coach'},path=journalPath(token,client);
 for(let i=0;i<3;i++){
  const row=await db.read(path),items=records(row),old=items.find(x=>x.id===session.id);
  // Recheck the current grant immediately before any attempt to append.
  if(await authorize()!==client)fail('Карточка изменилась.',403);
  if(old){const {savedAt,...previous}=old;if(JSON.stringify(previous)!==JSON.stringify(session))fail('Запись уже существует. Проверь дневник клиента.',409);return {message:'Тренировка уже сохранена.',saved:true,id:session.id}}
  if(items.length>=MAX)fail('У клиента лимит 60 тренировок. Клиент может удалить ненужную запись.',409);
  try{await db.write(path,{version:1,planned:upcoming(row,now),sessions:[...items,{...session,savedAt:now}]},row?.etag,TTL)}catch(e){if(i===2)throw e;continue}
  return {message:'Тренировка сохранена в дневнике клиента.',saved:true,id:session.id};
 }
}
