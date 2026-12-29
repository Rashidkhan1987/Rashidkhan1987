import {meteredGatewayFetch} from './ai-usage.mjs';
import {answer} from './bot.mjs';
import {createHmac,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {storage} from './memory.mjs';
import {clubPath} from './club.mjs';
import {administratorId} from './privacy.mjs';
import {fitnessPath,parsePortions,estimateNutrition,recognizeFoodBytes,reserveAI} from './fitness.mjs';
const TTL=90,DAY=86400000;
export class PersonalError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(m,s)=>{throw new PersonalError(m,s)};
const key=(token,id)=>createHmac('sha256',token).update('personal/v1:'+id).digest();
const photoKey=(token,id)=>createHmac('sha256',token).update('personal-photo-encryption/v1:'+id).digest();
export const personalPath=(token,id)=>'personal/v1/'+key(token,id).toString('hex')+'.json';
const day=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const validDate=(d,now)=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&d<=day(now)&&d>='2000-01-01'&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{32,36}$/i.test(id);
const clean=(s,max)=>typeof s==='string'&&s.trim()&&s.trim().length<=max&&!/[\p{C}<>]/u.test(s)?s.trim():null;
function imageBytes(value){if(typeof value!=='string'||value.length>280000||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))fail('Фото должно быть JPEG до 200 КБ.');const b=Buffer.from(value,'base64');if(b.length<16||b.length>200000||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)fail('Неверный JPEG-файл.');return b}
function seal(token,id,bytes){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',photoKey(token,id),iv),encrypted=Buffer.concat([c.update(bytes),c.final()]);return {iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),data:encrypted.toString('base64')}}
function open(token,id,p){const d=createDecipheriv('aes-256-gcm',photoKey(token,id),Buffer.from(p.iv,'base64'));d.setAuthTag(Buffer.from(p.tag,'base64'));return Buffer.concat([d.update(Buffer.from(p.data,'base64')),d.final()]).toString('base64')}
const personalBlank=()=>({version:1,measurements:[],photos:[]});
function foodState(row,now){return row?.profile?.version===2&&row.profile.expiresAt>now?row.profile:{version:2,expiresAt:now+TTL*DAY,profile:{},workouts:[],meals:[],state:null,lastUpdate:null,recentUpdates:[]}}
const foodLimits={kcal:20000,protein:2000,fat:2000,carbs:2000};
function dailyFood(f,now){
 const date=day(now),totals={};
 for(const key of Object.keys(foodLimits))totals[key]=[0,0];
 let missing=0,count=0;
 for(const item of f.meals){
  if(item.date!==date)continue;
  count++;
  if(!item.nutrients){missing++;continue}
  for(const key of Object.keys(totals)){
   totals[key][0]+=item.nutrients[key][0];totals[key][1]+=item.nutrients[key][1];
  }
 }
 return {date,count,missing,totals,goals:f.foodGoals||{}};
}
function view(p,f,now){return {daily:f.profile.adult==='yes'?dailyFood(f,now):null,measurements:p.measurements,photos:p.photos.map(({id,date})=>({id,date})),meals:f.meals.slice(-100).map((x,i)=>({...x,index:f.meals.length-Math.min(100,f.meals.length)+i})),adult:f.profile?.adult==='yes'}}
async function isMember(token,id,db,now){const code=createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);const m=(await db.read(clubPath(token)))?.profile?.members?.[code];return id===administratorId()||!!(m&&!m.manual&&m.id===id&&m.until>now)}
export async function personalAction(token,id,action,b,{db=storage,now=Date.now(),auth=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN,quota=reserveAI,fetcher=fetch,recognize=recognizeFoodBytes,estimate=estimateNutrition}={}){
 const path=personalPath(token,id),foodPath=fitnessPath(token,id),[row,fr]=await Promise.all([db.read(path),db.read(foodPath)]);
 const p=row?.profile?.version===1?structuredClone(row.profile):personalBlank(),f=structuredClone(foodState(fr,now));
 const response=message=>({personal:view(p,f,now),message});
 if(action==='personal_dashboard')return response('');
 if(action==='photo_get'){if(f.profile.adult!=='yes')fail('Этот раздел доступен только взрослым.',403);const photo=p.photos.find(x=>x.id===b.id);if(!photo)fail('Фото не найдено.',404);return {image:open(token,id,photo)}}
 if(b.confirm!==true)fail('Подтверди действие.');
 if(!['personal_delete','meal_delete','food_goals_clear'].includes(action)&&!await isMember(token,id,db,now))fail('Сначала подключи клуб.',403);
 const save=async()=>{await db.write(path,p,row?.etag,TTL)};
 const saveFood=async()=>{f.expiresAt=now+TTL*DAY;await db.write(foodPath,f,fr?.etag,TTL)};
 if(action==='food_menu'){
  if(f.profile.adult!=='yes'||b.shareToday!==true)fail('Нужно подтверждение возраста и разрешение на передачу сводки.',403);
  const d=dailyFood(f,now);
  if(b.date!==d.date)fail('Наступил новый день. Открой питание заново.',409);
  if(!auth)fail('ИИ сейчас недоступен.',503);
  const dishes=f.meals.filter(m=>m.date===d.date).slice(-8).map(m=>String(m.description||'').slice(0,60));
  const remaining={};
  for(const [k,[lo,hi]] of Object.entries(d.totals)){
   if(!d.missing&&d.goals[k])remaining[k]=[d.goals[k]-hi,d.goals[k]-lo];
  }
  const text=JSON.stringify({dishes,records:d.count,missing:d.missing,totals:d.totals,goals:d.goals,remaining});
  if(!await quota(token,id,'text',db))fail('Лимит вопросов исчерпан или ИИ временно недоступен.',429);
  try{return {reply:await answer(text,auth,meteredGatewayFetch(fetcher,{token,db,kind:'nutrition_chat'}),null,false,null,[],{adult:true,menu:true})}}
  catch{fail('Не удалось составить меню. Попробуй позже.',503)}
 }
 if(action==='food_ask'){
  const question=typeof b.question==='string'?b.question.trim():'';
  if(!question||question.length>800)fail('Напиши вопрос до 800 символов.');
  if(!auth)fail('ИИ сейчас недоступен.',503);
  if(!await quota(token,id,'text',db))fail('Лимит вопросов исчерпан или ИИ временно недоступен.',429);
  try{return {reply:await answer(question,auth,meteredGatewayFetch(fetcher,{token,db,kind:'nutrition_chat'}),null,false,null,[],{adult:f.profile.adult==='yes'})}}
  catch{fail('Не удалось получить ответ. Попробуй позже.',503)}
 }
 if(action==='food_recognize'||action==='food_estimate'){
  if(!auth)fail('ИИ сейчас недоступен.',503);
  const bytes=action==='food_recognize'?imageBytes(b.image):null,items=action==='food_estimate'&&f.profile.adult==='yes'&&parsePortions(b.portions);
  if(action==='food_estimate'&&!items)fail('Для оценки взрослым нужно подтвердить состав и вес продуктов в граммах.');
  if(!await quota(token,id,bytes?'photo':'text',db))fail('Доступно участникам группы в пределах лимита ИИ.',429);
  return bytes?{description:await recognize(bytes,auth,meteredGatewayFetch(fetcher,{token,db,kind:'food_photo'}))}:{nutrients:await estimate(items,auth,meteredGatewayFetch(fetcher,{token,db,kind:'nutrition'}))};
 }
 if(action==='personal_adult'){if(typeof b.adult!=='boolean')fail('Подтверди возрастную группу.');f.profile.adult=b.adult?'yes':'no';await saveFood();return response('Настройки сохранены.')}
 if(action==='food_goals_clear'){
  delete f.foodGoals;await saveFood();return response('Цели удалены.');
 }
 if(action==='food_goals'){
  if(f.profile.adult!=='yes')fail('Цели доступны взрослым.',403);
  const goals={};
  for(const [key,max] of Object.entries(foodLimits)){
   const value=b.goals?.[key];if(value===undefined)continue;
   if(!Number.isInteger(value)||value<1||value>max)fail('Проверь дневные цели.');
   goals[key]=value;
  }
  if(!Object.keys(goals).length)fail('Укажи хотя бы одну цель.');
  f.foodGoals=goals;await saveFood();return response('Дневные цели сохранены.');
 }
 if(action==='meal_save'){
  const description=clean(b.description,180);if(!validId(b.id)||!description||!validDate(b.date,now))fail('Укажи блюдо и дату.');
  const item={id:b.id,date:b.date,description};
  if(b.nutrients!==undefined&&b.nutrients!==null){if(f.profile.adult!=='yes')fail('Числовые данные доступны взрослым.');const n={};for(const k of ['kcal','protein','fat','carbs']){const a=b.nutrients[k],max=k==='kcal'?20000:2000;if(!Array.isArray(a)||a.length!==2||!a.every(Number.isInteger)||a[0]<0||a[1]<a[0]||a[1]>max)fail('Проверь значения КБЖУ.');n[k]=a}item.nutrients=n}
  const old=f.meals.find(x=>x.id===b.id);if(old){if(JSON.stringify(old)!==JSON.stringify(item))fail('Запись уже существует.',409);return response('Уже сохранено.')}
  if(f.meals.length>=500)fail('Дневник заполнен.');f.meals.push(item);await saveFood();return response('Блюдо сохранено.');
 }
 if(action==='meal_delete'){const i=b.index,item=f.meals[i];if(!Number.isInteger(i)||!item||item.description!==b.description||item.date!==b.date)fail('Запись изменилась. Обнови список.',409);f.meals.splice(i,1);await saveFood();return response('Запись удалена.')}
 if(action==='measurement_save'||action==='photo_save'){
  if(f.profile.adult!=='yes')fail('Этот раздел доступен только взрослым.');
  if(!validId(b.id)||!validDate(b.date,now))fail('Проверь дату.');
  if(action==='measurement_save'){
   const item={id:b.id,date:b.date};for(const name of ['weight','waist','chest','hips']){const v=b[name];if(v===undefined||v===null||v==='')continue;if(typeof v!=='number'||!Number.isFinite(v)||v<=0||v>500)fail('Проверь введённые замеры.');item[name]=Math.round(v*10)/10}
   if(Object.keys(item).length===2)fail('Добавь хотя бы один замер.');const old=p.measurements.find(x=>x.id===b.id);if(old){if(JSON.stringify(old)!==JSON.stringify(item))fail('Запись уже существует.',409);return response('Уже сохранено.')}
   if(p.measurements.length>=120)fail('До 120 записей.');p.measurements.push(item);
  }else{
   if(p.photos.some(x=>x.id===b.id))return response('Фото уже сохранено.');
   if(p.photos.length>=6)fail('До 6 фото. Удали старое фото.');const bytes=imageBytes(b.image);p.photos.push({id:b.id,date:b.date,...seal(token,id,bytes)});
  }
  await save();return response('Сохранено.');
 }
 if(action==='personal_delete'){
  if(!['photos','measurements'].includes(b.kind)||!validId(b.id))fail('Неверная запись.');
  p[b.kind]=p[b.kind].filter(x=>x.id!==b.id);await save();return response('Запись удалена.');
 }
 fail('Неизвестное действие.');
}


export async function homeFood(token,id,db,now){
 const f=foodState(await db.read(fitnessPath(token,id)),now);
 if(f.profile?.adult!=='yes')return null;
 const d=dailyFood(f,now);
 return {count:d.count,missing:d.missing,kcal:d.totals.kcal,goal:d.goals.kcal||null};
}
