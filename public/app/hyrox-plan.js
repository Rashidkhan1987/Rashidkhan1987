'use strict';
const hyPlanUnitLabels={meters:'метров',seconds:'секунд',reps:'повторений'};
const hyPlanExamples=[['Бег','meters'],['SkiErg','meters'],['Толкание саней','meters'],['Тяга саней','meters'],['Бёрпи с прыжком в длину','meters'],['RowErg','meters'],['Фермерская прогулка','meters'],['Выпады с сэндбэгом','meters'],['Wall Balls','reps']];
function hyroxBlockText(b){return b.name+' · '+(b.rounds>1?b.rounds+' × ':'')+b.amount+' '+hyPlanUnitLabels[b.unit]+(b.load==null?'':' · '+b.load+' кг')}
function hyPlanSelect(label,items,value){
 const wrap=el('label',label),input=el('select');for(const [k,n] of items){const o=el('option',n);o.value=k;input.append(o)}input.value=value;wrap.append(input);return {wrap,input}
}
function hyroxBlockFields(container,initial){
 const fields=[];
 const add=jbutton('＋ Станция / упражнение',()=>addBlock(),'secondary');container.append(add);
 function addBlock(b={}){
  if(fields.length>=12)return;
  const box=el('div',undefined,'journal-exercise'),header=el('div',undefined,'section-title');box.append(header);
  const item={box};fields.push(item);header.append(el('h3','Упражнение'),jbutton('Убрать',()=>{fields.splice(fields.indexOf(item),1);box.remove();add.disabled=false},'text-button'));
  const picker=hyPlanSelect('Станции HYROX',[['','Своё упражнение'],...hyPlanExamples.map(([n])=>[n,n])],hyPlanExamples.some(([n])=>n===b.name)?b.name:'');
  const name=jfield('Название','text',b.name||'',{maxLength:60,placeholder:'Например: Бег'}),unit=hyPlanSelect('Единица нагрузки',Object.entries(hyPlanUnitLabels),b.unit||'meters');
  const grid=el('div',undefined,'journal-fields'),amount=jfield('Количество','number',b.amount??'',{min:1,max:50000,step:1}),rounds=jfield('Круги / подходы','number',b.rounds??1,{min:1,max:20,step:1}),load=jfield('Вес, кг','number',b.load??'',{min:0,max:1000,step:0.01,required:false});grid.append(amount.wrap,rounds.wrap,load.wrap);
  const refresh=()=>{amount.input.max={meters:50000,seconds:21600,reps:1000}[unit.input.value]||1000};
  picker.input.addEventListener('change',()=>{if(!picker.input.value)return;name.input.value=picker.input.value;unit.input.value=hyPlanExamples.find(x=>x[0]===picker.input.value)?.[1]||'meters';refresh()});name.input.addEventListener('input',()=>{picker.input.value=hyPlanExamples.some(([n])=>n===name.input.value)?name.input.value:''});unit.input.addEventListener('change',refresh);refresh();
  Object.assign(item,{name:name.input,unit:unit.input,amount:amount.input,rounds:rounds.input,load:load.input});box.append(picker.wrap,name.wrap,unit.wrap,grid);container.insertBefore(box,add);add.disabled=fields.length>=12;
 }
 (initial?.length?initial:[{}]).forEach(addBlock);
 return ()=>fields.map(f=>({name:f.name.value,unit:f.unit.value,amount:Number(f.amount.value),rounds:Number(f.rounds.value),load:f.load.value===''?null:Number(f.load.value)}));
}
function hyroxPlanEditor(c){
 const wrap=card(),form=el('form',undefined,'coach-form');wrap.append(el('h2','Программа HYROX'),el('p','Отдельно от силового плана. Укажи дистанцию, время или повторения для каждой станции.'));
 const title=jfield('Название программы','text',c.hyroxPlan?.title||'Подготовка HYROX',{maxLength:80});form.append(title.wrap);
 const list=el('div',undefined,'program-days'),fields=[];form.append(list);
 const add=jbutton('＋ Добавить день',()=>{appendDay();sync()},'secondary'),count=el('p',undefined,'muted');form.append(count,add);
 function sync(){fields.forEach((f,i)=>{f.summary.textContent='День '+(i+1)+(f.title.value.trim()?' · '+f.title.value.trim():'');f.remove.disabled=fields.length<=1});count.textContent='Тренировочных дней: '+fields.length+' из 5';add.disabled=fields.length>=5}
 function appendDay(d={},open=true){
  if(fields.length>=5)return;
  const details=el('details',undefined,'program-day-editor'),summary=el('summary');details.open=open;details.append(summary);
  const dayTitle=jfield('Название дня','text',d.title||'',{maxLength:80,placeholder:'Например, интервалы'});details.append(dayTitle.wrap);
  const blocks=el('div',undefined,'journal-exercises');details.append(blocks);const read=hyroxBlockFields(blocks,d.blocks);
  const f={details,summary,title:dayTitle.input,read};f.remove=jbutton('Убрать день',()=>{if(fields.length<=1)return;fields.splice(fields.indexOf(f),1);details.remove();sync()},'text-button');details.append(f.remove);fields.push(f);list.append(details);dayTitle.input.addEventListener('input',sync);
 }
 if(c.hyroxPlan?.days?.length)c.hyroxPlan.days.forEach((d,i)=>appendDay(d,i===0));else{appendDay({},true);appendDay({},false)}sync();
 form.addEventListener('invalid',e=>{const details=e.target.closest?.('details');if(details)details.open=true},true);
 const submit=el('button','Назначить программу HYROX','primary');submit.type='submit';form.append(submit,jbutton('Отмена',()=>{coachEditor=null;renderCoach()}));
 form.addEventListener('submit',e=>{e.preventDefault();if(coachBusy)return;const values={code:c.code,title:title.input.value,days:fields.map(f=>({title:f.title.value,blocks:f.read()}))};confirmCoach('Назначить только программу HYROX на '+fields.length+' трен. дн.?',()=>mutate('hyrox_plan',values))});wrap.append(form);return wrap;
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
  const consent=el('input');consent.type='checkbox';consent.required=true;const c=el('label',undefined,'check');c.append(consent,document.createTextNode('Согласен сохранить личный результат HYROX до 90 дней после активности.'));form.append(c);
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
 label.append(consent,document.createTextNode('Согласен сохранить личную тренировку до 90 дней после активности.'));form.append(label);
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
