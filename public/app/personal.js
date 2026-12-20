'use strict';
let personalData=null,personalTab='food',personalBusy=false,communityBusy=false;
const personalRoot=()=>$('personal-content');
const ps=t=>{$('personal-status').textContent=t||''};
async function personalRequest(action,fields={},paint=true){
 if(personalBusy||!tg?.initData)return null;personalBusy=true;ps('Загрузка…');
 try{const r=await appFetch('/api/personal',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action,initData:tg.initData,...fields})}),out=await r.json();if(!r.ok){if(r.status===401){personalData=null;personalRoot().replaceChildren()}throw Error(out.error||'Ошибка запроса')}if(out.personal)personalData=out.personal;ps(out.message||'');if(paint&&out.personal)renderPersonal();return out}catch(e){ps(e.message||'Ошибка соединения');return null}finally{personalBusy=false}
}
async function loadPersonal(){personalData=null;personalRoot().replaceChildren();await personalRequest('personal_dashboard')}
function consentField(text){const input=el('input');input.type='checkbox';input.required=true;const wrap=el('label',undefined,'check');wrap.append(input,document.createTextNode(text));return {input,wrap}}
function submitButton(text){const b=el('button',text,'primary');b.type='submit';return b}
function adultPanel(root){const p=el('div',undefined,'panel');p.append(el('h2','Возрастная группа'),el('p','Числовые оценки питания, замеры и фото доступны только взрослым. Выбор возраста хранится в личном профиле до 90 дней после последнего изменения.'),jbutton('Мне 18 лет или больше',()=>personalRequest('personal_adult',{confirm:true,adult:true}),'secondary'));root.append(p)}
function deleteItem(kind,id){journalConfirm('Удалить запись без восстановления?',()=>personalRequest('personal_delete',{confirm:true,kind,id}))}
async function jpegData(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10000000)throw Error('Выбери изображение до 10 МБ.');
 const bitmap=await createImageBitmap(file);try{const canvas=document.createElement('canvas'),scale=Math.min(1,850/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);for(const q of [.8,.65,.5,.35]){const s=canvas.toDataURL('image/jpeg',q).split(',')[1];if(s.length<=260000)return s}throw Error('Фото не удалось уменьшить.')}finally{bitmap.close()}
}
function fileField(label){const f=jfield(label,'file','',{required:false,accept:'image/jpeg,image/png,image/webp'});return f}
function renderFood(root,p){
 const form=el('form',undefined,'panel hy-form'),id=nonce(),name=jfield('Блюдо','text','',{maxLength:180,placeholder:'Например, рис с курицей'}),when=jfield('Дата','date',dayKey(Date.now()),{max:dayKey(Date.now())});
 form.append(el('h2','Записать питание'),name.wrap,when.wrap);let nutrients=null;
 const file=fileField('Фото еды (по желанию)'),aiConsent=consentField('Разрешаю отправить фото еды или подтверждённый состав ИИ-сервису для распознавания и оценки; фото не сохраняется. Не загружай людей, документы или медицинские данные.');
 aiConsent.input.required=false;form.append(file.wrap,aiConsent.wrap,jbutton('Распознать фото',async()=>{if(personalBusy)return;if(!aiConsent.input.checked){ps('Подтверди отправку фото ИИ.');return}try{const out=await personalRequest('food_recognize',{confirm:true,image:await jpegData(file.input.files[0])},false);if(out?.description){name.input.value=out.description;nutrients=null;ps('Проверь распознанные продукты, прежде чем сохранить.')}else if(out)ps('Не удалось распознать продукты.')}catch(e){ps(e.message)}},'secondary'));
 if(p.adult){
  const portions=jfield('Подтверждённые продукты и граммы','text','',{required:false,maxLength:250,placeholder:' рис 150 г, курица 100 г'}),estimateText=el('p','','muted');
  const manual=el('details',undefined,'panel'),manualFields={};manual.append(el('summary','Ввести известные КБЖУ вручную'));
  for(const [k,label,max] of [['kcal','Ккал',20000],['protein','Белки, г',2000],['fat','Жиры, г',2000],['carbs','Углеводы, г',2000]]){const field=jfield(label,'number','',{required:false,min:0,max,step:1});manualFields[k]=field.input;manual.append(field.wrap)}manual.append(jbutton('Применить значения',()=>{const vals={};for(const [k,input] of Object.entries(manualFields)){if(input.value===''||!input.checkValidity()){ps('Заполни четыре известных значения.');return}vals[k]=[Number(input.value),Number(input.value)]}nutrients=vals;estimateText.textContent=nutrientText(vals)},'secondary'));form.append(manual);
  form.append(portions.wrap,jbutton('Оценить КБЖУ по составу',async()=>{if(!aiConsent.input.checked){ps('Подтверди использование ИИ.');return}const out=await personalRequest('food_estimate',{confirm:true,portions:portions.input.value},false);nutrients=out?.nutrients||null;estimateText.textContent=nutrients?nutrientText(nutrients):'Нет надёжной оценки. Можно сохранить без чисел.'},'secondary'),estimateText);
  name.input.addEventListener('input',()=>{nutrients=null;estimateText.textContent=''});portions.input.addEventListener('input',()=>{nutrients=null;estimateText.textContent=''});
 }
 const consent=consentField('Согласен хранить запись питания до 90 дней после последнего изменения.');form.append(consent.wrap,submitButton('Сохранить блюдо'));
 form.addEventListener('submit',async e=>{e.preventDefault();await personalRequest('meal_save',{confirm:consent.input.checked,id,date:when.input.value,description:name.input.value,nutrients})});
 root.append(form);if(!p.adult)adultPanel(root);
 root.append(el('h2','История питания'));for(const m of [...p.meals].reverse()){const c=el('div',undefined,'panel');c.append(el('h3',m.description),el('p',m.date));if(p.adult&&m.nutrients)c.append(el('p',nutrientText(m.nutrients)));c.append(jbutton('Удалить',()=>journalConfirm('Удалить блюдо?',()=>personalRequest('meal_delete',{confirm:true,index:m.index,date:m.date,description:m.description})),'text-button'));root.append(c)}
 const notes=el('div',undefined,'panel');notes.append(el('h2','Консультация по питанию'),el('p','Оценка состава приблизительная. Для персональных вопросов о питании открой личный чат с помощником.'),jbutton('Перейти в бот',()=>tg?.close(),'secondary'));root.append(notes);
}
const nutrientText=n=>'Оценка: '+n.kcal.join('–')+' ккал; Б '+n.protein.join('–')+' г · Ж '+n.fat.join('–')+' г · У '+n.carbs.join('–')+' г';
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
function renderPersonal(){const root=personalRoot();root.replaceChildren();if(!personalData)return;for(const b of document.querySelectorAll('[data-personal-tab]'))b.classList.toggle('active',b.dataset.personalTab===personalTab);if(personalTab==='food')renderFood(root,personalData);else if(personalTab==='body')renderBody(root,personalData);else renderPhotos(root,personalData)}
for(const b of document.querySelectorAll('[data-personal-tab]'))b.addEventListener('click',()=>{if(personalBusy)return;personalTab=b.dataset.personalTab;renderPersonal()});
async function loadCommunity(action='community_dashboard',fields={}){
 if(communityBusy||!tg?.initData)return;communityBusy=true;const root=$('community-content'),status=$('community-status');status.textContent='Загрузка…';
 try{const res=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action,...fields})}),out=await res.json();if(!res.ok)throw Error(out.error);status.textContent=out.message||'';root.replaceChildren();const c=out.community;
 const p=el('div',undefined,'panel');p.append(el('h2','Челлендж недели'),el('p','Неделя с '+c.stats.week+' · учитываются записанные дни тренировок. Рейтинг ограничен тремя баллами за неделю; отдых важен.'),el('p','Силовые: '+c.stats.strength+' дн. · HYROX: '+c.stats.hyrox+' дн.'),el('p',c.stats.strength+c.stats.hyrox?'🏅 Первая запись недели':'Медаль появится после первой записи.'),el('p',Math.max(c.stats.strength,c.stats.hyrox)>=3?'🏅 Три активных дня в одном направлении':''));
 p.append(jbutton(c.rankOptIn?'Выйти из рейтинга':'Участвовать в рейтинге как '+c.alias,()=>journalConfirm(c.rankOptIn?'Удалить себя из рейтинга?':'Разрешить показывать другим участникам только псевдоним и число тренировочных дней?',()=>loadCommunity('community_rank',{confirm:true,enabled:!c.rankOptIn})),'secondary'),jbutton('Обновить мой результат',()=>loadCommunity('community_publish',{confirm:true}),'primary'));root.append(p);
 for(const [label,list] of [['Силовые',c.strengthBoard],['HYROX',c.hyroxBoard]]){const b=el('div',undefined,'panel');b.append(el('h2',label));if(!list.length)b.append(el('p','Участников пока нет.'));for(const x of list)b.append(el('p',x.alias+' · '+x.score+' / 3'));root.append(b)}
 const share=el('div',undefined,'panel');share.append(el('h2','Сводка тренеру'),el('p','Только количество записанных дней за неделю, без упражнений, веса, питания и фото.'),jbutton(c.coachOptIn?'Отключить сводку':'Разрешить сводку',()=>journalConfirm(c.coachOptIn?'Отключить и удалить текущую сводку?':'Разрешить тренеру видеть сводку после обновления?',()=>loadCommunity('community_coach',{confirm:true,enabled:!c.coachOptIn})),'secondary'));if(c.coachOptIn)share.append(el('p','Обновляй сводку после тренировки. Если ты в рейтинге, он тоже обновится.','muted'),jbutton('Обновить сводку',()=>loadCommunity('community_publish',{confirm:true}),'primary'));
 root.prepend(share);
 }catch(e){root.replaceChildren();status.textContent=e.message||'Ошибка загрузки';if(!data?.member)root.append(jbutton('Подключить клуб',()=>selectTab('schedule'),'primary'))}finally{communityBusy=false}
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
$('strength-trends').onclick=async()=>{
 const root=$('trend-content');root.hidden=!root.hidden;
 $('strength-trends').setAttribute('aria-expanded',String(!root.hidden));
 if(root.hidden)return;
 root.textContent='Загружаем дневник…';
 if(!await journalRequest('journal_dashboard')){root.textContent='Не удалось открыть дневник. Попробуй ещё раз.';return}
 const series=strengthSeries(journalData.sessions);
 if(!series.length){root.textContent='Сохрани тренировку с весом в дневнике, чтобы увидеть рекорды.';return}
 const pick=el('select'),chart=el('div'),best=el('div');
 pick.setAttribute('aria-label','Упражнение');
 best.append(el('h3','Личные рекорды'));
 series.forEach(({name,points},i)=>{
  const option=el('option',name);option.value=i;pick.append(option);
  const record=points.reduce((a,b)=>a.value>b.value?a:b);
  best.append(el('p',name+' · '+record.value+' кг · '+record.date));
 });
 pick.onchange=()=>chart.replaceChildren(kiloChart('Лучший вес за день',series[pick.selectedIndex].points));
 root.replaceChildren(pick,chart,best,el('small','По последним 60 тренировкам с записями в дневнике.'));pick.onchange();
};
