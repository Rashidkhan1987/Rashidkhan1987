import {boundedBody,parseJsonBody,RequestBodyError} from '../lib/request-body.mjs';
import {validateInitData} from '../lib/miniapp.mjs';
import {socialAction,SocialError,socialFailureCode} from '../lib/social.mjs';
const json=(b,status=200)=>Response.json(b,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default {async fetch(req){
 if(req.method!=='POST'||process.env.VERCEL_ENV!=='production')return json({error:'Unavailable'},405);
 let action;
 try{
  const b=parseJsonBody(await boundedBody(req,2200000)),token=process.env.TELEGRAM_BOT_TOKEN,user=validateInitData(b.initData,token);
  if(!user)return json({error:'Открой приложение заново из Telegram.'},401);
  action=typeof b.action==='string'&&/^[a-z]{1,16}$/.test(b.action)?b.action:'unknown';
  return json(await socialAction(token,user.id,b.action,b));
 }catch(e){if(e instanceof RequestBodyError)return json({error:e.message},e.status);if(e instanceof SocialError)return json({error:e.message},e.status);const code=socialFailureCode(e);console.error('Social request failed',action||'parse',code);return json({error:action==='delete'?'Не удалось удалить публикацию. Повтори попытку. Код: '+code:'Не удалось загрузить сообщество.',code},503)}
}};
