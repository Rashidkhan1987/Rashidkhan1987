import {createHmac} from 'node:crypto';
import {storage} from './memory.mjs';
import {telegram,isFitnessGroupRequest} from './bot.mjs';
const day=86400000;
export function administratorId(raw=process.env.ADMIN_TELEGRAM_CHAT_ID){
 if(typeof raw!=='string'||!/^\d+$/.test(raw))return null;
 const n=Number(raw);return Number.isSafeInteger(n)&&n>0?n:null;
}
export function personalChat(message){
 return message?.chat?.type==='private'&&Number.isSafeInteger(message.from?.id)&&message.from.id>0&&message.chat.id===message.from.id&&!message.from.is_bot;
}
export const coachUsername='Rashidos';
export const coachUrl='https://t.me/'+coachUsername;
export function coachRequest(text){
 if(typeof text!=='string')return false;
 const normalized=text.trim().toLowerCase().replace(/[.!?]+$/u,'');
 return /^(?:тренер|контакт(?:ы)? тренера|связаться с тренером|написать тренеру|как (?:связаться с тренером|написать тренеру|найти тренера)|(?:хочу|можно) (?:связаться с тренером|написать тренеру|поговорить с тренером)|(?:дай|дайте|подскажи) контакт(?:ы)? тренера)$/u.test(normalized);
}
export function groupEntry(message,username){
 const text=typeof message.text==='string'?message.text.trim():'';
 const cmd=text.match(/^\/(consult|start|help|ask|memory_help|memory_on|dialog_on|share_on|myid)(?:@([a-zA-Z0-9_]+))?(?:\s|$)/i);
 if(cmd)return !cmd[2]||cmd[2].toLowerCase()===username.toLowerCase();
 if(text.startsWith('/'))return false;
 return new RegExp('(?:^|\\s)@'+username+'(?:$|[\\s,.!?])','i').test(text)||message.reply_to_message?.from?.is_bot===true&&message.reply_to_message.from.username?.toLowerCase()===username.toLowerCase()||coachRequest(text)||isFitnessGroupRequest(text);
}
export function groupButton(username){return {inline_keyboard:[[{text:'🤖 Задать личный вопрос',url:'https://t.me/'+username+'?start=consult'}],[{text:'👨‍🏫 Связаться с тренером',url:coachUrl}]]};}
export const groupNotice='Выбери, с кем хочешь пообщаться: ИИ-помощник или тренер. Оба варианта открывают личный чат. Сообщения, уже отправленные в группу, остаются видимыми.';
export function sharePath(token,user){
 if(!token||!Number.isSafeInteger(user)||user<=0)return null;
 return 'share/v1/'+createHmac('sha256',token).update('share/v1:'+user).digest('hex')+'.json';
}
export function shareCommand(text,username){
 const m=String(text||'').trim().match(/^\/(share_help|share_on|share_confirm|share_off|myid)(?:@([a-zA-Z0-9_]+))?$/i);
 return m&&(!m[2]||m[2].toLowerCase()===username.toLowerCase())?m[1].toLowerCase():null;
}
export const shareHelp='По умолчанию вопросы и ответы не отправляются администратору. /share_on — ознакомиться с условиями добровольной передачи будущих консультаций администратору, /share_off — прекратить передачу. Консультация доступна и без согласия. Твои сообщения обрабатываются ботом и ИИ-сервисом; не отправляй медицинские анализы, контакты, документы или другие конфиденциальные сведения.';
export function mayShare(record,admin,now=Date.now()){
 return !!admin&&record?.version===1&&record.admin===admin&&record.active===true&&Number.isFinite(record.until)&&record.until>now;
}
export async function handleShare(command,path,admin,db=storage,now=Date.now()){
 if(command==='share_help')return shareHelp;
 if(!path)return 'Настройки доступны только в личном чате.';
 if(command==='share_off'){
  const old=await db.read(path);if(old)await db.remove(path,old.etag);
  return 'Передача новых консультаций администратору отключена. Уже доставленные копии не удаляются автоматически.';
 }
 if(!admin)return 'Просмотр администратором пока не настроен. Личные консультации доступны без передачи копий.';
 const old=await db.read(path);
 if(command==='share_on'){
  if(mayShare(old?.profile,admin,now))return 'Передача уже включена. /share_off — отключить.';
  await db.write(path,{version:1,admin,active:false,until:now+600000},old?.etag,1);
  return 'Если согласишься, в течение 30 дней будущие вопросы и полные ответы будут отправляться в личный Telegram-чат владельца бота с условным идентификатором клиента. Другие клиенты их не увидят. Не передавай чувствительные сведения. Согласие необязательно, можно отменить /share_off; уже доставленные копии останутся у администратора. Чтобы подтвердить в течение 10 минут, отправь /share_confirm.';
 }
 if(command==='share_confirm'){
  if(old?.profile?.admin!==admin||old.profile.active!==false||old.profile.until<=now)return 'Сначала прочитай условия: /share_on.';
  await db.write(path,{version:1,admin,active:true,until:now+30*day},old.etag,30);
  return 'Передача будущих консультаций администратору включена на 30 дней. /share_off — прекратить.';
 }
}
export async function copyConsultation(token,admin,client,question,reply,db=storage,send=telegram){
 if(!admin||admin===client)return false;
 const path=sharePath(token,client);if(!path)return false;
 const {profile}=(await db.read(path))||{};
 if(!mayShare(profile,admin))return false;
 const alias=createHmac('sha256',token).update('client-label:'+client).digest('hex').slice(0,12);
 const label='Консультация клиента '+alias+' (с согласия)';
 const q=String(question).slice(0,2000),a=String(reply).slice(0,3500);
 const combined=label+'\n\nВопрос:\n'+q+'\n\nОтвет:\n'+a;
 const messages=combined.length<=4000?[combined]:[label+'\n\nВопрос:\n'+q,label+'\n\nОтвет:\n'+a];
 for(const text of messages)await send(token,'sendMessage',{chat_id:admin,text,protect_content:true});
 return true;
}
