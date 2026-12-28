import {model} from './bot.mjs';
const scores=['good','medium','tired'];
export const recoveryFields=['sleep','energy','wellbeing'];
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export const recoveryDate=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export function recoveryHistory(m,now){
 const day=recoveryDate(now),byDate=new Map();
 for(const x of Array.isArray(m?.recovery)?m.recovery:[]){
  if(!validDate(x?.date)||x.date>day||x.date<shift(day,-29)||!scores.includes(x.score))continue;
  const row={date:x.date,score:x.score};
  if(recoveryFields.every(k=>scores.includes(x[k])))for(const k of recoveryFields)row[k]=x[k];
  byDate.set(x.date,row);
 }
 return [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function recoveryEntry(body,now){
 if(!recoveryFields.every(k=>scores.includes(body[k])))return null;
 const fields=Object.fromEntries(recoveryFields.map(k=>[k,body[k]])),values=Object.values(fields);
 return {date:recoveryDate(now),score:values.includes('tired')?'tired':values.includes('medium')?'medium':'good',...fields};
}
export function sharedRecovery(m,now){
 if(!m||m.manual||m.coachRecoveryOptIn!==true)return null;
 const entries=recoveryHistory(m,now).filter(x=>x.date>=shift(recoveryDate(now),-6));
 return {count:entries.length,tired:entries.filter(x=>x.score==='tired').length,latest:entries.at(-1)||null};
}
// Model may prioritize only these prevalidated, non-medical review topics.
// Neither exact dates, exercise labels, client IDs, notes nor recovery answers enter the gateway.
export const coachReviewTopics={
 attendance:'Обсудить подтверждённые пропуски и удобное расписание.',
 marking:'Сверить прошедшие записи без отметок. Не считать их пропусками.',
 records:'Обсудить новые записанные максимумы, технику и сопоставимость подходов.',
 load:'Проверить распределение объёма и отдыха по дням, не увеличивать нагрузку автоматически.',
 diary:'Уточнить полноту дневника перед выводами о прогрессе.',
 schedule:'Согласовать следующий тренировочный цикл и удобные дни.'
};
export function reviewTopics(current,previous){
 const result=[];
 if(current.booking.missed||previous.booking.missed)result.push('attendance');
 if(current.booking.pending||previous.booking.pending)result.push('marking');
 if(current.strength?.records||previous.strength?.records)result.push('records');
 if(current.strength?.sets||previous.strength?.sets)result.push('load');
 if(!current.strength?.count||!previous.strength?.count)result.push('diary');
 result.push('schedule');return result;
}
export function reviewInput(current,previous,topics){
 const slim=x=>({visits:x.visits,missed:x.booking.missed,pending:x.booking.pending,
  strength:x.strength?{sessions:x.strength.count,sets:x.strength.sets,reps:x.strength.reps,volumeKg:x.strength.volume,newRecords:x.strength.records,comparableExercises:x.strength.compared}:null,
  activity:x.activity?{strengthDays:x.activity.strength,hyroxDays:x.activity.hyrox}:null});
 return {current:slim(current),previous:slim(previous),currentWeekIncomplete:current.today<current.end,topics:[...topics]};
}
export function validateReview(value,topics){
 if(!Array.isArray(value?.priorities)||!value.priorities.length||value.priorities.length>Math.min(3,topics.length)||new Set(value.priorities).size!==value.priorities.length||value.priorities.some(k=>!topics.includes(k)))return null;
 return value.priorities;
}
export async function generateCoachReview(input,auth,fetcher=fetch){
 const r=await fetcher('https://ai-gateway.vercel.sh/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+auth,'content-type':'application/json'},body:JSON.stringify({model,messages:[{role:'system',content:'Ты помощник тренера. Выбери до трёх приоритетов из переданных topics по агрегированным данным. Не считай неполную неделю спадом, пустой дневник неактивностью, а необработанную запись пропуском. Не ставь диагнозы, не предлагай нагрузки или веса. Ответ только JSON {"priorities":["код"]}. Допустимые темы: '+JSON.stringify(coachReviewTopics)},{role:'user',content:JSON.stringify(input)}],response_format:{type:'json_object'},max_tokens:130,temperature:0}),signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Error('Coach AI unavailable');
 const p=await r.json();return JSON.parse(p.choices?.[0]?.message?.content);
}
