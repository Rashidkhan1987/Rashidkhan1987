import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {vpnAction,VPNError} from '../lib/gforce.mjs';
test('GForce owner, member and node permissions, activation and revocation',async()=>{
 const token='test',key=Buffer.alloc(32,3).toString('base64'),pub=Buffer.alloc(32,4).toString('base64'),pin='d'.repeat(32);
 const code=createHmac('sha256',token).update('club-member/v1:2').digest('hex').slice(0,16);
 let now=Date.now();
 const members={[code]:{id:2,until:now+100*86400000}};
 const data=new Map([['club',{profile:{members}}]]);
 const db={read:async p=>structuredClone(data.get(p)),write:async(p,profile,etag)=>{
  assert.equal(data.get(p)?.etag,etag);data.set(p,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={},secret)=>vpnAction({token,id,owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},now,secret});
 const report=(stats=[],auth=pin)=>call(null,null,{action:'vpn_node',ip:'192.0.2.1',pub,stats},'Bearer '+auth);
 await assert.rejects(call(2,'pair',{pin}),VPNError);
 await call(1,'pair',{pin});
 await assert.rejects(report([],'f'.repeat(32)),VPNError);
 await report();
 await assert.rejects(call(3,'apply',{key,consent:true}),VPNError);
 const {mine}=await call(2,'apply',{key,consent:true});
 assert.ok(mine.pending);
 await assert.rejects(call(2,'trial',mine),VPNError);
 const trial=await call(1,'trial',mine);
 assert.equal(trial.clients[0].until,now+72*3600000);
 assert.equal((await call(2)).mine.endpoint,undefined);
 assert.equal((await report()).devices.length,1);
 const stats=[{key,ip:2,rx:1,tx:2,seen:now}];
 await report(stats);
 assert.equal((await call(1)).clients[0].devices[0].connectedAt,now);
 assert.equal((await call(2)).mine.devices[0].connectedAt,undefined);
 await report([{...stats[0],seen:now+1000}]);
 assert.equal((await call(1)).clients[0].devices[0].connectedAt,now);
 assert.equal((await call(2)).mine.endpoint,'192.0.2.1:51821');
 assert.equal((await call(3)).clients,undefined);
 assert.equal((await call(3)).mine,undefined);
 members[code].until=now;
 assert.deepEqual((await report(stats)).devices,[]);
 members[code].until=now+100*86400000;
 now+=72*3600000;
 assert.equal((await call(1)).online,false);
 assert.deepEqual((await report()).devices,[]);
 const extended=await call(1,'extend',trial.clients[0]);
 assert.equal(extended.clients[0].until,now+30*86400000);
 await assert.rejects(call(1,'stop',trial.clients[0]),VPNError);
 await call(1,'stop',extended.clients[0]);
 assert.deepEqual((await report(stats)).devices,[]);
});
test('one-click without club registration: request and browser export bind only the public key, once',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const {createPublicKey,createPrivateKey,webcrypto}=await import('node:crypto');
 const token='fixture',pin='1'.repeat(32),pub=Buffer.alloc(32,7).toString('base64');

 let now=Date.now();
 const records={};
 const db={read:async p=>structuredClone(records[p]),write:async(p,profile,etag)=>{
  assert.equal(records[p]?.etag,etag);records[p]={profile:structuredClone(profile),etag:(etag||0)+1};
 }};
 const call=(id,op,args={})=>vpnAction({token,id,owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},now,secret:'Bearer '+pin});
 const report=()=>call(undefined,null,{action:'vpn_node',ip:'192.0.2.1',pub,stats:[]});
 await call(1,'pair',{pin});await report();
 assert.equal((await call(2)).allowed,true);
 await assert.rejects(call(undefined,'request',{consent:true}),VPNError);
 await assert.rejects(call(2,'request'),VPNError);
 const {mine}=await call(2,'request',{consent:true});
 assert.ok(mine.pending&&!mine.ticket);
 assert.equal(records.club,undefined);
 assert.equal((await call(3)).mine,undefined);
 await assert.rejects(call(2,'request',{consent:true}),VPNError);
 await assert.rejects(call(2,'trial',mine),VPNError);
 assert.deepEqual((await report()).devices,[]);
 assert.equal((await call(1)).clients[0].code,mine.code);
 const owner=await call(1,'trial',mine);
 assert.equal(owner.clients[0].ticket,undefined);
 assert.deepEqual((await report()).devices,[]);
 const ticket=(await call(2)).mine.ticket;
 const claim=(t,key)=>call(undefined,null,{action:'vpn_claim',ticket:t,key});
 const other=Buffer.alloc(32,9).toString('base64');
 await assert.rejects(claim(ticket.slice(0,-1)+(ticket.endsWith('a')?'b':'a'),other),VPNError);
 now+=300001;await report();
 await assert.rejects(claim(ticket,other),VPNError);
 const fresh=(await call(2)).mine.ticket;
 const elements={save:{click(){this.clicked=true}},title:{},steps:{},status:{}};
 let blob,request;
 const w={};
 await runInNewContext(readFileSync(new URL('../public/app/wireguard.js',import.meta.url),'utf8'),{
  document:{getElementById:k=>elements[k]},window:{top:w,self:w},location:{hash:'#'+fresh},history:{replaceState(){}},
  crypto:webcrypto,Blob,URL:{createObjectURL:b=>{blob=b;return 'blob:local'}},atob,btoa,
  fetch:async(url,opts)=>{
   request=JSON.parse(opts.body);
   assert.deepEqual(Object.keys(request).sort(),['action','key','ticket']);
   const config=await call(undefined,null,request);
   return {ok:true,json:async()=>config};
  }
 });
 assert.equal(elements.save.clicked,undefined,'download must wait for a user gesture');
 const firstName=elements.save.download;
 assert.match(firstName,/^[a-zA-Z0-9_=+.-]{1,15}\.conf$/);
 elements.save.onclick();
 assert.match(elements.save.download,/^[a-zA-Z0-9_=+.-]{1,15}\.conf$/);
 assert.notEqual(elements.save.download,firstName);
 assert.match(elements.status.textContent,/Загрузки/);
 assert.equal(elements.save.href,'blob:local');
 const file=await blob.text();
 assert.ok(file.includes('Endpoint = 192.0.2.1:51821'));
 const secret=file.match(/PrivateKey = (.+)/)[1];
 const privateKey=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b656e04220420','hex'),Buffer.from(secret,'base64')]),format:'der',type:'pkcs8'});
 assert.equal(createPublicKey(privateKey).export({format:'jwk'}).x,Buffer.from(request.key,'base64').toString('base64url'));
 assert.ok(!JSON.stringify(records).includes(secret));
 assert.equal((await report()).devices[0].key,request.key);
 await assert.rejects(claim(fresh,other),VPNError);
 const replace=(await call(2)).mine;
 assert.equal(replace.configured,true);
 await claim(replace.ticket,other);
 assert.equal((await report()).devices[0].key,other);
 const last=(await call(2)).mine;
 await call(1,'stop',last);
 await assert.rejects(claim(last.ticket,request.key),VPNError);
 assert.deepEqual((await report()).devices,[]);
});
test('automatic trial, pause, renewal and no second trial after stop or expiry',async()=>{
 const records=new Map(),pin='d'.repeat(32);
 let now=Date.now();
 const db={read:async p=>structuredClone(records.get(p)),write:async(p,profile,etag)=>{
  assert.equal(records.get(p)?.etag,etag);records.set(p,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={})=>vpnAction({token:'fixture',id,name:'Тест',owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},now,secret:'Bearer '+pin});
 const report=()=>call(undefined,null,{action:'vpn_node',ip:'192.0.2.1',pub:Buffer.alloc(32,7).toString('base64'),stats:[]});
 const start=id=>call(id,'start',{consent:true});
 const pair=await call(1,'pair',{pin});
 await assert.rejects(start(2),VPNError);
 await report();
 await assert.rejects(call(2,'start'),VPNError);
 await assert.rejects(start(1),VPNError);
 await assert.rejects(start(undefined),VPNError);
 await assert.rejects(call(2,'auto',{enabled:false,rev:pair.rev}),VPNError);
 await call(1,'auto',{enabled:false,rev:pair.rev});
 await assert.rejects(start(2),VPNError);
 await call(1,'auto',{enabled:true,rev:pair.rev});
 const {mine}=await start(2);
 assert.equal(mine.until,now+72*3600000);
 assert.ok(mine.ticket);
 assert.equal((await call(1)).clients[0].label,'Тест');
 assert.equal((await call(3)).mine,undefined);
 await assert.rejects(start(2),VPNError);
 await assert.rejects(call(2,'cancel',mine),VPNError);
 await assert.rejects(call(2,'extend',mine),VPNError);
 const renewed=(await call(2,'renew',mine)).mine;
 assert.ok(renewed.renewal);
 assert.equal(renewed.until,mine.until);
 await assert.rejects(call(1,'extend',{...renewed,days:365}),VPNError);
 const plus=(await call(1,'extend',{...renewed,days:7})).clients[0];
 assert.equal(plus.until,now+10*86400000);
 assert.equal(plus.renewal,false);
 await call(1,'stop',plus);
 await assert.rejects(start(2),VPNError);
 await start(3);
 now+=3*86400000;await report();
 await assert.rejects(start(3),VPNError);
 assert.equal((await call(3)).mine.ticket,undefined);
 await start(4);
 const last=(await call(3)).mine;
 await call(1,'extend',{...last,days:90});
 assert.equal((await call(3)).mine.until,now+90*86400000);
 const rows=Object.values([...records.values()][0].profile.rows).filter(r=>r.until>now);
 assert.equal(new Set(rows.map(r=>r.ip)).size,2);
});
test('three independent profiles, device removal, owner lifetime and opt-in reminders',async()=>{
 const {vpnReminders}=await import('../lib/gforce.mjs');
 const token='mock',records=new Map(),pin='7'.repeat(32),sent=[];
 let now=Date.now();
 const db={read:async p=>structuredClone(records.get(p)),write:async(p,profile,etag)=>{
  assert.equal(records.get(p)?.etag,etag);records.set(p,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={})=>vpnAction({token,id,owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},now,secret:'Bearer '+pin});
 const report=()=>call(undefined,null,{action:'vpn_node',ip:'192.0.2.1',pub:Buffer.alloc(32,7).toString('base64'),stats:[]});
 const check=()=>vpnReminders(token,db,async(t,m,b)=>sent.push(b),now);
 await call(1,'pair',{pin});await report();
 const initial=(await call(2,'start',{consent:true})).mine;
 await assert.rejects(call(2,'lifetime',initial),VPNError);
 for(let slot=0;slot<3;slot++){
  const {ticket}=(await call(2)).mine.devices[slot];
  const data=await call(undefined,null,{action:'vpn_claim',ticket,key:Buffer.alloc(32,slot+1).toString('base64')});
  assert.equal(data.slot,slot);
 }
 const all=(await report()).devices;
 assert.equal(new Set(all.map(d=>d.ip)).size,3);
 const mine=(await call(2)).mine;
 await assert.rejects(call(3,'remove_device',{slot:1,rev:mine.rev}),VPNError);
 const less=(await call(2,'remove_device',{slot:1,rev:mine.rev})).mine;
 assert.deepEqual((await report()).devices,[all[0],all[2]]);
 await call(2,'notify',{enabled:true,rev:less.rev,chat:999});
 await call(3,'start',{consent:true});
 await check();assert.equal(sent.length,0);
 now+=48*3600000;await check();await check();
 assert.deepEqual(sent.map(x=>x.chat_id),[2]);
 now+=24*3600000;await check();await check();
 assert.deepEqual(sent.map(x=>x.chat_id),[2,2]);
 await report();await call(1,'lifetime',(await call(2)).mine);
 assert.ok((await call(2)).mine.lifetime);
 now+=366*86400000;assert.equal((await report()).devices.length,2);
 await call(1,'stop',(await call(2)).mine);
 assert.equal((await report()).devices.length,0);
 await check();assert.equal(sent.length,2);
});
test('first device link starts and binds a trial atomically, once and only while enabled',async()=>{
 const token='mock',records=new Map(),pin='7'.repeat(32);
 let now=Date.now();
 const db={read:async p=>structuredClone(records.get(p)),write:async(p,profile,etag)=>{
  if(records.get(p)?.etag!==etag)throw Error('conflict');
  records.set(p,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={})=>vpnAction({token,id,name:'Sample',owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},now,secret:'Bearer '+pin});
 const report=()=>call(undefined,null,{action:'vpn_node',ip:'192.0.2.1',pub:Buffer.alloc(32,7).toString('base64'),stats:[]});
 const claim=(ticket,n=1,consent=true)=>call(undefined,null,{action:'vpn_claim',ticket,consent,key:Buffer.alloc(32,n).toString('base64')});
 const pair=await call(1,'pair',{pin});
 assert.equal((await call(2)).firstTicket,undefined);
 await report();
 assert.equal((await call(1)).firstTicket,undefined);
 assert.equal((await call(null)).firstTicket,undefined);
 const first=(await call(2)).firstTicket;
 assert.ok(first.startsWith('first.'));
 assert.equal((await call(2)).mine,undefined);
 await assert.rejects(claim(first,1,false),VPNError);
 await assert.rejects(claim(first,0),VPNError);
 await assert.rejects(claim(first+'a'),VPNError);
 now+=301000;await report();
 await assert.rejects(claim(first),VPNError);
 const a=(await call(2)).firstTicket,b=(await call(2)).firstTicket;
 await call(1,'auto',{rev:pair.rev,enabled:false});
 await assert.rejects(claim(a),VPNError);
 await call(1,'auto',{rev:pair.rev,enabled:true});
 assert.deepEqual((await report()).devices,[]);
 const result=await Promise.allSettled([claim(a),claim(b,2)]);
 assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
 const active=await call(2);
 assert.equal(active.firstTicket,undefined);
 assert.equal(active.mine.until,now+72*3600000);
 assert.equal(active.mine.configured,true);
 assert.equal((await call(1)).clients[0].label,'Sample');
 await assert.rejects(claim(a,3),VPNError);
 assert.equal((await report()).devices.length,1);
 await call(1,'stop',active.mine);
 await assert.rejects(claim(b,4),VPNError);
 assert.equal((await call(2)).firstTicket,undefined);
});
test('VPN rates remain private until published; renewal quote locked; private ledger independent of grants',async()=>{
 const token='mock',records=new Map(),pin='1'.repeat(32);
 const now=Date.UTC(2027,0,28);
 const db={read:async p=>structuredClone(records.get(p)),write:async(p,profile,etag)=>{
  assert.equal(records.get(p)?.etag,etag);records.set(p,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={})=>vpnAction({token,id,owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},now,secret:'Bearer '+pin});
 await call(1,'pair',{pin});
 await call(undefined,null,{action:'vpn_node',ip:'192.0.2.1',pub:Buffer.alloc(32,7).toString('base64'),stats:[]});
 const a=await call(2,'start',{consent:true});
 assert.equal(a.draft,undefined);assert.equal(a.rates,undefined);
 const input={prices:[199,499,899,1499],rent:1380,rev:'initial'};
 for(const op of ['ledger','record','void','publish_rates','hide_rates','save_rates','grant_plan'])await assert.rejects(call(2,op,input),VPNError);
 const draft=(await call(1,'save_rates',input)).draft;
 assert.equal((await call(2)).rates,undefined);
 await assert.rejects(call(1,'publish_rates',input),VPNError);
 const pub=await call(1,'publish_rates',draft);
 const rateRev=pub.rates.rev;
 assert.equal((await call(2)).rates.rent,undefined);
 await assert.rejects(call(2,'renew',{rev:a.mine.rev,rateRev:'bad',months:1}),VPNError);
 const ask=await call(2,'renew',{rev:a.mine.rev,rateRev,months:1,price:1});
 assert.equal(ask.mine.order.price,199);
 assert.equal(ask.mine.until,a.mine.until);
 await call(1,'hide_rates',{rev:pub.draft.rev});
 assert.equal((await call(2)).rates,undefined);
 const approval=await call(1,'grant_plan',ask.mine);
 assert.equal(approval.clients[0].until,Date.UTC(2027,1,28));
 assert.equal(approval.clients[0].order,undefined);
 await assert.rejects(call(1,'grant_plan',ask.mine),VPNError);
 const book=await call(1,'ledger');assert.deepEqual(book.entries,[]);
 const item={rev:book.rev,kind:'income',amount:199,memo:'Test'};
 await assert.rejects(call(1,'record',{...item,amount:-1}),VPNError);
 const posted=await call(1,'record',item);
 await assert.rejects(call(1,'record',item),VPNError);
 const updated=await call(1,'void',{rev:posted.rev,entry:posted.entries[0].id});
 assert.ok(updated.entries[0].voided);
 assert.equal((await call(2)).mine.until,Date.UTC(2027,1,28));
});

test('Sber manual confirmation: owner only, one receipt and one extension, corrections never revoke access',async()=>{
 const token='mock',records=new Map(),pin='1'.repeat(32),now=Date.UTC(2027,0,28);
 const db={read:async p=>structuredClone(records.get(p)),write:async(p,profile,etag)=>{
  assert.equal(records.get(p)?.etag,etag);records.set(p,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={})=>vpnAction({token,id,owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},now,secret:'Bearer '+pin});
 await call(1,'pair',{pin});
 await call(undefined,null,{action:'vpn_node',ip:'192.0.2.1',pub:Buffer.alloc(32,7).toString('base64'),stats:[]});
 const {mine}=await call(2,'start',{consent:true});
 const plan=await call(1,'publish_rates',{prices:[199,499,899,1499],rent:1380,rev:'initial'});
 const ask=await call(2,'renew',{rev:mine.rev,months:1,rateRev:plan.rates.rev});
 const pay={code:mine.code,rev:ask.mine.rev,verified:true,months:1,amount:199};
 await assert.rejects(call(2,'sber_confirm',pay),VPNError);
 for(const patch of [{verified:false},{amount:1},{months:3},{months:-1}])await assert.rejects(call(1,'sber_confirm',{...pay,...patch}),VPNError);
 const result=await call(1,'sber_confirm',pay);
 assert.equal(result.clients[0].until,Date.UTC(2027,1,28));
 await assert.rejects(call(1,'sber_confirm',pay),VPNError);
 const book=await call(1,'ledger');assert.equal(book.entries.length,1);assert.equal(book.entries[0].amount,199);
 const other=await call(1,'record',{rev:book.rev,kind:'expense',amount:20,memo:'Test'});
 assert.equal(other.entries.length,2);
 const corrected=await call(1,'void',{rev:other.rev,entry:book.entries[0].id});
 assert.ok(corrected.entries.find(e=>e.transfer).voided);
 const client=(await call(2)).mine;
 assert.equal(client.lastTransfer,undefined);assert.equal(client.until,Date.UTC(2027,1,28));
});

test('owner deletion removes only the selected VPN client, invalidates links and preserves receipts',async()=>{
 const token='delete-test',records=new Map(),pin='7'.repeat(32),now=Date.now();
 const db={read:async p=>structuredClone(records.get(p)),write:async(p,profile,etag)=>{
  assert.equal(records.get(p)?.etag,etag);
  records.set(p,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={})=>vpnAction({token,id,name:'Sample',owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},now,secret:'Bearer '+pin});
 const report=()=>call(undefined,null,{action:'vpn_node',ip:'192.0.2.1',pub:Buffer.alloc(32,7).toString('base64'),stats:[],personal:{rx:15,tx:20,seen:now}});
 const claim=(ticket,n)=>call(undefined,null,{action:'vpn_claim',ticket,consent:true,key:Buffer.alloc(32,n).toString('base64')});
 await call(1,'pair',{pin});await report();
 const first=(await call(2)).firstTicket;await claim(first,1);
 await claim((await call(2)).mine.devices[1].ticket,2);
 await claim((await call(3)).firstTicket,3);
 let mine=(await call(2)).mine;
 await call(1,'sber_confirm',{...mine,verified:true,months:1,amount:199});
 mine=(await call(2)).mine;
 const activeTicket=mine.devices[2].ticket;
 const book=await call(1,'ledger');
 assert.equal(book.entries.length,1);
 await assert.rejects(call(3,'delete_client',mine),VPNError);
 await assert.rejects(call(1,'delete_client',{...mine,rev:'stale'}),VPNError);
 assert.equal((await report()).devices.length,3);
 const removed=await call(1,'delete_client',mine);
 assert.equal(removed.clients.length,1);
 assert.equal(removed.personal.rx,15);
 assert.equal((await report()).devices.length,1);
 assert.equal((await report()).devices[0].key,Buffer.alloc(32,3).toString('base64'));
 assert.deepEqual((await call(1,'ledger')).entries,book.entries);
 const view=await call(2);
 assert.equal(view.removed,true);assert.equal(view.allowed,false);
 assert.equal(view.mine,undefined);assert.equal(view.firstTicket,undefined);
 await assert.rejects(claim(first,4),VPNError);
 await assert.rejects(claim(activeTicket,4),VPNError);
 await assert.rejects(call(2,'start',{consent:true}),VPNError);
 await assert.rejects(call(2,'request',{consent:true}),VPNError);
 // Deleted client may request restoration, but cannot approve or self-start.
 assert.equal(view.removedCode,mine.code);
 const archived=removed.deletedClients[0];
 assert.equal(archived.code,mine.code);
 assert.equal(archived.label,'');
 assert.equal((await call(3)).deletedClients,undefined);
 await assert.rejects(call(2,'request_restore'),VPNError);
 await assert.rejects(call(3,'request_restore',{consent:true,code:mine.code}),VPNError);
 let pending=await call(2,'request_restore',{consent:true});
 assert.equal(pending.restorePending,true);
 assert.equal(pending.allowed,false);
 assert.equal(pending.firstTicket,undefined);
 await assert.rejects(call(2,'request_restore',{consent:true}),VPNError);
 await assert.rejects(call(2,'start',{consent:true}),VPNError);
 await assert.rejects(call(2,'restore_client',{code:mine.code,rev:pending.restoreRev,days:30}),VPNError);
 await assert.rejects(call(1,'restore_client',{...archived,days:30}),VPNError);
 assert.equal((await report()).devices.length,1);
 await call(2,'cancel_restore',{rev:pending.restoreRev});
 pending=await call(2,'request_restore',{consent:true});
 let request=(await call(1)).deletedClients[0];
 assert.equal(request.label,'Sample');
 await call(1,'reject_restore',request);
 assert.equal((await call(2)).restorePending,false);
 pending=await call(2,'request_restore',{consent:true});
 request=(await call(1)).deletedClients[0];
 await assert.rejects(call(1,'restore_client',{...request,days:3}),VPNError);
 const approved=await call(1,'restore_client',{...request,days:30});
 assert.equal(approved.deletedClients.length,0);
 const renewed=await call(2);
 assert.equal(renewed.removed,false);
 assert.equal(renewed.allowed,true);
 assert.equal(renewed.mine.until,now+30*86400000);
 assert.equal(renewed.mine.configured,false);
 assert.equal(renewed.firstTicket,undefined);
 assert.ok(renewed.mine.ticket);
 await assert.rejects(claim(first,4),VPNError);
 await assert.rejects(claim(activeTicket,4),VPNError);
 await assert.rejects(call(1,'restore_client',{...request,days:30}),VPNError);
 await claim(renewed.mine.ticket,4);
 assert.deepEqual((await report()).devices.map(d=>d.key).sort(),[Buffer.alloc(32,3).toString('base64'),Buffer.alloc(32,4).toString('base64')].sort());
 assert.deepEqual((await call(1,'ledger')).entries,book.entries);
 // Direct director restoration is available even without a client request.
 const newMine=(await call(2)).mine;
 const removedAgain=await call(1,'delete_client',newMine);
 await call(1,'restore_client',{...removedAgain.deletedClients[0],days:7});
 assert.equal((await call(2)).mine.until,now+7*86400000);
 assert.equal((await report()).devices.length,1);
 // An active paid Telegram subscription must never be deleted.
 const {registry}=await import('../lib/gforce.mjs');
 const path=registry(token)+'.json', saved=records.get(path);
 const other=(await call(3)).mine;
 saved.profile.rows[other.code].sub={end:now+86400000,price:100};
 await assert.rejects(call(1,'delete_client',other),VPNError);
 assert.equal((await report()).devices.length,1);
});


test('regional nodes use separate credentials and peer lists; legacy Netherlands profiles remain valid',async()=>{
 const records=new Map(),token='regional-test',now=Date.now(),pins={nl:'a'.repeat(32),jp:'b'.repeat(32)};
 const key=n=>Buffer.alloc(32,n).toString('base64');
 const db={read:async p=>structuredClone(records.get(p)),write:async(p,profile,etag)=>{
  assert.equal(records.get(p)?.etag,etag);records.set(p,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={},secret)=>vpnAction({token,id,owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},secret,now});
 const report=(region,stats=[])=>call(null,null,{action:'vpn_node',ip:region==='nl'?'192.0.2.1':'192.0.2.2',pub:key(region==='nl'?1:2),stats},'Bearer '+pins[region]);
 await call(1,'pair',{pin:pins.nl});await report('nl');
 await assert.rejects(call(2,'pair_region',{region:'jp',pin:pins.jp}),VPNError);
 await assert.rejects(call(1,'pair_region',{region:'jp',pin:pins.nl}),VPNError);
 await call(1,'pair_region',{region:'jp',pin:pins.jp});
 assert.equal((await call(2)).regions.find(r=>r.region==='jp').online,false);
 let trial=await call(2);
 await assert.rejects(call(null,null,{action:'vpn_claim',ticket:trial.firstTicket,consent:true,key:key(3),region:'jp'}),VPNError);
 await report('jp');
 trial=await call(2);
 const jp=await call(null,null,{action:'vpn_claim',ticket:trial.firstTicket,consent:true,key:key(3),region:'jp'});
 assert.equal(jp.endpoint,'192.0.2.2:51821');assert.equal(jp.region,'jp');
 assert.equal((await report('nl')).devices.length,0);
 assert.equal((await report('jp')).devices[0].key,key(3));
 const mine=(await call(2)).mine;
 const nl=await call(null,null,{action:'vpn_claim',ticket:mine.devices[1].ticket,key:key(4)});
 assert.equal(nl.endpoint,'192.0.2.1:51821');
 assert.equal((await report('nl')).devices[0].key,key(4));
 assert.equal((await report('jp')).devices[0].key,key(3));
 await report('jp',[{ip:2,key:key(3),rx:3,tx:4,seen:now}]);
 assert.equal((await call(2)).mine.devices[0].stats.rx,3);
 assert.equal((await call(2)).mine.devices[1].stats,null);
 await assert.rejects(call(2,'probe',{region:'jp',probe:'https://vpn.example.com/gforce-ping'}),VPNError);
 await assert.rejects(call(1,'probe',{region:'jp',probe:'http://vpn.example.com/gforce-ping'}),VPNError);
 await call(1,'probe',{region:'jp',probe:'https://vpn.example.com/gforce-ping'});
 assert.equal((await call(2)).regions.find(r=>r.region==='jp').probe,'https://vpn.example.com/gforce-ping');
 assert.ok(!(await call(2)).regions.some(r=>'hash' in r||'rev' in r));
 const r=(await call(2)).mine;await call(2,'remove_device',{slot:0,rev:r.rev});
 assert.equal((await report('jp')).devices.length,0);
 assert.equal((await report('nl')).devices.length,1);
});

test('QR-first profile opens QR locally without automatically downloading its private key',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const {webcrypto}=await import('node:crypto');
 const elements={save:{click(){this.clicked=true}},title:{},steps:{},status:{},region:{},'qr-toggle':{},'qr-area':{hidden:true},qr:{getContext(){return {fillRect(){}}}},'platform-step':{}};
 const w={};let encoded,request,handler;
 w.GForceQR=class{addData(s){encoded=s}make(){}getModuleCount(){return 21}isDark(){return false}};
 w.top=w.self=w;
 await runInNewContext(readFileSync(new URL('../public/app/wireguard.js',import.meta.url),'utf8'),{
  document:{getElementById:k=>elements[k],addEventListener:(name,fn)=>{handler=fn},hidden:false},
  window:w,location:{hash:'#test-ticket',search:'?region=jp&method=qr',pathname:'/app/wireguard.html'},URLSearchParams,
  history:{replaceState(){}},navigator:{userAgent:'Android'},crypto:webcrypto,Blob,
  URL:{createObjectURL:()=>'blob:local'},atob,btoa,
  fetch:async(url,opts)=>{request=JSON.parse(opts.body);return {ok:true,json:async()=>({slot:0,region:'jp',ip:'10.78.0.2/32',pub:Buffer.alloc(32,7).toString('base64'),endpoint:'192.0.2.2:51821'})}}
 });
 assert.equal(request.region,'jp');
 assert.equal(elements.save.clicked,undefined);
 assert.equal(elements['qr-area'].hidden,false);
 assert.match(encoded,/PrivateKey = /);
 assert.match(encoded,/Endpoint = 192\.0\.2\.2:51821/);
 assert.ok(!JSON.stringify(request).includes(encoded.match(/PrivateKey = (.+)/)[1]));
 elements['qr-toggle'].onclick();
 assert.equal(elements['qr-area'].hidden,true);
 assert.equal(elements.qr.width,0);
 assert.equal(typeof handler,'function');
});

test('Japan file is saved only on user action and share/QR retry use the same local key',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const {webcrypto}=await import('node:crypto');
 const {File}=await import('node:buffer');
 const elements={save:{click(){this.clicked=true}},title:{},steps:{},status:{},region:{},'qr-toggle':{},'share-file':{hidden:true},'qr-area':{hidden:true},'qr-save':{hidden:true,removeAttribute(k){delete this[k]}},qr:{getContext(){return {fillRect(){}}},toDataURL(){return 'data:image/png;base64,cXI='}},'platform-step':{}};
 const w={};let requestCount=0,encoded,blob,shared;
 w.GForceQR=class{addData(s){encoded=s}make(){}getModuleCount(){return 21}isDark(){return false}};
 w.top=w.self=w;
 await runInNewContext(readFileSync(new URL('../public/app/wireguard.js',import.meta.url),'utf8'),{
  document:{getElementById:k=>elements[k],addEventListener(){}},window:w,
  location:{hash:'#test-ticket',search:'?region=jp',pathname:'/app/wireguard.html'},URLSearchParams,history:{replaceState(){}},
  navigator:{userAgent:'Android',canShare:({files})=>files.length===1,share:async ({files})=>{shared=files[0]}},crypto:webcrypto,Blob,File,
  URL:{createObjectURL:b=>{blob=b;return 'blob:local'}},atob,btoa,
  fetch:async(url,opts)=>{requestCount++;const request=JSON.parse(opts.body);assert.equal(request.region,'jp');return {ok:true,json:async()=>({slot:2,region:'jp',ip:'10.78.0.4/32',pub:Buffer.alloc(32,7).toString('base64'),endpoint:'192.0.2.2:51821'})}}
 });
 assert.equal(elements.save.clicked,undefined);
 assert.equal(elements.save.hidden,false);
 assert.match(elements.save.download,/^GFJ3-[a-f0-9]{10}\.conf$/);
 assert.equal(elements['share-file'].hidden,false);
 const original=await blob.text();
 elements.save.onclick();
 await elements['share-file'].onclick();
 assert.equal(await shared.text(),original);
 elements['qr-toggle'].onclick();
 assert.equal(encoded,original);
 assert.equal(elements['qr-save'].hidden,false);
 assert.match(elements['qr-save'].download,/^GFJ3-.*-QR\.png$/);
 elements['qr-toggle'].onclick();
 assert.equal(elements['qr-save'].hidden,true);
 assert.equal(elements['qr-save'].href,undefined);
 assert.equal(requestCount,1,'retries do not replace the issued key');
});


test('latency probe defaults to the active node public IP and rejects private or unrelated IPs',async()=>{
 const records=new Map(),token='ping-fixture',now=Date.now(),pin='a'.repeat(32),pub=Buffer.alloc(32,7).toString('base64');
 const db={read:async p=>structuredClone(records.get(p)),write:async(p,profile,etag)=>{
  assert.equal(records.get(p)?.etag,etag);
  records.set(p,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={},secret)=>vpnAction({token,id,owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},secret,now});
 const report=ip=>call(null,null,{action:'vpn_node',ip,pub,stats:[]},'Bearer '+pin);
 const get=async()=> (await call(2)).regions.find(r=>r.region==='nl').probe;
 await call(1,'pair',{pin});
 for(const ip of ['10.0.0.1','127.0.0.1','192.0.2.1','100.64.0.1','169.254.1.1','198.18.0.1','224.1.1.1']){
  await report(ip);assert.equal(await get(),'');
 }
 await report('8.8.8.8'); // synthetic fixture, no outgoing network request
 assert.equal(await get(),'https://8.8.8.8/gforce-ping');
 await assert.rejects(call(1,'probe',{region:'nl',probe:'https://9.9.9.9/gforce-ping'}),VPNError);
 await assert.rejects(call(1,'probe',{region:'nl',probe:'https://127.0.0.1/gforce-ping'}),VPNError);
 await call(1,'probe',{region:'nl',probe:'https://vpn.example.com/gforce-ping'});
 assert.equal(await get(),'https://vpn.example.com/gforce-ping');
 await call(1,'probe',{region:'nl',probe:''});
 assert.equal(await get(),'https://8.8.8.8/gforce-ping');
});

test('browser displays median HTTPS round trip and handles failures without invented values',async()=>{
 const {readFileSync}=await import('node:fs');
 const {runInNewContext}=await import('node:vm');
 const source=readFileSync(new URL('../public/app/gforce.js',import.meta.url),'utf8');
 const start=source.indexOf(' const probing=new WeakMap();'),end=source.indexOf(' function regions(',start);
 assert.ok(start>=0&&end>start);
 let now=0,runs=[900,56,180,80],calls=0,fail=false;
 const measure=runInNewContext(source.slice(start,end)+'\nmeasure;',{
  WeakMap,AbortController,setTimeout,clearTimeout,performance:{now:()=>now},
  fetch:async(url,opts)=>{calls++;assert.equal(opts.credentials,'omit');assert.equal(opts.cache,'no-store');if(fail)throw Error('timeout');now+=runs.shift();return {ok:true,text:async()=>'GForce'}}
 });
 const classes=new Set(),box={isConnected:true,classList:{add:x=>classes.add(x),remove:(...xs)=>xs.forEach(x=>classes.delete(x))}};
 await measure(box,{online:true,probe:'https://vpn.example.com/gforce-ping'});
 assert.equal(calls,4);assert.equal(box.textContent,'80 мс');assert.ok(classes.has('gf-ping-fast'));
 fail=true;await measure(box,{online:true,probe:'https://vpn.example.com/gforce-ping'});
 assert.equal(box.textContent,'Нет замера');assert.equal(classes.size,0);
});

