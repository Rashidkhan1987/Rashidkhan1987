'use strict';
const programView=(()=>{
 const motionImage=(n,compact=false)=>typeof gsUI!=='undefined'?gsUI.imageUrl(n,compact):'/app/images/motion-'+n+'.webp';
 const node=(tag,cls,txt)=>el(tag,txt,'pv-'+cls);
 const button=(label,fn,cls)=>jbutton(label,fn,'pv-'+cls);
 // Hashed atlases are cached across screens. A stale/missing hashed URL
 // falls back to the original local file, never to an external image.
 function watchAtlas(box,plate,compact=false){
  const svg=box.querySelector?.('svg'),image=svg?.querySelector?.('image');
  if(!image)return;
  const original='/app/images/motion-'+plate+'.webp';let retried=motionImage(plate,compact)===original,failed=false;
  image.addEventListener('error',()=>{
   if(failed)return;
   if(!retried){retried=true;image.setAttribute('href',original);return}
   failed=true;svg.remove();box.append(node('span','image-fallback','Нет рисунка'));
  });
 }
 function lookup(name){
  if(typeof resolveExercise==='function')return resolveExercise(name);
  return exerciseCatalog.find(e=>normalizeExercise(e.name)===normalizeExercise(name));
 }
 // Coordinates refer to the original 1254px front/rear anatomy plate.
 function anatomy(e,compact=false){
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
   front(/предплеч/i,'M120 420 Q65 448 60 581 L86 592 Q121 505 120 420Z'),
   back(/трапец/i,'M934 176 Q900 213 837 229 Q889 246 934 375Z'),
   back(/разгибатели спины/i,'M934 375 Q896 428 910 520 L934 551Z'),
   back(/икры/i,'M838 867 Q761 991 818 1018 Q851 1010 838 867 Z M845 870 Q916 927 875 1016 Q845 1024 845 870Z'),
   front(/приводящ/i,'M259 568 L302 604 L278 740 Q271 657 259 568Z'),
   front(/косые/i,'M220 351 L247 366 L278 538 L214 491Z'),
   front(/корпус|пресс/i,'M215 349 L247 359 L258 443 L285 573 Q270 536 218 509Z M257 357 L308 342 L308 592 Q257 558 257 357Z'),
   back(/широчайш|середина спины|^спина/i,'M819 337 Q850 356 905 326 L929 386 Q899 456 908 518 L891 503 Q892 463 846 421 Q820 392 819 337Z'),
   back(/середина спины|^спина/i,'M836 282 Q861 257 857 239 Q889 238 905 319 Q859 334 836 282Z M876 238 Q919 223 936 184 L935 379 Q893 310 899 279Z M936 397 Q898 469 914 522 L936 553Z'),
   back(/ягодиц/i,'M832 583 Q848 515 897 519 Q938 537 936 590 Q944 645 872 652 Q820 656 832 583Z M831 568 Q829 475 891 513 Q852 516 831 568Z'),
   back(/задняя поверхность|ноги/i,'M839 649 Q811 700 824 858 L874 772 876 657Z M880 657 Q882 750 880 873 Q936 735 897 654Z'),
   front(/квадрицепс|ноги/i,'M195 600 L216 532 Q240 565 205 645 L207 810 Q160 743 195 600Z M238 551 Q284 685 234 766 Q191 676 238 551Z M266 646 Q304 734 259 827 Q223 846 253 723Z')
  ].join('');
  box.innerHTML='<svg viewBox="0 0 1254 1254" aria-hidden="true"><image href="'+motionImage(7,compact)+'" width="1254" height="1254"/><g fill="#ef3c37" opacity=".92">'+zones+'</g></svg>';
  watchAtlas(box,7,compact);return box;
 }
 // Plate number, top and bottom row boundaries, preferred thumbnail column.
 const plates={
  'smith-bench':[12,0,512,0],
  incline:[8,0,631,0],'incline-db':[8,631,1254,0],
  goblet:[9,0,536,1],dbrow:[9,536,1080,1],dbpress:[9,1080,1536,0],
  wallpushup:[10,0,512,1],airsquat:[10,512,1050,1],bridge:[10,1140,1490,1],
  birddog:[11,70,470,1],deadbug:[11,540,888,1],calf:[11,900,1536,1],
  legpress:[1,40,491,0],'rdl-db':[1,493,1050,1],hipthrust:[1,1080,1536,1],
  bench:[2,0,504,0],shoulder:[2,505,1032,0],lateral:[2,1034,1536,1],
  lat:[3,0,544,1],row:[3,547,978,1],curl:[3,981,1536,1],
  squat:[4,0,500,1],deadlift:[4,502,1001,0],rdl:[4,1003,1536,1],
  pushup:[5,40,450,0],pullup:[5,485,1025,1],triceps:[5,1026,1536,1],
  lunge:[6,0,519,1],wallball:[6,520,1075,0],plank:[6,1110,1490,0]
 };
 // Each row contains two 360px renders. Keep the atlas independent of catalog sorting.
 const motionRows=[
  ["lats-1", "lats-2", "lats-3", "lats-4", "lats-5", "lats-6", "lats-7", "lats-8"],
  ["lats-9", "lats-10", "lats-11", "midback-1", "midback-2", "midback-3", "midback-4", "midback-5"],
  ["midback-6", "midback-7", "midback-8", "midback-9", "midback-10", "midback-11", "midback-12", "traps-1"],
  ["traps-2", "traps-3", "traps-4", "lowerback-1", "lowerback-2", "lowerback-3", "chest-1", "chest-2"],
  ["chest-3", "chest-4", "chest-5", "chest-6", "chest-7", "chest-8", "chest-9", "chest-10"],
  ["chest-11", "chest-12", "chest-13", "shoulders-1", "shoulders-2", "shoulders-3", "shoulders-4", "shoulders-5"],
  ["shoulders-6", "shoulders-7", "shoulders-8", "shoulders-9", "shoulders-10", "shoulders-11", "shoulders-12", "shoulders-13"],
  ["biceps-1", "biceps-2", "biceps-3", "biceps-4", "biceps-5", "biceps-6", "biceps-7", "biceps-8"],
  ["biceps-9", "triceps-1", "triceps-2", "triceps-3", "triceps-4", "triceps-5", "triceps-6", "triceps-7"],
  ["triceps-8", "triceps-9", "forearms-1", "forearms-2", "forearms-3", "forearms-4", "quads-1", "quads-2"],
  ["quads-3", "quads-4", "quads-5", "quads-6", "quads-7", "quads-8", "quads-9", "quads-10"],
  ["quads-11", "quads-12", "hamstrings-1", "hamstrings-2", "hamstrings-3", "hamstrings-4", "hamstrings-5", "hamstrings-6"],
  ["hamstrings-7", "hamstrings-8", "glutes-1", "glutes-2", "glutes-3", "glutes-4", "glutes-5", "glutes-6"],
  ["glutes-7", "glutes-8", "glutes-9", "glutes-10", "glutes-11", "glutes-12", "adductors-1", "adductors-2"],
  ["adductors-3", "adductors-4", "calves-1", "calves-2", "calves-3", "calves-4", "calves-5", "abs-1"],
  ["abs-2", "abs-3", "abs-4", "abs-5", "abs-6", "abs-7", "abs-8", "abs-9"],
  ["obliques-1", "obliques-2", "obliques-3", "obliques-4", "obliques-5", "obliques-6", "ski", "sledpush"],
  ["sledpull", "bbj", "rowerg", "carry", "sandbag"]
 ];
 const startPose=new Set(['chest-6','chest-7','chest-8','chest-9','chest-10','shoulders-11','adductors-1','triceps-1','triceps-2','chest-1','chest-2','chest-5','lats-9','sledpull']);
 motionRows.forEach((rows,index)=>rows.forEach((id,row)=>{
  plates[id]=[13+index,row*360,(row+1)*360,startPose.has(id)?0:1];
 }));
 function figure(e,steps=false,column=null,compact=false){
  if(!plates[e.id])return anatomy(e,compact);
  const box=node('div','figure'),[plate,top,end,col]=plates[e.id];
  const width=plate>=13?720:plate===8?1254:1024;
  const height=plate>=13?motionRows[plate-13].length*360:plate===12?512:plate===8?1254:1536;
  const frame=(x,w)=>'<svg aria-hidden="true" overflow="hidden" viewBox="0 0 '+w+' '+(end-top)+'"><svg width="'+w+'" height="'+(end-top)+'" overflow="hidden"><image x="'+(-x)+'" y="'+(-top)+'" href="'+motionImage(plate,compact)+'" width="'+width+'" height="'+height+'"/></svg></svg>';
  box.innerHTML=steps?frame(0,width):frame(width/2*(column??col),width/2);
  watchAtlas(box,plate,compact);return box;
 }
 // A short tap stays in the journal. A hold previews the two illustrated phases.
 let held=null;
 function releasePreview(){
  if(!held)return;
  const h=held;held=null;
  clearTimeout(h.timer);
  h.overlay?.remove();
  h.anchor.setAttribute('aria-expanded','false');
  if(h.anchor.hasPointerCapture?.(h.pointer))h.anchor.releasePointerCapture(h.pointer);
 }
 function beginPreview(anchor,e,pointer,x,y){
  if(held||!e)return;
  const h={anchor,pointer,x,y};
  held=h;
  h.timer=setTimeout(()=>{
   if(held!==h)return;
   if(!anchor.isConnected||!anchor.getClientRects().length){releasePreview();return}
   const overlay=node('div','motion'),card=node('div','motion-card'),stage=node('div','motion-stage');
   h.overlay=overlay;
   overlay.setAttribute('aria-hidden','true');
   const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
   if(!plates[e.id]||e.id==='plank'||reduced){
    stage.append(figure(e,true));stage.classList.add('still');
   }else{
    stage.append(figure(e,false,0),figure(e,false,1));
   }
   card.append(node('strong','motion-title',e.name),stage,node('span','motion-tip',plates[e.id]?e.tip:e.muscles+' · '+e.equipment+'\n'+e.tip));
   overlay.append(card);
   overlay.classList.add(y>window.innerHeight/2?'above':'below');
   anchor.setAttribute('aria-expanded','true');
   (anchor.closest?.('dialog[open]')||document.body).append(overlay);
  },380);
 }
 function bindPreview(picture,onTap=null){
  let ignoreClick=false;
  picture.addEventListener('contextmenu',ev=>{if(picture.exercise)ev.preventDefault()});
  picture.addEventListener('pointerdown',ev=>{
   if(held||ev.button!==0||ev.isPrimary===false||!picture.exercise)return;
   ignoreClick=false;
   picture.setPointerCapture?.(ev.pointerId);
   beginPreview(picture,picture.exercise,ev.pointerId,ev.clientX,ev.clientY);
  });
  picture.addEventListener('pointermove',ev=>{
   if(held?.anchor!==picture||held.pointer!==ev.pointerId||held.overlay)return;
   if(Math.hypot(ev.clientX-held.x,ev.clientY-held.y)>10){ignoreClick=true;releasePreview()}
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
   picture.addEventListener(type,ev=>{
    if(held?.anchor===picture&&held.pointer===ev.pointerId){ignoreClick=ignoreClick||!!held.overlay||type!=='pointerup';releasePreview()}
   });
  }
  if(onTap)picture.addEventListener('click',ev=>{
   if(ignoreClick){ignoreClick=false;return}
   if(picture.exercise)onTap(picture.exercise);
  });
  picture.addEventListener('keydown',ev=>{
   if(onTap&&ev.key==='Enter'&&picture.exercise){ev.preventDefault();if(!ev.repeat)onTap(picture.exercise);return}
   if(ev.key!==' '&&ev.key!=='Enter')return;
   ev.preventDefault();
   if(!ev.repeat)beginPreview(picture,picture.exercise,-1,0,picture.getBoundingClientRect().top);
  });
  picture.addEventListener('keyup',ev=>{
   if(held?.anchor===picture&&(ev.key===' '||ev.key==='Enter'))releasePreview();
  });
  picture.addEventListener('blur',()=>{if(held?.anchor===picture&&held.pointer===-1)releasePreview()});
 }
 globalThis.window?.addEventListener?.('blur',releasePreview);
 globalThis.window?.addEventListener?.('pagehide',releasePreview);
 globalThis.window?.addEventListener?.('scroll',releasePreview,{passive:true});
 globalThis.document?.addEventListener?.('visibilitychange',releasePreview);
 globalThis.document?.addEventListener?.('keydown',ev=>{if(ev.key==='Escape')releasePreview()});
 function target(x){return x.sets&&x.reps?x.sets+' × '+x.reps+' повт.'+(x.weight!=null?' · '+x.weight+' кг':'')+(x.restSeconds!==undefined?' · отдых '+x.restSeconds+' сек':''):'Техника выполнения'}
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
   content.replaceChildren(node('div','target',x.baseReps?progressLabel(x):x.sets&&x.reps?'По плану · '+target(x):'Техника выполнения'));
   if(i)return history();
   if(!e){content.append(node('p','note','Для этого упражнения пока нет инструкции в библиотеке.'));return}
   const visual=figure(e,true),toggle=node('div','toggle'),info=node('div','info');
   const play=button('▶',()=>exerciseVideo(e),'video');play.setAttribute('aria-label','Открыть видео техники');if(e.url)visual.append(play);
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
 function draw(detail,day,label,programRef,originalDay){
  // Stage a local form. Only Start or a valid check-in makes it the active draft.
  detail.replaceChildren();
  return renderJournalForm(detail,{day,label,originalDay},{...buildJournalDraft(day),programRef});
 }
 // A catalog page is built in one synchronous batch. Earlier thumbnails
 // can still be detached when later ones are created, so never sweep them
 // from mountPicture. The short deferred sweep also covers WebViews that
 // fail to deliver IntersectionObserver notifications on a screen change.
 const pendingThumbs=new Set();
 let thumbObserver=null,thumbSweep=null;
 function forgetThumb(t){
  pendingThumbs.delete(t);thumbObserver?.unobserve(t);t.classList?.remove('pv-thumb-pending');
 }
 function showThumb(t){
  forgetThumb(t);if(t.exercise)t.replaceChildren(figure(t.exercise,false,null,t.gsCompactPicture));
 }
 function sweepThumbs(){
  thumbSweep=null;
  const h=window.innerHeight||document.documentElement?.clientHeight||0,w=window.innerWidth||document.documentElement?.clientWidth||0;
  // Read all geometry before changing the DOM. A discarded catalog/search
  // row never needs its image: all lazy callers mount their rows synchronously.
  const discarded=[],visible=[];
  for(const t of pendingThumbs){
   if(t.isConnected===false){discarded.push(t);continue}
   if(document.hidden)continue;
   const r=t.getBoundingClientRect?.();
   if(r&&r.width>0&&r.height>0&&r.bottom>=-140&&r.top<=h+140&&r.right>=-140&&r.left<=w+140)visible.push(t);
  }
  for(const t of discarded)forgetThumb(t);
  for(const t of visible)showThumb(t);
 }
 function scheduleThumbSweep(){
  if(thumbSweep!==null||!pendingThumbs.size||typeof setTimeout!=='function')return;
  thumbSweep=setTimeout(sweepThumbs,250);
 }
 globalThis.window?.addEventListener?.('scroll',scheduleThumbSweep,{passive:true,capture:true});
 globalThis.window?.addEventListener?.('resize',scheduleThumbSweep,{passive:true});
 globalThis.document?.addEventListener?.('visibilitychange',scheduleThumbSweep);
 function mountPicture(target,e,lazy=true,compact=true){
  forgetThumb(target);target.exercise=e;target.gsCompactPicture=compact;target.replaceChildren();
  if(!e)return;
  if(lazy&&typeof window.IntersectionObserver==='function'){
   try{
    if(!thumbObserver)thumbObserver=new window.IntersectionObserver(entries=>{
     for(const {target:t,isIntersecting} of entries){
      if(!pendingThumbs.has(t))continue;
      // The first notification can arrive before a detached dialog is
      // mounted; leave the target registered until the deferred sweep.
      if(t.isConnected===false){scheduleThumbSweep();continue}
      if(isIntersecting&&!document.hidden)showThumb(t);
     }
    },{rootMargin:'140px'});
    target.classList.add('pv-thumb-pending');pendingThumbs.add(target);thumbObserver.observe(target);scheduleThumbSweep();return;
   }catch{forgetThumb(target)}
  }
  target.append(figure(e,false,null,compact));
 }
 draw.refreshThumbnails=scheduleThumbSweep;
 draw.thumbnail=(e,lazy=false)=>{
  const pic=node('div','thumb');
  pic.tabIndex=0;pic.setAttribute('role','button');
  pic.setAttribute('aria-label','Нажми для инструкции, удерживай для быстрого просмотра · '+e.name);
  mountPicture(pic,e,lazy);bindPreview(pic,item=>open({name:item.name},item));return pic;
 };
 draw.manualPicture=(heading,field,tracker)=>{
  const holder=node('div','manual-picture');
  const refresh=()=>{
   const e=lookup(field.name.value);holder.replaceChildren();
   holder.hidden=!e;if(e)holder.append(draw.thumbnail(e));
  };
  heading.prepend(holder);field.name.addEventListener('input',refresh);field.name.addEventListener('change',refresh);refresh();
  if(!tracker.manualEntry)return;
  field.box.classList.add('gs-manual-card');
  const mark=button('✓',()=>{
   const incomplete=field.sets.find(s=>!s.done);
   if(!field.name.value.trim()){field.name.focus();tracker.notice('Укажи название упражнения.');return}
   if(incomplete){(!incomplete.reps.value?incomplete.reps:incomplete.weight).focus();tracker.notice('Заполни повторы и вес для всех подходов.');return}
   field.sets.at(-1)?.mark.click();
  },'manual-mark');
  const paint=()=>{
   const all=!!field.name.value.trim()&&field.sets.length>0&&field.sets.every(s=>s.done);
   mark.setAttribute('aria-pressed',String(all));
   mark.setAttribute('aria-label',all?'Подходы заполнены · запустить отдых':'Заполнить все подходы');
  };
  heading.append(mark);
  const base=tracker.refresh;
  tracker.refresh=()=>{base();paint()};field.name.addEventListener('input',paint);field.name.addEventListener('change',paint);paint();
 };
 draw.bodyweight=name=>/вес тела/i.test(lookup(name)?.equipment||'');
 draw.live=(form,preview,draft,exercises,tracker)=>{
  const hero=node('div','hero'),total=node('strong','count'),progress=node('progress','progress');progress.max=1;progress.value=0;progress.setAttribute('aria-label','Прогресс упражнений');
  const equipment=node('span','equipment');
  hero.append(node('h3','heading',draft.title),equipment);
  if(typeof strengthBlockLabel==='function'&&draft.exercises?.some(e=>strengthBlockLabel(e.block)))hero.append(node('small','block-instruction','В блоке выполняй по одному подходу каждого упражнения по порядку. Отмечай упражнение после всех кругов; отдых можно запускать вручную.'));
  const meta=form.querySelector('details'),rest=form.querySelector('.rest-tracker');
  hero.append(tracker.dial);
  form.classList.add('pv-session','pv-inline');
  const focusBar=node('div','focus-bar'),focusStep=node('strong','focus-step'),mode=button('Все упражнения',()=>{focused=!focused;syncFocus()},'focus-mode'),
   controls=node('div','focus-nav'),prev=button('‹ Предыдущее',()=>shiftFocus(-1),'focus-prev'),next=button('Следующее ›',()=>shiftFocus(1),'focus-next'),
   previousResult=node('small','focus-previous');
  focusBar.append(focusStep,mode);controls.append(prev,next);
  let focused=!draft.exercises?.some(e=>typeof strengthBlockLabel==='function'&&strengthBlockLabel(e.block)),activeBox=null;
  const boxesFor=()=>Array.from(exercises.querySelectorAll('.journal-exercise'));
  const rowFor=box=>box.closest?.('.exercise-swipe')||box;
  function syncFocus(){
   const active=journalDraft===draft&&!form.classList.contains('pv-staged'),boxes=boxesFor();
   if(!boxes.includes(activeBox))activeBox=boxes.find(b=>!b.classList.contains('pv-finished'))||boxes[0]||null;
   const index=boxes.indexOf(activeBox),single=active&&focused&&index>=0;
   form.classList.toggle('pv-focused',single);focusBar.hidden=!active||!boxes.length;controls.hidden=!single;previousResult.hidden=!single||!activeBox?.previousResult;
   previousResult.textContent=single?activeBox?.previousResult||'':'';
   focusStep.textContent=single?'Упражнение '+(index+1)+' / '+boxes.length:'Все упражнения';
   mode.textContent=single?'Список':'По одному';mode.setAttribute('aria-pressed',String(single));
   prev.disabled=index<=0;next.disabled=index>=boxes.length-1;
   for(const b of boxes)rowFor(b).hidden=single&&b!==activeBox;
   // If the current row becomes visible, decode just its illustration.
   if(single)activeBox?.ensurePicture?.();
  }
  function shiftFocus(delta){
   const boxes=boxesFor(),i=boxes.indexOf(activeBox)+delta;if(i<0||i>=boxes.length)return;
   exercises.openSwipe?.close();activeBox=boxes[i];syncFocus();
  }
  tracker.showExerciseList=()=>{focused=false;syncFocus()};
  tracker.focusInvalid=box=>{if(journalDraft!==draft)return;activeBox=box;syncFocus()};
  form.replaceChildren(hero,total,progress,focusBar,previousResult,exercises,controls,rest,meta);
  const activate=()=>{
   if(journalDraft===draft)return true;
   if(journalBusy||journalDraft||!form.isConnected)return false;
   journalDraft=draft;draft.startedAt=Date.now();draft.date=dayKey(draft.startedAt);
   const date=meta.querySelector('input[type=date]');
   date.max=draft.date;date.value=draft.date;
   form.classList.remove('pv-staged');form.classList.add('gs-active-workout');
   launch.remove();
   const board=form.closest('.pv-board');
   const root=journalRoot();
   // Keep the current calendar and rows fixed while preventing another start.
   if(board){
    for(const b of board.querySelectorAll('button'))if(!form.contains(b))b.disabled=true;
    for(const child of root.children)if(child!==board)child.hidden=true;
   }else{
    for(const child of root.children)if(!child.contains(form))child.hidden=true;
   }
   tracker.persist?.();syncFocus();
   return true;
  };
  const launch=button('▶ Старт',activate,'start');
  if(preview){
   launch.setAttribute('aria-label',preview.label+' · '+draft.title);
   form.classList.add('pv-staged');hero.append(launch);
  }
  const baseRefresh=tracker.refresh;
  tracker.refresh=()=>{
   baseRefresh();
   const boxes=exercises.querySelectorAll('.journal-exercise');
   let completed=0,planned=0;
   boxes.forEach((box,i)=>{
    if(box.updateProgress?.(i))completed++;
    planned+=box.querySelectorAll('.set-mark').length;
   });
   const names=Array.from(boxes,box=>box.currentEquipment);
   equipment.textContent=[...new Set(names.flatMap(value=>value?.split(', ')||[]))].join(' · ')||'Силовая тренировка';
   total.replaceChildren(node('span','summary','Упражнения · '+completed+'/'+boxes.length),node('span','sets','Подходы · '+planned));
   progress.value=boxes.length?completed/boxes.length:0;syncFocus();
  };
  tracker.wholeExercise=true;
  tracker.decorateSet=(line,set,mark)=>{
   set.reps.inputMode='numeric';set.weight.inputMode='decimal';set.weight.placeholder='кг';
   const score=node('small','score');
   line.replaceChildren(set.reps,node('span','unit','повт.'),set.weight,node('span','unit','кг'),mark,score);
   mark.addEventListener('click',ev=>{
    if(!set.done&&(!set.reps.value||!set.reps.checkValidity()||set.weight.value===''||!set.weight.checkValidity())){
     ev.stopImmediatePropagation();
     const input=!set.reps.value||!set.reps.checkValidity()?set.reps:set.weight;
     input.focus();input.setCustomValidity(input===set.weight?'Укажи вес от 0 до 1000 кг. Без отягощения — 0.':'Укажи от 1 до 100 повторений.');
     input.reportValidity();input.setCustomValidity('');return;
    }
    if(!activate())ev.stopImmediatePropagation();
   },true);
  };
  tracker.decorateExercise=({box,name,sets,source},rows,index,addSet)=>{
   const extra=el('details',undefined,'pv-tools');
   const toggle=el('summary','•••');
   toggle.setAttribute('aria-label','Настройки упражнения');
   extra.append(toggle);
   while(box.firstChild!==rows)extra.append(box.firstChild);
   extra.open=!name.value||!!source.pending;
   extra.addEventListener('invalid',()=>extra.open=true,true);
   const title=node('strong','name'),picture=node('div','picture');
   bindPreview(picture,e=>open({name:name.value,sets:sets.length,reps:sets.find(s=>!s.done)?.reps.value??sets[0]?.reps.value,weight:sets.find(s=>!s.done)?.weight.value??sets[0]?.weight.value,restSeconds:source.restSeconds},e));
   box.addEventListener('invalid',()=>tracker.focusInvalid?.(box),true);
   const count=el('input');count.type='number';count.inputMode='numeric';count.min=1;count.max=10;count.step=1;
   count.value=sets.length;count.required=true;count.className='pv-quantity';
   const undo=button('↶',()=>{
    const last=sets.filter(s=>s.done).at(-1);if(last)last.mark.click();
   },'undo');
   const technique=button('Техника и результаты',()=>open({name:name.value,sets:sets.length,reps:source.target??sets[0]?.reps.value,weight:null},lookup(name.value)),'tech');
   extra.append(node('small','uniform-note','Повторы и вес на карточке применяются ко всем ещё не отмеченным подходам.'),technique);
   if(!name.value||source.pending){
    source.pending=true;
    const msg=node('div','feedback');
    msg.setAttribute('role','status');
    const save=button(draft.programRef?'Добавить в программу':'Добавить в тренировку',async()=>{
     const q=name.value.trim(),item=lookup(q);
     if(!q){msg.textContent='Введи название упражнения';name.focus();return}
     if(!item&&typeof findExercises==='function'&&findExercises(q,'all',true).length){
      msg.textContent='Выбери подходящий вариант из базы выше.';return;
     }
     if(item&&name.value!==item.name){
      name.value=item.name;name.dispatchEvent(new Event('change',{bubbles:true}));
      name.dispatchEvent(new Event('input',{bubbles:true}));
     }
     const first=sets[0];
     if(!count.checkValidity()||!first.reps.value||!first.reps.checkValidity()||!first.weight.checkValidity()){
      msg.textContent='Проверь подходы, повторения и вес.';return;
     }
     const exercise={name:name.value.trim(),sets:sets.length,reps:Number(first.reps.value),weight:first.weight.value===''?null:Number(first.weight.value)};
     if(draft.programRef){
      msg.textContent='Сохраняем…';
      if(!await journalRequest('ai_program_append',{...draft.programRef,exercise})){
       msg.textContent=$('journal-status').textContent||'Не удалось добавить. Попробуй ещё раз.';return;
      }
      const saved=journalData.aiPlan.days[draft.programRef.day];
      draft.programRef.revision=saved.revision??0;
      if(preview?.originalDay)Object.assign(preview.originalDay,saved);
      source.name=exercise.name;
     }
     source.pending=false;save.remove();msg.remove();if(extra.closeSettings)extra.closeSettings();else extra.open=false;
     tracker.refresh();tracker.notice(draft.programRef?'Добавлено в программу':'Добавлено в тренировку');
     form.dispatchEvent(new Event('change',{bubbles:true}));
    },'append');
    extra.append(msg,save);
   }
   box.replaceChildren(picture,title,count,node('span','times','×'),rows,undo,extra);
   journalSettings(extra,'Настройки упражнения');
   const resize=()=>{
    const n=Number(count.value),min=Math.max(1,sets.filter(s=>s.done).length);
    if(!Number.isInteger(n)||n<min||n>10)return;
    while(sets.length<n){
     const prev=sets.at(-1);
     addSet({reps:prev?.reps.value??'',weight:prev?.weight.value??''});
    }
    while(sets.length>n){
     let pos=sets.length-1;while(pos>=0&&sets[pos].done)pos--;
     if(pos<0)break;
     sets[pos].line.remove();sets.splice(pos,1);
    }
    tracker.refresh();tracker.persist?.();
   };
   count.addEventListener('input',resize);
   count.addEventListener('change',()=>{resize();count.value=sets.length});
   count.addEventListener('blur',()=>{count.value=sets.length});
   let lastName;
   box.updateProgress=i=>{
    if(lastName!==name.value){
     lastName=name.value;
     const e=lookup(lastName);
     box.currentEquipment=e?.equipment;
     if(held?.anchor===picture)releasePreview();
     picture.exercise=e||null;
     picture.tabIndex=picture.exercise?0:-1;
     picture.setAttribute('role',picture.exercise?'button':'presentation');
     picture.setAttribute('aria-label',picture.exercise?'Нажми для инструкции, удерживай для быстрого просмотра: '+e.name:'');
     if(e){
      mountPicture(picture,e,false);
      // Full-resolution frames only for the currently open focused exercise.
      box.ensurePicture=()=>{if(picture.gsCompactPicture&&picture.exercise===e)mountPicture(picture,e,false,false)};
     }else{forgetThumb(picture);picture.replaceChildren(node('span','num',String(i+1).padStart(2,'0')));box.ensurePicture=null}
    const past=typeof previousStrengthSets==='function'?previousStrengthSets(journalData?.sessions||[],lastName):[];const prior=past.at(-1);box.previousResult=prior&&Number.isFinite(prior.weight)&&Number.isFinite(prior.reps)?'Последний подход · '+prior.weight+' кг × '+prior.reps:'';
     title.textContent=e?.id==='smith-bench'?e.name:lastName||'Новое упражнение';
     const block=typeof strengthBlockLabel==='function'?strengthBlockLabel(source.block):'';
     if(block)title.append(node('small','block-label',block));
    }
    const done=sets.filter(s=>s.done).length,all=done>0&&done===sets.length;
    const current=sets.find(s=>!s.done)||sets.at(-1);
    if(current&&current!==box.lastSet&&!current.done&&box.lastSet?.done&&current.weight.value===''){
     current.weight.value=box.lastSet.weight.value;
    }
    box.lastSet=current;
    count.readOnly=all;count.min=Math.max(1,done);
    if(document.activeElement!==count)count.value=sets.length;
    count.setAttribute('aria-label','Количество подходов · '+lastName);
    undo.hidden=!done||all;
    undo.setAttribute('aria-label','Снять отметку с упражнения · '+lastName);
    box.classList.toggle('pv-finished',all);
    for(const [n,set] of sets.entries()){
     set.line.hidden=set!==current;
     if(set!==current)continue;
     const desc=lastName+', подход '+(n+1);
     set.reps.readOnly=set.weight.readOnly=all;
     set.reps.setAttribute('aria-label','Повторения · '+desc);
     set.weight.setAttribute('aria-label','Вес в кг · '+desc);
     set.mark.setAttribute('aria-label',(all?'Снять отметку с упражнения · ':'Завершить упражнение · ')+lastName);
     set.line.querySelector('.pv-score').textContent=done+'/'+sets.length;
    }
    return all;
   };
   name.addEventListener('change',tracker.refresh);
   name.addEventListener('input',tracker.refresh);
  };
 };
 // Plan dates and saved session dates are already calendar keys in the club timezone.
 draw.week=(root,plans,sessions,preferAI=false,onAction)=>{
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
   onAction?.(null);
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
   const staged=draw(detail,preview,'Начать тренировку',p.id==='ai'?{generatedAt:p.plan.generatedAt,day:i,revision:day.revision??0}:null,day);
   if(p.id==='ai')onAction?.(staged.addProgramExercise,staged);
   if(preview!==day)detail.append(button('Начать без прибавки',()=>startJournal(p.id==='ai'?journalData.aiPlan.days[i]:day,false),'return'));
  }
  board.append(cal,info,tabs,choices,detail);
  root.prepend(board);render();
  return board;
 };
 return draw;
})();

const gsProfileSettings=globalThis.document?.querySelector?.('#profile .profile-settings');
if(gsProfileSettings)journalSettings(gsProfileSettings,'Настройки клуба');
