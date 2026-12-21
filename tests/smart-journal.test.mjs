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
