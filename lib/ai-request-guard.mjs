// One expensive training generation per signed actor at a time, across
// serverless instances. The CAS record contains no goal, response or client data.
import {createHmac,randomUUID} from 'node:crypto';
import {JournalError} from './journal.mjs';
const HOLD=90_000,RETAIN=15*60_000;
const fail=(message,status)=>{throw new JournalError(message,status)};
export const programRequestKey=(token,id,requestId)=>{
 if(requestId===undefined)return null; // compatibility with already-open apps
 if(typeof requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId))fail('Некорректный идентификатор запроса.',400);
 return createHmac('sha256',token).update('program-request/v1:'+id+':'+requestId).digest('hex');
};
export async function withProgramGeneration(token,id,key,db,work,{clock=Date.now}={}){
 const path='program-guard/v1/'+createHmac('sha256',token).update('program-guard/v1:'+id).digest('hex')+'.json';
 const claim=randomUUID(),now=clock();
 let row;
 try{row=await db.read(path)}catch{fail('Не удалось проверить запрос ИИ. Попробуй позже.',503)}
 const recent=(Array.isArray(row?.profile?.recent)?row.profile.recent:[]).filter(x=>typeof x.key==='string'&&x.at>now-RETAIN).slice(-32);
 if(row?.profile?.active?.until>now)fail('ИИ уже составляет программу. Дождись окончания первого запроса.',409);
 if(key&&recent.some(x=>x.key===key))fail('Этот запрос уже обработан. Проверь программу или создай новое предложение.',409);
 const marked=key?[...recent,{key,at:now}].slice(-32):recent;
 try{await db.write(path,{active:{claim,until:now+HOLD},recent:marked},row?.etag,1)}catch{
  fail('ИИ уже обрабатывает запрос или хранилище недоступно. Попробуй позже.',409);
 }
 try{return await work()}
 finally{
  // The model call is bounded. After a terminated function the lease expires;
  // never clear another instance's claim. Keep only a short opaque retry marker.
  try{
   const current=await db.read(path);
   if(current?.profile?.active?.claim===claim){
    const next=marked;
    await db.write(path,{active:null,recent:next},current.etag,1);
   }
  }catch{/* fail closed until lease expiration; never repeat the costly call */}
 }
}
