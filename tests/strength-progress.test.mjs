import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/app/progress.js',import.meta.url),'utf8');
function setup(){
 class Node{
  constructor(tag,text,cls){this.tag=tag;this.textContent=text??'';this.className=cls??'';this.children=[];this.dataset={};this.attrs={};this.listeners={};this.classList={toggle(){}};this.value=''}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  addEventListener(k,fn){this.listeners[k]=fn}
  setAttribute(k,v){this.attrs[k]=v}
  click(){this.listeners.click?.()}
 }
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,new Node('div'));return nodes.get(id)};
 const context=vm.createContext({$,el:(t,x,c)=>new Node(t,x,c),jbutton:(label,fn,cls)=>{const b=new Node('button',label,cls);b.addEventListener('click',fn);return b},document:{createElementNS:(_,tag)=>new Node(tag)},Date,Intl});
 vm.runInContext(source,context);
 const all=(root,p)=>[...(p(root)?[root]:[]),...root.children.flatMap(c=>all(c,p))];
 return {context,$,run:s=>vm.runInContext(s,context),all};
}
const row=(date,exercises)=>({date,exercises:exercises.map(([name,sets])=>({name,sets:sets.map(([weight,reps])=>({weight,reps}))}))});
const fixture=[
 row('2026-12-01',[['Жим',[[40,10]]]]),
 row('2026-12-24',[['жим',[[45,8],[42.5,10]]],['Планка',[[0,10]]]]),
 row('2026-12-24',[['Жим',[[50,6]]],['Тяга',[[60,8]]]]),
 row('2026-12-27',[['Жим',[[48,6]]],['Тяга',[[65,8]]]]),
 row('2026-12-29',[['Жим',[[99,8]]]])
];
test('period metrics count only saved sets, merge daily maxima and detect true improvements, including a decreasing latest weight',()=>{
 const {context,run}=setup();context.rows=fixture;
 const result=JSON.parse(run("JSON.stringify(strengthProgressModel(rows,'2026-12-28',7))"));
 assert.equal(result.first,'2026-12-22');assert.equal(result.count,3);assert.equal(result.sets,7);
 assert.equal(result.volume,2373);assert.equal(result.newRecords,2);
 const press=result.series.find(x=>x.id==='жим');assert.deepEqual(press.points,[{date:'2026-12-24',value:50},{date:'2026-12-27',value:48}]);
 assert.equal(result.records.find(x=>x.id==='жим').value,50);
 assert.equal(result.series.some(x=>x.id==='планка'),false);
 assert.equal(result.records.some(x=>x.value===99),false);
});
test('empty periods show no invented points; baseline is not counted as a new record and whole-history records remain visible',()=>{
 const {context,run}=setup();context.rows=[row('2026-01-01',[['Жим',[[35,8]]]])];
 const month=JSON.parse(run("JSON.stringify(strengthProgressModel(rows,'2026-12-28',30))"));
 assert.equal(month.count,0);assert.equal(month.volume,0);assert.equal(month.series.length,0);
 assert.equal(month.records[0].value,35);assert.equal(month.newRecords,0);
 const year=JSON.parse(run("JSON.stringify(strengthProgressModel(rows,'2026-12-28',365))"));
 assert.equal(year.count,1);assert.equal(year.newRecords,0);assert.equal(year.series[0].points.length,1);
});
test('known aliases are grouped without conflating unknown movements',()=>{
 const {context,run}=setup();context.rows=[row('2026-12-25',[['жим лёжа',[[40,10]]],['Жим штанги лёжа',[[50,8]]],['Своя тяга',[[20,10]]]])];
 context.resolveExercise=n=>/жим/i.test(n)?{id:'bench',name:'Жим штанги лёжа'}:null;
 const m=JSON.parse(run("JSON.stringify(strengthProgressModel(rows,'2026-12-28',30,strengthProgressExercise))"));
 assert.equal(m.series.length,2);assert.equal(m.series.find(x=>x.id==='catalog:bench').points[0].value,50);assert.equal(m.sets,3);
});
test('period and exercise controls update real metrics and chart; no network request from filters',()=>{
 const {context,$,run,all}=setup();context.rows=fixture;context.root=$('progress-content');
 run("renderStrengthProgress(root,rows,{today:'2026-12-28'})");
 const metric=(label)=>all(context.root,n=>n.className==='sp-metric').find(x=>x.children[0].textContent===label).children[1].textContent;
 assert.equal(metric('Тренировки'),'4');
 all(context.root,n=>n.tag==='button'&&n.textContent==='Неделя')[0].click();
 assert.equal(metric('Тренировки'),'3');assert.equal(metric('Новые рекорды'),'2');
 const pick=all(context.root,n=>n.tag==='select')[0];pick.value='custom:тяга';pick.listeners.change();
 assert.equal(all(context.root,n=>n.className==='sp-current')[0].children[1].textContent,'65 кг');
 assert.ok(all(context.root,n=>n.tag==='polyline').length>0);
});
test('progress requests only authenticated journal read and drops data when user leaves before completion',async()=>{
 const {context,$,run}=setup();context.tab='strength-progress';context.tg={initData:'signed-test'};context.data={};context.dayKey=()=> '2026-12-28';
 let resolve,body;context.appFetch=async(url,options)=>{assert.equal(url,'/api/miniapp');body=JSON.parse(options.body);return await new Promise(r=>resolve=r)};
 const request=run('loadStrengthProgress()');
 assert.deepEqual(body,{action:'journal_dashboard',initData:'signed-test'});
 run("leaveStrengthProgress();tab='profile'");
 resolve({ok:true,json:async()=>({journal:{sessions:fixture}})});
 await request;assert.equal($('progress-content').children.length,0);
});
test('progress entry is under profile, back returns to the caller, home stays unchanged',()=>{
 const html=readFileSync(new URL('../public/app/index.html',import.meta.url),'utf8');
 const home=html.match(/<section id="home"[\s\S]*?<\/section>/)[0];
 assert.doesNotMatch(home,/strength-progress|strength-trends/);
 assert.match(html,/<button id="strength-trends"[^>]*aria-controls="strength-progress"/);
 assert.match(html,/<section id="strength-progress" class="screen" hidden>/);
 const {context,run,$}=setup();const visits=[];context.selectTab=x=>visits.push(x);
 run("openStrengthProgress('journal')");$('progress-back').click();
 assert.deepEqual(visits,['strength-progress','journal']);
});
test('volume buckets cover the selected date range exactly and show actual dates, weights and reps',()=>{
 const {context,run}=setup();context.rows=fixture;
 for(const days of [7,30,365]){
  const m=JSON.parse(run(`JSON.stringify(strengthProgressModel(rows,'2026-12-28',${days}))`));
  assert.equal(m.activity[0].first,m.first);
  assert.equal(m.activity.at(-1).last,m.today);
  assert.equal(m.activity.reduce((sum,b)=>sum+b.count,0),m.count);
  assert.equal(m.activity.reduce((sum,b)=>sum+b.sets,0),m.sets);
  assert.equal(m.activity.reduce((sum,b)=>sum+b.volume,0),m.volume);
  for(let i=1;i<m.activity.length;i++)assert.equal(Date.parse(m.activity[i].first)-Date.parse(m.activity[i-1].last),86400000);
 }
 const week=JSON.parse(run("JSON.stringify(strengthProgressModel(rows,'2026-12-28',7))"));
 assert.equal(week.activity.find(b=>b.first==='2026-12-24').volume,1565);
 assert.equal(week.activity.find(b=>b.first==='2026-12-28').volume,0);
});
test('volume chart responds to tapped columns and never gives zero volume a fabricated height',()=>{
 const {context,$,run,all}=setup();context.rows=fixture;context.root=$('progress-content');
 run("renderStrengthProgress(root,rows,{today:'2026-12-28'})");
 all(context.root,n=>n.tag==='button'&&n.textContent==='Неделя')[0].click();
 const bars=all(context.root,n=>n.className==='sp-volume-track');
 assert.equal(bars.length,7);
 bars[2].click();
 assert.equal(bars[2].attrs['aria-pressed'],'true');
 const detail=all(context.root,n=>n.className==='sp-volume-detail')[0];
 assert.match(detail.children[0].textContent,/24.12 · 2 трен. · 5 подх./);
 assert.equal(detail.children[1].textContent.replace(/\s/g,''),'1565кг');
 bars[6].click();assert.equal(bars[6].children[0].attrs.style,'height:0%');
 assert.equal(detail.children[1].textContent,'0 кг');
});
test('bodyweight-only workouts count as activity without inventing external load',()=>{
 const {context,$,run,all}=setup();context.rows=[row('2026-12-28',[['Отжимания',[[0,12],[0,10]]]])];context.root=$('progress-content');
 run("renderStrengthProgress(root,rows,{today:'2026-12-28',coachView:true})");
 assert.equal(all(context.root,n=>n.tag==='polyline').length,0);
 assert.ok(all(context.root,n=>n.textContent==='Сохранены тренировки без внешнего отягощения.').length);
 assert.ok(all(context.root,n=>n.className==='sp-volume-fill').every(n=>n.attrs.style==='height:0%'));
});

test('strength, volume, muscle map and achievements switch in place, with lazy insights and no extra read',()=>{
 const {context,$,run,all}=setup();context.rows=fixture;context.root=$('progress-content');
 let maps=0,awards=0;context.muscleLoadView=()=>{maps++;return context.el('div','Карта')};context.trainingAchievementsView=()=>{awards++;return context.el('div','Награды')};
 run("renderStrengthProgress(root,rows,{today:'2026-12-28'})");
 const button=label=>all(context.root,n=>n.className==='sp-section'&&n.textContent===label)[0];
 const section=cls=>all(context.root,n=>n.className===cls)[0];
 assert.equal(maps,0);assert.equal(awards,0);
 assert.equal(section('sp-card sp-chart').hidden,false);assert.equal(section('sp-card sp-activity').hidden,true);
 button('Объём').click();assert.equal(section('sp-card sp-chart').hidden,true);assert.equal(section('sp-card sp-activity').hidden,false);
 button('Мышцы').click();assert.equal(maps,1);assert.equal(section('sp-load-section').hidden,false);
 button('Награды').click();assert.equal(awards,1);assert.equal(section('sp-load-section').hidden,true);
 button('Мышцы').click();assert.equal(maps,1);
 run("renderStrengthProgress(root,rows,{today:'2026-12-28',coachView:true})");
 assert.equal(button('Награды'),undefined);
});
