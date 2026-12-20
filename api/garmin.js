import {boundedBody,parseJsonBody,RequestBodyError} from '../lib/request-body.mjs';
import {validateInitData} from '../lib/miniapp.mjs';
import {garminList,garminDetail,importFit,garminDelete,GarminError,maxFitBytes} from '../lib/garmin.mjs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default {async fetch(req){
 if(req.method!=='POST'||process.env.VERCEL_ENV!=='production')return json({error:'Unavailable'},405);
 const token=process.env.TELEGRAM_BOT_TOKEN;
 try{
  if(req.headers.get('content-type')?.startsWith('multipart/form-data')){
   const raw=await boundedBody(req,maxFitBytes+20000);let form;
   try{form=await new Response(raw,{headers:{'content-type':req.headers.get('content-type')}}).formData()}catch{throw new RequestBodyError('Некорректный файл.')}
   const user=validateInitData(form.get('initData'),token);if(!user)return json({error:'Открой приложение заново из Telegram.'},401);
   const file=form.get('file');if(!(file instanceof Blob)||file.size>maxFitBytes||file.size<16)return json({error:'Выбери файл .fit до 2 МБ.'},400);
   return json(await importFit(token,user.id,new Uint8Array(await file.arrayBuffer()),{consent:form.get('consent')==='true',gps:form.get('gps')==='true'}));
  }
  const body=parseJsonBody(await boundedBody(req,12000)),user=validateInitData(body.initData,token);if(!user)return json({error:'Открой приложение заново из Telegram.'},401);
  if(body.action==='list')return json({activities:await garminList(token,user.id)});
  if(body.action==='detail')return json({activity:await garminDetail(token,user.id,body.id)});
  if(body.action==='delete'&&body.confirm===true)return json({activities:await garminDelete(token,user.id,body.id),message:'Данные удалены.'});
  return json({error:'Неизвестное действие.'},400);
 }catch(e){if(e instanceof RequestBodyError)return json({error:e.message},e.status);if(e instanceof GarminError)return json({error:e.message},e.status);console.error('Garmin import unavailable');return json({error:'Не удалось обработать запрос. Попробуй позже.'},503)}
}};
