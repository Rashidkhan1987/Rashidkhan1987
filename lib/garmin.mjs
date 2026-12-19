import {createHmac,createHash} from 'node:crypto';
import {Decoder,Stream} from '@garmin/fitsdk';
import {storage} from './memory.mjs';
import {clubPath} from './club.mjs';
import {administratorId} from './privacy.mjs';
const TTL=90,MAX=30,MAX_FILE=2*1024*1024,DAY=86400000;
export const maxFitBytes=MAX_FILE;
export class GarminError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(m,s)=>{throw new GarminError(m,s)};
const n=(v,min=0,max=1e9)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?Math.round(v*100)/100:null;
const time=v=>v instanceof Date&&Number.isFinite(+v)?+v:null;
const cleanSport=s=>typeof s==='string'&&/^[a-zA-Z0-9_]{1,40}$/.test(s)?s:'other';
const sum=(items,k)=>items.some(x=>x[k]!=null)?Math.round(items.reduce((a,x)=>a+(x[k]??0),0)*100)/100:null;
const max=(items,k)=>items.some(x=>x[k]!=null)?Math.max(...items.map(x=>x[k]??-Infinity)):null;
const avg=(items,k)=>{const valid=items.filter(x=>x[k]!=null&&x.timer>0);return valid.length?Math.round(valid.reduce((a,x)=>a+x[k]*x.timer,0)/valid.reduce((a,x)=>a+x.timer,0)*100)/100:null};
const take=(arr,count)=>arr.length<=count?arr:Array.from({length:count},(_,i)=>arr[Math.round(i*(arr.length-1)/(count-1))]);
export const garminPath=(token,id)=>'garmin/v1/'+createHmac('sha256',token).update('activity:'+id).digest('hex')+'.json';
const memberCode=(token,id)=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
async function mayImport(token,id,db,now){if(id===administratorId())return true;const m=(await db.read(clubPath(token)))?.profile?.members?.[memberCode(token,id)];return !!(m&&!m.manual&&m.id===id&&m.until>now)}
function summaryFields(s){return {sport:cleanSport(s.sport),start:time(s.startTime),timer:n(s.totalTimerTime,0,604800),elapsed:n(s.totalElapsedTime,0,604800),distance:n(s.totalDistance,0,1000000),calories:n(s.totalCalories,0,100000),avgHr:n(s.avgHeartRate,0,300),maxHr:n(s.maxHeartRate,0,300),avgSpeed:n(s.enhancedAvgSpeed??s.avgSpeed,0,100),maxSpeed:n(s.enhancedMaxSpeed??s.maxSpeed,0,100),ascent:n(s.totalAscent,0,100000),descent:n(s.totalDescent,0,100000),avgCadence:n(s.avgCadence,0,300),maxCadence:n(s.maxCadence,0,300),avgPower:n(s.avgPower,0,3000),maxPower:n(s.maxPower,0,5000),trainingEffect:n(s.totalTrainingEffect,0,5),anaerobicEffect:n(s.totalAnaerobicTrainingEffect,0,5)}}
const SEMI=180/2147483648;
function coords(r){const lat=n(r.positionLat,-1073741824,1073741824),lon=n(r.positionLong,-2147483648,2147483647);return lat===null||lon===null?null:[Math.round(lat*SEMI*1e5)/1e5,Math.round(lon*SEMI*1e5)/1e5]}
export function decodeFit(bytes,{gps=false,now=Date.now()}={}){
 if(!(bytes instanceof Uint8Array)||bytes.length<16||bytes.length>MAX_FILE)fail('Выбери FIT-файл до 2 МБ.');
 let messages;
 try{const stream=Stream.fromByteArray(bytes),decoder=new Decoder(stream);if(!decoder.isFIT()||!decoder.checkIntegrity())fail('Файл повреждён или это не FIT. Распакуй архив Garmin и выбери файл .fit.');const decoded=decoder.read({includeUnknownData:false,mergeHeartRates:false,decodeMemoGlobs:false});if(decoded.errors.length)fail('Не удалось прочитать FIT-файл.');messages=decoded.messages}catch(e){if(e instanceof GarminError)throw e;fail('Не удалось прочитать FIT-файл.')}
 if(messages.fileIdMesgs?.[0]?.type!=='activity'||!messages.sessionMesgs?.length)fail('Нужен FIT-файл завершённой тренировки, а не план или маршрут.');
 const sessions=messages.sessionMesgs.slice(0,30).map(summaryFields),valid=sessions.filter(s=>s.start!==null&&s.start<=now+DAY&&s.start>=Date.UTC(2000,0,1));
 if(!valid.length)fail('В файле нет корректной даты тренировки.');
 const start=Math.min(...valid.map(s=>s.start)),timer=sum(valid,'timer'),elapsed=sum(valid,'elapsed'),distance=sum(valid,'distance');
 const summary={sport:valid.length>1?'multisport':valid[0].sport,start,timer,elapsed,distance,calories:sum(valid,'calories'),avgHr:valid.length===1?valid[0].avgHr:avg(valid,'avgHr'),maxHr:max(valid,'maxHr'),avgSpeed:(valid.length===1?valid[0].avgSpeed:null)??(timer&&distance!=null?n(distance/timer,0,100):null),maxSpeed:max(valid,'maxSpeed'),ascent:sum(valid,'ascent'),descent:sum(valid,'descent'),avgCadence:valid.length===1?valid[0].avgCadence:null,maxCadence:max(valid,'maxCadence'),avgPower:valid.length===1?valid[0].avgPower:avg(valid,'avgPower'),maxPower:max(valid,'maxPower'),trainingEffect:valid.length===1?valid[0].trainingEffect:null,anaerobicEffect:valid.length===1?valid[0].anaerobicEffect:null};
 const recorded=(messages.recordMesgs||[]).filter(r=>time(r.timestamp)!==null&&time(r.timestamp)>=start&&time(r.timestamp)<=start+604800000);
 const series=take(recorded.filter(r=>[r.heartRate,r.enhancedSpeed??r.speed,r.cadence,r.power,r.enhancedAltitude??r.altitude].some(Number.isFinite)),240).map(r=>({t:Math.round((time(r.timestamp)-start)/1000),hr:n(r.heartRate,0,300),speed:n(r.enhancedSpeed??r.speed,0,100),cadence:n(r.cadence,0,300),power:n(r.power,0,5000),altitude:n(r.enhancedAltitude??r.altitude,-1000,10000)}));
 const route=gps?take(recorded.map(coords).filter(Boolean),300):[];
 const laps=(messages.lapMesgs||[]).slice(0,100).map(summaryFields);
 return {id:createHash('sha256').update(bytes).digest('hex').slice(0,32),...summary,sessions:valid,laps,series,route,routeSaved:!!gps,sampled:true};
}
const activitySummary=({id,sport,start,timer,elapsed,distance,calories,avgHr,maxHr,avgSpeed,ascent,routeSaved})=>({id,sport,start,timer,elapsed,distance,calories,avgHr,maxHr,avgSpeed,ascent,routeSaved});
function records(row){return row?.profile?.version===1&&Array.isArray(row.profile.activities)?row.profile.activities:[]}
export async function garminList(token,id,db=storage){const row=await db.read(garminPath(token,id));return records(row).map(activitySummary).sort((a,b)=>b.start-a.start)}
export async function garminDetail(token,id,activityId,db=storage){if(typeof activityId!=='string'||!/^[a-f0-9]{32}$/.test(activityId))fail('Неизвестная тренировка.');const a=records(await db.read(garminPath(token,id))).find(x=>x.id===activityId);if(!a)fail('Тренировка недоступна.',404);return a}
export async function importFit(token,id,bytes,{db=storage,gps=false,consent=false,now=Date.now()}={}){
 if(consent!==true)fail('Подтверди согласие на импорт.');
 if(!await mayImport(token,id,db,now))fail('Сначала подключи участие в клубе.',403);
 const activity=decodeFit(bytes,{gps,now}),path=garminPath(token,id);
 for(let i=0;i<3;i++){const row=await db.read(path),items=records(row),old=items.find(x=>x.id===activity.id);
  if(old)return {message:'Эта тренировка уже импортирована.',activity:old,activities:items.map(activitySummary)};
  if(items.length>=MAX)fail('Достигнут лимит 30 тренировок. Удали старую запись.',409);
  try{const next=[...items,activity];await db.write(path,{version:1,activities:next},row?.etag,TTL);return {message:'Тренировка импортирована.',activity,activities:next.map(activitySummary)}}catch(e){if(i===2)throw e}
 }
}
export async function garminDelete(token,id,activityId,db=storage){
 const path=garminPath(token,id),row=await db.read(path),items=records(row);if(!row)return [];
 if(activityId==='all'){await db.remove(path,row.etag);return []}
 if(typeof activityId!=='string'||!/^[a-f0-9]{32}$/.test(activityId))fail('Неизвестная тренировка.');
 const next=items.filter(x=>x.id!==activityId);if(next.length===items.length)return items.map(activitySummary);
 if(next.length)await db.write(path,{version:1,activities:next},row.etag,TTL);else await db.remove(path,row.etag);
 return next.map(activitySummary)
}
