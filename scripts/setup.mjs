import {miniUrl} from '../lib/app-link.mjs';
import {backupBusiness} from '../lib/backup.mjs';
import {publishBoundEntry,refreshBoundChannelEntry} from '../lib/entry.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {telegram,secretFor,webhookUrl,answer} from '../lib/bot.mjs';
import {probeMemory} from '../lib/memory.mjs';
import {createHash} from 'node:crypto';
import {administratorId} from '../lib/privacy.mjs';
import {socialFailureCode,SocialStorageError,probeSocialDeletion,socialId,socialState,socialAction} from '../lib/social.mjs';
const status={service:'fitness-ai-bot',telegram:'not_checked',ai:'not_checked'};
const token=process.env.TELEGRAM_BOT_TOKEN;
if(process.env.VERCEL_ENV==='production' && token){
 try {
  const bot=await telegram(token,'getMe');
  status.group_messages_enabled=bot.can_read_all_group_messages===true;
  const existing=await telegram(token,'getWebhookInfo');
  if(existing.url && existing.url!==webhookUrl){status.telegram='existing_webhook_preserved';}
  else {
   await telegram(token,'setWebhook',{url:webhookUrl,secret_token:secretFor(token),allowed_updates:['message','callback_query'],max_connections:5,drop_pending_updates:false});
   const current=await telegram(token,'getWebhookInfo');
   status.telegram=current.url===webhookUrl?'webhook_registered':'registration_unconfirmed';
   status.bot_username=bot.username;
  }
 } catch(e){status.telegram='connection_failed';console.error('Telegram setup failed:',e.message?.startsWith('telegram_')?e.message:'network');}
 try{await telegram(token,'setChatMenuButton',{menu_button:{type:'web_app',text:'Gsport Fitness',web_app:{url:miniUrl}}});status.miniApp='menu_registered';console.log('Mini App menu registered')}catch{status.miniApp='menu_failed';console.error('Mini App menu setup failed')}
 try{const b=await backupBusiness(token);status.backup=b.status;console.log('Business backup:',b.status)}catch{status.backup='failed';console.error('Business backup failed')}
 if(process.env.FITNESS_ENTRY_PIN_ON_DEPLOY==='1'){
  try{status.entry=(await publishBoundEntry(token)).status;console.log('Group entry status:',status.entry)}catch{status.entry='error';console.error('Group entry setup failed');}
 }
 try{status.channelMenu=(await refreshBoundChannelEntry(token)).status;console.log('Channel menu setup status:',status.channelMenu)}catch{status.channelMenu='error';console.error('Channel menu setup failed');}
 try{await probeMemory();status.memory='verified';}catch(e){status.memory='unavailable';console.error('Private storage create/update/delete check failed',socialFailureCode(new SocialStorageError('probe',e)));}
 try{await probeSocialDeletion();status.socialDeletion='verified';console.log('Social deletion smoke test: verified');}catch(e){status.socialDeletion='failed';console.error('Social deletion smoke test failed',socialFailureCode(e));throw Error('Social storage verification failed; preserve current deployment');}
 // One-off repair for the exact already-confirmed owner photo. No private text,
 // identifiers or image data are emitted. A fixed cutoff prevents future matches.
 // Remove this block immediately after the production repair is checked.
 if(status.socialDeletion==='verified'){
  try{
   const admin=administratorId();
   if(admin){
    const {s}=await socialState(token),author=socialId(token,admin);
    const matches=s.messages.filter(m=>m.author===author&&m.room==='feed'&&!m.reply&&m.media==='image/jpeg'&&m.at>=Date.parse('2026-12-19T00:00:00Z')&&m.at<=Date.parse('2026-12-20T04:22:00Z')&&createHash('sha256').update(m.text||'').digest('hex')==='f497f52c39d58f5f5fe237e25efcf11e69d804f846dc0b4deca729aed1ba33ad');
    if(matches.length===1){
     const message=matches[0].id,result=await socialAction(token,admin,'delete',{message});
     const view=await socialAction(token,admin,'messages',{room:'feed'});
     if(!result.ok||view.messages.some(m=>m.id===message))throw Error('repair_not_verified');
     console.log('Requested owner photo repair:',result.attachmentsRemoved?'verified':'hidden_media_cleanup_pending',result.compacted?'index_compacted':'index_compaction_deferred');
    }else console.log('Requested owner photo repair: no unique match; no changes');
   }else console.log('Requested owner photo repair: no owner configured; no changes');
  }catch(e){console.error('Requested owner photo repair failed:',socialFailureCode(e))}
 }
 const auth=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN;
 if(auth){
  try{await answer('Ответь одним словом: готов.',auth);status.ai='verified';}
  catch(e){status.ai=e.message?.startsWith('ai_')?e.message:'connection_failed';}
 }else{status.ai='runtime_auth_required';}
}
await mkdir('public',{recursive:true});
await writeFile('public/status.json',JSON.stringify(status,null,2));
console.log('Fitness AI setup status:',status.telegram,status.ai);

