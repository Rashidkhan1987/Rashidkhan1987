import {createHmac} from 'node:crypto';
import {storage} from './memory.mjs';
const day=86400000, recent=2*3600000;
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
function active(record,now=Date.now()){return record?.version===1&&Number.isFinite(record.enabledUntil)&&record.enabledUntil>now;}
export function priorReply(record,thread=0,now=Date.now()){
 if(!active(record,now)||record.thread!==thread||!Number.isFinite(record.replyAt)||record.replyAt>now||now-record.replyAt>recent||typeof record.reply!=='string')return null;
 return record.reply.slice(0,3500);
}
export async function handleDialog(cmd,path,db=storage){
 if(cmd==='dialog_help')return dialogHelp;
 if(!path)return 'Краткая память доступна только для личных аккаунтов, не для анонимных сообщений.';
 const old=await db.read(path);
 if(cmd==='dialog_off'){if(old)await db.remove(path,old.etag);return 'Краткая память диалога выключена и удалена.';}
 if(cmd==='dialog_on'){
  if(active(old?.profile))return 'Краткая память уже включена. /dialog_off — удалить.';
  await db.write(path,{version:1,enabledUntil:Date.now()+day},old?.etag,1);
  return 'Краткая память включена на 24 часа. Теперь я помню последний свой ответ в этом чате до 2 часов. Задай вопрос заново: прежние сообщения не восстанавливаются. /dialog_off — удалить.';
 }
}
export async function rememberReply(path,old,reply,thread=0,db=storage){
 if(!path||!active(old?.profile)||typeof reply!=='string'||!reply.trim())return;
 await db.write(path,{version:1,enabledUntil:old.profile.enabledUntil,reply:reply.slice(0,3500),replyAt:Date.now(),thread},old.etag,1);
}
export function quotedReply(message,username){
 const q=message?.reply_to_message;
 if(!q||q.chat?.id!==message.chat?.id||typeof q.text!=='string')return null;
 const own=Number.isSafeInteger(message.from?.id)&&q.from?.id===message.from.id;
 const fromBot=q.from?.is_bot===true&&q.from.username?.toLowerCase()===username.toLowerCase();
 return own||fromBot?q.text.slice(0,3500):null;
}
