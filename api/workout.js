import {timingSafeEqual} from 'node:crypto';
import {publishWorkout} from '../lib/workout-publish.mjs';
export default {async fetch(request){
 const secret=process.env.CRON_SECRET,token=process.env.TELEGRAM_BOT_TOKEN;
 if(request.method!=='GET'||!secret||!token||process.env.VERCEL_ENV!=='production')return new Response('Unauthorized',{status:401});
 const a=Buffer.from('Bearer '+secret),b=Buffer.from(request.headers.get('authorization')||'');
 if(a.length!==b.length||!timingSafeEqual(a,b))return new Response('Unauthorized',{status:401});
 try{const result=await publishWorkout(token);console.info('HYROX workout:',result.status);return Response.json(result)}catch{console.error('HYROX workout publication failed');return new Response('Failed',{status:503})}
}};
