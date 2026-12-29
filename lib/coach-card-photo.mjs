// A trainer-supplied thumbnail is stored separately from the frequently read
// club registry. Only the registry's current opaque reference is readable.
import {createHmac} from 'node:crypto';
export const cardPhotoDays=90;
export const cardPhotoMaxBytes=20000;
export const cardPhotoPath=(token,code,ref)=>'coach-card-photo/v1/'+createHmac('sha256',token).update('card-photo:'+code).digest('hex')+'/'+ref+'.json';
export const validCardPhotoRef=ref=>typeof ref==='string'&&/^[a-f0-9-]{36}$/.test(ref);
export const cardPhotoActive=(member,now=Date.now())=>validCardPhotoRef(member?.cardPhoto?.ref)&&Number.isFinite(member.cardPhoto.until)&&member.cardPhoto.until>now;
export function validCardPhoto(value){
 if(typeof value!=='string'||value.length>Math.ceil(cardPhotoMaxBytes/3)*4||! /^[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 const b=Buffer.from(value,'base64');
 if(b.length<4||b.length>cardPhotoMaxBytes||b.toString('base64')!==value||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)return false;
 // Limit dimensions and disallow metadata (EXIF, comments, etc.). Canvas emits JFIF.
 let pos=2,frame=false;
 while(pos<b.length-2){
  if(b[pos++]!==255)return false;while(b[pos]===255)pos++;
  const marker=b[pos++];if(marker===0xda)return frame;
  if(pos+2>b.length)return false;const len=b.readUInt16BE(pos);
  if(len<2||pos+len>b.length-2)return false;
  if((marker>=0xe1&&marker<=0xef&&!(marker===0xe2&&b.subarray(pos+2,pos+14).equals(Buffer.from('ICC_PROFILE\0'))))||marker===0xfe)return false;
  if([0xc0,0xc1,0xc2].includes(marker)){
   if(len<8||frame)return false;
   const h=b.readUInt16BE(pos+3),w=b.readUInt16BE(pos+5);
   if(!w||!h||w>640||h>640)return false;frame=true;
  }
  pos+=len;
 }
 return false;
}
export async function discardCardPhoto(token,code,ref,db){
 if(!validCardPhotoRef(ref))return;
 try{const path=cardPhotoPath(token,code,ref),row=await db.read(path);if(row)await db.remove(path,row.etag)}catch{/* unreachable photo expires under bounded retention */}
}
