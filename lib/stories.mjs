import {createHmac,createHash} from 'node:crypto';
import {storage} from './memory.mjs';
import {administratorId} from './privacy.mjs';
import {socialState,socialId,blocked} from './social.mjs';
import {memberAccess} from './access.mjs';
const DAY=86400000,MAX=40;
export const storyImageMax=250000,storyVideoMax=2000000,storyRequestMax=2800000;
const cats={coach:'Тренер',hyrox:'HYROX',club:'Клуб'};
const reactions=['fire','strong','clap'];
export class StoryError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(m,s)=>{throw new StoryError(m,s)};
const scope=token=>createHmac('sha256',token).update('stories/v1').digest('hex');
export const storyIndex=token=>'stories/v1/'+scope(token)+'/index.json';
export const storyMedia=(token,id)=>'stories/v1/'+scope(token)+'/media/'+id+'.json';
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/i.test(id);
const viewerKey=(token,id,story)=>createHmac('sha256',token).update('story-view/v1:'+story+':'+id).digest('hex').slice(0,24);
const clean=(s,max)=>typeof s==='string'&&s.length<=max&&!/[\p{C}<>]/u.test(s)?s.trim():null;
const validRows=(row,now)=>row?.profile?.version===1&&Array.isArray(row.profile.items)?row.profile.items.filter(x=>x.expiresAt>now):[];
function bytes64(s,max){if(typeof s!=='string'||s.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))fail('Файл слишком большой или неверного формата.');const b=Buffer.from(s,'base64');if(!b.length||b.length>max||b.toString('base64')!==s)fail('Некорректный файл.');return b}
function jpeg(b){return b.length>8&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217}
function boxes(b,start,end){
 const out=[];let at=start;while(at+8<=end){let size=b.readUInt32BE(at),head=8;const type=b.toString('ascii',at+4,at+8);if(size===1){if(at+16>end)return [];const wide=b.readBigUInt64BE(at+8);if(wide>BigInt(end-at))return [];size=Number(wide);head=16}else if(size===0)size=end-at;if(size<head||at+size>end)return [];out.push({type,start:at+head,end:at+size});at+=size;if(out.length>5000)return []}return at===end?out:[];
}
export function videoDuration(b){
 const top=boxes(b,0,b.length),ftyp=top.find(x=>x.type==='ftyp'),moov=top.find(x=>x.type==='moov');
 if(!ftyp||!moov||!top.some(x=>x.type==='mdat'))return null;
 const children=boxes(b,moov.start,moov.end),mv=children.find(x=>x.type==='mvhd');if(!mv||!children.some(x=>x.type==='trak')||mv.end-mv.start<20)return null;
 const v=b[mv.start],scaleAt=mv.start+(v===1?20:12),durationAt=scaleAt+4;if(![0,1].includes(v)||durationAt+(v===1?8:4)>mv.end)return null;
 const scale=b.readUInt32BE(scaleAt),duration=v===1?Number(b.readBigUInt64BE(durationAt)):b.readUInt32BE(durationAt);return scale&&Number.isFinite(duration)?duration/scale:null;
}
function mediaFor(b){
 if(!['photo','video','text'].includes(b.kind))fail('Выбери формат истории.');
 const caption=clean(b.caption??'',240);if(caption===null||b.kind==='text'&&!caption)fail('Укажи текст до 240 символов.');
 if(!Object.hasOwn(cats,b.category))fail('Выбери тему.');
 if(b.kind==='text')return {caption,kind:b.kind,media:null,thumb:null};
 const bytes=bytes64(b.media,b.kind==='photo'?storyImageMax:storyVideoMax);
 if(b.kind==='photo'&&!jpeg(bytes))fail('Выбери изображение JPEG.');
 if(b.kind==='video'){const seconds=videoDuration(bytes);if(!seconds||seconds>15)fail('Выбери MP4 до 15 секунд.')}
 let thumb=null;if(b.thumb){const t=bytes64(b.thumb,10000);if(!jpeg(t))fail('Неверная обложка.');thumb=b.thumb}
 return {caption,kind:b.kind,media:b.media,thumb};
}
function publicItem(x,token,id,owner,social){
 const me=socialId(token,id),mine=x.author?x.author===me:owner,author=x.author?social.profiles[x.author]?.name||'Участник':'Тренер';
 const k=viewerKey(token,id,x.id),v=x.views||{},r=x.reactions||{},c=Object.fromEntries(reactions.map(k=>[k,Object.values(r).filter(x=>x===k).length]));
 return {id:x.id,group:createHmac('sha256',token).update('story-author-group/v1:'+(x.author||'coach')).digest('hex').slice(0,24),authorLabel:author,category:x.category,label:x.author?author:cats[x.category],...(x.author&&social.profiles[me]&&social.profiles[x.author]&&!blocked(social,me,x.author)?{peer:x.author}:{}),mine,canDelete:owner||mine,reported:!!x.reports?.[me],...(owner?{reports:Object.keys(x.reports||{}).length}:{}),kind:x.kind,caption:x.caption,createdAt:x.createdAt,expiresAt:x.expiresAt,thumb:x.thumb,seen:!!v[k],reaction:r[k]||null,reactions:c,...(mine?{views:Object.keys(v).length}:{})};
}
export async function storyAction(token,id,action,b,{db=storage,now=Date.now(),access=memberAccess}={}){
 const owner=id===administratorId();
 if(!owner&&await access(token,id,{db})!=='allowed')fail('Истории доступны участникам подключённой группы или канала.',403);
 const me=socialId(token,id),{s:social}=await socialState(token,db),canPublish=owner||!!social.profiles[me]&&!social.bans.includes(me);
 const isMine=x=>x.author?x.author===me:owner;
 const visible=x=>!x.author||owner||social.profiles[x.author]?.generation===x.generation&&!!social.profiles[x.author]&&!social.bans.includes(x.author)&&!blocked(social,me,x.author);
 const mediaPathFor=x=>storyMedia(token,x.author?x.author+'-'+x.id:x.id);
 const path=storyIndex(token);
 const get=async()=>{const row=await db.read(path);return {row,items:validRows(row,now)}};
 const view=items=>({owner,canPublish,stories:items.filter(visible).map(x=>publicItem(x,token,id,owner,social))});
 if(action==='list')return view((await get()).items);
 if(action==='publish'){
  if(!canPublish)fail('Включи профиль сообщества для публикации историй.',403);
  if(b.confirm!==true||!validId(b.id))fail('Подтверди публикацию.');
  const initial=await get();if(initial.items.some(x=>x.id===b.id)){if(!initial.items.some(x=>x.id===b.id&&isMine(x)))fail('Форма уже использована.',409);return view(initial.items)}
  if(initial.items.length>=MAX||initial.items.filter(isMine).length>=(owner?8:3))fail('Лимит действующих историй.',409);
  if(!owner&&b.category==='coach')fail('Тема доступна только тренеру.',403);
  const m=mediaFor(b),mediaPath=mediaPathFor({id:b.id,author:owner?null:me});
  if(m.media){const digest=createHash('sha256').update(m.media).digest('hex'),old=await db.read(mediaPath);if(old){if(old.profile?.digest!==digest)fail('Эта форма уже использована.',409)}else await db.write(mediaPath,{kind:m.kind,data:m.media,digest},undefined,1)}
  const item={id:b.id,...(owner?{}:{author:me,generation:social.profiles[me].generation}),kind:m.kind,category:b.category,caption:m.caption,thumb:m.thumb,createdAt:now,expiresAt:now+DAY,views:{},reactions:{}};
  for(let i=0;i<3;i++){const {row,items}=await get();if(items.some(x=>x.id===b.id)){if(!items.some(x=>x.id===b.id&&isMine(x)))fail('Форма уже использована.',409);return view(items)}if(items.length>=MAX||items.filter(isMine).length>=(owner?8:3))fail('Лимит историй.',409);items.push(item);try{await db.write(path,{version:1,items},row?.etag,1);return view(items)}catch(e){if(i===2)throw e}}
 }
 if(!validId(b.id))fail('Неверная история.');
 if(action==='delete'){
  if(b.confirm!==true)fail('Подтверди удаление.');
  for(let i=0;i<3;i++){const {row,items}=await get();const target=items.find(x=>x.id===b.id);if(!target)return view(items);if(!owner&&!isMine(target))fail('Можно удалять только свои истории.',403);const next=items.filter(x=>x.id!==b.id);try{await db.write(path,{version:1,items:next},row?.etag,1)}catch(e){if(i===2)throw e;continue}
   try{const m=await db.read(mediaPathFor(target));if(m)await db.remove(mediaPathFor(target),m.etag)}catch{}return view(next)}
 }
 if(!['open','react','report'].includes(action))fail('Неизвестное действие.');
 if(action==='react'&&!(b.reaction===null||reactions.includes(b.reaction)))fail('Выбери реакцию.');
 for(let i=0;i<3;i++){
  const {row,items}=await get(),x=items.find(x=>x.id===b.id);if(!x||!visible(x))fail('История уже недоступна.',404);
  const k=viewerKey(token,id,x.id);x.views||={};x.reactions||={};let changed=false;
  if(!isMine(x)&&!x.views[k]&&Object.keys(x.views).length<1000){x.views[k]=true;changed=true}
  if(action==='react'&&!isMine(x)){if(b.reaction===null){if(x.reactions[k]){delete x.reactions[k];changed=true}}else if(x.views[k]&&x.reactions[k]!==b.reaction){x.reactions[k]=b.reaction;changed=true}}
  if(action==='report'){if(isMine(x))fail('Нельзя жаловаться на свою историю.');x.reports||={};if(!x.reports[me]&&Object.keys(x.reports).length<150){x.reports[me]=true;changed=true}}
  if(changed){try{await db.write(path,{version:1,items},row?.etag,1)}catch(e){if(i===2)throw e;continue}}
  if(action==='react'||action==='report')return {story:publicItem(x,token,id,owner,social)};
  const m=x.kind==='text'?null:await db.read(mediaPathFor(x));if(x.kind!=='text'&&!m?.profile?.data)fail('Файл истории недоступен.',404);
  return {story:publicItem(x,token,id,owner,social),media:m?.profile?.data||null};
 }
}
