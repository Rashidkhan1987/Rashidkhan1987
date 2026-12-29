import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({data:null});
vm.runInContext(readFileSync('public/app/runner.js','utf8'),ctx);
const date=i=>new Date(Date.UTC(2026,11,29+i)).toISOString().slice(0,10);
const profile={days:3,start:date(0),goal:10,base:5,logs:[]};
const run=(i,overrides={})=>ctx.runningSession({...profile,...overrides},date(i));
test('personal cycle starts today and respects frequency and target across new year',()=>{
 for(const days of [2,3,4])for(const goal of [5,10,21.1]){
  const week=Array.from({length:7},(_,i)=>run(i,{days,goal,base:21.1}));
  assert.equal(week.filter(x=>x.stages.length).length,days);
  assert.ok(week[0].km>0);assert.equal(week.find(x=>x.long).km,goal);
  assert.ok(week.every(x=>!x.km||x.km<=goal));
 }
});
test('adaptation respects incomplete sessions, rest, recovery and recorded results',()=>{
 const log=i=>({date:date(i),km:3,target:3});
 const logs=[log(0),log(2)];
 assert.ok(run(5,{logs}).canGrow);
 assert.ok(!run(5,{logs:[log(2)]}).canGrow);
 assert.equal(run(2,{logs}).stages.length,0);
 assert.match(run(5,{logs:[log(0),{...log(2),km:1}]}).title,/Возвращение/);
 assert.match(run(7).title,/Возвращение/);
 assert.match(run(9,{logs:[log(5),log(7)]}).title,/Интервалы/);
 assert.equal(run(26,{logs:[log(21),log(23)]}).km,4);
});
test('local plan is isolated per signed dashboard key',()=>{
 ctx.refreshRun=()=>{};ctx.runIndex=-1;ctx.runDay='';
 ctx.localStorage={getItem:k=>k==='gsport:run:a'?JSON.stringify(profile):null};
 ctx.data={runKey:'a'};ctx.syncRunner();assert.ok(ctx.runnerToday(date(0)).km);
 ctx.data={runKey:'b'};ctx.syncRunner();assert.equal(ctx.runnerToday(date(0)),null);
});
test('create, save actual result, undo, delete',()=>{
 const el=(tag,text)=>({tag,text,setAttribute(){},children:[],append(...a){this.children.push(...a)},replaceChildren(){this.children=[]},addEventListener(k,f){this[k]=f}});
 const nodes={'run-options':el(),'run-log':el()},inputs=[],buttons={};
 let stored=null;
 Object.assign(ctx,{$:id=>nodes[id],el,jfield:()=>{const input={};inputs.push(input);return {input,wrap:el()}},jbutton:(label,f)=>{buttons[label]=f;return el()},journalConfirm:(_,f)=>f(),consentField:()=>({input:{checked:true},wrap:el()}),submitButton:()=>el(),dayKey:()=>date(0),localStorage:{setItem:(_,v)=>stored=JSON.parse(v),removeItem:()=>stored=null}});
 ctx.refreshRun=()=>ctx.renderRunner(date(0),ctx.runnerToday(date(0))||{});
 ctx.refreshRun();inputs[0].value='3';
 const submit=id=>nodes[id].children[0].children[1].submit({preventDefault(){}});
 submit('run-options');assert.equal(stored.base,3);
 inputs.at(-2).value='2';inputs.at(-1).value='15';submit('run-log');
 assert.equal(stored.logs[0].minutes,15);
 buttons['Отменить запись за сегодня']();assert.equal(stored.logs.length,0);
 buttons['Удалить план и результаты']();assert.equal(stored,null);
});

test('coach assignment takes priority over local plan, rest and logged result are independent',()=>{
 const c=vm.createContext({data:{runWorkouts:[{date:date(0),type:'interval',km:7.5,minutes:40,pace:'5:20',details:'Разминка\nИнтервалы'},{date:date(1),type:'rest',km:null,minutes:null,pace:'',details:''},{date:date(2),type:'easy',km:5,minutes:null,pace:'',details:'',result:{km:5,minutes:25,note:'Готово'}}]}});
 vm.runInContext(readFileSync('public/app/runner.js','utf8'),c);
 const today=c.runnerToday(date(0));assert.equal(today.assigned,true);assert.equal(today.km,7.5);assert.equal(today.stages.length,2);
 assert.match(c.runnerToday(date(1)).title,/Отдых/);assert.equal(c.runnerToday(date(1)).stages.length,0);
 assert.match(c.runnerToday(date(2)).desc,/5:00\/км/);assert.equal(c.runnerToday(date(2)).stages.length,0);
 assert.equal(c.runnerToday(date(3)),null);
});
