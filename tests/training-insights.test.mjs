import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=name=>readFileSync(new URL('../public/app/'+name,import.meta.url),'utf8');
class Node{
 constructor(tag,text,cls){this.tag=tag;this.textContent=text??'';this.className=cls||'';this.children=[];this.attrs={};this.listeners={};this.value='';this.classList={toggle(){}}}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this.attrs[k]=v}
 addEventListener(k,fn){this.listeners[k]=fn}
 click(){this.listeners.click?.()}
}
function setup(){
 const ids=new Map(),$=id=>{if(!ids.has(id))ids.set(id,new Node('div'));return ids.get(id)};
 const ctx=vm.createContext({$,el:(tag,t,c)=>new Node(tag,t,c),jbutton:(t,f,c)=>{const b=new Node('button',t,c);b.listeners.click=f;return b},Date,Intl,window:{}});
 vm.runInContext(src('exercises.js'),ctx);vm.runInContext(src('training-insights.js'),ctx);
 return {ctx,run:s=>vm.runInContext(s,ctx),$:id=>$(id)};
}
const row=(date,id,exercises)=>({date,id,exercises:exercises.map(([name,weight,count])=>({name,sets:Array.from({length:count},()=>({weight,reps:8}))}))});
const json=x=>JSON.parse(JSON.stringify(x));
test('muscle load uses real catalog target groups, counts each region once per set and excludes dates outside the last week',()=>{
 const {ctx,run}=setup();
 ctx.rows=[row('2026-12-22','a',[['Присед со штангой',50,3],['Жим штанги лёжа',30,2]]),row('2026-12-28','b',[['Становая тяга',80,2],['Моё нестандартное движение',5,4],['SkiErg',0,2]]),row('2026-12-21','old',[['Жим штанги лёжа',40,9]]),row('2026-12-29','future',[['Жим штанги лёжа',90,9]])];
 const m=json(run("muscleLoadModel(rows,'2026-12-28')")),g=id=>m.groups.find(x=>x.id===id);
 assert.equal(m.sets,13);assert.equal(m.unknown,6);
 assert.equal(g('quads').sets,3);assert.equal(g('glutes').sets,5);assert.equal(g('hamstrings').sets,2);assert.equal(g('back').sets,2);assert.equal(g('chest').sets,2);
 assert.equal(g('triceps').sets,0);assert.equal(g('calves').sets,0);
 const view=run("muscleLoadView(rows,'2026-12-28')");
 const anatomy=view.children.find(n=>n.className==='ti-anatomy'),grid=view.children.find(n=>n.className==='ti-muscle-grid');
 assert.match(anatomy.innerHTML,/\/app\/images\/motion-7.webp/);
 grid.children[0].click();assert.equal(grid.children[0].attrs['aria-pressed'],'true');
 assert.equal(view.children.find(n=>n.className==='ti-muscle-detail').children[0].textContent,'Грудь · 2 подх.');
});
test('achievements derive from saved workouts, deduplicate IDs, exclude drafts/future, detect consecutive weeks and actual record improvement',()=>{
 const {ctx,run}=setup();
 ctx.rows=Array.from({length:10},(_,i)=>row('2026-12-'+String(2+i*2).padStart(2,'0'),'id'+i,[['Жим штанги лёжа',40+i,1]]));
 ctx.rows.push(row('2026-12-24','week4',[['Жим штанги лёжа',49,1]]));
 ctx.rows.push(ctx.rows[0],row('2026-12-29','future',[['Жим штанги лёжа',99,2]]),{id:'draft',date:'2026-12-28',exercises:[]});
 const items=json(run("trainingAchievementModel(rows,'2026-12-28')")),find=id=>items.find(x=>x.id===id);
 assert.equal(find('sessions-10').value,11);assert.equal(find('sessions-10').earned,true);assert.equal(find('sessions-25').earned,false);
 assert.equal(find('record').earned,true);assert.equal(find('regular').earned,true);
 assert.equal(run("trainingAchievementModel(rows,'2026-12-28',true).some(x=>x.id==='sessions-50')"),false);
 const unlocked=json(run("newlyEarnedTrainingBadges(rows.slice(0,9),rows.slice(0,10),'2026-12-28')"));
 assert.ok(unlocked.some(b=>b.label==='10 тренировок'));
 assert.equal(run("trainingAchievementModel(rows.slice(0,1),'2026-12-28').find(b=>b.id==='record').earned"),false);
});
test('share content includes only aggregate results, not personal exercise names or titles; paints real values and logo',()=>{
 const {ctx,run}=setup();
 vm.runInContext(src('workout-share.js'),ctx);
 ctx.workoutTotals=ex=>({sets:2,reps:18,volume:1080});ctx.workoutElapsedLabel=()=> '45 мин';
 ctx.completed=[{name:'PRIVATE CLIENT NAME',sets:[{weight:60,reps:10},{weight:60,reps:8}]}];
 const logs=[],gradient={addColorStop(){}};
 ctx.canvas={fillRect(){},beginPath(){},roundRect(){},fill(){},stroke(){},arc(){},moveTo(){},lineTo(){},createLinearGradient:()=>gradient,measureText:s=>({width:s.length*12}),fillText:s=>logs.push(s),drawImage:()=>logs.push('LOGO')};ctx.logo={};
 const data=json(run('workoutShareData(completed,2700)'));assert.deepEqual(data,{exercises:1,sets:2,reps:18,volume:1080,elapsed:'45 мин'});
 assert.doesNotMatch(run('workoutShareText(workoutShareData(completed,2700))'),/PRIVATE/);
 run('workoutSharePaint(canvas,workoutShareData(completed,2700),logo)');
 assert.ok(logs.includes('LOGO'));assert.ok(logs.includes('GSPORT'));assert.ok(logs.some(x=>x.replace(/\s/g,'')==='1080кг'));assert.ok(!logs.join(' ').includes('PRIVATE'));
 assert.equal(run('workoutShareData(completed,null).elapsed'),null);
});
