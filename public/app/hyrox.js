'use strict';
const hyTypes={
 run:{name:'Бег 1 км'},ski:{name:'SkiErg · 1000 м',desc:'Лыжный тренажёр'},
 push:{name:'Sled Push · 50 м',desc:'Толкание саней',weighted:true},
 pull:{name:'Sled Pull · 50 м',desc:'Тяга саней',weighted:true},
 burpee:{name:'Burpee Broad Jumps · 80 м',desc:'Бёрпи с прыжками'},
 row:{name:'Rowing · 1000 м',desc:'Гребля'},
 carry:{name:'Farmers Carry · 200 м',desc:'Перенос гирь',weighted:true},
 lunges:{name:'Sandbag Lunges · 100 м',desc:'Выпады с мешком',weighted:true},
 wall:{name:'Wall Balls · 100 повторений',desc:'Броски мяча',weighted:true},
 simulation:{name:'Полная симуляция',format:true},race:{name:'Соревнование',format:true}
};
const hyFormats={solo_open:'Solo Open',solo_pro:'Solo Pro',doubles_open:'Doubles Open',doubles_pro:'Doubles Pro',relay:'Relay',other:'Другая категория'};
const hyEl=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
let hyData=null,hyBusy=false,hyTab='hub',hyNonce=null,hySelected=false,hyCache=null;
const hyReadState=()=>hyCache??=createScreenReadState($('hyrox'));
const hyReadDay=()=>dayKey(Date.now())+'|'+dayKey(Date.now()-9*3600000);
const hyStatus=t=>{$('hy-status').textContent=t||''};
const hyTime=s=>s==null?'—':Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
const hyVariant=r=>r.load!==null&&r.load!==undefined?r.load+' кг':r.format?hyFormats[r.format]||r.format:'';
const hyDate=s=>date(Date.parse(s+'T12:00:00+11:00'),{day:'numeric',month:'short',year:'numeric'});
const hyNewNonce=()=>crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
function hySelect(select,items){for(const [value,name] of items){const option=hyEl('option',name);option.value=value;select.append(option)}}
hySelect($('hy-kind'),Object.entries(hyTypes).map(([k,v])=>[k,v.name]));
hySelect($('hy-filter'),Object.entries(hyTypes).map(([k,v])=>[k,v.name]));
hySelect($('hy-format'),Object.entries(hyFormats));
for(const [i,k] of ['ski','push','pull','burpee','row','carry','lunges','wall'].entries()){
 const row=hyEl('div',undefined,'hy-station'),info=hyEl('div');info.append(hyEl('h3',hyTypes[k].name),hyEl('p',hyTypes[k].desc));row.append(hyEl('span',String(i+1).padStart(2,'0'),'number'),info);$('hy-station-list').append(row)
}
function hySelectTab(name){
 if(!['hub','today','journal','stations','training'].includes(name))return;
 const changed=hyTab!==name;hyTab=name;
 for(const t of ['hub','today','journal','stations','training'])$('hy-'+t).hidden=t!==name;
 $('hy-race-stations').hidden=!['hub','today'].includes(name);
 const back=$('hy-hub-back');back.hidden=name==='hub';
 const homeBack=document.querySelector?.('#hyrox .hy-back[data-tab="home"]');if(homeBack)homeBack.hidden=name!=='hub';
 for(const b of document.querySelectorAll('[data-hy-tab]'))b.classList.toggle('active',b.dataset.hyTab===name);
 if(changed){window.scrollTo?.(0,0);if(typeof gsUI!=='undefined')gsUI.enter($('hy-'+name),name,true)}
}
function hyRaceSummary(model){
 const race=!!(model?.member&&model.raceDate),w=model?.workout;
 // Race guidance can prescribe rest or a coach plan; never display the alternative WOD as its stats.
 if(race)return {title:'Подготовка к гонке',caption:'Личный план',minutes:'—',steps:'—',km:'—',ready:true,race:true};
 const minutes=typeof w?.duration==='string'?w.duration.match(/^([0-9]+(?:[–-][0-9]+)?)\s*мин$/)?.[1]:'';
 const meters=w?.runMeters;
 return {title:w?.title||'Тренировка дня',caption:w?.level||'',minutes:minutes||'—',steps:Array.isArray(w?.steps)&&w.steps.length?String(w.steps.length):'—',km:Number.isFinite(meters)&&meters>0?String(meters/1000).replace('.',','):'—',ready:!!w,race:false};
}
function renderHyRaceHub(){
 const m=hyRaceSummary(hyData);
 $('hy-race-title').textContent=m.title;$('hy-race-caption').textContent=m.caption;
 $('hy-race-min').textContent=m.minutes;$('hy-race-blocks').textContent=m.steps;$('hy-race-km').textContent=m.km;
 const start=$('hy-race-start');start.disabled=!m.ready;start.textContent=m.race?'Открыть подготовку':'START WORKOUT';
}
function clearHyrox(){const pending=$('hy-pending');if(pending){pending.hidden=true;pending.replaceChildren()}hyCache?.reset();hyData=null;hySelectTab('hub');renderHyRaceHub();if(typeof clearHyroxPlan==='function')clearHyroxPlan();if(typeof clearHyroxLive==='function')clearHyroxLive();$('wod-content').replaceChildren();closeWodForm();$('hy-results').hidden=true;$('hy-form').hidden=true;$('hy-join').hidden=false;$('hy-history').replaceChildren();$('hy-records').replaceChildren()}
function hyRender(){
 hyCache?.rendered();
 if(typeof renderHyroxPending==='function')renderHyroxPending();
 renderHyRaceHub();renderWod();if(typeof renderHyroxLive==='function')renderHyroxLive();if(typeof renderHyroxPlan==='function')renderHyroxPlan();
 if(!hyData){$('hy-join').hidden=!!data?.member;$('hy-results').hidden=true;return}
 $('hy-join').hidden=hyData.member||!!hyData.limited;$('hy-results').hidden=!hyData.member||!$('hy-form').hidden;
 if(!hyData.member)return;
 const all=hyData.results||[],structured=all.filter(r=>r.benchmark&&hyTypes[r.benchmark]&&Number.isFinite(r.seconds));
 if(!hySelected&&structured.length){$('hy-filter').value=structured.at(-1).benchmark;hySelected=true}
 const list=structured.filter(r=>r.benchmark===$('hy-filter').value),root=$('hy-records');root.replaceChildren();
 if(!list.length)root.append(hyEl('div','Нет результатов по этой дисциплине. Добавь первый тест.','empty'));
 else{
  const recent=[...list].sort((a,b)=>a.date.localeCompare(b.date)),last=recent.at(-1);
  const comparable=recent.filter(r=>r.load===last.load&&r.format===last.format),best=Math.min(...comparable.map(r=>r.seconds)),previous=comparable.at(-2);
  const grid=hyEl('div',undefined,'hy-record-grid');for(const [title,time,desc] of [['Лучшее время',best,'Личный рекорд'],['Последний тест',last.seconds,hyDate(last.date)]]){const box=hyEl('article');box.append(hyEl('span',title),hyEl('strong',hyTime(time)),hyEl('small',desc));grid.append(box)}root.append(grid);
  const delta=previous?previous.seconds-last.seconds:null;
  root.append(hyEl('div',(hyVariant(last)?'Условия: '+hyVariant(last)+' · ':'')+(delta===null?'Добавь второй сопоставимый результат для сравнения.':delta===0?'Время без изменений.':delta>0?'Быстрее предыдущего на '+hyTime(delta):'Медленнее предыдущего на '+hyTime(-delta)),'hy-compare'));
 }
 $('hy-count').textContent=all.length+' / 60';const history=$('hy-history');history.replaceChildren();
 if(!all.length)history.append(hyEl('div','Твои результаты появятся здесь.','empty'));
 for(const r of [...all].reverse().sort((a,b)=>b.date.localeCompare(a.date))){
  const item=hyEl('div',undefined,'hy-result'),left=hyEl('div'),right=hyEl('aside');
  left.append(hyEl('h3',r.benchmark==='wod'?('Тренировка дня: '+r.title):r.benchmark==='plan'?('План HYROX: '+r.title):r.benchmark==='custom'?('Своя тренировка: '+r.title):r.benchmark?hyTypes[r.benchmark]?.name||'Результат':r.text),hyEl('p',hyDate(r.date)+(r.benchmark==='wod'?' · '+(r.format==='base'?'Основной':'Адаптированный')+' · '+(r.completion==='complete'?'Завершено':'Частично')+(r.detail?' · '+r.detail:''):(r.benchmark==='plan'?' · День '+(r.dayIndex+1)+' · '+(r.completion==='complete'?'Завершено':'Частично'):r.benchmark==='custom'?' · '+(r.completion==='complete'?'Завершено':'Частично'):(hyVariant(r)?' · '+hyVariant(r):''))+(!r.benchmark?' · запись из бота':''))));
  if(r.benchmark==='custom'&&Array.isArray(r.blocks)){const details=hyEl('details',undefined,'hy-custom-details');details.append(hyEl('summary','Упражнения · '+r.blocks.length));for(const block of r.blocks)details.append(hyEl('p',hyroxBlockText(block)));left.append(details)}
  if(r.seconds)right.append(hyEl('strong',hyTime(r.seconds)));
  if(r.id){const del=hyEl('button','Удалить');del.type='button';del.disabled=hyBusy;del.addEventListener('click',()=>hyConfirm('Удалить этот личный результат?',()=>hyRequest('hyrox_delete',{confirm:true,resultId:r.id})));right.append(del)}
  item.append(left,right);history.append(item)
 }
}
async function hyRequest(action,extra={}){
 if(hyBusy||!tg?.initData)return false;
 if(typeof hyroxQueueFlight!=='undefined'&&hyroxQueueFlight){hyStatus('Синхронизируем предыдущий результат.');return false}
 if(typeof queueHyroxResult==='function'&&hyroxQueueActions.has(action)&&extra.confirm===true){const queued=queueHyroxResult(action,extra);if(queued!==null)return queued}
 const cache=hyReadState(),session=tg.initData,day=hyReadDay();cache.invalidate();hyBusy=true;hyStatus('Загрузка…');for(const e of [...$('hy-form').elements,...$('wod-form').elements])e.disabled=true;$('hy-add').disabled=true;
 try{const response=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:session,action,...extra}),cache:'no-store'});const out=await response.json();
  if(tg.initData!==session||data?.limited)return false;
  if(!response.ok){if(response.status===401){clearHyrox();$('hy-join').hidden=true}throw Error(out.error||'Не удалось загрузить результаты.')}
  if(!out.hyrox||!Array.isArray(out.hyrox.results))throw Error('Не удалось получить HYROX.');hyData=out.hyrox;cache.mark(session,day);if(typeof syncClubRace==="function")syncClubRace(hyData);hyStatus(out.message||'');if(action==='hyrox_save'){$('hy-filter').value=extra.benchmark;hySelected=true;closeHyForm()}if(action==='hyrox_wod')closeWodForm();if(action==='hyrox_plan_save'&&typeof closeHyroxPlanForm==='function')closeHyroxPlanForm();if(action==='hyrox_custom_save'){closeHyroxCustomForm();hySelectTab('journal')}hyRender();if(['hyrox_save','hyrox_wod','hyrox_plan_save','hyrox_custom_save'].includes(action)&&typeof gsUI!=='undefined')gsUI.feedback('success');if(action==='hyrox_custom_save')$('hy-history').scrollIntoView?.({block:'start'});return true;
 }catch(e){hyStatus(e.message||'Ошибка соединения.');return false}
 finally{hyBusy=false;for(const e of [...$('hy-form').elements,...$('wod-form').elements])e.disabled=false;$('hy-add').disabled=false;for(const b of $('hy-history').querySelectorAll('button'))b.disabled=false;hyUpdateForm();if(typeof renderHyroxPending==='function')renderHyroxPending()}
}
function hyHasEditor(){return hyNonce||wodNonce||(typeof hyPlanDraft!=='undefined'&&hyPlanDraft)||(typeof hyCustomForm!=='undefined'&&hyCustomForm)}
async function loadHyrox(){
 if(hyBusy||!tg?.initData)return;
 const cache=hyReadState(),session=tg.initData,day=hyReadDay();
 if(hyData&&(hyData.limited||!cache.same(session)))clearHyrox();
 if(typeof renderHyroxPending==='function')renderHyroxPending();
 if(typeof syncPendingHyrox==='function'){if(hyroxQueueFlight)return;await syncPendingHyrox();if(tg.initData!==session||hyBusy||hyroxQueueFlight)return;}
 if(!hyData)return hyRequest('hyrox_dashboard');
 if(hyHasEditor())return;
 return cache.refresh(session,day,{
  read:()=>appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:session,action:'hyrox_dashboard'}),cache:'no-store'}),
  active:()=>tg.initData===session&&!data?.limited&&(typeof tab==='undefined'||tab==='hyrox')&&!document.hidden,
  safe:()=>!hyBusy&&!hyHasEditor()&&(typeof hyroxQueueFlight==='undefined'||!hyroxQueueFlight),
  apply:out=>{if(!out.hyrox||!Array.isArray(out.hyrox.results))return false;
   if(JSON.stringify(hyData)!==JSON.stringify(out.hyrox)){hyData=out.hyrox;if(typeof syncClubRace==='function')syncClubRace(hyData);hyRender()}
   hyStatus('');return true;
  },denied:out=>{clearHyrox();hyStatus(out.error||'Открой приложение заново.')},error:()=>hyStatus('Не удалось обновить. Показаны последние данные.')
 });
}
function hyUpdateForm(){
 const kind=$('hy-kind').value,b=hyTypes[kind];$('hy-load-label').hidden=!b.weighted;$('hy-load-hint').hidden=!b.weighted;$('hy-load').required=!!b.weighted;
 $('hy-format-label').hidden=!b.format;$('hy-format').required=!!b.format;
 $('hy-load-hint').textContent=kind==='carry'?'Укажи вес одной гири.':kind==='push'||kind==='pull'?'Укажи общий вес саней с блинами.':'Укажи фактический вес снаряда.';
}
function openHyForm(){
 if(hyBusy||!data?.member||!hyData?.member)return;
 const form=$('hy-form');form.reset();$('hy-kind').value=$('hy-filter').value;$('hy-date').value=dayKey(Date.now());$('hy-date').max=dayKey(Date.now());$('hy-date').min=dayKey(Date.now()-365*dayms);
 hyNonce=hyNewNonce();form.hidden=false;$('hy-results').hidden=true;hyUpdateForm();form.scrollIntoView({block:'start',behavior:'smooth'});
}
function closeHyForm(){$('hy-form').hidden=true;hyNonce=null;$('hy-results').hidden=!hyData?.member}
function hyConfirm(message,fn){try{if(tg?.showConfirm){tg.showConfirm(message,ok=>{if(ok)fn()});return}}catch{}if(confirm(message))fn()}
function hyNavigate(name){
 if(hyBusy)return;
 const go=()=>{closeHyForm();closeWodForm();if(typeof closeHyroxPlanForm==='function')closeHyroxPlanForm();if(typeof closeHyroxCustomForm==='function')closeHyroxCustomForm();hySelectTab(name);hyRender()};
 if(hyHasEditor())hyConfirm('Закрыть несохранённую запись?',go);else go();
}
for(const b of document.querySelectorAll('[data-hy-tab]'))b.addEventListener('click',()=>hyNavigate(b.dataset.hyTab));
$('hy-hub-back').addEventListener('click',()=>hyNavigate('hub'));
$('hy-add').addEventListener('click',openHyForm);$('hy-cancel').addEventListener('click',closeHyForm);$('hy-kind').addEventListener('change',hyUpdateForm);
$('hy-filter').addEventListener('change',()=>{hySelected=true;hyRender()});
$('hy-form').addEventListener('submit',e=>{e.preventDefault();if(hyBusy||!hyNonce)return;const kind=$('hy-kind').value,b=hyTypes[kind],seconds=60*Number($('hy-min').value)+Number($('hy-sec').value);if(!Number.isInteger(seconds)||seconds<1||seconds>36000){hyStatus('Укажи время от 1 секунды до 600 минут.');return}
 hyRequest('hyrox_save',{confirm:$('hy-consent').checked,nonce:hyNonce,benchmark:kind,date:$('hy-date').value,seconds,...(b.weighted?{load:Number($('hy-load').value)}:{}),...(b.format?{format:$('hy-format').value}:{})})
});
$('hy-coach').addEventListener('click',coach);$('hy-official').addEventListener('click',()=>{try{tg.openLink('https://hyrox.com/the-fitness-race/')}catch{window.open('https://hyrox.com/the-fitness-race/','_blank','noopener')}});

let wodNonce=null,wodFormKey=null;
function closeWodForm(){$('wod-form').hidden=true;wodNonce=null;wodFormKey=null}
function renderWod(){
 const root=$('wod-content');root.replaceChildren();const w=hyData?.workout;if(!w)return;
 if(wodFormKey&&wodFormKey!==w.key)closeWodForm();
 const card=hyEl('div',undefined,'wod-card');card.append(hyEl('span','ТРЕНИРОВКА ДНЯ · '+hyDate(w.key),'wod-tag'),hyEl('h2',w.title),hyEl('p',w.goal));
 const meta=hyEl('div',undefined,'wod-meta');meta.append(hyEl('span',w.level),hyEl('span',w.duration));card.append(meta);
 const block=(title,value)=>{const b=hyEl('div',undefined,'wod-block');b.append(hyEl('h3',title));if(Array.isArray(value)){const list=hyEl('ol');for(const x of value)list.append(hyEl('li',x));b.append(list)}else b.append(hyEl('p',value));card.append(b)};
 block('Инвентарь',w.equipment);block('Разминка',w.warmup);block('Комплекс',w.steps);block('Вариант для новичков',w.beginner);block('Заминка',w.cooldown);block('Что записать',w.result);
 card.append(hyEl('p',w.safety,'wod-safety'));
 const logged=(hyData.results||[]).filter(r=>r.benchmark==='wod'&&r.workoutKey===w.key);
 if(logged.length)card.append(hyEl('p','Твой последний результат: '+hyTime(logged.at(-1).seconds)+(logged.at(-1).completion==='partial'?' · частично':''),'hy-compare'));
 const button=hyEl('button',hyData.member?'Записать результат':'Подключиться, чтобы записать результат','primary');button.type='button';
 button.addEventListener('click',()=>{if(hyBusy)return;if(!hyData.member){selectTab('schedule');return}
  $('wod-form').reset();$('wod-sec').value='0';wodNonce=hyNewNonce();wodFormKey=w.key;$('wod-form').hidden=false;$('wod-form').scrollIntoView({block:'start',behavior:'smooth'});
 });if(!hyData.limited)card.append(button);root.append(card);
 root.append(hyEl('p','Новая тренировка ежедневно в 09:00 по Сахалину.','muted'));
}
$('wod-cancel').addEventListener('click',closeWodForm);
$('wod-form').addEventListener('submit',e=>{
 e.preventDefault();if(!wodNonce||hyBusy||!hyData?.member)return;
 const seconds=60*Number($('wod-min').value)+Number($('wod-sec').value);
 if(!Number.isInteger(seconds)||seconds<1||seconds>36000){hyStatus('Укажи время от 1 секунды до 600 минут.');return}
 hyRequest('hyrox_wod',{confirm:$('wod-consent').checked,nonce:wodNonce,workoutKey:wodFormKey,seconds,variant:$('wod-variant').value,completion:$('wod-completion').value,detail:$('wod-detail').value});
});
