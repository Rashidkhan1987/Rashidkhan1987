import {timingSafeEqual} from 'node:crypto';
import {morningReminders} from '../lib/club.mjs';
export default {async fetch(request){
 const secret=process.env.CRON_SECRET,token=process.env.TELEGRAM_BOT_TOKEN;
 if(request.method!=='GET'||!secret||!token)return new Response('Unauthorized',{status:401});
 const a=Buffer.from('Bearer '+secret),b=Buffer.from(request.headers.get('authorization')||'');
 if(a.length!==b.length||!timingSafeEqual(a,b))return new Response('Unauthorized',{status:401});
 try{return Response.json(await morningReminders(token));}catch{console.error('Morning reminders failed');return new Response('Failed',{status:503});}
}};
