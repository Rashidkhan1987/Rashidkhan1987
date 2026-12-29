import {createHmac,randomUUID} from 'node:crypto';
import {administratorId} from './privacy.mjs';
import {storage} from './memory.mjs';
import {validCardPhoto} from './coach-card-photo.mjs';
import {JournalError} from './journal.mjs';
const fail=(message,status=400)=>{throw new JournalError(message,status)};
const ttl=90, key=(token,id)=>'coach-exercises/v1/'+createHmac('sha256',token).update('owner:'+id).digest('hex')+'.json';
const clean=(s,max)=>typeof s==='string'&&s.trim()&&s.trim().length<=max&&!/[\p{C}<>]/u.test(s)?s.trim():null;
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
export async function coachExercises(token,id,body,db=storage){
 if(!Number.isSafeInteger(id)||id!==administratorId())fail('Раздел доступен только владельцу.',403);
 const path=key(token,id),row=await db.read(path),items=Array.isArray(row?.profile?.items)?row.profile.items:[];
 const view=()=>({items:items.map(({photo,...x})=>({...x,hasPhoto:!!photo})),revision:row?.etag??null});
 if(body.op==='list')return view();
 if(body.op==='photo'){const x=items.find(x=>x.id===body.exerciseId);if(!x?.photo)fail('Фото недоступно.',404);return {image:x.photo}}
 if(body.confirm!==true)fail('Подтверди действие.');
 if(body.revision!==(row?.etag??null))fail('Библиотека изменилась. Обнови список.',409);
 const index=items.findIndex(x=>x.id===body.exerciseId);
 let next=items.slice();
 if(body.op==='delete'){if(index<0)fail('Упражнение недоступно.',404);next.splice(index,1)}
 else if(body.op==='save'){
  if(body.exerciseId!==undefined&&index<0)fail('Упражнение недоступно.',404);
  const name=clean(body.name,60),muscles=clean(body.muscles,60),equipment=clean(body.equipment,60);
  if(!name||!muscles||!equipment)fail('Укажи название, группу мышц и оборудование.');
  if(items.some((x,i)=>i!==index&&norm(x.name)===norm(name)))fail('Упражнение с таким названием уже есть.',409);
  if(index<0&&items.length>=40)fail('До 40 собственных упражнений.');
  if(body.photo!==undefined&&body.photo!==null&&!validCardPhoto(body.photo))fail('Неверное фото. Загрузи JPEG до 20 КБ.');
  const x={id:index<0?'custom-'+randomUUID():items[index].id,name,muscles,equipment,tip:'Упражнение тренера',photo:body.photo===undefined?items[index]?.photo??null:body.photo};
  if(index<0)next.push(x);else next[index]=x;
 }else fail('Неизвестное действие.');
 try{await db.write(path,{version:1,items:next},row?.etag,ttl)}catch{fail('Библиотека изменилась или недоступна. Обнови список.',409)}
 const saved=await db.read(path);return {items:next.map(({photo,...x})=>({...x,hasPhoto:!!photo})),revision:saved?.etag??null};
}
