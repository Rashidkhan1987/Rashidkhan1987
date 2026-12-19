import {createHmac} from 'node:crypto';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {administratorId} from './privacy.mjs';
import {getBoundDestination} from './daily.mjs';

// The actual active destination is authoritative, not a user-provided chat ID.
export async function memberAccess(token,id,{db=storage,send=telegram,env=process.env}={}){
 if(!Number.isSafeInteger(id)||id<=0)return 'denied';
 if(env.VERCEL_ENV!=='production'&&env.FITNESS_MEMBERS_ONLY!=='1')return 'allowed';
 const admin=administratorId(env.ADMIN_TELEGRAM_CHAT_ID||'');
 if(admin&&id===admin)return 'allowed';
 if(!admin)return 'unavailable';
 try{
  const bound=await getBoundDestination(token,db);
  if(!bound||bound.owner!==admin||!Number.isSafeInteger(bound.chatId)||bound.chatId>=0)return 'unavailable';
  const member=await send(token,'getChatMember',{chat_id:bound.chatId,user_id:id});
  if(['creator','administrator','member'].includes(member?.status)||member?.status==='restricted'&&member.is_member===true)return 'allowed';
  if(['left','kicked','restricted'].includes(member?.status))return 'denied';
  return 'unavailable';
 }catch{return 'unavailable'}
}

// Atomically reserve a Telegram update before the costly call. No questions or answers stored.
// If outcome is uncertain, don't repeat the model call or send another answer.
export async function claimConsultation(token,updateId,db=storage){
 if(!Number.isSafeInteger(updateId)||updateId<0)return process.env.VERCEL_ENV==='production'?'unavailable':'claimed';
 const hash=createHmac('sha256',token).update('consultation-update/v1:'+updateId).digest('hex');
 const path='consultation-updates/v1/'+hash+'.json';
 try{
  if(await db.read(path))return 'duplicate';
  try{await db.write(path,{claimedAt:Date.now()},undefined,3);return 'claimed'}
  catch{return await db.read(path)?'duplicate':'unavailable'}
 }catch{return 'unavailable'}
}
