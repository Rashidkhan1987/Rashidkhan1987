import {administratorId,personalChat} from './privacy.mjs';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {publishGroupEntry} from './entry.mjs';
import {bindDestination,verifyPrivateChannel} from './daily.mjs';
// A forwarded channel post is a Telegram-authenticated reference; never trust a user-supplied ID.
export const channelRequest=m=>String(m?.text||'').trim().toLowerCase()==='подключить fitness ai'&&m?.forward_origin?.type==='channel';
export async function connectChannel(m,token,{db=storage,send=telegram}={}){
 if(!channelRequest(m))return null;
 const owner=administratorId();
 if(!owner||m.from?.id!==owner||!personalChat(m))return {status:'ignored'};
 const chatId=m.forward_origin.chat?.id;
 if(m.forward_origin.chat?.type!=='channel')return {status:'invalid'};
 const status=await verifyPrivateChannel(token,chatId,owner,send);
 if(status!=='verified')return {status};
 const entry=await publishGroupEntry(token,chatId,{db,send,owner,manual:true,channel:true});
 if(entry.status!=='pinned'&&entry.status!=='already_pinned')return entry;
 // Keep the old destination until the new pinned entry is actually confirmed.
 await bindDestination(token,{chatId,chatType:'channel',owner},db);
 return {status:'connected'};
}
export const channelResult=status=>({
 connected:'✅ Частный канал подключён. Кнопки ИИ-помощника и тренера закреплены. Ежедневные статьи будут выходить здесь в 08:00 по Сахалину; старую группу больше не используем для рассылки. Тестовую публикацию можно удалить.',
 not_private_channel:'Канал должен быть частным, без публичного имени. Измени тип и повторно перешли публикацию.',
 owner_not_admin:'Подключать можно только канал, в котором ты администратор.',
 bot_not_admin:'Добавь бота администратором канала с правами публикации и редактирования, затем повтори пересылку.',
 posted_not_pinned:'Кнопки опубликованы, но не закреплены. Проверь право редактирования сообщений и повтори пересылку. Старая рассылка пока сохранена.',
 send_uncertain:'Не удалось подтвердить публикацию. Проверь канал; рассылка пока не переключена.'
}[status]||'Не удалось подключить канал. Старая рассылка не изменена.');
