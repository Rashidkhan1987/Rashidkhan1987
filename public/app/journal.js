'use strict';
let journalData=null,journalBusy=false,journalDraft=null,journalPlanDay=0,journalAIDay=0,journalAIEditing=false;
const journalRoot=()=>$('journal-content');
const jstatus=t=>{$('journal-status').textContent=t||''};
const jbutton=(text,fn,cls='secondary')=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b};
// Keep the controls inside their original form while displaying them in the
// native top layer (not inside a clipped swipe card). Older WebViews fall back
// to the existing expandable details without losing access to any field.
function journalSettings(details,title){
 const summary=details.querySelector?.('summary');
 if(!summary||typeof document==='undefined')return;
 const dialog=el('dialog',undefined,'gs-settings-sheet');
 if(typeof dialog.showModal!=='function')return;
 dialog.setAttribute('aria-label',title);
 const body=el('div',undefined,'gs-settings-body');
 for(const child of [...details.children])if(child!==summary)body.append(child);
 const head=el('div',undefined,'gs-settings-head');
 const close=jbutton('Готово',()=>dialog.close(),'gs-settings-close');
 head.append(el('strong',title),close);
 dialog.append(head,body);details.append(dialog);details.open=false;
 const show=()=>{
  if(dialog.open)return;
  details.open=true;
  try{dialog.showModal()}catch{details.open=false;return}
  summary.setAttribute('aria-expanded','true');
 };
 summary.setAttribute('aria-haspopup','dialog');summary.setAttribute('aria-expanded','false');
 summary.addEventListener('click',ev=>{ev.preventDefault();show()});
 dialog.addEventListener('close',()=>{details.open=false;summary.setAttribute('aria-expanded','false')});
 dialog.addEventListener('click',ev=>{if(ev.target===dialog&&ev.clientY<dialog.getBoundingClientRect().top)dialog.close()});
 details.addEventListener('invalid',show,true);
 details.openSettings=show;details.closeSettings=()=>dialog.open?dialog.close():details.open=false;
 details.settingsBody=body;
 return details;
}

function jfield(label,type,value,options={}){
 const wrap=el('label',label),input=el('input');input.type=type;input.value=value??'';input.required=options.required!==false;
 for(const [key,val] of Object.entries(options))if(key!=='required')input[key]=val;
 wrap.append(input);return {wrap,input};
}
// One open row per list. Only the explicit delete button commits the action.
function swipeExercise(container,box,requestRemoval){
 const shell=el('div',undefined,'exercise-swipe');
 const button=jbutton('Удалить',requestRemoval,'swipe-delete');
 const width=88;
 let drag=null,opened=false,suppress=false;
 const shift=x=>{
  box.style.transform='translateX('+x+'px)';
  button.style.transform='translateX('+(width+x)+'px)';
 };
 function settle(open){
  drag=null;opened=open;
  box.classList.toggle('swipe-moving',false);
  shift(open?-width:0);
  button.tabIndex=open?0:-1;
  button.setAttribute('aria-hidden',String(!open));
  if(open)container.openSwipe={shell,close:()=>settle(false)};
  else if(container.openSwipe?.shell===shell)container.openSwipe=null;
 }
 if(!container.swipeBound){
  container.swipeBound=true;
  container.addEventListener('pointerdown',ev=>{
   const active=container.openSwipe;
   if(active&&!active.shell.contains(ev.target))active.close();
  },true);
  container.addEventListener('keydown',ev=>{if(ev.key==='Escape')container.openSwipe?.close()});
 }
 shell.append(box,button);
 button.tabIndex=-1;button.setAttribute('aria-hidden','true');
 box.addEventListener('pointerdown',ev=>{
  suppress=false;
  if(journalBusy||ev.button!==0||ev.isPrimary===false||ev.target.closest('.ex-groups,.ex-results,input,select,textarea,button,.pv-tools[open],dialog')||ev.target.type==='text')return;
  drag={id:ev.pointerId,x:ev.clientX,y:ev.clientY,active:false};
 });
 box.addEventListener('pointermove',ev=>{
  if(!drag||drag.id!==ev.pointerId)return;
  const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
  if(!drag.active){
   if(Math.max(Math.abs(dx),Math.abs(dy))<10)return;
   if(Math.abs(dx)<1.4*Math.abs(dy)||(!opened&&dx>0)||box.querySelector('[aria-expanded="true"].pv-picture')){
    drag=null;return;
   }
   drag.active=true;suppress=true;
   box.classList.toggle('swipe-moving',true);
   box.setPointerCapture?.(ev.pointerId);
  }
  shift(Math.min(0,Math.max(-width,(opened?-width:0)+dx)));
 });
 box.addEventListener('pointerup',ev=>{
  if(!drag||drag.id!==ev.pointerId)return;
  const dx=ev.clientX-drag.x;
  if(drag.active)settle(opened?dx<30:dx<=-36);
  else drag=null;
 });
 for(const type of ['pointercancel','lostpointercapture'])box.addEventListener(type,ev=>{
  if(drag?.id===ev.pointerId&&(ev.target===box||type==='pointercancel'))settle(opened);
 });
 box.addEventListener('click',ev=>{
  if(ev.detail===0||(!suppress&&!opened))return;
  ev.preventDefault();ev.stopImmediatePropagation();
  if(!suppress)settle(false);
  suppress=false;
 },true);
 return shell;
}
async function removePreviewExercise(ref,sourceName,originalDay){
 const plan=journalData?.aiPlan,day=plan?.days?.[ref.day];
 if(!day||plan.generatedAt!==ref.generatedAt||ref.revision!==(day.revision??0)){
  jstatus('Программа изменилась. Открой её заново.');return false;
 }
 const exercises=day.exercises.filter(x=>x.name!==sourceName);
 if(!exercises.length){jstatus('В программе должно остаться хотя бы одно упражнение.');return false}
 if(exercises.length!==day.exercises.length-1){jstatus('Не удалось определить упражнение. Открой программу заново.');return false}
 if(!await journalRequest('ai_program_save_day',{...ref,exercises}))return false;
 const saved=journalData.aiPlan.days[ref.day];
 ref.revision=saved.revision??0;
 // The calendar holds references to the original days until the next dashboard render.
 if(originalDay)Object.assign(originalDay,saved);
 jstatus('Упражнение удалено из программы.');
 return true;
}
// Optional block IDs are attached only to prescriptions, not personal diary records.
function strengthBlockLabel(block){
 return typeof block==='string'&&/^[SC](?:[1-9]|1[0-2])$/.test(block)?(block[0]==='S'?'Суперсет ':'Круг ')+block.slice(1):'';
}
function validStrengthBlocks(rows){
 const groups=new Map();
 rows.forEach((x,i)=>{if(x.block){const list=groups.get(x.block)||[];list.push({i,sets:x.sets});groups.set(x.block,list)}});
 for(const [id,items] of groups){
  if(!strengthBlockLabel(id)||items.length<(id[0]==='S'?2:3)||items.length>(id[0]==='S'?2:6)||items.some((x,i)=>x.i!==items[0].i+i||x.sets!==items[0].sets))return false;
 }
 return true;
}
function trainingFields(container,initial,planMode,tracker=null,blockMode=false,quick=null){
 const fields=[];let blockBuilder=null,bulkOpen=false,bulkSync=()=>{},batching=false;
 const changed=()=>{if(quick)fields.forEach(f=>f.refreshCompact?.());if(!batching)quick?.changed?.()};const defaults=()=>quick?.defaults?.()||{sets:3,reps:10};
 const planNotice=planMode?el('p','','status plan-editor-notice'):null;
 const notify=message=>{if(planNotice)planNotice.textContent=message};
 const keyOf=name=>typeof resolveExercise==='function'?resolveExercise(name)?.id||name.trim().toLowerCase():name.trim().toLowerCase();
 function refreshOrder(){
  if(!planMode)return;
  fields.forEach((f,i)=>{f.number.textContent='Упражнение '+(i+1);f.up.disabled=i===0;f.down.disabled=i===fields.length-1;
   f.refreshCompact?.();if(f.blockHint){const label=strengthBlockLabel(f.block);f.blockHint.textContent=label;f.blockHint.hidden=!label;f.ungroup.hidden=!label;f.box.classList.toggle('plan-group-member',!!label)}
  });blockBuilder?.refresh();bulkSync();
 }
 function move(field,index){
  const from=fields.indexOf(field);if(from<0||index<0||index>=fields.length||index===from)return;
  if(blockMode){
   const next=fields.slice();next.splice(from,1);next.splice(index,0,field);
   if(!validStrengthBlocks(next.map(f=>({block:f.block,sets:Number(f.count.value)})))){notify('Сначала разъедини блок или выровняй подходы, чтобы изменить порядок.');return}
  }
  fields.splice(from,1);fields.splice(index,0,field);
  container.insertBefore(field.box,fields[index+1]?.box||add);refreshOrder();changed();
 }
 function setExercise(field,entry){
  const value=field.name.value;
  field.name.value=entry.name;
  if(value.trim()&&keyOf(value)!==keyOf(entry.name))field.weight.value='';
  for(const type of ['change','input'])field.name.dispatchEvent?.(new Event(type,{bubbles:true}));
 }
 function openBatch(){
  const blanks=fields.filter(f=>!f.name.value.trim());
  const named=fields.filter(f=>f.name.value.trim());
  const remaining=40-named.reduce((n,f)=>n+(Number(f.count.value)||0),0);
  const preset=defaults(),capacity=Math.min(12-named.length,Math.floor(remaining/preset.sets));
  if(capacity<1){notify('Лимит: до 12 упражнений и 40 подходов в день. Уменьши число подходов или упражнений.');return}
  if(typeof openExerciseSelection!=='function')return;
  openExerciseSelection({limit:capacity,allowCustom:!!quick,exclude:named.map(f=>keyOf(f.name.value)),onApply:items=>{
   if(journalBusy||typeof coachBusy!=='undefined'&&coachBusy||container.isConnected===false)return false;
   batching=true;items.forEach((entry,i)=>{
    const blank=blanks[i];
    if(blank){blank.count.value=preset.sets;blank.reps.value=preset.reps;blank.weight.value='';setExercise(blank,entry)}
    else addExercise({name:entry.name,sets:preset.sets,reps:preset.reps,weight:null});
   });
   batching=false;changed();notify('Добавлено: '+items.length+'. Проверь подходы и повторы перед сохранением.');return true;
  }});
 }
 function addExercise(x={}){
  if(fields.length>=12){tracker?.notice('В одной тренировке может быть до 12 упражнений.');return}
  const box=el('div',undefined,'journal-exercise'),heading=el('div',undefined,'section-title');
  const field={box,source:x,sets:[],block:blockMode&&strengthBlockLabel(x.block)?x.block:null};fields.push(field);
  let row=box;
  const remove=async()=>{
   if(tracker?.beforeRemove&&!(await tracker.beforeRemove(field)))return;
   const index=fields.indexOf(field);
   if(index<0)return;
   if(blockMode&&field.block){for(const f of fields)if(f.block===field.block)f.block=null;notify('Блок разъединён после удаления упражнения.')}
   fields.splice(index,1);container.openSwipe?.close();row.remove();refreshOrder();tracker?.refresh();tracker?.persist?.();changed();
  };
  const requestRemoval=()=>{
   if(journalBusy||quick&&coachBusy)return;
   if(quick){if(typeof confirmCoach==='function')confirmCoach('Убрать упражнение из черновика? Назначенная программа пока не изменится.',remove);else remove();return}
   if(tracker?.confirmPlanRemoval?.(field))journalConfirm('Удалить упражнение из сохранённой программы?',remove);
   else if(tracker&&field.sets.some(s=>s.done))journalConfirm('Убрать упражнение и его выполненные подходы из текущей тренировки?',remove);
   else remove();
  };
  field.number=el('h3','Упражнение');
  const removeButton=jbutton('Убрать',requestRemoval,'text-button');
  heading.append(field.number);if(!quick)heading.append(removeButton);box.append(heading);
  const exercise=jfield('Название','text',x.name,{maxLength:60,placeholder:'Например, жим лёжа'});field.name=exercise.input;
  // Untouched rows must not invalidate the completed part of the session.
  if(tracker){
   field.name.required=false;
   field.name.pattern='.*\\S.*';
   field.name.addEventListener('change',()=>{field.name.value=field.name.value.trim()});
  }
  box.append(exercise.wrap);
  const picker=typeof exercisePicker==='function'?exercisePicker(exercise.input):null;
  if(picker&&!quick)box.append(picker);
  if(planMode){
   const grid=el('div',undefined,'journal-fields');
   const preset=defaults();
   const sets=jfield('Подходы','number',x.sets??preset.sets,{min:1,max:10,step:1}),reps=jfield('Повторения','number',x.reps??preset.reps,{min:1,max:100,step:1}),weight=jfield('Вес, кг','number',x.weight??'',{min:0,max:1000,step:0.01,required:false,placeholder:'—'});
   const rest=jfield('Отдых, сек','number',x.restSeconds??'',{min:0,max:600,step:1,required:false,placeholder:'—'});
   Object.assign(field,{count:sets.input,reps:reps.input,weight:weight.input,rest:rest.input});grid.append(sets.wrap,reps.wrap,weight.wrap,rest.wrap);box.append(grid);
   box.className+=' plan-sort-row';
   let original=field.name.value;
   field.name.addEventListener('change',()=>{if(original.trim()&&keyOf(original)!==keyOf(field.name.value))field.weight.value='';original=field.name.value});
   const actions=el('div',undefined,'plan-row-actions'),handle=jbutton('⠿',()=>{},'plan-drag-handle');
   handle.setAttribute('aria-label','Перетащить упражнение');
   field.up=jbutton('↑',()=>move(field,fields.indexOf(field)-1),'plan-move');field.up.setAttribute('aria-label','Переместить выше');
   field.down=jbutton('↓',()=>move(field,fields.indexOf(field)+1),'plan-move');field.down.setAttribute('aria-label','Переместить ниже');
   let dragging=null;
   handle.addEventListener('pointerdown',ev=>{if(ev.button!==0||ev.isPrimary===false)return;dragging=ev.pointerId;handle.setPointerCapture?.(ev.pointerId);box.classList.toggle('plan-dragging',true);ev.preventDefault()});
   handle.addEventListener('pointerup',ev=>{
    if(dragging!==ev.pointerId)return;
    const i=fields.findIndex(f=>{const r=f.box.getBoundingClientRect();return ev.clientY>=r.top&&ev.clientY<=r.bottom});
    if(i>=0)move(field,i);stop();
   });
   const stop=()=>{dragging=null;box.classList.toggle('plan-dragging',false)};
   for(const event of ['pointercancel','lostpointercapture'])handle.addEventListener(event,stop);
   actions.append(handle,field.up,field.down);
   if(typeof openExerciseSelection==='function')actions.append(jbutton('Заменить',()=>{
    openExerciseSelection({limit:1,allowCustom:!!quick,single:true,title:'Заменить упражнение',exclude:fields.filter(f=>f!==field).map(f=>keyOf(f.name.value)),onApply:items=>{if(container.isConnected===false)return false;setExercise(field,items[0]);changed();return true}});
   },'text-button'));
   if(blockMode){
    field.blockHint=el('span',undefined,'plan-block-label');
    field.ungroup=jbutton('Разъединить',()=>{const group=field.block;if(!group)return;for(const f of fields)if(f.block===group)f.block=null;refreshOrder();changed();notify('Блок разъединён.');},'text-button');
    if(!quick)actions.append(field.blockHint);actions.append(field.ungroup);
   }
   if(quick){
    box.className+=' plan-quick-row';heading.className+=' plan-quick-tools';exercise.wrap.className='plan-quick-name';
    exercise.input.setAttribute('aria-label','Название упражнения');
    const thumb=el('div',undefined,'plan-quick-thumb');
    const updateThumb=()=>{
     const custom=typeof coachCustomExercises==='function'?coachCustomExercises().find(e=>e.name===field.name.value):null;
     const e=typeof resolveExercise==='function'?resolveExercise(field.name.value):null;
     thumb.replaceChildren();if(custom&&typeof coachCustomThumb==='function'){thumb.append(coachCustomThumb(custom));return}
     if(e&&typeof programView!=='undefined'&&programView.thumbnail)thumb.append(programView.thumbnail(e,true));
     else thumb.append(el('span','—','muted'));
    };updateThumb();box.append(thumb);
    const compact=el('div',undefined,'plan-compact-head'),summary=jbutton('',()=>openSummary(),'plan-compact-summary'),summaryName=el('strong'),summaryMetrics=el('small'),chevron=el('span','⌄','plan-compact-chevron'),swipeDelete=jbutton('Удалить',requestRemoval,'plan-compact-delete');
    swipeDelete.hidden=true;summary.append(summaryName,summaryMetrics,chevron);compact.append(handle,summary,swipeDelete);box.append(compact);
    const options=el('div',undefined,'plan-quick-options');options.hidden=true;
    function expand(open){
     if(open)for(const other of fields)if(other!==field)other.setExpanded?.(false);
     field.expanded=open;exercise.wrap.hidden=!open;grid.hidden=!open;summary.setAttribute('aria-expanded',String(open));box.classList.toggle('plan-compact-open',open);
     if(!open){options.hidden=true;menu?.setAttribute('aria-expanded','false')}
    }
    field.setExpanded=expand;field.refreshCompact=()=>{
     summaryName.textContent=String(field.name.value||'').trim()||'Новое упражнение';
     summaryMetrics.textContent=(field.count.value||'—')+' × '+(field.reps.value||'—')+(field.weight.value!==''?' · '+field.weight.value+' кг':'')+(field.rest.value!==''?' · '+field.rest.value+' сек':'');
     if(field.block)summaryMetrics.textContent=strengthBlockLabel(field.block)+' · '+summaryMetrics.textContent;
    };
    // Pointer movement never deletes by itself; the explicit action confirms.
    let gesture=null,swiped=false;
    summary.addEventListener('pointerdown',ev=>{gesture=ev.pointerType==='mouse'||ev.isPrimary===false?null:{id:ev.pointerId,x:ev.clientX,y:ev.clientY};swiped=false});
    summary.addEventListener('pointercancel',()=>{gesture=null});
    summary.addEventListener('pointerup',ev=>{if(!gesture||ev.pointerId!==gesture.id)return;const dx=ev.clientX-gesture.x,dy=ev.clientY-gesture.y;gesture=null;if(dx<-55&&Math.abs(dx)>1.5*Math.abs(dy)){swiped=true;for(const f of fields)f.hideSwipe?.();swipeDelete.hidden=false}});
    field.hideSwipe=()=>{swipeDelete.hidden=true};
    // The regular tap remains usable after the browser's synthetic click.
    const openSummary=()=>{if(swiped){swiped=false;return}if(!swipeDelete.hidden){swipeDelete.hidden=true;return}expand(!field.expanded)};
    if(picker)options.append(picker);
    if(field.blockHint)box.append(field.blockHint);
    const duplicate=jbutton('Копировать упражнение',()=>{
     if(coachBusy||fields.length>=12||fields.reduce((n,f)=>n+(Number(f.count.value)||0),0)+Number(field.count.value)>40){notify('Лимит: до 12 упражнений и 40 подходов в день.');return}
     if(!field.name.value.trim()){notify('Укажи название упражнения.');return}
     const index=fields.indexOf(field),copy=addExercise({name:field.name.value,sets:field.count.value,reps:field.reps.value,weight:field.weight.value,restSeconds:field.rest.value});
     if(copy){const target=field.block?fields.map(f=>f.block).lastIndexOf(field.block)+1:index+1;move(copy,Math.min(target,fields.length-1));copy.setExpanded?.(true);changed()}
    },'secondary');
    options.append(actions,duplicate,removeButton);
    const menu=jbutton('⋯',()=>{const open=options.hidden;if(open)expand(true);options.hidden=!open;menu.setAttribute('aria-expanded',String(open))},'plan-quick-menu');
    menu.setAttribute('aria-label','Настройки упражнения');menu.setAttribute('aria-expanded','false');heading.append(menu);
    field.selected=false;
    field.choose=jbutton('○',()=>{field.selected=!field.selected;bulkSync()},'plan-quick-select');
    field.choose.hidden=true;field.choose.setAttribute('aria-label','Выбрать упражнение');heading.append(field.choose);
    box.append(options);
    if(quick.previous){
     const hint=el('small','','plan-previous-weight'),take=jbutton('Подставить',()=>{
      const last=quick.previous(field.name.value);if(!last||coachBusy||field.weight.value!=='')return;
      field.weight.value=String(last.weight);changed();field.refreshPrevious()
     },'text-button');
     const previous=el('div',undefined,'plan-previous-row');previous.append(hint,take);box.append(previous);
     field.refreshPrevious=()=>{const last=quick.previous(field.name.value);previous.hidden=!last;if(last){hint.textContent='Последний подход: '+last.weight+' кг × '+last.reps+' · '+last.date.split('-').reverse().join('.');take.hidden=field.weight.value!==''}};
     field.refreshPrevious();
    }
    field.refreshCompact();expand(fields.length===1||!x.name);
    field.name.addEventListener('input',()=>{if(original.trim()&&keyOf(original)!==keyOf(field.name.value)){field.weight.value='';original=field.name.value}updateThumb();field.refreshPrevious?.();changed();bulkSync()});
    field.name.addEventListener('invalid',()=>field.setExpanded?.(true));
    field.name.addEventListener('change',()=>{updateThumb();field.refreshPrevious?.();changed();bulkSync()});
    for(const input of [field.count,field.reps,field.weight,field.rest]){
     input.inputMode=input===field.weight?'decimal':'numeric';input.addEventListener('invalid',()=>field.setExpanded?.(true));
     input.addEventListener('input',()=>{changed();field.refreshPrevious?.()});input.addEventListener('change',()=>{changed();field.refreshPrevious?.()});
    }
   }else box.append(actions);
  }else{
   const rows=el('div',undefined,'journal-sets');box.append(rows);
   const addSet=(s={})=>{
    if(field.sets.length>=10)return;
    const line=el('div',undefined,'journal-set');
    const reps=jfield('Повт.','number',s.reps??'',{min:1,max:100,step:1}),weight=jfield('Кг','number',s.weight??'',{min:0,max:1000,step:0.01});
    const set={reps:reps.input,weight:weight.input,done:!tracker};field.sets.push(set);
    const removeSet=()=>{
     const index=field.sets.indexOf(set);
     if(index<0)return;
     field.sets.splice(index,1);line.remove();
     if(tracker)field.name.required=field.sets.some(s=>s.done);
     tracker?.refresh();tracker?.persist?.();
    };
    line.append(reps.wrap,weight.wrap,jbutton('×',()=>{
     if(tracker&&set.done)journalConfirm('Убрать выполненный подход?',removeSet);
     else removeSet();
    },'journal-remove'));rows.append(line);
    if(tracker){
     reps.input.required=false;weight.input.required=false;
     // Only an explicitly manual workout counts copied rows without a check-in.
     set.manual=tracker.manualEntry||!tracker.decorateSet&&(s.manual===true||(s.reps===undefined&&s.weight===undefined));
     const valid=()=>!!reps.input.value&&weight.input.value!==''&&reps.input.checkValidity()&&weight.input.checkValidity();
     const paint=done=>{
      set.done=done;
      field.name.required=field.sets.some(s=>s.done);
      mark.textContent=tracker.manualEntry?(done?'✓ Учтён · начать отдых':'Заполни повторения и вес'):tracker.decorateSet?'✓':done?'✓ Выполнено':'✓ Подход';
      line.classList.toggle('done',done);
      mark.setAttribute('aria-pressed',String(done));
     };
     const mark=jbutton('✓ Подход',()=>{
      if(set.done&&!tracker.manualEntry){
       if(tracker.wholeExercise){
        for(const row of field.sets)row.paint(false);
        tracker.undo(box);
       }else{paint(false);tracker.undo(mark)}
       return;
      }
      if(!valid()){if(tracker.decorateSet)(!reps.input.value||!reps.input.checkValidity()?reps.input:weight.input).focus();tracker.notice('Укажи фактические повторения и вес (0 кг без отягощения).');return}
      if(tracker.wholeExercise){
       // The card shows one pair of inputs. Keep already logged sets from older drafts.
       for(const row of field.sets){
        if(row.done)continue;
        row.reps.value=set.reps.value;row.weight.value=set.weight.value;
        row.paint(true);
       }
       tracker.complete(box,x.restSeconds);
       if(typeof gsUI!=='undefined')gsUI.feedback('light');else try{tg?.HapticFeedback?.impactOccurred('light')}catch{}
      }else{paint(true);tracker.complete(mark,x.restSeconds);if(typeof gsUI!=='undefined')gsUI.feedback('light')}
     },'set-mark');
     line.append(mark);
     set.mark=mark;set.line=line;set.paint=paint;
     tracker.decorateSet?.(line,set,mark);
     set.syncManual=()=>{if(tracker.manualEntry)paint(valid())};
     paint((tracker.manualEntry||s.done===true)&&valid());
     const edit=()=>{
      const wasDone=set.done;
      paint(set.manual&&valid());
      if(wasDone&&!set.done)tracker.undo(mark);
      else tracker.refresh();
      if(set.done&&!wasDone)tracker.notice('Подход учтён. Для запуска таймера нажми ▶.');
     };
     reps.input.addEventListener('input',edit);weight.input.addEventListener('input',edit);
    }

   };
   (Array.isArray(x.sets)?x.sets:[tracker?.decorateSet?{reps:8}:{}]).forEach(addSet);box.append(jbutton('＋ Подход',()=>{
    const prev=field.sets.at(-1);addSet(prev?{manual:true,reps:prev.reps.value,weight:prev.weight.value}:{});tracker?.refresh();tracker?.persist?.();
   },'text-button'));
   if(tracker){
    const last=el('p','','muted'),fill=jbutton('Взять вес и повторы',()=>{
     const previous=tracker.previous(exercise.input.value);
     field.sets.forEach((set,i)=>{
      const value=previous[i]||previous.at(-1);
      if(value&&!set.done){set.weight.value=value.weight;set.reps.value=value.reps;set.syncManual()}
     });
     tracker.refresh();tracker.persist?.();
    },'text-button');
    const hint=el('p','','muted');
    let original=exercise.input.value;
    const replace=()=>{
     if(original===exercise.input.value)return;
     if(original.trim()&&field.sets.some(s=>s.done&&!s.manual)){exercise.input.value=original;tracker.notice('Для замены сначала сними отметки выполненных подходов.');return}
     original=exercise.input.value;x.fixed=false;
     if(x.progress)for(const set of field.sets)if(Number(set.reps.value)===x.target)set.reps.value=x.baseReps;
     x.target=null;delete x.progress;delete x.baseReps;
     const prev=tracker.previous(original);
     field.sets.forEach((s,i)=>{if(s.done||s.manual||(!x.name&&s.weight.value!==''))return;s.weight.value=(prev[i]||prev.at(-1))?.weight??''});
    };
    exercise.input.addEventListener('change',replace);
    exercise.input.addEventListener('input',()=>{if(original.trim()&&field.sets.some(s=>s.done&&!s.manual))exercise.input.value=original});
    const update=()=>{
     const previous=tracker.previous(exercise.input.value);
     const info=x.progress&&original===exercise.input.value?{text:x.progress+' · Можно изменить',color:'#bdf75b'}:strengthHint(journalData?.sessions||[],exercise.input.value,field.sets.length,x.target,x.fixed);
     hint.hidden=!info;if(info){hint.textContent=info.text;if(hint.style)hint.style.color=info.color}
     last.hidden=fill.hidden=!previous.length;
     last.textContent='В прошлый раз · '+previous.map(s=>s.weight+' кг × '+s.reps).join(' / ');
    };
    exercise.input.addEventListener('input',update);exercise.input.addEventListener('change',update);
    update();box.insertBefore(hint,rows);box.insertBefore(last,rows);
    box.insertBefore(fill,rows);
    tracker.decorateExercise?.(field,rows,fields.length-1,addSet);
   }
  }
  if(tracker&&!tracker.decorateExercise&&typeof programView==='function'&&programView.manualPicture)programView.manualPicture(heading,field,tracker);
  if(tracker)row=swipeExercise(container,box,requestRemoval);
  container.insertBefore(row,add);refreshOrder();
  return field;
 }
 if(tracker?.manualEntry)tracker.manualRows=()=>{
  let incomplete=null;
  for(const f of fields)for(const s of f.sets){
   s.syncManual();
   if(!incomplete&&s.done&&!f.name.value.trim())incomplete={input:f.name,message:'Укажи название упражнения.'};
   if(!incomplete&&!s.done&&(s.reps.value!==''||s.weight.value!=='')){
    incomplete={input:s.reps.value===''?s.reps:s.weight,message:'Заполни повторы и вес или убери неполный подход. Без отягощения укажи 0 кг.'};
   }
  }
  return incomplete;
 };
 if(tracker)tracker.snapshot=()=>fields.map(f=>({name:f.name.value,pending:f.source.pending,initial:f.source.initial,target:f.source.target,fixed:f.source.fixed,progress:f.source.progress,baseReps:f.source.baseReps,...(strengthBlockLabel(f.source.block)?{block:f.source.block}:{}),...(Number.isInteger(f.source.restSeconds)?{restSeconds:f.source.restSeconds}:{}),sets:f.sets.map(s=>({weight:s.weight.value,reps:s.reps.value,done:s.done,manual:s.manual}))}));
 const add=jbutton(planMode?'＋ Вручную':'＋ Упражнение',()=>{
  if(planMode&&fields.length>=12){notify('В одной тренировке может быть до 12 упражнений.');return}
  const blank=tracker&&fields.find(f=>!f.name.value.trim()||(!journalDraft&&f.source.pending));
  const target=blank||addExercise();
  tracker?.refresh();changed();
  if(planMode&&target){target.setExpanded?.(true);target.name.focus?.();}
  if(!target||!tracker)return;
  const tools=target.box.querySelector?.('.pv-tools');
  if(tools){if(tools.openSettings)tools.openSettings();else tools.open=true;}
  target.name.focus?.();
 },'secondary');container.append(add);
 if(planMode){container.className+=' plan-edit-exercises';if(typeof openExerciseSelection==='function')container.append(jbutton('＋ Из библиотеки',openBatch,'primary'));container.append(planNotice)}
 if(tracker)tracker.openExercise=()=>add.click();
 (initial?.length?initial:[{}]).forEach(addExercise);
 if(blockMode){
  const groupPanel=el('div',undefined,'plan-block-panel'),controls=el('div',undefined,'plan-block-controls');
  controls.hidden=true;
  const toggle=jbutton('＋ Суперсет / круг',()=>{controls.hidden=!controls.hidden;if(!controls.hidden)refreshStart();toggle.setAttribute('aria-expanded',String(!controls.hidden));},'secondary');toggle.setAttribute('aria-expanded','false');
  const type=el('select'),start=el('select'),length=el('select');
  type.setAttribute('aria-label','Формат блока');start.setAttribute('aria-label','Первое упражнение блока');length.setAttribute('aria-label','Число упражнений в блоке');
  const addOption=(select,value,label)=>{const o=el('option',label);o.value=String(value);select.append(o)};
  addOption(type,'S','Суперсет');addOption(type,'C','Круговая');type.value='S';
  const refreshLength=()=>{const n=type.value==='C'?3:2,max=type.value==='C'?6:2;length.replaceChildren();for(let i=n;i<=max;i++)addOption(length,i,i+' упражнения');length.value=String(n);};
  const refreshStart=()=>{const value=start.value;start.replaceChildren();for(let i=0;i<fields.length;i++)addOption(start,i,(i+1)+' · '+(fields[i].name.value.trim()||'Без названия'));start.value=fields[Number(value)]?String(Number(value)):'0';};
  refreshLength();refreshStart();type.addEventListener('change',refreshLength);
  const apply=jbutton('Объединить',()=>{
   const kind=type.value,at=Number(start.value),n=Number(length.value),members=fields.slice(at,at+n);
   if(!['S','C'].includes(kind)||!Number.isInteger(at)||at<0||!Number.isInteger(n)||members.length!==n||(kind==='S'?n!==2:n<3||n>6)){notify('Выбери подряд 2 упражнения для суперсета или 3–6 для круга.');return}
   if(members.some(f=>f.block||!f.name.value.trim())){notify('Укажи названия и разъедини существующие блоки в выбранном диапазоне.');return}
   if(members.some(f=>!Number.isInteger(Number(f.count.value))||Number(f.count.value)<1||Number(f.count.value)>10||Number(f.count.value)!==Number(members[0].count.value))){notify('У всех упражнений блока должно быть одинаковое число подходов.');return}
   const used=new Set(fields.map(f=>f.block));let index=1;while(used.has(kind+index))index++;
   if(index>12){notify('Слишком много блоков.');return}
   members.forEach(f=>f.block=kind+index);refreshOrder();changed();controls.hidden=true;toggle.setAttribute('aria-expanded','false');notify(strengthBlockLabel(kind+index)+' создан. Один подход каждого упражнения = один круг.');
  },'primary');
  controls.append(el('p','Выбери подряд упражнения с одинаковым числом подходов.','muted'),type,start,length,apply);groupPanel.append(toggle,controls);container.append(groupPanel);
  blockBuilder={refresh:refreshStart};refreshOrder();
 }
 if(quick){
  const panel=el('div',undefined,'plan-quick-bulk'),toggle=jbutton('Изменить несколько',()=>{bulkOpen=!bulkOpen;controls.hidden=!bulkOpen;toggle.setAttribute('aria-expanded',String(bulkOpen));if(!bulkOpen)fields.forEach(f=>f.selected=false);bulkSync()},'secondary');
  toggle.setAttribute('aria-expanded','false');
  const controls=el('div',undefined,'plan-quick-bulk-body');controls.hidden=true;
  const selectAll=jbutton('Выбрать все',()=>{const named=fields.filter(f=>f.name.value.trim());const all=named.every(f=>f.selected);named.forEach(f=>f.selected=!all);bulkSync()},'secondary');
  const count=el('small','','muted'),bulkNotice=el('p','','status'),grid=el('div',undefined,'journal-fields');
  const sets=jfield('Подходы','text','',{inputMode:'numeric',maxLength:2,required:false,placeholder:'—'}),reps=jfield('Повторы','text','',{inputMode:'numeric',maxLength:3,required:false,placeholder:'—'}),weight=jfield('Вес, кг','text','',{inputMode:'decimal',maxLength:7,required:false,placeholder:'—'});
  for(const x of [sets,reps,weight])x.input.setAttribute('aria-label','Массово: '+x.wrap.textContent);
  grid.append(sets.wrap,reps.wrap,weight.wrap);
  const apply=jbutton('Применить к выбранным',()=>{
   const chosen=fields.filter(f=>f.selected&&f.name.value.trim());
   const valid=(v,min,max,integer=true)=>v===''||Number.isFinite(Number(v))&&Number(v)>=min&&Number(v)<=max&&(integer?Number.isInteger(Number(v)):Math.abs(Number(v)*100-Math.round(Number(v)*100))<1e-6);
   const a=String(sets.input.value).trim(),b=String(reps.input.value).trim(),w=String(weight.input.value).trim().replace(',','.');
   if(!chosen.length||(!a&&!b&&!w)||!valid(a,1,10)||!valid(b,1,100)||!valid(w,0,1000,false)){bulkNotice.textContent='Выбери упражнения и проверь параметры.';return}
   const proposal=fields.map(f=>({block:f.block,sets:chosen.includes(f)&&a!==''?Number(a):Number(f.count.value)}));
   if(proposal.reduce((n,x)=>n+x.sets,0)>40||!validStrengthBlocks(proposal)){bulkNotice.textContent='До 40 подходов в день. Для блока выбери все упражнения с одинаковым числом подходов.';return}
   for(const f of chosen){if(a!=='')f.count.value=a;if(b!=='')f.reps.value=b;if(w!=='')f.weight.value=w;f.selected=false;f.refreshPrevious?.()}
   sets.input.value=reps.input.value=weight.input.value='';bulkNotice.textContent='';controls.hidden=true;bulkOpen=false;toggle.setAttribute('aria-expanded','false');bulkSync();changed();notify('Изменено упражнений: '+chosen.length+'.');
  },'primary');
  // Hidden tools are never part of assignment validation.
  for(const input of [sets.input,reps.input,weight.input]){input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();apply.click()}});input.disabled=true}
  bulkSync=()=>{
   const named=fields.filter(f=>f.name.value.trim()),selected=named.filter(f=>f.selected);
   for(const f of fields){f.choose.hidden=!bulkOpen;f.choose.disabled=!f.name.value.trim();f.choose.textContent=f.selected?'✓':'○';f.choose.setAttribute('aria-pressed',String(f.selected));f.box.classList.toggle('plan-quick-selected',bulkOpen&&f.selected)}
   count.textContent='Выбрано '+selected.length+' из '+named.length;selectAll.textContent=named.length&&selected.length===named.length?'Снять выбор':'Выбрать все';apply.disabled=!selected.length;
   // Keep temporary fields enabled only while editing; invalid values are handled by Apply.
   for(const input of [sets.input,reps.input,weight.input])input.disabled=!bulkOpen;
  };
  controls.append(selectAll,count,grid,el('small','Пустое поле не меняет значение.','muted'),bulkNotice,apply);panel.append(toggle,controls);container.insertBefore(panel,fields[0]?.box||add);bulkSync();
 }
 const read=()=>fields.map(f=>planMode?{name:f.name.value,sets:Number(f.count.value),reps:Number(f.reps.value),weight:f.weight.value===''?null:Number(f.weight.value),...(f.rest?.value!==''&&f.rest?.value!==undefined?{restSeconds:Number(f.rest.value)}:{}),...(blockMode&&f.block?{block:f.block}:{})}:{name:f.name.value,sets:f.sets.filter(s=>!tracker||s.done).map(s=>({reps:Number(s.reps.value),weight:s.weight.value===''?null:Number(s.weight.value)}))});
 if(planMode)read.openBatch=openBatch;
 if(quick?.previous){
  read.refreshPrevious=()=>{for(const f of fields)f.refreshPrevious?.()};
  read.fillPrevious=()=>{let count=0;for(const f of fields){const last=quick.previous(f.name.value);if(last&&f.weight.value===''){f.weight.value=String(last.weight);f.refreshPrevious?.();count++}}return count};
 }
 if(quick)read.firstInvalid=()=>{
  const check=(v,min,max,integer=true)=>String(v??'').trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=min&&Number(v)<=max&&(integer?Number.isInteger(Number(v)):Math.abs(Number(v)*100-Math.round(Number(v)*100))<1e-6);
  for(const f of fields){
   const bad=!f.name.value.trim()||f.name.value.length>60?f.name:!check(f.count.value,1,10)?f.count:!check(f.reps.value,1,100)?f.reps:f.weight.value!==''&&!check(f.weight.value,0,1000,false)?f.weight:f.rest?.value!==''&&!check(f.rest?.value,0,600)?f.rest:null;
   if(bad)return {open(){f.setExpanded?.(true);bad.focus?.()}};
  }
  return null;
 };
 if(quick)read.raw=()=>fields.map(f=>({name:String(f.name.value||''),sets:String(f.count.value??''),reps:String(f.reps.value??''),weight:String(f.weight.value??''),...(f.rest?.value!==''&&f.rest?.value!==undefined?{restSeconds:String(f.rest.value)}:{}),...(f.block?{block:f.block}:{})}));
 return read;
}
function planDays(plan){
 if(!plan)return [];
 if(Array.isArray(plan.days))return plan.days.slice(0,5);
 return Array.isArray(plan.exercises)?[{title:plan.title,exercises:plan.exercises}]:[];
}
const planExerciseText=x=>(strengthBlockLabel(x.block)?strengthBlockLabel(x.block)+' · ':'')+x.name+' · '+x.sets+' × '+x.reps+(x.weight===null?'':' · '+x.weight+' кг')+(x.restSeconds!==undefined?' · отдых '+x.restSeconds+' сек':'');
// Local trainer drafts are scoped to the signed owner/account and the exact client.
const coachQuickDraftTTL=7*86400000;
function coachQuickOwner(){
 return typeof data!=='undefined'&&data?.isOwner===true&&typeof data.runKey==='string'&&data.runKey?data.runKey:null;
}
function coachQuickStorage(key){try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}}
function coachQuickDraftKey(c){const owner=coachQuickOwner();return owner&&typeof c.code==='string'&&/^[a-f0-9]{16}$/.test(c.code)&&Object.hasOwn(c,'trainingPlanVersion')?'gsport:coach-plan-draft:'+owner+':'+c.code:null}
function coachQuickDraftRead(key){
 if(!key)return null;const x=coachQuickStorage(key),short=(v,n)=>typeof v==='string'&&v.length<=n;
 if(!x||x.version!==1||!Number.isFinite(x.at)||x.at>Date.now()+60000||Date.now()-x.at>coachQuickDraftTTL){try{localStorage.removeItem(key)}catch{}return null}
 if(!(x.base===null||typeof x.base==='string')||!short(x.title,80)||!Array.isArray(x.days)||x.days.length<1||x.days.length>5||x.days.some(d=>!short(d?.title,80)||!Array.isArray(d.exercises)||d.exercises.length>12||d.exercises.some(e=>!short(e?.name,60)||!short(e.sets,12)||!short(e.reps,12)||!short(e.weight,16)||(e.restSeconds!==undefined&&!short(e.restSeconds,4))||(e.block!==undefined&&!strengthBlockLabel(e.block)))))return null;
 return x;
}
function coachQuickDefaults(owner){
 const x=owner?coachQuickStorage('gsport:coach-plan-defaults:'+owner):null;
 return {sets:Number.isInteger(x?.sets)&&x.sets>=1&&x.sets<=10?x.sets:3,reps:Number.isInteger(x?.reps)&&x.reps>=1&&x.reps<=100?x.reps:10};
}
function coachHistoryRows(sessions,today){
 if(!Array.isArray(sessions))return [];
 return sessions.filter(s=>typeof s?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s.date)&&s.date<=today&&Array.isArray(s.exercises))
  .map((s,i)=>({date:s.date,i,exercises:s.exercises.filter(e=>typeof e?.name==='string'&&e.name.trim()&&e.name.length<=60&&Array.isArray(e.sets)).map(e=>({name:e.name,sets:e.sets.filter(x=>Number.isFinite(x?.weight)&&x.weight>=0&&x.weight<=1000&&Math.abs(x.weight*100-Math.round(x.weight*100))<1e-6&&Number.isInteger(x.reps)&&x.reps>=1&&x.reps<=100).slice(0,10)})).filter(e=>e.sets.length)})
  ).filter(s=>s.exercises.length&&s.exercises.length<=12&&s.exercises.reduce((n,e)=>n+e.sets.length,0)<=40)
  .sort((a,b)=>b.date.localeCompare(a.date)||b.i-a.i).slice(0,60);
}
function coachHistoryWeight(history,name){
 const key=v=>typeof resolveExercise==='function'?resolveExercise(v)?.id||String(v).trim().toLowerCase():String(v).trim().toLowerCase(), wanted=key(name);
 if(!wanted)return null;
 for(const session of history){const rows=session.exercises.filter(e=>key(e.name)===wanted);if(rows.length){const set=rows.at(-1).sets.at(-1);return {date:session.date,weight:set.weight,reps:set.reps}}}
 return null;
}
function coachHistoryDay(session){
 return {title:'Тренировка '+session.date.split('-').reverse().join('.'),exercises:session.exercises.map(e=>({name:e.name,sets:e.sets.length,reps:e.sets.at(-1).reps,weight:e.sets.at(-1).weight}))};
}
function coachPlanDayTabs(fields,list,onChange=()=>{}){
 const bar=el('div',undefined,'coach-plan-daytabs');bar.setAttribute('aria-label','Дни программы');
 let active=null;
 function select(f){active=fields.includes(f)?f:fields[0]||null;for(const item of fields){item.details.hidden=item!==active;item.details.open=item===active}paint();onChange(active)}
 function paint(){
  bar.replaceChildren();fields.forEach((f,i)=>{const b=jbutton('День '+(i+1),()=>select(f),'program-day-button'+(f===active?' active':''));b.setAttribute('aria-pressed',String(f===active));bar.append(b)});
 }
 return {bar,select,sync(){select(fields.includes(active)?active:fields.find(f=>f.details.open)||fields[0])},selected:()=>active};
}
function trainingPlanEditor(c,template=null){
 const wrap=card(),form=el('form',undefined,'coach-form plan-quick-editor');form.noValidate=true;
 wrap.append(el('h2',template?'Конструктор тренировок':'Программа клиента'));
 const owner=coachQuickOwner(),key=template&&owner?'gsport:coach-template-draft:'+owner+':'+(template.id||'new-strength'):coachQuickDraftKey(c),saved=coachQuickDraftRead(key),version=c.trainingPlanVersion??null;
 let preset=coachQuickDefaults(owner),ready=false,last=null,history=[],restoring=false,pastSessions=[];
 const local=()=>key&&coachQuickOwner()===owner&&(template||coachQuickDraftKey(c)===key);
 const editorState=typeof coachEditor!=='undefined'&&['training_plan','template_strength'].includes(coachEditor?.op)?coachEditor:null;
 const safe=value=>{if(editorState)editorState.draftSafe=value};safe(true);
 const draftStatus=el('p',saved&&saved.base===version?'Черновик восстановлен с этого устройства.':saved?'Назначенная программа изменилась. Старый черновик не применён.':'Черновик сохраняется на этом устройстве, клиент его не видит.','muted plan-quick-draft-status');
 if(!key)draftStatus.textContent='Черновик на этом устройстве недоступен.';
 const title=jfield(template?'Название шаблона':'Название программы','text',saved?.base===version?saved.title:template?.name||c.trainingPlan?.title||'Программа тренировок',{maxLength:template?40:80});form.append(title.wrap,draftStatus);
 const daysRoot=el('div',undefined,'program-days coach-single-day'),fields=[],tabs=coachPlanDayTabs(fields,daysRoot);
 const undo=jbutton('↶ Отменить правку',()=>{if(coachBusy||!history.length)return;const prev=history.pop(),open=fields.map(f=>f.details.open);restore(prev,open);persist(false);if(!key)draftStatus.textContent='Правка отменена.'},'secondary');undo.disabled=true;
 const reset=jbutton('Сбросить черновик',()=>confirmCoach('Удалить локальный черновик и вернуться к назначенной программе? План клиента не изменится.',()=>{
  if(coachBusy||!local()&&key)return;
  if(key)try{localStorage.removeItem(key)}catch{draftStatus.textContent='Не удалось удалить черновик на устройстве.';return}
  history=[];restore(assigned());last=snapshot();undo.disabled=true;safe(true);draftStatus.textContent='Черновик сброшен. Назначенная программа не изменена.';
 }),'text-button');
 const draftActions=el('div',undefined,'plan-quick-draft-actions');draftActions.append(undo,reset);form.append(draftActions,tabs.bar,daysRoot);
 const add=jbutton('＋ Добавить день',()=>{addDay();tabs.select(fields.at(-1));syncDays();persist()},'secondary');
 const count=el('p',undefined,'muted');form.append(count,add);
 const assigned=()=>({title:template?.name||c.trainingPlan?.title||'Программа тренировок',days:planDays(c.trainingPlan).length?planDays(c.trainingPlan):template?[{title:'',exercises:[]}]:[{title:'',exercises:[]},{title:'',exercises:[]}]});
 const snapshot=()=>({title:String(title.input.value??''),days:fields.map(f=>({title:String(f.title.value??''),exercises:f.read.raw()}))});
 const current=()=>!key||local();
 const historyCurrent=()=>typeof data!=='undefined'&&data?.isOwner===true&&c.strengthShared===true&&!c.manual&&current()&&wrap.isConnected!==false&&(!editorState||typeof coachEditor==='undefined'||coachEditor===editorState)&&(typeof coachClient==='undefined'||coachClient===null||coachClient===c.code)&&(typeof tab==='undefined'||tab==='coach');
 function persist(record=true){
  if(!ready||restoring||!current()||wrap.isConnected===false||editorState&&typeof coachEditor!=='undefined'&&coachEditor!==editorState)return;
  const next=snapshot();
  if(JSON.stringify(next)===JSON.stringify(last)){undo.disabled=!history.length;return}
  if(record&&last){history.push(last);if(history.length>20)history.shift()}
  last=next;undo.disabled=!history.length;
  if(!key){safe(false);return}
  try{localStorage.setItem(key,JSON.stringify({version:1,base:version,at:Date.now(),...next}));safe(true);draftStatus.textContent='✓ Черновик сохранён на этом устройстве.'}
  catch{safe(false);draftStatus.textContent='Не удалось сохранить черновик на устройстве. Не закрывай редактор.'}
 }
 function syncDays(){
  fields.forEach((f,i)=>{const n=f.read.raw().filter(e=>e.name.trim()).length;f.summary.textContent='День '+(i+1)+(f.title.value.trim()?' · '+f.title.value.trim():'')+' · '+n+' упр.';f.remove.disabled=fields.length<=1;f.copy.disabled=fields.length>=5;f.up.disabled=i===0;f.down.disabled=i===fields.length-1});
  count.textContent='Тренировочных дней: '+fields.length+' из 5';add.disabled=fields.length>=5;tabs.sync();
 }
 function restore(value,open=null){
  restoring=true;title.input.value=value.title;fields.length=0;daysRoot.replaceChildren();
  value.days.forEach((d,i)=>addDay(d,open?!!open[i]:i===0));const selected=fields.find(f=>f.details.open)||fields[0];tabs.select(selected);syncDays();restoring=false;
 }
 function addDay(d={},open=true){
  if(fields.length>=5)return;
  const details=el('details',undefined,'program-day-editor'),summary=el('summary');details.open=open;details.append(summary);
  const dayTitle=jfield('Название дня','text',d.title??'',{maxLength:80,placeholder:'Например, грудь и трицепс'});details.append(dayTitle.wrap);
  const exercises=el('div',undefined,'journal-exercises');details.append(exercises);
  const read=trainingFields(exercises,d.exercises,true,null,true,{defaults:()=>preset,changed:()=>{syncDays();persist()},...(c.strengthShared===true&&!c.manual?{previous:name=>historyCurrent()?coachHistoryWeight(pastSessions,name):null}:{})});
  const f={details,summary,title:dayTitle.input,read,remove:null,copy:null,up:null,down:null};
  const moveDay=delta=>{
   const from=fields.indexOf(f),index=from+delta;if(index<0||index>=fields.length)return;
   fields.splice(from,1);fields.splice(index,0,f);
   if(fields[index+1])daysRoot.insertBefore(details,fields[index+1].details);
   else {details.remove();daysRoot.append(details)}
   syncDays();persist();
  };
  f.up=jbutton('↑ День',()=>moveDay(-1),'secondary');f.up.setAttribute('aria-label','Переместить день выше');
  f.down=jbutton('↓ День',()=>moveDay(1),'secondary');f.down.setAttribute('aria-label','Переместить день ниже');
  const dayActions=el('div',undefined,'plan-day-actions');dayActions.append(f.up,f.down);details.insertBefore(dayActions,exercises);
  f.remove=jbutton('Убрать день',()=>{if(fields.length<=1)return;fields.splice(fields.indexOf(f),1);details.remove();syncDays();persist()},'text-button');details.append(f.remove);
  f.copy=jbutton('Копировать день',()=>{if(fields.length>=5)return;const label=f.title.value.trim();addDay({title:(label.slice(0,70)||'День '+(fields.indexOf(f)+1))+' · копия',exercises:f.read.raw()});tabs.select(fields.at(-1));syncDays();persist()},'secondary');details.append(f.copy);
  fields.push(f);daysRoot.append(details);dayTitle.input.addEventListener('input',()=>{syncDays();persist()});dayTitle.input.addEventListener('change',()=>{syncDays();persist()});
 }
 const sourcePanel=el('div',undefined,'plan-import-panel'),sourceOptions=el('select'),sourceDay=el('select'),sourceNotice=el('small','','muted');
 const sources=typeof coachData!=='undefined'&&coachData?[
  ...coachData.clients.filter(x=>x.code!==c.code&&planDays(x.trainingPlan).length).map(x=>({label:x.name,days:planDays(x.trainingPlan)})),
  ...(coachData.templates||[]).filter(t=>t.kind==='strength'&&planDays(t.plan).length).map(t=>({label:'Шаблон: '+t.name,days:planDays(t.plan)}))
 ]:[];
 if(sources.length){
  sources.forEach((x,i)=>{const o=el('option',x.label);o.value=String(i);sourceOptions.append(o)});sourceOptions.value='0';
  sourceOptions.setAttribute('aria-label','Источник тренировочного дня');sourceDay.setAttribute('aria-label','День для копирования');
  function syncSource(){sourceDay.replaceChildren();for(const [i,d] of (sources[Number(sourceOptions.value)]?.days||[]).entries()){const o=el('option',(i+1)+' · '+d.title);o.value=String(i);sourceDay.append(o)}sourceDay.value='0'}
  sourceOptions.addEventListener('change',syncSource);syncSource();
  const tools=el('div',undefined,'plan-import-tools');tools.hidden=true;
  tools.append(sourceOptions,sourceDay,jbutton('Добавить в черновик',()=>{
   const d=sources[Number(sourceOptions.value)]?.days[Number(sourceDay.value)];if(!d||coachBusy||!current())return;
   if(fields.length>=5){sourceNotice.textContent='Уже 5 дней. Удали ненужный день.';return}
   addDay({title:d.title,exercises:d.exercises.map(x=>({...x,weight:null}))});tabs.select(fields.at(-1));syncDays();persist();sourceNotice.textContent='День скопирован. Рабочие веса не перенесены.';
  },'primary'),sourceNotice);
  sourcePanel.append(jbutton('Копировать день из другой программы',()=>{tools.hidden=!tools.hidden},'secondary'),tools);form.append(sourcePanel);
 }
 const init=saved?.base===version?{title:saved.title,days:saved.days}:assigned();
 restore(init);if(Number.isInteger(editorState?.initialDay)&&fields[editorState.initialDay])tabs.select(fields[editorState.initialDay]);last=snapshot();ready=true;
 title.input.addEventListener('input',()=>persist());title.input.addEventListener('change',()=>persist());
 if(c.strengthShared===true&&!c.manual){
  const panel=el('div',undefined,'plan-history-panel'),note=el('small','Загрузить последние фактические подходы только этого клиента.','muted'),tools=el('div',undefined,'plan-history-tools');tools.hidden=true;
  let request=0,loading=false;
  const fill=jbutton('Подставить прошлые веса в пустые поля',()=>{
   if(!historyCurrent()||coachBusy||!pastSessions.length)return;
   const n=fields.reduce((count,f)=>count+(f.read.fillPrevious?.()||0),0);persist();note.textContent=n?'Подставлено: '+n+'. Проверь веса перед назначением.':'Нет пустых полей с совпадающими упражнениями.';
  },'secondary');
  const copy=jbutton('Копировать последнюю тренировку в день',()=>{
   if(!historyCurrent()||coachBusy||!pastSessions.length)return;
   const value=snapshot(),blank=value.days.findIndex(d=>!d.exercises.some(e=>e.name.trim())),opened=fields.map(f=>f.details.open);
   if(blank<0&&fields.length>=5){note.textContent='Уже 5 дней. Освободи день перед копированием.';return}
   confirmCoach('Скопировать последнюю записанную силовую тренировку в черновик? Для упражнения берём число выполненных подходов, вес и повторы последнего подхода. Проверь нагрузку. История не изменится.',()=>{
    if(!historyCurrent()||coachBusy||!pastSessions.length||JSON.stringify(value)!==JSON.stringify(snapshot()))return;
    const day=coachHistoryDay(pastSessions[0]),at=blank<0?value.days.length:blank;
    if(blank<0)value.days.push(day);else value.days[blank]=day;
    opened[at]=true;restore(value,opened);persist();note.textContent='Тренировка скопирована в черновик. Клиент её пока не получил.';
   });
  },'secondary');
  const load=jbutton('Загрузить прошлые рабочие веса',async()=>{
   if(!historyCurrent()||coachBusy||loading)return;
   loading=true;load.disabled=true;pastSessions=[];tools.hidden=true;fields.forEach(f=>f.read.refreshPrevious?.());note.textContent='Проверяем доступ к дневнику…';const serial=++request;
   try{
    const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'coach_strength_progress',code:c.code})}),out=await r.json();
    if(!historyCurrent()||serial!==request)return;
    if(!r.ok||!Array.isArray(out.sessions))throw Error(out.error||'Доступ к дневнику недоступен.');
    pastSessions=coachHistoryRows(out.sessions,dayKey(Date.now()));fields.forEach(f=>f.read.refreshPrevious?.());
    tools.hidden=!pastSessions.length;note.textContent=pastSessions.length?'Последняя запись · '+pastSessions[0].date.split('-').reverse().join('.')+'. Используется последний подход, заполненные веса не меняются.':'Нет подходящих записей силовых тренировок.';
    load.textContent='Обновить прошлые веса';
   }catch(e){if(historyCurrent()&&serial===request){pastSessions=[];tools.hidden=true;fields.forEach(f=>f.read.refreshPrevious?.());note.textContent=e.message||'Не удалось получить дневник.'}}
   finally{loading=false;load.disabled=false}
  },'secondary');
  if(editorState)editorState.clearHistory=()=>{request++;pastSessions=[];tools.hidden=true;fields.forEach(f=>f.read.refreshPrevious?.());note.textContent='Для доступа к прошлым весам загрузи дневник заново.';load.textContent='Загрузить прошлые рабочие веса'};
  tools.append(fill,copy);panel.append(load,note,tools);form.insertBefore(panel,daysRoot);
 }
 // Default weights are not copied between clients. Shared past weights are an explicit, separate action.
 const presetPanel=el('div',undefined,'plan-quick-presets'),presetBody=el('div',undefined,'plan-quick-preset-body');presetBody.hidden=true;
 const presetToggle=jbutton('Параметры новых упражнений · '+preset.sets+' × '+preset.reps,()=>{presetBody.hidden=!presetBody.hidden;presetToggle.setAttribute('aria-expanded',String(!presetBody.hidden))},'secondary');
 presetToggle.setAttribute('aria-expanded','false');
 const ps=jfield('Подходы','text',preset.sets,{inputMode:'numeric',maxLength:2,required:false}),pr=jfield('Повторы','text',preset.reps,{inputMode:'numeric',maxLength:3,required:false});
 const presetNotice=el('small','','muted'),presetGrid=el('div',undefined,'journal-fields');
 presetGrid.append(ps.wrap,pr.wrap);
 const applyPreset=jbutton('Запомнить параметры',()=>{
  const sets=Number(ps.input.value),reps=Number(pr.input.value);
  if(!Number.isInteger(sets)||sets<1||sets>10||!Number.isInteger(reps)||reps<1||reps>100){presetNotice.textContent='Подходы: 1–10, повторения: 1–100.';return}
  preset={sets,reps};presetToggle.textContent='Параметры новых упражнений · '+sets+' × '+reps;
  try{if(owner&&coachQuickOwner()===owner)localStorage.setItem('gsport:coach-plan-defaults:'+owner,JSON.stringify(preset));presetNotice.textContent='Применяются к новым упражнениям; уже введённые значения не меняются.'}
  catch{presetNotice.textContent='Параметры действуют до закрытия редактора.'}
 },'secondary');
 for(const input of [ps.input,pr.input])input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();applyPreset.click()}});
 presetBody.append(presetGrid,applyPreset,presetNotice);presetPanel.append(presetToggle,presetBody);form.insertBefore(presetPanel,daysRoot);
 if(!template&&c.trainingPlanVersion&&typeof coachEditor!=='undefined'&&typeof renderCoach==='function'){
  form.append(jbutton('Доработать день с ИИ',()=>{
   const i=fields.indexOf(tabs.selected());if(i<0||i>=planDays(c.trainingPlan).length){draftStatus.textContent='Сначала назначь новый день, затем доработай его с ИИ.';return}
   persist();const base=planDays(c.trainingPlan).map(d=>({title:d.title,exercises:d.exercises.map(x=>({name:x.name,sets:Number(x.sets),reps:Number(x.reps),weight:x.weight==null?null:Number(x.weight),...(x.block?{block:x.block}:{}),...(x.restSeconds!==undefined?{restSeconds:x.restSeconds}:{})}))}));
   const snapshotPlan=fields.map(f=>({title:f.title.value,exercises:f.read()}));
   if(JSON.stringify(snapshotPlan)!==JSON.stringify(base)||title.input.value!==c.trainingPlan.title){draftStatus.textContent='Сначала назначь черновик. ИИ дорабатывает назначенный план, чтобы не потерять правки.';return}
   coachEditor={op:'refine_day',day:i};renderCoach();
  },'secondary'));
 }
 if(template&&typeof coachTemplatePrompt==='function'){
  const ai=el('div',undefined,'coach-athlete-tabs');
  const preview=(mode)=>{
   const before=JSON.stringify(snapshot()),index=fields.indexOf(tabs.selected()),initialPlan={title:title.input.value,days:fields.map(f=>({title:f.title.value,exercises:f.read()}))};
   if(mode==='refine'&&(index<0||fields.some(f=>f.read.firstInvalid?.()||!f.title.value.trim()))){draftStatus.textContent='Заполни дни и упражнения перед доработкой с ИИ.';return}
   coachTemplatePrompt(mode,initialPlan,index,result=>{
    if(!current()||wrap.isConnected===false||JSON.stringify(snapshot())!==before){draftStatus.textContent='Черновик изменился. Предложение не применено.';return}
    const next=mode==='create'?{title:title.input.value||result.plan.title,days:result.plan.days}:snapshot();
    if(mode==='refine')next.days[index]=result.workout;
    restore(next,mode==='refine'?next.days.map((_,i)=>i===index):null);persist();draftStatus.textContent='Предложение ИИ в черновике. Проверь и сохрани.';
   });
  };
  ai.append(jbutton('Создать с ИИ',()=>preview('create'),'secondary'),jbutton('Доработать день с ИИ',()=>preview('refine'),'secondary'));form.insertBefore(ai,daysRoot);
 }
 // Hidden days stay in the form, and invalid controls are revealed before focus.
 form.addEventListener('invalid',ev=>{const d=ev.target.closest?.('details'),f=fields.find(x=>x.details===d);if(f)tabs.select(f)},true);
 const warning=el('p','','status plan-assignment-warning');warning.setAttribute('role','status');
 const submit=el('button',template?'Сохранить в библиотеку':'Назначить всю программу','primary');submit.type='submit';form.append(warning,submit,jbutton('Закрыть редактор',()=>{persist();const go=()=>{coachEditor=null;renderCoach()};if(typeof coachCloseEditor==='function')coachCloseEditor(go);else go()}));
 form.addEventListener('submit',e=>{
  e.preventDefault();if(coachBusy||!current())return;
  persist();
  if(!title.input.value.trim()||title.input.value.length>80){warning.textContent='Укажи название программы.';title.input.focus?.();return}
  for(const [i,f] of fields.entries()){
   if(!f.title.value.trim()||f.title.value.length>80){tabs.select(f);warning.textContent='День '+(i+1)+': укажи название дня.';f.title.focus?.();return}
   const invalid=f.read.firstInvalid?.();if(invalid){tabs.select(f);warning.textContent='День '+(i+1)+': проверь название, подходы, повторы и вес.';invalid.open();return}
  }
  const values={code:c.code,title:title.input.value,days:fields.map(f=>({title:f.title.value,exercises:f.read()}))};
  const bad=values.days.findIndex(d=>!validStrengthBlocks(d.exercises)||!d.exercises.length||d.exercises.reduce((n,x)=>n+x.sets,0)>40);
  if(bad>=0){tabs.select(fields[bad]);warning.textContent='День '+(bad+1)+': проверь число упражнений, лимит 40 подходов и одинаковые подходы в блоках.';return}
  warning.textContent='';if(Object.hasOwn(c,'trainingPlanVersion'))values.expectedPlanVersion=c.trainingPlanVersion;
  confirmCoach(template?'Сохранить шаблон? Назначенные программы останутся прежними.':'Назначить программу на '+fields.length+' трен. дн.?',()=>{
   if(!current()||wrap.isConnected===false)return;
   mutate(template?'template_write':'training_plan',template?{kind:'strength',name:values.title,title:values.title,days:values.days,...(template.id?{templateId:template.id,revision:template.revision}:{})}:values,()=>{if(key&&local())try{localStorage.removeItem(key)}catch{}});
  });
 });wrap.append(form);return wrap;
}
// Local preview only. Never change the stored weekly plan or a trainer's prescription.
function progressAIExercise(x,title,sessions,generatedAt,now=Date.now()){
 if(x.weight!=null||!Number.isInteger(x.sets)||x.sets<1||!Number.isInteger(x.reps)||x.reps>=20||!Number.isFinite(generatedAt))return x;
 const recent=[];
 for(const session of sessions){
  const sets=previousStrengthSets([session],x.name);
  if(!sets.length)continue;
  // A different workout or incomplete log interrupts the comparison.
  if(!Number.isFinite(session.savedAt)||!session.date||session.title!==title||sets.length!==x.sets||session.date<dayKey(generatedAt)||
     session.savedAt<generatedAt||session.date<dayKey(now-28*86400000)||session.date>=dayKey(now))return x;
  recent.push({date:session.date,sets});
  if(recent.length===2)break;
 }
 if(recent.length!==2||recent[0].date<=recent[1].date||recent[0].date<dayKey(now-14*86400000))return x;
 const weight=recent[0].sets[0].weight;
 const all=recent.flatMap(r=>r.sets);
 if(!Number.isFinite(weight)||weight<0||all.some(s=>s.weight!==weight||!Number.isInteger(s.reps)||s.reps<x.reps))return x;
 const reps=Math.min(20,x.reps+2,Math.min(...all.map(s=>s.reps))+1);
 return {...x,reps,progressWeight:weight,baseReps:x.reps};
}
function adjustedAIDay(day){
 const plan=journalData?.aiPlan;
 if(!journalData?.member||!plan?.days?.includes(day)||!journalData.sessions?.length)return day;
 const exercises=day.exercises.map(x=>progressAIExercise(x,day.title,journalData.sessions,plan.generatedAt));
 return exercises.some(x=>x.baseReps)?{...day,exercises}:day;
}
function progressLabel(x){
 const load=x.progressWeight===0?'без отягощения':x.progressWeight+' кг';
 return 'По дневнику · '+x.sets+' × '+x.reps+' · '+load+' (в плане '+x.baseReps+')';
}
function renderPlanChoices(panel,plan,source='coach',onPick){
 const days=planDays(plan);if(!days.length){panel.append(el('p','Тренер пока не назначил структурированную тренировку.'));return}
 const ai=source==='ai';let chosen=Math.min(Math.max(0,ai?journalAIDay:journalPlanDay),days.length-1);
 if(plan.days)panel.append(el('h3',plan.title),el('p',days.length+' трен. дн. · выбери день'));
 const choices=el('div',undefined,'program-day-choices');choices.setAttribute('aria-label','Дни программы');
 const detail=el('div',undefined,'program-day-detail');
 function show(i){chosen=i;if(ai)journalAIDay=i;else journalPlanDay=i;for(const [j,b] of [...choices.children].entries()){b.classList.toggle('active',i===j);b.setAttribute('aria-pressed',String(i===j))}
  const d=days[i],preview=ai?adjustedAIDay(d):d;
  if(typeof programView==='function'){
   programView(detail,preview,days.length>1?'Начать день '+(i+1):'Начать тренировку');
  }else{
  detail.replaceChildren();detail.append(el('h3',d.title));
  for(const x of preview.exercises){
   detail.append(el('p',x.baseReps?x.name:planExerciseText(x)));
   if(x.baseReps)detail.append(el('small',progressLabel(x),'muted'));
  }
  }
  if(preview!==d)detail.append(el('p','Цель выполнена в двух тренировках с одинаковым весом. Добавляй повторения только при уверенной технике и запасе сил.','muted'));
  if(typeof programView!=='function')detail.append(jbutton(days.length>1?'Начать день '+(i+1):'Начать по плану',()=>startJournal(d),'primary'));
  if(preview!==d)detail.append(jbutton('Начать без прибавки',()=>startJournal(d,false),'text-button'));
 }
 if(days.length>1){for(let i=0;i<days.length;i++)choices.append(jbutton('День '+(i+1),()=>{show(i);onPick?.(days[i],source)},'program-day-button'));panel.append(choices)}
 panel.append(detail);show(chosen);
}
let journalAIRequestTracker=null,journalCache=null;
const journalReadState=()=>journalCache??=createScreenReadState(journalRoot());
const journalReadDay=()=>dayKey(Date.now());
function acceptJournal(out){
 if(!out?.journal||!Array.isArray(out.journal.sessions))return false;
 if(journalData?.draftKey&&out.journal.draftKey&&journalData.draftKey!==out.journal.draftKey)journalDraft=null;
 journalData=out.journal;if(typeof syncClubStrength==='function')syncClubStrength(journalData);
 if(data&&journalData.progress){data.progress=journalData.progress;renderHomeProgress(data.progress)}
 return true;
}
function clearJournalRead(){journalAIRequestTracker=null;journalCache?.reset();journalData=null;journalDraft=null;journalAIEditing=false;journalRoot().replaceChildren()}
function journalHasEditor(){return journalDraft||journalAIEditing||journalRoot().querySelector?.('.ai-program-form,.gs-active-workout,.workout-result')}
function journalReadRequest(session,revision){return appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:session,action:'journal_dashboard',...(revision?{knownRevision:revision}:{})}),cache:'no-store'})}
async function refreshJournal(){
 const cache=journalReadState(),session=tg.initData,day=journalReadDay(),revision=journalData?.revision;
 return cache.refresh(session,day,{
  read:()=>journalReadRequest(session,revision),
  active:()=>tg.initData===session&&!data?.limited&&(typeof tab==='undefined'||tab==='journal')&&!document.hidden,
  safe:()=>!journalBusy&&!journalHasEditor(),
  apply:out=>{
   if(out.unchanged===true){if(!revision||out.revision!==revision||journalData?.revision!==revision)return false;jstatus('');return true}
   if(!out.journal||!Array.isArray(out.journal.sessions))return false;
   if(JSON.stringify(journalData)!==JSON.stringify(out.journal)){if(!acceptJournal(out))return false;renderJournal()}
   jstatus('');return true;
  },denied:out=>{clearJournalRead();jstatus(out.error||'Открой приложение заново.')},
  error:()=>jstatus('Не удалось обновить. Показаны последние данные.')
 });
}
async function journalRequest(action,extra={},onResponse){
 if(journalBusy||!tg?.initData)return false;
 const cache=journalReadState(),session=tg.initData,day=journalReadDay();cache.invalidate();
 const tracker=action==='ai_program_generate'&&typeof createAIRequestTracker==='function'?(journalAIRequestTracker??=createAIRequestTracker()):null;
 const payload=tracker?tracker.prepare(extra):extra;
 journalBusy=true;jstatus(action==='ai_program_generate'?'ИИ составляет программу…':'Загружаем…');const inputs=[...journalRoot().querySelectorAll('button,input,select,textarea')].map(x=>[x,x.disabled]);inputs.forEach(([x])=>x.disabled=true);
 try{
  const res=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:session,action,...payload}),cache:'no-store'}),out=await res.json();
  tracker?.received(res.status,out.error,payload.requestId);
  if(tg.initData!==session||data?.limited)return false;
  onResponse?.(res.status);
  if(!res.ok){if(res.status===401){clearJournalRead()}throw Error(out.error||'Ошибка соединения')}
  if(extra.single===true){
   if(!out.workout?.exercises?.length)throw Error('Не удалось получить тренировку.');
   jstatus('');return out.workout;
  }
  if(!acceptJournal(out))throw Error('Не удалось получить дневник.');cache.mark(session,day);jstatus(out.message||'');return true;
 }catch(e){jstatus(e.message||'Не удалось подключиться.');return false}finally{journalBusy=false;inputs.forEach(([x,was])=>x.disabled=was)}
}
async function loadJournal(){
 if(!tg?.initData||journalBusy)return;
 const cache=journalReadState(),session=tg.initData;
 if(typeof data!=='undefined'&&data?.limited){
  cache.reset();
  if(journalDraft&&journalData?.draftKey===data.draftKey&&journalRoot().querySelector?.('form'))return;
  if(journalData?.draftKey!==data.draftKey)journalDraft=null;
  journalData={limited:true,draftKey:data.draftKey,sessions:deviceSessions(data.draftKey)};
  if(!journalDraft)journalDraft=restoreStrengthDraft();
  renderJournal();return;
 }
 const resuming=journalData?.limited;
 if(journalData&&!resuming&&!cache.same(session))clearJournalRead();
 if(journalData&&!resuming&&cache.same(session)){
  if(!journalRoot().children.length||journalAIEditing&&!journalRoot().querySelector?.('.ai-program-form'))renderJournal();
  if(journalDraft?.pendingSave)return syncPendingStrength();
  if(journalHasEditor())return;
  return refreshJournal();
 }
 if(await journalRequest('journal_dashboard')&&(!journalDraft||resuming)){
  journalPlanDay=nextStrengthDay(journalData.plan,journalData.sessions);
  journalAIDay=nextStrengthDay(journalData.aiPlan,journalData.sessions);
  journalDraft=journalDraft||restoreStrengthDraft();
  if(journalDraft?.pendingSave&&journalData.sessions.some(x=>x.id===journalDraft.id)){clearStrengthDraft(journalDraft.id);journalDraft=null}
  renderJournal();
  if(journalDraft?.pendingSave)return syncPendingStrength();
  if(journalDraft)jstatus('Восстановлена незавершённая тренировка.');
 }
}
function buildJournalDraft(plan){
 const exercises=(plan?.exercises||[]).map(x=>{
  const past=previousStrengthSets(journalData?.sessions||[],x.name);
  const bodyweight=typeof programView==='function'&&programView.bodyweight?.(x.name);
  const sets=Array.isArray(x.sets)?x.sets.map(({reps,weight})=>({reps,weight})):
   Array.from({length:x.sets},(_,i)=>({reps:x.reps,weight:x.progressWeight??x.weight??(past[i]||past.at(-1))?.weight??(bodyweight?0:'')}));
  return {name:x.name,sets,...(strengthBlockLabel(x.block)?{block:x.block}:{}),...(Number.isInteger(x.restSeconds)&&x.restSeconds>=0&&x.restSeconds<=600?{restSeconds:x.restSeconds}:{}),...(x.baseReps?{progress:progressLabel(x),baseReps:x.baseReps}:{}),...(!Array.isArray(x.sets)?{target:x.reps,fixed:x.weight!=null}:{})};
 });
 return {cards:exercises.length>0,id:nonce(),title:plan?.title||'Силовая тренировка',date:dayKey(Date.now()),exercises};
}
function startJournal(plan,adapt=true){
 if(journalBusy||journalDraft?.pendingSave)return;
 journalDraft=buildJournalDraft(adapt?adjustedAIDay(plan):plan);journalDraft.startedAt=Date.now();
 const day=planDays(journalData?.aiPlan).indexOf(plan);
 if(day>=0)journalDraft.programRef={generatedAt:journalData.aiPlan.generatedAt,day,revision:plan.revision??0};
 renderJournal();window.scrollTo(0,0);
}
function workoutTotals(exercises){
 const sets=exercises.flatMap(x=>x.sets);
 return {sets:sets.length,reps:sets.reduce((n,s)=>n+s.reps,0),volume:Math.round(sets.reduce((n,s)=>n+s.weight*s.reps,0)*100)/100};
}
// Elapsed wall-clock time, not active work time or the sum of rest timers.
function workoutElapsed(draft,date,ended=Date.now()){
 const started=draft?.startedAt;
 if(!Number.isFinite(started)||!Number.isFinite(ended)||started>ended||ended-started>86400000||dayKey(started)!==date)return null;
 return Math.floor((ended-started)/1000);
}
function workoutElapsedLabel(seconds){
 if(seconds<60)return '< 1 мин';
 const minutes=Math.floor(seconds/60),hours=Math.floor(minutes/60);
 return hours?hours+' ч '+minutes%60+' мин':minutes+' мин';
}
function showWorkoutResult(root,completed,records,{title='Силовая тренировка',date,elapsed=null,local=false,badges=[]}={}){
 const total=workoutTotals(completed),summary=el('section',undefined,'panel workout-result');
 summary.setAttribute('aria-label','Итоги тренировки');
 const fmt=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const head=el('div',undefined,'wr-head'),mark=el('div','✓','wr-check'),heading=el('h2','Тренировка сохранена');
 mark.setAttribute('aria-hidden','true');heading.tabIndex=-1;
 head.append(mark,heading,el('p',title,'wr-title'));
 if(date)head.append(el('small',date.split('-').reverse().join('.')+(local?' · На устройстве':''),'wr-date'));
 const volume=el('div',undefined,'wr-volume');
 const value=el('strong',fmt(total.volume));value.append(el('small',' кг'));
 volume.append(el('span','Общий объём'),value);
 const metrics=el('div',undefined,'wr-metrics');
 const metric=(label,value)=>{const item=el('div',undefined,'wr-metric');item.append(el('span',label),el('strong',String(value)));metrics.append(item)};
 metric('Упражнения',completed.length);metric('Подходы',total.sets);metric('Повторения',total.reps);
 if(Number.isFinite(elapsed)&&elapsed>=0)metric('С момента старта',workoutElapsedLabel(elapsed));
 summary.append(head,volume,metrics);
 if(badges.length){const awards=el('div',undefined,'wr-achievements');awards.append(el('h3','Новые награды'));for(const b of badges){const row=el('div',undefined,'wr-record'),mark=el('span',b.mark);mark.setAttribute('aria-hidden','true');row.append(mark,el('strong',b.label));awards.append(row)}summary.append(awards)}
 if(records.length){
  const achievements=el('div',undefined,'wr-achievements');
  achievements.append(el('h3','Новые личные рекорды'));
  for(const record of records){const row=el('div',undefined,'wr-record');const star=el('span','★');star.setAttribute('aria-hidden','true');row.append(star,el('strong',record));achievements.append(row)}
  summary.append(achievements);
 }
 const detail=el('details',undefined,'wr-details');
 detail.append(el('summary','Выполненные упражнения · '+completed.length));
 for(const exercise of completed){
  const row=el('div',undefined,'wr-exercise'),meta=el('div',undefined,'wr-exercise-meta');
  const catalog=typeof resolveExercise==='function'?resolveExercise(exercise.name):null;
  if(catalog&&typeof programView==='function'&&programView.thumbnail)row.append(programView.thumbnail(catalog));
  meta.append(el('strong',exercise.name),el('small',exercise.sets.map(set=>fmt(set.weight)+' кг × '+set.reps).join(' · ')));
  row.append(meta);detail.append(row);
 }
 summary.append(detail);
 const actions=el('div',undefined,'wr-actions');
 actions.append(jbutton('Готово',()=>{summary.remove();window.scrollTo(0,0)},'primary'));
 if(typeof openStrengthProgress==='function')actions.append(jbutton('Мой прогресс →',()=>{summary.remove();openStrengthProgress('journal')},'secondary'));
 if(typeof openWorkoutShare==='function')actions.append(jbutton('Поделиться результатом',()=>openWorkoutShare(completed,elapsed),'secondary'));
 summary.append(actions);root.prepend(summary);window.scrollTo(0,0);heading.focus?.({preventScroll:true});
 if(typeof gsUI!=='undefined')gsUI.feedback('success');else try{tg?.HapticFeedback?.notificationOccurred('success')}catch{}
}
// A program stores one prescription per exercise. Never copy a suggested
// progression or a previous session's weight into the plan without an edit.
function strengthDayRows(snapshot,original){
 return snapshot.filter(x=>x.name.trim()).map(x=>{
  const first=x.sets[0],name=x.name.trim();
  const before=original.find(e=>e.name===name);
  const unchanged=before&&x.initial?.name===name;
  const reps=unchanged&&String(x.initial.reps)===String(first?.reps)?before.reps:Number(first?.reps);
  const weight=unchanged&&String(x.initial.weight)===String(first?.weight)?before.weight:
   first?.weight===''?null:Number(first?.weight);
  return {name,sets:x.sets.length,reps,weight};
 });
}
function renderJournalForm(root,preview=null,draft=journalDraft){
 const form=el('form',undefined,'panel hy-form');
 form.classList.toggle('gs-active-workout',journalDraft===draft);
 form.append(el('h2',draft.title),el('p',draft.cards===false&&!draft.programRef?'Заполненные подходы учитываются автоматически. Без отягощения укажи 0 кг.':'Без отягощения укажи 0 кг.','muted'));const tracker=restTracker(form,draft);
 tracker.manualEntry=draft.cards===false&&!draft.programRef;
 form.addEventListener('submit',event=>{
  if(journalDraft!==draft||journalBusy){event.preventDefault();event.stopImmediatePropagation()}
 });
 form.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&event.target.tagName==='INPUT'){event.preventDefault();event.target.blur()}
 });
 const title=jfield('Название','text',draft.title,{maxLength:80,placeholder:'Например, Спина'}),dateInput=jfield('Дата','date',draft.date,{max:dayKey(Date.now()),min:'2000-01-01'});const meta=el('details');meta.className='gs-workout-settings';meta.append(el('summary','Настройки тренировки'),title.wrap,dateInput.wrap);
 meta.addEventListener('invalid',()=>meta.open=true,true);form.append(meta);
 const exercises=el('div',undefined,'journal-exercises');form.append(exercises);if(draft.cards&&typeof programView==='function'&&programView.live)programView.live(form,preview,draft,exercises,tracker);
 const ref=draft.programRef;
 if(ref&&preview){
  tracker.confirmPlanRemoval=field=>!field.source.pending&&journalDraft!==draft;
  tracker.beforeRemove=field=>field.source.pending||journalDraft===draft||removePreviewExercise(ref,field.source.name,preview.originalDay);
 }
 if(ref&&!draft.until)for(const x of draft.exercises){
  x.initial??={name:x.name,reps:x.sets[0]?.reps,weight:x.sets[0]?.weight??''};
 }
 const read=trainingFields(exercises,draft.exercises,false,tracker);tracker.refresh();
 if(ref&&preview)form.canRefine=()=>{
  const rows=tracker.snapshot(),old=journalData.aiPlan.days[ref.day].exercises;
  const values=strengthDayRows(rows,old);
  if(rows.some(x=>x.pending)||values.length!==old.length||values.some((x,i)=>['name','sets','reps','weight'].some(k=>x[k]!==old[i][k]))){
   tracker.notice('Сначала сохрани изменения в упражнениях.');return false;
  }
  return true;
 };
 if(ref&&preview)form.addProgramExercise=()=>{
  if(journalBusy||journalDraft||!form.isConnected)return;
  if(tracker.snapshot().length>=12&&!tracker.snapshot().some(x=>x.pending)){
   jstatus('В программе на день может быть до 12 упражнений.');return;
  }
  tracker.openExercise();
 };
 const key=draftKey();
 const auto=el('input'),wrap=el('label',undefined,'check'),saveState=el('small','','gs-save-state');
 auto.type='checkbox';auto.checked=!!key&&draft.autosave!==false;auto.disabled=!key;
 wrap.append(auto,document.createTextNode('Автосохранение на этом устройстве на 24 часа'));
 if(key){meta.append(wrap);form.append(saveState);}
 saveState.setAttribute('role','status');
 const updateSaveState=()=>{saveState.textContent=auto.checked?'Черновик сохраняется на этом устройстве':'Автосохранение выключено';};
 let lastPersisted=null;
 const persist=()=>{
  if(journalDraft!==draft||draft.pendingSave)return;
  // Retain live inputs when the user navigates away and returns, even if
  // device autosave has been disabled. Never write another user's key.
  const exercises=tracker.snapshot();
  Object.assign(draft,{title:title.input.value,date:dateInput.input.value,exercises,autosave:auto.checked});
  if(!auto.checked||!key||key!==draftKey())return;
  try{
   const signature=JSON.stringify([draft.title,draft.date,draft.exercises]);
   if(signature===lastPersisted)return;
   writeStrengthDraft(key,draft,Date.now()+86400000);lastPersisted=signature;
  }catch{auto.checked=false;draft.autosave=false;saveState.textContent='Не удалось обновить черновик на устройстве.';tracker.notice(saveState.textContent)}
 };
 tracker.persist=persist;
 updateSaveState();
 auto.addEventListener('change',()=>{draft.autosave=auto.checked;updateSaveState();if(auto.checked)persist();else if(key===draftKey()){lastPersisted=null;clearStrengthDraft()}});
 for(const event of ['input','change','click'])form.addEventListener(event,persist);
 journalSettings(meta,'Настройки тренировки');
 const feedback=el('div',undefined,'status');
 feedback.setAttribute('role','status');feedback.hidden=true;
 function showIssue(message){
  feedback.textContent=message;feedback.hidden=false;
  feedback.scrollIntoView?.({block:'nearest'});
 }
 function manualSummary(button){
  if(!tracker.manualEntry)return;
  const refresh=tracker.refresh,caption=button.textContent;
  tracker.refresh=()=>{
   refresh();
   const count=read().reduce((n,x)=>n+x.sets.length,0);
   button.textContent=caption+' · '+count+' '+(count%10===1&&count!==11?'подход':count%10>=2&&count%10<=4&&(count<12||count>14)?'подхода':'подходов');
   feedback.hidden=true;
  };
  tracker.refresh();
 }
 function completedRows(){
  const issue=tracker.manualRows?.();
  if(issue){issue.input.focus?.();showIssue(issue.message);return null}
  const completed=read().filter(x=>x.sets.length);
  if(!completed.length&&!ref){
   showIssue(tracker.manualEntry?'Введи повторы и вес хотя бы для одного подхода. Без отягощения укажи 0 кг.':'Отметь хотя бы один выполненный подход.');
   return null;
  }
  return completed;
 }
 if(journalData?.limited){
  const save=el('button','Завершить и сохранить на телефоне','primary');save.type='submit';
  manualSummary(save);form.append(feedback);
  form.append(el('small','Только на этом устройстве · последние 30 тренировок до удаления. Без отправки тренеру и ИИ.','muted'),save,jbutton('Отменить тренировку',()=>journalConfirm('Выйти без сохранения?',()=>{tracker.stop();clearStrengthDraft();journalDraft=null;renderJournal()}),'text-button'));
  form.addEventListener('submit',e=>{
   e.preventDefault();
   const exercises=completedRows();if(!exercises)return;
   const entry={id:draft.id,title:title.input.value,date:dateInput.input.value,exercises};
   const before=journalData.sessions,elapsed=workoutElapsed(draft,entry.date);
   try{journalData.sessions=saveDeviceSession(journalData.draftKey,entry)}
   catch{tracker.notice('Нет доступа к памяти устройства. Тренировка пока не сохранена.');return}
   tracker.stop();clearStrengthDraft();journalDraft=null;renderJournal();
   showWorkoutResult(journalRoot(),exercises,personalRecords(before,exercises),{title:entry.title,date:entry.date,elapsed,local:true,badges:typeof newlyEarnedTrainingBadges==='function'?newlyEarnedTrainingBadges(before,journalData.sessions,dayKey(Date.now()),true):[]});
  });
  root.append(form);tracker.persist?.();return form;
 }
 const consent=el('input');consent.type='checkbox';consent.required=true;const label=el('label',undefined,'check');label.append(consent,document.createTextNode('Согласен сохранять личные результаты до 90 дней после последнего изменения. Доступ к сводкам для тренера и ИИ даю отдельно.'));form.append(label);
 const save=el('button','Завершить и сохранить','primary');save.type='submit';
 const planSave=jbutton('Сохранить программу',async()=>{
  if(!ref||journalBusy||journalDraft!==draft||read().some(x=>x.sets.length))return;
  const rows=tracker.snapshot();
  const plan=journalData.aiPlan,day=plan?.days?.[ref.day];
  if(!day||plan.generatedAt!==ref.generatedAt){tracker.notice('Программа изменилась. Открой её заново.');return}
  const values=strengthDayRows(rows,day.exercises);
  if(!values.length){tracker.notice('Добавь хотя бы одно упражнение.');return}
  if(rows.some(x=>x.name.trim()&&x.pending&&typeof findExercises==='function'&&!resolveExercise(x.name)&&findExercises(x.name,'all',true).length)){
   tracker.notice('Выбери точный вариант упражнения из базы.');return;
  }
  if(!await journalRequest('ai_program_save_day',{...ref,exercises:values})){
   tracker.notice($('journal-status').textContent||'Не удалось сохранить программу. Попробуй ещё раз.');return;
  }
  tracker.stop();clearStrengthDraft();journalDraft=null;journalAIDay=ref.day;
  renderJournal(true);jstatus('Программа сохранена. В дневник тренировка не добавлена.');window.scrollTo(0,0);
 },'primary');
 const syncSave=()=>{
  const planning=!!ref&&!read().some(x=>x.sets.length);
  planSave.hidden=!planning;save.hidden=planning;save.disabled=planning;
  label.hidden=planning;consent.required=!planning;
 };
 const refresh=tracker.refresh;
 tracker.refresh=()=>{refresh();syncSave()};
 syncSave();
 manualSummary(save);form.append(feedback,planSave,save,jbutton('Отменить тренировку',()=>journalConfirm('Выйти без сохранения подходов?',()=>{tracker.stop();clearStrengthDraft();journalDraft=null;renderJournal()})));
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(journalBusy||journalDraft!==draft||draft.pendingSave)return;
  const completed=completedRows();if(!completed)return;
  if(!completed.length&&ref){planSave.click();return}
  const before=journalData?.sessions||[],pr=personalRecords(before,completed),result={title:title.input.value,date:dateInput.input.value,elapsed:workoutElapsed(draft,dateInput.input.value)};
  const payload={id:draft.id,title:result.title,date:result.date,exercises:completed,consent:consent.checked};
  // Only a user-confirmed save with device autosave enabled enters the queue.
  // Persist the exact payload before sending; an uncertain response must never
  // cause an edited version to be sent under the same workout ID.
  if(auto.checked&&key&&key===draftKey()&&payload.consent){
   persist();
   if(auto.checked&&queueStrengthSave(draft,key,payload,result.elapsed)){
    tracker.stop();renderJournal();await syncPendingStrength(true);return;
   }
  }
  if(!await journalRequest('journal_save',payload)){
   showIssue($('journal-status').textContent||'Не удалось сохранить. Проверь подключение и повтори попытку.');return;
  }
  tracker.stop();clearStrengthDraft();journalDraft=null;
  journalPlanDay=nextStrengthDay(journalData.plan,journalData.sessions);
  journalAIDay=nextStrengthDay(journalData.aiPlan,journalData.sessions);
  renderJournal();showWorkoutResult(journalRoot(),completed,pr,{...result,badges:typeof newlyEarnedTrainingBadges==='function'?newlyEarnedTrainingBadges(before,journalData?.sessions||[],dayKey(Date.now())):[]});
 });
 root.append(form);tracker.persist?.();return form;
}
function journalConfirm(message,fn){try{if(tg?.showConfirm){tg.showConfirm(message,ok=>{if(ok)fn()});return}}catch{}if(window.confirm(message))fn()}
function openJournalAI(){
 if(journalBusy)return;
 if(!journalDraft)journalAIEditing=true;
 selectTab('journal');
}
function aiSelect(label,options,initial){
 const wrap=el('label',label),input=el('select');
 for(const [value,title] of options){const o=el('option',title);o.value=String(value);input.append(o)}
 input.value=String(initial);wrap.append(input);return {wrap,input};
}
function editAIProgramDay(root,index,browse=false){
 const plan=journalData?.aiPlan,day=plan?.days?.[index];if(!day||journalDraft||journalBusy)return;
 const ref={generatedAt:plan.generatedAt,day:index,revision:day.revision??0};
 const form=el('form',undefined,'panel hy-form ai-program-form');
 const exercises=el('div',undefined,'journal-exercises'),read=trainingFields(exercises,day.exercises,true);
 const back=()=>{journalAIDay=index;renderJournal(true)};
 const notice=el('p','','status'),submit=el('button','Сохранить день','primary');submit.type='submit';notice.setAttribute('role','status');
 form.append(el('h2',day.title),el('p','Изменения только в этом дне плана ИИ. История тренировок останется прежней.','muted'),exercises,notice,submit,jbutton('Отмена',back));
 form.addEventListener('submit',async ev=>{
  ev.preventDefault();if(journalBusy||journalDraft)return;
  const values=read().filter(x=>x.name.trim());
  if(!values.length||values.reduce((n,x)=>n+x.sets,0)>40){notice.textContent='Нужно от 1 до 12 упражнений, до 40 подходов.';return}
  if(!await journalRequest('ai_program_save_day',{...ref,exercises:values})){notice.textContent=$('journal-status').textContent;return}
  back();jstatus('День программы сохранён.');window.scrollTo(0,0);
 });
 root.replaceChildren(form);window.scrollTo(0,0);if(browse)read.openBatch();
}
function refineProgramDay(root,index){
 const plan=journalData.aiPlan,day=plan.days[index];
 const ref={generatedAt:plan.generatedAt,day:index,revision:day.revision??0};
 const form=el('form',undefined,'panel hy-form ai-program-form');
 const goal=el('textarea'),wrap=el('label','Что изменить?');
 goal.required=true;goal.minLength=3;goal.maxLength=500;goal.rows=3;
 goal.placeholder='Добавь упражнение на плечи и уменьши число подходов на грудь';
 wrap.append(goal);
 const level=aiSelect('Опыт',[['beginner','Новичок'],['intermediate','Средний'],['advanced','Опытный']],day.exercises.some(x=>x.sets>3)||day.exercises.reduce((n,x)=>n+x.sets,0)>12?'intermediate':'beginner');
 const equip=aiSelect('Оборудование',[['gym','Зал'],['dumbbells','Гантели'],['bodyweight','Без инвентаря']],'gym');
 const consent=el('input'),label=el('label',undefined,'check');
 consent.type='checkbox';consent.required=true;
 label.append(consent,document.createTextNode('Мне есть 18 лет. Согласен передать ИИ запрос, опыт, оборудование и план недели без весов и личных заметок. После подтверждения сохранить изменения до 90 дней.'));
 const submit=el('button','Предложить изменения','primary'),notice=el('p','','status');
 submit.type='submit';notice.setAttribute('role','status');
 const back=()=>{journalAIDay=index;renderJournal(true)};
 form.append(el('h2',day.title),el('p','Изменится только этот день. ИИ сохранит упражнения и предложит минимум 5 в сумме.','muted'));
 for(const x of day.exercises)form.append(el('small',x.name+' · '+x.sets+' × '+x.reps));
 form.append(wrap,level.wrap,equip.wrap,el('small','Не указывай контакты и сведения о здоровье. Запрос расходует одну генерацию.','muted'),label,submit,notice,jbutton('Отмена',back));
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(journalBusy)return;
  notice.textContent='ИИ дорабатывает тренировку…';
  const result=await journalRequest('ai_program_generate',{single:true,days:1,refine:ref,goal:goal.value.replace(/\s+/g,' ').trim(),level:level.input.value,equipment:equip.input.value,adult:consent.checked,consent:consent.checked});
  if(!result){notice.textContent=$('journal-status').textContent;return}
  if(!root.contains(form))return;
  const preview=el('div',undefined,'panel hy-form ai-program-form');
  preview.append(el('h2',day.title),el('p','Предложение ИИ · '+result.exercises.length+' упражнений'));
  result.exercises.forEach((x,i)=>{
   const old=day.exercises[i],changed=old&&(old.sets!==x.sets||old.reps!==x.reps);
   preview.append(el('p',(!old?'＋ Новое · ':'')+x.name+' · '+(changed?old.sets+' × '+old.reps+' → ':'')+x.sets+' × '+x.reps,changed||!old?'accent':'muted'));
  });
  notice.textContent='План пока не изменён.';
  preview.append(notice,jbutton('Применить изменения',async()=>{
   if(journalBusy)return;
   if(!await journalRequest('ai_program_save_day',{...ref,exercises:result.exercises})){notice.textContent=$('journal-status').textContent;return}
   back();jstatus('Изменения сохранены.');window.scrollTo(0,0);
  },'primary'),jbutton('Уточнить запрос',()=>{notice.textContent='';form.insertBefore(notice,form.lastChild);root.replaceChildren(form)}),jbutton('Отмена',back));
  root.replaceChildren(preview);window.scrollTo(0,0);
 });
 root.replaceChildren(form);window.scrollTo(0,0);
}
function renderAIProgramForm(root,single=false){
 const form=el('form',undefined,'panel hy-form ai-program-form');
 form.append(el('h2',single?'Тренировка на сегодня':'Программа на неделю'),el('p',single?'Укажи цель. В тренировке будет минимум 5 упражнений. Недельный план останется без изменений.':'Опиши цель — получишь программу на неделю минимум с 5 упражнениями в каждый тренировочный день.'));
 const goalWrap=el('label','Твоя цель'),goal=el('textarea');goal.required=true;goal.minLength=3;goal.maxLength=500;goal.rows=3;goal.placeholder='Например: набрать мышечную массу, акцент на спину и ноги';goalWrap.append(goal);form.append(goalWrap);
 const days=aiSelect('Дней в неделю',[[1,'1 день'],[2,'2 дня'],[3,'3 дня'],[4,'4 дня'],[5,'5 дней']],3);
 const level=aiSelect('Опыт',[['beginner','Новичок'],['intermediate','Средний'],['advanced','Опытный']], 'beginner');
 const equip=aiSelect('Где тренируешься',[['gym','В зале'],['dumbbells','Дома с гантелями'],['bodyweight','Дома без инвентаря']], 'gym');
 const age=jfield('Возраст, лет · необязательно','number','',{required:false,min:18,max:120,step:1});
 const mass=jfield('Вес тела, кг · необязательно','number','',{required:false,min:1,max:500,step:0.1});
 const history=el('input');history.type='checkbox';
 const use=el('label',undefined,'check');use.append(history,document.createTextNode('Учесть силовые за 28 дней и передать ИИ итоги по тренировкам, подходам, повторениям и объёму в кг. Без названий и заметок.'));
 if(!single)form.append(days.wrap);
 form.append(level.wrap,equip.wrap);
 if(single){
  goal.placeholder='Например, спина и плечи за 45 минут';
  const more=el('details');more.append(el('summary','Возраст, вес и история · по желанию'),age.wrap,mass.wrap,use);form.append(more);
 }else form.append(age.wrap,mass.wrap,use);
 const readBalance=!single&&typeof balanceControls==='function'?balanceControls(form,days.input,goal,level.input):()=>({});
 const adult=el('input');adult.type='checkbox';adult.required=true;const ageLabel=el('label',undefined,'check');ageLabel.append(adult,document.createTextNode('Мне 18 лет или больше.'));
 const consent=el('input');consent.type='checkbox';consent.required=true;const consentLabel=el('label',undefined,'check');consentLabel.append(consent,document.createTextNode(single?'Согласен передать ИИ цель, опыт, оборудование и заполненные возраст и вес. Результаты сохраню отдельно.':'Согласен передать цель, опыт, частоту, оборудование и указанные возраст и вес ИИ-сервису. Сохранить только готовый план в моём личном кабинете на срок до 90 дней.'));
 form.append(el('p','Не указывай имена, контакты или медицинские сведения. При ограничениях по здоровью обсуди нагрузку с тренером и врачом.','muted'),ageLabel,consentLabel);
 if(!single&&journalData?.aiPlan)form.append(el('p','Новый план заменит только предыдущую программу ИИ. План тренера и история останутся.','muted'));
 const submitLabel=single?'Составить тренировку':'Составить программу';
 const submit=el('button',submitLabel,'primary');submit.type='submit';const notice=el('p','','status');notice.setAttribute('role','status');
 form.append(submit,notice,jbutton('Отмена',()=>{journalAIEditing=false;renderJournal()}));
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(journalBusy)return;
  const mix=readBalance();if(mix.error){notice.textContent=mix.error;return}
  submit.textContent='Составляем программу…';notice.textContent='Это может занять до 30 секунд.';
  const ok=await journalRequest('ai_program_generate',{...mix,goal:goal.value.replace(/\s+/g,' ').trim(),single,days:single?1:Number(days.input.value),level:level.input.value,equipment:equip.input.value,
   age:age.input.value?Number(age.input.value):undefined,bodyKg:mass.input.value?Number(mass.input.value):undefined,useHistory:history.checked,adult:adult.checked,consent:consent.checked});
  if(ok&&single){
   journalAIEditing=false;
   if(typeof programView!=='function'){startJournal(ok);return}
   programView(root,ok,'Начать тренировку');
   root.append(jbutton('К программам',renderJournal,'text-button'));
   window.scrollTo(0,0);return
  }
  if(ok){journalAIEditing=false;journalAIDay=0;renderJournal(true);journalRoot().querySelector?.('.pv-board, .ai-program-panel')?.scrollIntoView?.({block:'start'})}else{submit.textContent=submitLabel;notice.textContent=$('journal-status').textContent||'Не удалось составить программу.'}
 });
 root.append(form);
}
function renderAIProgram(root,member,plan,onPick,settingsOnly=false){
 const panel=el('div',undefined,'panel ai-program-panel');
 panel.append(el('h2',settingsOnly?'Настройки плана':'ИИ-помощник'));
 if(plan){
  if(member){panel.append(el('p','План создан '+dayKey(plan.generatedAt)+'. Выполняй в удобные дни с отдыхом между нагрузками на одну группу.','muted'));if(!settingsOnly)renderPlanChoices(panel,plan,'ai',onPick);
   panel.append(el('p','Разомнись 5–10 минут, выбирай посильный вес, оставляй запас 2–3 повторения. При боли или головокружении прекрати тренировку. Программа ИИ — ориентир, а не индивидуальное назначение тренера.','muted'))}
  else panel.append(el('p','Программа сохранена. Подключи участие в клубе, чтобы начать тренировку.'));
  panel.append(jbutton('Удалить программу ИИ',()=>journalConfirm('Удалить только программу ИИ? История и план тренера останутся.',async()=>{if(await journalRequest('ai_program_delete',{confirm:true})){journalAIDay=0;renderJournal()}}),'text-button'));
 }else panel.append(el('p','Персональный план на 1–5 тренировочных дней по твоей цели.'));
 if(member)panel.append(jbutton(plan?'Создать новый план на неделю':'✦ Составить программу на неделю',()=>{journalAIEditing=true;renderJournal()},'primary'));
 if(member||plan)root.append(panel);
}
let journalLibrary;
function renderJournal(preferAI=false){
 journalCache?.rendered();
 const libraryButton=$('exercise-journal');
 if(libraryButton?.id==='exercise-journal')journalLibrary=libraryButton;
 if(journalLibrary)journalLibrary.hidden=true;
 const root=journalRoot();root.replaceChildren();if(!journalData)return;
 if(journalDraft?.pendingSave){renderPendingStrength(root,journalDraft);return}
 if(journalDraft){renderJournalForm(root);return}
 if(journalData.limited){renderDevicePlan(root);return}
 if(journalData.draftKey)deviceHistory(root,journalData.draftKey);
 const {member,plan,aiPlan,sessions}=journalData;
 if(journalAIEditing&&member){renderAIProgramForm(root);return}
 if(!member)journalAIEditing=false;
 if(!member){const x=el('div',undefined,'panel');x.append(el('h2','Подключи клуб'),el('p','Новые записи доступны участникам клуба.'),jbutton('Подключить запись',()=>selectTab('schedule'),'primary'));root.append(x)}
 const rows=sessions.flatMap(s=>s.exercises.flatMap(e=>e.sets.map(z=>({...z,name:e.name}))));
 let onPick;
 const compact=member&&typeof programView==='function'&&programView.week;
 if(compact){
  const sources=[];
  if(planDays(plan).length)sources.push({id:'coach',label:'План тренера',plan,index:journalPlanDay});
  if(planDays(aiPlan).length)sources.push({id:'ai',label:'План ИИ',plan:aiPlan,index:journalAIDay});

  const hasAI=sources.some(p=>p.id==='ai');
  const openWeekly=()=>{
   if(journalBusy||journalDraft)return;
   journalAIEditing=!hasAI;
   renderJournal(hasAI);
   window.scrollTo(0,0);
  };
  const actions=el('div',undefined,'pv-actions');
  const manual=()=>startJournal();
  programView.week(root,sources,sessions,preferAI===true,(add,staged)=>{
   const refine=()=>{if(!journalBusy&&!journalDraft&&staged.canRefine())refineProgramDay(root,journalAIDay)};
   const edit=browse=>{if(!journalBusy&&!journalDraft&&staged?.canRefine())editAIProgramDay(root,journalAIDay,browse)};
   actions.replaceChildren(jbutton(add?'＋ Упражнение':'＋ Вручную',add&&staged&&typeof openExerciseSelection==='function'?()=>{if(staged.canRefine())editAIProgramDay(root,journalAIDay,true);else add()}:add||manual),add&&staged?jbutton('✦ Доработать с ИИ',refine):jbutton(hasAI?'К плану ИИ':'✦ План на неделю с ИИ',openWeekly));
   if(add&&staged)actions.append(jbutton('Редактировать день',()=>edit(false)));
  });
  root.append(actions);
  const more=el('details',undefined,'pv-more');
  more.append(el('summary',sources.length?'Мои программы и настройки':'Другие действия'));
  if(hasAI)more.append(jbutton('Отдельная тренировка вручную',manual));
  for(const p of sources)if(p.plan.title)more.append(el('p',p.label+' · '+p.plan.title));
  if(sessions.length)more.append(jbutton('Повторить · '+sessions[0].title,()=>startJournal(sessions[0])));
  if(hasAI)renderAIProgram(more,member,aiPlan,null,true);
  if(more.children.length>1)root.append(more);
 }else if(member){
  const quick=el('div',undefined,'workout-launch');
  const coachDays=planDays(plan),days=coachDays.length?coachDays:planDays(aiPlan);
  let selected=days[coachDays.length?journalPlanDay:journalAIDay]||days[0];
  const caption=jbutton('',()=>startJournal(selected));
  const chooseWorkout=()=>{
   quick.replaceChildren(jbutton('Назад',()=>renderJournal(),'gs-back'),el('h3','Как составить тренировку?'),
    jbutton('Составить самому',()=>startJournal()),
    jbutton('Составить с ИИ',()=>{
     root.replaceChildren();renderAIProgramForm(root,true);window.scrollTo(0,0);
    },'primary'));
  };
  const launch=jbutton('Начать тренировку',()=>selected?startJournal(selected):chooseWorkout(),'primary gs-start');
  if(typeof balancedDay==='function'&&data?.activity){
   const slot=balancedDay(dayKey(Date.now()));
   if(!['free','manual'].includes(slot.kind))quick.append(el('small','Сегодня · '+slot.label,'muted'));
  }
  quick.append(launch);
  const change=el('small','','muted');
  onPick=(day,source)=>{selected=day;
   const adjusted=source==='ai'?adjustedAIDay(day):day;
   change.hidden=adjusted===day;
   change.textContent=change.hidden?'':'Повторы обновлены по дневнику · вес прежний';
   caption.textContent=(source==='coach'?'План тренера':'План ИИ')+' · '+day.title};
  if(selected){
   onPick(selected,coachDays.length?'coach':'ai');
   quick.append(caption,change,jbutton('Другая тренировка',chooseWorkout,'text-button'));
  }

  if(sessions.length)quick.append(jbutton('Повторить · '+sessions[0].title,()=>startJournal(sessions[0])));
  root.append(quick);
  const p=el('div',undefined,'panel');p.append(el('h2','План тренера'));
  renderPlanChoices(p,plan,'coach',onPick);
  root.append(p);
 }
 if(!compact)renderAIProgram(root,member,aiPlan,onPick);
 const progress=el('div',undefined,'panel gs-progress');progress.append(el('h2','Прогресс'));
 if(!rows.length)progress.append(el('p','Здесь появятся лучшие веса и история по упражнениям.'));
 else{
  const groups=new Map();for(const r of rows){const k=r.name.trim().toLocaleLowerCase('ru');if(!groups.has(k))groups.set(k,r.name)}
  const select=el('select');for(const [k,n] of groups){const o=el('option',n);o.value=k;select.append(o)}const field=el('label',undefined,'hy-label');field.append(el('span','Упражнение'),select);progress.append(field);
  const chart=el('div',undefined,'journal-progress');progress.append(chart);
  const update=()=>{
   chart.replaceChildren();
   const points=sessions.map(s=>({date:s.date,sets:s.exercises.filter(e=>e.name.trim().toLocaleLowerCase('ru')===select.value).flatMap(e=>e.sets)}))
    .filter(p=>p.sets.length).map(p=>({date:p.date,best:Math.max(...p.sets.map(z=>z.weight))}))
    .sort((a,b)=>b.date.localeCompare(a.date));
   if(!points.length)return;
   const max=Math.max(...points.map(p=>p.best));
   const fmt=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:3});
   const best=el('div',undefined,'gs-record');
   best.append(el('small','Лучший вес'),el('strong',fmt(max)+' кг'));
   if(points.length>1){
    const diff=Number((points[0].best-points[1].best).toFixed(3));
    best.append(el('span',diff===0?'Без изменений':(diff>0?'+':'')+fmt(diff)+' кг','gs-delta'));
    best.append(el('small','Изменение с прошлой тренировки','gs-compare'));
   }
   chart.append(best);
   for(const p of points.slice(0,8)){
    const row=el('div',undefined,'journal-bar-row'),bar=el('progress');
    bar.max=max||1;bar.value=p.best;
    const date=p.date.slice(5).split('-').reverse().join('.');
    bar.setAttribute('aria-label',p.date+' · '+fmt(p.best)+' кг');
    row.append(el('span',date),bar,el('b',fmt(p.best)+' кг'));chart.append(row);
   }
  };
  select.addEventListener('change',update);update();
 }
 if(typeof openStrengthProgress==='function')progress.append(jbutton('Подробный прогресс →',()=>openStrengthProgress('journal'),'secondary'));
 root.append(progress);
 if(journalLibrary){journalLibrary.hidden=false;root.append(journalLibrary)}
 root.append(trainingAnalytics(sessions),el('h2','История'));
 if(!sessions.length)root.append(el('p','Тренировок пока нет.','empty'));
 for(const s of sessions){const item=el('details',undefined,'panel journal-history'),summary=el('summary',s.title+' · '+s.date+(s.source==='coach'?' · Записал тренер':''));item.append(summary);for(const x of s.exercises){item.append(el('h3',x.name),el('p',x.sets.map(z=>z.reps+' × '+z.weight+' кг').join(' · ')))}item.append(jbutton('Удалить запись',()=>journalConfirm('Удалить эту тренировку?',async()=>{if(await journalRequest('journal_delete',{id:s.id,confirm:true}))renderJournal()}),'text-button'));root.append(item)}
 if(sessions.length)root.append(jbutton('Удалить весь дневник',()=>journalConfirm('Удалить все записи дневника? Это необратимо.',async()=>{if(await journalRequest('journal_delete',{id:'all',confirm:true}))renderJournal()})));
 root.append(el('p','До 60 тренировок. Записи хранятся до 90 дней после последнего изменения. Отметка посещения и абонемент от дневника не зависят.','muted'));
}

function previousStrengthSets(sessions,exercise){
 const canonical=name=>{const literal=String(name||'').trim().toLocaleLowerCase('ru');return literal&&typeof resolveExercise==='function'?resolveExercise(name)?.id||literal:literal};
 const key=canonical(exercise);if(!key)return [];
 for(const s of sessions){
  const sets=s.exercises.filter(e=>canonical(e.name)===key).flatMap(x=>x.sets);
  if(sets.length)return sets;
 }
 return [];
}
function personalRecords(sessions,exercises){
 const canonical=name=>typeof resolveExercise==='function'?resolveExercise(name)?.id||name.trim().toLocaleLowerCase('ru'):name.trim().toLocaleLowerCase('ru');
 const past=new Map(),current=new Map();
 const peak=e=>Math.max(0,...e.sets.map(x=>x.weight).filter(x=>Number.isFinite(x)&&x>0));
 for(const s of sessions)for(const e of s.exercises){const k=canonical(e.name),value=peak(e);if(value>0)past.set(k,Math.max(past.get(k)||0,value))}
 for(const e of exercises){const k=canonical(e.name),value=peak(e);if(value>(current.get(k)?.weight||0))current.set(k,{name:e.name,weight:value})}
 return [...current].filter(([k,e])=>past.has(k)&&e.weight>past.get(k)).map(([,e])=>e.name+' '+e.weight.toLocaleString('ru-RU',{maximumFractionDigits:2})+' кг');
}
// Carry the chosen interval between workouts in this WebView. Each new dial starts on its cover.
let restChoice=90,lastRest=90;
const activeRestClocks=new Set();let restPageHidden=false;
function syncRestClocks(){for(const sync of activeRestClocks)sync()}
globalThis.document?.addEventListener?.('visibilitychange',syncRestClocks);
globalThis.window?.addEventListener?.('pagehide',()=>{restPageHidden=true;syncRestClocks()});
globalThis.window?.addEventListener?.('pageshow',()=>{restPageHidden=false;syncRestClocks()});
function editRestTime(apply){
 const dialog=el('dialog',undefined,'rest-editor'),editor=el('form');
 dialog.setAttribute('aria-label','Время отдыха');
 const fields=el('div'),error=el('small','');
 error.setAttribute('role','alert');
 const field=(label,value,length)=>{
  const wrap=el('label',label),input=el('input');
  input.type='text';input.inputMode='numeric';input.maxLength=length;
  input.value=String(value).padStart(2,'0');input.placeholder='00';
  input.addEventListener('focus',()=>input.select());
  wrap.append(input);fields.append(wrap);return input;
 };
 const minutes=field('Минуты',Math.floor(lastRest/60),2);
 const seconds=field('Секунды',lastRest%60,4);
 const save=el('button','Установить');save.type='submit';
 const choose=value=>{dialog.close();apply(value)};
 editor.addEventListener('submit',event=>{
  event.preventDefault();
  const m=minutes.value.trim(),s=seconds.value.trim(),total=Number(m)*60+Number(s);
  if(!/^\d{0,2}$/.test(m)||!/^\d{0,4}$/.test(s)||total<1||total>5999){
   error.textContent='Укажи время от 1 секунды до 99 минут 59 секунд.';return;
  }
  choose(total);
 });
 editor.append(el('strong','Время отдыха'),fields,error,save,
  jbutton('↑ Секундомер',()=>choose('up')),jbutton('Отмена',()=>dialog.close(),'text-button'));
 dialog.append(editor);dialog.addEventListener('close',()=>dialog.remove());
 document.body.append(dialog);dialog.showModal();minutes.focus();minutes.select();
}
function restTracker(form,draft){
 const panel=el('div',undefined,'rest-tracker'),count=el('b'),clock=el('strong','01:30'),note=el('small','');
 let interval=restChoice;
 const format=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 clock.setAttribute('role','timer');note.setAttribute('role','status');
 const dial=el('div',undefined,'rest-dial'),toggle=el('button',undefined,'rest-toggle'),icon=el('span',undefined,'rest-symbol');
 toggle.type='button';icon.setAttribute('aria-hidden','true');
 toggle.append(icon);
 const picker=el('div',undefined,'rest-picker');
 const edit=jbutton('',()=>editRestTime(value=>{
  interval=restChoice=value;
  if(value!=='up')lastRest=value;
  if(started!==null)start(current);else stop();
 }),'rest-edit');
 edit.setAttribute('aria-label','Изменить время отдыха или включить секундомер');
 picker.append(clock,count,edit);
 dial.append(toggle,picker);
 let started=null,handle=null,current=null,duration=0,lastSecond=null;
 const upwards=()=>interval==='up';
 function paint(ms){
  const n=Math.max(0,upwards()?Math.floor(ms/1000):Math.ceil(ms/1000));
  if(lastSecond!==n){clock.textContent=format(n);dial.classList.toggle('long-time',n>=6000);lastSecond=n}
  const ratio=upwards()?(ms%60000)/60000:ms/duration;
  dial.style?.setProperty('--remaining',started!==null?Math.max(0,Math.min(100,100*ratio))+'%':'100%');
 }
 function mode(running){
  dial.classList.toggle('running',running);
  toggle.setAttribute('aria-label',upwards()?(running?'Остановить секундомер':'Запустить секундомер с нуля'):(running?'Остановить таймер отдыха':'Запустить таймер отдыха на '+interval+' с'));
  toggle.setAttribute('aria-pressed',String(running));
 }
 function pausePaint(){if(handle!==null)clearInterval(handle);handle=null}
 function stop(){
  pausePaint();activeRestClocks.delete(sync);current=null;started=null;note.textContent='';
  mode(false);paint(upwards()?0:interval*1000);
 }
 function update(){
  if(form.isConnected===false){stop();return}
  if(started===null)return;
  if(restPageHidden||globalThis.document?.hidden||typeof tab!=='undefined'&&tab!=='journal'){pausePaint();return}
  const elapsed=Math.max(0,Date.now()-started);
  if(upwards()){paint(elapsed);return}
  const ms=duration-elapsed;
  if(ms>0){paint(ms);return}
  stop();paint(0);note.textContent='Отдых завершён';
  if(typeof gsUI!=='undefined')gsUI.feedback('success');else try{tg?.HapticFeedback?.notificationOccurred('success')}catch{}
 }
 function sync(){
  if(started===null)return;
  if(form.isConnected===false){stop();return}
  if(restPageHidden||globalThis.document?.hidden||typeof tab!=='undefined'&&tab!=='journal'){pausePaint();return}
  // Keep the original wall-clock start time: time away from the screen still
  // counts towards rest, but no background layout work is needed.
  update();
  if(started!==null&&handle===null)handle=setInterval(update,250);
 }
 function refresh(){
  if(current&&!form.contains(current)){stop();paint(0)}
  const total=form.querySelectorAll('.set-mark').length,done=form.querySelectorAll('.set-mark[aria-pressed="true"]').length;
  count.textContent=done+' / '+total;
  count.setAttribute('aria-label','Выполнено подходов: '+done+' из '+total);
 }
 function start(mark){
  stop();current=mark;duration=upwards()?0:interval*1000;started=Date.now();
  mode(true);activeRestClocks.add(sync);sync();
 }
 toggle.addEventListener('click',()=>{
  if(started===null){start(null);return}
  const elapsed=Date.now()-started;
  stop();if(upwards())paint(elapsed);
 });
 stop();panel.append(dial,note);form.append(panel);
 return {dial,stop,refresh,complete(mark,prescribed){this.refresh();interval=Number.isInteger(prescribed)&&prescribed>=0&&prescribed<=600?prescribed:restChoice;if(interval===0){stop();return}start(mark)},undo(mark){if(mark===current){stop();paint(0)}this.refresh()},
  notice:t=>{note.textContent=t},previous:name=>previousStrengthSets(journalData?.sessions||[],name)};
}
function periodTotals(sessions,days,now=Date.now()){
 const today=dayKey(now),first=dayKey(now-(days-1)*dayms),list=sessions.filter(s=>s.date>=first&&s.date<=today),sets=list.flatMap(s=>s.exercises.flatMap(e=>e.sets));
 return {sessions:list.length,sets:sets.length,volume:sets.reduce((sum,s)=>sum+s.weight*s.reps,0),active:new Set(list.map(s=>s.date))};
}
function trainingAnalytics(sessions){
 const p=el('div',undefined,'panel gs-analytics'),title=el('h2','Статистика тренировок'),tabs=el('div',undefined,'program-day-choices'),content=el('div');p.append(title,tabs,content);
 const show=days=>{content.replaceChildren();const t=periodTotals(sessions,days),stats=el('div',undefined,'stats');for(const [label,value] of [['Тренировок',t.sessions],['Подходов',t.sets],['Объём, кг',Math.round(t.volume)]]){const a=el('article');a.append(el('span',label),el('strong',String(value)));stats.append(a)}content.append(stats,el('p','По сохранённым записям (до 60 тренировок).','muted'));for(const b of tabs.children)b.classList.toggle('active',Number(b.dataset.days)===days)};
 for(const [n,label] of [[7,'Неделя'],[30,'Месяц'],[365,'Год']]){const b=jbutton(label,()=>show(n),'program-day-button');b.dataset.days=n;tabs.append(b)}show(30);return p;
}




function nextStrengthDay(plan,sessions){
 if(plan?.dates?.length){
  const today=dayKey(Date.now());
  const i=plan.dates.findIndex((d,j)=>d>=today&&!sessions.some(s=>s.date===d&&s.title===plan.days[j].title));
  if(i>=0)return i;
 }
 const days=planDays(plan);
 for(const s of sessions){
  const matches=days.map((d,i)=>d.title===s.title&&d.exercises.some(e=>s.exercises.some(x=>x.name===e.name))?i:-1).filter(i=>i>=0);
  if(matches.length===1)return (matches[0]+1)%days.length;
 }
 return 0;
}
function strengthHint(sessions,name,sets,reps,fixed){
 const history=[];
 for(const session of sessions){
  const list=previousStrengthSets([session],name);
  if(list.length)history.push(list);
  if(history.length===2)break;
 }
 if(!history.length)return null;
 const [last,older]=history;
 const peak=a=>Math.max(...a.map(s=>s.weight));
 const delta=older?Math.round((peak(last)-peak(older))*100)/100:0;
 const trend=older&&delta===0?'Макс. вес без изменений · ':older?'Макс. вес '+(delta>0?'↑ +':delta<0?'↓ ':'= ')+(delta||0)+' кг · ':'';
 const achieved=history.length===2&&sets>0&&reps>0&&history.every(a=>a.length>=sets&&a.slice(0,sets).every((s,i)=>s.reps>=reps&&s.weight===last[i]?.weight&&s.weight>0));
 const hint=fixed?'Вес задан в плане.':achieved?'Цель выполнена дважды. Если оставался запас и техника стабильна, можно обсудить с тренером минимальный шаг веса.':'Ориентир — прошлые подходы. Уточни вес по самочувствию.';
 return {text:trend+hint,color:delta>0?'#bdf75b':delta<0?'#ffd56b':'#ccc'};
}
function draftKey(){return journalData?.draftKey?'gsport:strength:'+journalData.draftKey:null}
function writeStrengthDraft(key,draft,until){
 localStorage.setItem(key,JSON.stringify({programRef:draft.programRef,cards:!!draft.cards,id:draft.id,title:draft.title,date:draft.date,exercises:draft.exercises,until,startedAt:draft.startedAt,...(draft.pendingSave?{pendingSave:draft.pendingSave}:{})}));
 draft.until=until;
}
function clearStrengthDraft(expectedId){
 try{const k=draftKey();if(k&&(!expectedId||JSON.parse(localStorage.getItem(k)||'null')?.id===expectedId))localStorage.removeItem(k);return true}catch{return false}
}
function queueStrengthSave(draft,key,payload,elapsed){
 if(!key||key!==draftKey()||journalDraft!==draft||!payload.consent||draft.id!==payload.id)return false;
 const pending={payload:JSON.parse(JSON.stringify(payload)),elapsed,attempted:false,paused:false};
 draft.pendingSave=pending;
 try{writeStrengthDraft(key,draft,Date.now()+86400000);return true}
 catch{delete draft.pendingSave;return false}
}
function validPendingStrength(d){
 const p=d?.pendingSave,v=p?.payload;
 return !!v&&v.id===d.id&&typeof v.id==='string'&&v.consent===true&&typeof v.title==='string'&&typeof v.date==='string'&&Array.isArray(v.exercises)&&v.exercises.length>0&&v.exercises.length<=12&&v.exercises.every(e=>typeof e?.name==='string'&&Array.isArray(e.sets)&&e.sets.length>0&&e.sets.length<=10&&e.sets.every(z=>Number.isFinite(z?.weight)&&Number.isInteger(z?.reps)))&&typeof p.attempted==='boolean'&&typeof p.paused==='boolean';
}
function renderPendingStrength(root,draft){
 const p=draft.pendingSave,v=p.payload,box=el('section',undefined,'panel gs-pending-save');
 const note=el('p',undefined,'muted');note.setAttribute('role','status');
 const unavailable=journalData.limited||!journalData.member;
 note.textContent=unavailable?'Серверная синхронизация сейчас недоступна. Запись остаётся на этом устройстве.':p.paused?'Сервер не принял запрос. Проверь сообщение и повтори вручную.':p.attempted?'Результаты на устройстве. Ожидаем подтверждения сервера.':'Результаты на устройстве. Отправим при восстановлении интернета.';
 box.append(el('h2','Ожидает сохранения'),el('strong',v.title),el('small',v.date+' · '+workoutTotals(v.exercises).sets+' подходов','muted'),note,el('small','В очереди до 24 часов. В статистику попадёт после подтверждения сервера.','muted'));
 const retry=jbutton('Синхронизировать',()=>syncPendingStrength(true),'primary');retry.disabled=!!unavailable||journalBusy;box.append(retry);
 if(!p.attempted&&!journalBusy)box.append(jbutton('Вернуться к тренировке',()=>{
  if(journalDraft!==draft||journalBusy||p.attempted)return;
  delete draft.pendingSave;
  try{writeStrengthDraft(draftKey(),draft,draft.until)}catch{draft.pendingSave=p;return}
  renderJournal();
 }));
 box.append(jbutton('Убрать из очереди',()=>journalConfirm('Удалить локальную очередь? Если сервер уже принял тренировку, она останется в дневнике.',()=>{
  if(journalBusy||journalDraft!==draft)return;
  if(!clearStrengthDraft(draft.id)){jstatus('Не удалось удалить локальную очередь.');return}
  journalDraft=null;renderJournal();jstatus('Локальная очередь удалена.');
 }),'text-button'));
 root.append(box);
}
// Also recover a confirmed local queue after restarting on the home screen.
// Ordinary unsaved drafts stay untouched until the athlete opens the journal.
async function resumeQueuedStrength(){
 const key=typeof verifiedDraftKey==='function'?verifiedDraftKey():null,session=tg?.initData;
 if(!key||journalBusy||typeof navigator!=='undefined'&&navigator.onLine===false)return false;
 let stored;try{stored=JSON.parse(localStorage.getItem('gsport:strength:'+key)||'null')}catch{return false}
 if(!validPendingStrength(stored)||!Number.isFinite(stored.until)||stored.until<=Date.now())return false;
 if(!journalData||journalData.draftKey!==key||!journalReadState().same(session))return loadJournal();
 if(!journalDraft)journalDraft=restoreStrengthDraft();
 if(journalDraft?.id===stored.id&&journalDraft.pendingSave)return syncPendingStrength();
 return false;
}
async function syncPendingStrength(manual=false){
 const d=journalDraft,p=d?.pendingSave,session=typeof tg!=='undefined'?tg?.initData:null,key=draftKey();
 if(!p||!key||!session||journalBusy||journalData?.limited||typeof data!=='undefined'&&data?.limited||!journalData?.member||!journalReadState().same(session)||typeof document!=='undefined'&&document.hidden)return false;
 if(d.until<=Date.now()){jstatus('Срок локальной очереди истёк. Проверь дневник.');return false}
 if(!manual&&p.paused)return false;
 if(typeof navigator!=='undefined'&&navigator.onLine===false){jstatus('Нет интернета. Результаты сохранены на устройстве.');return false}
 const before=journalData.sessions||[];
 // A different tab may have removed or replaced this draft. Never replay it.
 try{
  const stored=JSON.parse(localStorage.getItem(key)||'null');
  if(!validPendingStrength(stored)||stored.id!==d.id||JSON.stringify(stored.pendingSave.payload)!==JSON.stringify(p.payload)){jstatus('Локальная очередь изменилась. Открой дневник заново.');return false}
  p.attempted ||= stored.pendingSave.attempted;p.paused ||= stored.pendingSave.paused;
 }catch{jstatus('Не удалось прочитать локальную очередь.');return false}
 if(!manual&&p.paused)return false;
 // If a previous write had an unknown outcome, automatically CHECK only.
 // Never resurrect a record deleted on another device by replaying it silently.
 if(p.attempted&&!manual){
  const checked=await journalRequest('journal_dashboard');
  if(tg.initData!==session||journalDraft!==d||draftKey()!==key)return false;
  if(!checked)return false;
  if(!journalData.sessions.some(s=>s.id===d.id)){jstatus('Запись не подтверждена. Нажми «Синхронизировать» для повтора.');return false}
  return finishPendingStrength(d,before);
 }
 const attempted=p.attempted,paused=p.paused;
 p.attempted=true;p.paused=false;
 try{writeStrengthDraft(key,d,d.until)}catch{p.attempted=attempted;p.paused=paused;jstatus('Не удалось обновить локальную очередь. Попробуй снова.');return false}
 let statusCode=0;
 const {id,title,date,exercises,consent}=p.payload;
 const ok=await journalRequest('journal_save',{id,title,date,exercises,consent},status=>{statusCode=status});
 if(tg.initData!==session||journalDraft!==d||draftKey()!==key)return false;
 if(!ok){
  // Do not loop on validation, access, conflict or other definite rejections.
  if(statusCode>=400&&statusCode<500){p.paused=true;if(statusCode===400&&!attempted)p.attempted=false;try{writeStrengthDraft(key,d,d.until)}catch{}}
  const message=$('journal-status').textContent;
  renderJournal();jstatus(message||'Не удалось синхронизировать. Запись на устройстве.');
  return false;
 }
 if(!journalData.sessions.some(s=>s.id===d.id)){jstatus('Сервер не подтвердил запись. Повтори синхронизацию.');return false}
 return finishPendingStrength(d,before);
}
function finishPendingStrength(d,before){
 const p=d.pendingSave;
 clearStrengthDraft(d.id);journalDraft=null;
 journalPlanDay=nextStrengthDay(journalData.plan,journalData.sessions);
 journalAIDay=nextStrengthDay(journalData.aiPlan,journalData.sessions);
 renderJournal();
 if(typeof tab==='undefined'||tab==='journal'){
  const v=p.payload;
  showWorkoutResult(journalRoot(),v.exercises,personalRecords(before,v.exercises),{title:v.title,date:v.date,elapsed:p.elapsed,badges:typeof newlyEarnedTrainingBadges==='function'?newlyEarnedTrainingBadges(before,journalData.sessions,dayKey(Date.now())):[]});
 }
 return true;
}
function restoreStrengthDraft(){
 const k=draftKey();if(!k)return null;
 try{
  const d=JSON.parse(localStorage.getItem(k));if(!d)return null;
  if((!journalData.member&&!journalData.limited&&!validPendingStrength(d))||!Number.isFinite(d.until)||d.until<=Date.now()||journalData.sessions.some(s=>s.id===d.id)||!Array.isArray(d.exercises)||d.exercises.length>12||d.exercises.some(e=>!Array.isArray(e.sets)||e.sets.length>10)){clearStrengthDraft();return null}
  if(d.pendingSave&&!validPendingStrength(d))delete d.pendingSave;
  return d;
 }catch{clearStrengthDraft();return null}
}

function devicePlan(){
 const day=(title,rows)=>({title,exercises:rows.map(([name,reps])=>({name,reps,sets:2,weight:null}))});
 return {days:[
  day('Грудь, плечи и трицепс',[['Жим штанги лёжа',8],['Жим гантелей над головой',8],['Разведения гантелей в стороны',10],['Разгибание рук на блоке',10]]),
  day('Спина и бицепс',[['Тяга верхнего блока',10],['Горизонтальная тяга сидя',10],['Сгибание рук с гантелями',10]]),
  day('Ноги и ягодицы',[['Жим ногами сидя',10],['Румынская тяга с гантелями',8],['Ягодичный мост с опорой',10]])
 ]};
}
function deviceSessions(key){
 try{
  const rows=JSON.parse(localStorage.getItem('gsport:device:'+key)||'[]');
  return rows.filter(x=>typeof x?.title==='string'&&typeof x.date==='string'&&Array.isArray(x.exercises)&&x.exercises.every(y=>typeof y?.name==='string'&&Array.isArray(y.sets)&&y.sets.every(z=>Number.isFinite(z?.weight)&&Number.isFinite(z?.reps)))).slice(0,30);
 }catch{return []}
}
function saveDeviceSession(key,entry){
 const rows=[entry,...deviceSessions(key).filter(x=>x.id!==entry.id)].slice(0,30);
 localStorage.setItem('gsport:device:'+key,JSON.stringify(rows));
 return rows;
}
function deviceHistory(root,key){
 const rows=deviceSessions(key);if(!rows.length)return;
 const history=el('details',undefined,'panel food-summary');
 history.append(el('summary','На телефоне · '+rows.length+' трен.'));
 for(const x of rows){
  const box=el('details');box.append(el('summary',x.date+' · '+x.title));
  for(const y of x.exercises)box.append(el('p',y.name+' · '+y.sets.map(z=>z.weight+' кг × '+z.reps).join(', ')));
  box.append(jbutton('Повторить',()=>startJournal(x)));
  history.append(box);
 }
 history.append(jbutton('Удалить историю с телефона',()=>journalConfirm('Удалить только местные записи тренировок?',()=>{
  try{localStorage.removeItem('gsport:device:'+key)}catch{jstatus('Не удалось удалить записи.');return}
  if(journalData.limited)journalData.sessions=[];
  renderJournal();
 }),'text-button'));
 root.append(history);
}
function renderDevicePlan(root){
 const plan=devicePlan(),panel=el('div',undefined,'panel workout-launch');
 let index=nextStrengthDay(plan,journalData.sessions);
 if(typeof programView==='function'&&programView.week){
  programView.week(root,[{id:'local',label:'На телефоне · 3 дня',plan,index}],journalData.sessions);
  root.append(el('small','Временная программа · записи только на этом устройстве.','muted'),jbutton('Начать вручную',()=>startJournal()),jbutton('Библиотека упражнений',()=>openExerciseCatalog('all','journal'),'text-button'));
  if(typeof openStrengthProgress==='function')root.append(jbutton('Мой прогресс →',()=>openStrengthProgress('journal'),'secondary'));
  deviceHistory(root,journalData.draftKey);return;
 }
 const title=el('h2'),tabs=el('div',undefined,'program-day-choices'),list=el('div');
 function choose(i){
  index=i;title.textContent=plan.days[i].title;
  [...tabs.children].forEach((b,j)=>{b.classList.toggle('active',j===i);b.setAttribute('aria-pressed',String(j===i))});
  if(typeof programView==='function'){programView(list,plan.days[i],'Начать тренировку');return}
  list.replaceChildren(...plan.days[i].exercises.map(x=>el('p',x.name+' · '+x.sets+' × '+x.reps)));
 }
 plan.days.forEach((d,i)=>tabs.append(jbutton('День '+(i+1),()=>choose(i),'program-day-button')));
 choose(index);
 panel.append(el('small','Временная программа · 3 дня. План ИИ недоступен.'),tabs,...(typeof programView==='function'?[]:[title,jbutton('Начать тренировку',()=>startJournal(plan.days[index]),'primary')]),list,el('small','Разомнись и выбери посильный вес. Оставь запас в 2–3 повторения. Между занятиями отдыхай.'),jbutton('Начать вручную',()=>startJournal()),jbutton('Библиотека упражнений',()=>openExerciseCatalog('all','journal'),'text-button'));
 root.append(panel);if(typeof openStrengthProgress==='function')root.append(jbutton('Мой прогресс →',()=>openStrengthProgress('journal'),'secondary'));deviceHistory(root,journalData.draftKey);
}
