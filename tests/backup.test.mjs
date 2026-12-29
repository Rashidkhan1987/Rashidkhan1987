import {test} from 'node:test';
import assert from 'node:assert/strict';
import {businessSnapshot,sealSnapshot,openSnapshot,backupBusiness,backupPath} from '../lib/backup.mjs';
import {clubPath} from '../lib/club.mjs';
import {financePath} from '../lib/finance.mjs';
import handler from '../api/backup.js';
const key='ab'.repeat(32),token='test-token',now=new Date('2026-12-19T01:00:00Z');
test('encrypted backup excludes private diary, expired members and unrelated finance data; tampering fails',()=>{
 const snapshot=businessSnapshot({members:{a:{id:1,until:+now+10,program:'PRIVATE',recovery:['PRIVATE']},b:{id:2,until:+now-1},c:{manual:true,label:'manual',until:0}},slots:[{id:'s',at:+now+1,booked:'a'}]}, {version:1,events:[{id:'x',code:'a',date:'2026-12-19',kind:'pack',units:10,price:100,paid:100,secret:'PRIVATE'}]},now);
 assert.deepEqual(Object.keys(snapshot.members),['a','c']);assert.doesNotMatch(JSON.stringify(snapshot),/PRIVATE/);
 const sealed=sealSnapshot(snapshot,key,'2026-12-19');assert.doesNotMatch(JSON.stringify(sealed),/manual/);assert.deepEqual(openSnapshot(sealed,key),JSON.parse(JSON.stringify(snapshot)));
 assert.throws(()=>openSnapshot(sealed,'cd'.repeat(32)));assert.throws(()=>openSnapshot({...sealed,day:'2026-12-20'},key));assert.throws(()=>openSnapshot({...sealed,tag:Buffer.alloc(16).toString('base64')},key));
});
test('daily private backup saved once, round-trip verified, 30-day retention',async()=>{
 const rows=new Map([[clubPath(token),{profile:{members:{},slots:[]},etag:'c'}],[financePath(token),{profile:{version:1,events:[]},etag:'f'}]]);let writes=0;
 const db={read:async p=>rows.get(p),write:async(p,profile,etag,ttl)=>{assert.equal(ttl,30);assert.equal(etag,undefined);rows.set(p,{profile,etag:'b'});writes++}};
 assert.deepEqual(await backupBusiness(token,{db,key,now}),{status:'saved',day:'2026-12-19'});
 assert.equal((await backupBusiness(token,{db,key,now})).status,'already_saved');assert.equal(writes,1);
 assert.equal(openSnapshot(rows.get(backupPath(token,'2026-12-19')).profile,key).version,1);
});
test('backup route rejects anonymous requests',async()=>assert.equal((await handler.fetch(new Request('https://example.test/api/backup'))).status,401));

test('backup retains receipt correction fields and payment method without unrelated metadata',()=>{
 const original={id:'p',code:'a',date:'2026-12-19',kind:'payment',units:0,price:0,paid:100,method:'cash'};
 const change={id:'e',code:'a',date:'2026-12-20',kind:'receipt_change',units:0,price:0,paid:-20,target:'p',expectedVersion:'p',previousPaid:100,previousDate:'2026-12-19',previousMethod:'cash',newPaid:80,receiptDate:'2026-12-20',receiptMethod:'sbp'};
 const s=businessSnapshot({}, {version:1,events:[original,{...change,secret:'PRIVATE'}]},now);
 assert.deepEqual(s.finance.events,[original,change]);assert.doesNotMatch(JSON.stringify(s),/PRIVATE/);
});
