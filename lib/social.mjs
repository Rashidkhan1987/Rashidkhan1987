import {createHmac,randomUUID} from 'node:crypto';
import {socialMediaPath,parseSocialMedia} from './social-media.mjs';
import {storage} from './memory.mjs';
import {administratorId} from './privacy.mjs';
import {memberAccess} from './access.mjs';
const DAY=86400000;
export const groups={club:'Общий чат',hyrox:'HYROX Team',strength:'Силовой клуб',nutrition:'Питание',feed:'Лента клуба'};
export const socialId=(token,id)=>createHmac('sha256',token).update('social/member/v1:'+id).digest('hex').slice(0,32);
export const socialPath=token=>'social/v1/'+createHmac('sha256',token).update('social/index/v1').digest('hex')+'.json';
export class SocialError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(m,s)=>{throw new SocialError(m,s)};
// Never include blob paths, private messages, authentication data or raw SDK errors in logs.
export class SocialStorageError extends Error{
 constructor(stage,cause){super('social_storage_'+stage,{cause});this.stage=stage}
}
export function socialFailureCode(error){
 const stage=error instanceof SocialStorageError?error.stage:'request';
 const e=error instanceof SocialStorageError?error.cause:error;
 const detail=String(e?.message||'')+' '+String(e?.name||'');
 const kind=/precondition|conflict|already exists|overwrite/i.test(detail)?'conflict':/quota|limit exceeded|rate limit|too many requests/i.test(detail)?'limit':/abort|timeout|timed out/i.test(detail)?'timeout':/unauthorized|forbidden|access denied|token|credentials/i.test(detail)?'auth':/etag_missing/i.test(detail)?'etag':/invalid community state/i.test(detail)?'schema':'other';
 return stage+'-'+kind;
}
const clean=(s,max)=>typeof s==='string'&&s.trim()&&s.length<=max&&!/[<>\p{Cf}\p{Cc}]/u.test(s.replace(/\n/g,''))?s.trim():null;
const fresh=()=>({version:1,profiles:{},links:[],blocks:[],messages:[],reports:[],bans:[],rates:{},reads:{}});
export async function socialState(token,db=storage){const row=await db.read(socialPath(token));if(row&&row.profile?.version!==1)throw Error('Invalid community state');return {row,s:row?.profile||fresh()}}
// Author deletions are immutable, per-message records. They avoid rewriting a
// shared index to withdraw a post and remain effective even during a CAS conflict.
const validMessageId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/i.test(id);
export const socialDeletePrefix=token=>'social-deleted/v1/'+createHmac('sha256',token).update('social/deleted/v1').digest('hex')+'/';
export const socialDeletePath=(token,id)=>socialDeletePrefix(token)+id+'.json';
async function deletedIds(token,db){
 const prefix=socialDeletePrefix(token),paths=await db.listPaths(prefix);
 return new Set(paths.filter(p=>p.startsWith(prefix)&&p.endsWith('.json')).map(p=>p.slice(prefix.length,-5)).filter(validMessageId));
}
function excludeDeleted(s,ids){
 const hidden=new Set(ids);
 for(const m of s.messages)if(m.room==='feed'&&m.reply&&ids.has(m.reply))hidden.add(m.id);
 s.messages=s.messages.filter(m=>!hidden.has(m.id));
 s.reports=s.reports.filter(r=>!hidden.has(r.message));
 return hidden;
}
async function deleteMessage(token,me,b,{db,row,s}){
 if(!validMessageId(b.message))fail('Неверный запрос.');
 const target=s.messages.find(m=>m.id===b.message);
 if(!target)return {ok:true,attachmentsRemoved:true};
 if(target.author!==me)fail('Можно удалять только свои сообщения.',403);
 const path=socialDeletePath(token,target.id);
 try{
  // Create-only: concurrent deletion of the same message is idempotent.
  const previousMarker=await db.read(path);if(previousMarker&&previousMarker.profile?.version!==1)throw Error('invalid_delete_marker');
  if(!previousMarker){
   try{await db.write(path,{version:1},undefined,35)}catch(e){if((await db.read(path))?.profile?.version!==1)throw e}
  }
  let ids=await deletedIds(token,db);
  if(!ids.has(target.id)){await new Promise(r=>setTimeout(r,200));ids=await deletedIds(token,db)}
  if(!ids.has(target.id))throw Error('delete_marker_not_visible');
  const attachments=s.messages.filter(m=>m.media&&(m.id===target.id||target.room==='feed'&&!target.reply&&m.room==='feed'&&m.reply===target.id));
  let attachmentsRemoved=true;
  for(const m of attachments){
   try{
    // Media keys are unique and immutable; unconditional deletion of precisely
    // this authorized attachment is safe even if its legacy ETag is stale.
    const file=socialMediaPath(token,m.id);await db.remove(file);if(await db.read(file))throw Error('media_still_exists');
   }catch(e){attachmentsRemoved=false;console.warn('Social attachment cleanup pending',socialFailureCode(new SocialStorageError('media',e)))}
  }
  // Compact the shared index when possible, only with a conditional write.
  // A failed compaction cannot cancel the already committed deletion.
  let compacted=false;
  if(attachmentsRemoved){
   excludeDeleted(s,ids);
   try{if(!row?.etag)throw Error('etag_missing');await db.write(socialPath(token),s,row.etag,90);compacted=true}
   catch(e){
    if(db.readConsistent&&socialFailureCode(new SocialStorageError('write',e))==='write-conflict'){
     try{const latest=await db.readConsistent(socialPath(token));if(latest?.profile?.version!==1||!latest.etag)throw Error('Invalid community state');const next=latest.profile;const latestIds=await deletedIds(token,db);if(!latestIds.has(target.id))throw Error('delete_marker_not_visible');excludeDeleted(next,latestIds);await db.write(socialPath(token),next,latest.etag,90);compacted=true}catch{}
    }
    if(!compacted)console.warn('Social deletion saved; index compaction deferred');
   }
  }
  return {ok:true,attachmentsRemoved,compacted};
 }catch(e){throw new SocialStorageError('delete_marker',e)}
}
export const blocked=(s,a,b)=>s.blocks.some(x=>x.from===a&&x.to===b||x.from===b&&x.to===a);
const pair=(a,b)=>[a,b].sort().join(':');
const safePerson=(s,k)=>s.profiles[k]?{id:k,name:s.profiles[k].name,focus:s.profiles[k].focus}:null;
export async function socialAction(token,id,action,b,{db=storage,now=Date.now(),access=memberAccess}={}){
 const owner=id===administratorId(),me=socialId(token,id),mid=randomUUID();let uploaded=false;
 if(!owner&&await access(token,id,{db})!=='allowed')fail('Сообщество доступно только участникам клуба.',403);
 for(let attempt=0;attempt<3;attempt++){
  let state;try{state=await socialState(token,db)}catch(e){throw new SocialStorageError('read',e)}
  const {row,s}=state;
  const priorMedia=s.messages.filter(m=>m.media).map(m=>m.id),profile=safePerson(s,me),banned=s.bans.includes(me);
  // Read the raw record for ownership and attachment cleanup, even after a
  // previous marker was committed. No other member can delete it.
  if(action==='delete'){if(banned||!profile)fail('Сначала включи профиль сообщества.',403);return deleteMessage(token,me,b,{db,row,s})}
  if(s.messages.length||s.reports.length){try{excludeDeleted(s,await deletedIds(token,db))}catch(e){throw new SocialStorageError('deletion_read',e)}}
  s.reads||={};s.mediaQuota||={};const mediaDay=Math.floor(now/DAY);if(s.mediaQuota.day!==mediaDay)s.mediaQuota={day:mediaDay,total:0,people:{}};
  s.messages=s.messages.filter(m=>m.at>now-30*DAY);
  for(const k of Object.keys(s.rates))if(s.rates[k]<now-DAY)delete s.rates[k];
  s.reports=s.reports.filter(m=>m.at>now-30*DAY);
  s.links=s.links.filter(l=>l.status==='accepted'||l.at>now-7*DAY);
  for(const [k,marks] of Object.entries(s.reads)){if(!s.profiles[k]){delete s.reads[k];continue}for(const roomKey of Object.keys(marks))if(!Object.hasOwn(groups,roomKey)&&!s.links.some(l=>l.key===roomKey&&l.status==='accepted'))delete marks[roomKey]}
  const visible=k=>!!s.profiles[k]&&!s.bans.includes(k)&&!blocked(s,me,k);
  const links=s.links.filter(l=>l.from===me||l.to===me);
  const readMap=s.reads[me]||{};
  const visibleFeed=m=>m.room!=='feed'||!m.reply||s.messages.some(p=>p.id===m.reply&&p.room==='feed'&&visible(p.author));
  const unread=key=>s.messages.filter(m=>m.room===key&&m.author!==me&&m.at>(readMap[key]||0)&&visible(m.author)&&visibleFeed(m)).length;
  const accepted=links.filter(l=>l.status==='accepted'&&visible(l.from===me?l.to:l.from));
  const previewKeys=[...Object.keys(groups).filter(k=>k!=='feed'),...accepted.map(l=>l.key)];
  const previews=profile&&!banned?Object.fromEntries(previewKeys.map(k=>{const last=s.messages.filter(m=>m.room===k&&visible(m.author)).at(-1);return [k,last?{at:last.at,text:last.text.slice(0,120)||(last.media?.startsWith('image/')?'Фото':last.media?.startsWith('video/')?'Видео':'Голосовое'),name:last.author===me?'Вы':safePerson(s,last.author)?.name||'Участник',mine:last.author===me}:null]})):{};
  const inbox=()=>({owner,me,profile,banned,groups,previews,unread:profile&&!banned?Object.fromEntries([...Object.keys(groups),...links.filter(l=>l.status==='accepted'&&visible(l.from===me?l.to:l.from)).map(l=>l.key)].map(k=>[k,unread(k)])):{},people:profile&&!banned?Object.keys(s.profiles).filter(k=>k!==me&&visible(k)).map(k=>safePerson(s,k)):[],links:profile&&!banned?links.filter(l=>visible(l.from===me?l.to:l.from)).map(l=>({...l,person:safePerson(s,l.from===me?l.to:l.from)})):[],blocked:profile?s.blocks.filter(x=>x.from===me).map(x=>safePerson(s,x.to)).filter(Boolean):[],...(owner?{reports:s.reports.map(r=>({...r,author:safePerson(s,r.author)?.name||'Участник'})),bans:s.bans.map(k=>safePerson(s,k)||{id:k,name:'Удалённый профиль'})}:{})});
  const active=()=>{if(banned||!profile)fail('Сначала включи профиль сообщества.',403)};
  const room=()=>{
   if(Object.hasOwn(groups,b.room))return {key:b.room,peer:null};
   if(typeof b.peer==='string'&&visible(b.peer)&&links.some(l=>l.key===pair(me,b.peer)&&l.status==='accepted'))return {key:pair(me,b.peer),peer:b.peer};
   fail('Чат недоступен.',403)
  };
  const allowedMessage=m=>visible(m.author)&&visibleFeed(m)&&(Object.hasOwn(groups,m.room)||links.some(l=>l.key===m.room&&l.status==='accepted'&&visible(l.from===me?l.to:l.from)));
  const msgView=m=>{
   const parent=m.reply?s.messages.find(x=>x.id===m.reply&&x.room===m.room&&allowedMessage(x)):null;
   const reactions=Object.entries(m.reactions||{}).filter(([k])=>visible(k));
   return {id:m.id,at:m.at,text:m.text,author:safePerson(s,m.author),mine:m.author===me,media:m.media||null,thumbnail:m.thumbnail||null,reply:parent?{id:parent.id,name:safePerson(s,parent.author)?.name,text:parent.text.slice(0,100)}:null,isReply:!!m.reply,likes:reactions.filter(([,v])=>v==='like').length,fire:reactions.filter(([,v])=>v==='fire').length,myReaction:m.reactions?.[me]||null};
  };
  if(action==='state')return inbox();
  if(action==='messages'){active();const r=room();return {messages:s.messages.filter(m=>m.room===r.key&&allowedMessage(m)&&(r.key!=='feed'||!m.reply||s.messages.some(p=>p.id===m.reply&&p.room===r.key&&allowedMessage(p)))).slice(-80).map(msgView),room:r.key}}
  if(action==='media'){
   const m=s.messages.find(x=>x.id===b.message);
   const reported=owner&&s.reports.some(r=>r.message===b.message);
   if(!m?.media||!reported&&(!profile||banned||!allowedMessage(m)))fail('Файл недоступен.',404);
   const file=await db.read(socialMediaPath(token,m.id));if(!file?.profile?.data)fail('Файл недоступен.',404);
   return {media:file.profile};
  }
  if(action==='read'){
   active();const r=room();const newest=s.messages.filter(m=>m.room===r.key&&m.author!==me&&allowedMessage(m)).at(-1)?.at||0;
   if((readMap[r.key]||0)>=newest)return {ok:true};
   s.reads[me]={...readMap,[r.key]:newest};
  }else if(action==='join'){
   if(banned)fail('Доступ к публикациям ограничен тренером.',403);
   if(b.confirm!==true)fail('Подтверди видимость профиля.');
   const name=clean(b.name,28),focus=clean(b.focus,40);if(!name||!focus||(!owner&&/тренер|админ|gsport/i.test(name)))fail('Укажи имя и направление (без служебных названий).');
   if(!profile&&Object.keys(s.profiles).length>=150)fail('Пока достигнут лимит участников.',409);
   if(Object.entries(s.profiles).some(([k,p])=>k!==me&&p.name.toLowerCase()===name.toLowerCase()))fail('Это имя уже занято.');
   s.profiles[me]={name,focus,generation:s.profiles[me]?.generation||randomUUID()}; 
  }else if(action==='leave'){
   if(b.confirm!==true)fail('Подтверди удаление профиля.');
   delete s.profiles[me];delete s.reads[me];s.messages=s.messages.filter(m=>m.author!==me&&!m.room.split(':').includes(me));s.links=s.links.filter(l=>l.from!==me&&l.to!==me);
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
   // If the previous response was lost, acknowledge the already saved send
   // without rewriting the index or charging a second media upload.
   if(action==='send'&&validMessageId(b.nonce)){
    const prior=s.messages.find(m=>m.author===me&&m.nonce===b.nonce);
    if(prior){const r=room();if(prior.room!==r.key||prior.text!==(clean(b.text||'',700)||'')||(prior.reply||null)!==(b.reply||null)||(prior.media||null)!==(b.media?.type||null))fail('Сообщение уже сохранено. Обнови чат.',409);return {ok:true}}
   }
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
    const r=room(),message=clean(b.text||'',700)||'',media=b.media?parseSocialMedia(b.media):null;
    if(b.media&&(!media||b.confirmMedia!==true))fail('Неверный файл или нет согласия на отправку.');
    if(b.text&&!message)fail('Некорректный текст.');
    if(!message&&!media)fail('Добавь сообщение или файл.');
    const thumbnail=media?.type==='image/jpeg'&&typeof b.thumbnail==='string'&&b.thumbnail.length<=14000?parseSocialMedia({type:'image/jpeg',data:b.thumbnail})?.data:null;
    const parent=b.reply?s.messages.find(m=>m.id===b.reply&&m.room===r.key&&allowedMessage(m)):null;
    if(b.reply&&!parent)fail('Сообщение для ответа недоступно.',404);
    if(r.key==='feed'&&parent?.reply)fail('Ответь на исходную публикацию.');
    if(!/^[a-f0-9-]{36}$/i.test(b.nonce||''))fail('Неверный запрос.');
    if(!s.messages.some(m=>m.author===me&&m.nonce===b.nonce)){
     if(media){if(s.mediaQuota.total>=50||(s.mediaQuota.people[me]||0)>=5||s.messages.filter(m=>m.media&&m.author===me&&m.at>now-DAY).length>=5||s.messages.filter(m=>m.media).length>=100)fail('Лимит медиа. Попробуй позже.',409);if(!uploaded){await db.write(socialMediaPath(token,mid),media,undefined,30);uploaded=true}s.mediaQuota.total++;s.mediaQuota.people[me]=(s.mediaQuota.people[me]||0)+1}
     s.messages.push({id:mid,nonce:b.nonce,room:r.key,author:me,text:message,at:now,...(media?{media:media.type}:{}),...(thumbnail?{thumbnail}:{}),...(parent?{reply:parent.id}:{})});s.messages=s.messages.slice(-800)
    }
   }else if(action==='react'){
    const m=s.messages.find(m=>m.id===b.message&&allowedMessage(m));if(!m)fail('Сообщение недоступно.',404);
    if(![null,'like','fire'].includes(b.reaction))fail('Неверная реакция.');
    m.reactions||={};if(b.reaction===null)delete m.reactions[me];else m.reactions[me]=b.reaction;
   }else if(action==='report'){
    const m=s.messages.find(m=>m.id===b.message&&allowedMessage(m));if(!m)fail('Сообщение недоступно.',404);
    if(m.author===me)fail('Нельзя жаловаться на своё сообщение.');if(s.reports.length>=100)fail('Лимит жалоб, попробуй позже.',409);if(!s.reports.some(r=>r.message===m.id&&r.by===me))s.reports.push({id:randomUUID(),message:m.id,author:m.author,by:me,text:m.text||(m.media?'Медиафайл':''),media:m.media||null,at:now,room:Object.hasOwn(groups,m.room)?groups[m.room]:'Личный чат'})
   }else fail('Неизвестное действие.');
  }
  try{
   if(row&&!row.etag)throw Error('etag_missing');
   await db.write(socialPath(token),s,row?.etag,90)
  }catch(e){if(attempt===2||socialFailureCode(new SocialStorageError('write',e)).endsWith('-etag'))throw new SocialStorageError('write',e);await new Promise(r=>setTimeout(r,100+attempt*150));continue}
  const remaining=new Set(s.messages.map(m=>m.id));for(const key of priorMedia.filter(k=>!remaining.has(k)).sort((a,bid)=>Number(bid===b.message)-Number(a===b.message)).slice(0,10)){try{const path=socialMediaPath(token,key),old=await db.read(path);if(old)await db.remove(path,old.etag)}catch{}}return {ok:true};
 }
}

// Deployment smoke test: disposable fixtures, never a real member's data.
export async function probeSocialDeletion(db=storage){
 for(const conflict of [false,true]){
  const token='probe-'+randomUUID(),id=1,me=socialId(token,id),message=randomUUID(),other=randomUUID(),path=socialPath(token),mediaPath=socialMediaPath(token,message),marker=socialDeletePath(token,message),now=Date.now(),s=fresh();
  s.profiles[me]={name:'Probe',focus:'Test',generation:randomUUID()};
  s.messages.push({id:message,room:'feed',author:me,at:now,text:'Probe',media:'image/jpeg'},{id:other,room:'feed',author:me,at:now,text:'Keep'});
  const adapter=conflict?{...db,write:async(k,p,e,ttl)=>{if(k===path&&e)throw Error('precondition: forced legacy conflict');return db.write(k,p,e,ttl)}}:db;
  let stage='create';
  try{
   await db.write(path,s,undefined,1);await db.write(mediaPath,{type:'image/jpeg',data:'probe'},undefined,1);
   stage='delete';
   const result=await socialAction(token,id,'delete',{message},{db:adapter,access:async()=> 'allowed',now});
   stage='verify';
   const view=await socialAction(token,id,'messages',{room:'feed'},{db:adapter,access:async()=> 'allowed',now});
   if(!result?.ok||!result.attachmentsRemoved||view.messages.length!==1||view.messages[0].id!==other||await db.read(mediaPath))throw Error('probe_delete_failed');
   const raw=await db.read(path);
   if(conflict?raw?.profile?.messages?.length!==2:raw?.profile?.messages?.length!==1)throw Error('probe_index_unexpected');
   if(!(await db.listPaths(socialDeletePrefix(token))).includes(marker))throw Error('probe_marker_missing');
  }catch(e){throw e instanceof SocialStorageError?e:new SocialStorageError('probe_'+stage,e)}
  finally{for(const k of [mediaPath,path,marker]){try{const r=await db.read(k);if(r)await db.remove(k,r.etag)}catch{}}}
 }
}
