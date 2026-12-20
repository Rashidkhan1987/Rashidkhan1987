import {createHmac} from 'node:crypto';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {administratorId} from './privacy.mjs';
import {getBoundDestination,verifyPrivateChannel} from './daily.mjs';

const pathFor=(token,id)=>'group-app/v1/'+createHmac('sha256',token).update('group-app:'+id).digest('hex')+'.json';
export const appHereCommand=(text,username)=>{
 const m=String(text||'').trim().match(/^\/app_here(?:@([a-zA-Z0-9_]+))?$/i);
 return !!m&&(!m[1]||m[1].toLowerCase()===username.toLowerCase());
};
export const appStartCommand=text=>/^\/start(?:@\w+)?\s+app$/i.test(String(text||'').trim());
export function appGroupKeyboard(bot){
 // Telegram's native web_app keyboard is private-only. Direct Mini App deep links
 // work in groups if BotFather has configured the Main Mini App.
 const direct=bot.has_main_web_app===true;
 return {keyboard:{inline_keyboard:[[{text:'📱 Открыть приложение',url:'https://t.me/'+bot.username+(direct?'?startapp':'?start=app')}]]},direct};
}
export async function pinGroupApp(token,chatId,{db=storage,send=telegram,owner=administratorId(),manual=false}={}){
 if(!owner||!Number.isSafeInteger(chatId)||chatId>=0)return {status:'not_bound'};
 const chat=await send(token,'getChat',{chat_id:chatId});
 if(chat?.id!==chatId||!['group','supergroup','channel'].includes(chat.type))return {status:'not_group'};
 // Automatic setup must never add a pin to an unrecognized destination.
 if(!manual&&String(chat.title||'').trim().toLowerCase()!=='gsport fitness')return {status:'different_group'};
 if(chat.type==='channel'){
  const verified=await verifyPrivateChannel(token,chatId,owner,send);
  if(verified!=='verified')return {status:verified};
 }else{
  const member=await send(token,'getChatMember',{chat_id:chatId,user_id:owner});
  if(!['administrator','creator'].includes(member?.status))return {status:'owner_not_admin'};
 }
 const bot=await send(token,'getMe');
 if(!bot?.username||!/^\w{3,64}$/.test(bot.username))return {status:'bot_unknown'};
 const {keyboard,direct}=appGroupKeyboard(bot);
 const card={text:'📱 Открыть Gsport Fitness\n'+keyboard.inline_keyboard[0][0].url,reply_markup:keyboard,link_preview_options:{is_disabled:true}};
 const path=pathFor(token,chatId),old=await db.read(path);
 let mid=old?.profile?.messageId,etag=old?.etag;
 // Replace the original invisible channel card once. Keep its pin until the new one is confirmed.
 const replaceId=chat.type==='channel'&&mid===21&&old?.profile?.status==='pinned'&&chat.pinned_message?.message_id===mid&&(!chat.pinned_message?.text||chat.pinned_message.text==='Gsport Fitness')?mid:null;
 if(replaceId)mid=undefined;
 // The stored record is not proof that Telegram still has the pin.
 if(chat.pinned_message?.message_id===mid&&Number.isSafeInteger(mid)&&old?.profile?.direct===direct&&old?.profile?.status==='pinned'&&!(direct&&chat.pinned_message?.text?.includes('?start=app')))
  return {status:'already_pinned',direct,messageId:mid,pinConfirmed:true};
 if(old?.profile?.status==='sending')return {status:'send_uncertain'};
 const create=async()=>{
  // ETag compare-and-set prevents duplicate replacements from concurrent checks.
  await db.write(path,{status:'sending'},etag,730);
  etag=(await db.read(path))?.etag;
  let sent;
  try{sent=await send(token,'sendMessage',{chat_id:chatId,...card,disable_notification:true})}
  catch(e){
   if(e.telegramRejected===true){await db.write(path,{status:'retry'},etag,730);return false;}
   // Unknown send outcome must not create a duplicate.
   return false;
  }
  if(!Number.isSafeInteger(sent?.message_id))return false;
  mid=sent.message_id;
  await db.write(path,{status:'posted',messageId:mid,direct},etag,730);
  etag=(await db.read(path))?.etag;
  return true;
 };
 if(!Number.isSafeInteger(mid)){
  if(!await create())return {status:'send_uncertain'};
 }else if(old?.profile?.direct!==direct||direct&&chat.pinned_message?.message_id===mid&&chat.pinned_message?.text?.includes("?start=app")){
  try{
   const changed=await send(token,'editMessageText',{chat_id:chatId,message_id:mid,...card});
   if(changed!==true&&changed?.message_id!==mid)return {status:'edit_unconfirmed'};
  }catch(e){
   if(e.telegramMessageMissing===true){if(!await create())return {status:'send_uncertain'};}
   else if(e.telegramNotModified!==true)return {status:'edit_unconfirmed'};
  }
 }
 // Re-pin the existing post unless Telegram explicitly says it was deleted.
 try {
  if(await send(token,'pinChatMessage',{chat_id:chatId,message_id:mid,disable_notification:true})!==true)return {status:'posted_not_pinned',direct,messageId:mid};
 }catch(e){
  if(e.telegramMessageMissing!==true)return {status:'posted_not_pinned',direct,messageId:mid};
  if(!await create())return {status:'send_uncertain'};
  try{if(await send(token,'pinChatMessage',{chat_id:chatId,message_id:mid,disable_notification:true})!==true)return {status:'posted_not_pinned',direct,messageId:mid};}
  catch{return {status:'posted_not_pinned',direct,messageId:mid};}
 }
 await db.write(path,{status:'pinned',messageId:mid,direct},etag,730);
 let pinConfirmed=false;
 try{const verified=await send(token,'getChat',{chat_id:chatId});pinConfirmed=verified?.pinned_message?.message_id===mid;}catch{}
 if(pinConfirmed&&replaceId&&mid!==replaceId){
  try{await send(token,'unpinChatMessage',{chat_id:chatId,message_id:replaceId});}catch{console.warn('Previous app pin retained');}
 }
 return {status:'pinned',direct,messageId:mid,pinConfirmed};

}
export async function pinBoundGroupApp(token,{db=storage,send=telegram,owner=administratorId()}={}){
 const bound=await getBoundDestination(token,db);
 if(!owner||bound?.owner!==owner)return {status:'not_bound'};
 return pinGroupApp(token,bound.chatId,{db,send,owner});
}
