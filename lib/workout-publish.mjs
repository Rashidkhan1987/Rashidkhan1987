import {createHmac} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {administratorId} from './privacy.mjs';
import {getBoundDestination,verifyPrivateChannel} from './daily.mjs';
import {workoutFor,workoutCaption} from './workouts.mjs';
import {miniUrl} from './app-link.mjs';
const pathFor=(token,key)=>'workout-publication/v1/'+createHmac('sha256',token).update('daily-hyrox').digest('hex')+'/'+key+'.json';
const FONT={
 A:'01110/10001/10001/11111/10001/10001/10001',B:'11110/10001/10001/11110/10001/10001/11110',C:'01111/10000/10000/10000/10000/10000/01111',D:'11110/10001/10001/10001/10001/10001/11110',E:'11111/10000/10000/11110/10000/10000/11111',F:'11111/10000/10000/11110/10000/10000/10000',G:'01111/10000/10000/10111/10001/10001/01111',H:'10001/10001/10001/11111/10001/10001/10001',I:'11111/00100/00100/00100/00100/00100/11111',J:'00111/00010/00010/00010/10010/10010/01100',K:'10001/10010/10100/11000/10100/10010/10001',L:'10000/10000/10000/10000/10000/10000/11111',M:'10001/11011/10101/10101/10001/10001/10001',N:'10001/11001/10101/10011/10001/10001/10001',O:'01110/10001/10001/10001/10001/10001/01110',P:'11110/10001/10001/11110/10000/10000/10000',Q:'01110/10001/10001/10001/10101/10010/01101',R:'11110/10001/10001/11110/10100/10010/10001',S:'01111/10000/10000/01110/00001/00001/11110',T:'11111/00100/00100/00100/00100/00100/00100',U:'10001/10001/10001/10001/10001/10001/01110',V:'10001/10001/10001/10001/10001/01010/00100',W:'10001/10001/10001/10101/10101/11011/10001',X:'10001/10001/01010/00100/01010/10001/10001',Y:'10001/10001/01010/00100/00100/00100/00100',Z:'11111/00001/00010/00100/01000/10000/11111',
 '0':'01110/10001/10011/10101/11001/10001/01110','1':'00100/01100/00100/00100/00100/00100/01110','2':'01110/10001/00001/00010/00100/01000/11111','3':'11110/00001/00001/01110/00001/00001/11110','4':'00010/00110/01010/10010/11111/00010/00010','5':'11111/10000/10000/11110/00001/00001/11110','6':'01110/10000/10000/11110/10001/10001/01110','7':'11111/00001/00010/00100/01000/01000/01000','8':'01110/10001/10001/01110/10001/10001/01110','9':'01110/10001/10001/01111/00001/00001/01110',
 '+':'00000/00100/00100/11111/00100/00100/00000','&':'01100/10010/10100/01000/10101/10010/01101','-':'00000/00000/00000/11111/00000/00000/00000','/':'00001/00010/00010/00100/01000/01000/10000',' ':'00000/00000/00000/00000/00000/00000/00000'
};
export function workoutImage(workout){
 const w=720,h=420,row=w*3+1,pixels=Buffer.alloc(row*h),lime=[209,250,85],white=[233,239,228],dark=[15,20,15];
 const put=(x,y,c)=>{if(x<0||x>=w||y<0||y>=h)return;const i=y*row+x*3+1;pixels[i]=c[0];pixels[i+1]=c[1];pixels[i+2]=c[2]};
 const rect=(x,y,ww,hh,c)=>{for(let yy=y;yy<y+hh;yy++)for(let xx=x;xx<x+ww;xx++)put(xx,yy,c)};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const g=Math.max(0,1-Math.hypot(x-610,y-60)/700),line=x>470&&((x+y*.55)%43)<3;put(x,y,line?[67,85,38]:[Math.round(13+18*g),Math.round(19+26*g),Math.round(15+10*g)])}
 function text(s,x,y,scale,color){for(const ch of s.toUpperCase()){const rows=(FONT[ch]||FONT[' ']).split('/');for(let yy=0;yy<7;yy++)for(let xx=0;xx<5;xx++)if(rows[yy][xx]==='1')rect(x+xx*scale,y+yy*scale,scale,scale,color);x+=6*scale}}
 rect(40,44,7,330,lime);text('GSPORT / FITNESS',63,48,3,white);text('HYROX',63,105,13,lime);rect(63,212,570,2,[85,106,48]);text(workout.title,63,238,4,white);
 text('WORKOUT OF THE DAY',63,294,3,lime);text(workout.key,63,329,3,white);
 rect(565,47,104,48,lime);text('DAY '+String(workout.index+1).padStart(2,'0'),575,64,2,dark);
 const crc=bytes=>{let c=0xffffffff;for(const v of bytes){c^=v;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0};
 function chunk(type,data){const t=Buffer.from(type),len=Buffer.alloc(4),sum=Buffer.alloc(4);len.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([t,data])));return Buffer.concat([len,t,data,sum])}
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
export async function publishWorkout(token,now=new Date(),db=storage,send=telegram,fetcher=fetch){
 const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Sakhalin',hour:'2-digit',hourCycle:'h23'}).format(now));
 if(hour<9)return {status:'before_window'};
 const group=await getBoundDestination(token,db),owner=administratorId();
 if(!owner||!group||group.owner!==owner||!Number.isSafeInteger(group.chatId)||group.chatId>=0)return {status:'not_bound'};
 if(group.chatType==='channel'){if(await verifyPrivateChannel(token,group.chatId,owner,send)!=='verified')return {status:'channel_not_verified'}}
 else{const member=await send(token,'getChatMember',{chat_id:group.chatId,user_id:owner});if(!['administrator','creator'].includes(member?.status))return {status:'owner_not_admin'}}
 const bot=await send(token,'getMe');if(!bot?.username||!/^[a-zA-Z0-9_]{3,64}$/.test(bot.username))return {status:'bot_unknown'};
 const workout=workoutFor(now),lock=pathFor(token,workout.key);
 if(await db.read(lock))return {status:'already_sent'};
 try{await db.write(lock,{date:workout.key},undefined,3)}catch(e){if(await db.read(lock))return {status:'already_sent'};throw e}
 const form=new FormData();form.set('chat_id',String(group.chatId));if(group.threadId)form.set('message_thread_id',String(group.threadId));form.set('caption',workoutCaption(workout));form.set('parse_mode','HTML');
 form.set('photo',new Blob([workoutImage(workout)],{type:'image/png'}),'gsport-hyrox.png');
 form.set('reply_markup',JSON.stringify({inline_keyboard:[[{text:'🏁 Тренировка и результат',url:'https://t.me/'+bot.username+'?start=hyrox_day'}]]}));
 const response=await fetcher('https://api.telegram.org/bot'+token+'/sendPhoto',{method:'POST',body:form,signal:AbortSignal.timeout(20000)}),out=await response.json();
 if(!response.ok||!out.ok){if(response.status>=400&&response.status<500&&out.ok===false){const claimed=await db.read(lock);if(claimed?.etag)await db.remove(lock,claimed.etag)}throw Error('workout_photo_failed')}
 return {status:'published',day:workout.key};
}
export const workoutMiniButton={text:'📱 Открыть HYROX и записать результат',web_app:{url:miniUrl+'?tab=hyrox'}};
export function workoutRoute(update){
 const cb=update.callback_query,m=update.message;
 if(cb?.data==='wod:today')return true;
 return /^(?:\/start(?:@\w+)?\s+hyrox_day|(?:hyrox|хайрокс|хайрекс)\s*(?:[-—:]\s*)?(?:тренировка дня)|тренировка дня(?:\s+(?:hyrox|хайрокс|хайрекс))?)$/iu.test(String(m?.text||'').trim());
}
export async function replyWorkout(update,token,send=telegram,now=new Date()){
 const cb=update.callback_query,m=cb?.message||update.message,u=cb?.from||m?.from;
 if(m?.chat?.type!=='private'||!Number.isSafeInteger(u?.id)||m.chat.id!==u.id||u.is_bot)return false;
 if(cb)await send(token,'answerCallbackQuery',{callback_query_id:cb.id});
 await send(token,'sendMessage',{chat_id:u.id,text:workoutCaption(workoutFor(now)),parse_mode:'HTML',reply_markup:{inline_keyboard:[[workoutMiniButton]]}});
 return true;
}
