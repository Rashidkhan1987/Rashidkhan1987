import {createHmac,randomInt,randomUUID} from 'node:crypto';
import {administratorId,personalChat} from './privacy.mjs';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {clubPath,normalize} from './club.mjs';
import {coachAction,CoachError} from './coachapp.mjs';
import {miniUrl} from './app-link.mjs';
const range=0x47500000,span=0x10000;
const setup=m=>String(m?.text||'').trim().match(/^\/start\s+gsport_(client|phone)(?:_([a-f0-9]{16}))?$/i);
const selection=m=>Number.isInteger(m?.users_shared?.request_id)&&m.users_shared.request_id>=range&&m.users_shared.request_id<range+span;
const phoneSelection=m=>m?.contact&&typeof m.contact==='object'&&m.from?.id===administratorId()&&personalChat(m);
export const coachContactRoute=m=>Boolean(setup(m)||selection(m)||phoneSelection(m));
const pendingPath=token=>'coach-contact-picker/v1/'+createHmac('sha256',token).update('owner-picker').digest('hex')+'.json';
const cleanName=s=>String(s||'').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,40);
const cardLabel=(m,code)=>m.label||'Клиент '+code.slice(0,8);
export async function coachContactUpdate(m,token,{db=storage,send=telegram,now=Date.now()}={}){
 if(!coachContactRoute(m))return false;
 const owner=administratorId();
 if(!owner||!personalChat(m)||m.from.id!==owner)return true;
 const reply=(text,markup)=>send(token,'sendMessage',{chat_id:owner,text,reply_markup:markup,protect_content:true});
 const open=async(text,code)=>{await reply(text,{remove_keyboard:true});await reply('Вернуться в кабинет тренера',{inline_keyboard:[[{text:'Открыть клиентов',web_app:{url:miniUrl+'?tab=coach'+(code?'&client='+code:'')}}]]});};
 const path=pendingPath(token),pending=await db.read(path),start=setup(m);
 if(start){
  const mode=start[1].toLowerCase()==='phone'?'phone':'telegram',target=start[2]?.toLowerCase()||null;
  const existing=target?normalize((await db.read(clubPath(token)))?.profile,now).members[target]:null;
  if(target&&!existing){await open('Карточка недоступна. Открой список клиентов.');return true}
  const requestId=range+randomInt(span);
  const record={mode,requestId,nonce:randomUUID(),until:now+10*60*1000,...(target?{target,expectedName:cardLabel(existing,target)}:{})};
  await db.write(path,record,pending?.etag,1);
  const purpose=target?'Выбери контакт, имя которого нужно поставить в существующей карточке «'+record.expectedName+'».':'Выбери клиента с его согласия. Если он уже подключён, откроется существующая карточка.';
  if(mode==='phone'){
   // request_contact can share only the owner's own phone. Use the regular
   // contact attachment picker for a different saved person, never request the owner's number.
   await reply(purpose+'\n\nНажми 📎 → «Контакт» и отправь нужного человека из телефонной книги. Telegram передаст контакт в этот чат; в приложении сохраняется только имя, номер не записывается.',{remove_keyboard:true});
  }else{
   await reply(purpose+'\nНажми кнопку и выбери контакт Telegram.',{keyboard:[[{text:'Выбрать клиента',request_users:{request_id:requestId,user_is_bot:false,max_quantity:1,request_name:true}}]],resize_keyboard:true,one_time_keyboard:true});
  }
  return true;
 }
 const p=pending?.profile,phone=Boolean(phoneSelection(m));
 // Unrelated contact attachments do not become clients without a fresh explicit picker request.
 if(phone&&(!p||p.mode!=='phone'||p.used===true||p.until<=now))return false;
 if(!p||p.until<=now||p.used===true||!phone&&(p.mode==='phone'||p.requestId!==m.users_shared?.request_id)){await open('Выбор устарел. Начни заново из приложения.');return true}
 let u;
 if(phone){
  u=m.contact; // Only the first/last name and optional Telegram ID are read below.
 }else{
  const picked=m.users_shared?.users;
  if(!Array.isArray(picked)||picked.length!==1||!Number.isSafeInteger(picked[0]?.user_id)||picked[0].user_id<=0){await open('Не удалось получить выбранного клиента.');return true}
  u=picked[0];
 }
 const uid=Number.isSafeInteger(u.user_id)&&u.user_id>0?u.user_id:null;
 if(uid===owner){await open('Выбери клиента, а не свой аккаунт.');return true}
 const name=cleanName([u.first_name,u.last_name].filter(x=>typeof x==='string').join(' '));
 const validName=Boolean(name)&&!/@|\d{5,}/u.test(name);
 // Consume the request once; neither phone, vCard, nor raw Telegram ID is persisted.
 await db.write(path,{...p,used:true},pending.etag,1);
 const model=normalize((await db.read(clubPath(token)))?.profile,now);
 if(p.target){
  if(!validName){await open('Выбери контакт с именем, а не только с номером.',p.target);return true}
  const current=model.members[p.target];
  if(!current||cardLabel(current,p.target)!==p.expectedName){await open('Карточка изменилась. Открой её снова.');return true}
  try{await coachAction(token,owner,{op:'rename',code:p.target,name,confirm:true},{db,send});await open('Имя клиента обновлено.',p.target)}
  catch(e){if(!(e instanceof CoachError))throw e;await open(e.message,p.target)}
  return true;
 }
 if(uid){
  const registered=createHmac('sha256',token).update('club-member/v1:'+uid).digest('hex').slice(0,16);
  if(model.members[registered]&&!model.members[registered].manual){await open('Клиент уже подключён. Открываю существующую карточку.',registered);return true}
 }
 const nonce=uid?createHmac('sha256',token).update('contact-picker:'+uid).digest('hex').slice(0,32):p.nonce;
 const code=createHmac('sha256',token).update('mini-manual-client/v1:'+nonce).digest('hex').slice(0,16);
 if(model.members[code]){await open('Карточка этого клиента уже существует.',code);return true}
 if(!validName){await open('Выбери контакт с именем, а не только с номером.');return true}
 try{await coachAction(token,owner,{op:'new_client',name,nonce,confirm:true},{db,send});await open('Клиент добавлен.',code)}
 catch(e){if(!(e instanceof CoachError))throw e;await open(e.status===409?'Карточка с таким именем уже есть. Проверь список клиентов.':e.message)}
 return true;
}
