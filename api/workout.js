import {timingSafeEqual} from 'node:crypto';
export default {async fetch(request){
 const secret=process.env.CRON_SECRET,token=process.env.TELEGRAM_BOT_TOKEN;
 if(request.method!=='GET'||!secret||!token||process.env.VERCEL_ENV!=='production')return new Response('Unauthorized',{status:401});
 const a=Buffer.from('Bearer '+secret),b=Buffer.from(request.headers.get('authorization')||'');
 if(a.length!==b.length||!timingSafeEqual(a,b))return new Response('Unauthorized',{status:401});
 return Response.json({status:'group_publication_disabled'});
}};
