// Dated coach-authored running workouts; independent from the attendance ledger.
export const runTypes=Object.freeze(['easy','interval','tempo','long','rest','other']);
const DAY=86400000,MAX=40;
const runDateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'});
export const runDateKey=at=>runDateFormatter.format(new Date(at));
const dateValue=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const at=Date.parse(value+'T00:00:00Z');return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===value?at:null;
};
const numberValue=(value,min,max,decimals=0)=>{
 if(value===undefined||value===null||value==='')return null;
 if(typeof value!=='number'&&typeof value!=='string'||typeof value==='string'&&!/^\d+(?:\.\d+)?$/.test(value))return NaN;
 const n=Number(value),scale=10**decimals;return Number.isFinite(n)&&n>=min&&n<=max&&Math.abs(n*scale-Math.round(n*scale))<1e-6?n:NaN;
};
const textValue=(value,max,multiline=false)=>{
 if(value===undefined||value===null)return '';
 if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)||!multiline&&/[\r\n]/.test(value))return null;
 return value.trim();
};
export function parseRunningWorkout(body,now=Date.now(),checkRange=true){
 const date=body?.date,at=dateValue(date),today=checkRange?dateValue(runDateKey(now)):null;
 if(at===null||checkRange&&Math.abs(at-today)>90*DAY||!runTypes.includes(body.type))return null;
 const km=numberValue(body.km,.1,100,2),minutes=numberValue(body.minutes,1,1440),pace=textValue(body.pace,36),details=textValue(body.details,800,true);
 if(Number.isNaN(km)||Number.isNaN(minutes)||pace===null||details===null)return null;
 if(body.type==='rest'&&(km!==null||minutes!==null||pace)||body.type!=='rest'&&km===null&&minutes===null&&!details)return null;
 return {date,type:body.type,km,minutes,pace,details};
}
export function parseRunningResult(body){
 const km=numberValue(body?.actualKm,.01,100,2),minutes=numberValue(body?.actualMinutes,1,1440),note=textValue(body?.resultNote,300,true);
 return km===null||minutes===null||Number.isNaN(km)||Number.isNaN(minutes)||note===null?null:{km,minutes,note};
}
export function runningWorkouts(member){
 const source=Array.isArray(member?.runWorkouts)?member.runWorkouts:[],out=[],dates=new Set();
 for(const raw of source.slice(0,MAX)){
  const plan=parseRunningWorkout(raw,Date.now(),false);if(!plan||dates.has(plan.date))continue;dates.add(plan.date);
  const result=plan.type!=='rest'&&raw.result?parseRunningResult({actualKm:raw.result.km,actualMinutes:raw.result.minutes,resultNote:raw.result.note}):null;
  out.push({...plan,...(result?{result}:{})});
 }
 return out.sort((a,b)=>a.date.localeCompare(b.date));
}
export const MAX_RUNNING_WORKOUTS=MAX;
