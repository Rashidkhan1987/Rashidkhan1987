import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {validateInitData,miniDashboard,miniAction} from '../lib/miniapp.mjs';
import {clubPath} from '../lib/club.mjs';
import {recordFinance} from '../lib/finance.mjs';
import handler from '../api/miniapp.js';
const token='test-mini-token';
const sign=(id,now=Date.now())=>{
 const p=new URLSearchParams({auth_date:String(Math.floor(now/1000)),user:JSON.stringify({id,first_name:'Test'}),query_id:'AA'});
 const text=[...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
 p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(token).digest()).update(text).digest('hex'));return p.toString()
};
test('Telegram signature gives only trusted id; forged, duplicate, expired and wrong-token data rejected',()=>{
 const now=Date.now(),raw=sign(23,now);assert.deepEqual(validateInitData(raw,token,now),{id:23});
 assert.equal(validateInitData(raw.replace('23','24'),token,now),null);
 assert.equal(validateInitData(raw+'&user=x',token,now),null);assert.equal(validateInitData(raw,'other',now),null);
 assert.equal(validateInitData(raw,token,now+31*60000),null);
});
test('Mini App booking, private accounts and notifications use the existing booking engine',async()=>{
 const rows=new Map();let n=0;
 const db={read:async k=>rows.get(k),write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})}};
 const previous=process.env.ADMIN_TELEGRAM_CHAT_ID;process.env.ADMIN_TELEGRAM_CHAT_ID='99';
 const sent=[],send=async(t,method,body)=>{sent.push({method,...body});return {}};
 const opts={db,send};
 try{
 await db.write(clubPath(token),{version:1,members:{},slots:[{id:'slot-a',at:Date.now()+3600000,booked:null,attended:false}],notified:{},coachState:null});
 assert.equal((await miniDashboard(token,1,db)).member,false);
 assert.equal((await miniAction(token,1,'join',null,opts)).dashboard.member,true);
 await miniAction(token,2,'join',null,opts);const row=await db.read(clubPath(token));
 const a=Object.keys(row.profile.members)[0];row.profile.members[a].program='SECRET PLAN';await db.write(clubPath(token),row.profile,row.etag);
 await recordFinance(token,a,'pack1','pack',{units:8,price:3000,paid:2000},db);
 const result=await miniAction(token,1,'book','slot-a',opts);assert.equal(result.dashboard.slots[0].mine,true);assert.equal(result.dashboard.account.units,8);assert.equal(result.dashboard.account.debt,1000);assert.equal(result.dashboard.program,'SECRET PLAN');
 const other=await miniDashboard(token,2,db);assert.equal(other.slots.length,0);assert.equal(other.account.units,0);assert.equal(other.program,null);assert.equal(other.isOwner,false);
 assert.equal((await miniAction(token,2,'cancel','slot-a',opts)).dashboard.slots.length,0);
 assert.equal((await miniAction(token,1,'remind_on',null,opts)).dashboard.remind,true);
 assert.equal((await miniAction(token,1,'remind_on',null,opts)).dashboard.remind,true);
 assert.equal((await miniAction(token,1,'cancel','slot-a',opts)).dashboard.slots[0].mine,false);
 assert.equal(sent.length,2);assert.ok(sent.every(x=>x.chat_id===99));
 }finally{if(previous===undefined)delete process.env.ADMIN_TELEGRAM_CHAT_ID;else process.env.ADMIN_TELEGRAM_CHAT_ID=previous}
});
test('Mini App API rejects unsigned requests even with claimed client id',async()=>{
 const old=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';
 try{const res=await handler.fetch(new Request('https://example.test/api/miniapp',{method:'POST',body:JSON.stringify({id:99,action:'dashboard',initData:'fake'})}));assert.equal(res.status,401);assert.equal(res.headers.get('cache-control'),'no-store');assert.equal(res.headers.get('Server-Timing'),null)}finally{if(old===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=old}
});

test('client can move only own booking to an available time, preserving original on conflict',async()=>{
 const rows=new Map();let n=0;
 const db={read:async k=>structuredClone(rows.get(k)),write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})}};
 const opts={db,send:async()=>({})};
 await db.write(clubPath(token),{version:1,members:{},slots:['a','b','c'].map((id,i)=>({id,at:Date.now()+3600000*(i+1),booked:null,attended:false})),notified:{}});
 for(const id of [1,2])await miniAction(token,id,'join',null,opts);
 await miniAction(token,1,'book','a',opts);
 await miniAction(token,2,'book','b',opts);
 const move=async(id,from,to)=>(await miniAction(token,id,'move',{from,to},opts)).dashboard.slots.filter(x=>x.mine).map(x=>x.id);
 assert.deepEqual(await move(1,'a','b'),['a']);
 assert.deepEqual(await move(2,'a','c'),['b']);
 assert.deepEqual(await move(1,'a','c'),['c']);
 assert.ok((await miniDashboard(token,2,db)).slots.some(x=>x.id==='a'&&!x.mine));
});
test('finance outage leaves club and workout navigation available with no invented balance',async()=>{
 const id=12,now=Date.now(),code=createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
 const db={read:async path=>{
  if(path===clubPath(token))return {profile:{members:{[code]:{id,until:now+10000}},slots:[]}};
  if(path.startsWith('finance/'))throw Error('offline');
  return null;
 }};
 const d=await miniDashboard(token,id,db,now);
 assert.equal(d.member,true);assert.equal(d.account,null);assert.equal(d.financeUnavailable,true);
});

test('dashboard starts independent storage reads before registry resolves and never reads a nonmember AI plan',async()=>{
 let release;const calls=[];
 const db={read:async path=>{calls.push(path);if(path===clubPath(token))return await new Promise(resolve=>{release=resolve});return null}};
 const pending=miniDashboard(token,123,db);
 assert.equal(calls.length,4,'club, finance, journal and food reads must start concurrently');
 release(null);const result=await pending;
 assert.equal(calls.length,4);assert.equal(result.member,false);assert.equal(result.account,null);assert.deepEqual(result.activity.aiDates,[]);
});

test('home dashboard batches four independent reads and only reads AI plan for a verified member; fallback keeps partial sections',async()=>{
 const {financePath}=await import('../lib/finance.mjs'),{journalPath,aiProgramPath}=await import('../lib/journal.mjs'),{fitnessPath}=await import('../lib/fitness.mjs');
 const id=123,now=Date.now(),code=createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16),keys=[clubPath(token),financePath(token),journalPath(token,id),fitnessPath(token,id)];
 const rows=new Map([[keys[0],{profile:{version:1,members:{[code]:{id,until:now+10000}},slots:[]},etag:'club'}]]);
 const calls=[],db={read:async p=>{calls.push(p);return rows.get(p)||null},readMany:async paths=>{calls.push(paths);return paths.map(p=>rows.get(p)||null)}};
 const expected=await miniDashboard(token,id,{read:async p=>rows.get(p)||null},now);
 assert.deepEqual(await miniDashboard(token,id,db,now),expected);
 assert.deepEqual(calls,[keys,aiProgramPath(token,id)]);
 rows.delete(keys[0]);calls.length=0;assert.equal((await miniDashboard(token,id,db,now)).member,false);assert.deepEqual(calls,[keys]);
 db.readMany=async()=>{throw Error('unavailable')};db.read=async p=>{if(p===financePath(token))throw Error('offline');return rows.get(p)||null};
 rows.set(keys[0],{profile:{members:{[code]:{id,until:now+10000}},slots:[]},etag:'club'});
 const fallback=await miniDashboard(token,id,db,now);assert.equal(fallback.member,true);assert.equal(fallback.financeUnavailable,true);assert.equal(fallback.account,null);
});

test('successful booking reads only the club before mutation, then loads one full fresh dashboard',async()=>{
 const {financePath}=await import('../lib/finance.mjs'),{journalPath,aiProgramPath}=await import('../lib/journal.mjs'),{fitnessPath}=await import('../lib/fitness.mjs');
 const now=Date.now(),id=123,code=createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16),club=clubPath(token),calls=[];
 const rows=new Map([[club,{profile:{version:1,members:{[code]:{id,until:now+86400000}},slots:[{id:'slot-a',at:now+3600000,booked:null,attended:false}],notified:{}},etag:'1'}]]);
 const db={read:async p=>{calls.push(['read',p]);return structuredClone(rows.get(p)||null)},readMany:async paths=>{calls.push(['batch',...paths]);return paths.map(p=>structuredClone(rows.get(p)||null))},write:async(p,profile,etag)=>{calls.push(['write',p]);assert.equal(rows.get(p)?.etag,etag);rows.set(p,{profile:structuredClone(profile),etag:'2'})}};
 const out=await miniAction(token,id,'book','slot-a',{db,send:async()=>({})});
 assert.equal(out.dashboard.member,true);assert.equal(out.dashboard.slots[0].mine,true);
 assert.deepEqual(calls,[['read',club],['read',club],['write',club],['batch',club,financePath(token),journalPath(token,id),fitnessPath(token,id)],['read',aiProgramPath(token,id)]]);
});
test('booking precheck cannot override a concurrent reservation in the fresh booking engine',async()=>{
 const now=Date.now(),id=123,other=456,codeFor=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16),club=clubPath(token),a=codeFor(id),b=codeFor(other);
 let reads=0,writes=0;const r={version:1,members:{[a]:{id,until:now+86400000},[b]:{id:other,until:now+86400000}},slots:[{id:'slot-a',at:now+3600000,booked:null,attended:false}],notified:{}};
 const db={read:async p=>{if(p!==club)return null;if(++reads===2)r.slots[0].booked=b;return {profile:structuredClone(r),etag:String(reads)}},write:async()=>{writes++}};
 const out=await miniAction(token,id,'book','slot-a',{db,send:async()=>({})});
 assert.equal(writes,0);assert.equal(r.slots[0].booked,b);assert.equal(out.dashboard.slots.length,0);assert.match(out.message,/занято|недоступно/);
});
