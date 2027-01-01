import {measureMiniapp,markMiniappAction,markMiniappDegraded} from '../lib/performance.mjs';
import {starsAction} from '../lib/gforce-stars.mjs';
import {telegram} from '../lib/bot.mjs';
import {vpnAction,VPNError} from '../lib/gforce.mjs';
import {PersonalError} from '../lib/personal.mjs';
import {administratorId} from '../lib/privacy.mjs';
import {storage} from '../lib/memory.mjs';
import {clubPath} from '../lib/club.mjs';
import {memoryAction,coachMemory,MemoryError} from '../lib/sport-memory.mjs';
import {boundedBody,parseJsonBody,RequestBodyError} from '../lib/request-body.mjs';
import {communityAction,CommunityError} from '../lib/community.mjs';
import {aiProgramAction} from '../lib/ai-program.mjs';
import {planSolo,journalDashboardRead,journalHistory,journalAction,coachJournalSave,JournalError} from '../lib/journal.mjs';
import {validateInitData,miniDashboard,miniAction,limitedDashboard} from '../lib/miniapp.mjs';
import {coachExercises} from '../lib/coach-exercises.mjs';
import {coachAIUsage,coachDashboardRead,coachFinanceHistory,coachAction,coachClientPhoto,coachStrengthProgress,coachAthleteProgress,coachTemplateAI,coachRefineDay,coachWeeklyReport,coachReportMessage,coachInsights,coachWeekAI,CoachError} from '../lib/coachapp.mjs';
import {hyroxDashboard,hyroxAction,HyroxError} from '../lib/hyrox.mjs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default {fetch(request){return measureMiniapp(async()=>{
 if(request.method!=='POST'||process.env.VERCEL_ENV!=='production')return json({error:'Unavailable'},405);
 const token=process.env.TELEGRAM_BOT_TOKEN;
 try{
  const raw=await boundedBody(request,32768),body=parseJsonBody(raw),user=validateInitData(body.initData,token);
  if(['vpn_node','vpn_claim','vpn_bundle_claim','vpn_bundle_sync'].includes(body.action)&&token&&raw.length<=32768){
   // Record only the fixed operation, HTTP status and timings; no ticket, public key, token or account data.
   if(body.action==='vpn_bundle_claim'||body.action==='vpn_bundle_sync')markMiniappAction(body.action);
   return json(await vpnAction({token,owner:administratorId(),db:storage,clubPath:clubPath(token),body,secret:request.headers.get('authorization')}));
  }
  if(!user)return json({error:'Открой приложение заново из Telegram.'},401);
  markMiniappAction(body.action);
  // Only signed owner program/photo submissions can use the larger bounded payload.
  if(raw.length>12000&&!(body.action==='coach_action'&&(['training_plan','hyrox_plan','template_write'].includes(body.op)&&Array.isArray(body.days)||['card_photo_set','week_plan_save'].includes(body.op)&&user.id===administratorId())||body.action==='coach_exercises'&&body.op==='save'&&user.id===administratorId()||body.action==='coach_template_ai'&&body.mode==='refine'&&user.id===administratorId()||body.action==='coach_journal_save'&&user.id===administratorId()))return json({error:'Слишком большой запрос.'},400);
  if(body.action==='vpn'){
   // Only use the user object from the already validated Telegram payload.
   if(['stars_buy','stars_cancel'].includes(body.op))return json(await starsAction(token,storage,telegram,user.id,body));
   const signed=JSON.parse(new URLSearchParams(body.initData).get('user'));
   const name=typeof signed.first_name==='string'?signed.first_name.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,48):'';
   return json(await vpnAction({token,id:user.id,name,owner:administratorId(),db:storage,clubPath:clubPath(token),body}));
  }
  if(['ai_program_generate','ai_program_delete','ai_program_append','ai_program_save_day'].includes(body.action))return json(await aiProgramAction(token,user.id,body.action,body));
  if(body.action==='coach_journal_save')return json(await coachJournalSave(token,user.id,body));
  if(body.action==='journal_dashboard')return json(await journalDashboardRead(token,user.id,body.knownRevision));
  if(body.action==='journal_history')return json({journal:await journalHistory(token,user.id)});
  if(['journal_save','journal_delete'].includes(body.action))return json(await journalAction(token,user.id,body.action,body));
  if(body.action==='hyrox_dashboard')return json({hyrox:await hyroxDashboard(token,user.id)});
  if(['hyrox_save','hyrox_delete','hyrox_wod','hyrox_plan_save','hyrox_custom_save','hyrox_race_date'].includes(body.action))return json(await hyroxAction(token,user.id,body.action,body));
  if(body.action==='sport_memory')return json({memory:await memoryAction(token,user.id,body)});
  if(body.action==='coach_memory')return json(await coachMemory(token,user.id,body.code));
  if(body.action==='coach_exercises')return json(await coachExercises(token,user.id,body));
  if(body.action==='coach_template_ai')return json(await coachTemplateAI(token,user.id,body));
  if(body.action==='coach_refine_day')return json(await coachRefineDay(token,user.id,body));
  if(body.action==='coach_client_photo')return json(await coachClientPhoto(token,user.id,body.code,{checkOnly:body.checkOnly===true,versioned:body.versioned===true,knownRevision:typeof body.knownRevision==='string'?body.knownRevision:null}));
  if(body.action==='coach_athlete_progress')return json(await coachAthleteProgress(token,user.id,body));
  if(body.action==='coach_strength_progress')return json(await coachStrengthProgress(token,user.id,body.code,storage,Date.now(),{versioned:body.versioned===true,knownRevision:typeof body.knownRevision==='string'?body.knownRevision:null}));
  if(body.action==='coach_report_message')return json(await coachReportMessage(token,user.id,body));
  if(body.action==='coach_weekly_report')return json(await coachWeeklyReport(token,user.id,body.code,body.period));
  if(body.action==='coach_week_ai')return json(await coachWeekAI(token,user.id,body));
  if(body.action==='coach_insights')return json(await coachInsights(token,user.id,body));
  if(body.action==='coach_ai_usage')return json({usage:await coachAIUsage(token,user.id,body.period)});
  if(body.action==='coach_dashboard')return json(await coachDashboardRead(token,user.id,body.knownRevision));
  if(body.action==='coach_finance_history')return json(await coachFinanceHistory(token,user.id,body));
  if(body.action==='coach_action')return json(await coachAction(token,user.id,body));
  if(['community_dashboard','community_rank','community_coach','community_coach_strength','community_coach_journal','community_coach_hyrox','community_coach_body','community_coach_progress_photo','community_coach_photo','community_coach_recovery','community_coach_ai','community_recovery_save','community_recovery_clear','community_publish'].includes(body.action))return json(await communityAction(token,user.id,body.action,body));
  if(body.action==='dashboard'){
   try{return json({dashboard:await miniDashboard(token,user.id)})}
   catch{markMiniappDegraded();console.error('Dashboard unavailable, using local mode');return json({dashboard:limitedDashboard(token,user.id)})}
  }
  if(['solo_add','solo_remove','solo_done'].includes(body.action)){
   await planSolo(token,user.id,body);
   return json({dashboard:await miniDashboard(token,user.id),message:body.action==='solo_add'?'Занятие запланировано.':body.action==='solo_done'?'Занятие выполнено.':'Отметка удалена.'});
  }
  if(!['join','move','book','cancel','remind_on','remind_off'].includes(body.action))return json({error:'Неизвестное действие'},400);
  if(body.action==='join'&&body.consent!==true)return json({error:'Необходимо согласие'},400);
  return json(await miniAction(token,user.id,body.action,body.slot));
 }catch(e){if(e instanceof VPNError||e instanceof RequestBodyError)return json({error:e.message},e.status);if(e instanceof MemoryError||e instanceof CommunityError||e instanceof CoachError||e instanceof HyroxError||e instanceof JournalError||e instanceof PersonalError)return json({error:e.message},e.status);console.error('Mini app request failed',e instanceof TypeError?'type':e instanceof RangeError?'range':'request');return json({error:'Не удалось выполнить запрос. Обнови экран и попробуй ещё раз.'},503)}
})}};
