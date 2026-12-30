'use strict';
// Read-only dashboard: all metrics derive from authenticated saved workouts,
// never from a training plan, a draft, bookings, or demonstration values.
const strengthPeriods=[[7,'Неделя'],[30,'Месяц'],[365,'Год']];
const strengthProgressFmt=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
function strengthProgressModel(sessions,today,days,canonical=name=>({id:name.trim().toLocaleLowerCase('ru'),name:name.trim()})){
 const first=new Date(Date.parse(today)-(days-1)*86400000).toISOString().slice(0,10);
 const exercises=new Map();let count=0,sets=0,volume=0;
 // Equal-width time buckets spanning precisely the chosen date range.
 const bins=days===365?12:days===90?9:days===30?6:7,startMs=Date.parse(first);
 const dateAt=i=>new Date(startMs+i*86400000).toISOString().slice(0,10);
 const activity=Array.from({length:bins},(_,i)=>({first:dateAt(Math.ceil(i*days/bins)),last:dateAt(Math.ceil((i+1)*days/bins)-1),count:0,sets:0,volume:0}));
 for(const s of sessions){
  if(typeof s?.date!=='string'||s.date>today||!/^\d{4}-\d{2}-\d{2}$/.test(s.date)||!Array.isArray(s.exercises))continue;
  const included=s.date>=first;
  const bucket=included?activity[Math.floor((Date.parse(s.date)-startMs)/86400000*bins/days)]:null;
  if(included){count++;if(bucket)bucket.count++}
  for(const e of s.exercises){
   if(typeof e?.name!=='string'||!e.name.trim()||!Array.isArray(e.sets))continue;
   const actual=e.sets.filter(x=>Number.isFinite(x?.weight)&&x.weight>=0&&Number.isInteger(x.reps)&&x.reps>0);
   if(included){const v=actual.reduce((n,x)=>n+x.weight*x.reps,0);sets+=actual.length;volume+=v;if(bucket){bucket.sets+=actual.length;bucket.volume+=v}}
   const max=Math.max(0,...actual.map(x=>x.weight));
   if(max<=0)continue;
   const {id,name}=canonical(e.name);
   if(!exercises.has(id))exercises.set(id,{id,name,dates:new Map()});
   const dates=exercises.get(id).dates;dates.set(s.date,Math.max(max,dates.get(s.date)||0));
  }
 }
 const series=[],records=[];let newRecords=0;
 for(const {id,name,dates} of exercises.values()){
  const all=[...dates].sort(([a],[b])=>a.localeCompare(b)).map(([date,value])=>({date,value}));
  let record=null,newInPeriod=false;
  for(const point of all){
   if(!record||point.value>record.value){
    if(record&&point.date>=first)newInPeriod=true;
    record=point;
   }
  }
  if(newInPeriod)newRecords++;
  const points=all.filter(p=>p.date>=first);
  if(points.length)series.push({id,name,points});
  records.push({id,name,date:record.date,value:record.value,newInPeriod});
 }
 series.sort((a,b)=>b.points.at(-1).date.localeCompare(a.points.at(-1).date)||a.name.localeCompare(b.name,'ru'));
 records.sort((a,b)=>Number(b.newInPeriod)-Number(a.newInPeriod)||b.date.localeCompare(a.date)||a.name.localeCompare(b.name,'ru'));
 return {first,today,count,sets,volume:Math.round(volume*100)/100,newRecords,series,records,activity:activity.map(b=>({...b,volume:Math.round(b.volume*100)/100}))};
}
function strengthProgressExercise(name){
 const e=typeof resolveExercise==='function'?resolveExercise(name):null;
 return e?{id:'catalog:'+e.id,name:e.name}:{id:'custom:'+name.trim().toLocaleLowerCase('ru'),name:name.trim()};
}
function strengthProgressDate(key){return key.slice(5).split('-').reverse().join('.')}
let strengthChartId=0;
function strengthProgressSvg(points,{unit='кг',label='Динамика максимального веса по дням',format=strengthProgressFmt}={}){
 const svgNode=(tag,attrs={})=>{
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);
  return n;
 };
 const low=Math.min(...points.map(p=>p.value)),high=Math.max(...points.map(p=>p.value));
 const padding=Math.max((high-low)*.15,high*.035,.5),yMin=Math.max(0,low-padding),yMax=high+padding;
 const start=Date.parse(points[0].date),end=Date.parse(points.at(-1).date);
 const coords=points.map(p=>[start===end?170:45+260*(Date.parse(p.date)-start)/(end-start),128-105*(p.value-yMin)/(yMax-yMin)]);
 const svg=svgNode('svg',{viewBox:'0 0 320 151',role:'img','aria-label':label+', от '+format(points[0].value)+' до '+format(points.at(-1).value)+' '+unit});
 for(let i=0;i<3;i++){
  const y=23+52.5*i,v=yMax-(yMax-yMin)*i/2;
  svg.append(svgNode('line',{x1:45,x2:305,y1:y,y2:y,stroke:'#3b3b3b','stroke-dasharray':'3 5'}));
  const label=svgNode('text',{x:40,y:y+4,'text-anchor':'end',fill:'#aaa','font-size':'9.5'});label.textContent=format(v);svg.append(label);
 }
 if(coords.length>1){
  const line=coords.map(c=>c.join(',')).join(' ');
  const id='sp-gradient-'+(++strengthChartId),defs=svgNode('defs'),gradient=svgNode('linearGradient',{id,x1:'0%',y1:'0%',x2:'0%',y2:'100%'});
  gradient.append(svgNode('stop',{offset:'0%','stop-color':'#ffd500','stop-opacity':'.25'}),svgNode('stop',{offset:'100%','stop-color':'#ffd500','stop-opacity':'0'}));defs.append(gradient);svg.append(defs);
  svg.append(svgNode('polygon',{points:coords[0][0]+',128 '+line+' '+coords.at(-1)[0]+',128',fill:'url(#'+id+')'}));
  svg.append(svgNode('polyline',{points:line,stroke:'#ffdb19','stroke-width':3,'stroke-linejoin':'round','stroke-linecap':'round',fill:'none'}));
 }
 coords.forEach(([cx,cy],i)=>{
  if(i===coords.length-1)svg.append(svgNode('circle',{cx,cy,r:7,fill:'#ffdb19','fill-opacity':'.22'}));
  const dot=svgNode('circle',{cx,cy,r:i===coords.length-1?4.5:coords.length>30?2:3,fill:'#ffdb19',stroke:'#1a1a1a','stroke-width':1});
  const title=svgNode('title');title.textContent=points[i].date+' · '+format(points[i].value)+' '+unit;dot.append(title);svg.append(dot);
 });
 return svg;
}
let strengthProgressBack='profile',strengthProgressGeneration=0;
function openStrengthProgress(back='profile'){
 strengthProgressBack=['journal','home'].includes(back)?back:'profile';selectTab('strength-progress');
}
function leaveStrengthProgress(){
 strengthProgressGeneration++;
 $('progress-content').replaceChildren();$('progress-status').textContent='';
}
function renderStrengthProgress(root,sessions,{local=false,coachView=false,today=dayKey(Date.now())}={}){
 const filters=el('div',undefined,'sp-filters'),range=el('p',undefined,'sp-range'),metrics=el('div',undefined,'sp-metrics');
 const chart=el('article',undefined,'sp-card sp-chart'),activity=el('article',undefined,'sp-card sp-activity'),records=el('article',undefined,'sp-card sp-records'),note=el('p',local?'Только сохранённые на этом устройстве тренировки (до 30 записей).':'По сохранённому дневнику (до 60 тренировок). Год может быть неполным.','sp-note');
 let period=30,selected=null,model,showAll=false,view='strength';
 const metric=(title,value,unit='')=>{
  const item=el('div',undefined,'sp-metric'),number=el('strong',value);
  if(unit)number.append(el('small',unit));item.append(el('span',title),number);return item;
 };
 const paintChart=()=>{
  chart.replaceChildren(el('h2','Динамика силы'));
  if(!model.series.length){
   chart.append(el('p',coachView?'За этот период у клиента нет записей с отягощением. Выбери другой период.':'За этот период нет записей с отягощением. Выбери другой период или сохрани тренировку.','sp-empty'));return;
  }
  const pick=el('select');pick.setAttribute('aria-label','Упражнение');
  if(!model.series.some(x=>x.id===selected))selected=model.series[0].id;
  for(const x of model.series){const o=el('option',x.name);o.value=x.id;pick.append(o)}
  pick.value=selected;chart.append(pick);
  const content=el('div',undefined,'sp-plot');chart.append(content);
  const draw=()=>{
   const x=model.series.find(s=>s.id===pick.value)||model.series[0],points=x.points,last=points.at(-1),delta=Math.round((last.value-points[0].value)*100)/100;
   selected=x.id;
   const top=el('div',undefined,'sp-chart-top'),current=el('div',undefined,'sp-current');
   current.append(el('small','Последний лучший вес'),el('strong',strengthProgressFmt(last.value)+' кг'));
   top.append(current);
   if(points.length>1)top.append(el('span',(delta>0?'+':'')+strengthProgressFmt(delta)+' кг',delta>0?'sp-change up':delta<0?'sp-change down':'sp-change'));
   content.replaceChildren(top,strengthProgressSvg(points));
   const dates=el('div',undefined,'sp-axis');dates.append(el('span',strengthProgressDate(points[0].date)),el('span',points.length>1?strengthProgressDate(last.date):'Одна запись'));
   content.append(dates);
   if(points.length>1)content.append(el('small','Изменение с первой записи за выбранный период.','sp-note'));
   const best=points.reduce((a,b)=>b.value>a.value?b:a);
   const peak=el('div',undefined,'sp-best');
   peak.append(el('span','Максимум за период'),el('strong',strengthProgressFmt(best.value)+' кг'));content.append(peak);
   const history=el('details',undefined,'sp-history');history.append(el('summary','Записи по упражнению · '+points.length));
   for(const p of [...points].reverse()) {const row=el('div',undefined,'sp-history-row');row.append(el('span',p.date.split('-').reverse().join('.')),el('b',strengthProgressFmt(p.value)+' кг'));history.append(row)}
   content.append(history);
  };
  pick.addEventListener('change',draw);draw();
 };
 const paintActivity=()=>{
  activity.replaceChildren(el('h2','Тренировочный объём'));
  if(!model.count){activity.append(el('p','За этот период нет сохранённых тренировок.','sp-empty'));return}
  const buckets=model.activity,maximum=Math.max(0,...buckets.map(b=>b.volume));
  const graph=el('div',undefined,'sp-volume-bars'),detail=el('div',undefined,'sp-volume-detail'),labels=el('div',undefined,'sp-volume-axis');
  const buttons=[];
  const volumeText=v=>strengthProgressFmt(v)+' кг';
  const select=index=>{
   const b=buckets[index];
   buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
   const periodLabel=b.first===b.last?strengthProgressDate(b.first):strengthProgressDate(b.first)+' — '+strengthProgressDate(b.last);
   detail.replaceChildren(el('span',periodLabel+' · '+b.count+' трен. · '+b.sets+' подх.'),el('strong',volumeText(b.volume)));
  };
  buckets.forEach((b,i)=>{
   const bar=jbutton('',()=>select(i),'sp-volume-track');
   bar.setAttribute('aria-label',b.first+' — '+b.last+': '+volumeText(b.volume)+', тренировок '+b.count);
   const fill=el('span',undefined,'sp-volume-fill');
   fill.setAttribute('style','height:'+(maximum?b.volume/maximum*100:0)+'%');
   if(!b.volume)bar.setAttribute('data-empty','true');
   bar.append(fill);buttons.push(bar);graph.append(bar);
  });
  labels.append(el('span',strengthProgressDate(buckets[0].first)),el('span',strengthProgressDate(buckets.at(-1).last)));
  activity.append(detail,graph,labels,el('small',maximum?'Нажми на столбец, чтобы посмотреть объём.':'Сохранены тренировки без внешнего отягощения.','sp-note'));
  const last=buckets.findLastIndex(b=>b.count>0);select(last<0?buckets.length-1:last);
 };
 const paintRecords=()=>{
  records.replaceChildren(el('h2','Личные рекорды'),el('p','Лучшие веса за всю доступную историю. Новый рекорд — улучшение прежнего максимума.','sp-note'));
  if(!model.records.length){records.append(el('p','Пока нет записей с отягощением.','sp-empty'));return;}
  const list=el('div',undefined,'sp-record-list');
  for(const r of model.records.slice(0,showAll?undefined:5)){
   const row=el('div',undefined,'sp-record-row'),icon=el('span',r.newInPeriod?'★':'◇','sp-record-icon'+(r.newInPeriod?' sp-record-new':'')),meta=el('div',undefined,'sp-record-meta');
   icon.setAttribute('aria-hidden','true');meta.append(el('strong',r.name),el('small',r.date.split('-').reverse().join('.')+(r.newInPeriod?' · Новый рекорд':'')));
   row.append(icon,meta,el('b',strengthProgressFmt(r.value)+' кг'));list.append(row);
  }
  records.append(list);
  if(model.records.length>5)records.append(jbutton(showAll?'Свернуть':'Все рекорды · '+model.records.length,()=>{showAll=!showAll;paintRecords()},'sp-more'));
 };
 const paint=()=>{
  model=strengthProgressModel(sessions,today,period,strengthProgressExercise);
  for(const b of filters.children){const active=Number(b.dataset.days)===period;b.setAttribute('aria-pressed',String(active));b.classList.toggle('active',active)}
  range.textContent=model.first.split('-').reverse().join('.')+' — '+model.today.split('-').reverse().join('.');
  const vol=model.volume>=1000?[strengthProgressFmt(model.volume/1000),' т']:[strengthProgressFmt(model.volume),' кг'];
  metrics.replaceChildren(metric('Тренировки',String(model.count)),metric('Объём',...vol),metric('Подходы',String(model.sets)),metric('Новые рекорды',String(model.newRecords)));
  paintChart();paintActivity();paintRecords();
 };
 for(const [days,label] of (coachView?[[7,'Неделя'],[30,'Месяц'],[90,'3 месяца']]:strengthPeriods)){const b=jbutton(label,()=>{period=days;paint()},'sp-filter');b.dataset.days=String(days);filters.append(b)}
 const sections=el('div',undefined,'sp-sections'),load=el('div',undefined,'sp-load-section'),awards=el('div',undefined,'sp-awards-section');
 const hasMap=typeof muscleLoadView==='function',hasAwards=!coachView&&typeof trainingAchievementsView==='function';
 const choices=[['strength','Сила'],['volume','Объём'],...(hasMap?[['load','Мышцы']]:[]),...(hasAwards?[['awards','Награды']]:[])];
 const buttons=new Map();
 function showView(next){
  view=next;
  for(const [key,b] of buttons){b.setAttribute('aria-pressed',String(key===view));b.classList.toggle('active',key===view)}
  const isPeriod=view==='strength'||view==='volume';
  filters.hidden=range.hidden=metrics.hidden=!isPeriod;
  chart.hidden=records.hidden=view!=='strength';
  activity.hidden=view!=='volume';
  note.hidden=!isPeriod;
  load.hidden=view!=='load';awards.hidden=view!=='awards';
  if(view==='load'&&!load.children.length&&hasMap)load.append(muscleLoadView(sessions,today));
  if(view==='awards'&&!awards.children.length&&hasAwards)awards.append(trainingAchievementsView(sessions,today,local));
 }
 for(const [id,label] of choices){const b=jbutton(label,()=>showView(id),'sp-section');buttons.set(id,b);sections.append(b)}
 root.replaceChildren(sections,filters,range,metrics,chart,records,activity,note,load,awards);paint();showView(view);
}
async function loadStrengthProgress(){
 const generation=++strengthProgressGeneration,root=$('progress-content'),state=$('progress-status');
 root.replaceChildren();state.textContent='Загружаем дневник…';
 const session=tg?.initData,current=()=>generation===strengthProgressGeneration&&tab==='strength-progress'&&tg?.initData===session;
 try{
  if(data?.limited){
   const sessions=data.draftKey?deviceSessions(data.draftKey):[];
   if(current()){state.textContent='';renderStrengthProgress(root,sessions,{local:true})}
   return;
  }
  if(!tg?.initData)throw Error('Открой приложение из Telegram.');
  const r=await appFetch('/api/miniapp',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'journal_history',initData:session})});
  const out=await r.json();
  if(!r.ok||!Array.isArray(out.journal?.sessions))throw Error(out.error||'Не удалось загрузить дневник.');
  if(current()){state.textContent='';renderStrengthProgress(root,out.journal.sessions)}
 }catch(e){
  if(!current())return;state.textContent=e.message||'Не удалось загрузить дневник.';
  root.append(jbutton('Повторить',loadStrengthProgress,'secondary'));
 }
}
$('strength-trends').addEventListener('click',()=>openStrengthProgress('profile'));
$('progress-back').addEventListener('click',()=>selectTab(strengthProgressBack));
