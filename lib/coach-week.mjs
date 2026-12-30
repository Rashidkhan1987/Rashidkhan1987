// Calendar assignments reference existing strength/HYROX day titles; actual
// running training remains in the existing dated running log.
import {createHash} from 'node:crypto';
import {parseRunningWorkout,runningWorkouts,runDateKey,MAX_RUNNING_WORKOUTS} from './running-plan.mjs';
const DAY=86400000;
export const weekHash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const weekShift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
export const weekDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&weekShift(d,0)===d;
export const weekMonday=d=>weekShift(d,-(new Date(d+'T00:00:00Z').getUTCDay()+6)%7);
const bounded=(start,now)=>weekDate(start)&&weekMonday(start)===start&&Math.abs(Date.parse(start)-Date.parse(weekMonday(runDateKey(now))))<=84*DAY;
export function weekPlanDays(m,kind){
 const p=kind==='strength'?m?.trainingPlan:m?.hyroxPlan;
 return Array.isArray(p?.days)?p.days:p&&kind==='strength'&&Array.isArray(p.exercises)?[p]:[];
}
export function resolveWeekDay(m,entry){
 if(!entry||!['strength','hyrox'].includes(entry.kind))return null;
 const days=weekPlanDays(m,entry.kind);
 let index=entry.day;
 if(days[index]?.title!==entry.title){const matches=days.map((x,i)=>x.title===entry.title?i:-1).filter(i=>i>=0);if(matches.length!==1)return null;index=matches[0]}
 return {index,day:days[index]};
}
function cleanEntries(raw){
 if(!Array.isArray(raw)||raw.length!==7)return Array(7).fill(null);
 return raw.map(x=>x?.kind==='rest'?{kind:'rest'}:['strength','hyrox'].includes(x?.kind)&&Number.isInteger(x.day)&&typeof x.title==='string'?{kind:x.kind,day:x.day,title:x.title}:null);
}
export function weekCatalog(m,now=Date.now()){
 const source=m?.coachWeeks||{},weeks=[];
 for(const start of Object.keys(source).sort()){
  if(!bounded(start,now))continue;
  const entries=cleanEntries(source[start]);
  if(!entries.some(Boolean))continue;
  weeks.push({start,entries:entries.map(x=>{if(!x||x.kind==='rest')return x;const match=resolveWeekDay(m,x);return {...x,available:!!match,...(match?{day:match.index,detail:match.day.exercises?.length??match.day.blocks?.length??0}:{})}}),revision:weekHash(entries)});
 }
 return weeks;
}
export function weekClientCalendar(m,now=Date.now()){
 return weekCatalog(m,now).flatMap(w=>w.entries.flatMap((x,i)=>x?[{date:weekShift(w.start,i),...x}]:[]));
}
export function weekVersion(m,start){return weekHash(cleanEntries(m?.coachWeeks?.[start]))}
export function prepareWeek(m,body,now=Date.now()){
 const {start,days}=body;
 if(!bounded(start,now)||!Array.isArray(days)||days.length!==7)throw Error('Выбери неделю в пределах 12 недель.');
 if(body.expectedWeekVersion!==weekVersion(m,start)||body.expectedRunVersion!==weekHash(runningWorkouts(m))||body.expectedStrengthVersion!== (m.trainingPlan?weekHash(m.trainingPlan):null)||body.expectedHyroxId!==(m.hyroxPlan?.id??null)){const e=Error('План изменился. Обнови карточку.');e.status=409;throw e}
 const old=runningWorkouts(m),weekDates=Array.from({length:7},(_,i)=>weekShift(start,i)),entries=[],runs=[];
 for(let i=0;i<7;i++){
  const d=days[i],date=weekDates[i];if(!d||!['none','strength','hyrox','rest'].includes(d.kind))throw Error('Проверь дни недели.');
  if(d.kind==='strength'||d.kind==='hyrox'){
   const plan=weekPlanDays(m,d.kind),item=plan[d.day];
   if(!Number.isInteger(d.day)||!item||typeof item.title!=='string')throw Error('Выбери существующий день программы.');
   entries.push({kind:d.kind,day:d.day,title:item.title});
  }else entries.push(d.kind==='rest'?{kind:'rest'}:null);
  const previous=old.find(x=>x.date===date);
  if(d.run!=null){
   const next=parseRunningWorkout({...d.run,date},now);
   if(!next||d.kind==='rest'&&next.type!=='rest')throw Error('Проверь беговую тренировку и дни отдыха.');
   if(previous?.result){
    const {result,...plan}=previous;
    if(JSON.stringify(plan)!==JSON.stringify(next))throw Error('Бег с записанным результатом нельзя менять или переносить в недельном плане.');
    next.result=result;
   }
   runs.push(next);
  }else if(previous?.result)throw Error('Бег с записанным результатом нельзя удалить из недельного плана.');
 }
 const nextRuns=[...old.filter(x=>!weekDates.includes(x.date)),...runs].sort((a,b)=>a.date.localeCompare(b.date));
 if(nextRuns.length>MAX_RUNNING_WORKOUTS)throw Error('Достигнут лимит 40 беговых тренировок.');
 const weeks=Object.fromEntries(Object.entries(m.coachWeeks||{}).filter(([start])=>bounded(start,now)));
 if(entries.some(Boolean))weeks[start]=entries;else delete weeks[start];
 return {weeks,runs:nextRuns};
}
// Only generic slots, no client identity, notes, weights, or workout history.
export function weekAIChoices(m,start,draft,now=Date.now()){
 if(!bounded(start,now)||!Array.isArray(draft)||draft.length!==7)throw Error('Выбери неделю.');
 const strength=Math.min(5,weekPlanDays(m,'strength').length),hyrox=Math.min(5,weekPlanDays(m,'hyrox').length);
 const choices=['none','rest',...Array.from({length:strength},(_,i)=>'strength:'+i),...Array.from({length:hyrox},(_,i)=>'hyrox:'+i)];
 return {choices,fixed:draft.map(x=>!!x?.run),strength,hyrox};
}
export function validateWeekAI(value,input){
 if(!Array.isArray(value?.days)||value.days.length!==7||value.days.some((x,i)=>!input.choices.includes(x)||input.fixed[i]&&x!=='none'))return null;
 const workouts=value.days.filter(x=>x.startsWith('strength:')||x.startsWith('hyrox:'));
 if(new Set(workouts).size!==workouts.length||!workouts.length||workouts.length+input.fixed.filter(Boolean).length>6||!value.days.includes('rest'))return null;
 return value.days;
}
