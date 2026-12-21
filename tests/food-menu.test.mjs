import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {personalAction,personalPath} from '../lib/personal.mjs';
import {fitnessPath} from '../lib/fitness.mjs';
import {clubPath} from '../lib/club.mjs';
const token='new-tests',now=Date.parse('2026-12-19T10:00:00Z'),day='2026-12-19';
const code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
function setup(){const rows=new Map();let n=0;const db={read:async k=>structuredClone(rows.get(k)),write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})}};const m=id=>({id,until:now+86400000,manual:false,hyrox:[],recovery:[],marks:[]});rows.set(clubPath(token),{profile:{version:1,members:{[code(1)]:m(1),[code(2)]:m(2)},slots:[],notified:{}},etag:'initial'});return {db,rows,p:(id,action,b)=>personalAction(token,id,action,b,{db,now}),c:(id,action,b)=>communityAction(token,id,action,b,{db,now})}}
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('adult maintenance calculation and rounding',()=>{
 const ctx=vm.createContext({$:()=>({}),document:{querySelectorAll:()=>[]}});
 vm.runInContext(readFileSync('public/app/personal.js','utf8'),ctx);
 assert.equal(ctx.maintenanceFood('m',0,18,180,80),null);
 assert.equal(ctx.maintenanceFood('m',0,30,180,80).kcal,2730);
 const g=ctx.maintenanceFood('f',2,30,165,60);
 assert.equal(g.kcal,2320);
 assert.ok(Math.abs(g.kcal-g.protein*4-g.fat*9-g.carbs*4)<10);
});
test('menu uses server totals and only today after consent',async()=>{
 const {db,rows}=setup(),meals=[{date:'2026-12-18',description:'private'}];
 const f={version:2,expiresAt:now+86400000,profile:{},meals,foodGoals:{kcal:2000}};
 rows.set(fitnessPath(token,1),{profile:f});
 let calls=0,data;
 const ask=(changes={})=>personalAction(token,1,'food_menu',{date:day,confirm:true,shareToday:true,...changes},{db,now,auth:'test',quota:async()=>{calls++;return true},fetcher:async(url,o)=>{
  data=JSON.parse(JSON.parse(o.body).messages[1].content);
  return Response.json({choices:[{message:{content:'ok'}}]});
 }});
 await assert.rejects(ask(),{status:403});f.profile.adult='yes';
 await assert.rejects(ask({shareToday:false}),{status:403});
 await assert.rejects(ask({date:'2026-12-18'}),{status:409});
 assert.equal(calls,0);
 await ask();assert.equal(data.records,0);
 meals.push({date:day,description:'рис',nutrients:{kcal:[200,300],protein:[4,6],fat:[1,2],carbs:[40,50]}});
 await ask({goals:{kcal:1}});assert.deepEqual(data.remaining.kcal,[1700,1800]);assert.deepEqual(data.dishes,['рис']);
 meals.push({date:day,description:'суп'});await ask();assert.deepEqual(data.remaining,{});
});
