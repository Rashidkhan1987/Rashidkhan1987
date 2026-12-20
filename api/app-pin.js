import {timingSafeEqual} from 'node:crypto';
import {pinBoundGroupApp} from '../lib/group-app.mjs';
export default {async fetch(request){
 const secret=process.env.CRON_SECRET,token=process.env.TELEGRAM_BOT_TOKEN;
 if(request.method!=='GET'||!secret||!token||process.env.VERCEL_ENV!=='production')return new Response('Unauthorized',{status:401});
 const a=Buffer.from('Bearer '+secret),b=Buffer.from(request.headers.get('authorization')||'');
 if(a.length!==b.length||!timingSafeEqual(a,b))return new Response('Unauthorized',{status:401});
 try{
  const r=await pinBoundGroupApp(token);
  console.info('Gsport app pin:',r.status,r.pinConfirmed===true?'confirmed':'');
  return Response.json({status:r.status,pinConfirmed:r.pinConfirmed===true});
 }catch{console.error('App pin check unavailable');return new Response('Failed',{status:503})}
}};
