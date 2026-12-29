import {createHmac,randomInt} from 'node:crypto';
import {administratorId,personalChat} from './privacy.mjs';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {clubPath,normalize} from './club.mjs';
import {coachAction,CoachError} from './coachapp.mjs';
import {miniUrl} from './app-link.mjs';
const range=0x47500000,span=0x10000;
const setup=m=>/^\/start\s+gsport_client$/i.test(String(m?.text||'').trim());
const selection=m=>Number.isInteger(m?.users_shared?.request_id)&&m.users_shared.request_id>=range&&m.users_shared.request_id<range+span;
export const coachContactRoute=m=>setup(m)||selection(m);
const pendingPath=token=>'coach-contact-picker/v1/'+createHmac('sha256',token).update('owner-picker').digest('hex')+'.json';
const cleanName=s=>Array.from(String(s||'').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim()).slice(0,40).join('');
export async function coachContactUpdate(m,token,{db=storage,send=telegram,now=Date.now()}={}){
 if(!coachContactRoute(m))return false;
 const owner=administratorId();
 if(!owner||!personalChat(m)||m.from.id!==owner)return true;
 const reply=(text,markup)=>send(token,'sendMessage',{chat_id:owner,text,reply_markup:markup,protect_content:true});
 const open=async(text,code)=>{await reply(text,{remove_keyboard:true});await reply('Вернуться в кабинет тренера',{inline_keyboard:[[{text:'Открыть клиентов',web_app:{url:miniUrl+'?tab=coach'+(code?'&client='+code:'')}}]]});};
 const path=pendingPath(token),pending=await db.read(path);
 if(setup(m)){
  const requestId=range+randomInt(span);
  await db.write(path,{requestId,until:now+10*60*1000},pending?.etag,1);
  await reply('Выбери клиента из списка Telegram с его согласия. Если он уже в клубе, откроется существующая карточка. Иначе создадим ручную карточку только с именем, без номера телефона и без подключения личного дневника.',{keyboard:[[{text:'Выбрать клиента',request_users:{request_id:requestId,user_is_bot:false,max_quantity:1,request_name:true}}]],resize_keyboard:true,one_time_keyboard:true});
  return true;
 }
 if(pending?.profile?.requestId!==m.users_shared.request_id||pending.profile.until<=now||pending.profile.used===true){await open('Выбор устарел. Начни заново из приложения.');return true}
 const picked=m.users_shared.users;
 if(!Array.isArray(picked)||picked.length!==1||!Number.isSafeInteger(picked[0]?.user_id)||picked[0].user_id<=0){await open('Не удалось получить выбранного клиента.');return true}
 // Consume the signed picker once. No selected Telegram ID is persisted for manual cards.
 await db.write(path,{...pending.profile,used:true},pending.etag,1);
 const u=picked[0];if(u.user_id===owner){await open('Выбери клиента, а не свой аккаунт.');return true}
 const registered=createHmac('sha256',token).update('club-member/v1:'+u.user_id).digest('hex').slice(0,16);
 const model=normalize((await db.read(clubPath(token)))?.profile,now);
 if(model.members[registered]&&!model.members[registered].manual){await open('Клиент уже подключён. Открываю существующую карточку.',registered);return true}
 const nonce=createHmac('sha256',token).update('contact-picker:'+u.user_id).digest('hex').slice(0,32);
 const code=createHmac('sha256',token).update('mini-manual-client/v1:'+nonce).digest('hex').slice(0,16);
 if(model.members[code]){await open('Карточка этого клиента уже существует.',code);return true}
 const name=cleanName([u.first_name,u.last_name].filter(x=>typeof x==='string').join(' '));
 if(!name){await open('Выбери другого клиента или введи его согласованное имя вручную.');return true}
 try{await coachAction(token,owner,{op:'new_client',name,nonce,confirm:true},{db,send});await open('Клиент добавлен. Теперь можно загрузить фото и назначить программу.',code)}
 catch(e){if(!(e instanceof CoachError))throw e;await open(e.message)}
 return true;
}
