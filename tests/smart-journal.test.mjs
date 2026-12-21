import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({});
vm.runInContext(readFileSync(new URL('../public/app/journal.js',import.meta.url),'utf8'),ctx);
const day=(title,weight=40)=>({title,exercises:[{name:'Жим',sets:[{reps:8,weight}]}]});
test('rotate only matching plan days',()=>{
 const plan={days:[day('А'),day('Б')]};
 assert.equal(ctx.nextStrengthDay(plan,[day('В'),day('А')]),1);
 assert.equal(ctx.nextStrengthDay(plan,[day('Б')]),0);
 assert.equal(ctx.nextStrengthDay(null,[]),0);
});
test('progress requires two comparable sessions and respects prescribed weight',()=>{
 const hint=(weights,fixed=false)=>ctx.strengthHint(weights.map(w=>day('А',w)),'жим',1,8,fixed).text;
 assert.match(hint([40,40]),/дважды/);
 assert.match(hint([40,40],true),/задан/);
 assert.match(hint([45,40]),/\+5 кг/);
 assert.doesNotMatch(hint([40]),/дважды/);
});
test('draft scoped to member, expires and cannot reopen a saved session',()=>{
 const store=new Map();
 ctx.localStorage={getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k)};
 const data=ctx.data={member:true,draftKey:'a',sessions:[]};
 vm.runInContext('journalData=data',ctx);
 const save=until=>store.set(ctx.draftKey(),JSON.stringify({id:'one',until,exercises:[]}));
 save(Date.now()+60000);
 data.draftKey='b';assert.equal(ctx.restoreStrengthDraft(),null);
 data.draftKey='a';assert.equal(ctx.restoreStrengthDraft().id,'one');
 save(1);assert.equal(ctx.restoreStrengthDraft(),null);assert.equal(store.size,0);
 save(Date.now()+60000);data.sessions=[{id:'one'}];assert.equal(ctx.restoreStrengthDraft(),null);
});

test('AI day adapts only after two comparable complete sessions, with bounded progression',()=>{
 ctx.dayKey=at=>new Date(at).toISOString().slice(0,10);
 const now=Date.parse('2026-12-21T00:00Z'),ms=86400000;
 const exercise=Object.freeze({name:'Жим',reps:8,sets:2,weight:null});
 const row=(ago,reps=8,weight=40)=>({title:'А',date:ctx.dayKey(now-ago*ms),savedAt:now-ago*ms,
  exercises:[{name:'Жим',sets:[{reps,weight},{reps,weight}]}]});
 const adapt=(rows,x=exercise,start=now-30*ms)=>ctx.progressAIExercise(x,'А',rows,start,now);
 const pair=[row(3),row(10)];
 assert.equal(adapt(pair).reps,9);
 assert.equal(adapt(pair).progressWeight,40);
 assert.equal(adapt([row(3,9),row(10,8)]).reps,9);
 assert.equal(adapt([row(3,9),row(10,9)]).reps,10);
 assert.equal(adapt([row(3,14),row(10,14)]).reps,10);
 assert.equal(adapt([row(3,20),row(10,20)],{...exercise,reps:19}).reps,20);
 assert.equal(adapt([row(3,8,0),row(10,8,0)]).progressWeight,0);
 const partial=row(3);partial.exercises[0].sets.pop();
 const varied=row(3);varied.exercises[0].sets[1].weight=45;
 for(const rows of [[],[row(3)],[partial,...pair],[varied,row(10)],[row(3,7),...pair],
   [row(3,8,42),row(10)],[row(3),row(3)], [row(0),row(7)],[row(15),row(21)],
   [row(3),row(29)],[{...row(3),title:'Б'},row(10)]]){
  assert.equal(adapt(rows),exercise);
 }
 assert.equal(adapt(pair,exercise,now-5*ms),exercise);
 const fixed={...exercise,weight:40};
 assert.equal(adapt(pair,fixed),fixed);
});
