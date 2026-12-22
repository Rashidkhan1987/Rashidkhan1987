import {installChannelLink} from '../lib/channel-link.mjs';
import {pinBoundGroupApp} from '../lib/group-app.mjs';
import {miniUrl} from '../lib/app-link.mjs';
import {backupBusiness} from '../lib/backup.mjs';
import {removeBoundLegacyEntry} from '../lib/entry.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {telegram,secretFor,webhookUrl,answer} from '../lib/bot.mjs';
import {clubPath} from '../lib/club.mjs';
import {storage,probeMemory} from '../lib/memory.mjs';
import {socialFailureCode,SocialStorageError,probeSocialDeletion} from '../lib/social.mjs';
const status={service:'fitness-ai-bot',telegram:'not_checked',ai:'not_checked'};
const token=process.env.TELEGRAM_BOT_TOKEN;
// Verify the destination independently before changing the active provider.
if(process.env.VERCEL_ENV==='production' && process.env.SUPABASE_SECRET_KEY){
 const {createSupabaseStorage}=await import('../lib/supabase.mjs');
 try{
  const active=process.env.GSPORT_STORAGE==='supabase';
  const destination=active?storage:createSupabaseStorage();
  await probeMemory(destination);
  if(active){
   const {randomUUID}=await import('node:crypto');
   const {miniDashboard}=await import('../lib/miniapp.mjs');
   const {journalDashboard,aiProgramPath}=await import('../lib/journal.mjs');
   const {administratorId}=await import('../lib/privacy.mjs');
   const fixture=randomUUID(), owner=administratorId();
   if(!owner)throw Error('probe_owner');
   const path=aiProgramPath(fixture,owner);
   const {etag}=await destination.write(path,{version:1,plan:{title:'probe'}},undefined,1);
   try{
    const other=owner===1?2:1;
    const [home,journal,guest]=await Promise.all([miniDashboard(fixture,owner),journalDashboard(fixture,owner),journalDashboard(fixture,other)]);
    if(!home.isOwner||home.limited||!journal.member||journal.aiPlan?.title!=='probe'||guest.aiPlan||guest.member)throw Error('probe_dashboard');
   }finally{await destination.remove(path,etag)}
   console.log('Supabase dashboard verified: owner, AI plan, isolation');
  }
  console.log('Supabase lifecycle verified');
 }catch(e){
  const reason=/^(storage_http_\d+|storage_invalid_response|supabase_config|supabase_server_key_required|probe_\w+|TimeoutError)$/.test(e.message)?e.message:'connection';
  throw Error('Supabase verification failed: '+reason);
 }
}
if(process.env.VERCEL_ENV==='production' && token){
 try {
  const bot=await telegram(token,'getMe');
  status.group_messages_enabled=bot.can_read_all_group_messages===true;
  const existing=await telegram(token,'getWebhookInfo');
  if(existing.url && existing.url!==webhookUrl){status.telegram='existing_webhook_preserved';}
  else {
   await telegram(token,'setWebhook',{url:webhookUrl,secret_token:secretFor(token),allowed_updates:['message','callback_query','pre_checkout_query'],max_connections:5,drop_pending_updates:false});
   const current=await telegram(token,'getWebhookInfo');
   status.starsWebhook=current.url===webhookUrl&&current.allowed_updates?.includes('pre_checkout_query')===true;status.telegram=current.url===webhookUrl?'webhook_registered':'registration_unconfirmed';
   status.bot_username=bot.username;
  }
 } catch(e){status.telegram='connection_failed';console.error('Telegram setup failed:',e.message?.startsWith('telegram_')?e.message:'network');}
 try{await telegram(token,'setChatMenuButton',{menu_button:{type:'web_app',text:'Gsport Fitness',web_app:{url:miniUrl}}});status.miniApp='menu_registered';console.log('Mini App menu registered')}catch{status.miniApp='menu_failed';console.error('Mini App menu setup failed')}
 // Ordinary deployments check availability without generating test writes or deletes.
 try{await storage.read(clubPath(token));status.memory='readable'}
 catch{status.memory='unavailable';console.warn('Storage unavailable; local training remains available')}
 if(status.memory==='readable'){
 try{const b=await backupBusiness(token);status.backup=b.status;console.log('Business backup:',b.status)}catch{status.backup='failed';console.error('Business backup failed')}
 try{status.entry=(await removeBoundLegacyEntry(token)).status;console.log('Legacy group menu cleanup:',status.entry)}catch{status.entry='error';console.error('Legacy menu cleanup failed');}
 try{const result=await pinBoundGroupApp(token);status.groupApp=result.status;if(typeof result.direct==='boolean')status.groupAppDirect=result.direct;if(typeof result.pinConfirmed==='boolean')status.groupAppPinConfirmed=result.pinConfirmed;console.log('Group app entry:',status.groupApp,result.messageId,result.pinConfirmed)}catch{status.groupApp='error';console.error('Group app entry failed');}
 try{status.channelLink=await installChannelLink(token)}catch(e){status.channelLink=e.message?.startsWith('telegram_setChatDescription_')?'write_denied':'error'}console.log('Channel link:',status.channelLink);
 }
 // Full lifecycle probes remain available for storage migrations and explicit checks.
 if(process.env.VERIFY_LIVE_STORAGE==='1'){
 try{await probeMemory();status.memory='verified';}catch(e){status.memory='unavailable';console.error('Private storage create/update/delete check failed',socialFailureCode(new SocialStorageError('probe',e)));}
 try{await probeSocialDeletion();status.socialDeletion='verified';console.log('Social deletion smoke test: verified');}catch(e){status.socialDeletion='failed';console.error('Social deletion smoke test failed',socialFailureCode(e));throw Error('Social storage verification failed; preserve current deployment');}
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
