'use strict';
const raceStations=['ski','push','pull','burpee','row','carry','lunges','wall'];
const raceCategories={solo_open:'Singles Open',solo_pro:'Singles Pro',doubles_open:'Doubles Open',doubles_pro:'Doubles Pro'};
function raceStats(results,format){
 const rows=results.filter(x=>Number.isFinite(x.seconds)&&x.seconds>0).sort((a,b)=>a.date.localeCompare(b.date));
 const ranks=[];
 for(const code of raceStations){
  const samples=rows.filter(x=>x.benchmark===code),latest=samples.at(-1);
  if(!latest||hyTypes[code].weighted&&latest.load==null)continue;
  const same=samples.filter(x=>x.load===latest.load&&x.format===latest.format);
  if(same.length<2)continue;
  const best=Math.min(...same.map(x=>x.seconds));
  ranks.push({code,best,last:latest.seconds,load:latest.load,loss:(latest.seconds-best)/best});
 }
 const times=rows.filter(x=>x.format===format&&['race','simulation'].includes(x.benchmark)).slice(-3).map(x=>x.seconds).sort((a,b)=>a-b);
 return {ranks:ranks.sort((a,b)=>b.loss-a.loss),estimate:times.length>1?Math.round((times[1]+times.at(-2))/2):null};
}
function racePhase(left){
 if(left<0)return 'Старт позади';
 if(!left)return 'День старта';
 if(left<=7)return 'Подводка';
 if(left<=28)return 'Связки бега и станций';
 if(left<=56)return 'Работа над станциями';
 return 'Базовая выносливость';
}
function raceDose(left){return {sets:left>56?2:left>28?3:4,meters:left>56?300:left>28?400:500}}
function raceSession(left,format,focus){
 const pair=format.startsWith('doubles');
 if(left<0)return 'Добавь итог в «Результаты» и выбери следующую дату.';
 if(!left)return pair?'Перед стартом повторите порядок смен и сигналы партнёра.':'Проверь экипировку и начни в знакомом темпе.';
 if(left<=2)return 'Отдых перед стартом. Не добавляй тяжёлую работу.';
 if(left<=7)return 'Если чувствуешь себя хорошо, 10–15 минут лёгкого движения. Без тестов на время.';
 const {sets,meters}=raceDose(left);
 return 'Разминка 8 минут. '+sets+' круга по '+meters+' м лёгкого бега и 1 минуте техники на станции '+hyTypes[focus].name.split(' · ')[0]+'. '+(pair?'Бегите вместе. На станции сменитесь через 30 секунд.':'Раздели минуту на два отрезка по 30 секунд с короткой паузой.')+' Между кругами отдохни 2 минуты. Заверши 5 минутами ходьбы. При боли остановись.';
}
function clearHyroxLive(){
 for(const id of ['hy-live','race-today','race-analysis'])$(id).replaceChildren();
 const wod=$('club-wod');wod.open=true;wod.querySelector('summary').hidden=true;
}
function renderHyroxLive(){
 clearHyroxLive();if(!hyData?.member)return;
 const root=$('hy-live'),today=dayKey(Date.now()),start=hyData.raceDate,format=hyData.raceFormat||'solo_open';
 const left=start?(Date.parse(start)-Date.parse(today))/dayms:null;
 const {ranks,estimate}=raceStats(hyData.results||[],format);
 const panel=el('div',undefined,'panel'),form=el('form',undefined,'hy-form');
 const d=jfield('Дата старта · Сахалин','date',left>=0?start:'',{min:today,max:dayKey(Date.now()+365*dayms)});
 const category=hyPlanSelect('Формат',Object.entries(raceCategories),format);
 panel.append(el('h2','Моя гонка'));
 if(start){
  panel.append(el('p',raceCategories[format]+' · '+hyDate(start),'muted'),el('h3',racePhase(left)+(left>0?' · '+left+' дн.':'')));
  panel.append(el('p',estimate?'Ориентир финиша · '+hyTime(estimate)+' по последним 2–3 стартам или симуляциям того же формата.':'Для ориентира финиша запиши два старта или полные симуляции в этом формате.','muted'));
  const phases=el('details',undefined,'food-summary');phases.append(el('summary','Этапы подготовки'));
  for(const [n,label] of [[57,'Более 8 недель · выносливость'],[29,'5–8 недель · техника станций'],[8,'2–4 недели · связки'],[1,'Последняя неделя · снижение нагрузки']])phases.append(el('p',label,racePhase(n)===racePhase(left)?'accent':'muted'));
  if(left>=0&&typeof balancedDay==='function'){
   const agenda=el('details',undefined,'food-summary');
   agenda.append(el('summary','Ближайшие дни'));
   for(let i=0;i<=Math.min(left,6);i++){
    const key=clubDate(today,i),slot=balancedDay(key);
    const row=el('div',undefined,'club-line');
    const value=slot.kind==='hyrox'?(hyData.plan?.days?.length?'Программа тренера':raceSession(left-i,format,ranks.find(x=>x.loss>0)?.code||raceStations[Math.floor(Date.parse(key)/dayms)%8])):slot.label;
    row.append(el('small',key.slice(5).split('-').reverse().join('.')),el('span',value));
    agenda.append(row);
   }
   panel.append(agenda);
  }
  panel.append(phases);
 }
 form.append(d.wrap,category.wrap,submitButton(start?'Изменить цель':'Сохранить цель'));
 form.addEventListener('submit',e=>{e.preventDefault();hyRequest('hyrox_race_date',{confirm:true,date:d.input.value,format:category.input.value})});
 if(start)form.append(jbutton('Убрать цель',()=>hyConfirm('Убрать дату и формат? Результаты сохранятся.',()=>hyRequest('hyrox_race_date',{confirm:true,date:null})),'text-button'));
 panel.append(form);root.append(panel);
 const analysis=el('div',undefined,'panel');analysis.append(el('h2','Станции · динамика'));
 if(!ranks.length)analysis.append(el('p','Запиши два теста одной станции с одинаковой нагрузкой для сравнения.','muted'));
 else analysis.append(el('p',ranks[0].loss>0?'Сначала показано самое большое отставание от личного рекорда.':'Последние тесты на уровне личных рекордов.','muted'));
 for(const x of ranks){
  const label=hyTypes[x.code].name.split(' · ')[0]+(x.load!=null?' · '+x.load+' кг':'');
  analysis.append(el('strong',label),el('p',hyTime(x.last)+' · рекорд '+hyTime(x.best)+' · +'+(100*x.loss).toFixed(1)+'%','muted'));
 }
 const focus=ranks.find(x=>x.loss>0)?.code||raceStations[Math.floor(Date.parse(today)/dayms)%8];
 analysis.append(jbutton('Записать тест',()=>{hySelectTab('journal');$('hy-filter').value=focus;openHyForm()}));
 $('race-analysis').append(analysis);
 const top=$('race-today');
 if(!start)top.append(jbutton('Выбрать дату и формат гонки →',()=>hySelectTab('training'),'text-button'));
 if(start){ 
  const wod=$('club-wod');wod.open=false;wod.querySelector('summary').hidden=false;
  const card=el('div',undefined,'panel race-focus'),hasCoach=!!hyData.plan?.days?.length;
  const slot=typeof balancedDay==='function'?balancedDay(today):null;
  const alternate=slot&&slot.kind!=='hyrox'&&left>7;
  card.append(el('small',raceCategories[format]+' · '+hyDate(start),'muted'),el('h2',racePhase(left)+(left>0?' · '+left+' дн.':'')));
  if(hasCoach&&left>7)card.append(el('p','Приоритет у программы тренера. Не добавляй второй комплекс.'));
  else if(alternate||left>0&&['done','coach','manual'].includes(slot?.kind))card.append(el('p',slot.label+'. Дополнительный комплекс HYROX сегодня не нужен.'));
  else card.append(el('p',raceSession(left,format,focus)));
  if(!hasCoach&&!alternate&&left>7)card.append(jbutton('Записать выполнение',()=>{
   if(hyBusy)return;
   const {sets,meters}=raceDose(left);
   const seed={title:racePhase(left)+' · '+raceCategories[format],blocks:[
    {name:'Бег',unit:'meters',amount:meters,rounds:sets},
    {name:hyTypes[focus].name.split(' · ')[0],unit:'seconds',amount:format.startsWith('doubles')?30:60,rounds:sets}
   ]};
   if(!hyCustomForm)hyCustomForm=buildHyroxCustomForm(seed);
   hySelectTab('training');renderHyroxPlan();hyCustomForm.scrollIntoView?.({block:'start'});
  },'primary'));
  card.append(jbutton(hasCoach?'Открыть план тренера':'Моя гонка',()=>{hySelectTab('training');$(hasCoach?'hy-plan':'hy-live').scrollIntoView?.({block:'start'})},'secondary'));
  top.append(card);
 }
}
