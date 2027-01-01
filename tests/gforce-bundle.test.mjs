import test from 'node:test';
import assert from 'node:assert/strict';
import {vpnAction,registry,VPNError} from '../lib/gforce.mjs';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('one bundled slot reaches every paired node, stays scoped and respects all subscription revocations',async()=>{
 const token='bundle-test',rows=new Map(),key=n=>Buffer.alloc(32,n).toString('base64');
 const pins={nl:'a'.repeat(32),jp:'b'.repeat(32),sg:'c'.repeat(32)},ips={nl:'80.10.10.10',jp:'167.179.66.114',sg:'45.10.10.10'};
 let now=Date.now();
 const db={read:async path=>structuredClone(rows.get(path)),write:async(path,profile,etag)=>{
  assert.equal(rows.get(path)?.etag,etag);rows.set(path,{profile:structuredClone(profile),etag:(etag||0)+1});
 }};
 const call=(id,op,args={},secret)=>vpnAction({token,id,owner:1,db,clubPath:'club',body:{action:'vpn',op,...args},secret,now});
 const report=(r,stats=[])=>call(undefined,null,{action:'vpn_node',ip:ips[r],pub:key({nl:2,jp:3,sg:4}[r]),stats},'Bearer '+pins[r]);
 const bundle=(ticket,k)=>call(undefined,null,{action:'vpn_bundle_claim',ticket,key:k,consent:true});
 const sync=cap=>call(undefined,null,{action:'vpn_bundle_sync'},'Bearer '+cap);
 const claim=(ticket,k,region='nl')=>call(undefined,null,{action:'vpn_claim',ticket,key:k,region,consent:true});
 await call(1,'pair',{pin:pins.nl});await report('nl');
 await call(1,'pair_region',{region:'jp',pin:pins.jp});await report('jp');
 const legacy=await claim((await call(3,'view')).firstTicket,key(7));
 const ticket=(await call(2,'view')).firstTicket;
 const b=await bundle(ticket,key(8));
 assert.equal(b.active,true);assert.equal(b.slot,0);assert.notEqual(b.ip,legacy.ip);
 assert.deepEqual(b.regions.map(r=>r.region),['jp','nl']);
 assert.equal((await bundle(ticket,key(8))).token,b.token); // safe retry
 await assert.rejects(bundle(ticket,key(9)),VPNError);
 assert.deepEqual((await report('nl')).devices.map(d=>d.key).sort(),[key(7),key(8)].sort());
 assert.deepEqual((await report('jp')).devices.map(d=>d.key),[key(8)]);
 const synced=await sync(b.token);assert.deepEqual(synced.regions,b.regions);assert.equal(synced.token,undefined);
 assert.equal(JSON.stringify(rows.get(registry(token)+'.json')).includes(b.token),false);
 await assert.rejects(sync(b.token.slice(0,-1)+(b.token.endsWith('a')?'b':'a')),VPNError);
 const mine=(await call(2,'view')).mine;
 assert.equal(mine.devices.filter(d=>d.configured).length,1);
 assert.equal(mine.devices[0].bundle,true);
 assert.equal(JSON.stringify(mine).includes(b.token),false);
 await call(1,'pair_region',{region:'sg',pin:pins.sg});assert.deepEqual((await report('sg')).devices.map(d=>d.key),[key(8)]);
 assert.deepEqual((await sync(b.token)).regions.map(r=>r.region),['jp','nl','sg']);
 const ip=Number(b.ip.split('.')[3].split('/')[0]);
 await report('jp',[{key:key(8),ip,rx:50,tx:10,seen:now}]);await report('nl',[{key:key(8),ip,rx:70,tx:20,seen:now}]);
 assert.deepEqual((await call(2,'view')).mine.devices[0].stats,{rx:120,tx:30,seen:now});
 const owner=await bundle((await call(1,'view')).ownerFirstTicket,key(10));assert.equal(owner.until,253402300799000);
 const before=(await call(2,'view')).mine;
 await claim(before.devices[0].ticket,key(11),'jp'); // explicit single-profile replacement
 await assert.rejects(sync(b.token),VPNError);
 assert.deepEqual((await report('nl')).devices.map(d=>d.key).sort(),[key(7),key(10)].sort());
 const second=await bundle((await call(2,'view')).mine.devices[1].ticket,key(12));
 assert.equal(second.slot,1);assert.notEqual(second.ip,b.ip);
 await call(2,'remove_device',{slot:1,rev:(await call(2,'view')).mine.rev});
 await assert.rejects(sync(second.token),VPNError);
 const final=await bundle((await call(2,'view')).mine.devices[1].ticket,key(13));
 now+=4*86400000;await report('jp');await report('nl');await report('sg');
 assert.equal((await sync(final.token)).active,false);
 assert.deepEqual((await report('jp')).devices.map(d=>d.key),[key(10)]);
 const own=(await call(1,'view')).myVPN;
 await call(1,'owner_remove',{slot:0,rev:own.rev});await assert.rejects(sync(owner.token),VPNError);
 assert.deepEqual((await report('nl')).devices,[]);
});

test('Android handoff keeps temporary grant in fragment/local memory and requires a user tap',()=>{
 const script=readFileSync(new URL('../public/app/sakhvpn-connect.js',import.meta.url),'utf8');
 const link={hidden:true},note={},ticket='first.example_ticket';
 let cleared;
 runInNewContext(script,{location:{hash:'#'+ticket,pathname:'/app/sakhvpn-connect.html'},history:{replaceState:(...args)=>{cleared=args[2]}},
  document:{getElementById:id=>id==='open-sakhvpn'?link:note},encodeURIComponent});
 assert.equal(cleared,'/app/sakhvpn-connect.html');
 assert.equal(link.hidden,false);assert.match(link.href,/package=com.gsport.sakhvpn;S.enrollment=first.example_ticket;end$/);
 const config=JSON.parse(readFileSync(new URL('../public/.well-known/assetlinks.json',import.meta.url),'utf8'));
 assert.equal(config[0].target.sha256_cert_fingerprints[0].replaceAll(':','').toLowerCase(),'133951a363f263d94019795c93ad37b8749a1d5c1e1ee95e3baa257fd0326075');
});
