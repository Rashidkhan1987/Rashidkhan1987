import {weekClientCalendar} from './coach-week.mjs';
import {runningWorkouts} from './running-plan.mjs';
import {workoutFor} from './workouts.mjs';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {homeFood} from './personal.mjs';
import {calendarProgress,aiProgramPath,journalPath} from './journal.mjs';
import {clubPath,clubUpdate} from './club.mjs';
import {activeVisits,account,loadFinance,financePath} from './finance.mjs';
import {storage} from './memory.mjs';
import {fitnessPath} from './fitness.mjs';
import {readSnapshot} from './supabase.mjs';
import {telegram} from './bot.mjs';
import {administratorId,coachUrl} from './privacy.mjs';

export function validateInitData(raw,token,now=Date.now()){
 if(typeof raw!=='string'||raw.length<10||raw.length>8192||!token)return null;
 const params=new URLSearchParams(raw),seen=new Set();
 for(const [k] of params){if(seen.has(k))return null;seen.add(k)}
 const hash=params.get('hash'),auth=params.get('auth_date');
 if(!hash||!(/^[0-9a-f]{64}$/i.test(hash))||!auth||!/^\d+$/.test(auth))return null;
 const age=now-Number(auth)*1000;if(!Number.isFinite(age)||age<-60000||age>1800000)return null;
 params.delete('hash');
 const str=[...params].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 const expected=createHmac('sha256',secret).update(str).digest();
 if(!timingSafeEqual(expected,Buffer.from(hash,'hex')))return null;
 try{const user=JSON.parse(params.get('user'));return Number.isSafeInteger(user?.id)&&user.id>0&&!user.is_bot?{id:user.id}:null}catch{return null}
}
const codeFor=(token,id)=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
// Booking preflight only needs membership, availability and reminder state.
// The actual mutation still re-reads the registry and uses its existing CAS.
function bookingMember(row,code,id,now){
 const r=row?.profile,m=r?.members?.[code];
 return {r,m,member:!!(m&&!m.manual&&m.id===id&&m.until>now)};
}
function bookingSlots(r,code,member,now){
 return (r?.slots||[]).filter(x=>x.at>now&&x.at<now+90*86400000&&(!x.booked||x.booked===code&&member||!r.members?.[x.booked]||!r.members[x.booked].manual&&r.members[x.booked].until<=now)).sort((a,b)=>a.at-b.at).map(x=>({id:x.id,at:x.at,mine:member&&x.booked===code}));
}

export async function miniDashboard(token,id,db=storage,now=Date.now()){
 const code=codeFor(token,id);
 if(typeof db.readMany==='function')db=await readSnapshot(db,[clubPath(token),financePath(token),journalPath(token,id),fitnessPath(token,id)]);
 // Read independent dashboard data in parallel with the club registry. Only
 // the member-specific AI plan depends on the registry lookup.
 const club=db.read(clubPath(token)).then(row=>bookingMember(row,code,id,now));
 const [{r,m,member},finance,calendar,food,weekly]=await Promise.all([
  club,loadFinance(token,db).catch(()=>null),calendarProgress(token,id,db,now).catch(()=>null),homeFood(token,id,db,now).catch(()=>null),
  club.then(({member})=>member?db.read(aiProgramPath(token,id)).catch(()=>null):null)
 ]);
 const slots=bookingSlots(r,code,member,now);
 const a=finance&&Array.isArray(finance.events)?account(finance,code):null;
 const visitDates=new Map((r?.slots||[]).filter(x=>x.booked===code&&x.attended).map(x=>['visit:'+x.id,new Date(x.at+11*3600000).toISOString().slice(0,10)]));
 const aiPlan=weekly?.profile?.version===1?weekly.profile.plan:null,today=new Date(now+11*3600000).toISOString().slice(0,10),aiIndex=Array.isArray(aiPlan?.dates)?aiPlan.dates.indexOf(today):-1;
 const homePlan={strength:member&&typeof m.trainingPlan?.title==='string'?m.trainingPlan.title:null,aiToday:aiIndex>=0&&typeof aiPlan?.days?.[aiIndex]?.title==='string'?aiPlan.days[aiIndex].title:null};
 const activity={coachPlan:member?weekClientCalendar(m,now):[],aiDates:weekly?.profile?.plan?.dates||[],raceDate:member?m.hyroxRaceDate||null:null,strength:calendar?.strength||[],planned:calendar?.planned||[],hyrox:member?[...new Set((m.hyrox||[]).map(x=>x.date))]:[],visits:member&&a?activeVisits(a.events).map(x=>visitDates.get(x.slot?'visit:'+x.slot:x.id)||x.date):[]};
 return {runKey:createHmac('sha256',token).update('local-run/v1:'+id).digest('hex').slice(0,32),draftKey:createHmac('sha256',token).update('local-draft:'+id).digest('hex').slice(0,32),homePlan,member,runWorkouts:member?runningWorkouts(m):[],food:food?{...food,date:new Date(now+11*3600000).toISOString().slice(0,10)}:null,progress:calendar?.progress||null,activity,code:member?code.slice(0,8):null,slots,financeUnavailable:member&&!a,account:member&&a?{units:a.units,paid:a.paid,debt:a.price-a.paid,visits:a.visits}:null,program:member?m.program||null:null,remind:member&&!!m.bookingRemind,coachUrl,isOwner:id===administratorId()};
}
export async function miniAction(token,id,action,slot,{db=storage,send=telegram}={}){
 const allowed=['join','move','book','cancel','remind_on','remind_off'];
 if(!allowed.includes(action))throw Error('bad_action');
 const now=Date.now(),code=codeFor(token,id),{r,m,member}=bookingMember(await db.read(clubPath(token)),code,id,now);
 const current={member,slots:bookingSlots(r,code,member,now),remind:member&&!!m.bookingRemind};
 // Only construct the full fresh dashboard for the returned response.
 const finish=async message=>({message,dashboard:await miniDashboard(token,id,db)});
 if(action==='join'&&current.member)return finish('Ты уже в клубе.');
 if(action!=='join'&&!current.member)return finish('Сначала подтверди участие.');
 if((action==='book'||action==='cancel')&&(typeof slot!=='string'||!/^[a-z0-9-]{1,24}$/i.test(slot)))throw Error('bad_slot');
 if(action==='book'&&!current.slots.some(x=>x.id===slot&&!x.mine))return finish('Время недоступно.');
 if(action==='cancel'&&!current.slots.some(x=>x.id===slot&&x.mine))return finish('Запись недоступна.');
 if(action.startsWith('remind')&&current.remind===(action==='remind_on'))return finish('Настройка уже сохранена.');
 if(action==='move'){
  const valid=x=>typeof x==='string'&&/^[a-z0-9-]{1,24}$/i.test(x);
  if(!valid(slot?.from)||!valid(slot?.to)||!current.slots.some(x=>x.mine&&x.id===slot.from)||!current.slots.some(x=>!x.mine&&x.id===slot.to))return finish('Перенос недоступен. Проверь расписание.');
 }
 const cmd=action==='move'?'move_to:'+slot.from+':'+slot.to:action==='join'?'join_booking':action==='book'||action==='cancel'?action+':'+slot:('booking_'+action);
 let message='Готово';
 // Use the same booking engine and guardrails, without fake Telegram network callbacks.
 const forward=async(t,method,body,fetcher)=>{
  if(method==='answerCallbackQuery')return true;
  if(method==='sendMessage'&&body.chat_id===id){message=body.text;return {}}
  return send(t,method,body,fetcher);
 };
 await clubUpdate({callback_query:{id:'mini-app',from:{id,is_bot:false},data:'club:'+cmd,message:{chat:{id,type:'private'},message_id:1}}},token,{db,send:forward,bookingOnly:true});
 return finish(message);
}

export function limitedDashboard(token,id){
 const key=scope=>createHmac('sha256',token).update(scope+id).digest('hex').slice(0,32);
 return {limited:true,coachUrl:id===administratorId()?null:coachUrl,member:false,isOwner:false,slots:[],runKey:key('local-run/v1:'),draftKey:key('local-draft:'),workout:workoutFor()};
}
