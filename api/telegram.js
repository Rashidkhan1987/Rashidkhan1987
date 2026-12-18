import { verify, telegram, question, welcome, answer } from '../lib/bot.mjs';
import {profilePath,memoryCommand,handleMemory,storage,safeProfile,rememberTopic} from '../lib/memory.mjs';
import {dialogPath,dialogCommand,handleDialog,priorReply,rememberReply,quotedReply} from '../lib/dialog.mjs';
export default { async fetch(request) {
 if(request.method!=='POST') return Response.json({service:'fitness-ai-bot',ready:true});
 const token=process.env.TELEGRAM_BOT_TOKEN;
 if(!verify(token, request.headers.get('x-telegram-bot-api-secret-token'))) return new Response('Unauthorized',{status:401});
 try {
  const update=await request.json();
  const message=update.message;
  if(!message || !message.chat?.id || !message.message_id) return new Response('OK');
  const isGroup=['group','supergroup'].includes(message.chat.type);
  if(isGroup) console.info('Group message received:',message.from?.is_bot?'bot_sender':'human_sender',typeof message.text==='string'?'text':'nontext');
  if(message.from?.is_bot) return new Response('OK');
  const bot=await telegram(token,'getMe');
  const cmd=memoryCommand(message.text,bot.username);
  const dc=dialogCommand(message.text,bot.username);
  const dp=dialogPath(token,message.chat.id,message.from?.id);
  const thread=message.message_thread_id||0;
  const path=profilePath(token,message.chat.id,message.from?.id);
  const q=cmd||dc?{memory:true}:question(message,bot.username);
  if(isGroup) console.info('Group routing:',q?'accepted':'ignored');
  if(!q) return new Response('OK');
  let result=welcome, dialogOld=null, saveDialog=false;
  if(dc){
   try{result=await handleDialog(dc,dp)}catch{console.error('Dialog command failed');result='Краткая память сейчас недоступна. Попробуй позже или нажми «Ответить» на предыдущее сообщение.';}
  } else if(cmd) {
   try { result=await handleMemory(cmd,path); if(cmd.name==='forget'&&dp)await handleDialog('dialog_off',dp); } catch { console.error('Memory command failed');result='Память сейчас недоступна. Попробуй позже. Обычные консультации работают.'; }
  } else if(!q.welcome && q.text) {
   let old=null;
   if(dp)try{dialogOld=await storage.read(dp)}catch{console.error('Dialog read unavailable');}
   const reference=quotedReply(message,bot.username)||priorReply(dialogOld?.profile,thread);
   if(path)try{old=await storage.read(path)}catch{console.error('Memory read unavailable');}
   try { result=await answer(q.text,process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN,fetch,safeProfile(old?.profile),q.screen===true,reference);
    if(result===null){if(isGroup)console.info('Group routing: semantic ignored');return new Response('OK');}
    saveDialog=true;
    if(path&&old)try{await rememberTopic(path,old,q.text)}catch{console.error('Memory update unavailable');}
   }
   catch(error) { console.error('AI request failed:',error.message); if(q.uncertain)return new Response('OK'); result='Извините, ИИ временно недоступен. Попробуйте позже. При медицинских вопросах обратитесь к врачу.'; }
  }
  await telegram(token,'sendMessage',{chat_id:message.chat.id,text:result,reply_parameters:{message_id:message.message_id,allow_sending_without_reply:true},...(message.message_thread_id?{message_thread_id:message.message_thread_id}:{})});
  if(isGroup) console.info('Group reply delivered');
  if(saveDialog&&dialogOld)try{await rememberReply(dp,dialogOld,result,thread)}catch{console.error('Dialog update unavailable');}
  return new Response('OK');
 } catch(error) { console.error('Webhook processing failed:',error.message?.startsWith('telegram_')?error.message:'internal'); return new Response('Retry',{status:503}); }
}};