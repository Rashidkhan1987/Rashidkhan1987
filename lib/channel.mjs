import {administratorId,personalChat} from './privacy.mjs';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {publishGroupEntry,entryText} from './entry.mjs';
import {bindDestination,verifyPrivateChannel,getBoundDestination} from './daily.mjs';
// A forwarded channel post is a Telegram-authenticated reference; never trust a user-supplied ID.
const requestId=734021;
const setupText=m=>/^(?:подключить\s+(?:fitness\s+ai|канал)|\/channel_bind)[.!]?$/iu.test(String(m?.text||'').trim());
const checkText=m=>/^проверить\s+канал[.!]?$/iu.test(String(m?.text||'').trim());
const repairText=m=>/^восстановить\s+меню\s+канала[.!]?$/iu.test(String(m?.text||'').trim());
export const channelRequest=m=>setupText(m)||checkText(m)||repairText(m)||m?.chat_shared?.request_id===requestId;
export const channelPicker={keyboard:[[{text:'📢 Выбрать частный канал',request_chat:{request_id:requestId,chat_is_channel:true,chat_has_username:false,bot_is_member:true}}]],resize_keyboard:true,one_time_keyboard:true};
export const channelSelection=m=>m?.chat_shared?.request_id===requestId||m?.forward_origin?.type==='channel';
export async function connectChannel(m,token,{db=storage,send=telegram}={}){
 if(!channelRequest(m))return null;
 const owner=administratorId();
 if(!owner||m.from?.id!==owner||!personalChat(m))return {status:'ignored'};
 const repairing=repairText(m);
 const checking=checkText(m)||repairing;
 const bound=checking?await getBoundDestination(token,db):null;
 if(checking&&(bound?.chatType!=='channel'||bound.owner!==owner))return {status:'not_bound'};
 if(!checking&&!channelSelection(m))return {status:'choose_channel'};
 const chatId=checking?bound.chatId:m.chat_shared?.request_id===requestId?m.chat_shared.chat_id:m.forward_origin?.chat?.id;
 if(!Number.isSafeInteger(chatId)||chatId>=0)return {status:'invalid'};
 const status=await verifyPrivateChannel(token,chatId,owner,send);
 if(status!=='verified')return {status};
 const entry=await publishGroupEntry(token,chatId,{db,send,owner,manual:true,channel:true,repair:repairing});
 if(entry.status!=='pinned'&&entry.status!=='already_pinned')return entry;
 // Keep the old destination until the new pinned entry is actually confirmed.
 const chat=await send(token,'getChat',{chat_id:chatId});
 if(chat?.id!==chatId||chat.type!=='channel'||chat.username||chat.active_usernames?.length)return {status:'not_private_channel'};
 if(!checking)await bindDestination(token,{chatId,chatType:'channel',owner},db);
 const bare=String(chatId).match(/^-100(\d+)$/)?.[1];
 return {status:'connected',title:chat.title,link:bare&&Number.isSafeInteger(entry.messageId)?'https://t.me/c/'+bare+'/'+entry.messageId:null,pinConfirmed:chat.pinned_message?.message_id===entry.messageId,menuConfirmed:chat.pinned_message?.message_id===entry.messageId&&chat.pinned_message?.text===entryText.replace('в общей группе','в публикациях канала')};

}
export const channelResult=result=>{
 const status=result.status;
 if(status==='connected'){
  return '✅ Частный канал подключён: '+(result.title||'название недоступно')+'.\n'+(result.menuConfirmed?'Telegram подтверждает текст закреплённого меню.':result.pinConfirmed?'Telegram подтверждает ID закреплённого сообщения, но не предоставил ожидаемый текст меню.':'Telegram подтвердил действие закрепления, но меню не отображается как последнее закреплённое сообщение.')+
   (result.link?'\nОткрой меню прямо по ссылке: '+result.link:'')+'\nЕжедневные статьи — в 08:00 по Сахалину. Если это не тот канал, напиши «Подключить канал» и выбери правильный.';
 }
 return ({
 choose_channel:'Нажми «Выбрать частный канал» и выбери нужный канал, где бот уже администратор.',
 not_bound:'Нет подключённого частного канала. Напиши «Подключить канал» и выбери нужный.',
 not_private_channel:'Канал должен быть частным, без публичного имени. Измени тип и снова напиши «Подключить канал».',
 owner_not_admin:'Подключать можно только канал, в котором ты администратор.',
 bot_not_admin:'Добавь бота администратором канала с правами публикации и редактирования, затем снова напиши «Подключить канал».',
 posted_not_pinned:'Кнопки опубликованы, но не закреплены. Проверь право редактирования сообщений и повтори пересылку. Старая рассылка пока сохранена.',
 send_uncertain:'Не удалось подтвердить публикацию. Проверь канал; рассылка пока не переключена.'
}[status]||'Не удалось подключить канал. Старая рассылка не изменена.');
};
