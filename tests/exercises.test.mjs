import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../public/app/exercises.js',import.meta.url),'utf8');
class Element{
 constructor(tag,text){this.tag=tag;this.textContent=text||'';this.children=[];this.listeners={};this.value='';this.hidden=false;this.attrs={}}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this.attrs[k]=v}
 addEventListener(k,f){this.listeners[k]=f}
 click(){this.listeners.click?.()}
 change(){this.listeners.change?.()}
}
function setup(){
 const ids=new Map(),opened=[],tabs=[];
 const $=id=>{if(!ids.has(id))ids.set(id,new Element('div'));return ids.get(id)};
 const context=vm.createContext({$,el:(tag,text)=>new Element(tag,text),tg:{openLink:url=>opened.push(url)},selectTab:t=>tabs.push(t),window:{open:url=>opened.push(url)}});
 vm.runInContext(src,context);return {context,$,opened,tabs,run:code=>vm.runInContext(code,context)}
}
test('catalog has unique ids, real HTTPS publisher links and all eight HYROX stations',()=>{
 const {run}=setup(),items=run('exerciseCatalog');assert.equal(items.length,171);assert.equal(items.filter(x=>x.url).length,25);
 assert.equal(new Set(items.map(x=>x.id)).size,items.length);assert.equal(run("findExercises('','hyrox').length"),8);
 for(const x of items){assert.ok(x.name&&x.tip&&x.publisher&&x.equipment);if(x.url===null){assert.equal(x.publisher,'Gsport Fitness');continue}const u=new URL(x.url);assert.equal(u.protocol,'https:');assert.ok(['www.youtube.com','www.crossfit.com','www.puregym.com','barbend.com','nl.esn.com','www.esn.com','www.teamfitnesse.com'].includes(u.hostname));assert.equal(u.username,'');assert.equal(u.password,'');if(u.hostname==='www.youtube.com')assert.match(u.searchParams.get('v'),/^[\w-]{11}$/)}
});
test('case-insensitive Russian and English search, group filters and strength-only picker',()=>{
 const {run}=setup();assert.equal(run("findExercises('ЖИМ ЛЕЖА').map(x=>x.id).join(',')"),'bench,smith-bench,dbpress,chest-1,triceps-2');
 assert.equal(run("findExercises('Жим в наклоне').map(x=>x.id).join(',')"),'incline,incline-db,chest-2');
 assert.equal(run("resolveExercise('Жим в наклоне')"),null);
 assert.equal(run("resolveExercise('наклонный жим с гантелями').id"),'incline-db');
 assert.equal(run("findExercises('ski erg','hyrox')[0].id"),'ski');
 assert.equal(run("findExercises('','core',true).length"),17);
 assert.equal(run("findExercises('','hyrox',true).length"),0);
 assert.equal(run("findExercises('zzzz').length"),0);
});
test('navigation, catalog cards and selected videos use exact curated links; custom names remain possible',()=>{
 const {run,$,tabs,opened,context}=setup();
 $('exercise-hyrox').click();assert.equal(tabs.at(-1),'exercises');run('renderExerciseCatalog()');assert.equal($('exercise-list').children.length,8);assert.equal($('exercise-count').textContent,'8 из 171');
 const first=$('exercise-list').children[0];first.children[0].children[1].click();assert.equal(opened.at(-1),'https://www.youtube.com/watch?v=B0lIgT5PHc8');
 $('exercise-back').click();assert.equal(tabs.at(-1),'hyrox');
 const input=new Element('input');input.value='Своя тяга';context.testInput=input;const picker=run('exercisePicker(testInput)');const list=picker.children[3],video=picker.children[1];assert.equal(video.hidden,true);
 input.value='Жим в наклоне';input.listeners.input();assert.equal(list.children.length,3);
 list.children[1].children[0].click();assert.equal(input.value,'Жим гантелей на наклонной скамье');
 input.value='жим лежа';input.listeners.input();list.children[0].children[0].click();assert.equal(input.value,'Жим штанги лёжа');assert.equal(video.hidden,false);video.click();assert.equal(opened.at(-1),'https://www.youtube.com/watch?v=CjHIKDQ4RQo');
 input.value='Своя тяга';input.listeners.input();assert.equal(video.hidden,true);assert.equal(input.value,'Своя тяга');
});
test('HTML includes all navigation targets and loads catalog before diary; diary uses exercise picker',()=>{
 const html=readFileSync(new URL('../public/app/index.html',import.meta.url),'utf8');
 for(const id of ['exercises','exercise-search','exercise-training','exercise-hyrox','exercise-back','exercise-journal','exercise-list','exercise-filters','exercise-count'])assert.ok(html.includes('id="'+id+'"'),id);
 assert.ok(html.indexOf('/app/exercises.js')<html.indexOf('/app/journal.js'));
 assert.match(readFileSync(new URL('../public/app/journal.js',import.meta.url),'utf8'),/exercisePicker\(exercise.input\)/);
});
test('library offers weekly AI plan from strength, not from the HYROX station catalog',()=>{
 const {run,$,tabs,context}=setup();let opened=0;context.openJournalAI=()=>opened++;
 $('exercise-journal').click();run('renderExerciseCatalog()');assert.equal($('exercise-ai').hidden,false);$('exercise-ai').click();assert.equal(opened,1);
 $('exercise-hyrox').click();run('renderExerciseCatalog()');assert.equal($('exercise-ai').hidden,true);
 const diary=readFileSync(new URL('../public/app/journal.js',import.meta.url),'utf8');
 assert.doesNotMatch(diary,/Своя тренировка/);assert.match(diary,/Составить программу на неделю/);
});
test('browse by muscle group without changing the active exercise until selection',()=>{
 const {run,context}=setup(),input=new Element('input');
 input.value='Жим штанги лёжа';context.input=input;
 const [browse,,groups,list]=run('exercisePicker(input)').children;
 assert.equal(groups.hidden,true);browse.click();
 assert.equal(groups.hidden,false);
 const names=()=>list.children.map(row=>row.children[0]?.textContent);
 assert.ok(names().includes('Жим гантелей на наклонной скамье'));
 assert.ok(!names().includes('Подтягивания'));
 const back=groups.children.find(b=>b.textContent==='Спина');back.click();
 assert.equal(back.attrs['aria-pressed'],'true');assert.ok(names().includes('Подтягивания'));
 assert.equal(input.value,'Жим штанги лёжа');
 browse.click();assert.equal(groups.hidden,true);assert.equal(list.children.length,0);
});

test('saved Smith shorthand, typo and machine queries resolve to the flat press only',()=>{
 const {run,context}=setup();
 for(const q of ['Жим в Смит','Жим в Смите','жим в тренажёре смитта','Жим лежа в машине Смита','Smith machine bench press']){
  context.q=q;
  assert.equal(run("resolveExercise(q)?.id"),'smith-bench',q);
  assert.equal(run("findExercises(q,'chest',true)[0]?.id"),'smith-bench',q);
 }
 assert.equal(run("resolveExercise('жим лёжа').id"),'bench');
 assert.equal(run("resolveExercise('жим в Смите сидя')"),null);
 assert.equal(run("resolveExercise('жим в Смите в наклоне').id"),'chest-2');
});
test('strength groups include focused filters, searchable variants and unique canonical names',()=>{
 const {run}=setup();
 assert.equal(run("findExercises('','all',true).length"),162);
 assert.equal(run("Object.keys(exerciseGroups).filter(g=>findExercises('',g,true).length).length"),20);
 assert.equal(run("findExercises('','back',true).length"),36);
 assert.equal(run("exerciseCatalog.every(e=>resolveExercise(e.name)?.id===e.id)"),true);
 for(const [group,q] of [['traps','шраги'],['forearms','кисти'],['lats','гравитрон'],['midback','тяга т грифа'],['calves','носки сидя'],['biceps','молотки'],['triceps','французский'],['hamstrings','сгибание ног'],['glutes','ягодичный мост в смите'],['abs','молитва']]){
  assert.ok(run("findExercises('"+q+"','"+group+"',true).length"),q);
 }
});
test('manual picker pages through the catalog and selects a new item from the muscle menu',()=>{
 const {run,context}=setup();context.input=new Element('input');
 const [browse,,,list,menu]=run('exercisePicker(input)').children;
 browse.click();assert.equal(menu.children.length,21);
 assert.equal(list.children.length,21);list.children.at(-1).click();
 assert.ok(list.children.length>35);
 menu.value='traps';menu.change();assert.equal(list.children.length,4);
 list.children[0].children[0].click();
 assert.equal(context.input.value,'Шраги со штангой');assert.equal(menu.hidden,true);
});
test('all catalog exercises have a visible thumbnail and hold preview using matching local frames',()=>{
 const {context,run}=setup();
 let timer=null;
 const body=new Element('body');
 context.document={body,addEventListener(){}};
 context.setTimeout=fn=>{timer=fn;return 1};context.clearTimeout=()=>{timer=null};
 context.window.innerHeight=800;
 const script=readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8');
 vm.runInContext(script,context);
 const frames=new Set(),files=new Map();
 for(const item of run('exerciseCatalog')){
  context.entry=item;
  const pic=run('programView.thumbnail(entry)');
  pic.isConnected=true;pic.getClientRects=()=>[{}];
  const thumbnail=pic.children[0].innerHTML;
  assert.ok(thumbnail.includes('/app/images/motion-')&&!thumbnail.includes('motion-7.webp'),item.name);
  const event={button:0,isPrimary:true,pointerId:1,clientX:20,clientY:40};
  pic.listeners.pointerdown(event);assert.ok(timer);
  // Minimal DOM for the generated preview.
  Element.prototype.classList={add(){}};
  try{timer()}finally{delete Element.prototype.classList}
  const overlay=body.children.at(-1),stage=overlay.children[0].children[1];
  assert.equal(stage.children.length,item.id==='plank'?1:2,item.name);
  const pair=stage.children.map(x=>x.innerHTML);
  if(pair.length===2){
   assert.notEqual(pair[0],pair[1]);assert.ok(pair.includes(thumbnail));
   assert.ok(!frames.has(pair[0]),item.id);frames.add(pair[0]);
  }
  for(const svg of pair){
   const [,path,w,h]=svg.match(/href="(\/app\/images\/motion-\d+.webp)" width="(\d+)" height="(\d+)"/);
   if(!files.has(path))files.set(path,readFileSync(new URL('../public'+path,import.meta.url)));
   const bytes=files.get(path);
   assert.equal(bytes.toString('ascii',8,12),'WEBP');
   if(bytes.toString('ascii',12,16)==='VP8 '){
    assert.equal(bytes.readUInt16LE(26)&16383,+w);assert.equal(bytes.readUInt16LE(28)&16383,+h);
   }
   const [,width,height]=svg.match(/viewBox="0 0 (\d+) (\d+)"/);
   const [,x,y]=svg.match(/<image x="(-?\d+)" y="(-?\d+)"/);
   assert.ok(-x+Number(width)<=Number(w)&&-y+Number(height)<=Number(h),item.id);
  }
  overlay.remove=()=>body.children.pop();pic.listeners.pointerup(event);
  assert.equal(body.children.length,0);
 }
 assert.equal(frames.size,170);
});

test('short tap opens the existing full technique sheet without starting a workout',()=>{
 const {context,run}=setup(),body=new Element('body');
 context.document={body,addEventListener(){}};
 context.journalData={sessions:[]};
 context.jbutton=(label,fn)=>{const b=new Element('button',label);b.listeners.click=fn;return b};
 context.el=(tag,text,cls)=>Object.assign(new Element(tag,text),{className:cls,showModal(){this.open=true},close(){this.open=false;this.listeners.close?.()},remove(){const i=body.children.indexOf(this);if(i>=0)body.children.splice(i,1)}});
 vm.runInContext(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'),context);
 const pic=run("programView.thumbnail(resolveExercise('Жим штанги лёжа'))");
 pic.click();
 const dialog=body.children[0];
 assert.equal(dialog.tag,'dialog');assert.equal(dialog.open,true);
 assert.equal(dialog.attrs['aria-label'],'Жим штанги лёжа');
 assert.ok(dialog.children[2].children.some(n=>n.className==='pv-figure'&&n.innerHTML.includes('/app/images/motion-2.webp')));
 dialog.children.at(-1).click();assert.equal(body.children.length,0);
});

test('compact filters cover every subgroup and favorites/recent stay private to the authenticated account',()=>{
 const {context,run,$}=setup();const storage=new Map();
 context.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 context.data={runKey:'coach-a'};
 run('renderExerciseCatalog()');
 const filters=$('exercise-filters'),main=filters.children[1];
 assert.deepEqual(main.children.map(x=>x.textContent),['Все','Грудь','Спина','Плечи','Руки','Ноги и ягодицы','Корпус','HYROX']);
 main.children.find(b=>b.textContent==='Спина').click();
 assert.deepEqual(filters.children[2].children.map(x=>x.value),['back','lats','midback','traps','lowerback']);
 filters.children[2].value='traps';filters.children[2].change();
 assert.equal($('exercise-count').textContent,'4 из 171');
 const first=$('exercise-list').children[0].children[0],star=first.children.at(-1);
 star.click();assert.equal(star.textContent,'★');
 const id=run('exercisePreferences().favorites[0]');
 assert.equal(id,'traps-1');
 run('rememberExercise(exerciseCatalog.find(e=>e.id==="traps-1"))');
 assert.equal(run('filteredExercises("","all","recent")[0].id'),id);
 context.data={runKey:'client-b'};
 assert.equal(run('filteredExercises("","all","favorites").length'),0);
 assert.equal(run('filteredExercises("","all","recent").length'),0);
 context.data={runKey:'coach-a'};
 assert.equal(run('filteredExercises("","all","favorites")[0].id'),id);
 assert.equal(storage.size,1);
});
test('batch picker keeps selections across groups, excludes existing exercises, and applies once only after approval',()=>{
 const {context,run}=setup(),body=new Element('body'),applied=[];
 context.data={runKey:'account'};
 context.localStorage={getItem:()=>null,setItem(){}};
 context.document={body};context.el=(tag,t,cls)=>Object.assign(new Element(tag,t),{className:cls,showModal(){this.open=true},close(){this.open=false;this.listeners.close?.()},remove(){const i=body.children.indexOf(this);if(i>=0)body.children.splice(i,1)}});
 context.approve=items=>applied.push(items.map(e=>e.id));
 let dlg=run("openExerciseSelection({limit:2,exclude:['bench'],onApply:approve})");
 const [,search,filters,list,footer]=dlg.children;
 search.value='жим лежа';search.listeners.input();
 assert.ok(!list.children.some(r=>r.children[0]?.textContent==='Жим штанги лёжа'));
 list.children[0].children[0].click();
 search.value='подтягивания';search.listeners.input();list.children[0].children[0].click();
 assert.equal(footer.children[1].textContent,'Добавить · 2');
 list.children[1].children[0].click();assert.equal(footer.children[1].textContent,'Добавить · 2');
 assert.equal(applied.length,0);
 dlg.children[0].children[1].click();assert.equal(applied.length,0);assert.equal(body.children.length,0);
 dlg=run("openExerciseSelection({limit:2,onApply:approve})");
 dlg.children[3].children[0].children[0].click();dlg.children[3].children[1].children[0].click();
 dlg.children[4].children[1].click();
 assert.equal(applied.length,1);assert.equal(applied[0].length,2);assert.equal(body.children.length,0);
 assert.equal(run('exercisePreferences().recent.length'),2);
});

test('equipment filters combine with muscles and search, keep full catalog and do not recreate filter controls while typing',()=>{
 const {run,$}=setup();
 assert.equal(run("filteredExercises('','all','catalog',false,'all').length"),171);
 assert.ok(run("filteredExercises('жим','chest','catalog',true,'dumbbell').every(e=>e.equipment.toLowerCase().includes('гантел'))"));
 assert.equal(run("exerciseEquipmentMatches(resolveExercise('Жим лёжа в Смите'),'barbell')"),false);
 assert.equal(run("exerciseEquipmentMatches(resolveExercise('Жим лёжа в Смите'),'machine')"),true);
 assert.equal(run("exerciseEquipmentMatches(resolveExercise('Фермерская прогулка'),'dumbbell')"),true);
 assert.equal(run("exerciseEquipmentMatches(resolveExercise('Фермерская прогулка'),'kettlebell')"),true);
 assert.equal(run("exerciseCatalog.every(e=>exerciseEquipmentGroups.some(([id])=>id!=='all'&&exerciseEquipmentMatches(e,id)))"),true);
 run('renderExerciseCatalog()');
 const filters=$('exercise-filters'),equipment=filters.children.at(-1);
 equipment.value='dumbbell';equipment.change();
 const preserved=filters.children.at(-1);
 $('exercise-search').value='жим';$('exercise-search').listeners.input();
 assert.equal(filters.children.at(-1),preserved);
 assert.equal(preserved.value,'dumbbell');
 assert.ok($('exercise-list').children.length>0);
});

test('lazy catalog thumbnails preserve the exact frame when it comes into view',()=>{
 const {context,run}=setup();
 let callback,observed,unobserved=false;
 context.window.IntersectionObserver=class{
  constructor(fn){callback=fn}
  observe(target){observed=target}
  unobserve(target){if(target===observed)unobserved=true}
 };
 context.el=(tag,text,cls)=>Object.assign(new Element(tag,text),{className:cls,classList:{add(){},remove(){}}});
 context.document={addEventListener(){}};
 vm.runInContext(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'),context);
 const eager=run("programView.thumbnail(resolveExercise('Жим штанги лёжа'))");
 const lazy=run("programView.thumbnail(resolveExercise('Жим штанги лёжа'),true)");
 assert.equal(lazy.children.length,0);
 lazy.isConnected=true;callback([{target:lazy,isIntersecting:true}]);
 assert.equal(lazy.children[0].innerHTML,eager.children[0].innerHTML);
 assert.equal(unobserved,true);
});

test('all five exercise images survive a detached batch render; only remove observation after rendering each',()=>{
 const {context,run}=setup(),observed=new Set();let deliver;
 context.window.IntersectionObserver=class{
  constructor(fn){deliver=fn}
  observe(t){observed.add(t)}
  unobserve(t){observed.delete(t)}
 };
 context.el=(tag,text,cls)=>Object.assign(new Element(tag,text),{className:cls,isConnected:false,classList:{add(){},remove(){}}});
 context.document={addEventListener(){}};
 vm.runInContext(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'),context);
 const names=['Отжимания от пола','Присед со штангой','Тяга верхнего блока','Разгибание рук на блоке','Сгибание рук с гантелями'];
 const pics=names.map(n=>run('programView.thumbnail(resolveExercise('+JSON.stringify(n)+'),true)'));
 // All five were created while detached, exactly as in the user's plan.
 assert.equal(observed.size,5);
 for(const pic of pics)pic.isConnected=true;
 deliver(pics.map(target=>({target,isIntersecting:true})));
 assert.equal(observed.size,0);
 for(const pic of pics)assert.match(pic.children[0].innerHTML,/motion-\d+\.webp/);
 // Workout cards explicitly bypass asynchronous visibility detection.
 const program=readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8');
 assert.match(program,/if\(e\)\{\s*mountPicture\(picture,e,false\);/);
 assert.match(program,/box\.ensurePicture=\(\)=>\{if\(picture\.gsCompactPicture[^}]+mountPicture\(picture,e,false,false\)/);
});
test('visible lazy thumbnail has a fallback when WebView never delivers an intersection event; offscreen image stays deferred',()=>{
 const {context,run}=setup(),timers=[],observed=new Set();
 context.setTimeout=fn=>{timers.push(fn);return timers.length};
 context.window.innerHeight=800;context.window.innerWidth=390;
 context.window.IntersectionObserver=class{observe(t){observed.add(t)}unobserve(t){observed.delete(t)}};
 context.document={addEventListener(){}};
 context.el=(tag,text,cls)=>Object.assign(new Element(tag,text),{className:cls,isConnected:true,classList:{add(){},remove(){}}});
 vm.runInContext(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'),context);
 const first=run("programView.thumbnail(resolveExercise('Жим штанги лёжа'),true)");
 const second=run("programView.thumbnail(resolveExercise('Присед со штангой'),true)");
 first.getBoundingClientRect=()=>({width:58,height:58,top:100,bottom:158,left:10,right:68});
 second.getBoundingClientRect=()=>({width:58,height:58,top:1500,bottom:1558,left:10,right:68});
 assert.equal(timers.length,1);timers.shift()();
 assert.match(first.children[0].innerHTML,/motion-2\.webp/);assert.equal(observed.has(first),false);
 assert.equal(second.children.length,0);assert.equal(observed.has(second),true);
});
test('if the hashed illustration fails, retry the original local file and show a visible fallback if both fail',()=>{
 const {context,run}=setup(),image=new Element('image');let removed=false;
 const svg={querySelector:()=>image,remove:()=>{removed=true}};
 context.gsUI={imageUrl:n=>'/app-cache/motion-'+n+'.abcd.webp'};
 context.el=(tag,text,cls)=>Object.assign(new Element(tag,text),{className:cls,querySelector:s=>cls==='pv-figure'&&s==='svg'?svg:null});
 context.document={addEventListener(){}};
 vm.runInContext(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'),context);
 const pic=run("programView.thumbnail(resolveExercise('Жим штанги лёжа'))"),figure=pic.children[0];
 assert.match(figure.innerHTML,/app-cache\/motion-2\.abcd\.webp/);
 image.listeners.error();assert.equal(image.attrs.href,'/app/images/motion-2.webp');assert.equal(removed,false);
 image.listeners.error();assert.equal(removed,true);assert.equal(figure.children[0].textContent,'Нет рисунка');
 assert.ok(pic.listeners.click);
});


test('compact exercise previews request lightweight atlases while the full technique retains original resolution',()=>{
 const {context,run}=setup(),body=new Element('body');
 context.document={body,addEventListener(){}};
 context.journalData={sessions:[]};
 context.jbutton=(label,fn)=>{const b=new Element('button',label);b.listeners.click=fn;return b};
 context.el=(tag,text,cls)=>Object.assign(new Element(tag,text),{className:cls,showModal(){this.open=true},close(){this.open=false;this.listeners.close?.()},remove(){const i=body.children.indexOf(this);if(i>=0)body.children.splice(i,1)}});
 const requests=[];
 context.gsUI={imageUrl:(n,compact=false)=>{requests.push([n,compact]);return '/app-cache/motion-'+(compact?'small-':'')+n+'.abcd.webp'}};
 vm.runInContext(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'),context);
 const pic=run("programView.thumbnail(resolveExercise('Жим штанги лёжа'))");
 assert.match(pic.children[0].innerHTML,/motion-small-2\.abcd\.webp/);
 assert.ok(requests.some(([n,small])=>n===2&&small===true));
 pic.click();
 const dialog=body.children.at(-1);
 assert.ok(dialog.children[2].children.some(n=>n.className==='pv-figure'&&n.innerHTML.includes('/app-cache/motion-2.abcd.webp')));
 assert.ok(requests.some(([n,small])=>n===2&&small===false));
});

test('discarded search thumbnails do not load, visible geometry is read before rendering, and hidden webview defers images',()=>{
 const {context,run}=setup(),timers=[],observed=new Set(),events={};let deliver;
 context.setTimeout=fn=>{timers.push(fn);return timers.length};
 context.window.innerHeight=800;context.window.innerWidth=390;
 context.window.IntersectionObserver=class{constructor(fn){deliver=fn}observe(t){observed.add(t)}unobserve(t){observed.delete(t)}};
 context.document={hidden:true,addEventListener:(k,f)=>events[k]=f};
 context.el=(tag,text,cls)=>Object.assign(new Element(tag,text),{className:cls,isConnected:true,classList:{add(){},remove(){}}});
 vm.runInContext(readFileSync(new URL('../public/app/program.js',import.meta.url),'utf8'),context);
 const create=n=>run('programView.thumbnail(resolveExercise('+JSON.stringify(n)+'),true)');
 const a=create('Жим штанги лёжа'),b=create('Присед со штангой'),discarded=create('Отжимания от пола');
 discarded.isConnected=false;
 a.getBoundingClientRect=()=>({width:60,height:60,top:100,bottom:160,left:10,right:70});
 b.getBoundingClientRect=()=>{assert.equal(a.children.length,0);return {width:60,height:60,top:200,bottom:260,left:10,right:70}};
 deliver([{target:a,isIntersecting:true}]);assert.equal(a.children.length,0);
 timers.shift()();assert.equal(discarded.children.length,0);assert.equal(observed.has(discarded),false);assert.equal(a.children.length,0);
 context.document.hidden=false;events.visibilitychange();timers.shift()();
 assert.match(a.children[0].innerHTML,/motion-2\.webp/);assert.match(b.children[0].innerHTML,/motion-4\.webp/);
 assert.equal(observed.size,0);
});
