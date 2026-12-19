'use strict';
let journalData=null,journalBusy=false,journalDraft=null;
const journalRoot=()=>$('journal-content');
const jstatus=t=>{$('journal-status').textContent=t||''};
const jbutton=(text,fn,cls='secondary')=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b};
function jfield(label,type,value,options={}){
 const wrap=el('label',label),input=el('input');input.type=type;input.value=value??'';input.required=options.required!==false;
 for(const [key,val] of Object.entries(options))if(key!=='required')input[key]=val;
 wrap.append(input);return {wrap,input};
}
function trainingFields(container,initial,planMode){
 const fields=[];
 function addExercise(x={}){
  if(fields.length>=12)return;
  const box=el('div',undefined,'journal-exercise'),heading=el('div',undefined,'section-title');
  const field={box,sets:[]};fields.push(field);
  heading.append(el('h3','Упражнение'),jbutton('Убрать',()=>{fields.splice(fields.indexOf(field),1);box.remove()},'text-button'));box.append(heading);
  const exercise=jfield('Название','text',x.name,{maxLength:60,placeholder:'Например, жим лёжа'});field.name=exercise.input;box.append(exercise.wrap);if(typeof exercisePicker==='function')box.append(exercisePicker(exercise.input));
  if(planMode){
   const grid=el('div',undefined,'journal-fields');
   const sets=jfield('Подходы','number',x.sets??3,{min:1,max:10,step:1}),reps=jfield('Повторения','number',x.reps??10,{min:1,max:100,step:1}),weight=jfield('Вес, кг','number',x.weight??'',{min:0,max:1000,step:0.01,required:false,placeholder:'По желанию'});
   Object.assign(field,{count:sets.input,reps:reps.input,weight:weight.input});grid.append(sets.wrap,reps.wrap,weight.wrap);box.append(grid);
  }else{
   const rows=el('div',undefined,'journal-sets');box.append(rows);
   const addSet=(s={})=>{
    if(field.sets.length>=10)return;
    const line=el('div',undefined,'journal-set');
    const reps=jfield('Повт.','number',s.reps??'',{min:1,max:100,step:1}),weight=jfield('Кг','number',s.weight??'',{min:0,max:1000,step:0.01});
    const set={reps:reps.input,weight:weight.input};field.sets.push(set);line.append(reps.wrap,weight.wrap,jbutton('×',()=>{field.sets.splice(field.sets.indexOf(set),1);line.remove()},'journal-remove'));rows.append(line);
   };
   (Array.isArray(x.sets)?x.sets:[{}]).forEach(addSet);box.append(jbutton('＋ Подход',()=>addSet(),'text-button'));
  }
  container.insertBefore(box,add);
 }
 const add=jbutton('＋ Упражнение',()=>addExercise(),'secondary');container.append(add);
 (initial?.length?initial:[{}]).forEach(addExercise);
 return ()=>fields.map(f=>planMode?{name:f.name.value,sets:Number(f.count.value),reps:Number(f.reps.value),weight:f.weight.value===''?null:Number(f.weight.value)}:{name:f.name.value,sets:f.sets.map(s=>({reps:Number(s.reps.value),weight:Number(s.weight.value)}))});
}
function trainingPlanEditor(c){
 const wrap=card(),form=el('form',undefined,'coach-form');wrap.append(el('h2','Тренировка клиента'),el('p','Назначь упражнения и целевые подходы. Клиент увидит план в дневнике. Можно заменить его новым.'));
 const title=jfield('Название тренировки','text',c.trainingPlan?.title||'',{maxLength:80,placeholder:'Например, День ног'});form.append(title.wrap);
 const exercises=el('div',undefined,'journal-exercises');form.append(exercises);const read=trainingFields(exercises,c.trainingPlan?.exercises,true);
 const submit=el('button','Назначить тренировку','primary');submit.type='submit';form.append(submit,jbutton('Отмена',()=>{coachEditor=null;renderCoach()}));
 form.addEventListener('submit',e=>{e.preventDefault();const values={code:c.code,title:title.input.value,exercises:read()};confirmCoach('Назначить клиенту этот план?',()=>mutate('training_plan',values))});wrap.append(form);return wrap;
}
async function journalRequest(action,extra={}){
 if(journalBusy||!tg?.initData)return false;
 journalBusy=true;jstatus('Загружаем…');const inputs=[...journalRoot().querySelectorAll('button,input')];inputs.forEach(x=>x.disabled=true);
 try{
  const res=await fetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...extra}),cache:'no-store'}),out=await res.json();
  if(!res.ok){if(res.status===401){journalData=null;journalDraft=null;journalRoot().replaceChildren()}throw Error(out.error||'Ошибка соединения')}
  journalData=out.journal;jstatus(out.message||'');return true;
 }catch(e){jstatus(e.message||'Не удалось подключиться.');return false}finally{journalBusy=false;inputs.forEach(x=>x.disabled=false)}
}
async function loadJournal(){if(await journalRequest('journal_dashboard')){if(!journalDraft)renderJournal()}}
function startJournal(plan){
 if(journalBusy)return;
 journalDraft={id:nonce(),title:plan?.title||'',date:dayKey(Date.now()),exercises:plan?.exercises.map(x=>({name:x.name,sets:Array.from({length:x.sets},()=>({reps:x.reps,weight:x.weight??''}))}))||[]};
 renderJournal();
}
function renderJournalForm(root){
 const draft=journalDraft,form=el('form',undefined,'panel hy-form');
 form.append(el('h2','Выполненная тренировка'),el('p','Оставь только выполненные подходы. Укажи фактический вес и повторения; для упражнений без дополнительного веса введи 0 кг.'));
 const title=jfield('Название','text',draft.title,{maxLength:80,placeholder:'Например, Спина'}),dateInput=jfield('Дата','date',draft.date,{max:dayKey(Date.now()),min:'2000-01-01'});form.append(title.wrap,dateInput.wrap);
 const exercises=el('div',undefined,'journal-exercises');form.append(exercises);const read=trainingFields(exercises,draft.exercises,false);
 const consent=el('input');consent.type='checkbox';consent.required=true;const label=el('label',undefined,'check');label.append(consent,document.createTextNode('Согласен сохранять личные результаты до 90 дней после последнего изменения. Они не видны тренеру и другим клиентам, не отправляются ИИ.'));form.append(label);
 const save=el('button','Сохранить тренировку','primary');save.type='submit';form.append(save,jbutton('Отмена',()=>{journalDraft=null;renderJournal()}));
 form.addEventListener('submit',async e=>{e.preventDefault();if(await journalRequest('journal_save',{id:draft.id,title:title.input.value,date:dateInput.input.value,exercises:read(),consent:consent.checked})){journalDraft=null;renderJournal()}});
 root.append(form);
}
function journalConfirm(message,fn){try{if(tg?.showConfirm){tg.showConfirm(message,ok=>{if(ok)fn()});return}}catch{}if(window.confirm(message))fn()}
function renderJournal(){
 const root=journalRoot();root.replaceChildren();if(!journalData)return;
 if(journalDraft){renderJournalForm(root);return}
 const {member,plan,sessions}=journalData;
 if(!member){const x=el('div',undefined,'panel');x.append(el('h2','Подключи клуб'),el('p','Новые записи доступны участникам клуба.'),jbutton('Подключить запись',()=>selectTab('schedule'),'primary'));root.append(x)}
 const rows=sessions.flatMap(s=>s.exercises.flatMap(e=>e.sets.map(z=>({...z,name:e.name}))));
 const stats=el('div',undefined,'stats');for(const [label,value] of [['Тренировок в дневнике',sessions.length],['Выполнено подходов',rows.length]]){const tile=el('article');tile.append(el('span',label),el('strong',String(value)));stats.append(tile)}root.append(stats);
 if(member){
  const p=el('div',undefined,'panel');p.append(el('h2','План тренера'));
  if(plan){p.append(el('h3',plan.title));for(const x of plan.exercises)p.append(el('p',x.name+' · '+x.sets+' × '+x.reps+(x.weight===null?'':' · '+x.weight+' кг')));p.append(jbutton('Начать по плану',()=>startJournal(plan),'primary'))}
  else p.append(el('p','Тренер пока не назначил структурированную тренировку.'));
  root.append(p,jbutton('＋ Своя тренировка',()=>startJournal(null),'primary'));
 }
 const progress=el('div',undefined,'panel');progress.append(el('h2','Прогресс'));
 if(!rows.length)progress.append(el('p','Здесь появятся лучшие веса и история по упражнениям.'));
 else{
  const groups=new Map();for(const r of rows){const k=r.name.trim().toLocaleLowerCase('ru');if(!groups.has(k))groups.set(k,r.name)}
  const select=el('select');for(const [k,n] of groups){const o=el('option',n);o.value=k;select.append(o)}const field=el('label',undefined,'hy-label');field.append(el('span','Упражнение'),select);progress.append(field);
  const chart=el('div',undefined,'journal-progress');progress.append(chart);
  const update=()=>{chart.replaceChildren();const points=sessions.map(s=>({date:s.date,sets:s.exercises.filter(e=>e.name.toLocaleLowerCase('ru')===select.value).flatMap(e=>e.sets)})).filter(p=>p.sets.length);const max=Math.max(...points.flatMap(p=>p.sets.map(r=>r.weight)));chart.append(el('strong','Лучший вес: '+max+' кг'));for(const p of points.slice(0,8)){const best=Math.max(...p.sets.map(r=>r.weight)),row=el('div',undefined,'journal-bar-row'),bar=el('progress');bar.max=max||1;bar.value=best;row.append(el('span',p.date.slice(5)),bar,el('b',best+' кг'));chart.append(row)}};
  select.addEventListener('change',update);update();
 }root.append(progress,el('h2','История'));
 if(!sessions.length)root.append(el('p','Тренировок пока нет.','empty'));
 for(const s of sessions){const item=el('details',undefined,'panel journal-history'),summary=el('summary',s.title+' · '+s.date);item.append(summary);for(const x of s.exercises){item.append(el('h3',x.name),el('p',x.sets.map(z=>z.reps+' × '+z.weight+' кг').join(' · ')))}item.append(jbutton('Удалить запись',()=>journalConfirm('Удалить эту тренировку?',async()=>{if(await journalRequest('journal_delete',{id:s.id,confirm:true}))renderJournal()}),'text-button'));root.append(item)}
 if(sessions.length)root.append(jbutton('Удалить весь дневник',()=>journalConfirm('Удалить все записи дневника? Это необратимо.',async()=>{if(await journalRequest('journal_delete',{id:'all',confirm:true}))renderJournal()})));
 root.append(el('p','До 60 тренировок. Записи хранятся до 90 дней после последнего изменения. Отметка посещения и абонемент от дневника не зависят.','muted'));
}
