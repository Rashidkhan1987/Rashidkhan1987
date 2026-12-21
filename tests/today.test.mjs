import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {strengthContext,memoryAction} from '../lib/sport-memory.mjs';
import {profilePath,rememberTopic} from '../lib/memory.mjs';
import {journalPath} from '../lib/journal.mjs';
test('today deduplicates active dates and ignores other bookings',()=>{
 const ctx={dayKey:t=>new Date(t).toISOString().slice(0,10),dayms:86400000,$:()=>({})};
 vm.runInNewContext(readFileSync('public/app/today.js','utf8'),ctx);
 const now=Date.UTC(2026,8,15);
 const s=ctx.todaySummary({activity:{strength:['2026-09-15','2026-09-08'],hyrox:['2026-09-15'],planned:[{date:'2026-09-15',kind:'Бег'}]},slots:[{at:now+1},{at:now+2,mine:true}],food:{count:2,missing:1,kcal:[300,350],goal:2000}},now);
 assert.equal(s.days,1);assert.equal(s.next.at,now+2);assert.equal(s.plans[0].kind,'Бег');assert.match(s.food,/неполные/);
});
test('chat consent is separate, scoped to own journal and revocable',async()=>{
 const rows=new Map(),db={read:async k=>rows.get(k),write:async(k,profile)=>rows.set(k,{profile,etag:'1'})};
 const token='test',id=4,path=profilePath(token,id,id);
 await memoryAction(token,id,{op:'enable',confirm:true},db);
 const now=Date.UTC(2026,8,15);
 rows.set(journalPath(token,id),{profile:{version:1,sessions:[{date:'2026-09-15',title:'private',exercises:[{name:'private',sets:[{weight:20,reps:8}]}]}]}});
 const read=()=>strengthContext(token,id,rows.get(path),db,now);
 assert.equal(await read(),null);
 await assert.rejects(memoryAction(token,id,{op:'journal',enabled:true},db));
 await memoryAction(token,id,{op:'journal',enabled:true,confirm:true},db);
 await rememberTopic(path,rows.get(path),'тренировка',db);
 const summary=await read();assert.deepEqual(summary.weeksNewestFirst[0],[1,1,8,160]);assert.doesNotMatch(JSON.stringify(summary),/private/);
 await memoryAction(token,id,{op:'journal',enabled:false,confirm:true},db);assert.equal(await read(),null);
});

test('home hides generic strength start and can resume a draft',()=>{
 const nodes={},ctx={dayKey:()=> '2026-12-21',dayms:86400000,journalDraft:null,$:id=>nodes[id]??={}};
 vm.runInNewContext(readFileSync('public/app/today.js','utf8'),ctx);
 const d={slots:[],activity:{planned:[{date:'2026-12-21',kind:'Силовые'}]}};
 ctx.renderToday(d);assert.equal(nodes['today-start'].hidden,true);
 ctx.journalDraft={};ctx.renderToday(d);assert.equal(nodes['today-start'].hidden,false);
 assert.equal(nodes['today-start'].textContent,'Продолжить силовую');
 ctx.journalDraft=null;ctx.renderToday({slots:[]});assert.equal(nodes['today-start'].hidden,true);
});
