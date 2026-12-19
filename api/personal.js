import {validateInitData} from '../lib/miniapp.mjs';
import {personalAction,PersonalError} from '../lib/personal.mjs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default {async fetch(req){
 if(req.method!=='POST'||process.env.VERCEL_ENV!=='production')return json({error:'Unavailable'},405);
 try{
  if(Number(req.headers.get('content-length')||0)>300000)return json({error:'Слишком большой файл.'},413);
  const raw=await req.text();if(Buffer.byteLength(raw)>300000)return json({error:'Слишком большой файл.'},413);
  const b=JSON.parse(raw),token=process.env.TELEGRAM_BOT_TOKEN,user=validateInitData(b.initData,token);if(!user)return json({error:'Открой приложение заново из Telegram.'},401);
  return json(await personalAction(token,user.id,b.action,b));
 }catch(e){if(e instanceof PersonalError)return json({error:e.message},e.status);console.error('Personal request failed');return json({error:'Не удалось выполнить запрос.'},503)}
}};
