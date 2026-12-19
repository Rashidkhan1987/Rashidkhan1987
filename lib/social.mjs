import {createHmac,randomUUID} from 'node:crypto';
import {storage} from './memory.mjs';
import {administratorId} from './privacy.mjs';
import {memberAccess} from './access.mjs';
const DAY=86400000;
export const groups={club:'Общий чат',hyrox:'HYROX Team',strength:'Силовой клуб',nutrition:'Питание',feed:'Лента клуба'};
export const socialId=(token,id)=>createHmac('sha256',token).update('social/member/v1:'+id).digest('hex').slice(0,32);
export const socialPath=token=>'social/v1/'+createHmac('sha256',token).update('social/index/v1').digest('hex')+'.json';
export class SocialError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(m,s)=>{throw new SocialError(m,s)};
const clean=(s,max)=>typeof s==='string'&&s.trim()&&s.length<=max&&!/[<>\p{Cf}\p{Cc}]/u.test(s.replace(/\n/g,''))?s.trim():null;
const fresh=()=>({version:1,profiles:{},links:[],blocks:[],messages:[],reports:[],bans:[],rates:{}});
export async function socialState(token,db=storage){const row=await db.read(socialPath(token));if(row&&row.profile?.version!==1)throw Error('Invalid community state');return {row,s:row?.profile||fresh()}}
export const blocked=(s,a,b)=>s.blocks.some(x=>x.from===a&&x.to===b||x.from===b&&x.to===a);
const pair=(a,b)=>[a,b].sort().join(':');
const safePerson=(s,k)=>s.profiles[k]?{id:k,name:s.profiles[k].name,focus:s.profiles[k].focus}:null;
export async function socialAction(token,id,action,b,{db=storage,now=Date.now(),access=memberAccess}={}){
 const owner=id===administratorId(),me=socialId(token,id);
 if(!owner&&await access(token,id,{db})!=='allowed')fail('Сообщество доступно только участникам клуба.',403);
 for(let attempt=0;attempt<3;attempt++){
  const {row,s}=await socialState(token,db),profile=safePerson(s,me),banned=s.bans.includes(me);
  s.messages=s.messages.filter(m=>m.at>now-30*DAY);
  for(const k of Object.keys(s.rates))if(s.rates[k]<now-DAY)delete s.rates[k];
  s.reports=s.reports.filter(m=>m.at>now-30*DAY);
  s.links=s.links.filter(l=>l.status==='accepted'||l.at>now-7*DAY);
  const visible=k=>!!s.profiles[k]&&!s.bans.includes(k)&&!blocked(s,me,k);
  const links=s.links.filter(l=>l.from===me||l.to===me);
  const inbox=()=>({owner,me,profile,banned,groups,people:profile&&!banned?Object.keys(s.profiles).filter(k=>k!==me&&visible(k)).map(k=>safePerson(s,k)):[],links:profile&&!banned?links.filter(l=>visible(l.from===me?l.to:l.from)).map(l=>({...l,person:safePerson(s,l.from===me?l.to:l.from)})):[],blocked:profile?s.blocks.filter(x=>x.from===me).map(x=>safePerson(s,x.to)).filter(Boolean):[],...(owner?{reports:s.reports.map(r=>({...r,author:safePerson(s,r.author)?.name||'Участник'})),bans:s.bans.map(k=>safePerson(s,k)||{id:k,name:'Удалённый профиль'})}:{})});
  const active=()=>{if(banned||!profile)fail('Сначала включи профиль сообщества.',403)};
  const room=()=>{
   if(Object.hasOwn(groups,b.room))return {key:b.room,peer:null};
   if(typeof b.peer==='string'&&visible(b.peer)&&links.some(l=>l.key===pair(me,b.peer)&&l.status==='accepted'))return {key:pair(me,b.peer),peer:b.peer};
   fail('Чат недоступен.',403)
  };
  const msgView=m=>({id:m.id,at:m.at,text:m.text,author:safePerson(s,m.author),mine:m.author===me});
  const allowedMessage=m=>visible(m.author)&&(Object.hasOwn(groups,m.room)||links.some(l=>l.key===m.room&&l.status==='accepted'&&visible(l.from===me?l.to:l.from)));
  if(action==='state')return inbox();
  if(action==='messages'){active();const r=room();return {messages:s.messages.filter(m=>m.room===r.key&&allowedMessage(m)).slice(-80).map(msgView)}}
  if(action==='join'){
   if(banned)fail('Доступ к публикациям ограничен тренером.',403);
   if(b.confirm!==true)fail('Подтверди видимость профиля.');
   const name=clean(b.name,28),focus=clean(b.focus,40);if(!name||!focus||(!owner&&/тренер|админ|gsport/i.test(name)))fail('Укажи имя и направление (без служебных названий).');
   if(!profile&&Object.keys(s.profiles).length>=150)fail('Пока достигнут лимит участников.',409);
   if(Object.entries(s.profiles).some(([k,p])=>k!==me&&p.name.toLowerCase()===name.toLowerCase()))fail('Это имя уже занято.');
   s.profiles[me]={name,focus,generation:s.profiles[me]?.generation||randomUUID()}; 
  }else if(action==='leave'){
   if(b.confirm!==true)fail('Подтверди удаление профиля.');
   delete s.profiles[me];s.messages=s.messages.filter(m=>m.author!==me&&!m.room.split(':').includes(me));s.links=s.links.filter(l=>l.from!==me&&l.to!==me);
  }else if(action==='moderate'){
   if(!owner)fail('Только тренер.',403);
   const report=s.reports.find(r=>r.id===b.report);if(!report)fail('Жалоба недоступна.',404);
   if(b.decision==='delete'||b.decision==='ban'){s.messages=s.messages.filter(m=>m.id!==report.message);if(b.decision==='ban'&&report.author!==me&&!s.bans.includes(report.author))s.bans.push(report.author)}
   else if(b.decision!=='dismiss')fail('Выбери действие.');
   s.reports=s.reports.filter(r=>r.id!==report.id);
  }else if(action==='unban'){
   if(!owner)fail('Только тренер.',403);s.bans=s.bans.filter(k=>k!==b.peer);
  }else{
   active();
   const rate=s.rates[me]||0;if(now-rate<1200)fail('Подожди секунду.',429);s.rates[me]=now;
   if(action==='request'){
    if(b.peer===me||!visible(b.peer))fail('Участник недоступен.',404);
    if(links.length>=25||s.links.filter(l=>l.from===b.peer||l.to===b.peer).length>=25)fail('Лимит личных чатов.',409);
    if(!links.some(l=>l.key===pair(me,b.peer)))s.links.push({key:pair(me,b.peer),from:me,to:b.peer,status:'pending',at:now});
   }else if(action==='respond'){
    const l=links.find(l=>l.key===pair(me,b.peer)&&l.to===me&&l.status==='pending'&&visible(l.from));
    if(!l)fail('Запрос недоступен.',404);
    if(b.accept===true)l.status='accepted';else{s.links=s.links.filter(x=>x!==l);if(b.accept!==false)fail('Выбери действие.');s.blocks.push({from:me,to:l.from})}
   }else if(action==='block'||action==='unblock'){
    if(b.peer===me||!s.profiles[b.peer])fail('Участник недоступен.',404);
    s.blocks=s.blocks.filter(x=>!(x.from===me&&x.to===b.peer));
    if(action==='block'){if(s.blocks.filter(x=>x.from===me).length>=150)fail('Лимит блокировок.',409);s.blocks.push({from:me,to:b.peer});s.links=s.links.filter(l=>l.key!==pair(me,b.peer));s.messages=s.messages.filter(m=>m.room!==pair(me,b.peer))}
   }else if(action==='send'){
    const r=room(),message=clean(b.text,700);if(!message)fail('Сообщение должно содержать 1–700 символов.');
    if(!/^[a-f0-9-]{36}$/i.test(b.nonce||''))fail('Неверный запрос.');
    if(!s.messages.some(m=>m.author===me&&m.nonce===b.nonce)){
     s.messages.push({id:randomUUID(),nonce:b.nonce,room:r.key,author:me,text:message,at:now});s.messages=s.messages.slice(-800)
    }
   }else if(action==='delete'||action==='report'){
    const m=s.messages.find(m=>m.id===b.message&&allowedMessage(m));if(!m)fail('Сообщение недоступно.',404);
    if(action==='delete'){if(m.author!==me)fail('Можно удалять только свои сообщения.',403);s.messages=s.messages.filter(x=>x!==m)}
    else{if(m.author===me)fail('Нельзя жаловаться на своё сообщение.');if(s.reports.length>=100)fail('Лимит жалоб, попробуй позже.',409);if(!s.reports.some(r=>r.message===m.id&&r.by===me))s.reports.push({id:randomUUID(),message:m.id,author:m.author,by:me,text:m.text,at:now,room:Object.hasOwn(groups,m.room)?groups[m.room]:'Личный чат'})}
   }else fail('Неизвестное действие.');
  }
  try{await db.write(socialPath(token),s,row?.etag,90);return {ok:true}}catch(e){if(attempt===2)throw e}
 }
}
