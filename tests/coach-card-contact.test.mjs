import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {coachContactUpdate,coachContactRoute} from '../lib/coach-contacts.mjs';
import {coachAction,coachClientPhoto,coachDashboard} from '../lib/coachapp.mjs';
import {cardPhotoPath,validCardPhoto} from '../lib/coach-card-photo.mjs';
import {clubPath,clubUpdate} from '../lib/club.mjs';
import {miniDashboard} from '../lib/miniapp.mjs';
const token='contact-card-test';
const withOwner=async fn=>{const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';try{await fn()}finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}};
function fake(){
 const rows=new Map(),sent=[];let n=0;
 const db={read:async k=>structuredClone(rows.get(k)),write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})},remove:async(k,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}};
 const send=async(t,method,b)=>{sent.push({method,...b});return {}};
 return {rows,db,sent,send,run:(op,fields={})=>coachAction(token,99,{op,confirm:true,...fields},{db,send})};
}
const message=(id,fields)=>({from:{id},chat:{type:'private',id},...fields});
test('Telegram contact picker is owner-only and private, one-shot, uses names only and returns to exact existing/new card',()=>withOwner(async()=>{
 const {db,rows,send,sent}=fake(),now=Date.now(),opts={db,send,now};
 const start=message(99,{text:'/start gsport_client'});assert.equal(coachContactRoute(start),true);
 await coachContactUpdate(message(3,{text:start.text}),token,opts);assert.equal(sent.length,0);
 await coachContactUpdate({...start,chat:{type:'group',id:-100}},token,opts);assert.equal(sent.length,0);
 await coachContactUpdate(start,token,opts);
 const request=sent.at(-1).reply_markup.keyboard[0][0].request_users;assert.equal(request.request_name,true);assert.equal(request.max_quantity,1);assert.equal(request.request_photo,undefined);assert.equal(request.request_username,undefined);
 const selected=message(99,{users_shared:{request_id:request.request_id,users:[{user_id:987654321,first_name:'Алекс',last_name:'Тест',username:'omit_me'}]}});
 await coachContactUpdate(selected,token,opts);
 const result=await coachDashboard(token,99,db);assert.equal(result.clients.length,1);const card=result.clients[0];assert.equal(card.name,'Алекс Тест');assert.equal(card.manual,true);
 assert.match(sent.at(-1).reply_markup.inline_keyboard[0][0].web_app.url,new RegExp('client='+card.code+'$'));
 assert.ok(!JSON.stringify([...rows.values()]).includes('987654321'));assert.ok(!JSON.stringify([...rows.values()]).includes('omit_me'));
 await coachContactUpdate(selected,token,opts);assert.equal((await coachDashboard(token,99,db)).clients.length,1);
 await coachContactUpdate(start,token,opts);const req2=sent.at(-1).reply_markup.keyboard[0][0].request_users.request_id;
 await coachContactUpdate(message(99,{users_shared:{request_id:req2,users:[{user_id:987654321,first_name:'Другое имя'}]}}),token,opts);assert.equal((await coachDashboard(token,99,db)).clients.length,1);
 // Connected clients retain their existing code and all programs, without a duplicate.
 await clubUpdate({callback_query:{id:'x',data:'club:join',from:{id:42},message:{chat:{type:'private',id:42},message_id:1}}},token,{db,send,adminId:99});
 const code=createHmac('sha256',token).update('club-member/v1:42').digest('hex').slice(0,16);
 await coachContactUpdate(start,token,opts);const req3=sent.at(-1).reply_markup.keyboard[0][0].request_users.request_id;
 await coachContactUpdate(message(99,{users_shared:{request_id:req3,users:[{user_id:42,first_name:'Клиент'}]}}),token,opts);
 assert.equal((await coachDashboard(token,99,db)).clients.length,2);assert.match(sent.at(-1).reply_markup.inline_keyboard[0][0].web_app.url,new RegExp('client='+code+'$'));
}));
const jpeg='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAMAAwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDqKKKK/Mz0j//Z';
test('uploaded card photo is validated, separate, owner-only, replaceable, removable and never in dashboard or client account',()=>withOwner(async()=>{
 const {db,rows,run,send}=fake();assert.equal(validCardPhoto(jpeg),true);assert.equal(validCardPhoto('PHN2Zz4='),false);
 await run('new_client',{name:'Ручной',nonce:randomUUID()});const code=(await coachDashboard(token,99,db)).clients[0].code;
 await assert.rejects(run('card_photo_set',{code,photo:jpeg}),{status:400});
 await assert.rejects(run('card_photo_set',{code,photo:'PHN2Zz4=',photoConsent:true}),{status:400});
 await assert.rejects(coachAction(token,7,{op:'card_photo_set',code,photo:jpeg,photoConsent:true,confirm:true},{db,send}),{status:403});
 await run('card_photo_set',{code,photo:jpeg,photoConsent:true});
 const dash=await coachDashboard(token,99,db),member=(await db.read(clubPath(token))).profile.members[code],oldRef=member.cardPhoto.ref;
 assert.equal(dash.clients[0].customPhoto,true);assert.ok(!JSON.stringify(dash).includes(jpeg));assert.ok(!JSON.stringify(member).includes(jpeg));assert.ok(rows.has(cardPhotoPath(token,code,oldRef)));
 assert.deepEqual(await coachClientPhoto(token,99,code,{db,send}),{photo:jpeg});
 assert.deepEqual(await coachClientPhoto(token,99,code,{db,send,versioned:true}),{photo:jpeg,revision:oldRef});
 assert.deepEqual(await coachClientPhoto(token,99,code,{db,send,checkOnly:true}),{revision:oldRef});
 await assert.rejects(coachClientPhoto(token,7,code,{db,send}),{status:403});
 assert.ok(!JSON.stringify(await miniDashboard(token,7,db)).includes(jpeg));
 await run('card_photo_set',{code,photo:jpeg,photoConsent:true});assert.equal(rows.has(cardPhotoPath(token,code,oldRef)),false);assert.notEqual((await coachClientPhoto(token,99,code,{db,send,checkOnly:true})).revision,oldRef);
 await run('card_photo_clear',{code});assert.equal((await coachDashboard(token,99,db)).clients[0].customPhoto,false);await assert.rejects(coachClientPhoto(token,99,code,{db,send}),{status:403});
 await run('card_photo_set',{code,photo:jpeg,photoConsent:true});const ref=(await db.read(clubPath(token))).profile.members[code].cardPhoto.ref;
 await run('remove_client',{code,expectedName:'Ручной'});assert.equal(rows.has(cardPhotoPath(token,code,ref)),false);await assert.rejects(coachClientPhoto(token,99,code,{db,send}),{status:403});
}));

test('phone-book attachment is accepted only in active owner picker, stores no number/vCard, opens existing linked client',()=>withOwner(async()=>{
 const {db,rows,send,sent}=fake(),now=Date.now(),opts={db,send,now};
 const phone=message(99,{contact:{first_name:'Телефонный',last_name:'Клиент',phone_number:'+79001234567',vcard:'PRIVATE-VCARD'}});
 assert.equal(await coachContactUpdate(phone,token,opts),false);
 assert.equal(await coachContactUpdate(message(3,{contact:phone.contact}),token,opts),false);
 await coachContactUpdate(message(99,{text:'/start gsport_phone'}),token,opts);
 assert.match(sent.at(-1).text,/Контакт/);assert.equal(sent.at(-1).reply_markup.remove_keyboard,true);
 assert.equal(await coachContactUpdate(phone,token,opts),true);
 const result=await coachDashboard(token,99,db),c=result.clients[0];assert.equal(c.name,'Телефонный Клиент');assert.equal(c.manual,true);
 assert.equal(JSON.stringify([...rows.values()]).includes('+79001234567'),false);assert.equal(JSON.stringify([...rows.values()]).includes('PRIVATE-VCARD'),false);
 assert.match(sent.at(-1).reply_markup.inline_keyboard[0][0].web_app.url,new RegExp('client='+c.code+'$'));
 assert.equal(await coachContactUpdate(phone,token,opts),false);assert.equal((await coachDashboard(token,99,db)).clients.length,1);
 await clubUpdate({callback_query:{id:'p',data:'club:join',from:{id:42},message:{chat:{type:'private',id:42},message_id:1}}},token,{db,send,adminId:99});
 const code=createHmac('sha256',token).update('club-member/v1:42').digest('hex').slice(0,16);
 await coachContactUpdate(message(99,{text:'/start gsport_phone'}),token,opts);
 await coachContactUpdate(message(99,{contact:{first_name:'Клиент',phone_number:'+79001111111',user_id:42}}),token,opts);
 assert.equal((await coachDashboard(token,99,db)).clients.length,2);assert.match(sent.at(-1).reply_markup.inline_keyboard[0][0].web_app.url,new RegExp('client='+code+'$'));
}));
test('phone and Telegram contact choices can update the name of an exact existing card without creating a duplicate',()=>withOwner(async()=>{
 const {db,send,sent,run}=fake(),now=Date.now(),opts={db,send,now};
 await run('new_client',{name:'Без имени',nonce:randomUUID()});const c=(await coachDashboard(token,99,db)).clients[0].code;await run('program',{code:c,program:'Тренировка A'});
 await coachContactUpdate(message(99,{text:'/start gsport_phone_'+c}),token,opts);
 await coachContactUpdate(message(99,{contact:{first_name:'Имя телефона',phone_number:'+79001234567'}}),token,opts);
 let result=await coachDashboard(token,99,db);assert.equal(result.clients.length,1);assert.equal(result.clients[0].code,c);assert.equal(result.clients[0].name,'Имя телефона');assert.equal(result.clients[0].program,'Тренировка A');
 await coachContactUpdate(message(99,{text:'/start gsport_client_'+c}),token,opts);const request=sent.at(-1).reply_markup.keyboard[0][0].request_users.request_id;
 await coachContactUpdate(message(99,{users_shared:{request_id:request,users:[{user_id:232,first_name:'Имя Telegram'}]}}),token,opts);
 result=await coachDashboard(token,99,db);assert.equal(result.clients.length,1);assert.equal(result.clients[0].name,'Имя Telegram');assert.equal(result.clients[0].program,'Тренировка A');
}));
