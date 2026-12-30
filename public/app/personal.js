'use strict';
let personalData=null,personalTab='food',personalBusy=false,communityBusy=false,personalCache=null,personalPaintedTab=null;
const personalReadState=()=>personalCache??=createScreenReadState(personalRoot());
function acceptPersonal(out){if(!out?.personal)return false;personalData=out.personal;if(data){const d=personalData.daily;data.food=d?{date:d.date,count:d.count,missing:d.missing,kcal:d.totals.kcal,goal:d.goals.kcal||null}:null}return true}
function clearPersonalRead(){personalCache?.reset();personalData=null;personalPaintedTab=null;personalRoot().replaceChildren()}
function leavePersonal(){if(personalPaintedTab==='photos'){personalCache?.rendered();personalPaintedTab=null;personalRoot().replaceChildren()}}
const personalRoot=()=>$('personal-content');
const ps=t=>{$('personal-status').textContent=t||''};
async function personalRequest(action,fields={},paint=true){
 if(personalBusy||!tg?.initData)return null;
 const cache=personalReadState(),session=tg.initData,day=dayKey(Date.now());cache.invalidate();personalBusy=true;ps('Загрузка…');
 try{const r=await appFetch('/api/personal',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action,initData:session,...fields})}),out=await r.json();
  if(tg.initData!==session)return null;
  if(!r.ok){if(r.status===401)clearPersonalRead();throw Error(out.error||'Ошибка запроса')}
  if(acceptPersonal(out)){cache.mark(session,day);if(action!=='personal_dashboard'&&typeof gsUI!=='undefined')gsUI.feedback('success')}
  ps(out.message||'');if(paint&&out.personal){if(typeof tab==='undefined'||tab==='personal')renderPersonal();else personalPaintedTab=null}return out
 }catch(e){ps(e.message||'Ошибка соединения');return null}finally{personalBusy=false}
}
async function loadPersonal(){
 if(!tg?.initData||personalBusy)return;
 const cache=personalReadState(),session=tg.initData,day=dayKey(Date.now());
 if(personalData&&!cache.same(session))clearPersonalRead();
 if(!personalData)return personalRequest('personal_dashboard');
 if(personalPaintedTab!==personalTab||!personalRoot().children.length)renderPersonal();
 return cache.refresh(session,day,{
  read:()=>appFetch('/api/personal',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action:'personal_dashboard',initData:session})}),
  active:()=>tg.initData===session&&(typeof tab==='undefined'||tab==='personal')&&!document.hidden,
  safe:()=>!personalBusy,
  apply:out=>{if(!out.personal)return false;if(JSON.stringify(personalData)!==JSON.stringify(out.personal)){acceptPersonal(out);renderPersonal()}ps('');return true},
  denied:out=>{clearPersonalRead();ps(out.error||'Открой приложение заново.')},error:()=>ps('Не удалось обновить. Показаны последние данные.')
 });
}
function consentField(text){const input=el('input');input.type='checkbox';input.required=true;const wrap=el('label',undefined,'check');wrap.append(input,document.createTextNode(text));return {input,wrap}}
function submitButton(text){const b=el('button',text,'primary');b.type='submit';return b}
function adultPanel(root){const p=el('div',undefined,'panel');p.append(el('h2','Возрастная группа'),el('p','Числовые оценки питания, замеры и фото доступны только взрослым. Выбор возраста хранится в личном профиле до 90 дней после последнего изменения.'),jbutton('Мне 18 лет или больше',()=>personalRequest('personal_adult',{confirm:true,adult:true}),'secondary'));root.append(p)}
function deleteItem(kind,id){journalConfirm('Удалить запись без восстановления?',()=>personalRequest('personal_delete',{confirm:true,kind,id}))}
async function jpegData(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10000000)throw Error('Выбери изображение до 10 МБ.');
 const bitmap=await createImageBitmap(file);try{const canvas=document.createElement('canvas'),scale=Math.min(1,850/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);for(const q of [.8,.65,.5,.35]){const s=canvas.toDataURL('image/jpeg',q).split(',')[1];if(s.length<=260000)return s}throw Error('Фото не удалось уменьшить.')}finally{bitmap.close()}
}
function fileField(label){const f=jfield(label,'file','',{required:false,accept:'image/jpeg,image/png,image/webp'});return f}
const foodMetrics=[['kcal','Калории','ккал',20000],['protein','Белки','г',2000],['fat','Жиры','г',2000],['carbs','Углеводы','г',2000]];
const foodRange=([low,high])=>low===high?String(low):low+'–'+high;
function remainingFood([low,high],goal,unit){
 if(low>goal)return 'Сверх цели '+foodRange([low-goal,high-goal])+' '+unit;
 if(high>goal)return 'Цель в пределах оценки';
 if(low===goal)return 'Цель достигнута';
 return 'Осталось '+foodRange([goal-high,goal-low])+' '+unit;
}
function foodSummary(root,d){
 const card=el('div',undefined,'panel food-summary'),hasGoals=Object.keys(d.goals).length>0;
 card.append(el('h2','Сегодня · '+d.date.slice(8)+'.'+d.date.slice(5,7)),el('small','Сахалин · Записей: '+d.count,'muted'));
 if(d.missing)card.append(el('p','Без КБЖУ: '+d.missing+'. Эти блюда не учтены в сумме и остатке.','muted'));
 const settings=el('details'),form=el('form',undefined,'hy-form'),fields={};
 settings.append(el('summary',hasGoals?'Изменить цели':'Задать дневные цели'));
 form.append(el('p','Заполни нужные поля. Цели сохраняются в личном дневнике до 90 дней после изменения.','muted'));
 for(const [key,label,unit,max] of foodMetrics){
  const row=el('div',undefined,'food-metric'),goal=d.goals[key],range=d.totals[key];
  row.append(el('span',label),el('strong',foodRange(range)+(goal?' / '+goal:'')+' '+unit));
  if(goal){
   const bar=el('progress');bar.max=goal;bar.value=Math.min(goal,range[0]);bar.setAttribute('aria-label',label+' · нижняя граница');
   row.append(bar,el('small',remainingFood(range,goal,unit)));
  }
  card.append(row);
  const field=jfield(label+', '+unit,'number',goal??'',{required:false,min:1,max,step:1});
  fields[key]=field.input;form.append(field.wrap);
 }
 form.append(submitButton('Сохранить цели'));
 form.addEventListener('submit',e=>{
  e.preventDefault();const goals={};
  for(const [k,input] of Object.entries(fields))if(input.value!=='')goals[k]=Number(input.value);
  if(!Object.keys(goals).length){ps('Укажи хотя бы одну цель.');return}
  personalRequest('food_goals',{goals,confirm:true});
 });
 if(hasGoals)form.append(jbutton('Удалить цели',()=>journalConfirm('Убрать дневные цели? Блюда останутся.',()=>personalRequest('food_goals_clear',{confirm:true})),'text-button'));
 settings.append(foodCalculator(fields),form);card.append(settings,menuToday(d));root.append(card);
}
function renderFood(root,p){
 if(p.adult&&p.daily)foodSummary(root,p.daily);
 const form=el('form',undefined,'panel hy-form'),id=nonce(),name=jfield('Блюдо','text','',{maxLength:180,placeholder:'Рис с курицей'}),when=jfield('Дата','date',dayKey(Date.now()),{max:dayKey(Date.now())});
 const file=fileField('Фото блюда'),ai=consentField('Разрешаю передать ИИ фото еды или состав для оценки. Фото не сохраняется. Не загружай людей или документы.');
 ai.input.required=false;
 const feedback=el('p','','muted'),portions=el('div',undefined,'food-portions'),items=[];
 feedback.setAttribute('role','status');
 let nutrients=null;
 const clear=()=>{nutrients=null;feedback.textContent=''};
 file.input.addEventListener('change',clear);
 name.input.addEventListener('input',clear);
 function addProduct(value=''){
  if(items.length>=8)return;
  const line=el('div',undefined,'food-product'),product=jfield('Продукт','text',value,{required:false,maxLength:46,placeholder:'Рис'}),grams=jfield('Граммы','number','',{required:false,min:1,max:2000,step:1});
  const item={product:product.input,grams:grams.input};items.push(item);
  const remove=jbutton('×',()=>{items.splice(items.indexOf(item),1);line.remove();clear()},'text-button');
  remove.setAttribute('aria-label','Удалить продукт');
  line.append(product.wrap,grams.wrap,remove);line.addEventListener('input',clear);portions.append(line);
 }
 const recognize=jbutton('Распознать фото',async()=>{
  if(personalBusy||recognize.disabled)return;
  recognize.after(feedback);
  if(!ai.input.checked){feedback.textContent='Подтверди отправку фото ИИ.';return}
  recognize.disabled=true;clear();feedback.textContent='Распознаём продукты…';
  try{
   const out=await personalRequest('food_recognize',{confirm:true,image:await jpegData(file.input.files[0])},false);
   if(!out?.description){feedback.textContent=$('personal-status').textContent||'Не удалось распознать продукты.';return}
   name.input.value=out.description;
   if(p.adult){
    items.length=0;portions.replaceChildren();
    for(const value of out.description.split(/[,;]+/).map(x=>x.trim()).filter(Boolean).slice(0,8))addProduct(value);
    feedback.textContent='Проверь продукты, укажи граммы и нажми «Рассчитать КБЖУ».';
   }else feedback.textContent='Проверь название блюда.';
  }catch(e){feedback.textContent=e.message}finally{recognize.disabled=false}
 });
 form.append(el('h2','Добавить блюдо'),file.wrap,ai.wrap,recognize,name.wrap);
 if(p.adult){
  addProduct();
  const estimate=jbutton('Рассчитать КБЖУ',async()=>{
   if(personalBusy)return;
   estimate.after(feedback);
   if(!ai.input.checked){feedback.textContent='Подтверди отправку состава ИИ.';return}
   const rows=items.filter(x=>x.product.value.trim()||x.grams.value);
   if(!rows.length||rows.some(x=>!x.product.value.trim()||!x.grams.value||!x.grams.checkValidity())){feedback.textContent='Для каждого продукта укажи название и граммы.';return}
   const text=rows.map(x=>x.product.value.trim()+' '+x.grams.value+' г').join(', ');
   if(!name.input.value.trim())name.input.value=rows.map(x=>x.product.value.trim()).join(', ').slice(0,180);
   clear();feedback.textContent='Считаем КБЖУ…';
   const out=await personalRequest('food_estimate',{confirm:true,portions:text},false);
   if(feedback.textContent!=='Считаем КБЖУ…')return;
   nutrients=out?.nutrients||null;feedback.textContent=nutrients?nutrientText(nutrients):$('personal-status').textContent||'Нет надёжной оценки. Введи значения вручную.';
  });
  const manual=el('details');manual.append(el('summary','Ввести КБЖУ вручную'));
  const fields={};
  for(const [key,label,unit,max] of foodMetrics){
   const f=jfield(label+', '+unit,'number','',{required:false,min:0,max,step:1});fields[key]=f.input;manual.append(f.wrap);
   f.input.addEventListener('input',clear);
  }
  manual.addEventListener('invalid',()=>manual.open=true,true);
  manual.append(jbutton('Применить значения',()=>{
   manual.after(feedback);
   const n={};
   for(const [key,input] of Object.entries(fields)){
    if(!input.value||!input.checkValidity()){feedback.textContent='Заполни все четыре значения.';return}
    n[key]=[Number(input.value),Number(input.value)];
   }
   nutrients=n;feedback.textContent=nutrientText(n);manual.open=false;
  }));
  form.append(portions,jbutton('+ Продукт',()=>addProduct(),'text-button'),estimate,manual);
 }
 const consent=consentField('Согласен хранить запись питания до 90 дней после последнего изменения.');
 form.append(feedback,when.wrap,consent.wrap,submitButton('Сохранить блюдо'));
 form.addEventListener('submit',e=>{
  e.preventDefault();if(personalBusy||recognize.disabled)return;
  const save=async()=>{const saved=await personalRequest('meal_save',{confirm:consent.input.checked,id,date:when.input.value,description:name.input.value,nutrients});
   if(saved?.personal?.daily?.date===when.input.value&&personalTab==='food'&&tab==='personal'){
    const menu=$('food-menu-today');if(menu){menu.open=true;menu.scrollIntoView({block:'center'})}
   }
  };
  if(p.adult&&!nutrients)journalConfirm('Сохранить блюдо без КБЖУ? В дневной итог оно не войдёт.',save);else save();
 });
 root.append(form);if(!p.adult)adultPanel(root);
 root.append(el('h2','История питания'));for(const m of [...p.meals].reverse()){const c=el('div',undefined,'panel');c.append(el('h3',m.description),el('p',m.date));if(p.adult&&m.nutrients)c.append(el('p',nutrientText(m.nutrients)));c.append(jbutton('Удалить',()=>journalConfirm('Удалить блюдо?',()=>personalRequest('meal_delete',{confirm:true,index:m.index,date:m.date,description:m.description})),'text-button'));root.append(c)}
 nutritionQuestion(root);
}
function nutritionQuestion(root){
 const box=el('form',undefined,'panel hy-form'),question=el('textarea',undefined,'coach-search');
 question.rows=3;question.maxLength=800;question.required=true;
 question.placeholder='Что съесть перед вечерней тренировкой?';
 question.setAttribute('aria-label','Вопрос по питанию');
 question.style.cssText='width:100%;height:auto;min-height:88px;font-size:16px;resize:vertical';
 const send=submitButton('Спросить ИИ'),result=el('div');
 result.setAttribute('role','status');result.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5';
 result.hidden=true;
 const clear=jbutton('Новый вопрос',()=>{question.value='';result.textContent='';result.hidden=clear.hidden=true;question.focus()},'text-button');
 clear.hidden=true;
 box.append(el('h2','Консультация по питанию'),question,el('small','ИИ получит только вопрос. Не указывай личные данные. Ответ виден только тебе.','muted'),send,result,clear);
 box.addEventListener('submit',async event=>{
  event.preventDefault();
  if(send.disabled)return;
  const text=question.value.trim();
  if(!text){question.value='';question.focus();return}
  send.disabled=question.disabled=true;clear.hidden=true;result.hidden=false;
  result.textContent='Готовлю ответ…';
  try{
   const r=await appFetch('/api/personal',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action:'food_ask',initData:tg?.initData,question:text,confirm:true})});
   const out=await r.json();
   result.textContent=r.ok?out.reply:(out.error||'Не удалось получить ответ.');
   clear.hidden=!r.ok;
  }catch{result.textContent='Ошибка соединения. Попробуй ещё раз.'}
  finally{send.disabled=question.disabled=false}
 });
 root.append(box);
}
const nutrientText=n=>foodRange(n.kcal)+' ккал · Б '+foodRange(n.protein)+' г · Ж '+foodRange(n.fat)+' г · У '+foodRange(n.carbs)+' г';
function renderBody(root,p){
 if(!p.adult){adultPanel(root);for(const m of p.measurements)root.append(jbutton('Удалить замер · '+m.date,()=>deleteItem('measurements',m.id),'secondary'));return}
 const weights=p.measurements.filter(x=>x.weight>0).map(x=>({date:x.date,value:x.weight})).sort((a,b)=>a.date.localeCompare(b.date));
 if(weights.length)root.append(kiloChart('Вес тела',weights));
 const form=el('form',undefined,'panel hy-form'),id=nonce(),when=jfield('Дата','date',dayKey(Date.now()),{max:dayKey(Date.now())}),fields={};form.append(el('h2','Добавить замеры'),when.wrap);
 for(const [k,label] of [['weight','Вес, кг'],['waist','Талия, см'],['chest','Грудь, см'],['hips','Бёдра, см']]){fields[k]=jfield(label,'number','',{required:false,min:.1,max:500,step:.1});form.append(fields[k].wrap)}
 const consent=consentField('Согласен хранить личные замеры до 90 дней после последнего изменения; только для меня.');form.append(consent.wrap,submitButton('Сохранить замеры'));form.addEventListener('submit',e=>{e.preventDefault();const values={};for(const [k,f] of Object.entries(fields))if(f.input.value!=='')values[k]=Number(f.input.value);personalRequest('measurement_save',{confirm:consent.input.checked,id,date:when.input.value,...values})});root.append(form);
 const history=[...p.measurements].sort((a,b)=>b.date.localeCompare(a.date));root.append(el('h2','История замеров'));
 for(const m of history){const box=el('div',undefined,'panel');box.append(el('h3',m.date));for(const [k,label] of [['weight','Вес · кг'],['waist','Талия · см'],['chest','Грудь · см'],['hips','Бёдра · см']])if(m[k]!=null)box.append(el('p',label+': '+m[k]));box.append(jbutton('Удалить',()=>deleteItem('measurements',m.id),'text-button'));root.append(box)}
}
function renderPhotos(root,p){
 if(!p.adult){adultPanel(root);for(const photo of p.photos)root.append(jbutton('Удалить фото · '+photo.date,()=>deleteItem('photos',photo.id),'secondary'));return}
 const form=el('form',undefined,'panel hy-form'),id=nonce(),file=fileField('Личное фото'),when=jfield('Дата','date',dayKey(Date.now()),{max:dayKey(Date.now())}),consent=consentField('Согласен сохранить личное неинтимное фото до 90 дней после изменения. Фото шифруется, не отправляется ИИ и не показывается тренеру.');file.input.required=true;form.append(el('h2','Фото прогресса'),el('p','Загружай только свои фотографии в спортивной одежде.'),when.wrap,file.wrap,consent.wrap,submitButton('Сохранить фото'));
 form.addEventListener('submit',async e=>{e.preventDefault();if(personalBusy)return;try{const image=await jpegData(file.input.files[0]);await personalRequest('photo_save',{confirm:consent.input.checked,id,date:when.input.value,image})}catch(e){ps(e.message)}});root.append(form);
 const compare=el('div',undefined,'panel');compare.append(el('h2','До и после'),el('p','Выбери два разных фото. Слева будет более раннее.','muted'));const gallery=el('div',undefined,'photo-compare');compare.append(gallery);root.append(compare);
 for(const photo of [...p.photos].sort((a,b)=>a.date.localeCompare(b.date))){const c=el('div',undefined,'panel');c.append(el('h3',photo.date),jbutton('Добавить к сравнению',async()=>{if(personalBusy)return;const out=await personalRequest('photo_get',{id:photo.id},false);if(!out?.image||!gallery.isConnected)return;if([...gallery.children].some(x=>x.dataset.id===photo.id))return;
 if(gallery.children.length>=2)gallery.replaceChildren();const item=el('div'),img=el('img');img.src='data:image/jpeg;base64,'+out.image;img.alt='Личное фото '+photo.date;item.dataset.id=photo.id;item.dataset.date=photo.date;item.append(img,el('p',photo.date));gallery.append(item);
 const ordered=[...gallery.children].sort((a,b)=>a.dataset.date.localeCompare(b.dataset.date));gallery.replaceChildren(...ordered);
 ordered.forEach((node,i)=>node.lastChild.textContent=(i?'После · ':'До · ')+node.dataset.date)},'secondary'),jbutton('Удалить',()=>deleteItem('photos',photo.id),'text-button'));root.append(c)}
 if(!p.photos.length)compare.append(el('p','Добавь два фото, чтобы сравнить их рядом.'));
}
function renderPersonal(){personalCache?.rendered();personalPaintedTab=personalTab;const root=personalRoot();root.replaceChildren();if(!personalData)return;if(typeof gsUI!=='undefined')gsUI.enter(root,personalTab);for(const b of document.querySelectorAll('[data-personal-tab]'))b.classList.toggle('active',b.dataset.personalTab===personalTab);if(personalTab==='food')renderFood(root,personalData);else if(personalTab==='body')renderBody(root,personalData);else renderPhotos(root,personalData)}
for(const b of document.querySelectorAll('[data-personal-tab]'))b.addEventListener('click',()=>{if(personalBusy)return;personalTab=b.dataset.personalTab;renderPersonal()});
function clientRecoveryPanel(c){
 const box=el('div',undefined,'panel gs-recovery-panel'),today=dayKey(Date.now()),latest=(c.recovery||[]).find(x=>x.date===today);
 box.append(el('h2','Восстановление'),el('p','Добровольная самооценка, не медицинская диагностика. Одна запись в день по Сахалину.'));
 const form=el('form',undefined,'coach-form'),inputs={};
 const choices=[
  ['sleep','Сон',[['good','Хороший'],['medium','Средний'],['tired','Плохой']]],
  ['energy','Энергия',[['good','Достаточно'],['medium','Средне'],['tired','Сильная усталость']]],
  ['wellbeing','Самочувствие',[['good','Хорошее'],['medium','Среднее'],['tired','Плохое']]]
 ];
 for(const [key,label,options] of choices){
  const row=el('label',label),input=el('select');input.required=true;
  const placeholder=el('option','Выбери');placeholder.value='';input.append(placeholder);
  for(const [id,name] of options){const o=el('option',name);o.value=id;input.append(o)}
  input.value=latest?.[key]||'';inputs[key]=input;row.append(input);form.append(row);
 }
 const submit=el('button',latest?'Обновить отметку':'Сохранить отметку','primary');submit.type='submit';form.append(submit);
 form.addEventListener('submit',e=>{e.preventDefault();if(communityBusy)return;const values=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]));if(Object.values(values).some(v=>!v))return;loadCommunity('community_recovery_save',{confirm:true,...values})});
 box.append(form);
 const last=(c.recovery||[]).slice().reverse();
 if(last.length){const details=el('details',undefined,'profile-disclosure');details.append(el('summary','Последние отметки · '+last.length));for(const x of last)details.append(el('p',x.date+' · '+({good:'Хорошо',medium:'Средне',tired:'Нужно обсудить отдых'}[x.score]||'—')));details.append(jbutton('Удалить историю восстановления',()=>journalConfirm('Удалить все отметки восстановления, включая старые записи бота?',()=>loadCommunity('community_recovery_clear',{confirm:true})),'secondary'));box.append(details)}
 box.append(el('p','При боли, необычном или плохом самочувствии отложи тренировку и обсуди ситуацию со специалистом.','muted'));
 if(!data?.isOwner||c.recoveryOptIn)box.append(jbutton(c.recoveryOptIn?'Закрыть доступ к восстановлению':'Поделиться с тренером',()=>journalConfirm(c.recoveryOptIn?'Закрыть доступ тренера к отметкам?':'Разрешить тренеру видеть число отметок и последнюю самооценку сна, энергии и самочувствия за 7 дней? Ответы не передаются ИИ. Доступ можно отключить.',()=>loadCommunity('community_coach_recovery',{confirm:true,enabled:!c.recoveryOptIn})),'secondary'));
 return box;
}
function clientAIConsentPanel(c){
 const box=el('div',undefined,'panel gs-recovery-panel');
 box.append(el('h2','GS AI COACH'),el('p','Отдельное разрешение: тренер может запросить у ИИ анализ суммарных посещений, подходов, повторений, объёма, рекордов и дней активности за две недели, только в пределах других разрешений. Имена, упражнения, контакты, питание, фото и восстановление в модель не передаются. Доступ можно отключить; уже просмотренные или выгруженные отчёты отозвать нельзя.'),jbutton(c.aiOptIn?'Отключить анализ ИИ':'Разрешить анализ ИИ',()=>journalConfirm(c.aiOptIn?'Запретить новые запросы анализа ИИ?':'Разрешить обрабатывать обезличенную суммарную статистику через сервис ИИ по запросу тренера?',()=>loadCommunity('community_coach_ai',{confirm:true,enabled:!c.aiOptIn})),'secondary'));
 return box;
}
async function loadCommunity(action='community_dashboard',fields={}){
 if(communityBusy||!tg?.initData)return;const root=$('community-content'),status=$('community-status');
 const insights=()=>jbutton('Мои награды и карта нагрузки',()=>openStrengthProgress('profile'),'secondary');
 if(data?.limited){root.replaceChildren(insights());status.textContent='Личные достижения доступны по истории на устройстве.';return}
 communityBusy=true;status.textContent='Загрузка…';
 try{const res=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action,...fields})}),out=await res.json();if(!res.ok)throw Error(out.error);status.textContent=out.message||'';root.replaceChildren();const c=out.community;
 const p=el('div',undefined,'panel');p.append(el('h2','Челлендж недели'),el('p','Неделя с '+c.stats.week+' · учитываются записанные дни тренировок. Рейтинг ограничен тремя баллами за неделю; отдых важен.'),el('p','Силовые: '+c.stats.strength+' дн. · HYROX: '+c.stats.hyrox+' дн.'),el('p',c.stats.strength+c.stats.hyrox?'🏅 Первая запись недели':'Медаль появится после первой записи.'),el('p',Math.max(c.stats.strength,c.stats.hyrox)>=3?'🏅 Три активных дня в одном направлении':''));
 p.append(jbutton(c.rankOptIn?'Выйти из рейтинга':'Участвовать в рейтинге как '+c.alias,()=>journalConfirm(c.rankOptIn?'Удалить себя из рейтинга?':'Разрешить показывать другим участникам только псевдоним и число тренировочных дней?',()=>loadCommunity('community_rank',{confirm:true,enabled:!c.rankOptIn})),'secondary'),jbutton('Обновить мой результат',()=>loadCommunity('community_publish',{confirm:true}),'primary'));if(typeof openStrengthProgress==='function')p.append(insights());root.append(p);
 for(const [label,list] of [['Силовые',c.strengthBoard],['HYROX',c.hyroxBoard]]){const b=el('div',undefined,'panel');b.append(el('h2',label));if(!list.length)b.append(el('p','Участников пока нет.'));for(const x of list)b.append(el('p',x.alias+' · '+x.score+' / 3'));root.append(b)}
 const share=el('div',undefined,'panel');share.append(el('h2','Сводка тренеру'),el('p','Только количество записанных дней за неделю, без упражнений, веса, питания и фото.'),jbutton(c.coachOptIn?'Отключить сводку':'Разрешить сводку',()=>journalConfirm(c.coachOptIn?'Отключить и удалить текущую сводку?':'Разрешить тренеру видеть сводку после обновления?',()=>loadCommunity('community_coach',{confirm:true,enabled:!c.coachOptIn})),'secondary'));if(c.coachOptIn)share.append(el('p','Обновляй сводку после тренировки. Если ты в рейтинге, он тоже обновится.','muted'),jbutton('Обновить сводку',()=>loadCommunity('community_publish',{confirm:true}),'primary'));
 const weights=el('div',undefined,'panel');weights.append(el('h2','Рабочие веса тренеру'),el('p','Отдельное разрешение: даты силовых тренировок, названия упражнений, веса и повторения из сохранённого дневника (до 60 тренировок). Доступен только тренеру клуба. Замеры тела, фото, питание и личные планы не передаются.'),jbutton(c.strengthOptIn?'Закрыть доступ к весам':'Разрешить рабочие веса',()=>journalConfirm(c.strengthOptIn?'Закрыть доступ тренера к рабочим весам?':'Разрешить тренеру видеть текущие и будущие сохранённые силовые тренировки: даты, упражнения, рабочие веса и повторения? Доступ можно отключить в любой момент.',()=>loadCommunity('community_coach_strength',{confirm:true,enabled:!c.strengthOptIn})),'secondary'));
 if(!data?.isOwner||c.strengthOptIn)root.prepend(weights);
 const journalGrant=el('div',undefined,'panel');journalGrant.append(el('h2','Запись тренировок тренером'),el('p','Разрешить тренеру добавлять новые результаты проведённых силовых занятий в твой дневник. Он не сможет редактировать или удалять старые записи, читать рабочие веса без отдельного разрешения или списывать абонемент через дневник. Ты можешь удалить запись и отключить доступ в любой момент.'),jbutton(c.coachJournalOptIn?'Запретить запись тренировок':'Разрешить запись тренировок',()=>journalConfirm(c.coachJournalOptIn?'Запретить тренеру добавлять новые записи? Уже сохранённые тренировки останутся в дневнике.':'Разрешить тренеру добавлять фактические результаты проведённых занятий в твой дневник?',()=>loadCommunity('community_coach_journal',{confirm:true,enabled:!c.coachJournalOptIn})),'secondary'));
 if(!data?.isOwner||c.coachJournalOptIn)root.prepend(journalGrant);
 const photo=el('div',undefined,'panel');photo.append(el('h2','Фото в карточке тренера'),el('p','По желанию разреши показывать тренеру текущую фотографию твоего профиля Telegram. Фото не копируется в базу, не показывается другим клиентам и не передаётся ИИ.'),jbutton(c.photoOptIn?'Скрыть фото от тренера':'Разрешить фото профиля',()=>journalConfirm(c.photoOptIn?'Отключить показ фото в новых просмотрах карточки?':'Разрешить тренеру получать фотографию своего профиля Telegram при открытии карточки? Разрешение можно отключить в любой момент.',()=>loadCommunity('community_coach_photo',{confirm:true,enabled:!c.photoOptIn})),'secondary'));
 if(!data?.isOwner||c.photoOptIn)root.prepend(photo);
 for(const [flag,action,title,description] of [
  ['hyroxOptIn','community_coach_hyrox','Результаты HYROX тренеру','Даты, время и категории сопоставимых результатов HYROX. Не передаются личные заметки.'],
  ['bodyOptIn','community_coach_body','Замеры тела тренеру','Только сохранённые замеры тела взрослого клиента, без фото.'],
  ['progressPhotoOptIn','community_coach_progress_photo','Фото прогресса тренеру','Разрешение на просмотр текущих и будущих личных фото прогресса взрослого клиента. Для просмотра раздела также открой замеры. Не передаются другим клиентам или ИИ.']
 ]){
  if(data?.isOwner&&!c[flag])continue;
  const box=el('div',undefined,'panel');box.append(el('h2',title),el('p',description+' Разрешение можно отключить; уже просмотренные данные нельзя отозвать.'),jbutton(c[flag]?'Отключить доступ':'Разрешить доступ',()=>journalConfirm((c[flag]?'Отключить: ':'Разрешить: ')+title+'?',()=>loadCommunity(action,{confirm:true,enabled:!c[flag]})),'secondary'));root.prepend(box);
 }

 if(!data?.isOwner||c.coachOptIn)root.prepend(share);
 if(!data?.isOwner||c.aiOptIn)root.prepend(clientAIConsentPanel(c));
 root.prepend(clientRecoveryPanel(c));
 }catch(e){root.replaceChildren();status.textContent=data?.isOwner?'Личные достижения доступны в твоём прогрессе.':e.message||'Ошибка загрузки';if(typeof openStrengthProgress==='function')root.append(insights());if(!data?.member&&!data?.isOwner)root.append(jbutton('Подключить клуб',()=>selectTab('schedule'),'primary'))}finally{communityBusy=false}
}


for(const button of document.querySelectorAll('[data-diary]')){
 button.addEventListener('click',()=>{personalTab=button.dataset.diary;selectTab('personal')});
}

function kiloChart(title,points){
 const box=el('div',undefined,'panel kilo-chart');
 const values=points.map(p=>p.value),low=Math.min(...values),high=Math.max(...values);
 const delta=Math.round((values.at(-1)-values[0])*100)/100;
 box.append(el('h3',title),el('strong',values.at(-1)+' кг'));
 if(points.length===1){box.append(el('p',points[0].date+' · Для графика нужна ещё одна запись.','muted'));return box}
 box.append(el('span','  '+(delta>0?'+':'')+delta+' кг за период','muted'));
 const svgNode=(name,attrs)=>{
  const node=document.createElementNS('http://www.w3.org/2000/svg',name);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  return node;
 };
 const svg=svgNode('svg',{viewBox:'0 0 300 98',role:'img','aria-label':title+' по записям, от '+low+' до '+high+' кг'});
 const coords=points.map((p,i)=>[6+288*i/(points.length-1),high===low?49:90-82*(p.value-low)/(high-low)]);
 for(const y of [8,49,90])svg.append(svgNode('line',{x1:5,x2:295,y1:y,y2:y,stroke:'#41443b'}));
 svg.append(svgNode('polyline',{points:coords.map(p=>p.join(',')).join(' '),stroke:'currentColor',fill:'none','stroke-width':2.5,'stroke-linejoin':'round'}));
 coords.forEach(([cx,cy],i)=>{
  const dot=svgNode('circle',{cx,cy,r:points.length>25?2:3.5,fill:'currentColor'});
  const label=svgNode('title',{});label.textContent=points[i].date+' · '+values[i]+' кг';dot.append(label);svg.append(dot);
 });
 const ends=el('div',undefined,'section-title');
 for(const p of [points[0],points.at(-1)])ends.append(el('small',p.date+' · '+p.value+' кг'));
 box.append(svg,ends);return box;
}
function strengthSeries(sessions){
 const series=new Map();
 for(const s of sessions)for(const e of s.exercises){
  const key=e.name.trim().toLocaleLowerCase('ru'),best=Math.max(...e.sets.map(x=>x.weight));
  if(!(best>0))continue;
  if(!series.has(key))series.set(key,{name:e.name,days:new Map()});
  const days=series.get(key).days;days.set(s.date,Math.max(days.get(s.date)||0,best));
 }
 return [...series.values()].map(({name,days})=>({name,points:[...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,value])=>({date,value}))}));
}
// Health Canada DRI EER equations for adults 19+, activity order matches the selector.
function maintenanceFood(sex,activity,age,height,weight){
 const equations={
  m:[[753.07,6.5,14.1],[581.47,8.3,14.94],[1004.82,6.52,15.91],[-517.88,15.61,19.11]],
  f:[[584.9,5.72,11.71],[575.77,6.6,12.14],[710.25,6.54,12.34],[511.83,9.07,12.56]]
 };
 if(!Number.isInteger(age)||age<19||age>100||!(height>=120&&height<=230&&weight>=35&&weight<=250)||!equations[sex]?.[activity])return null;
 const [base,h,w]=equations[sex][activity];
 const kcal=Math.round((base-(sex==='m'?10.83:7.01)*age+h*height+w*weight)/10)*10;
 return {kcal,protein:Math.round(kcal*.2/4),fat:Math.round(kcal*.3/9),carbs:Math.round(kcal*.5/4)};
}
function foodCalculator(fields){
 const box=el('details'),form=el('form',undefined,'hy-form');
 box.append(el('summary','Рассчитать КБЖУ для поддержания веса'),form);
 form.autocomplete='off';
 form.append(el('small','Для взрослых с 19 лет. Не подходит при беременности, кормлении грудью и лечебной диете. Исходные данные остаются на устройстве.','muted'));
 function choice(label,values){
  const wrap=el('label',label),select=el('select');select.required=true;
  for(const [id,name] of [['','Выбери'],...values]){const option=el('option',name);option.value=id;select.append(option)}
  wrap.append(select);form.append(wrap);return select;
 }
 const sex=choice('Пол для расчёта',[['m','Мужской'],['f','Женский']]);
 const activity=choice('Обычная активность за день',['Минимальная','Невысокая','Активный день','Очень высокая'].map((name,i)=>[String(i),name]));
 const inputs=[['Возраст, лет',19,100,1],['Рост, см',120,230,0.1],['Вес, кг',35,250,0.1]].map(([label,min,max,step])=>{
  const f=jfield(label,'number','',{min,max,step});form.append(f.wrap);return f.input;
 });
 form.append(el('small','Оценка энергии по формулам DRI. Пример распределения калорий — 20% белков, 30% жиров и 50% углеводов. Проверь и при необходимости измени цели ниже.','muted'),submitButton('Подставить в цели'));
 form.addEventListener('submit',e=>{
  e.preventDefault();
  const goals=maintenanceFood(sex.value,activity.value,...inputs.map(i=>Number(i.value)));
  if(!goals)return;
  for(const [key,value] of Object.entries(goals))fields[key].value=value;
  form.reset();box.open=false;fields.kcal.scrollIntoView({block:'center'});
 });
 return box;
}
function menuToday(d){
 const box=el('details'),form=el('form',undefined,'hy-form');
 box.id='food-menu-today';box.append(el('summary',d.count?'Чем дополнить рацион сегодня?':'Меню на день'),form);
 if(d.missing)form.append(el('p','Часть блюд без КБЖУ. ИИ предложит варианты без расчёта точного остатка.','muted'));
 const consent=consentField('Разрешаю один раз передать ИИ цели КБЖУ, итоги дня и названия последних 8 блюд за сегодня.');
 const send=submitButton('Предложить меню'),out=el('div');
 out.setAttribute('role','status');out.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5';
 form.append(consent.wrap,send,out,el('small','Учитывай свои ограничения и аллергии. Предложения не добавляются в дневник автоматически.','muted'));
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(send.disabled||!consent.input.checked)return;
  if(personalBusy){out.textContent='Дождись завершения текущего запроса.';return}
  send.disabled=true;consent.input.checked=false;out.textContent='Подбираю блюда…';
  try{
   const result=await personalRequest('food_menu',{confirm:true,shareToday:true,date:d.date},false);
   out.textContent=result?.reply||$('personal-status').textContent||'Попробуй ещё раз.';
  }finally{send.disabled=false}
 });
 return box;
}
