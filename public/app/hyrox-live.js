'use strict';
function clearHyroxLive(){$('hy-live').replaceChildren()}
function renderHyroxLive(){
 const root=$('hy-live');root.replaceChildren();
 if(!hyData?.member)return;
 const race=el('div',undefined,'panel'),d=jfield('Дата соревнования','date',hyData.raceDate||'',{required:false,min:dayKey(Date.now()),max:dayKey(Date.now()+365*dayms)});
 race.append(el('h2','До соревнования'),el('p',hyData.raceDate?Math.max(0,Math.round((Date.parse(hyData.raceDate)-Date.parse(dayKey(Date.now())))/dayms))+' дней · '+hyData.raceDate:'Выбери дату соревнования.'),d.wrap,jbutton('Сохранить дату',()=>hyRequest('hyrox_race_date',{confirm:true,date:d.input.value||null}),'secondary'));root.append(race);
}
