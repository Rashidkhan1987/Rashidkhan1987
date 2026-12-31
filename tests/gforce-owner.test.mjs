import test from 'node:test';
import assert from 'node:assert/strict';
import {vpnAction,VPNError} from '../lib/gforce.mjs';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('owner QR is private, one-time, lifetime, independent of client trials and wgpilot',async()=>{
 const token='owner-test',records=new Map(),pin='a'.repeat(32),jpPin='b'.repeat(32);
 const key=n=>Buffer.alloc(32,n).toString('base64');
 let now=Date.now();
 const db={read:async path=>structuredClone(records.get(path)),write:async(path,profile,etag)=>{
  assert.equal(records.get(path)?.etag,etag);records.set(path,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={},secret,owner=1)=>vpnAction({token,id,owner,db,clubPath:'club',body:{action:'vpn',op,...args},secret,now});
 const report=(region='nl',owner=1)=>call(undefined,null,{action:'vpn_node',ip:region==='nl'?'192.0.2.1':'192.0.2.2',pub:key(region==='nl'?2:3),stats:[],personal:{rx:1,tx:2,seen:now}},'Bearer '+(region==='nl'?pin:jpPin),owner);
 const claim=(ticket,k,region='nl',owner=1)=>call(undefined,null,{action:'vpn_claim',ticket,key:k,region,consent:true},undefined,owner);
 await call(1,'pair',{pin});await report();
 const firstClient=(await call(2,'view')).firstTicket;
 const client=await claim(firstClient,key(7));
 const old=await call(1,'view');
 assert.ok(old.ownerFirstTicket);
 assert.ok(old.personal);
 assert.equal(old.clients.length,1);
 assert.equal((await call(2,'view')).ownerFirstTicket,undefined);
 assert.equal((await call(2,'view')).myVPN,undefined);
 await assert.rejects(claim(old.ownerFirstTicket,key(8),'nl',9),VPNError);
 // A failed regional choice must not consume the first owner ticket.
 await assert.rejects(claim(old.ownerFirstTicket,key(8),'jp'),VPNError);
 assert.ok((await call(1,'view')).ownerFirstTicket);
 await call(1,'auto',{enabled:false,rev:old.rev});
 const mine=await claim(old.ownerFirstTicket,key(8));
 assert.notEqual(mine.ip,client.ip);
 assert.equal(mine.endpoint,'192.0.2.1:51821');
 await assert.rejects(claim(old.ownerFirstTicket,key(9)),VPNError);
 const v=await call(1,'view');
 assert.equal(v.myVPN.lifetime,true);
 assert.equal(v.myVPN.devices[0].configured,true);
 assert.equal(v.clients.length,1);
 assert.equal(v.ownerFirstTicket,undefined);
 assert.equal(v.personal.rx,1);
 assert.equal((await call(2,'view')).myVPN,undefined);
 const devices=(await report()).devices;
 assert.equal(devices.length,2);
 assert.equal(devices.find(d=>d.key===key(8)).until,253402300799000);
 assert.equal(devices.filter(d=>d.key===key(7)).length,1);
 // New owner does not inherit an old owner's issued links or profile.
 assert.equal((await report('nl',9)).devices.some(d=>d.key===key(8)),false);
 await assert.rejects(claim(v.myVPN.devices[1].ticket,key(9),'nl',9),VPNError);
 await call(1,'pair_region',{region:'jp',pin:jpPin});await report('jp');
 const second=await claim((await call(1,'view')).myVPN.devices[1].ticket,key(9),'jp');
 assert.notEqual(second.ip,mine.ip);
 assert.equal(second.region,'jp');
 assert.equal((await report('nl')).devices.length,2);
 assert.equal((await report('jp')).devices.length,1);
 const current=(await call(1,'view')).myVPN;
 await assert.rejects(call(2,'owner_remove',{slot:0,rev:current.rev}),VPNError);
 await assert.rejects(call(1,'delete_client',{code:current.code,rev:current.rev}),VPNError);
 await call(1,'owner_remove',{slot:0,rev:current.rev});
 assert.deepEqual((await report('nl')).devices.map(d=>d.key),[key(7)]);
 assert.equal((await report('jp')).devices.length,1);
 assert.equal((await call(1,'view')).personal.rx,1);
});

test('owner QR button opens a new QR, chooses the online region and has same-phone file option',()=>{
 const source=readFileSync(new URL('../public/app/gforce.js',import.meta.url),'utf8');
 const start=source.indexOf(' function myVPN('),end=source.indexOf(' function admin(',start);
 assert.ok(start>=0&&end>start);
 const btns=[],opens=[];
 const render=runInNewContext('let myRegion=null;'+source.slice(start,end)+'\nmyVPN;',{
  card:()=>({classList:{add(){}}}),add:()=>({setAttribute(){}}),
  button:(parent,text,fn)=>btns.push({text,fn}),country:r=>r,Date,
  note:{},launch:(...args)=>opens.push(args),window:{confirm:()=>true}
 });
 assert.match(source,/if\(v\.admin\)\{myVPN\(v\);admin\(v\)\}/);
 render({regions:[{region:'nl',online:true},{region:'jp',online:false}],ownerFirstTicket:'test-ticket',ownerFirstExpires:Date.now()+300000,now:Date.now()});
 btns.find(b=>b.text==='Получить мой QR').fn();
 btns.find(b=>b.text==='Скачать .conf').fn();
 assert.deepEqual(opens,[['test-ticket','qr','nl'],['test-ticket','file','nl']]);
});
