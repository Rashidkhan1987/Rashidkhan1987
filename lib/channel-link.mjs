import {createHash} from 'node:crypto';
import {telegram} from './bot.mjs';
import {getBoundDestination,verifyPrivateChannel} from './daily.mjs';
import {administratorId} from './privacy.mjs';
import {storage} from './memory.mjs';

export async function installChannelLink(token,{db=storage,send=telegram}={}){
 const owner=administratorId(),bound=await getBoundDestination(token,db);
 if(!owner||owner!==bound?.owner||bound.chatType!=='channel')return 'not_bound';
 const chat_id=bound.chatId;
 if(createHash('sha256').update(String(chat_id)).digest('hex')!=='0ff22860b4b4464b83ab4fb0e6e13a07fee49145cbba44a7f9910837210332bc')return 'different_channel';
 const check=await verifyPrivateChannel(token,chat_id,owner,send);
 if(check!=='verified')return check;
 const bot=await send(token,'getMe');
 if(!bot.has_main_web_app||!/^\w+$/.test(bot.username))return 'no_direct_link';
 const url='https://t.me/'+bot.username+'?startapp';
 const chat=await send(token,'getChat',{chat_id});
 if(chat.id!==chat_id||chat.type!=='channel'||chat.title?.trim().toLowerCase()!=='gsport fitness'||chat.username)return 'different_channel';
 const before=chat.description??'';
 if(before.split(/\s+/).includes(url))return 'verified';
 const prefix=before?before+'\n\n':'';
 const description=[prefix+'📱 Открыть Gsport Fitness\n'+url,prefix+url].find(s=>s.length<=255);
 if(!description)return 'too_long';
 if(await send(token,'setChatDescription',{chat_id,description})!==true)return 'unconfirmed';
 const after=await send(token,'getChat',{chat_id});
 return after.id===chat_id&&after.description===description?'verified':'unconfirmed';
}
