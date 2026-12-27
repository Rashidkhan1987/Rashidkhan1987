'use strict';
const programView=(()=>{
 const node=(tag,cls,txt)=>el(tag,txt,'pv-'+cls);
 const button=(label,fn,cls)=>jbutton(label,fn,'pv-'+cls);
 const aliases={'приседания со штангой':'squat','жим лежа':'bench','жим штанги лежа на скамье':'bench','отжимания':'pushup','жим ногами':'legpress','тяга горизонтального блока сидя':'row','махи гантелями в стороны':'lateral','выпады в движении':'lunge','подтягивания на турнике':'pullup'};
 function lookup(name){
  const key=normalizeExercise(name);
  return exerciseCatalog.find(e=>(e.strength||e.id==='plank')&&(normalizeExercise(e.name)===key||aliases[key]===e.id));
 }
 // Two views of the same muscle groups. All geometry and colours are fixed locally.
 function anatomy(e){
  const box=node('div','map');
  function view(back){
   const part=(re,d)=>'<path fill="'+(re.test(e.muscles)?'#ef4942':'#c3c5c8')+'" d="'+d+'"/>';
   const half='<path fill="#c3c5c8" d="M50 18L45 16 44 22 33 27 50 31Z M32 54Q25 72 16 79L13 88 8 86 11 75 20 56Z M32 110Q26 120 34 139L29 146H41L42 127 44 111Z"/>'+
   part(/дельт|плечи/i,'M35 26Q21 26 23 44L32 40Z')+
   part(back?/трицепс/i:/бицепс/i,'M32 41L23 45 20 56 30 55 34 49Z')+
   (back?
    part(/спин|широчайш/i,'M50 30L36 26 32 39 36 51 37 63 50 72Z')+
    part(/ягодиц/i,'M37 64Q31 71 34 84Q44 88 50 81V73Z')+
    part(/задняя поверхность/i,'M34 85L32 108 42 111 49 85 43 87Z'):
    part(/грудн/i,'M50 30Q35 22 33 40L38 46Q47 48 50 43Z')+
    part(/корпус/i,'M36 46L37 64 50 77V45L45 48Z')+
    part(/квадрицепс|ноги/i,'M37 66Q27 84 34 108L42 110 49 78Z'));
   return '<svg viewBox="0 0 100 150" aria-hidden="true"><ellipse cx="50" cy="11" rx="8" ry="10" fill="#bbb"/><g stroke="white" stroke-width="1.2">'+half+'<g transform="translate(100 0) scale(-1 1)">'+half+'</g></g></svg>';
  }
  box.innerHTML=view(false)+view(true);
  return box;
 }
 // Profile diagrams: head, shoulder, hip, knee, foot, elbow, hand, optional rear knee and foot.
 const standing=[47,14,47,28,47,55,47,73,47,92,52,44,54,59];
 const hinge=[77,34,66,39,34,54,48,72,46,92,65,56,63,73];
 const overhead=[50,19,50,32,50,57,37,74,37,93,56,19,58,5];
 const poses={
  squat:[[58,13,52,25,47,54,51,73,48,92,42,40,56,27],[62,36,54,46,33,72,61,68,48,92,44,61,58,48]],
  deadlift:[[76,36,66,42,33,61,52,73,45,92,65,62,63,82],standing],
  rdl:[standing,hinge],'rdl-db':[standing,hinge],
  legpress:[[21,29,23,42,40,70,57,45,80,29,24,58,34,69],[21,29,23,42,40,70,39,42,65,36,24,58,34,69]],
  hipthrust:[[10,42,21,49,50,73,74,60,76,91,36,61,50,72],[10,43,21,50,52,51,80,52,80,84,36,51,52,52]],
  lunge:[standing,[55,26,52,40,50,66,78,66,78,92,48,53,58,65,34,87,10,92]],
  bench:[[90,65,77,66,44,66,21,66,20,92,70,48,72,30],[90,65,77,66,44,66,21,66,20,92,64,71,67,53]],
  pushup:[[89,49,77,54,48,68,28,77,8,87,77,71,77,88],[90,75,77,76,47,81,27,84,8,87,61,80,77,88]],
  pullup:[overhead,[53,10,50,23,50,48,58,70,40,83,42,37,58,16]],
  lat:[[45,23,45,36,45,64,69,64,69,90,53,21,59,5],[40,23,43,36,45,64,69,64,69,90,40,51,59,37]],
  row:[[33,33,32,46,32,75,59,68,84,75,50,49,68,52],[29,33,29,46,32,75,59,68,84,75,19,60,37,60]],
  shoulder:[[50,24,50,36,50,60,50,76,50,93,66,40,68,22],[50,24,50,36,50,60,50,76,50,93,58,20,62,5]],
  lateral:[standing,[47,14,47,28,47,55,47,73,47,92,65,29,82,31]],
  curl:[standing,[47,14,47,28,47,55,47,73,47,92,52,44,60,30]],
  triceps:[[47,14,47,28,47,55,47,73,47,92,52,44,69,44],standing],
  wallball:[[62,36,54,46,33,72,61,68,48,92,62,60,72,46],[47,22,47,35,47,59,47,75,47,92,61,24,73,13]],
  plank:[[88,59,76,63,46,71,26,78,6,85,76,85,94,85]]
 };
 function figure(e,steps=false){
  const box=node('div','figure'),frames=poses[e.id];
  if(!frames)return anatomy(e);
  box.innerHTML=(steps?frames:frames.slice(-1)).map(([x,y,a,b,c,d,k,l,m,n,p,q,r,s,u,v,w,z])=>{
   const line=(points,width,color)=>'<polyline points="'+points.join(' ')+'" stroke="'+color+'" stroke-width="'+width+'"/>';
   const ink='#373a40',hot='#e34b41',legs=e.group==='legs',arm=['arms','shoulders'].includes(e.group);
   return '<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke-linejoin="round" stroke-linecap="round">'+
    (e.id==='bench'?line([24,76,95,76],6,'#bdbfc3'):e.id==='hipthrust'?line([3,59,22,59],6,'#bdbfc3'):e.id==='legpress'?line([m-4,n-9,m+9,n+9],5,'#aaa'):e.id==='pullup'?line([37,5,79,5],4,'#aaa'):e.id==='wallball'?'<circle cx="'+(r+8)+'" cy="'+(s-3)+'" r="9" fill="#555"/>':'')+
    (u?line([c,d,u,v,w,z],8,'#9e9fa5'):'')+
    line([k,l,m,n,m+6,n],7,ink)+line([c,d,k,l],11,legs?hot:ink)+
    line([x,y,a,b,c,d],7,ink)+line([a,b,c,d],14,legs||arm?ink:hot)+
    '<circle cx="'+x+'" cy="'+y+'" r="8" fill="'+ink+'"/>'+
    line([a,b,p,q,r,s],9,'#fff')+line([a,b,p,q,r,s],6,arm?hot:'#8c9098')+
    (/Штанга|Гантели/.test(e.equipment)?'<circle cx="'+r+'" cy="'+s+'" r="6" fill="#222" stroke="#ddd"/>':'')+'</g></svg>';
  }).join('');
  return box;
 }
 function target(x){return x.sets+' × '+x.reps+(x.weight!=null?' · '+x.weight+' кг':'')}
 function open(x,e){
  const sheet=node('dialog','sheet'),content=node('div','content'),tabs=node('div','tabs');
  sheet.setAttribute('aria-label',x.name);
  const close=()=>sheet.close();
  sheet.addEventListener('close',()=>sheet.remove(),{once:true});
  sheet.addEventListener('click',ev=>{if(ev.target===sheet&&ev.clientY<sheet.getBoundingClientRect().top)close()});
  function switcher(parent,labels,render){
   const select=i=>{
    [...parent.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    render(i);
   };
   labels.forEach((label,i)=>parent.append(button(label,()=>select(i),'tab')));
   select(0);
  }
  function history(){
   const past=(journalData?.sessions||[]).filter(s=>previousStrengthSets([s],x.name).length);
   if(!past.length)content.append(node('p','note','Здесь появятся подходы после первой сохранённой тренировки.'));
   for(const session of past.slice(0,10)){
    content.append(node('strong','date',session.date),node('p','note',previousStrengthSets([session],x.name).map(t=>t.reps+' повт.'+(t.weight?' · '+t.weight+' кг':'')).join('  /  ')));
   }
  }
  switcher(tabs,e?['Инструкция','Результаты']:['План','Результаты'],i=>{
   content.replaceChildren(node('div','target',x.baseReps?progressLabel(x):'По плану · '+target(x)));
   if(i)return history();
   if(!e){content.append(node('p','note','Для этого упражнения пока нет инструкции в библиотеке.'));return}
   const visual=figure(e,true),toggle=node('div','toggle'),info=node('div','info');
   visual.append(button('▶ Видео',()=>exerciseVideo(e),'video'));
   content.append(visual,toggle,info);
   switcher(toggle,['Мышцы','Техника'],how=>{
    info.replaceChildren();
    if(how)info.append(node('strong','date',e.equipment),node('p','note',e.tip));
    else{
     const tags=node('div','tags');
     for(const name of e.muscles.split(', '))tags.append(node('span','tag',name));
     info.append(tags,anatomy(e));
    }
   });
   if(!poses[e.id])toggle.lastChild.click();
  });
  sheet.append(node('h2','title',x.name),tabs,content,button('Готово',close,'done'));
  document.body.append(sheet);sheet.showModal();
 }
 function draw(detail,day,start,label){
  const hero=node('div','hero'),items=day.exercises.map(x=>[x,lookup(x.name)]);
  const equipment=[...new Set(items.flatMap(([,e])=>e?e.equipment.split(', '):[]))];
  hero.append(node('h3','heading',day.title),node('span','equipment',equipment.join(' · ')||'Силовая тренировка'));
  const list=node('div','list');
  items.forEach(([x,e],i)=>{
   const b=button('',()=>open(x,e),'card'),copy=node('span','copy');
   copy.append(node('strong','name',x.name),node('span','amount',x.baseReps?progressLabel(x):target(x)));
   b.append(e?figure(e):node('span','num',String(i+1).padStart(2,'0')),copy,node('span','arrow','›'));
   list.append(b);
  });
  const wrap=node('div','plan');
  wrap.append(hero,node('strong','count','Упражнения · '+items.length),list,button(label,start,'start'));
  detail.replaceChildren(wrap);
 }
 return draw;
})();
