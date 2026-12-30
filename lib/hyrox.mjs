import {createHmac,createHash} from 'node:crypto';
import {clubPath,normalize} from './club.mjs';
import {storage} from './memory.mjs';
import {workoutFor} from './workouts.mjs';
const TTL=90,DAY=86400000,zone='Asia/Sakhalin';
const day=now=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export const benchmarks={
 run:{label:'Бег 1 км'},ski:{label:'SkiErg 1000 м'},push:{label:'Толкание саней 50 м',weighted:true},
 pull:{label:'Тяга саней 50 м',weighted:true},burpee:{label:'Бёрпи с прыжками 80 м'},row:{label:'Гребля 1000 м'},
 carry:{label:'Перенос гирь 200 м (вес каждой)',weighted:true},lunges:{label:'Выпады с мешком 100 м',weighted:true},
 wall:{label:'Wall Balls 100 повторений',weighted:true},simulation:{label:'Полная симуляция',format:true},
 race:{label:'Соревнование',format:true}
};
export const formats={'solo_open':'Solo Open','solo_pro':'Solo Pro','doubles_open':'Doubles Open','doubles_pro':'Doubles Pro','relay':'Relay','other':'Другая категория'};
export class HyroxError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(m,s)=>{throw new HyroxError(m,s)};
const codeFor=(token,id)=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
function membership(r,token,id,now){
 if(!Number.isSafeInteger(id)||id<=0)return null;
 const m=r?.members?.[codeFor(token,id)];
 return m&&!m.manual&&m.id===id&&m.until>now?m:null;
}
const int=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const validDate=(s,now)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s<=day(now)&&s>=day(now-365*DAY)&&Number.isFinite(Date.parse(s+'T00:00:00+11:00'))&&day(Date.parse(s+'T00:00:00+11:00'))===s;
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{16,64}$/i.test(id);
const timeText=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
const planName=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=max&&!/[\p{C}<>]/u.test(s)?s.trim():null;
export function parseHyroxPlan(title,days){
 const label=planName(title,80);
 if(!label||!Array.isArray(days)||days.length<1||days.length>5)fail('Укажи название и 1–5 тренировочных дней.');
 return {version:1,title:label,days:days.map((d,i)=>{
  const dayTitle=planName(d?.title,80);
  if(!dayTitle||!Array.isArray(d?.blocks)||d.blocks.length<1||d.blocks.length>12)fail('День '+(i+1)+': укажи название и 1–12 упражнений.');
  return {title:dayTitle,blocks:d.blocks.map(b=>{
   const unit=b?.unit,max={reps:1000,meters:50000,seconds:21600}[unit];
   if(!planName(b?.name,60)||!['reps','meters','seconds'].includes(unit)||!int(b.amount,1,max)||!int(b.rounds,1,20)||!(b.load===null||typeof b.load==='number'&&Number.isFinite(b.load)&&b.load>=0&&b.load<=1000&&Math.abs(b.load*100-Math.round(b.load*100))<1e-6))fail('День '+(i+1)+': проверь упражнение, количество, круги и вес.');
   return {name:planName(b.name,60),unit,amount:b.amount,rounds:b.rounds,load:b.load};
  })};
 })};
}
function parsePlanResult(body,m,now){
 const p=m.hyroxPlan;
 if(!p||body.planId!==p.id||!int(body.dayIndex,0,p.days.length-1))fail('План изменился. Открой его заново.',409);
 if(!validId(body.nonce)||!validDate(body.date,now)||!int(body.seconds,1,36000)||!['complete','partial'].includes(body.completion))fail('Проверь дату, время и выполнение.');
 const d=p.days[body.dayIndex];
 return {id:body.nonce,date:body.date,text:'HYROX: '+d.title+' · '+timeText(body.seconds),benchmark:'plan',seconds:body.seconds,load:null,format:null,planId:p.id,dayIndex:body.dayIndex,title:d.title,completion:body.completion};
}
export function parseCustomWorkout(body,now=Date.now()){
 if(!validId(body.nonce)||!validDate(body.date,now)||!(body.seconds===null||int(body.seconds,1,36000))||!['complete','partial'].includes(body.completion))fail('Проверь дату, время и выполнение.');
 const title=planName(body.title,80);if(!title||!Array.isArray(body.blocks)||!body.blocks.length||body.blocks.length>16)fail('Укажи название и упражнения.');
 const sequence=['SkiErg','Толкание саней','Тяга саней','Бёрпи с прыжком в длину','RowErg','Фермерская прогулка','Выпады с сэндбэгом','Wall Balls'].flatMap((name,i)=>['Бег '+(i+1)+' км',name]);
 const simulation=body.simulation===true;
 if(simulation&&(body.blocks.length!==16||body.blocks.some((b,i)=>b?.name!==sequence[i]||b.unit!=='seconds'||b.rounds!==1||b.load!==null)||body.seconds!==body.blocks.reduce((n,b)=>n+Number(b.amount),0)))fail('Проверь все 16 этапов симуляции.');
 if(!simulation&&body.blocks.length>12)fail('До 12 упражнений.');
 const blocks=body.blocks.flatMap((_,i)=>i%12===0?parseHyroxPlan(title,[{title,blocks:body.blocks.slice(i,i+12)}]).days[0].blocks:[]);

 const text='Своя тренировка: '+title+(body.seconds===null?'':' · '+timeText(body.seconds))+' · '+(body.completion==='complete'?'Завершено':'Частично');
 return {id:body.nonce,date:body.date,text,benchmark:'custom',seconds:body.seconds,load:null,format:null,title,completion:body.completion,blocks,...(simulation?{simulation:true}:{})};
}
export function parseBenchmark(body,now=Date.now()){
 if(typeof body.benchmark!=='string'||!Object.hasOwn(benchmarks,body.benchmark)||!validId(body.nonce)||!validDate(body.date,now)||!int(body.seconds,1,36000))fail('Проверь дату, упражнение и время.');
 const b=benchmarks[body.benchmark];let load=null,format=null;
 if(b.weighted){if(typeof body.load!=='number'||!Number.isFinite(body.load)||body.load<0||body.load>600||!Number.isInteger(body.load*10))fail('Укажи фактический вес в кг (до одного знака после запятой).');load=body.load}
 if(b.format){if(typeof body.format!=='string'||!Object.hasOwn(formats,body.format))fail('Выбери формат забега.');format=body.format}
 const text=b.label+' · '+timeText(body.seconds)+(load!==null?' · '+load+' кг':'')+(format?' · '+formats[format]:'');
 return {id:body.nonce,date:body.date,text,benchmark:body.benchmark,seconds:body.seconds,load,format};
}
export function parseWorkoutResult(body,now=Date.now()){
 let w=workoutFor(now);
 // A confirmed local queue can cross midnight during its 24-hour lifetime.
 if(body.deferred===true&&body.workoutKey!==w.key){const previous=workoutFor(now-DAY);if(body.workoutKey===previous.key)w=previous}
 if(body.workoutKey!==w.key)fail('Тренировка дня обновилась. Открой раздел заново.',409);
 if(!validId(body.nonce)||!int(body.seconds,1,36000)||!['base','adapted'].includes(body.variant)||!['complete','partial'].includes(body.completion))fail('Проверь время и вариант выполнения.');
 const detail=body.detail===undefined?'':body.detail;
 if(typeof detail!=='string'||detail.length>100||/[\u0000-\u001f\u007f]/u.test(detail))fail('Укажи короткий результат без личных сведений (до 100 символов).');
 const note=detail.trim(),format=body.variant,completion=body.completion;
 const text='Тренировка дня: '+w.title+' · '+timeText(body.seconds)+' · '+(format==='base'?'Основной вариант':'Адаптированный')+' · '+(completion==='complete'?'Завершено':'Частично')+(note?' · '+note:'');
 return {id:body.nonce,date:w.key,text,benchmark:'wod',seconds:body.seconds,load:null,format,workoutKey:w.key,title:w.title,completion,detail:note};
}
const resultId=(x,i)=>x.id||'legacy-'+createHash('sha256').update(JSON.stringify([i,x.date,x.text])).digest('hex').slice(0,32);
function view(m,now=Date.now()){
 const all=Array.isArray(m?.hyrox)?m.hyrox:[],results=all.slice(-60).map((x,i)=>({id:resultId(x,Math.max(0,all.length-60)+i),date:x.date,text:x.text,benchmark:x.benchmark||null,seconds:x.seconds||null,load:x.load??null,format:x.format||null,...(x.benchmark==='wod'?{workoutKey:x.workoutKey,title:x.title,completion:x.completion,detail:x.detail||''}:x.benchmark==='plan'?{title:x.title,completion:x.completion,dayIndex:x.dayIndex}:x.benchmark==='custom'?{title:x.title,completion:x.completion,blocks:x.blocks,simulation:x.simulation===true}:{})}));
 return {member:!!m,plan:m?.hyroxPlan||null,raceDate:m?.hyroxRaceDate||null,raceFormat:m?.hyroxRaceFormat||"solo_open",results,workout:workoutFor(now)};
}
export async function hyroxDashboard(token,id,db=storage,now=Date.now()){
 const r=(await db.read(clubPath(token)))?.profile;return view(membership(r,token,id,now),now);
}
export async function hyroxAction(token,id,action,body,{db=storage,now=Date.now()}={}){
 if(!['hyrox_save','hyrox_delete','hyrox_wod','hyrox_plan_save','hyrox_custom_save','hyrox_race_date'].includes(action))fail('Неизвестное действие.');
 if(body.confirm!==true)fail('Подтверди действие.');
 const path=clubPath(token),row=await db.read(path),r=normalize(row?.profile,now),m=membership(r,token,id,now);
 if(!m)fail('Сначала подключи участие в клубе.',409);
 const records=Array.isArray(m.hyrox)?m.hyrox:[];let message;
 if(action==='hyrox_race_date'){
  const d=body.date;if(d!==null&&(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<day(now)||d>day(now+365*DAY)||!Number.isFinite(Date.parse(d+'T00:00:00+11:00'))||day(Date.parse(d+'T00:00:00+11:00'))!==d))fail('Выбери дату соревнования в ближайший год.');
  const format=body.format??m.hyroxRaceFormat??'solo_open';
  if(typeof format!=='string'||!['solo_open','solo_pro','doubles_open','doubles_pro'].includes(format))fail('Проверь формат старта.');
  if(d)m.hyroxRaceFormat=format;else delete m.hyroxRaceFormat;
  m.hyroxRaceDate=d;m.until=now+TTL*DAY;r.updated=now;await db.write(path,r,row?.etag,TTL);return {message:d?'Цель сохранена.':'Цель удалена.',hyrox:view(m,now)}
 }

 if(action==='hyrox_save'||action==='hyrox_wod'||action==='hyrox_plan_save'||action==='hyrox_custom_save'){
  const result=action==='hyrox_wod'?parseWorkoutResult(body,now):action==='hyrox_plan_save'?parsePlanResult(body,m,now):action==='hyrox_custom_save'?parseCustomWorkout(body,now):parseBenchmark(body,now),old=records.find(x=>x.id===result.id);
  if(old){if(JSON.stringify(old)!==JSON.stringify(result))fail('Эта форма уже использована. Открой новую.',409);return {message:'Результат уже сохранён.',hyrox:view(m,now)}}
  if(records.length>=60)fail('Достигнут лимит 60 результатов. Удали старую запись перед добавлением.',409);
  m.hyrox=[...records,result];message='Результат сохранён.';
 }else{
  if(!validId(body.resultId)&&!(typeof body.resultId==='string'&&/^legacy-[a-f0-9]{32}$/.test(body.resultId)))fail('Неверная запись.');
  const found=records.findIndex((x,i)=>resultId(x,i)===body.resultId);if(found<0)return {message:'Запись уже удалена или изменена.',hyrox:view(m,now)};
  m.hyrox=records.filter((x,i)=>i!==found);message='Результат удалён.';
 }
 m.until=now+TTL*DAY;r.updated=now;await db.write(path,r,row?.etag,TTL);
 return {message,hyrox:view(m,now)};
}
