'use strict';
// Private, read-only calculations from the already loaded saved strength diary.
const insightDay=86400000;
const insightDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const insightSets=e=>Array.isArray(e?.sets)?e.sets.filter(s=>Number.isFinite(s?.weight)&&s.weight>=0&&Number.isInteger(s.reps)&&s.reps>0):[];
function insightSessions(sessions,today){
 const seen=new Set();
 return sessions.filter(s=>{
  if(!insightDate(s?.date)||s.date>today||!Array.isArray(s.exercises)||!s.exercises.some(e=>insightSets(e).length))return false;
  if(s.id){if(seen.has(s.id))return false;seen.add(s.id)}
  return true;
 });
}
function trainingAchievementModel(sessions,today,local=false){
 const rows=insightSessions(sessions,today),weeks=new Set(),peaks=new Map();
 for(const s of rows){
  const at=Date.parse(s.date),day=new Date(at).getUTCDay();
  weeks.add(at-((day+6)%7)*insightDay);
  for(const e of s.exercises){
   if(typeof e.name!=='string'||!e.name.trim())continue;
   const weight=Math.max(0,...insightSets(e).map(s=>s.weight));if(!weight)continue;
   const id=typeof strengthProgressExercise==='function'?strengthProgressExercise(e.name).id:e.name.trim().toLocaleLowerCase('ru');
   if(!peaks.has(id))peaks.set(id,new Map());
   const dates=peaks.get(id);dates.set(s.date,Math.max(dates.get(s.date)||0,weight));
  }
 }
 let run=0,best=0,previous=null;
 for(const week of [...weeks].sort((a,b)=>a-b)){run=previous!==null&&week-previous===7*insightDay?run+1:1;best=Math.max(best,run);previous=week}
 let improved=0;
 for(const dates of peaks.values()){
  let max=0,record=false;
  for(const [,weight] of [...dates].sort(([a],[b])=>a.localeCompare(b))){if(max>0&&weight>max)record=true;max=Math.max(max,weight)}
  if(record)improved++;
 }
 const milestones=[10,25,50].filter(n=>!local||n<=30).map(n=>({id:'sessions-'+n,mark:String(n),label:n+' тренировок',value:rows.length,target:n}));
 return [...milestones,{id:'record',mark:'★',label:'Личный рекорд',value:improved,target:1},{id:'regular',mark:'4',label:'Четыре недели подряд',value:best,target:4}].map(b=>({...b,earned:b.value>=b.target}));
}
function newlyEarnedTrainingBadges(before,after,today,local=false){
 const old=new Set(trainingAchievementModel(before,today,local).filter(b=>b.earned).map(b=>b.id));
 return trainingAchievementModel(after,today,local).filter(b=>b.earned&&!old.has(b.id)).map(({mark,label})=>({mark,label}));
}
function trainingAchievementsView(sessions,today,local=false){
 const board=el('article',undefined,'sp-card ti-achievements'),items=trainingAchievementModel(sessions,today,local),grid=el('div',undefined,'ti-badge-grid');
 board.append(el('h2','Достижения'),el('p',items.filter(b=>b.earned).length+' из '+items.length+' открыто','sp-note'));
 for(const b of items){
  const tile=el('div',undefined,'ti-badge'+(b.earned?' earned':'')),medal=el('span',b.mark,'ti-medal');
  medal.setAttribute('aria-hidden','true');
  const progress=el('progress');progress.max=b.target;progress.value=Math.min(b.value,b.target);progress.setAttribute('aria-label',b.label+': '+Math.min(b.value,b.target)+' из '+b.target);
  tile.append(medal,el('strong',b.label),el('small',b.earned?'Открыто':Math.min(b.value,b.target)+' / '+b.target),progress);grid.append(tile);
 }
 board.append(grid,el('p',local?'По истории на устройстве (до 30 записей). Награда за 50 доступна в синхронизированном дневнике.':'По доступной истории (до 60 тренировок). При удалении записей награды пересчитываются. Регулярность — хотя бы одна запись в каждую из 4 недель.','sp-note'));
 return board;
}
// Targets follow the exercise catalog, not a physiological assessment. A set can
// count in more than one region only when explicit catalog groups say so.
const muscleRegions=[
 ['chest','Грудь'],['back','Спина'],['shoulders','Плечи'],['biceps','Бицепс'],['triceps','Трицепс'],['forearms','Предплечья'],['core','Корпус'],['quads','Передняя часть бедра'],['hamstrings','Задняя часть бедра'],['glutes','Ягодицы'],['adductors','Приводящие'],['calves','Икры']
];
function muscleTargets(entry){
 if(!entry||entry.group==='hyrox')return [];
 const normalize=g=>({lats:'back',midback:'back',traps:'back',lowerback:'back',abs:'core',obliques:'core'}[g]||g);
 const allowed=new Set(muscleRegions.map(([id])=>id));
 return [...new Set([entry.group,...(entry.groups||[])].map(normalize).filter(g=>allowed.has(g)))];
}
function muscleLoadModel(sessions,today,resolve=typeof resolveExercise==='function'?resolveExercise:()=>null){
 const first=new Date(Date.parse(today)-6*insightDay).toISOString().slice(0,10);
 const groups=muscleRegions.map(([id,name])=>({id,name,sets:0,exercises:new Map()})),lookup=new Map(groups.map(g=>[g.id,g]));
 let unknown=0,sets=0;
 for(const s of insightSessions(sessions,today)){
  if(s.date<first)continue;
  for(const e of s.exercises){
   if(typeof e.name!=='string')continue;
   const count=insightSets(e).length;if(!count)continue;sets+=count;
   const entry=resolve(e.name),targets=muscleTargets(entry);
   if(!targets.length){unknown+=count;continue}
   for(const id of targets){const g=lookup.get(id),name=entry.name||e.name;g.sets+=count;g.exercises.set(name,(g.exercises.get(name)||0)+count)}
  }
 }
 return {first,today,sets,unknown,groups:groups.map(g=>({...g,exercises:[...g.exercises].map(([name,sets])=>({name,sets})).sort((a,b)=>b.sets-a.sets||a.name.localeCompare(b.name,'ru'))}))};
}
// Gold overlays on the existing front/back illustration (never change the
// original exercise artwork). Paths are the same coordinate system as the technique sheets.
const musclePaths={
 chest:[[622,'M189 304 Q222 272 232 241 Q243 222 288 237 Q311 242 308 271 L308 322 Q308 344 267 349 Q213 362 189 304Z']],
 shoulders:[[622,'M137 334 Q110 246 189 224 Q212 218 236 231 Q215 294 137 334Z'],[1877,'M759 322 Q742 242 805 223 Q827 215 850 234 Q869 266 814 289 Q781 301 759 322Z']],
 biceps:[[622,'M187 309 Q207 362 143 433 Q121 454 133 373 Q141 332 187 309Z']],
 triceps:[[1877,'M739 410 Q726 326 809 296 Q792 356 771 368 Q750 376 739 410Z M814 300 Q827 400 774 434 L780 366 Q801 343 814 300Z']],
 forearms:[[622,'M120 420 Q65 448 60 581 L86 592 Q121 505 120 420Z']],
 back:[[1877,'M934 176 Q900 213 837 229 Q889 246 934 375Z M934 375 Q896 428 910 520 L934 551Z M819 337 Q850 356 905 326 L929 386 Q899 456 908 518 L891 503 Q892 463 846 421 Q820 392 819 337Z M836 282 Q861 257 857 239 Q889 238 905 319 Q859 334 836 282Z M876 238 Q919 223 936 184 L935 379 Q893 310 899 279Z']],
 core:[[622,'M215 349 L247 359 L258 443 L285 573 Q270 536 218 509Z M257 357 L308 342 L308 592 Q257 558 257 357Z']],
 quads:[[622,'M195 600 L216 532 Q240 565 205 645 L207 810 Q160 743 195 600Z M238 551 Q284 685 234 766 Q191 676 238 551Z M266 646 Q304 734 259 827 Q223 846 253 723Z']],
 hamstrings:[[1877,'M839 649 Q811 700 824 858 L874 772  L876 657Z M880 657 Q882 750 880 873 Q936 735 897 654Z']],
 glutes:[[1877,'M832 583 Q848 515 897 519 Q938 537 936 590 Q944 645 872 652 Q820 656 832 583Z M831 568 Q829 475 891 513 Q852 516 831 568Z']],
 adductors:[[622,'M259 568 L302 604 L278 740 Q271 657 259 568Z']],
 calves:[[1877,'M838 867 Q761 991 818 1018 Q851 1010 838 867 Z M845 870 Q916 927 875 1016 Q845 1024 845 870Z']]
};
function muscleLoadView(sessions,today){
 const model=muscleLoadModel(sessions,today),card=el('article',undefined,'sp-card ti-muscle-card');
 card.append(el('h2','Карта мышечной нагрузки'),el('p','Последние 7 дней · '+model.first.split('-').reverse().join('.')+' — '+today.split('-').reverse().join('.'),'sp-note'));
 const visual=el('div',undefined,'ti-anatomy'),grid=el('div',undefined,'ti-muscle-grid'),detail=el('div',undefined,'ti-muscle-detail');
 const top=Math.max(1,...model.groups.map(g=>g.sets));let selected=null;
 const color=g=>g.sets?'#ffdb19':'#656568';
 const opacity=g=>g.sets ? .35+.65*g.sets/top : 0;
 const buttons=[];
 function draw(){
  // Only static known paths and numbers are interpolated into the SVG.
  const overlays=model.groups.filter(g=>g.sets>0).map(g=>'<g fill="'+color(g)+'" opacity="'+(selected&&selected!==g.id ? .12 : opacity(g))+'">'+musclePaths[g.id].map(([axis,d])=>'<path d="'+d+'"/><path transform="translate('+axis+' 0) scale(-1 1)" d="'+d+'"/>').join('')+'</g>').join('');
  visual.innerHTML='<svg viewBox="0 0 1254 1254" role="img" aria-label="Передняя и задняя проекции, подсвечены записанные группы мышц"><image href="'+(typeof gsUI!=='undefined'?gsUI.imageUrl(7):'/app/images/motion-7.webp')+'" width="1254" height="1254" class="ti-anatomy-base"/>'+overlays+'</svg>';
  buttons.forEach(([b,id])=>b.setAttribute('aria-pressed',String(id===selected)));
  const g=model.groups.find(x=>x.id===selected);
  if(!g){detail.replaceChildren(el('p',model.sets?'Нажми на группу, чтобы увидеть упражнения.':'Нет сохранённых силовых тренировок за 7 дней.','sp-note'));return}
  detail.replaceChildren(el('strong',g.name+' · '+g.sets+' подх.'));
  if(!g.sets)detail.append(el('p','Нет записанных подходов по основной группе.','sp-note'));
  for(const e of g.exercises)detail.append(el('p',e.name+' · '+e.sets+' подх.','sp-note'));
 }
 for(const g of model.groups){
  const b=jbutton('',()=>{selected=selected===g.id?null:g.id;draw()},'ti-muscle-button'),dot=el('span',undefined,'ti-muscle-dot');
  dot.setAttribute('style','background:'+color(g)+';opacity:'+(g.sets?opacity(g):.55));dot.setAttribute('aria-hidden','true');
  b.append(dot,el('span',g.name),el('strong',String(g.sets)));grid.append(b);buttons.push([b,g.id]);
 }
 const legend=el('div',undefined,'ti-map-legend');legend.append(el('span','Нет записей'),el('span','Больше подходов'));
 card.append(visual,legend,grid,detail);
 if(model.unknown)card.append(el('p','Без классификации: '+model.unknown+' подх. (свои упражнения, HYROX или без точной группы).','sp-note'));
 card.append(el('p','По основным группам каталога; один подход может относиться к нескольким группам. Не учитывает косвенную нагрузку, бег и восстановление.','sp-note'));
 draw();return card;
}
