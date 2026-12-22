import {vpnReminders} from '../lib/gforce.mjs';
import {storage} from '../lib/memory.mjs';
import {telegram} from '../lib/bot.mjs';
import {timingSafeEqual} from 'node:crypto';
import {bookingReminders} from '../lib/club.mjs';
import {pinBoundGroupApp} from '../lib/group-app.mjs';
export default {async fetch(request){
 const secret=process.env.CRON_SECRET,token=process.env.TELEGRAM_BOT_TOKEN;
 if(request.method!=='GET'||!secret||!token)return new Response('Unauthorized',{status:401});
 const a=Buffer.from('Bearer '+secret),b=Buffer.from(request.headers.get('authorization')||'');
 if(a.length!==b.length||!timingSafeEqual(a,b))return new Response('Unauthorized',{status:401});
 // The existing recurring 15-minute job also keeps the channel entry pinned.
 // Keep booking reminders independent so either operation can fail without skipping the other.
 const [bookings,pin,vpn]=await Promise.allSettled([bookingReminders(token),pinBoundGroupApp(token),vpnReminders(token,storage,telegram)]);
 if(vpn.status==='rejected')console.error('VPN reminders unavailable');
 if(pin.status==='fulfilled')console.info('Gsport app pin:',pin.value.status,pin.value.pinConfirmed===true?'confirmed':'');
 else console.error('App pin check unavailable');
 if(bookings.status==='rejected'){console.error('Booking reminders unavailable');return new Response('Failed',{status:503});}
 return Response.json({...bookings.value,appPin:pin.status==='fulfilled'?pin.value.status:'error'});

}};

