import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {socialAction,socialId,socialPath,socialDeletePath,probeSocialDeletion,socialFailureCode,SocialStorageError} from '../lib/social.mjs';
import {socialMediaPath} from '../lib/social-media.mjs';
import {storyAction} from '../lib/stories.mjs';
import handler from '../api/social.js';
const token='social-test',base=Date.parse('2026-12-19T12:00Z');
function setup(){const rows=new Map();let n=0,now=base;const db={listPaths:async p=>[...rows.keys()].filter(k=>k.startsWith(p)),read:async k=>structuredClone(rows.get(k)),write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})},remove:async k=>rows.delete(k)};
 const access=async(t,id)=>[1,2,3].includes(id)?'allowed':'denied';const run=(id,action,b={})=>socialAction(token,id,action,b,{db,access,now:now+=1500}),story=(id,action,b={})=>storyAction(token,id,action,b,{db,access,now:now+=1500});
 const join=(id,name)=>run(id,'join',{name,focus:'HYROX',confirm:true});return {run,story,join,rows,db}}
test('opt-in, consent gated DMs, block, private reports, and owner moderation',async()=>{
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{const {run,join}=setup(),a=socialId(token,1),b=socialId(token,2);
 await assert.rejects(run(4,'state'),{status:403});assert.deepEqual((await run(1,'state')).people,[]);
 await assert.rejects(run(1,'send',{room:'club',text:'hello',nonce:randomUUID()}),{status:403});
 await join(1,'Alpha');await join(2,'Beta');await join(3,'Gamma');
 assert.equal((await run(1,'state')).people[0].id,b);
 await assert.rejects(run(1,'send',{peer:b,text:'secret',nonce:randomUUID()}),{status:403});
 await run(1,'request',{peer:b});await assert.rejects(run(1,'respond',{peer:b,accept:true}),{status:404});await run(2,'respond',{peer:a,accept:true});
 await run(1,'send',{peer:b,text:'secret',nonce:randomUUID()});const message=(await run(2,'messages',{peer:a})).messages[0];assert.equal(message.text,'secret');assert.equal(message.author.id,a);assert.notEqual(message.author.id,'1');
 await assert.rejects(run(3,'messages',{peer:a}),{status:403});assert.deepEqual((await run(99,'state')).reports,[]);
 await assert.rejects(run(3,'report',{message:message.id}),{status:404});await run(2,'report',{message:message.id});const report=(await run(99,'state')).reports[0];assert.equal(report.text,'secret');
 await assert.rejects(run(3,'moderate',{report:report.id,decision:'delete'}),{status:403});await run(99,'moderate',{report:report.id,decision:'delete'});assert.equal((await run(2,'messages',{peer:a})).messages.length,0);
 await run(2,'block',{peer:a});await assert.rejects(run(1,'request',{peer:b}),{status:404});assert.equal((await run(1,'state')).people.some(p=>p.id===b),false);
 await run(1,'leave',{confirm:true});assert.equal((await run(1,'state')).profile,null);
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
test('member stories require profile, author-only deletion and views, reports, opt-out hides stories',async()=>{
 const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 try{const {run,join,story}=setup(),id=randomUUID(),fields={id,kind:'text',category:'club',caption:'Тренировка',confirm:true};
 await assert.rejects(story(1,'publish',fields),{status:403});await join(1,'Alpha');await join(2,'Beta');
 assert.equal((await story(1,'publish',fields)).stories[0].label,'Alpha');await story(2,'open',{id});assert.equal((await story(1,'list')).stories[0].views,1);assert.equal((await story(2,'list')).stories[0].views,undefined);
 await assert.rejects(story(2,'delete',{id,confirm:true}),{status:403});await story(2,'report',{id});assert.equal((await story(99,'list')).stories[0].reports,1);
 await run(2,'block',{peer:socialId(token,1)});assert.equal((await story(2,'list')).stories.length,0);await assert.rejects(story(2,'open',{id}),{status:404});
 await run(1,'leave',{confirm:true});await join(1,'Alpha');assert.equal((await story(3,'list')).stories.length,0);await story(99,'delete',{id,confirm:true});
 }finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}
});
test('group messages are visible to opted-in members, not outside club or private bystanders',async()=>{const {run,join}=setup();await join(1,'Alpha');await join(2,'Beta');await run(1,'send',{room:'hyrox',text:'Тренируемся?',nonce:randomUUID()});assert.equal((await run(2,'messages',{room:'hyrox'})).messages.length,1);await assert.rejects(run(3,'messages',{room:'hyrox'}),{status:403});await assert.rejects(run(4,'messages',{room:'hyrox'}),{status:403})});
test('unsigned social API rejected',async()=>{const old=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';try{const r=await handler.fetch(new Request('https://test/api/social',{method:'POST',body:JSON.stringify({action:'state',id:99})}));assert.equal(r.status,401)}finally{if(old===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=old}});
test('media is private, explicit consent required, replies and reactions scoped to room; unread count updates',async()=>{
 const {run,join}=setup(),a=socialId(token,1),b=socialId(token,2);await join(1,'Alpha');await join(2,'Beta');await join(3,'Gamma');
 await run(1,'request',{peer:b});await run(2,'respond',{peer:a,accept:true});
 const data=Buffer.from([255,216,...Array(30).fill(5),255,217]).toString('base64'),media={type:'image/jpeg',data};
 await assert.rejects(run(1,'send',{peer:b,text:'Фото',nonce:randomUUID(),media}),{status:400});
 await run(1,'send',{peer:b,text:'Фото',nonce:randomUUID(),media,thumbnail:data,confirmMedia:true});
 const msg=(await run(2,'messages',{peer:a})).messages[0];assert.equal(msg.media,'image/jpeg');assert.equal(msg.thumbnail,data);assert.equal(msg.data,undefined);
 assert.deepEqual((await run(2,'media',{message:msg.id})).media,media);
 await assert.rejects(run(3,'media',{message:msg.id}),{status:404});
 await assert.rejects(run(3,'send',{room:'club',text:'oops',nonce:randomUUID(),reply:msg.id}),{status:404});
 await assert.rejects(run(3,'react',{message:msg.id,reaction:'like'}),{status:404});
 assert.equal(Object.values((await run(2,'state')).unread).reduce((x,y)=>x+y,0),1);
 await run(2,'read',{peer:a});assert.equal(Object.values((await run(2,'state')).unread).reduce((x,y)=>x+y,0),0);
 await run(2,'send',{peer:a,text:'Ответ',nonce:randomUUID(),reply:msg.id});
 await run(2,'react',{message:msg.id,reaction:'fire'});
 const list=(await run(1,'messages',{peer:b})).messages;assert.equal(list[0].fire,1);assert.equal(list[1].reply.text,'Фото');
 await run(2,'block',{peer:a});await assert.rejects(run(2,'media',{message:msg.id}),{status:404});
});
test('feed supports comments and likes, suppresses deleted parents and cross-room references',async()=>{
 const {run,join}=setup();await join(1,'Alpha');await join(2,'Beta');
 await run(1,'send',{room:'feed',text:'Рекорд',nonce:randomUUID()});const post=(await run(2,'messages',{room:'feed'})).messages[0];
 await run(2,'send',{room:'feed',text:'Молодец',reply:post.id,nonce:randomUUID()});
 await run(2,'react',{message:post.id,reaction:'like'});
 const list=(await run(1,'messages',{room:'feed'})).messages;assert.equal(list[0].likes,1);assert.equal(list[1].reply.id,post.id);
 await run(1,'delete',{message:post.id});assert.equal((await run(2,'messages',{room:'feed'})).messages.length,0)
});
test('unified inbox previews contain only eligible rooms and omit blocked participants',async()=>{
 const {run,join}=setup(),b=socialId(token,2),a=socialId(token,1);
 await join(1,'Alpha');await join(2,'Beta');await join(3,'Gamma');
 await run(1,'request',{peer:b});await run(2,'respond',{peer:a,accept:true});
 await run(1,'send',{peer:b,text:'Личное сообщение',nonce:randomUUID()});
 await run(1,'send',{room:'club',text:'Публичный чат',nonce:randomUUID()});
 const one=await run(2,'state'),outside=await run(3,'state'),key=one.links.find(l=>l.person.id===a).key;
 assert.equal(one.previews[key].text,'Личное сообщение');assert.equal(outside.previews[key],undefined);assert.equal(outside.previews.club.text,'Публичный чат');
 await run(2,'block',{peer:a});const blocked=await run(2,'state');assert.equal(blocked.previews[key],undefined);assert.equal(blocked.previews.club,null)
});
test('multiple stories share an opaque author grouping key without exposing Telegram IDs',async()=>{
 const {run,join,story}=setup();await join(1,'Alpha');await join(2,'Beta');
 const fields={kind:'text',category:'club',caption:'Тест',confirm:true};
 await story(1,'publish',{...fields,id:randomUUID()});await story(1,'publish',{...fields,id:randomUUID()});await story(2,'publish',{...fields,id:randomUUID()});
 const list=(await story(3,'list')).stories;
 assert.equal(list[0].group,list[1].group);assert.notEqual(list[0].group,list[2].group);
 assert.equal(list[0].authorLabel,'Alpha');assert.equal(list[0].peer,undefined);assert.match(list[0].group,/^[a-f0-9]{24}$/)
});

test('author can delete a feed photo and the stored file; other members cannot delete it',async()=>{
 const {run,join,rows}=setup();await join(1,'Alpha');await join(2,'Beta');
 const data=Buffer.from([255,216,...Array(32).fill(10),255,217]).toString('base64');
 await run(1,'send',{room:'feed',text:'Фото',nonce:randomUUID(),media:{type:'image/jpeg',data},confirmMedia:true,thumbnail:data});
 const photo=(await run(1,'messages',{room:'feed'})).messages[0];assert.equal(photo.mine,true);
 const path=socialMediaPath(token,photo.id);assert.ok(rows.has(path));
 await assert.rejects(run(2,'delete',{message:photo.id}),{status:403});
 await run(2,'send',{room:'feed',text:'Комментарий',reply:photo.id,nonce:randomUUID()});
 await run(1,'delete',{message:photo.id});assert.equal(rows.has(path),false);
 assert.equal((await run(2,'messages',{room:'feed'})).messages.length,0);
 await assert.rejects(run(2,'media',{message:photo.id}),{status:404});
});

test('deletion retries are idempotent without giving access to someone else’s existing post',async()=>{
 const {join,run}=setup();await join(1,'Alpha');await join(2,'Beta');await run(1,'send',{room:'feed',text:'Test',nonce:randomUUID()});
 const post=(await run(1,'messages',{room:'feed'})).messages[0];await assert.rejects(run(2,'delete',{message:post.id}),{status:403});
 assert.equal((await run(1,'delete',{message:post.id})).ok,true);assert.equal((await run(1,'delete',{message:post.id})).ok,true);
});
test('isolated storage smoke test verifies real delete path and cleans up its fixtures',async()=>{
 const rows=new Map();let etag=0;
 const db={listPaths:async p=>[...rows.keys()].filter(k=>k.startsWith(p)),read:async k=>structuredClone(rows.get(k)),write:async(k,profile,expected)=>{assert.equal(rows.get(k)?.etag,expected);const r={profile:structuredClone(profile),etag:String(++etag)};rows.set(k,r);return r},remove:async(k,expected)=>{if(expected!==undefined)assert.equal(rows.get(k)?.etag,expected);rows.delete(k)}};
 await probeSocialDeletion(db);assert.equal(rows.size,0);
 assert.equal(socialFailureCode(new SocialStorageError('write',Error('secret path; precondition failed'))),'write-conflict');
});

test('permanent shared-index write conflict cannot prevent deleting an owned photo, including comments, or resurrect it',async()=>{
 const {join,run,rows,db}=setup();await join(1,'Alpha');await join(2,'Beta');
 const data=Buffer.from([255,216,...Array(32).fill(10),255,217]).toString('base64');
 await run(1,'send',{room:'feed',text:'Фото',nonce:randomUUID(),media:{type:'image/jpeg',data},confirmMedia:true,thumbnail:data});
 const {id:post}=(await run(1,'messages',{room:'feed'})).messages[0];
 await run(2,'send',{room:'feed',text:'Комментарий',reply:post,nonce:randomUUID()});
 await run(2,'send',{room:'feed',text:'Другой пост',nonce:randomUUID()});
 const write=db.write;db.write=async(k,v,e,ttl)=>{if(k===socialPath(token))throw Error('precondition failed permanently');return write(k,v,e,ttl)};
 await assert.rejects(run(2,'delete',{message:post}),{status:403});assert.equal(rows.has(socialDeletePath(token,post)),false);
 const result=await run(1,'delete',{message:post});assert.equal(result.ok,true);assert.equal(result.attachmentsRemoved,true);assert.equal(result.compacted,false);
 assert.equal(rows.has(socialMediaPath(token,post)),false);
 assert.equal(rows.get(socialPath(token)).profile.messages.length,3);
 assert.deepEqual((await run(2,'messages',{room:'feed'})).messages.map(x=>x.text),['Другой пост']);
 await assert.rejects(run(1,'media',{message:post}),{status:404});
 assert.equal((await run(1,'delete',{message:post})).ok,true);
 // A later successful unrelated write compacts the old index without reviving the deleted post.
 db.write=write;await run(2,'send',{room:'feed',text:'Новая запись',nonce:randomUUID()});
 assert.deepEqual((await run(1,'messages',{room:'feed'})).messages.map(x=>x.text),['Другой пост','Новая запись']);
 assert.equal(rows.get(socialPath(token)).profile.messages.length,2);
});

test('retry of already stored message succeeds even if index cannot be rewritten',async()=>{
 const {join,run,db}=setup();await join(1,'Alpha');
 const key=randomUUID(),draft={room:'feed',text:'Первый пост',nonce:key};
 await run(1,'send',draft);
 const write=db.write;db.write=async()=>{throw Error('unexpected rewrite')};
 assert.equal((await run(1,'send',draft)).ok,true);
 await assert.rejects(run(1,'send',{...draft,text:'Другой текст'}),{status:409});
 assert.equal((await run(1,'messages',{room:'feed'})).messages.length,1);
 db.write=write;
});
