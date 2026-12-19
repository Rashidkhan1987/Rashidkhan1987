import {validateInitData} from '../lib/miniapp.mjs';
import {garminList,garminDetail,importFit,garminDelete,GarminError,maxFitBytes} from '../lib/garmin.mjs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default {async fetch(req){
 if(req.method!=='POST'||process.env.VERCEL_ENV!=='production')return json({error:'Unavailable'},405);
 const token=process.env.TELEGRAM_BOT_TOKEN;
 try{
  const len=Number(req.headers.get('content-length')||0);if(len>maxFitBytes+20000)return json({error:'FIT-файл должен быть до 2 МБ.'},413);
  if(req.headers.get('content-type')?.startsWith('multipart/form-data')){
   const form=await req.formData(),user=validateInitData(form.get('initData'),token);if(!user)return json({error:'Открой приложение заново из Telegram.'},401);
   const file=form.get('file');if(!(file instanceof Blob)||file.size>maxFitBytes||file.size<16)return json({error:'Выбери файл .fit до 2 МБ.'},400);
   return json(await importFit(token,user.id,new Uint8Array(await file.arrayBuffer()),{consent:form.get('consent')==='true',gps:form.get('gps')==='true'}));
  }
  const raw=await req.text();if(raw.length>12000)return json({error:'В запросе слишком много данных.'},400);
  const body=JSON.parse(raw),user=validateInitData(body.initData,token);if(!user)return json({error:'Открой приложение заново из Telegram.'},401);
  if(body.action==='list')return json({activities:await garminList(token,user.id)});
  if(body.action==='detail')return json({activity:await garminDetail(token,user.id,body.id)});
  if(body.action==='delete'&&body.confirm===true)return json({activities:await garminDelete(token,user.id,body.id),message:'Данные удалены.'});
  return json({error:'Неизвестное действие.'},400);
 }catch(e){if(e instanceof GarminError)return json({error:e.message},e.status);console.error('Garmin import unavailable');return json({error:'Не удалось обработать запрос. Попробуй позже.'},503)}
}};
