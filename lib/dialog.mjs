import {miniButton,workoutMenuButton} from './app-link.mjs';
import {createHmac,randomUUID} from 'node:crypto';
import {storage} from './memory.mjs';
const day=86400000, recent=2*3600000, contextDays=7, contextAge=contextDays*day;
export const contextTerms='Чтобы не повторять вопросы, могу запоминать до 8 последних пар твоих сообщений и моих ответов на 7 дней после последней консультации. Также запоминаю выбранные цель, опыт и частоту тренировок до 90 дней после обновления. Данные хранятся приватно и передаются ИИ для контекста. Не присылай медицинские или конфиденциальные сведения. Можно отключить и удалить контекст и эту память профиля в любой момент.';
export const contextMenu={inline_keyboard:[[{text:'✅ Включить контекст',callback_data:'context:on'},{text:'Не сейчас',callback_data:'context:skip'}]]};
export const contextSettings={inline_keyboard:[[{text:'🧠 Память диалога',callback_data:'context:settings'}],[miniButton],[workoutMenuButton]]};
export const dialogHelp='Краткая память диалога: /dialog_on — включить на 24 часа в этом чате. Сохраняется только последний ответ бота (до 3500 символов), из которого ИИ берёт контекст до 2 часов; новые ответы заменяют старые. Твои исходные сообщения не сохраняются в этой памяти. Не отправляй конфиденциальные данные. /dialog_off — выключить и удалить. Для продолжения без хранения нажми «Ответить» на меню/совет бота.';
export function dialogPath(token,chat,user){
 if(!token||!Number.isSafeInteger(chat)||!Number.isSafeInteger(user)||user<=0)return null;
 return 'dialog/v1/'+createHmac('sha256',token).update('dialog/v1:'+chat+':'+user).digest('hex')+'.json';
}
export function dialogCommand(text,username){
 const m=String(text||'').trim().match(/^\/(dialog_on|dialog_off|dialog_help)(?:@([a-zA-Z0-9_]+))?$/i);
 if(!m||m[2]&&m[2].toLowerCase()!==username.toLowerCase())return null;
 return m[1].toLowerCase();
}
function active(record,now=Date.now()){return [1,2].includes(record?.version)&&Number.isFinite(record.enabledUntil)&&record.enabledUntil>now;}
export function priorReply(record,thread=0,now=Date.now()){
 if(!active(record,now)||record.thread!==thread||!Number.isFinite(record.replyAt)||record.replyAt>now||now-record.replyAt>recent||typeof record.reply!=='string')return null;
 return record.reply.slice(0,3500);
}
export function priorContext(record,thread=0,now=Date.now()){
 if(!active(record,now)||record.version!==2||record.thread!==thread)return [];
 return (Array.isArray(record.turns)?record.turns:[]).filter(t=>Number.isFinite(t.at)&&t.at<=now&&now-t.at<contextAge&&typeof t.question==='string'&&typeof t.reply==='string').slice(-8).map(t=>({question:t.question.slice(0,800),reply:t.reply.slice(0,1200),at:t.at}));
}
export async function enableContext(path,db=storage){
 const old=await db.read(path);
 if(active(old?.profile)&&old.profile.version===2)return;
 await db.write(path,{version:2,consentId:randomUUID(),enabledUntil:Date.now()+contextAge,turns:[],thread:0},old?.etag,contextDays);
}
// Retry stale ETags with the latest record, without resurrecting revoked consent.
async function updateConsentRecord(path,old,version,ttl,transform,db){
 if(!path||!active(old?.profile)||old.profile.version!==version)return;
 let current=old;
 const initial=old.profile;
 for(let attempt=0;attempt<3;attempt++){
  if(!active(current?.profile)||current.profile.version!==version||current.profile.consentId!==initial.consentId)return;
  try{await db.write(path,transform(current.profile),current.etag,ttl);return}
  catch(error){
   const latest=await db.read(path);
   if(!latest||!active(latest.profile)||latest.profile.version!==version||latest.profile.consentId!==initial.consentId)return;
   if(attempt===2)throw error;
   current=latest;
  }
 }
}
export async function rememberExchange(path,old,question,reply,thread=0,db=storage){
 const now=Date.now(),turn={question:String(question).slice(0,800),reply:String(reply).slice(0,1200),at:now};
 await updateConsentRecord(path,old,2,contextDays,p=>{
  const turns=[...priorContext(p,thread),turn].sort((a,b)=>a.at-b.at).slice(-8);
  while(turns.length>1&&turns.reduce((n,t)=>n+t.question.length+t.reply.length,0)>8000)turns.shift();
  return {...p,enabledUntil:Math.max(p.enabledUntil,now+contextAge),turns,thread};
 },db);
}
export async function handleDialog(cmd,path,db=storage){
 if(cmd==='dialog_help')return dialogHelp;
 if(!path)return 'Краткая память доступна только для личных аккаунтов, не для анонимных сообщений.';
 const old=await db.read(path);
 if(cmd==='dialog_off'){if(old)await db.remove(path,old.etag);return 'Краткая память диалога выключена и удалена.';}
 if(cmd==='dialog_on'){
  if(active(old?.profile))return 'Краткая память уже включена. /dialog_off — удалить.';
  await db.write(path,{version:1,consentId:randomUUID(),enabledUntil:Date.now()+day},old?.etag,1);
  return 'Краткая память включена на 24 часа. Теперь я помню последний свой ответ в этом чате до 2 часов. Задай вопрос заново: прежние сообщения не восстанавливаются. /dialog_off — удалить.';
 }
}
export async function rememberReply(path,old,reply,thread=0,db=storage){
 if(typeof reply!=='string'||!reply.trim())return;
 const now=Date.now();
 await updateConsentRecord(path,old,1,1,p=>p.replyAt>now?p:{...p,reply:reply.slice(0,3500),replyAt:now,thread},db);
}
export function quotedReply(message,username){
 const q=message?.reply_to_message;
 if(!q||q.chat?.id!==message.chat?.id||typeof q.text!=='string')return null;
 const own=Number.isSafeInteger(message.from?.id)&&q.from?.id===message.from.id;
 const fromBot=q.from?.is_bot===true&&q.from.username?.toLowerCase()===username.toLowerCase();
 return own||fromBot?q.text.slice(0,3500):null;
}


