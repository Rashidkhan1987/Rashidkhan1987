'use strict';
let runnerKey='',runnerProfile=null;
const runRound=x=>Math.round(x*10)/10;
const runKm=n=>String(n).replace('.',',')+' км';
const runOffsets={2:[0,4],3:[0,2,5],4:[0,1,3,5]};
function runningSession(p,key){
 const offset=(Date.parse(key)-Date.parse(p.start))/86400000;
 const week=Math.max(0,Math.floor(offset/7)),days=runOffsets[p.days],index=days.indexOf(offset%7);
 const previous=p.logs.filter(x=>x.date<key).sort((a,b)=>b.date.localeCompare(a.date));
 const last=previous[0],gap=last?(Date.parse(key)-Date.parse(last.date))/86400000:offset;
 const recent=previous.filter(x=>(Date.parse(key)-Date.parse(x.date))<=7*86400000);
 const today=p.logs.find(x=>x.date===key);
 const rest=(title,desc)=>({title,desc,stages:[],week});
 if(today)return rest('Выполнено · '+runKm(today.km),'Результат записан. Следующее занятие появится в свой день.');
 if(index<0||offset<0)return rest('День отдыха','Сегодня без беговой нагрузки. Пропущенные километры не нужно наверстывать.');
 const reduced=gap>=7||!!last&&last.km<last.target*.8;
 const long=index===days.length-1;
 const intervals=!long&&index===days.length-2&&p.days>=3&&p.base>=3&&!reduced&&recent.length>=2&&week%4!==3;
 const distance=Math.min(p.goal,p.base);
 const easy=p.goal===5 ? .65 : p.goal===10 ? .6 : .55;
 let km=distance*(long?1:intervals ? .75 : index===1&&p.days===4 ? .4 : easy);
 if(reduced)km*=.75;
 else if(week%4===3)km*=.8;
 km=Math.max(.5,runRound(km));
 const type=reduced?'Возвращение':long?'Длительный бег':intervals?'Интервалы':'Лёгкий бег';
 const desc=reduced?'После паузы или короткой тренировки план стал легче.':week%4===3?'Неделя с меньшей нагрузкой.':long?'Спокойный темп без финишного ускорения.':'Держи темп, при котором можно говорить фразами.';
 const stages=['Разминка · 5 минут спокойной ходьбы.',intervals?'Первые '+runKm(runRound(km*.3))+' беги легко.':'Начни медленно, при необходимости чередуй бег и ходьбу.',
 intervals?'В пределах '+runKm(km)+' чередуй 30 секунд чуть быстрее и 90 секунд легко, до 3 раз. Последнюю четверть дистанции беги спокойно.':'Доведи общую дистанцию до '+runKm(km)+' в комфортном темпе.',
 'Заминка · 5 минут ходьбы. При боли или головокружении остановись.'];
 return {title:type+' · '+runKm(km),desc,stages,week,km,long,canGrow:long&&!reduced&&week%4!==3&&recent.length>=p.days-1&&recent.every(x=>x.km>=x.target*.9)};
}
const assignedRunLabel=type=>({easy:'Лёгкий бег',interval:'Интервалы',tempo:'Темповый бег',long:'Длительный бег',rest:'Отдых',other:'Беговая тренировка'}[type]||'Бег');
function coachAssignedRun(w){
 const metrics=[w.km!=null?runKm(w.km):null,w.minutes!=null?w.minutes+' мин':null,w.pace?w.pace+' /км':null].filter(Boolean);
 const title=assignedRunLabel(w.type)+(metrics.length?' · '+metrics.join(' · '):'');
 if(w.result){const seconds=Math.round(w.result.minutes*60/w.result.km);return {title:'Выполнено · '+runKm(w.result.km),desc:'Результат тренера: '+w.result.minutes+' мин · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+'/км'+(w.result.note?' · '+w.result.note:''),stages:[],assigned:true,week:0}}
 if(w.type==='rest')return {title:'Отдых · план тренера',desc:w.details||'Тренер назначил день отдыха.',stages:[],assigned:true,week:0};
 const stages=w.details?w.details.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):[title];
 return {title,desc:'Назначено тренером.',stages,assigned:true,week:0,km:w.km??undefined,canGrow:false};
}
function runnerToday(key){
 const assigned=data?.runWorkouts?.find(w=>w.date===key);if(assigned)return coachAssignedRun(assigned);
 const own=runnerProfile&&runningSession(runnerProfile,key);
 if(typeof balancedDay!=='function'||!data||own&&!own.km)return own;
 const slot=balancedDay(key);
 if(['race','recover','hyrox','coach','done','ai'].includes(slot.kind)||slot.kind==='manual'&&!slot.label.includes('Бег'))return {title:slot.label,desc:'Отдельный бег не запланирован. Если есть назначение тренера, следуй ему.',stages:[],week:own?.week||0};
 return own;
}
function syncRunner(){
 const k=data?.runKey?'gsport:run:'+data.runKey:'';
 if(k===runnerKey)return;
 runnerKey=k;runnerProfile=null;
 try{
  const p=k&&JSON.parse(localStorage.getItem(k));
  if(p&&[5,10,21.1].includes(p.goal)&&[2,3,4].includes(p.days)&&p.base>=.5&&p.base<=21.1&&Number.isFinite(Date.parse(p.start))&&Array.isArray(p.logs)&&p.logs.every(x=>typeof x?.date==='string'&&x.km>0&&x.minutes>0))runnerProfile=p;
 }catch{}
 if(runIndex<0){runDay='';refreshRun()}
}
function storeRunner(p){
 try{
  if(p)localStorage.setItem(runnerKey,JSON.stringify(p));else localStorage.removeItem(runnerKey);
 }catch{$('runner-error').textContent='Не удалось изменить данные. Проверь разрешение на локальное хранение.';return}
 runnerProfile=p;if(typeof buildSlots==='function'&&data)buildSlots();runDay='';refreshRun();
}
function runnerStep(done,key){
 const options=$('run-options');options.hidden=!done;$('run-log').hidden=!done;
 if(done&&runnerProfile&&key===dayKey(Date.now())){
  const log=$('run-log').querySelector('details');
  if(log){log.open=true;log.scrollIntoView({block:'center'})}
 }
}
function renderRunner(key,plan){
 const root=$('run-options'),log=$('run-log'),p=runnerProfile;
 root.replaceChildren();log.replaceChildren();root.hidden=log.hidden=false;
 const scheduled=(data?.runWorkouts||[]).filter(w=>w.date>=key);
 if(scheduled.length){
  const panel=el('details',undefined,'panel food-summary'),items=scheduled;panel.append(el('summary','План тренера · '+scheduled.length));
  for(const w of items){const row=el('div',undefined,'coach-assigned-run');row.append(el('strong',w.date.split('-').reverse().join('.')+' · '+assignedRunLabel(w.type)),el('small',[w.km!=null?runKm(w.km):null,w.minutes!=null?w.minutes+' мин':null,w.pace?w.pace+' /км':null,w.result?'Выполнено':null].filter(Boolean).join(' · '),'muted'));if(w.details)row.append(el('p',w.details,'coach-run-details'));panel.append(row)}
  root.append(panel);
 }
 if(!runnerKey)return;
 const error=el('p',undefined,'muted');error.id='runner-error';error.setAttribute('role','status');
 const box=el('details',undefined,'panel food-summary'),form=el('form',undefined,'hy-form');
 box.append(el('summary',p?'Цель '+runKm(p.goal)+' · Неделя '+(runningSession(p,key).week+1)+' · '+p.days+' раза в неделю':'Мой план · 5, 10 или 21 км'),form);
 root.append(box,error);
 function select(label,list,current){
  const wrap=el('label',label),input=el('select');
  for(const n of list){const option=el('option',String(n).replace('.',','));option.value=n;input.append(option)}
  input.value=String(current);wrap.append(input);form.append(wrap);return input;
 }
 const goal=select('Цель, км',[5,10,21.1],p?.goal||5),days=select('Пробежек в неделю',[2,3,4],p?.days||3);
 const base=jfield('Сколько км сейчас легко преодолеваешь бегом или шагом?','number',p?.base??'',{min:.5,max:21.1,step:.1,placeholder:'Например, 3'});
 const agree=consentField('Хранить план и последние 30 пробежек на этом устройстве до удаления.');
 form.append(base.wrap,el('small','Первая тренировка сегодня. План учитывает дистанцию завершённых пробежек. Дни отдыха расставлены автоматически.','muted'),agree.wrap,submitButton(p?'Обновить план с сегодняшнего дня':'Создать план'));
 form.addEventListener('submit',e=>{
  e.preventDefault();if(runIndex>=0||!agree.input.checked)return;
  storeRunner({start:key,goal:Number(goal.value),days:Number(days.value),base:Number(base.input.value),logs:(p?.logs||[]).map(x=>x.date===key?{...x,before:Number(base.input.value)}:x)});
 });
 if(!p)return;
 form.append(jbutton('Удалить план и результаты',()=>journalConfirm('Удалить личный план и все пробежки с устройства?',()=>{if(runIndex<0)storeRunner(null)}),'text-button'));
 if(plan.km){
  const entry=el('details',undefined,'panel food-summary'),f=el('form',undefined,'hy-form');
  const km=jfield('Пройдено, км','number','',{min:.1,max:100,step:.01}),minutes=jfield('Время, мин','number','',{min:1,max:1440,step:1});
  entry.append(el('summary','Записать результат'),f);log.append(entry);
  f.append(km.wrap,minutes.wrap,submitButton('Сохранить пробежку'));
  f.addEventListener('submit',e=>{
   e.preventDefault();if(runIndex>=0||key!==dayKey(Date.now())){error.textContent='Сначала заверши этапы или обнови день.';return}
   const actual=Number(km.input.value);
   const next=plan.canGrow&&actual>=plan.km&&p.base<p.goal?Math.min(p.goal,runRound(plan.km+Math.min(.5,Math.max(.1,plan.km*.05)))):p.base;
   storeRunner({...p,base:next,logs:[{date:key,km:actual,minutes:Number(minutes.input.value),target:plan.km,before:p.base},...p.logs].slice(0,30)});
  });
 }
 if(p.logs.length){
  const history=el('details',undefined,'panel food-summary');
  history.append(el('summary','Мои пробежки · '+p.logs.length));
  for(const x of p.logs){
   const seconds=Math.round(x.minutes*60/x.km);
   history.append(el('p',x.date.split('-').reverse().join('.')+' · '+runKm(x.km)+' · '+x.minutes+' мин · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+'/км'));
  }
  if(p.logs[0].date===key)history.append(jbutton('Отменить запись за сегодня',()=>journalConfirm('Убрать сегодняшний результат?',()=>{if(runIndex<0)storeRunner({...p,base:p.logs[0].before,logs:p.logs.slice(1)})}),'text-button'));
  log.append(history);
 }
}
syncRunner();
