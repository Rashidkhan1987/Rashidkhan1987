// In-memory, request-scoped diagnostics. No user identifiers, payloads, paths
// or additional storage calls. Cumulative RPC time may exceed elapsed time.
import {AsyncLocalStorage} from 'node:async_hooks';
import {performance} from 'node:perf_hooks';
const scope=new AsyncLocalStorage();
const actions=new Set([
 'dashboard','journal_dashboard','journal_history','journal_save','journal_delete',
 'hyrox_dashboard','hyrox_save','hyrox_delete','hyrox_wod','hyrox_plan_save','hyrox_custom_save','hyrox_race_date',
 'coach_dashboard','coach_action','coach_finance_history','coach_journal_save','coach_memory','coach_exercises',
 'coach_template_ai','coach_refine_day','coach_client_photo','coach_athlete_progress','coach_strength_progress',
 'coach_report_message','coach_weekly_report','coach_week_ai','coach_insights','coach_ai_usage',
 'ai_program_generate','ai_program_delete','ai_program_append','ai_program_save_day','sport_memory',
 'community_dashboard','community_rank','community_coach','community_coach_strength','community_coach_journal',
 'community_coach_hyrox','community_coach_body','community_coach_progress_photo','community_coach_photo',
 'community_coach_recovery','community_coach_ai','community_recovery_save','community_recovery_clear','community_publish',
 'solo_add','solo_remove','solo_done','join','move','book','cancel','remind_on','remind_off','vpn','vpn_bundle_claim','vpn_bundle_sync'
]);
const rounded=n=>Math.round(Math.max(0,n)*10)/10;
export function markMiniappAction(action){
 const state=scope.getStore();
 if(state&&actions.has(action))state.action=action;
}
export function markMiniappDegraded(){
 const state=scope.getStore();if(state)state.degraded=true;
}
export async function measureMiniapp(handler,{clock=()=>performance.now(),random=Math.random,log=line=>console.info(line)}={}){
 const state={clock,action:null,rpcCount:0,rpcMs:0,rpcErrors:0,batchCount:0,degraded:false};
 const start=clock();
 return scope.run(state,async()=>{
  const response=await handler();
  if(!state.action)return response;
  const ms=rounded(clock()-start),rpcMs=rounded(state.rpcMs);
  try{
   response.headers.set('Server-Timing',`app;dur=${ms}, dbsum;dur=${rpcMs};desc="Cumulative Supabase RPC time"`);
  }catch{/* Immutable response headers must not affect the request. */}
  try{
   if(state.action==='vpn_bundle_claim'||(state.action==='vpn_bundle_sync'&&response.status>=400)||ms>=1200||response.status>=500||state.degraded||random()<0.1){
    log('GSPORT_PERF '+JSON.stringify({action:state.action,status:response.status,ms,rpcCount:state.rpcCount,rpcMs,rpcErrors:state.rpcErrors,batchCount:state.batchCount,degraded:state.degraded}));
   }
  }catch{/* Diagnostics must never change request outcome. */}
  return response;
 });
}
export async function measureStorageRpc(batched,handler){
 const state=scope.getStore();
 if(!state)return handler();
 const start=state.clock();
 state.rpcCount++;
 if(batched)state.batchCount++;
 try{return await handler()}
 catch(error){state.rpcErrors++;throw error}
 finally{state.rpcMs+=Math.max(0,state.clock()-start)}
}
