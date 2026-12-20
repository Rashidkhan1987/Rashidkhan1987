import {boundedBody,parseJsonBody,RequestBodyError} from '../lib/request-body.mjs';
import {validateInitData} from '../lib/miniapp.mjs';
import {storyAction,StoryError,storyRequestMax} from '../lib/stories.mjs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export default {async fetch(req){
 if(req.method!=='POST'||process.env.VERCEL_ENV!=='production')return json({error:'Unavailable'},405);
 try{
  const b=parseJsonBody(await boundedBody(req,storyRequestMax)),token=process.env.TELEGRAM_BOT_TOKEN,user=validateInitData(b.initData,token);if(!user)return json({error:'Открой приложение заново из Telegram.'},401);
  return json(await storyAction(token,user.id,b.action,b));
 }catch(e){if(e instanceof RequestBodyError)return json({error:e.message},e.status);if(e instanceof StoryError)return json({error:e.message},e.status);console.error('Stories request failed');return json({error:'Не удалось загрузить истории.'},503)}
}};
