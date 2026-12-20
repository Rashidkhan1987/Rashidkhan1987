import {createHmac} from 'node:crypto';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {verifyPrivateChannel,getBoundDestination} from './daily.mjs';
import {administratorId,coachUrl} from './privacy.mjs';
const entryPath=(token,chat)=>'entry/v1/'+createHmac('sha256',token).update('group-entry:'+chat).digest('hex')+'.json';
const validGroup=chat=>Number.isSafeInteger(chat)&&chat<0;
export const entryCommand=(text,username)=>{
 const m=String(text||'').trim().match(/^\/pin_entry(?:@([a-zA-Z0-9_]+))?$/i);return !!m&&(!m[1]||m[1].toLowerCase()===username.toLowerCase());
};
const menuVersion=2;
export const entryText='💪 FITNESS AI — спортивный помощник\n\nЗадавай вопросы о тренировках, спортивном питании и восстановлении в личном чате.\n\n«Записаться на тренировку» — свободные даты и время по Сахалину. Выбери занятие и подтверди запись.\n\nДля личной консультации с тренером используй кнопку связи. Не публикуй персональные сведения в общей группе.';
export function entryKeyboard(username){
 return {inline_keyboard:[[{text:'🤖 Открыть ИИ-помощника',url:'https://t.me/'+username+'?start=consult'}],[{text:'👨‍🏫 Связаться с тренером',url:coachUrl}],[{text:'📅 Записаться на тренировку',url:'https://t.me/'+username+'?start=book'}]]}
}
export async function publishGroupEntry(token,chat,{db=storage,send=telegram,owner=administratorId(),manual=false,channel=false,repair=false,refreshOnly=false}={}){
 if(!owner||!validGroup(chat))return {status:'not_bound'};
 const member=await send(token,'getChatMember',{chat_id:chat,user_id:owner});
 if(!['administrator','creator'].includes(member?.status))return {status:'owner_not_admin'};
 const bot=await send(token,'getMe');
 if(!bot?.username||!/^\w{3,64}$/.test(bot.username)||!Number.isSafeInteger(bot.id))return {status:'bot_unknown'};
 const path=entryPath(token,chat),old=await db.read(path);
 if(refreshOnly&&!Number.isSafeInteger(old?.profile?.messageId))return {status:'not_bound'};
 if(old?.profile?.status==='pinned'&&!manual&&old.profile.menuVersion===menuVersion)return {status:'already_pinned',messageId:old.profile.messageId};
 const repairAt=repair&&Date.now()-(old?.profile?.repairAt||0)>600000?Date.now():old?.profile?.repairAt;
 const fresh=repair&&repairAt!==old?.profile?.repairAt;
 let mid=fresh?undefined:old?.profile?.messageId,etag=old?.etag;
 const repairMeta={menuVersion,...(repairAt?{repairAt}:{})};
 const text=channel?entryText.replace('в общей группе','в публикациях канала'):entryText;
 if(!Number.isSafeInteger(mid)){
  // A send with unknown outcome must not repeat automatically.
  if(old?.profile?.status==='sending')return {status:'send_uncertain'};
  const reserved=await db.write(path,{status:'sending',...repairMeta},etag,730);
  // Read after reserve to get the current ETag, even when the mock SDK returns no ETag.
  const current=await db.read(path);etag=current?.etag||reserved?.etag;
  const message=await send(token,'sendMessage',{chat_id:chat,text,reply_markup:entryKeyboard(bot.username),disable_notification:true,link_preview_options:{is_disabled:true}});
  if(!Number.isSafeInteger(message?.message_id)||repair&&(message.chat?.id!==chat||message.text!==text))return {status:'send_uncertain'};
  mid=message.message_id;
  await db.write(path,{status:'posted',messageId:mid,...repairMeta},etag,730);etag=(await db.read(path))?.etag;
 }
 // Upgrade the known message in place, never create a duplicate on deploy.
 if(!fresh&&Number.isSafeInteger(old?.profile?.messageId)&&old.profile.menuVersion!==menuVersion){
  try{
   const updated=await send(token,'editMessageText',{chat_id:chat,message_id:mid,text,reply_markup:entryKeyboard(bot.username),link_preview_options:{is_disabled:true}});
   if(updated!==true&&updated?.message_id!==mid)return {status:'edit_unconfirmed'};
  }catch{
   const current=await send(token,'getChat',{chat_id:chat});
   if(current?.pinned_message?.message_id!==mid||current.pinned_message.text!==text)return {status:'edit_failed'};
  }
 }
 // Telegram allows multiple pins; don't remove any previous pins.
 try{
  const pinned=await send(token,'pinChatMessage',{chat_id:chat,message_id:mid,disable_notification:true});
  if(pinned!==true)return {status:'posted_not_pinned'};
 }catch{return {status:'posted_not_pinned'}}
 await db.write(path,{status:'pinned',messageId:mid,...repairMeta},etag,730);
 return {status:'pinned',messageId:mid};
}
export async function publishBoundEntry(token,{db=storage,send=telegram,owner=administratorId()}={}){
 const daily='daily/v1/'+createHmac('sha256',token).update('telegram-daily-group').digest('hex')+'.json';
 const bound=(await db.read(daily))?.profile;
 if(!owner||!bound||bound.owner!==owner||!validGroup(bound.chatId))return {status:'not_bound'};
 // The daily binding identifies the main group even when articles use a separate topic.
 return publishGroupEntry(token,bound.chatId,{db,send,owner,channel:bound.chatType==='channel'});
}

// Called from production setup only; updates existing bound private-channel menu.
export async function refreshBoundChannelEntry(token,{db=storage,send=telegram,owner=administratorId()}={}){
 const bound=await getBoundDestination(token,db);
 if(!owner||bound?.owner!==owner||bound.chatType!=='channel')return {status:'not_bound'};
 if(await verifyPrivateChannel(token,bound.chatId,owner,send)!=='verified')return {status:'not_verified'};
 return publishGroupEntry(token,bound.chatId,{db,send,owner,channel:true,refreshOnly:true});
}


// Remove only the bot's previously tracked menu, never other messages or pins.
export async function removeLegacyEntry(token,chat,{db=storage,send=telegram,owner=administratorId()}={}){
 if(!owner||!validGroup(chat))return {status:'not_bound'};
 const old=await db.read(entryPath(token,chat)),mid=old?.profile?.messageId;
 if(!Number.isSafeInteger(mid))return {status:'not_found'};
 if(old.profile.status==='removed')return {status:'removed'};
 const member=await send(token,'getChatMember',{chat_id:chat,user_id:owner});
 if(!['administrator','creator'].includes(member?.status))return {status:'owner_not_admin'};
 const target={chat_id:chat,message_id:mid};
 let deleted=false,unpinned=false;
 try{deleted=await send(token,'deleteMessage',target)===true;}catch{}
 if(!deleted){
  try{unpinned=await send(token,'unpinChatMessage',target)===true;}catch{}
  try{await send(token,'editMessageReplyMarkup',{...target,reply_markup:{inline_keyboard:[]}});}catch{}
 }
 if(deleted||unpinned)await db.write(entryPath(token,chat),{...old.profile,status:'removed'},old.etag,730);
 return {status:deleted?'deleted':unpinned?'unpinned':'cleanup_unconfirmed'};
}
export async function removeBoundLegacyEntry(token,{db=storage,send=telegram,owner=administratorId()}={}){
 const bound=await getBoundDestination(token,db);
 if(!owner||bound?.owner!==owner)return {status:'not_bound'};
 return removeLegacyEntry(token,bound.chatId,{db,send,owner});
}
