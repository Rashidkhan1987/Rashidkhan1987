import {meteredGatewayFetch} from '../lib/ai-usage.mjs';
import {coachContactRoute,coachContactUpdate} from '../lib/coach-contacts.mjs';
import {starsUpdate} from '../lib/gforce-stars.mjs';
import {memoryAction,memoryNotice,strengthContext} from '../lib/sport-memory.mjs';
import {appHereCommand,appStartCommand,pinGroupApp} from '../lib/group-app.mjs';
import {miniButton} from '../lib/app-link.mjs';
import {workoutRoute,replyWorkout} from '../lib/workout-publish.mjs';
import {memberAccess,claimConsultation} from '../lib/access.mjs';
import {channelRequest,connectChannel,channelResult,channelPicker} from '../lib/channel.mjs';
import {removeLegacyEntry} from '../lib/entry.mjs';
import {clubUpdate,bookingRoute} from '../lib/club.mjs';
import {fitnessEnabledFor,fitnessUpdate,fitnessMenu,getFitnessContext,reserveAI} from '../lib/fitness.mjs';
import { verify, telegram, question, welcome, answer, localConsultationReply } from '../lib/bot.mjs';
import {profilePath,memoryCommand,handleMemory,storage,safeProfile,rememberTopic} from '../lib/memory.mjs';
import {dialogPath,dialogCommand,handleDialog,priorReply,rememberReply,quotedReply,contextMenu,contextSettings} from '../lib/dialog.mjs';
import {administratorId,personalChat,coachRequest,coachUrl,sharePath,shareCommand,handleShare,copyConsultation} from '../lib/privacy.mjs';
import {menuAction,memoryTerms,removeMenu} from '../lib/menu.mjs';
import {bindDaily,isDailyBind} from '../lib/daily.mjs';
export default { async fetch(request) {
 if(request.method!=='POST') return Response.json({service:'fitness-ai-bot',ready:true});
 const token=process.env.TELEGRAM_BOT_TOKEN;
 if(!verify(token, request.headers.get('x-telegram-bot-api-secret-token'))) return new Response('Unauthorized',{status:401});
 try {
  const update=await request.json();
  if(await starsUpdate(token,storage,telegram,update))return new Response('OK');
  const message=update.message;
  if(coachContactRoute(message)&&await coachContactUpdate(message,token))return new Response('OK');
  if(channelRequest(message)){
   if(message.from?.id!==administratorId()||!personalChat(message))return new Response('OK');
   let result;
   try{result=await connectChannel(message,token);}catch(e){console.error('Channel setup unavailable:',e.message?.startsWith('telegram_')?e.message:'internal');result={status:'error'};}
   console.info('Channel setup status:',result.status);
   await telegram(token,'sendMessage',{chat_id:message.from.id,text:channelResult(result),reply_markup:result.status==='choose_channel'?channelPicker:removeMenu,link_preview_options:{is_disabled:true}});
   return new Response('OK');
  }
  if(appStartCommand(message?.text)&&personalChat(message)){
   await telegram(token,'sendMessage',{chat_id:message.chat.id,text:'Gsport Fitness',reply_markup:{inline_keyboard:[[miniButton]]}});
   return new Response('OK');
  }
  const cb=update.callback_query;
  if(workoutRoute(update)){if(await replyWorkout(update,token))return new Response('OK');if(cb)return new Response('OK');}
  if(cb&&typeof cb.data==='string'&&cb.data.startsWith('context:')){
   const chat=cb.message?.chat,id=cb.from?.id;
   if(chat?.type!=='private'||chat.id!==id||!Number.isSafeInteger(id))return new Response('OK');
   await telegram(token,'answerCallbackQuery',{callback_query_id:cb.id});
   const dp=dialogPath(token,id,id);
   if(cb.data==='context:skip')return new Response('OK');
   if(cb.data==='context:on'){await memoryAction(token,id,{op:'enable',confirm:true});await telegram(token,'sendMessage',{chat_id:id,text:'✅ Спортивная память включена. Буду учитывать выбранные параметры и общие темы вопросов. Для точного продолжения нажми «Ответить» на мой совет.',reply_markup:contextSettings});}
   else if(cb.data==='context:off'){await handleDialog('dialog_off',dp);await handleMemory({name:'forget'},profilePath(token,id,id));await telegram(token,'sendMessage',{chat_id:id,text:'Контекст и память фитнес-параметров выключены и удалены. Дневники не затронуты.',reply_markup:contextSettings});}
   else if(cb.data==='context:settings')await telegram(token,'sendMessage',{chat_id:id,text:memoryNotice+' Открой приложение → Профиль → Память ИИ.',reply_markup:{inline_keyboard:[...contextMenu.inline_keyboard,[{text:'Редактировать в приложении',web_app:miniButton.web_app}],[{text:'Удалить контекст и память профиля',callback_data:'context:off'}]]}});
   return new Response('OK');
  }
  const v2=fitnessEnabledFor(update.callback_query?.from?.id||message?.from?.id);
  if(bookingRoute(update)){
   const user=update.callback_query?.from||message?.from,chat=update.callback_query?.message?.chat||message?.chat;
   if(chat?.type!=='private'||chat.id!==user?.id)return new Response('OK');
   try{if(await clubUpdate(update,token,{bookingOnly:!v2}))return new Response('OK');}
   catch{console.error('Booking unavailable');await telegram(token,'sendMessage',{chat_id:user.id,text:'Расписание временно недоступно. Попробуй позже или свяжись с тренером: '+coachUrl});return new Response('OK');}
  }
  if(v2&&(update.callback_query||message?.chat?.type==='private')){
   try{if(await clubUpdate(update,token)||await fitnessUpdate(update,token))return new Response('OK');}
   catch{console.error('Fitness feature unavailable');const u=update.callback_query?.from||message?.from;
    const chat=update.callback_query?.message?.chat||message?.chat;
    if(chat?.type==='private'&&chat.id===u?.id)try{await telegram(token,'sendMessage',{chat_id:chat.id,text:'Раздел временно недоступен. Попробуй позже или напиши «Меню».',reply_markup:fitnessMenu});}catch{}
    return new Response('OK');}
  }
  if(!message || !message.chat?.id || !message.message_id) return new Response('OK');
  const isGroup=['group','supergroup'].includes(message.chat.type);
  if(isGroup) console.info('Group message received:',message.from?.is_bot?'bot_sender':'human_sender',typeof message.text==='string'?'text':'nontext');
  if(message.from?.is_bot) return new Response('OK');
  if(isGroup){
   // Group is a publication-only destination. Only the verified owner may bind it.
   if(message.from?.id!==administratorId()||!/^\/(?:daily_bind|app_here)(?:@\w+)?$/i.test(String(message.text||'').trim()))return new Response('OK');
   const bot=await telegram(token,'getMe');
   if(appHereCommand(message.text,bot.username)){
    const result=await pinGroupApp(token,message.chat.id,{manual:true});
    if(!['pinned','already_pinned'].includes(result.status)){
     try{await telegram(token,'sendMessage',{chat_id:message.from.id,text:'Не удалось закрепить кнопку Gsport Fitness. Проверь права бота на закрепление сообщений.'});}catch{}
    }
    return new Response('OK');
   }
   if(isDailyBind(message.text,bot.username)&&await bindDaily(message,token)){
    try{await removeLegacyEntry(token,message.chat.id);}catch{console.warn('Legacy menu cleanup unavailable');}
    await telegram(token,'sendMessage',{chat_id:message.from.id,text:'✅ Рубрика аминокислот подключена к группе. Ежедневно в 08:00 по Сахалину.'});
   }
   return new Response('OK');
  }
  if(!personalChat(message))return new Response('OK');
  const bot=await telegram(token,'getMe');
  if(coachRequest(message.text)){
   await telegram(token,'sendMessage',{chat_id:message.chat.id,text:'Напиши тренеру в личный чат: '+coachUrl,reply_markup:removeMenu});
   return new Response('OK');
  }
  const admin=administratorId();
  const sp=sharePath(token,message.from.id);
  const action=menuAction(message.text);
  const dp=dialogPath(token,message.chat.id,message.from?.id);
  const path=profilePath(token,message.chat.id,message.from?.id);
  if(action==='menu'||question(message,bot.username)?.welcome){
   await telegram(token,'sendMessage',{chat_id:message.chat.id,text:welcome+'\n\nЧтобы я учитывал твои цели и спортивные предпочтения, открой память ИИ.',reply_markup:contextSettings});
   return new Response('OK');
  }
  if(action==='memoryOn'){
   await telegram(token,'sendMessage',{chat_id:message.chat.id,text:memoryTerms,reply_markup:removeMenu});
   return new Response('OK');
  }
  if(action==='memoryConsent'||action==='memoryOff'){
   const enabling=action==='memoryConsent';
   const results=await Promise.allSettled([
    handleMemory({name:enabling?'memory_on':'forget'},path),
    handleDialog(enabling?'dialog_on':'dialog_off',dp)
   ]);
   const complete=results.every(r=>r.status==='fulfilled');
   const result=complete?(enabling?'Память профиля и краткая память диалога включены. Просто продолжай задавать вопросы.':'Память профиля и диалога выключена и удалена. Настройка передачи администратору не изменена.'):'Не удалось изменить обе настройки памяти. '+results.map((r,i)=>(i===0?'Профиль: ':'Диалог: ')+(r.status==='fulfilled'?(enabling?'включён':'выключен'):'не удалось изменить')).join('\n')+'. Попробуй ещё раз.';
   await telegram(token,'sendMessage',{chat_id:message.chat.id,text:result,reply_markup:removeMenu});
   return new Response('OK');
  }
  const shareAction={shareOn:'share_on',shareConfirm:'share_confirm',shareOff:'share_off'};
  const sc=shareAction[action]||shareCommand(message.text,bot.username);
  if(sc){
   let result;
   try{result=sc==='myid'?'Твой Telegram ID: '+message.from.id:await handleShare(sc,sp,admin)}catch{console.error('Share command failed');result='Настройки передачи временно недоступны. Попробуй позже.';}
   const confirm=sc==='share_on'&&result.includes('/share_confirm');
   if(confirm)result=result.replace('отправь /share_confirm','напиши «Согласен на передачу»');
   await telegram(token,'sendMessage',{chat_id:message.chat.id,text:result,reply_markup:removeMenu});
   return new Response('OK');
  }
  const cmd=memoryCommand(message.text,bot.username);
  const dc=dialogCommand(message.text,bot.username);
  const thread=message.message_thread_id||0;
  const q=cmd||dc?{memory:true}:question(message,bot.username);
  if(isGroup) console.info('Group routing:',q?'accepted':'ignored');
  if(!q) return new Response('OK');
  let result=welcome, dialogOld=null, saveDialog=false;
  if(dc){
   try{result=await handleDialog(dc,dp)}catch{console.error('Dialog command failed');result='Краткая память сейчас недоступна. Попробуй позже или нажми «Ответить» на предыдущее сообщение.';}
  } else if(cmd) {
   try { result=await handleMemory(cmd,path); if(cmd.name==='forget'){if(dp)await handleDialog('dialog_off',dp);await handleShare('share_off',sp,admin);} } catch { console.error('Memory command failed');result='Память сейчас недоступна. Попробуй позже. Обычные консультации работают.'; }
  } else if(!q.welcome && q.text) {
   const local=localConsultationReply(q.text);
   if(local){await telegram(token,'sendMessage',{chat_id:message.chat.id,text:local,reply_markup:v2?fitnessMenu:contextSettings});return new Response('OK');}
   const access=await memberAccess(token,message.from.id);
   if(access!=='allowed'){
    await telegram(token,'sendMessage',{chat_id:message.chat.id,text:access==='denied'?'ИИ-консультации доступны участникам Gsport Fitness. Вступи в подключённую группу или канал. Связь с тренером: '+coachUrl:'Не удалось проверить участие в клубе. Попробуй позже или свяжись с тренером: '+coachUrl,reply_markup:v2?fitnessMenu:contextSettings});
    return new Response('OK');
   }
   const claim=await claimConsultation(token,update.update_id);
   if(claim==='duplicate')return new Response('OK');
   if(claim!=='claimed')return new Response('Retry',{status:503});
   let old=null;
   if(dp)try{dialogOld=await storage.read(dp)}catch{console.error('Dialog read unavailable');}
   const history=[];
   if(dialogOld?.profile?.version===2){try{await storage.remove(dp,dialogOld.etag);}catch{console.error('Legacy dialog cleanup unavailable');}dialogOld=null;}
   const reference=quotedReply(message,bot.username)||(!history.length?priorReply(dialogOld?.profile,thread):null);
   if(path)try{old=await storage.read(path)}catch{console.error('Memory read unavailable');}
   try {
    let context=safeProfile(old?.profile);
    if(!await reserveAI(token,message.from.id,'text',storage,new Date(),{accessChecked:true})){await telegram(token,'sendMessage',{chat_id:message.chat.id,text:'Лимит ИИ-консультаций исчерпан или сервис временно недоступен. Связь с тренером доступна.',reply_markup:v2?fitnessMenu:contextSettings});return new Response('OK');}
    if(v2){
     const profileV2=await getFitnessContext(token,message.from.id);
     if(profileV2)context={...context,fitnessProfile:{...profileV2,...context?.attrs}};
    }
    if(context&&/тренир|нагруз|восстанов|силов|прогресс|подход|повтор|упражнен|дневник|программ|рабоч.{0,4} вес|присед|жим|тяг[аиу]/i.test(q.text)){
     const summary=await strengthContext(token,message.from.id,old).catch(()=>null);
     if(summary)context.strength=summary;
    }
    result=await answer(q.text,process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN,meteredGatewayFetch(fetch,{token,db:storage,kind:'consultation'}),context,q.screen===true,reference,history);
    if(result===null){if(isGroup)console.info('Group routing: semantic ignored');return new Response('OK');}
    saveDialog=true;
    if(path&&old)try{await rememberTopic(path,old,q.text)}catch{console.error('Memory update unavailable');}
   }
   catch(error) { console.error('AI request failed:',error.message); if(q.uncertain)return new Response('OK'); result='Извините, ИИ временно недоступен. Попробуйте позже. При медицинских вопросах обратитесь к врачу.'; }
  }
  if(saveDialog&&dialogOld)try{if(dialogOld.profile.version===1)await rememberReply(dp,dialogOld,result,thread)}catch{console.error('Dialog update unavailable');result+='\n\n⚠️ Не удалось сохранить этот ответ в памяти. Чтобы продолжить, нажми «Ответить» на сообщение.';}
  await telegram(token,'sendMessage',{chat_id:message.chat.id,text:result,reply_markup:v2?fitnessMenu:contextSettings,reply_parameters:{message_id:message.message_id,allow_sending_without_reply:true},...(message.message_thread_id?{message_thread_id:message.message_thread_id}:{})});
  if(isGroup) console.info('Group reply delivered');
  if(saveDialog&&admin)try{await copyConsultation(token,admin,message.from.id,q.text,result)}catch{console.error('Admin copy unavailable');}
  return new Response('OK');
 } catch(error) { console.error('Webhook processing failed:',error.message?.startsWith('telegram_')?error.message:'internal'); return new Response('Retry',{status:503}); }
}};
