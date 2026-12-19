import {validateInitData} from '../lib/miniapp.mjs';
import {socialAction,SocialError} from '../lib/social.mjs';
const json=(b,status=200)=>Response.json(b,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default {async fetch(req){
 if(req.method!=='POST'||process.env.VERCEL_ENV!=='production')return json({error:'Unavailable'},405);
 try{
  if(!req.body||Number(req.headers.get('content-length')||0)>2200000)return json({error:'Запрос слишком большой.'},413);
  const reader=req.body.getReader(),chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2200000){await reader.cancel();return json({error:'Запрос слишком большой.'},413)}chunks.push(value)}}finally{reader.releaseLock()}
  const b=JSON.parse(Buffer.concat(chunks).toString('utf8')),token=process.env.TELEGRAM_BOT_TOKEN,user=validateInitData(b.initData,token);
  if(!user)return json({error:'Открой приложение заново из Telegram.'},401);
  return json(await socialAction(token,user.id,b.action,b));
 }catch(e){if(e instanceof SocialError)return json({error:e.message},e.status);console.error('Social request failed');return json({error:'Не удалось загрузить сообщество.'},503)}
}};
