// Aggregate operational metrics only. No client identifiers, prompts, responses,
// model request IDs or keys are retained. A failed metrics write never retries AI.
import {createHmac} from 'node:crypto';
export const AI_KINDS=Object.freeze({weekly:'План на неделю',single:'Одна тренировка',refine:'Доработка плана',coach_insights:'Аналитика тренера',coach_week:'Распределение недели',consultation:'Консультации',nutrition_chat:'Вопросы о питании',food_photo:'Фото еды',nutrition:'Расчёт КБЖУ',voice:'Голос',voice_extract:'Запись упражнений',video:'Анализ видео'});
const DAY=86400000;
const dayKey=at=>new Date(at+11*3600000).toISOString().slice(0,10);
const path=(token,month)=>'ai-usage/v1/'+createHmac('sha256',token).update('ai-usage/v1').digest('hex')+'/'+month+'.json';
const blank=()=>({requests:0,failed:0,tokenReports:0,inputTokens:0,outputTokens:0,costReports:0,costNanoUsd:0});
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const add=(a,b)=>{for(const k of Object.keys(a))if(integer(b?.[k]))a[k]+=b[k];return a};
function metrics(result,success){
 const u=result?.usage,i=u?.prompt_tokens??u?.inputTokens?.total??u?.inputTokens,o=u?.completion_tokens??u?.outputTokens?.total??u?.outputTokens;
 const cost=result?.providerMetadata?.gateway?.cost??result?.provider_metadata?.gateway?.cost;
 const usd=typeof cost==='number'||typeof cost==='string'&&/^\d+(\.\d+)?(?:e[+-]?\d+)?$/i.test(cost)?Number(cost):NaN;
 const c=Number.isFinite(usd)&&usd>=0&&integer(Math.round(usd*1e9));
 return {requests:1,failed:success?0:1,tokenReports:integer(i)&&integer(o)?1:0,inputTokens:integer(i)&&integer(o)?i:0,outputTokens:integer(i)&&integer(o)?o:0,costReports:c?1:0,costNanoUsd:c?Math.round(usd*1e9):0};
}
async function record(context,result,success){
 const {token,db,kind,at=Date.now()}=context||{};
 if(!token||!db||!Object.hasOwn(AI_KINDS,kind))return;
 const day=dayKey(at),key=path(token,day.slice(0,7)),delta=metrics(result,success);
 for(let attempt=0;attempt<3;attempt++)try{
  const old=await db.read(key),doc=old?.profile?.version===1?structuredClone(old.profile):{version:1,days:{}};
  const bucket=doc.days[day]??={};bucket[kind]=add(add(blank(),bucket[kind]),delta);
  await db.write(key,doc,old?.etag,90);return;
 }catch(e){if(!/precondition|conflict|already exists/i.test(String(e?.message)))break}
 console.error('AI metric unavailable');
}
export function meteredGatewayFetch(fetcher,context){
 return async (url,opts)=>{
  if(url!=='https://ai-gateway.vercel.sh/v1/chat/completions')return fetcher(url,opts);
  const ctx={...context,at:Date.now()};let r;
  try{r=await fetcher(url,opts)}catch(e){await record(ctx,null,false);throw e}
  let result;try{result=await r.clone().json()}catch{}
  await record(ctx,result,r.ok);return r;
 };
}
export async function meteredSdk(work,context){
 const ctx={...context,at:Date.now()};let result;
 try{result=await work()}catch(e){await record(ctx,null,false);throw e}
 await record(ctx,result,true);return result;
}
export async function aiUsageReport(token,period,db,now=Date.now()){
 const end=dayKey(now),start=period==='month'?end.slice(0,7)+'-01':dayKey(now-6*DAY);
 const dates=[];for(let t=Date.parse(start);t<=Date.parse(end);t+=DAY)dates.push(new Date(t).toISOString().slice(0,10));
 const months=[...new Set(dates.map(d=>d.slice(0,7)))],rows=await Promise.all(months.map(m=>db.read(path(token,m))));
 const days=Object.assign({},...rows.map(r=>r?.profile?.days||{})),totals=blank(),byKind={},byDay=[];
 for(const date of dates){
  const daily=blank();
  for(const kind of Object.keys(AI_KINDS)){
   const value=days[date]?.[kind];if(!value)continue;
   add(daily,value);add(byKind[kind]??=blank(),value);
  }
  add(totals,daily);byDay.push({date,...daily});
 }
 return {start,end,totals,byDay:byDay.reverse(),byKind:Object.entries(byKind).map(([kind,v])=>({kind,label:AI_KINDS[kind],...v})).sort((a,b)=>b.requests-a.requests)};
}
