import {createHmac,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {storage} from './memory.mjs';
import {clubPath} from './club.mjs';
import {financePath} from './finance.mjs';
const TTL=30;
const dateKey=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export const backupPath=(token,day)=>'backups/business/v1/'+createHmac('sha256',token).update('business-backup').digest('hex')+'/'+day+'.json';
function encryptionKey(raw){if(typeof raw!=='string'||!/^[a-f0-9]{64}$/i.test(raw))throw Error('backup_key_unavailable');return Buffer.from(raw,'hex')}
export function sealSnapshot(snapshot,key,day){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',encryptionKey(key),iv);
 c.setAAD(Buffer.from('gsport-business-v1:'+day));
 const ciphertext=Buffer.concat([c.update(JSON.stringify(snapshot),'utf8'),c.final()]);
 return {version:1,day,iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')};
}
export function openSnapshot(box,key){
 if(box?.version!==1||!/^\d{4}-\d{2}-\d{2}$/.test(box.day))throw Error('backup_invalid');
 const d=createDecipheriv('aes-256-gcm',encryptionKey(key),Buffer.from(box.iv,'base64'));
 d.setAAD(Buffer.from('gsport-business-v1:'+box.day));d.setAuthTag(Buffer.from(box.tag,'base64'));
 return JSON.parse(Buffer.concat([d.update(Buffer.from(box.ciphertext,'base64')),d.final()]).toString('utf8'));
}
// Only business records: no consultation history, workout diaries, health notes,
// photos, videos, or raw messages. Do not restore reminder/consent states automatically.
export function businessSnapshot(club,finance,now=new Date()){
 const members={};for(const [code,m] of Object.entries(club?.members||{})){
  if(!m||!m.manual&&m.until<=now.getTime())continue;
  members[code]={id:m.manual?null:m.id,manual:m.manual===true,label:m.label||null,until:m.until};
 }
 return {version:1,createdAt:now.toISOString(),members,slots:(club?.slots||[]).filter(s=>s.at>=now.getTime()-30*86400000).map(s=>({id:s.id,at:s.at,booked:members[s.booked]?s.booked:null,attended:!!s.attended,...(members[s.booked]&&s.missed===true&&!s.attended?{missed:true}:{})})),finance:{version:1,events:(finance?.version===1?finance.events:[]).map(({id,code,date,kind,units,price,paid,target,method,expectedVersion,previousPaid,previousDate,previousMethod,newPaid,receiptDate,receiptMethod})=>({id,code,date,kind,units,price,paid,...(target?{target}:{}),...(method?{method}:{}),...(kind==='receipt_change'?{expectedVersion,previousPaid,previousDate,previousMethod,newPaid,receiptDate,receiptMethod}:{})}))}};
}
export async function backupBusiness(token,{db=storage,key=process.env.BACKUP_ENCRYPTION_KEY,now=new Date()}={}){
 encryptionKey(key);
 const day=dateKey(now),path=backupPath(token,day);
 const existing=await db.read(path);
 if(existing){openSnapshot(existing.profile,key);return {status:'already_saved',day}}
 // Read both sources twice; retry when a concurrent change is detected.
 for(let i=0;i<3;i++){
  const [club,finance]=await Promise.all([db.read(clubPath(token)),db.read(financePath(token))]);
  const [c2,f2]=await Promise.all([db.read(clubPath(token)),db.read(financePath(token))]);
  if(club?.etag!==c2?.etag||finance?.etag!==f2?.etag)continue;
  if(!club&&!finance)return {status:'empty',day};
  const snap=businessSnapshot(club?.profile,finance?.profile,now),sealed=sealSnapshot(snap,key,day);
  try{await db.write(path,sealed,undefined,TTL)}catch(e){const existing=await db.read(path);if(existing){openSnapshot(existing.profile,key);return {status:'already_saved',day}}throw e;}
  const saved=await db.read(path);if(!saved)throw Error('backup_unverified');
  const verified=openSnapshot(saved.profile,key);if(verified.createdAt!==snap.createdAt)throw Error('backup_unverified');
  return {status:'saved',day};
 }
 throw Error('backup_busy');
}
