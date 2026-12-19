import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../public/app/journal.js',import.meta.url),'utf8');
class Node{
 constructor(tag,text){this.tag=tag;this.textContent=text??'';this.children=[];this.value='';this.listeners={};this.attributes={};this.classList={toggle(){}}}
 append(...v){for(const n of v){n.parent=this;this.children.push(n)}}
 replaceChildren(...v){this.children=[];this.append(...v)}
 insertBefore(n,b){const i=this.children.indexOf(b);n.parent=this;this.children.splice(i,0,n)}
 remove(){this.parent.children.splice(this.parent.children.indexOf(this),1)}
 setAttribute(k,v){this.attributes[k]=v}
 addEventListener(k,f){this.listeners[k]=f}
 click(){this.listeners.click?.()}
}
const all=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(x=>all(x,p))];
const find=(n,t)=>all(n,v=>v.textContent===t)[0];
function setup(){
 const sent=[],root=new Node('div');
 const ctx=vm.createContext({el:(tag,text)=>new Node(tag,text),card:()=>new Node('div'),coachBusy:false,confirmCoach:(s,fn)=>fn(),mutate:(op,values)=>sent.push({op,values}),$:()=>root,nonce:()=> '12345678901234567890123456789012',dayKey:()=> '2026-12-19',Date,console});
 vm.runInContext(src,ctx);return {ctx,root,sent,run:s=>vm.runInContext(s,ctx)};
}
const days=Array.from({length:5},(_,i)=>({title:'Тренировка '+(i+1),exercises:[{name:'Упражнение '+(i+1),sets:i+1,reps:8,weight:i*10}]}));
test('weekly editor opens existing days, adds to five, removes and submits complete program at once',()=>{
 const {ctx,run,sent}=setup();ctx.client={code:'c',trainingPlan:{title:'Неделя',days:days.slice(0,3)}};
 const view=run('trainingPlanEditor(client)');assert.equal(all(view,n=>n.tag==='details').length,3);
 const add=find(view,'＋ Добавить день');add.click();add.click();add.click();assert.equal(all(view,n=>n.tag==='details').length,5);assert.equal(add.disabled,true);
 let dates=all(view,n=>n.tag==='details');
 // Remove only the fifth day, preserving already entered days and their data.
 find(dates[4],'Убрать день').click();assert.equal(all(view,n=>n.tag==='details').length,4);
 dates=all(view,n=>n.tag==='details');
 const inputs=all(dates[3],n=>n.tag==='input');inputs[0].value='День 4';inputs[1].value='Тяга';
 const form=all(view,n=>n.tag==='form')[0];form.listeners.submit({preventDefault(){}});
 assert.equal(sent[0].op,'training_plan');assert.equal(sent[0].values.days.length,4);assert.equal(sent[0].values.days[0].exercises[0].name,'Упражнение 1');assert.equal(sent[0].values.days[3].title,'День 4');
});
test('client may choose any day in any order; legacy single day opens unchanged',()=>{
 const {ctx,run}=setup();ctx.plan={title:'Неделя',days};ctx.panel=new Node('div');const started=[];ctx.capture=d=>started.push(d);
 run('startJournal=capture;renderPlanChoices(panel,plan)');find(ctx.panel,'День 5').click();find(ctx.panel,'Начать день 5').click();find(ctx.panel,'День 2').click();find(ctx.panel,'Начать день 2').click();
 assert.deepEqual(started.map(x=>x.title),['Тренировка 5','Тренировка 2']);assert.equal(started[0].exercises[0].sets,5);
 ctx.legacy=days[0];ctx.panel=new Node('div');run('renderPlanChoices(panel,legacy)');find(ctx.panel,'Начать по плану').click();assert.equal(started.at(-1).title,'Тренировка 1');
});
