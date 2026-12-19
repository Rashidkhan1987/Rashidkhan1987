import {administratorId,personalChat} from './privacy.mjs';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {publishGroupEntry} from './entry.mjs';
import {bindDestination,verifyPrivateChannel} from './daily.mjs';
// A forwarded channel post is a Telegram-authenticated reference; never trust a user-supplied ID.
const requestId=734021;
const setupText=m=>/^(?:подключить\s+(?:fitness\s+ai|канал)|\/channel_bind)[.!]?$/iu.test(String(m?.text||'').trim());
export const channelRequest=m=>setupText(m)||m?.chat_shared?.request_id===requestId;
export const channelPicker={keyboard:[[{text:'📢 Выбрать частный канал',request_chat:{request_id:requestId,chat_is_channel:true,chat_has_username:false,bot_is_member:true}}]],resize_keyboard:true,one_time_keyboard:true};
export const channelSelection=m=>m?.chat_shared?.request_id===requestId||m?.forward_origin?.type==='channel';
export async function connectChannel(m,token,{db=storage,send=telegram}={}){
 if(!channelRequest(m))return null;
 const owner=administratorId();
 if(!owner||m.from?.id!==owner||!personalChat(m))return {status:'ignored'};
 if(!channelSelection(m))return {status:'choose_channel'};
 const chatId=m.chat_shared?.request_id===requestId?m.chat_shared.chat_id:m.forward_origin?.chat?.id;
 if(!Number.isSafeInteger(chatId)||chatId>=0)return {status:'invalid'};
 const status=await verifyPrivateChannel(token,chatId,owner,send);
 if(status!=='verified')return {status};
 const entry=await publishGroupEntry(token,chatId,{db,send,owner,manual:true,channel:true});
 if(entry.status!=='pinned'&&entry.status!=='already_pinned')return entry;
 // Keep the old destination until the new pinned entry is actually confirmed.
 await bindDestination(token,{chatId,chatType:'channel',owner},db);
 return {status:'connected'};
}
export const channelResult=status=>({
 choose_channel:'Нажми «Выбрать частный канал» и выбери нужный канал, где бот уже администратор.',
 connected:'✅ Частный канал подключён. Кнопки ИИ-помощника и тренера закреплены. Ежедневные статьи будут выходить здесь в 08:00 по Сахалину; старую группу больше не используем для рассылки. Тестовую публикацию можно удалить.',
 not_private_channel:'Канал должен быть частным, без публичного имени. Измени тип и снова напиши «Подключить канал».',
 owner_not_admin:'Подключать можно только канал, в котором ты администратор.',
 bot_not_admin:'Добавь бота администратором канала с правами публикации и редактирования, затем снова напиши «Подключить канал».',
 posted_not_pinned:'Кнопки опубликованы, но не закреплены. Проверь право редактирования сообщений и повтори пересылку. Старая рассылка пока сохранена.',
 send_uncertain:'Не удалось подтвердить публикацию. Проверь канал; рассылка пока не переключена.'
}[status]||'Не удалось подключить канал. Старая рассылка не изменена.');
