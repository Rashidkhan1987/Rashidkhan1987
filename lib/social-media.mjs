import {createHmac} from 'node:crypto';
export const socialMediaPath=(token,id)=>'social-media/v1/'+createHmac('sha256',token).update(id).digest('hex')+'.json';
export const MEDIA_MAX=1500000;
export function parseSocialMedia(raw){
 if(!raw||!['image/jpeg','video/mp4','audio/mp4','audio/ogg','audio/webm','audio/mpeg'].includes(raw.type)||typeof raw.data!=='string'||raw.data.length>2000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw.data))return null;
 const b=Buffer.from(raw.data,'base64');if(b.length<12||b.length>MEDIA_MAX||b.toString('base64')!==raw.data)return null;
 const t=raw.type,mp4=b.subarray(4,8).toString()==='ftyp';
 if(t==='image/jpeg'&&!(b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217))return null;
 if((t==='video/mp4'||t==='audio/mp4')&&!mp4)return null;
 if(t==='audio/ogg'&&b.subarray(0,4).toString()!=='OggS')return null;
 if(t==='audio/webm'&&!b.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])))return null;
 if(t==='audio/mpeg'&&b.subarray(0,3).toString()!=='ID3'&&!(b[0]===255&&(b[1]&0xe0)===0xe0))return null;
 return {type:t,data:raw.data};
}
