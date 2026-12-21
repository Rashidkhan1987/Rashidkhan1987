import {fields,profilePath,safeProfile,refresh,storage,handleMemory} from './memory.mjs';
import {dialogPath,handleDialog} from './dialog.mjs';
import {administratorId} from './privacy.mjs';
import {clubPath} from './club.mjs';

export const memoryNotice='Память добровольная. Сохраняются только выбранные спортивные параметры (цель, опыт, частота, тип питания, добавки) и до трёх общих тем вопросов на 30 дней. Профиль удаляется через 90 дней без обновлений. Сведения используются ИИ; тексты вопросов, ответов, контакты и медицинские данные в новой памяти не хранятся. Тренер не видит профиль без отдельного согласия. Можно изменить или удалить память в любой момент; дневники и записи клуба независимы.';
const spec=Object.fromEntries(Object.values(fields).map(x=>[x.key,Object.values(x.values)]));
export class MemoryError extends Error{constructor(message,status=400){super(message);this.status=status}}
export async function memoryState(token,id,db=storage){
 const row=await db.read(profilePath(token,id,id)),p=safeProfile(row?.profile);
 return {enabled:!!p,useJournal:!!p&&row.profile.useJournal===true,attrs:p?.attrs||{},topics:p?.topics||[],coach:!!p&&!!administratorId()&&row.profile.coach===administratorId(),coachAvailable:!!administratorId(),options:spec};
}
export async function memoryAction(token,id,body,db=storage){
 const path=profilePath(token,id,id),op=body.op;
 if(op==='view')return memoryState(token,id,db);
 if(op==='enable'){
  if(body.confirm!==true)throw new MemoryError('Необходимо согласие.');
  await handleMemory({name:'memory_on'},path,db);
  // Remove legacy verbatim dialog storage when opting into the compact profile.
  await handleDialog('dialog_off',dialogPath(token,id,id),db);
 }else if(op==='delete'){
  if(body.confirm!==true)throw new MemoryError('Подтверди удаление.');
  await handleDialog('dialog_off',dialogPath(token,id,id),db);
  await handleMemory({name:'forget'},path,db);
 }else{
  const row=await db.read(path),p=safeProfile(row?.profile);
  if(!p)throw new MemoryError('Сначала включи память.',409);
  const next={...p,topicDates:row.profile.topicDates,coach:row.profile.coach,useJournal:row.profile.useJournal};
  if(op==='journal'){
   if(body.confirm!==true||typeof body.enabled!=='boolean')throw new MemoryError('Подтверди выбор.');
   next.useJournal=body.enabled;
  }else if(op==='edit'){
   if(!Object.hasOwn(spec,body.field)||!(body.value===null||spec[body.field].includes(body.value)))throw new MemoryError('Недопустимый параметр.');
   if(body.value===null)delete next.attrs[body.field];else next.attrs[body.field]=body.value;
  }else if(op==='topics_clear'){next.topics=[];next.topicDates={};}
  else if(op==='coach'){
   if(typeof body.enabled!=='boolean'||body.confirm!==true)throw new MemoryError('Необходимо подтверждение.');
   if(body.enabled&&!administratorId())throw new MemoryError('Тренер не настроен.');
   next.coach=body.enabled?administratorId():null;
  }else throw new MemoryError('Неизвестное действие.');
  await db.write(path,refresh(next),row.etag,90);
 }
 return memoryState(token,id,db);
}
export async function coachMemory(token,owner,code,db=storage,now=Date.now()){
 if(!administratorId()||owner!==administratorId())throw new MemoryError('Доступ только тренеру.',403);
 if(typeof code!=='string'||!/^[a-f0-9]{16}$/.test(code))throw new MemoryError('Карточка недоступна.',404);
 const m=(await db.read(clubPath(token)))?.profile?.members?.[code];
 if(!m||m.manual||!Number.isSafeInteger(m.id)||m.id<=0||!Number.isFinite(m.until)||m.until<=now)return {shared:false};
 const row=await db.read(profilePath(token,m.id,m.id)),p=safeProfile(row?.profile);
 // Only selected profile parameters; no question topics or message text.
 return p&&row.profile.coach===owner?{shared:true,attrs:p.attrs}:{shared:false};
}


// Derive on demand from the private journal. Never copy session text into memory.
export async function strengthContext(token,id,row,db=storage,now=Date.now()){
 if(!safeProfile(row?.profile)||row.profile.useJournal!==true)return null;
 const {journalPath}=await import('./journal.mjs');
 const {recentLoad}=await import('./ai-program.mjs');
 const record=(await db.read(journalPath(token,id)))?.profile;
 if(record?.version!==1||!record.sessions?.length)return null;
 const weeks=recentLoad(record.sessions,now);
 if(!weeks.some(w=>w.sessions))return null;
 return {weeksNewestFirst:weeks.map(w=>[w.sessions,w.sets,w.reps,w.volumeKg]),columns:'тренировки, подходы, повторы, объём кг за 7 дней'};
}
