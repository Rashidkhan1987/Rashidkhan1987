'use strict';
const programView=(()=>{
 const node=(tag,cls,txt)=>el(tag,txt,'pv-'+cls);
 const button=(label,fn,cls)=>jbutton(label,fn,'pv-'+cls);
 const aliases={'приседания со штангой':'squat','жим лежа':'bench','жим штанги лежа на скамье':'bench','отжимания':'pushup','жим ногами':'legpress','тяга горизонтального блока сидя':'row','махи гантелями в стороны':'lateral','выпады в движении':'lunge','подтягивания на турнике':'pullup'};
 function lookup(name){
  const key=normalizeExercise(name);
  return exerciseCatalog.find(e=>(e.strength||e.id==='plank')&&(normalizeExercise(e.name)===key||aliases[key]===e.id));
 }
 // Coordinates refer to the original 1254px front/rear anatomy plate.
 function anatomy(e){
  const box=node('div','map');
  function pair(test,axis,d){
   if(!test.test(e.muscles))return '';
   return '<path d="'+d+'"/><path transform="translate('+axis+' 0) scale(-1 1)" d="'+d+'"/>';
  }
  const front=(test,d)=>pair(test,622,d),back=(test,d)=>pair(test,1877,d);
  const zones=[
   front(/грудн/i,'M189 304 Q222 272 232 241 Q243 222 288 237 Q311 242 308 271 L308 322 Q308 344 267 349 Q213 362 189 304Z'),
   front(/плечи|дельт/i,'M137 334 Q110 246 189 224 Q212 218 236 231 Q215 294 137 334Z'),
   back(/плечи|дельт/i,'M759 322 Q742 242 805 223 Q827 215 850 234 Q869 266 814 289 Q781 301 759 322Z'),
   front(/бицепс/i,'M187 309 Q207 362 143 433 Q121 454 133 373 Q141 332 187 309Z'),
   back(/трицепс/i,'M739 410 Q726 326 809 296 Q792 356 771 368 Q750 376 739 410Z M814 300 Q827 400 774 434 L780 366 Q801 343 814 300Z'),
   front(/корпус/i,'M215 349 L247 359 L258 443 L285 573 Q270 536 218 509Z M257 357 L308 342 L308 592 Q257 558 257 357Z'),
   back(/широчайш|спин/i,'M819 337 Q850 356 905 326 L929 386 Q899 456 908 518 L891 503 Q892 463 846 421 Q820 392 819 337Z'),
   back(/спин/i,'M836 282 Q861 257 857 239 Q889 238 905 319 Q859 334 836 282Z M876 238 Q919 223 936 184 L935 379 Q893 310 899 279Z M936 397 Q898 469 914 522 L936 553Z'),
   back(/ягодиц/i,'M832 583 Q848 515 897 519 Q938 537 936 590 Q944 645 872 652 Q820 656 832 583Z M831 568 Q829 475 891 513 Q852 516 831 568Z'),
   back(/задняя поверхность|ноги/i,'M839 649 Q811 700 824 858 L874 772 876 657Z M880 657 Q882 750 880 873 Q936 735 897 654Z'),
   front(/квадрицепс|ноги/i,'M195 600 L216 532 Q240 565 205 645 L207 810 Q160 743 195 600Z M238 551 Q284 685 234 766 Q191 676 238 551Z M266 646 Q304 734 259 827 Q223 846 253 723Z')
  ].join('');
  box.innerHTML='<svg viewBox="0 0 1254 1254" aria-hidden="true"><image href="/app/images/motion-7.webp" width="1254" height="1254"/><g fill="#ef3c37" opacity=".92">'+zones+'</g></svg>';
  return box;
 }
 // Plate number, top and bottom row boundaries, preferred thumbnail column.
 const plates={
  legpress:[1,40,491,0],'rdl-db':[1,493,1050,1],hipthrust:[1,1080,1536,1],
  bench:[2,0,504,0],shoulder:[2,505,1032,0],lateral:[2,1034,1536,1],
  lat:[3,0,544,1],row:[3,547,978,1],curl:[3,981,1536,1],
  squat:[4,0,500,1],deadlift:[4,502,1001,0],rdl:[4,1003,1536,1],
  pushup:[5,40,450,0],pullup:[5,485,1025,1],triceps:[5,1026,1536,1],
  lunge:[6,0,519,1],wallball:[6,520,1075,0],plank:[6,1110,1490,0]
 };
 function figure(e,steps=false){
  if(!plates[e.id])return anatomy(e);
  const box=node('div','figure'),[plate,top,end,col]=plates[e.id];
  const frame=(x,w)=>'<svg aria-hidden="true" overflow="hidden" viewBox="0 0 '+w+' '+(end-top)+'"><svg width="'+w+'" height="'+(end-top)+'" overflow="hidden"><image x="'+(-x)+'" y="'+(-top)+'" href="/app/images/motion-'+plate+'.webp" width="1024" height="1536"/></svg></svg>';
  box.innerHTML=steps?frame(0,1024):frame(512*col,512);
  return box;
 }
 function target(x){return x.sets+' × '+x.reps+' повт.'+(x.weight!=null?' · '+x.weight+' кг':'')}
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
   const play=button('▶',()=>exerciseVideo(e),'video');play.setAttribute('aria-label','Открыть видео техники');visual.append(play);
   content.append(visual,toggle,info);
   switcher(toggle,['Мышцы','Техника'],how=>{
    info.replaceChildren();
    if(how)info.append(node('strong','date',e.equipment),node('p','note',e.tip));
    else{
     const tags=node('div','tags');
     for(const name of e.muscles.split(', '))tags.append(node('span','tag',name));
     info.append(node('strong','focus','Работающие мышцы'),tags,anatomy(e));
    }
   });
   if(!plates[e.id])toggle.lastChild.click();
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
   const b=button('',()=>b.liveOpen?b.liveOpen():open(x,e),'card'),copy=node('span','copy');
   copy.append(node('strong','name',x.name),node('span','amount',x.baseReps?progressLabel(x):target(x)));
   b.append(e?figure(e):node('span','num',String(i+1).padStart(2,'0')),copy);
   list.append(b);
  });
  const wrap=node('div','plan');
  const launch=button('▶ Старт',()=>start(wrap),'start');
  launch.setAttribute('aria-label',label+' · '+day.title);
  hero.append(launch);
  const count=node('strong','count','Упражнения · '+items.length);
  const sets=items.reduce((sum,[x])=>sum+Number(x.sets),0);
  if(sets)count.append(node('span','sets','Подходы · '+sets));
  wrap.append(hero,count,list);
  detail.replaceChildren(wrap);
 }
 draw.bodyweight=name=>/вес тела/i.test(lookup(name)?.equipment||'');
 draw.live=(form,preview,draft,exercises,tracker)=>{
  const prior=preview?[...preview.querySelectorAll('.pv-card')]:[];
  const hero=preview?.querySelector('.pv-hero')||node('div','hero');
  hero.querySelector('.pv-start')?.remove();
  if(!hero.children.length)hero.append(node('h3','heading',draft.title));
  const meta=form.querySelector('details'),rest=form.querySelector('.rest-tracker');
  const total=node('strong','count'),helper=node('p','help','Отмечай выполненные подходы галочкой. Без отягощения укажи 0 кг.');
  form.classList.add('pv-session');
  form.replaceChildren(hero,total,rest,exercises,helper,meta);
  const baseRefresh=tracker.refresh;
  tracker.refresh=()=>{
   baseRefresh();
   const boxes=exercises.querySelectorAll('.journal-exercise');
   let completed=0;
   boxes.forEach((box,i)=>{if(box.updateProgress?.(i))completed++});
   total.textContent='Упражнения · '+completed+' из '+boxes.length;
  };
  tracker.decorateSet=(line,set,mark)=>{
   const {reps,weight}=set;
   const step=(label,delta)=>{
    const control=button(label,()=>{
     const value=Math.max(1,Math.min(100,(parseInt(reps.value,10)||0)+delta));
     if(String(value)===reps.value)return;
     reps.value=String(value);
     reps.dispatchEvent(new Event('input',{bubbles:true}));
    },'step');
    control.setAttribute('aria-label',delta>0?'Добавить повторение':'Убрать повторение');
    return control;
   };
   const remove=line.querySelector('.journal-remove');
   const adjust=node('div','adjust'),num=node('span','number');
   reps.inputMode='numeric';weight.inputMode='decimal';weight.placeholder='кг';
   adjust.append(step('−',-1),reps,step('+',1));
   line.replaceChildren(num,adjust,weight,mark,remove);
   line.numberRow=(i,name)=>{
    const desc=name+', подход '+(i+1);
    num.textContent=i+1;
    reps.setAttribute('aria-label','Повторы, '+desc);
    weight.setAttribute('aria-label','Вес в кг, '+desc);
    mark.setAttribute('aria-label',(set.done?'Снять отметку, ':'Выполнено, ')+desc);
    remove.setAttribute('aria-label','Удалить, '+desc);
   };
  };
  tracker.decorateExercise=({box,name,sets,source},rows,index)=>{
   const extra=el('details',undefined,'pv-edit');
   extra.append(el('summary','Изменить'));
   while(box.firstChild!==rows)extra.append(box.firstChild);
   extra.open=!name.value;
   extra.addEventListener('invalid',()=>extra.open=true,true);
   const header=prior.shift()||button('',()=>header.liveOpen(),'card');
   header.originalImage=header.querySelector('.pv-figure');
   const badge=node('span','badge'),caption=node('span','amount'),copy=node('span','copy'),title=node('strong','name');
   copy.append(title,caption);
   const describe=()=>({name:name.value,sets:sets.length,reps:source.target??sets[0]?.reps.value,weight:source.fixed?source.sets?.[0]?.weight:null});
   header.liveOpen=()=>open(describe(),lookup(name.value));
   let lastName;
   const labels=node('div','labels');
   labels.append(el('span','№'),el('span','Повторы'),el('span','Вес, кг'),el('span','Готово'));
   box.prepend(header,labels);
   box.append(extra);
   box.updateProgress=i=>{
    if(lastName!==name.value){
     lastName=name.value;
     const e=lookup(lastName);
     const image=index===i&&lastName===source.name&&header.originalImage;
     header.replaceChildren(e?(image||figure(e)):node('span','num',String(i+1).padStart(2,'0')),copy,badge);
     title.textContent=lastName||'Новое упражнение';
    }
    const done=sets.filter(s=>s.done).length,all=done>0&&done===sets.length;
    caption.textContent='Подходы '+done+' / '+sets.length+(source.target?' · '+source.target+' повт.':'');
    badge.textContent=all?'✓':'';
    badge.setAttribute('aria-label',all?'Упражнение выполнено':'');
    box.classList.toggle('pv-finished',all);
    [...rows.children].forEach((row,n)=>row.numberRow(n,lastName));
    return all;
   };
   name.addEventListener('change',tracker.refresh);
   name.addEventListener('input',tracker.refresh);
  };
 };
 // Plan dates and saved session dates are already calendar keys in the club timezone.
 draw.week=(root,plans,sessions,preferAI=false)=>{
  const today=dayKey(Date.now()),names=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
  const monday=d=>shift(d,-((new Date(d).getUTCDay()+6)%7));
  const fmt=(key,options)=>new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',...options}).format(new Date(key));
  const board=node('div','board'),cal=node('div','week'),info=node('div','infoDay'),tabs=node('div','tabsDay'),choices=node('div','choices'),detail=node('div','detail');
  const sources=plans.filter(p=>planDays(p.plan).length).map(p=>({...p,days:planDays(p.plan)}));
  const dates=p=>p?.plan.dates||[];
  const matching=key=>sources.find(p=>dates(p).includes(key));
  let current=(preferAI&&sources.find(p=>p.id==='ai'))||matching(today)||sources[0];
  const focused=p=>p?Math.max(0,Math.min(p.days.length-1,p.index||0)):0;
  let selected=dates(current)[focused(current)]||today;
  if(!preferAI&&dates(current).includes(today))selected=today;
  const records=key=>sessions.filter(s=>s.date===key);
  function pick(p,i){
   current=p;p.index=i;selected=dates(p)[i]||today;render();
  }
  function pickDate(key){
   selected=key;
   const p=dates(current).includes(key)?current:matching(key);
   if(p){current=p;p.index=dates(p).indexOf(key)}
   render();
  }
  function render(){
   const first=monday(selected),last=shift(first,6);
   const range=fmt(first,{day:'numeric',...(first.slice(0,7)!==last.slice(0,7)?{month:'short'}:{})})+' – '+fmt(last,{day:'numeric',month:'short'});
   const bar=node('div','weekbar'),days=node('div','weekdays');
   const prev=button('‹',()=>pickDate(shift(selected,-7)),'arrowWeek'),next=button('›',()=>pickDate(shift(selected,7)),'arrowWeek');
   prev.setAttribute('aria-label','Предыдущая неделя');next.setAttribute('aria-label','Следующая неделя');
   bar.append(prev,node('strong','range',range),button('Сегодня',()=>pickDate(today),'today'),next);
   for(let i=0;i<7;i++){
    const key=shift(first,i),planned=!!matching(key),done=records(key).length>0;
    const b=button('',()=>pickDate(key),'date');
    b.append(node('span','weekday',names[i]),node('strong','daynum',String(Number(key.slice(-2)))));
    b.classList.toggle('planned',planned);b.classList.toggle('logged',done);
    b.setAttribute('aria-label',fmt(key,{weekday:'long',day:'numeric',month:'long',year:'numeric'})+(planned?' · по плану':'')+(done?' · выполнено':''));
    b.setAttribute('aria-pressed',String(key===selected));
    if(key===today)b.setAttribute('aria-current','date');
    days.append(b);
   }
   cal.replaceChildren(bar,days);
   info.replaceChildren();tabs.replaceChildren();choices.replaceChildren();detail.replaceChildren();
   const logged=records(selected);
   if(!logged.length&&typeof balancedDay==='function'&&typeof data!=='undefined'&&data?.activity){
    const slot=balancedDay(selected);
    if(!['free','ai'].includes(slot.kind))info.append(el('small',slot.label,'muted'));
   }
   for(const session of logged){
    const item=el('details',undefined,'pv-log');
    item.append(el('summary','✓ '+session.title+' · '+workoutTotals(session.exercises).sets+' подх.'));
    for(const x of session.exercises)item.append(el('p',x.name+' · '+x.sets.map(s=>s.reps+' × '+s.weight+' кг').join(', ')));
    info.append(item);
   }
   if(!current){if(!logged.length&&selected!==today)info.append(el('small','На эту дату записей нет.'));return}
   for(const p of sources){
    if(sources.length===1){tabs.append(node('span','single',p.label));continue}
    const b=button(p.label,()=>pick(p,focused(p)),'source');
    b.setAttribute('aria-pressed',String(p===current));tabs.append(b);
   }
   const p=current,i=focused(p),day=p.days[i],key=dates(p)[i];
   const dated=dates(p).length===p.days.length&&dates(p).every(Boolean);
   const available=!dated||selected===key;
   if(!dated&&selected!==today&&!logged.length)info.append(el('small','Записей нет · программа без привязки к датам'));
   if(!available){
    if(!logged.length)detail.append(el('p','На эту дату силовая тренировка не назначена.','muted'));
    detail.append(button('К программе · '+day.title,()=>pick(p,i),'return'));
   }
   if(p.days.length>1&&(!dated||dates(p).some(d=>monday(d)!==first))){
    p.days.forEach((d,n)=>{
     const b=button(dated?fmt(dates(p)[n],{day:'numeric',month:'short'}):'День '+(n+1),()=>pick(p,n),'choice');
     b.setAttribute('aria-pressed',String(available&&n===i));b.setAttribute('aria-label',b.textContent+' · '+d.title);choices.append(b);
    });
   }
   if(!available)return;
   if(p.id==='ai')journalAIDay=i;else if(p.id==='coach')journalPlanDay=i;
   const preview=p.id==='ai'?adjustedAIDay(day):day;
   draw(detail,preview,view=>startJournal(day,true,view),'Начать тренировку');
   if(preview!==day)detail.append(button('Начать без прибавки',()=>startJournal(day,false),'return'));
  }
  board.append(cal,info,tabs,choices,detail);
  root.prepend(board);render();
  return board;
 };
 return draw;
})();
