'use strict';
const raceSequence=['SkiErg','Толкание саней','Тяга саней','Бёрпи с прыжком в длину','RowErg','Фермерская прогулка','Выпады с сэндбэгом','Wall Balls'].flatMap((name,i)=>['Бег '+(i+1)+' км',name]);
let liveRace=null,raceTick=null;
function clearHyroxLive(){liveRace=null;clearInterval(raceTick);raceTick=null;$('hy-live').replaceChildren()}
function renderHyroxLive(){
 const root=$('hy-live');root.replaceChildren();clearInterval(raceTick);raceTick=null;
 if(!hyData?.member)return;
 const race=el('div',undefined,'panel'),d=jfield('Дата соревнования','date',hyData.raceDate||'',{required:false,min:dayKey(Date.now()),max:dayKey(Date.now()+365*dayms)});
 race.append(el('h2','До соревнования'),el('p',hyData.raceDate?Math.max(0,Math.round((Date.parse(hyData.raceDate)-Date.parse(dayKey(Date.now())))/dayms))+' дней · '+hyData.raceDate:'Выбери дату соревнования.'),d.wrap,jbutton('Сохранить дату',()=>hyRequest('hyrox_race_date',{confirm:true,date:d.input.value||null}),'secondary'));root.append(race);
 const p=el('div',undefined,'panel hy-form');p.append(el('h2','Таймер симуляции'),el('p','Записывай время 8 беговых отрезков и 8 станций. Выбирай подходящую нагрузку.'));root.append(p);
 if(!liveRace){p.append(jbutton('Начать симуляцию',()=>{if(hyBusy)return;liveRace={nonce:hyNewNonce(),date:dayKey(Date.now()),splits:[],started:performance.now(),last:performance.now()};renderHyroxLive()},'primary'));return}
 const r=liveRace,complete=r.splits.length===raceSequence.length,clock=el('strong','00:00','live-clock');p.append(clock,el('h3',complete?'Все этапы записаны':raceSequence[r.splits.length]));
 const show=()=>{const sec=complete?r.splits.reduce((a,b)=>a+b.amount,0):Math.floor((performance.now()-r.last)/1000);clock.textContent=hyTime(sec)};
 show();if(!complete)raceTick=setInterval(show,250);
 for(const split of r.splits)p.append(el('p',split.name+' · '+hyTime(split.amount)));
 if(!complete)p.append(jbutton('Завершить этап →',()=>{const now=performance.now(),sec=Math.max(1,Math.round((now-r.last)/1000));if(sec>21600){hyStatus('Время этапа превышено.');return}r.splits.push({name:raceSequence[r.splits.length],unit:'seconds',amount:sec,rounds:1,load:null});r.last=now;renderHyroxLive()},'primary'));
 else{
  const total=r.splits.reduce((a,b)=>a+b.amount,0),old=hyData.results?.filter(x=>x.simulation).at(-1);
  if(old)p.append(el('p','Предыдущая симуляция: '+hyTime(old.seconds)+'. Время сейчас: '+hyTime(total)));
  const consent=el('input');consent.type='checkbox';const label=el('label',undefined,'check');label.append(consent,document.createTextNode('Согласен сохранить личные результаты.'));p.append(label,jbutton('Сохранить симуляцию',async()=>{if(!consent.checked||hyBusy){hyStatus('Подтверди сохранение.');return}if(await hyRequest('hyrox_custom_save',{nonce:r.nonce,title:'Симуляция HYROX',date:r.date,seconds:total,completion:'complete',blocks:r.splits,simulation:true,confirm:true})){liveRace=null;renderHyroxLive()}},'primary'));
 }
 p.append(jbutton('Отменить симуляцию',()=>hyConfirm('Отменить текущую симуляцию без сохранения?',()=>{liveRace=null;renderHyroxLive()}),'secondary'));
}
