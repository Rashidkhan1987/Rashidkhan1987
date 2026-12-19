import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {Encoder,Profile} from '@garmin/fitsdk';
import {decodeFit,garminList,garminDetail,importFit,garminDelete,garminPath} from '../lib/garmin.mjs';
import {clubPath} from '../lib/club.mjs';
import handler from '../api/garmin.js';
const token='garmin-test',start=new Date('2026-12-19T08:00:00Z'),now=+start+3600000;
function fixture(type='activity'){
 const e=new Encoder(),M=Profile.MesgNum;
 e.onMesg(M.FILE_ID,{manufacturer:'development',product:1,serialNumber:123456,timeCreated:start,type});
 for(let i=0;i<10;i++)e.onMesg(M.RECORD,{timestamp:new Date(+start+i*60e3),heartRate:120+i,positionLat:100000000+i*1000,positionLong:200000000+i*1000,enhancedSpeed:3.5,cadence:80,power:150});
 e.onMesg(M.LAP,{timestamp:new Date(+start+600e3),startTime:start,totalTimerTime:600,totalElapsedTime:600,totalDistance:2200,avgHeartRate:125,maxHeartRate:129});
 e.onMesg(M.SESSION,{timestamp:new Date(+start+600e3),startTime:start,sport:'running',totalElapsedTime:600,totalTimerTime:600,totalDistance:2200,avgHeartRate:125,maxHeartRate:129,totalCalories:100,totalAscent:20});
 e.onMesg(M.ACTIVITY,{timestamp:new Date(+start+600e3),numSessions:1,totalTimerTime:600,type:'manual'});return e.close()
}
function fake(){let n=0;const rows=new Map(),db={read:async k=>rows.get(k)||null,write:async(k,profile,etag,ttl)=>{assert.equal(rows.get(k)?.etag,etag);assert.equal(ttl,90);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})},remove:async(k,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}};
 const code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
 rows.set(clubPath(token),{profile:{members:{[code(1)]:{id:1,until:now+86400000}}},etag:'club'});return {db,rows}}
test('official FIT SDK decodes workout metrics, laps, sample, GPS only opt-in; rejects tampering and non-activity FIT',()=>{
 const b=fixture(),a=decodeFit(b,{now});assert.equal(a.sport,'running');assert.equal(a.timer,600);assert.equal(a.distance,2200);assert.equal(a.avgHr,125);assert.equal(a.maxHr,129);assert.equal(a.laps.length,1);assert.equal(a.series.length,10);assert.equal(a.route.length,0);assert.equal(a.routeSaved,false);assert.equal(a.avgSpeed,3.67);assert.doesNotMatch(JSON.stringify(a),/serialNumber|123456|positionLat/);
 const route=decodeFit(b,{gps:true,now});assert.equal(route.route.length,10);assert.ok(route.route[0][0]>8);assert.equal(route.routeSaved,true);
 const corrupt=b.slice();corrupt[20]^=0xff;assert.throws(()=>decodeFit(corrupt,{now}),{status:400});assert.throws(()=>decodeFit(fixture('workout'),{now}),{status:400});assert.throws(()=>decodeFit(new Uint8Array(2*1024*1024+1),{now}),{status:400})
});
test('FIT data requires consent and membership, dedupes, private lists and complete deletion',async()=>{
 const {db,rows}=fake(),b=fixture();await assert.rejects(importFit(token,1,b,{db,now}),{status:400});await assert.rejects(importFit(token,2,b,{db,now,consent:true}),{status:403});
 const r=await importFit(token,1,b,{db,now,consent:true});assert.equal(r.activities.length,1);assert.equal((await importFit(token,1,b,{db,now,consent:true})).activities.length,1);
 assert.equal((await garminList(token,2,db)).length,0);await assert.rejects(garminDetail(token,2,r.activity.id,db),{status:404});
 assert.equal((await garminDetail(token,1,r.activity.id,db)).avgHr,125);
 assert.equal((await garminDelete(token,1,'all',db)).length,0);assert.equal(rows.has(garminPath(token,1)),false)
});
test('Garmin API rejects fake signed data for list and file upload',async()=>{
 const prev=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';
 try{
 const r=await handler.fetch(new Request('https://test.example/api/garmin',{method:'POST',body:JSON.stringify({action:'list',initData:'fake',id:99})}));assert.equal(r.status,401);
 const form=new FormData();form.set('file',new Blob([fixture()]),'example.fit');form.set('initData','fake');const f=await handler.fetch(new Request('https://test.example/api/garmin',{method:'POST',body:form}));assert.equal(f.status,401)
 }finally{if(prev===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=prev}
});
