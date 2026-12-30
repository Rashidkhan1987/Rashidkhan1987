'use strict';
const hyPlanUnitLabels={meters:'метров',seconds:'секунд',reps:'повторений'};
const hyPlanExamples=[['Бег','meters'],['SkiErg','meters'],['Толкание саней','meters'],['Тяга саней','meters'],['Бёрпи с прыжком в длину','meters'],['RowErg','meters'],['Фермерская прогулка','meters'],['Выпады с сэндбэгом','meters'],['Wall Balls','reps']];
function hyroxBlockText(b){return b.name+' · '+(b.rounds>1?b.rounds+' × ':'')+b.amount+' '+hyPlanUnitLabels[b.unit]+(b.load==null?'':' · '+b.load+' кг')}
function hyPlanSelect(label,items,value){
 const wrap=el('label',label),input=el('select');for(const [k,n] of items){const o=el('option',n);o.value=k;input.append(o)}input.value=value;wrap.append(input);return {wrap,input}
}
function hyroxBlockFields(container,initial,quick=null){
 const fields=[];
 const changed=()=>{fields.forEach(f=>f.refresh?.());quick?.changed?.()};
 const add=jbutton('＋ Станция / упражнение',()=>{const item=addBlock();item?.open?.(true);changed()},'secondary');container.append(add);
 function addBlock(b={}){
  if(fields.length>=12)return;
  const box=el('div',undefined,'journal-exercise'),header=el('div',undefined,'section-title');box.append(header);
  const item={box};fields.push(item);
  const remove=()=>{fields.splice(fields.indexOf(item),1);box.remove();add.disabled=false;changed()};
  const rm=jbutton('Убрать',()=>quick?confirmCoach('Убрать станцию из черновика?',remove):remove(),'text-button');
  header.append(el('h3','Упражнение'),rm);
  const picker=hyPlanSelect('Станции HYROX',[['','Своё упражнение'],...hyPlanExamples.map(([n])=>[n,n])],hyPlanExamples.some(([n])=>n===b.name)?b.name:'');
  const name=jfield('Название','text',b.name||'',{maxLength:60,placeholder:'Например: Бег'}),unit=hyPlanSelect('Единица нагрузки',Object.entries(hyPlanUnitLabels),b.unit||'meters');
  const grid=el('div',undefined,'journal-fields'),amount=jfield('Количество','number',b.amount??'',{min:1,max:50000,step:1}),rounds=jfield('Круги / подходы','number',b.rounds??1,{min:1,max:20,step:1}),load=jfield('Вес, кг','number',b.load??'',{min:0,max:1000,step:0.01,required:false});grid.append(amount.wrap,rounds.wrap,load.wrap);
  const refresh=()=>{amount.input.max={meters:50000,seconds:21600,reps:1000}[unit.input.value]||1000};
  picker.input.addEventListener('change',()=>{if(!picker.input.value)return;name.input.value=picker.input.value;unit.input.value=hyPlanExamples.find(x=>x[0]===picker.input.value)?.[1]||'meters';refresh();changed()});name.input.addEventListener('input',()=>{picker.input.value=hyPlanExamples.some(([n])=>n===name.input.value)?name.input.value:'';changed()});unit.input.addEventListener('change',()=>{refresh();changed()});refresh();
  Object.assign(item,{name:name.input,unit:unit.input,amount:amount.input,rounds:rounds.input,load:load.input});box.append(picker.wrap,name.wrap,unit.wrap,grid);container.insertBefore(box,add);add.disabled=fields.length>=12;
  if(quick){
   box.className+=' hy-compact-row';
   const controls=[header,picker.wrap,name.wrap,unit.wrap,grid],summary=jbutton('',()=>{item.open(!item.expanded)},'hy-compact-summary');
   box.insertBefore(summary,header);
   item.open=open=>{if(open)for(const f of fields)if(f!==item)f.open?.(false);item.expanded=open;controls.forEach(x=>x.hidden=!open);summary.setAttribute('aria-expanded',String(open))};
   item.refresh=()=>{summary.textContent=(name.input.value||'Новая станция')+' · '+(rounds.input.value||'—')+' × '+(amount.input.value||'—')+' '+(hyPlanUnitLabels[unit.input.value]||'')+(load.input.value!==''?' · '+load.input.value+' кг':'')};
   const copy=jbutton('Копировать',()=>{if(fields.length>=12)return;addBlock(rawItem(item))?.open?.(true);changed()},'secondary');
   header.append(copy);
   for(const input of [amount.input,rounds.input,load.input])input.addEventListener('input',changed);
   item.refresh();item.open(fields.length===1||!b.name);
  }
  return item;
 }
 const rawItem=f=>({name:String(f.name.value||''),unit:f.unit.value,amount:String(f.amount.value??''),rounds:String(f.rounds.value??''),load:String(f.load.value??'')});
 (initial?.length?initial:[{}]).forEach(addBlock);
 const read=()=>fields.map(f=>({name:f.name.value,unit:f.unit.value,amount:Number(f.amount.value),rounds:Number(f.rounds.value),load:f.load.value===''?null:Number(f.load.value)}));
 read.raw=()=>fields.map(rawItem);
 read.invalid=()=>{for(const f of fields){const a=Number(f.amount.value),r=Number(f.rounds.value),w=Number(f.load.value);if(!f.name.value.trim()||f.name.value.length>60||!Object.hasOwn(hyPlanUnitLabels,f.unit.value)||!Number.isInteger(a)||a<1||a>Number(f.amount.max)||!Number.isInteger(r)||r<1||r>20||f.load.value!==''&&(!Number.isFinite(w)||w<0||w>1000||Math.abs(w*100-Math.round(w*100))>1e-6))return f}return null};
 return read;
}
function hyroxPlanEditor(c,template=null){
 const wrap=card(),form=el('form',undefined,'coach-form hy-quick-editor');form.noValidate=true;wrap.append(el('h2','Программа HYROX'));
 const owner=coachQuickOwner(),version=template?template.revision??null:c.hyroxPlan?.id??null,key=template&&owner?'gsport:coach-template-draft:'+owner+':'+(template.id||'new-hyrox'):owner&&/^[a-f0-9]{16}$/.test(c.code)?'gsport:coach-hyrox-draft:'+owner+':'+c.code:null,local=()=>!!key&&coachQuickOwner()===owner;
 const state=typeof coachEditor!=='undefined'&&['hyrox_plan','template_hyrox'].includes(coachEditor?.op)?coachEditor:null,safe=v=>{if(state)state.draftSafe=v};
 let saved=key?coachQuickStorage(key):null;
 const short=(x,n)=>typeof x==='string'&&x.length<=n;
 if(!saved||saved.version!==1||!Number.isFinite(saved.at)||saved.at>Date.now()+60000||Date.now()-saved.at>coachQuickDraftTTL||!short(saved.title,80)||!Array.isArray(saved.days)||saved.days.length<1||saved.days.length>5||saved.days.some(d=>!short(d?.title,80)||!Array.isArray(d.blocks)||d.blocks.length>12||d.blocks.some(x=>!short(x?.name,60)||!Object.hasOwn(hyPlanUnitLabels,x.unit)||!short(x.amount,16)||!short(x.rounds,12)||!short(x.load,16))))saved=null;
 const restored=saved?.base===version,initial=restored?saved:{title:template?.name||c.hyroxPlan?.title||'Подготовка HYROX',days:c.hyroxPlan?.days?.length?c.hyroxPlan.days:[{},{}]};
 const title=jfield(template?'Название шаблона':'Название программы','text',initial.title,{maxLength:template?40:80}),status=el('p',restored?'Черновик восстановлен.':saved?'Назначенный план изменился. Старый черновик не применён.':'Черновик сохраняется на этом устройстве.','muted');
 form.append(title.wrap,status);
 const list=el('div',undefined,'program-days coach-single-day'),fields=[],tabs=coachPlanDayTabs(fields,list);form.append(tabs.bar,list);
 let ready=false,last='';
 const snapshot=()=>({title:String(title.input.value),days:fields.map(f=>({title:String(f.title.value),blocks:f.read.raw()}))});
 function persist(){
  if(!ready||wrap.isConnected===false||state&&typeof coachEditor!=='undefined'&&coachEditor!==state)return;
  const value=snapshot(),text=JSON.stringify(value);if(last===text)return;last=text;
  if(!local()){safe(false);return}
  try{localStorage.setItem(key,JSON.stringify({version:1,base:version,at:Date.now(),...value}));safe(true);status.textContent='✓ Черновик сохранён на этом устройстве.'}catch{safe(false);status.textContent='Черновик не сохранился. Не закрывай редактор.'}
 }
 const add=jbutton('＋ Добавить день',()=>{appendDay();tabs.select(fields.at(-1));sync();persist()},'secondary'),count=el('p',undefined,'muted');form.append(count,add);
 function sync(){fields.forEach((f,i)=>{f.summary.textContent='День '+(i+1)+(f.title.value.trim()?' · '+f.title.value.trim():'');f.remove.disabled=fields.length<=1;f.copy.disabled=fields.length>=5});count.textContent='Тренировочных дней: '+fields.length+' из 5';add.disabled=fields.length>=5;tabs.sync()}
 function appendDay(d={},open=true){
  if(fields.length>=5)return;
  const details=el('details',undefined,'program-day-editor'),summary=el('summary');details.open=open;details.append(summary);
  const dayTitle=jfield('Название дня','text',d.title||'',{maxLength:80,placeholder:'Например, интервалы'});details.append(dayTitle.wrap);
  const blocks=el('div',undefined,'journal-exercises');details.append(blocks);const read=hyroxBlockFields(blocks,d.blocks,{changed:persist});
  const f={details,summary,title:dayTitle.input,read};f.remove=jbutton('Убрать день',()=>{if(fields.length<=1)return;fields.splice(fields.indexOf(f),1);details.remove();sync();persist()},'text-button');
  f.copy=jbutton('Копировать день',()=>{if(fields.length>=5)return;appendDay({title:(f.title.value||'День').slice(0,70)+' · копия',blocks:f.read.raw()});tabs.select(fields.at(-1));sync();persist()},'secondary');
  details.append(f.copy,f.remove);fields.push(f);list.append(details);dayTitle.input.addEventListener('input',()=>{sync();persist()});
 }
 const sources=typeof coachData!=='undefined'&&coachData?[
  ...coachData.clients.filter(x=>x.code!==c.code&&x.hyroxPlan?.days?.length).map(x=>({name:x.name,days:x.hyroxPlan.days})),
  ...(coachData.templates||[]).filter(t=>t.kind==='hyrox'&&t.plan?.days?.length).map(t=>({name:'Шаблон: '+t.name,days:t.plan.days}))
 ]:[];
 if(sources.length){
  const panel=el('div',undefined,'plan-import-panel'),tools=el('div',undefined,'plan-import-tools');tools.hidden=true;
  const from=hyPlanSelect('Источник',sources.map((x,i)=>[String(i),x.name]),'0'),day=el('select');day.setAttribute('aria-label','День HYROX для копирования');
  const syncSource=()=>{day.replaceChildren();for(const [i,d] of (sources[Number(from.input.value)]?.days||[]).entries()){const o=el('option',(i+1)+' · '+d.title);o.value=String(i);day.append(o)}day.value='0'};from.input.addEventListener('change',syncSource);syncSource();
  tools.append(from.wrap,day,jbutton('Добавить в черновик',()=>{const d=sources[Number(from.input.value)]?.days[Number(day.value)];if(!d||coachBusy||key&&!local())return;if(fields.length>=5){status.textContent='Уже 5 дней. Освободи один день.';return}appendDay({title:d.title,blocks:d.blocks.map(b=>({...b,load:null}))});tabs.select(fields.at(-1));sync();persist()},'primary'));
  panel.append(jbutton('Копировать день из другой программы',()=>{tools.hidden=!tools.hidden},'secondary'),tools);form.append(panel);
 }
 initial.days.forEach((d,i)=>appendDay(d,i===0));sync();if(Number.isInteger(state?.initialDay)&&fields[state.initialDay])tabs.select(fields[state.initialDay]);last=JSON.stringify(snapshot());ready=true;safe(true);title.input.addEventListener('input',persist);
 const reset=jbutton('Сбросить черновик',()=>confirmCoach('Удалить черновик HYROX? Назначенный план останется.',()=>{if(key&&local())try{localStorage.removeItem(key)}catch{status.textContent='Не удалось удалить черновик.';return}ready=false;fields.length=0;list.replaceChildren();title.input.value=c.hyroxPlan?.title||'Подготовка HYROX';(c.hyroxPlan?.days?.length?c.hyroxPlan.days:[{},{}]).forEach((d,i)=>appendDay(d,i===0));sync();last=JSON.stringify(snapshot());ready=true;safe(true);status.textContent='Черновик сброшен.'}),'text-button');form.append(reset);
 const submit=el('button',template?'Сохранить в библиотеку':'Назначить программу HYROX','primary');submit.type='submit';form.append(submit,jbutton('Отмена',()=>{persist();const go=()=>{coachEditor=null;renderCoach()};if(typeof coachCloseEditor==='function')coachCloseEditor(go);else go()}));
 form.addEventListener('submit',e=>{e.preventDefault();if(coachBusy||key&&!local())return;persist();if(!title.input.value.trim()){status.textContent='Укажи название программы.';return}for(const [i,f] of fields.entries()){const bad=f.read.invalid();if(!f.title.value.trim()||bad||!f.read().length){tabs.select(f);bad?.open?.(true);status.textContent='День '+(i+1)+': проверь название и параметры станции.';return}}const values={code:c.code,title:title.input.value,days:fields.map(f=>({title:f.title.value,blocks:f.read()})),expectedPlanId:version};confirmCoach(template?'Сохранить шаблон HYROX без назначения?':'Назначить только программу HYROX на '+fields.length+' трен. дн.?',()=>{if(key&&!local()||wrap.isConnected===false)return;mutate(template?'template_write':'hyrox_plan',template?{kind:'hyrox',name:values.title,title:values.title,days:values.days,...(template.id?{templateId:template.id,revision:template.revision}:{})}:values,()=>{if(local())try{localStorage.removeItem(key)}catch{}})})});wrap.append(form);return wrap;
}
let hyPlanDay=0,hyPlanDraft=null,hyCustomForm=null;
function closeHyroxPlanForm(){hyPlanDraft=null}
function closeHyroxCustomForm(){hyCustomForm=null}
function clearHyroxPlan(){closeHyroxCustomForm();closeHyroxPlanForm();hyPlanDay=0;$('hy-plan').replaceChildren()}
function renderHyroxPlan(){
 const root=$('hy-plan');root.replaceChildren();
 if(!hyData?.member){closeHyroxCustomForm();const p=el('div',undefined,'panel');p.append(el('h2','Мой план HYROX'),el('p','Подключи клуб для персональной программы.'),jbutton('Подключиться',()=>selectTab('schedule'),'secondary'));root.append(p);return}
 const plan=hyData.plan,p=el('div',undefined,'panel');p.append(el('h2','Мой план HYROX'));
 if(!plan?.days?.length){p.append(el('p','Тренер пока не назначил программу HYROX.'));root.append(p);renderHyroxCustom(root);return}
 if(hyPlanDraft?.planId!==plan.id)closeHyroxPlanForm();
 hyPlanDay=Math.min(Math.max(hyPlanDay,0),plan.days.length-1);
 p.append(el('h3',plan.title));const choices=el('div',undefined,'program-day-choices'),detail=el('div',undefined,'program-day-detail');choices.setAttribute('aria-label','Дни HYROX');
 function show(i){hyPlanDay=i;for(const [j,b] of [...choices.children].entries()){b.classList.toggle('active',i===j);b.setAttribute('aria-pressed',String(i===j))}const d=plan.days[i];detail.replaceChildren();detail.append(el('h3',d.title));for(const b of d.blocks)detail.append(el('p',hyroxBlockText(b)));
  detail.append(jbutton('Записать выполнение',()=>{if(hyBusy)return;closeHyroxCustomForm();hyPlanDraft={planId:plan.id,dayIndex:i,nonce:hyNewNonce()};renderHyroxPlan()},'primary'));
 }
 for(let i=0;i<plan.days.length;i++)choices.append(jbutton('День '+(i+1),()=>{if(hyBusy)return;closeHyroxPlanForm();show(i);const old=$('hy-plan-result');if(old)old.remove()},'program-day-button'));
 p.append(choices,detail);root.append(p);show(hyPlanDay);
 if(hyPlanDraft){
  const draft=hyPlanDraft,d=plan.days[draft.dayIndex],form=el('form',undefined,'panel hy-form');form.id='hy-plan-result';form.append(el('h2','Результат · '+d.title));
  const dateInput=jfield('Дата','date',dayKey(Date.now()),{max:dayKey(Date.now()),min:dayKey(Date.now()-365*dayms)}),minutes=jfield('Минуты','number','',{min:0,max:600,step:1}),seconds=jfield('Секунды','number',0,{min:0,max:59,step:1}),complete=hyPlanSelect('Выполнение',[['complete','Завершено'],['partial','Частично']],'complete');
  const grid=el('div',undefined,'hy-form-grid');grid.append(minutes.wrap,seconds.wrap);form.append(dateInput.wrap,grid,complete.wrap);
  const consent=el('input');consent.type='checkbox';consent.required=true;const c=el('label',undefined,'check');c.append(consent,document.createTextNode('Согласен сохранить результат до 90 дней; при сбое связи — на этом устройстве до 24 часов для отправки.'));form.append(c);
  const submit=el('button','Сохранить результат','primary');submit.type='submit';form.append(submit,jbutton('Отмена',()=>{closeHyroxPlanForm();renderHyroxPlan()}));
  form.addEventListener('submit',async e=>{e.preventDefault();if(hyBusy)return;const total=Number(minutes.input.value)*60+Number(seconds.input.value);if(!Number.isInteger(total)||total<1||total>36000){hyStatus('Укажи время от 1 секунды до 600 минут.');return}submit.disabled=true;try{await hyRequest('hyrox_plan_save',{...draft,date:dateInput.input.value,seconds:total,completion:complete.input.value,confirm:consent.checked})}finally{submit.disabled=false}});
  root.append(form);
 }
 renderHyroxCustom(root);
}

function renderHyroxCustom(root){
 if(hyCustomForm){root.append(hyCustomForm);return}
 const button=jbutton('＋ Своя тренировка',()=>{
  if(hyBusy||!hyData?.member)return;
  closeHyroxPlanForm();hyCustomForm=buildHyroxCustomForm();renderHyroxPlan();hyCustomForm.scrollIntoView?.({block:'start'});
 },'primary');
 root.append(button);
}
function buildHyroxCustomForm(seed=null){
 const id=hyNewNonce(),form=el('form',undefined,'panel hy-form');form.id='hy-custom-form';
 form.append(el('h2','Своя тренировка HYROX'),el('p','Запиши выполненные упражнения и фактическую нагрузку.'));
 const title=jfield('Название','text',seed?.title||'',{maxLength:80,placeholder:'Например, интервалы и сани'}),dateInput=jfield('Дата','date',dayKey(Date.now()),{max:dayKey(Date.now()),min:dayKey(Date.now()-365*dayms)});
 form.append(title.wrap,dateInput.wrap);
 const blocks=el('div',undefined,'journal-exercises');form.append(blocks);const read=hyroxBlockFields(blocks,seed?.blocks);
 const minutes=jfield('Минуты','number','',{min:0,max:600,step:1,required:false}),seconds=jfield('Секунды','number','',{min:0,max:59,step:1,required:false});
 const grid=el('div',undefined,'hy-form-grid');grid.append(minutes.wrap,seconds.wrap);
 const completion=hyPlanSelect('Выполнение',[['complete','Завершено'],['partial','Частично']],'complete');
 form.append(el('h3','Общее время (необязательно)'),grid,completion.wrap);
 const consent=el('input');consent.type='checkbox';consent.required=true;const label=el('label',undefined,'check');
 label.append(consent,document.createTextNode('Согласен сохранить результат до 90 дней; при сбое связи — на этом устройстве до 24 часов для отправки.'));form.append(label);
 const error=el('p',undefined,'status');error.setAttribute('role','status');form.append(error);
 const submit=el('button','Сохранить тренировку','primary');submit.type='submit';form.append(submit,jbutton('Отмена',()=>{if(hyBusy)return;closeHyroxCustomForm();renderHyroxPlan()}));
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(hyBusy)return;error.textContent='';
  const values=read(),blank=minutes.input.value===''&&seconds.input.value==='',total=blank?null:Number(minutes.input.value)*60+Number(seconds.input.value);
  if(!values.length){error.textContent='Добавь хотя бы одно упражнение.';return}
  if(total!==null&&(!Number.isInteger(total)||total<1||total>36000)){error.textContent='Укажи время до 600 минут или оставь поля пустыми.';return}
  if(!consent.checked){error.textContent='Подтверди сохранение.';return}
  submit.disabled=true;form.inert=true;
  try{if(!await hyRequest('hyrox_custom_save',{nonce:id,title:title.input.value,date:dateInput.input.value,blocks:values,seconds:total,completion:completion.input.value,confirm:consent.checked}))error.textContent=$('hy-status').textContent||'Не удалось сохранить тренировку.'}
  finally{submit.disabled=false;form.inert=false}
 });
 return form;
}
