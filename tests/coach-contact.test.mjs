import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {coachDashboard,coachAction} from '../lib/coachapp.mjs';
import {miniDashboard} from '../lib/miniapp.mjs';
import {clubPath,clubUpdate} from '../lib/club.mjs';
import {loadFinance,account} from '../lib/finance.mjs';
import handler from '../api/miniapp.js';
const token='coach-test-token';
const withOwner=async fn=>{const old=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';try{await fn()}finally{if(old===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=old}};
function fake(){const rows=new Map();let n=0;const sent=[];const db={read:async k=>rows.get(k),write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})}};const send=async(t,method,body)=>{sent.push(body);return {}};const run=(op,fields={})=>coachAction(token,99,{op,confirm:true,...fields},{db,send});return {db,sent,run}}
test('contact requires owner and confirmation, resolves recipient from membership',()=>withOwner(async()=>{
 const {db,run,sent}=fake();
 await clubUpdate({callback_query:{id:'x',data:'club:join',from:{id:1},message:{chat:{type:'private',id:1},message_id:1}}},token,{db,send:async()=>({}),adminId:99});
 const {code}=(await coachDashboard(token,99,db)).clients[0];
 const body={op:'contact',text:'Привет',code,chat_id:777};
 await assert.rejects(coachAction(token,1,{...body,confirm:true},{db}),{status:403});
 await assert.rejects(coachAction(token,99,body,{db}));
 await assert.rejects(run('contact',{code,text:' '}));
 await run('contact',body);
 assert.equal(sent.length,1);assert.equal(sent[0].chat_id,1);
 assert.equal(JSON.stringify(await db.read(clubPath(token))).includes(body.text),false);
}));
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('attendance filters distinguish unknown history and seven-day boundary',()=>{
 const ctx={document:{querySelectorAll:()=>[]}};
 vm.runInNewContext(readFileSync('public/app/coach.js','utf8'),ctx);
 const matches=(lastVisit,f)=>ctx.visitFilter({lastVisit},f,'2026-12-21');
 assert.ok(matches(null,'unmarked'));assert.ok(!matches(null,'inactive'));
 assert.ok(matches('2026-12-14','inactive'));assert.ok(matches('2026-12-15','recent'));
});
