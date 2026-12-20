'use strict';
// Each link was checked against the named publisher's exercise/video page.
const exerciseGroups={legs:'Ноги и ягодицы',chest:'Грудь',back:'Спина',shoulders:'Плечи',arms:'Руки',core:'Корпус',hyrox:'HYROX'};
const yt=id=>'https://www.youtube.com/watch?v='+id;
const exerciseCatalog=[
 ['squat','Присед со штангой','legs','Штанга','Квадрицепсы, ягодицы','back squat приседания','CrossFit',yt('ultWZbUMPL8'),'Стопы устойчивы, колени направлены вслед за носками. Сохраняй контролируемую глубину и не спеши при подъёме.',true],
 ['deadlift','Становая тяга','back','Штанга','Спина, ягодицы, задняя поверхность бедра','deadlift становая','CrossFit',yt('op9kVnSso6Q'),'Держи гриф рядом с ногами и начинай подъём за счёт разгибания ног и таза. Не переразгибай поясницу вверху.',true],
 ['rdl','Румынская тяга','legs','Штанга','Задняя поверхность бедра, ягодицы','rdl romanian deadlift','NASM',yt('xgusDooVfKU'),'Слегка согни колени, отводи таз назад и веди гриф близко к ногам. Остановись, пока можешь удерживать спину стабильно.',true],
 ['rdl-db','Румынская тяга с гантелями','legs','Гантели','Задняя поверхность бедра, ягодицы','dumbbell romanian deadlift','NASM',yt('aa57T45iFSE'),'Сохраняй небольшой сгиб коленей. Опускай гантели вдоль ног движением таза назад.',true],
 ['legpress','Жим ногами сидя','legs','Тренажёр','Квадрицепсы, ягодицы','leg press','PureGym',yt('qCR9bN3G1t4'),'Прижимай таз и спину к опоре. Выбери амплитуду, в которой таз не отрывается от сиденья.',true],
 ['hipthrust','Ягодичный мост с опорой','legs','Скамья, вес тела','Ягодицы','hip thrust мостик','PureGym',yt('7XuNzi5rcj4'),'Опирайся верхней частью спины на устойчивую скамью. Поднимай таз без избыточного прогиба в пояснице.',true],
 ['lunge','Выпады в ходьбе','legs','Вес тела','Квадрицепсы, ягодицы','walking lunges','CrossFit','https://www.crossfit.com/essentials/the-walking-lunge','Делай устойчивый шаг и мягко опускай заднее колено. Сохраняй баланс, прежде чем делать следующий шаг.',true],
 ['bench','Жим штанги лёжа','chest','Штанга, скамья','Грудные, трицепсы','bench press жим лежа','PureGym',yt('CjHIKDQ4RQo'),'Плотно поставь стопы, удерживай лопатки на скамье. При работе со штангой используй страховку или страхующего партнёра.',true],
 ['pushup','Отжимания от пола','chest','Вес тела','Грудные, трицепсы, корпус','push up pushup','NASM',yt('WDIpL0pjun0'),'Сохраняй прямую линию от головы до таза, опускайся подконтрольно. Для упрощения используй возвышение под ладонями.',true],
 ['pullup','Подтягивания','back','Турник','Широчайшие, бицепсы','pull up pullup','PureGym','https://www.puregym.com/exercises/back/pull-up/pull-ups/','Без раскачки веди локти вниз и плавно возвращайся. Если сложно, начни с тренажёра с противовесом.',true],
 ['lat','Тяга верхнего блока','back','Блочный тренажёр','Широчайшие, бицепсы','lat pulldown вертикальная тяга','PureGym',yt('JGeRYIZdojU'),'Установи упоры для бёдер и тяни рукоять к верхней части груди. Не запрокидывай корпус и не тяни за голову.',true],
 ['row','Горизонтальная тяга сидя','back','Тренажёр','Мышцы спины, бицепсы','seated row тяга блока','NASM',yt('0R9ZQd3aM6s'),'Удерживай устойчивый корпус, направляй локти назад. Возвращай руки без рывка и не поднимай плечи к ушам.',true],
 ['shoulder','Жим гантелей над головой','shoulders','Гантели','Дельты, трицепсы','dumbbell shoulder press армейский жим','BarBend','https://barbend.com/dumbbell-shoulder-press/','Держи корпус устойчивым и не прогибай поясницу. Опускай гантели в комфортной для плеч амплитуде.',true],
 ['lateral','Разведения гантелей в стороны','shoulders','Гантели','Средние дельты','lateral raise махи','PureGym',yt('z-kOn7flIZg'),'Слегка согни локти и поднимай руки без маха корпусом. Выбирай вес, который позволяет контролировать опускание.',true],
 ['curl','Сгибание рук с гантелями','arms','Гантели','Бицепсы','bicep curl бицепс','PureGym',yt('MtXdEcW3Eog'),'Держи локти близко к туловищу. Сгибай руки и возвращай гантели без раскачки.',true],
 ['triceps','Разгибание рук на блоке','arms','Блочный тренажёр','Трицепсы','tricep pushdown трицепс','PureGym',yt('LXkCrxn3caQ'),'Сохраняй плечи неподвижными, разгибай локти. Не компенсируй движение наклоном корпуса.',true],
 ['plank','Планка','core','Вес тела','Мышцы корпуса','plank пресс','NASM',yt('mwlp75MS6Rg'),'Локти под плечами, корпус устойчив. Дыши спокойно; завершай подход, когда перестаёшь удерживать положение.',false],
 ['ski','SkiErg','hyrox','Лыжный эргометр','Корпус, спина, руки','лыжи скиерг ski erg','Concept2',yt('B0lIgT5PHc8'),'Начинай движение из устойчивой стойки, используй таз и корпус вместе с руками. Возвращай рукояти подконтрольно.',false],
 ['sledpush','Толкание саней','hyrox','Сани','Ноги, корпус','sled push сани толкать','ESN','https://nl.esn.com/en/blogs/news/sled-push-uebung-2-hyrox-serie','Удерживай стабильный корпус и делай короткие устойчивые шаги. Начинай с умеренного сопротивления.',false],
 ['sledpull','Тяга саней','hyrox','Сани, канат','Спина, руки, ноги','sled pull сани','ESN','https://www.esn.com/blogs/news/sled-pull-uebung-3-hyrox-serie','Держи опору устойчивой и тяни канат контролируемыми движениями. Не наматывай канат на кисти.',false],
 ['bbj','Бёрпи с прыжком в длину','hyrox','Вес тела','Всё тело','burpee broad jump берпи','ESN','https://www.esn.com/blogs/news/burpee-broad-jump-uebung-4-hyrox-serie','Вставай из бёрпи контролируемо, приземляйся мягко с согнутыми коленями. Увеличивай длину прыжка постепенно.',false],
 ['rowerg','RowErg','hyrox','Гребной эргометр','Ноги, спина, руки','row rowing гребля','Concept2',yt('4zWu1yuJ0_g'),'При тяге начинай ногами, затем подключай корпус и руки. Возврат выполняй в обратном порядке.',false],
 ['carry','Фермерская прогулка','hyrox','Гири или гантели','Хват, корпус, ноги','farmer carry farmers walk','PureGym',yt('8OtwXwrJizk'),'Сохраняй ровную стойку и одинаковый темп шагов. Разворачивайся без резкого скручивания корпуса.',false],
 ['sandbag','Выпады с сэндбэгом','hyrox','Мешок с песком','Ноги, ягодицы, корпус','sandbag lunges мешок','Fitnesse Training Club','https://www.teamfitnesse.com/hyroxvideos/v/station-7-sandbag-lunges','Расположи мешок устойчиво, контролируй шаг и положение колена. Сначала освой выпады без веса.',false],
 ['wallball','Wall Balls','hyrox','Медбол, мишень','Ноги, плечи, корпус','wall ball броски мяча','Fitnesse Training Club','https://www.teamfitnesse.com/hyroxvideos/v/station-8-wall-balls','Сохраняй устойчивость в приседе и используй разгибание ног для броска. Лови мяч подготовленными руками.',true]
].map(([id,name,group,equipment,muscles,aliases,publisher,url,tip,strength])=>({id,name,group,equipment,muscles,aliases,publisher,url,tip,strength}));
const normalizeExercise=s=>String(s||'').toLocaleLowerCase('ru').replace(/ё/g,'е').trim();
function findExercises(query='',group='all',strengthOnly=false){
 const terms=normalizeExercise(query).split(/\s+/).filter(Boolean);
 return exerciseCatalog.filter(e=>(group==='all'||e.group===group)&&(!strengthOnly||e.strength&&e.group!=='hyrox')&&terms.every(t=>normalizeExercise([e.name,e.aliases,e.equipment,e.muscles,exerciseGroups[e.group]].join(' ')).includes(t)));
}
function exerciseVideo(e){
 // Curated HTTPS links only; no client IDs, initData, health or fitness logs are attached.
 if(!exerciseCatalog.includes(e))return;
 if(tg?.openLink){try{tg.openLink(e.url);return}catch{}}
 window.open(e.url,'_blank','noopener,noreferrer');
}
let exerciseFilter='all',exerciseBack='home';
function openExerciseCatalog(group='all',back='home'){
 exerciseFilter=Object.hasOwn(exerciseGroups,group)?group:'all';exerciseBack=back;$('exercise-search').value='';selectTab('exercises');
}
function renderExerciseCatalog(){
 $('exercise-ai').hidden=exerciseBack==='hyrox';
 const root=$('exercise-list'),filters=$('exercise-filters'),items=findExercises($('exercise-search').value,exerciseFilter);
 filters.replaceChildren();
 for(const [id,title] of [['all','Все'],...Object.entries(exerciseGroups)]){
  const b=el('button',title);b.type='button';b.className='exercise-filter'+(id===exerciseFilter?' active':'');b.setAttribute('aria-pressed',String(id===exerciseFilter));
  b.addEventListener('click',()=>{exerciseFilter=id;renderExerciseCatalog()});filters.append(b);
 }
 $('exercise-count').textContent=items.length+' из '+exerciseCatalog.length;
 root.replaceChildren();
 if(!items.length){root.append(el('div','Упражнений не найдено. Попробуй другое название или группу.','empty'));return}
 for(const e of items){
  const card=el('article',undefined,'exercise-card'),top=el('div',undefined,'exercise-top'),body=el('div',undefined,'exercise-meta');
  body.append(el('span',exerciseGroups[e.group],'exercise-category'),el('h3',e.name),el('p',e.equipment+' · '+e.muscles));top.append(body);
  const video=el('button','▶','exercise-play');video.type='button';video.setAttribute('aria-label','Видео: '+e.name);video.addEventListener('click',()=>exerciseVideo(e));top.append(video);
  const details=el('details',undefined,'exercise-detail');details.append(el('summary','Подсказка по технике'),el('p',e.tip));
  const source=el('button','Смотреть видео · '+e.publisher+' ↗','text-button');source.type='button';source.addEventListener('click',()=>exerciseVideo(e));details.append(source);
  card.append(top,details);root.append(card);
 }
}
function exercisePicker(input){
 const wrap=el('div',undefined,'exercise-picker'),label=el('label','Выбрать из каталога'),select=el('select');
 const option=el('option','Свой вариант / выбрать');option.value='';select.append(option);
 for(const [group,title] of Object.entries(exerciseGroups)){
  const items=findExercises('',group,true);if(!items.length)continue;
  const optgroup=el('optgroup');optgroup.label=title;
  for(const e of items){const o=el('option',e.name);o.value=e.id;optgroup.append(o)}select.append(optgroup);
 }
 label.append(select);wrap.append(label);
 const video=el('button','▶ Видео техники','text-button');video.type='button';video.hidden=true;wrap.append(video);
 let current=null;
 function match(){
  current=exerciseCatalog.find(e=>e.strength&&normalizeExercise(e.name)===normalizeExercise(input.value))||null;
  select.value=current?.id||'';video.hidden=!current;
 }
 select.addEventListener('change',()=>{const e=exerciseCatalog.find(x=>x.id===select.value&&x.strength);if(e){input.value=e.name;match()}else{current=null;video.hidden=true}});
 input.addEventListener('input',match);video.addEventListener('click',()=>{if(current)exerciseVideo(current)});match();return wrap;
}
$('exercise-home').addEventListener('click',()=>openExerciseCatalog('all','home'));
$('exercise-training').addEventListener('click',()=>openExerciseCatalog('all','training'));
$('exercise-hyrox').addEventListener('click',()=>openExerciseCatalog('hyrox','hyrox'));
$('exercise-journal').addEventListener('click',()=>openExerciseCatalog('all','journal'));
$('exercise-back').addEventListener('click',()=>selectTab(exerciseBack));
$('exercise-search').addEventListener('input',renderExerciseCatalog);

$('exercise-ai').addEventListener('click',()=>{if(typeof openJournalAI==='function')openJournalAI()});
