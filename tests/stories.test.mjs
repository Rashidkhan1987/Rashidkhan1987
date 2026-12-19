import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {storyAction,storyIndex,storyMedia,videoDuration} from '../lib/stories.mjs';
import handler from '../api/stories.js';
const token='test-stories',now=Date.parse('2026-12-19T10:00Z'),DAY=86400000;
const photo=Buffer.from([255,216,...Array(40).fill(5),255,217]).toString('base64');
function setup(){const rows=new Map();let n=0;const db={read:async k=>structuredClone(rows.get(k)),write:async(k,profile,etag,ttl)=>{assert.equal(rows.get(k)?.etag,etag);assert.equal(ttl,1);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})},remove:async(k,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}};
 const access=async(t,id)=>id===1||id===2?'allowed':'denied';const run=(id,action,b={},at=now)=>storyAction(token,id,action,b,{db,access,now:at});return {rows,db,run}
}
function box(type,bytes){const h=Buffer.alloc(8);h.writeUInt32BE(bytes.length+8);h.write(type,4);return Buffer.concat([h,bytes])}
function video(seconds){const mvhd=Buffer.alloc(100);mvhd.writeUInt32BE(1000,12);mvhd.writeUInt32BE(seconds*1000,16);return Buffer.concat([box('ftyp',Buffer.from('isom')),box('moov',Buffer.concat([box('mvhd',mvhd),box('trak',Buffer.alloc(0))])),box('mdat',Buffer.from([1,2]))])}
test('owner publishes, allowed members see, reactions and unique views never reveal identities, expiry and delete enforced',async()=>{
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{const {run,rows}=setup(),id=randomUUID(),fields={id,kind:'photo',category:'coach',caption:'Тренировка',media:photo,thumb:photo,confirm:true};
 await assert.rejects(run(1,'publish',fields),{status:403});await assert.rejects(run(3,'list'),{status:403});
 const created=await run(99,'publish',fields);assert.equal(created.stories[0].expiresAt,now+DAY);assert.equal(created.stories[0].views,0);assert.equal(created.stories[0].media,undefined);
 assert.equal((await run(99,'publish',fields)).stories.length,1);
 assert.equal((await run(1,'list')).stories[0].views,undefined);
 const opened=await run(1,'open',{id});assert.equal(opened.media,photo);assert.equal(opened.story.seen,true);
 await run(1,'open',{id});await run(1,'react',{id,reaction:'fire'});await run(2,'open',{id});await run(2,'react',{id,reaction:'strong'});
 const s=(await run(99,'list')).stories[0];assert.equal(s.views,2);assert.equal(s.reactions.fire,1);assert.equal(s.reactions.strong,1);assert.equal(s.viewerIds,undefined);
 await run(1,'react',{id,reaction:null});assert.equal((await run(99,'list')).stories[0].reactions.fire,0);
 await assert.rejects(run(1,'delete',{id,confirm:true}),{status:403});assert.equal((await run(1,'list',{},now+DAY)).stories.length,0);await assert.rejects(run(1,'open',{id},now+DAY),{status:404});
 await run(99,'delete',{id,confirm:true});assert.equal((await run(1,'list')).stories.length,0);assert.ok(!rows.has(storyMedia(token,id)))
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
test('only validated text, JPEG and short MP4 are accepted; max duration and owner confirmation enforced',async()=>{
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{const {run}=setup(),fields={id:randomUUID(),kind:'text',category:'hyrox',caption:'Новости',confirm:true};
 await assert.rejects(run(99,'publish',{...fields,confirm:false}),{status:400});
 await assert.rejects(run(99,'publish',{...fields,caption:'<script>'}),{status:400});
 await assert.rejects(run(99,'publish',{...fields,kind:'photo',media:Buffer.from('notjpeg').toString('base64')}),{status:400});
 assert.equal(videoDuration(video(15)),15);assert.equal(videoDuration(Buffer.from('bad')),null);
 await assert.rejects(run(99,'publish',{...fields,kind:'video',media:video(16).toString('base64')}),{status:400});
 assert.equal((await run(99,'publish',{...fields,kind:'video',media:video(10).toString('base64')})).stories[0].kind,'video');
 const t=await run(99,'publish',{...fields,id:randomUUID()});assert.equal(t.stories.length,2);assert.equal((await run(1,'open',{id:t.stories[1].id})).media,null);
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
test('unsigned story API rejected',async()=>{const old=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';try{const r=await handler.fetch(new Request('https://test/api/stories',{method:'POST',body:JSON.stringify({id:99,action:'list'})}));assert.equal(r.status,401)}finally{if(old===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=old}});
