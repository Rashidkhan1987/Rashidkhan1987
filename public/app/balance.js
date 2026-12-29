'use strict';
const clubDate=(key,n)=>new Date(Date.parse(key)+n*86400000).toISOString().slice(0,10);
function balancedDay(key,source=data,runner=runnerProfile,replacing=false){
 const a=source?.activity||{},race=a.raceDate,assigned=source?.runWorkouts?.find(w=>w.date===key);
 const left=race?(Date.parse(race)-Date.parse(key))/86400000:Infinity;
 const manual=(a.planned||[]).filter(x=>x.date===key);
 const done=[a.strength?.includes(key)&&'Силовые',a.hyrox?.includes(key)&&'HYROX',a.visits?.includes(key)&&'Тренер',(assigned?.result||runner?.logs.some(x=>x.date===key))&&'Бег',...manual.filter(x=>x.done).map(x=>x.kind)].filter(Boolean);
 if(done.length)return {kind:'done',label:'Готово · '+[...new Set(done)].join(', ')};
 if(source?.slots?.some(s=>s.mine&&dayKey(s.at)===key))return {kind:'coach',label:'Запись к тренеру'};
 if(left===0)return {kind:'race',label:'Старт HYROX'};
 if(assigned)return assigned.type==='rest'?{kind:'recover',label:'Отдых · тренер'}:{kind:'run',label:'Бег · тренер',hard:['interval','tempo','long'].includes(assigned.type)};
 if(left>=-1&&left<=2)return {kind:'recover',label:'Отдых рядом со стартом'};
 if(manual.length)return {kind:'manual',label:manual.map(x=>x.kind).join(' + ')+' · свой план'};
 if(left>2&&left<=7)return {kind:'recover',label:'Подводка · лёгкое движение'};
 if(!replacing&&a.aiDates?.includes(key))return {kind:'ai',label:'Силовые по плану ИИ'};
 const run=runner&&runningSession(runner,key);
 const hardRun=run?.km&&(run.long||run.title.startsWith('Интервалы'));
 const raceDays=runner?.days===4?[3]:[3,6];
 if(left>7&&Number.isFinite(left)&&raceDays.includes(left%7)&&(!hardRun||runner?.days===4))return {kind:'hyrox',label:'HYROX · '+racePhase(left)};
 if(run?.km)return {kind:'run',label:run.title,hard:hardRun};
 return {kind:'free',label:'Восстановление'};
}
function clubWeek(key,n,source=data,runner=runnerProfile){
 const week=Array.from({length:7},(_,i)=>balancedDay(clubDate(key,i),source,runner,true));
 const picks=[];
 const free=week.filter(x=>x.kind==='free').length;
 const limit=Math.min(n,Math.max(0,free-1));
 for(const spacing of [2,1]){
  for(let i=0;i<7&&picks.length<limit;i++){
   if(week[i].kind!=='free'||picks.some(j=>Math.abs(i-j)<spacing))continue;
   if(spacing===2&&[week[i-1],week[i+1]].some(x=>x?.hard||x?.kind==='hyrox'))continue;
   picks.push(i);week[i]={kind:'strength',label:'Силовые · ИИ'};
  }
 }
 return {week,picks:picks.sort((a,b)=>a-b)};
}
function balanceControls(form,days,goal,level){
 const key=dayKey(Date.now()),panel=el('div',undefined,'club-week'),list=el('div');
 const share=consentField('Применить расписание. Передать ИИ типы занятий на 7 дней и сводку за 7 дней по бегу, HYROX, силовым и числу записей питания за сегодня. Без фото и названий блюд.');
 share.input.required=false;
 const note=el('small','','muted'),memoryNote=el('small','','muted');
 const sync=jbutton('Подставить цель из памяти ИИ',async()=>{
  sync.disabled=true;
  try{
   const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'sport_memory',op:'view'})});
   if(!r.ok)throw Error();
   const {memory}=await r.json(),attrs=memory?.attrs;
   if(!memory?.enabled||!attrs?.goal){memoryNote.textContent='Заполни цель в профиле в разделе «Память ИИ».';return}
   goal.value=attrs.goal;
   const experience={'новичок':'beginner','средний':'intermediate','продвинутый':'advanced'}[attrs.experience];
   if(experience)level.value=experience;
   memoryNote.textContent='Проверь цель и опыт перед отправкой.';
  }catch{memoryNote.textContent='Память недоступна. Введи цель вручную.'}finally{sync.disabled=false}
 },'text-button');
 const preview=()=>{
  const n=Number(days.value),{week,picks}=clubWeek(key,n);
  list.replaceChildren();
  week.forEach((slot,i)=>{
   const line=el('div',undefined,'club-line');
   line.append(el('small',date(Date.parse(clubDate(key,i)+'T12:00:00+11:00'),{weekday:'short',day:'numeric'})),el('span',slot.label,slot.kind==='strength'?'accent':''));
   list.append(line);
  });
  note.textContent=picks.length<n?'Свободно силовых дней с учётом отдыха — '+picks.length+'. Уменьши число занятий для согласованного плана.':'Один день оставлен для отдыха. Применить расписание можно галочкой ниже.';
  return {week,picks};
 };
 days.addEventListener('change',preview);preview();
 share.input.addEventListener('change',()=>{
  if(!share.input.checked)return;
  const {picks}=preview();
  if(picks.length&&picks.length<Number(days.value)){
   days.value=String(picks.length);preview();note.textContent='С учётом отдыха оставлено силовых дней — '+picks.length+'.';
  }
 });
 panel.append(el('h3','Ближайшие 7 дней · Сахалин'),list,note,share.wrap);
 const food=data?.food;
 if(food?.date===key){
  const hint=food.missing?'Итоги питания неполные':food.count?'Питание сегодня · '+foodRange(food.kcal)+' ккал':'Пока нет записей питания';
  panel.append(el('small',hint,'muted'));
 }
 form.append(sync,memoryNote,panel);
 return ()=>{
  if(!share.input.checked)return {};
  if(key!==dayKey(Date.now()))return {error:'День сменился. Открой тренера заново.'};
  const {week,picks}=preview();
  if(picks.length!==Number(days.value))return {error:'Не хватает свободных дней. Уменьши число силовых или измени расписание.'};
  const recent=d=>d>=clubDate(key,-6)&&d<=key;
  const logs=(runnerProfile?.logs||[]).filter(x=>recent(x.date));
  return {useBalance:true,balance:{start:key,slots:week.map(x=>x.kind),runKm:Math.round(logs.reduce((s,x)=>s+x.km,0)*10)/10,runs:logs.length,hyrox:(data.activity?.hyrox||[]).filter(recent).length,meals:data.food?.date===key?data.food.count:null}};
 };
}
function updateClubRun(){
 if(!data||runIndex>=0)return;
 refreshRun();
}
function syncClubRace(h){
 if(!data?.activity||!h)return;
 data.activity.raceDate=h.raceDate||null;
 data.activity.hyrox=[...new Set((h.results||[]).map(x=>x.date))];
 updateClubRun();
}
function syncClubStrength(j){
 if(!data?.activity||!j)return;
 data.activity.strength=[...new Set(j.sessions.map(x=>x.date))];
 data.activity.aiDates=j.aiPlan?.dates||[];
 updateClubRun();
}
updateClubRun();
