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
 ['smith-bench','Жим лёжа в Смите','chest','Тренажёр Смита, скамья','Грудные, трицепсы, передние дельты','жим штанги в машине смита горизонтальный smith machine bench press','Gsport Fitness',null,'Ляг на горизонтальную скамью. Установи ограничители и плавно опускай гриф к груди, затем выжимай его вверх по направляющим.',true],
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
 ['wallball','Wall Balls','hyrox','Медбол, мишень','Ноги, плечи, корпус','wall ball броски мяча','Fitnesse Training Club','https://www.teamfitnesse.com/hyroxvideos/v/station-8-wall-balls','Сохраняй устойчивость в приседе и используй разгибание ног для броска. Лови мяч подготовленными руками.',true],
 ["incline","Жим штанги на наклонной скамье","chest","Штанга, скамья","Грудные, трицепсы","наклонный жим в наклоне под углом incline barbell bench press","Gsport Fitness",null,"Опускай гриф к верхней части груди. Используй страховку.",true],
 ["incline-db","Жим гантелей на наклонной скамье","chest","Гантели, скамья","Грудные, трицепсы","наклонный жим в наклоне под углом incline dumbbell bench press","Gsport Fitness",null,"Поднимай обе гантели одновременно, плавно возвращай их к груди.",true],
 ["goblet","Присед с гантелью","legs","Гантель","Квадрицепсы, ягодицы","гоблет кубковый goblet squat","Gsport Fitness",null,"Держи гантель у груди, опирайся на всю стопу.",true],
 ["dbrow","Тяга гантели в наклоне","back","Гантель, скамья","Широчайшие, бицепсы","тяга одной рукой dumbbell row","Gsport Fitness",null,"Веди локоть к поясу, сохраняя корпус неподвижным.",true],
 ["dbpress","Жим гантелей лёжа на полу","chest","Гантели","Грудные, трицепсы","floor press","Gsport Fitness",null,"Плавно опускай руки до касания пола локтями.",true],
 ["wallpushup","Отжимания от стены","chest","Вес тела","Грудные, трицепсы","wall pushup","Gsport Fitness",null,"Сгибай руки, сохраняя корпус прямым.",true],
 ["airsquat","Приседания без веса","legs","Вес тела","Квадрицепсы, ягодицы","воздушные air squat","Gsport Fitness",null,"Сохраняй опору на всю стопу.",true],
 ["bridge","Ягодичный мост на полу","legs","Вес тела","Ягодицы","мостик glute bridge","Gsport Fitness",null,"Поднимай таз, сохраняя плечи на полу.",true],
 ["birddog","Птица-собака","core","Вес тела","Корпус, ягодицы","bird dog","Gsport Fitness",null,"Вытягивай противоположные руку и ногу, удерживая таз ровно.",true],
 ["deadbug","Мёртвый жук","core","Вес тела","Мышцы корпуса","dead bug","Gsport Fitness",null,"Поочерёдно вытягивай противоположные руку и ногу.",true],
 ["calf","Подъём на носки","legs","Вес тела","Икры","икры calf raise","Gsport Fitness",null,"Поднимай пятки и плавно опускай их.",true]
].map(([id,name,group,equipment,muscles,aliases,publisher,url,tip,strength])=>({id,name,group,equipment,muscles,aliases,publisher,url,tip,strength}));
const normalizeExercise=s=>String(s||'').toLocaleLowerCase('ru').replace(/ё/g,'е').trim();
const exerciseAliases={'приседания со штангой':'squat','жим лежа':'bench','жим штанги лежа на скамье':'bench','отжимания':'pushup','жим ногами':'legpress','тяга горизонтального блока сидя':'row','махи гантелями в стороны':'lateral','выпады в движении':'lunge','подтягивания на турнике':'pullup'};
function exerciseWords(q){
 return normalizeExercise(q).split(/[^а-яa-z0-9]+/).filter(t=>t&&!['на','в','с','со','под','и','от'].includes(t))
  .map(t=>t.replace(/^смитт?(а|е|у|ом)?$/,'смит').replace(/^(тренажер|машин|наклон|гантел|штанг|присед|скамь|отжиман|угл|подтягиван|блок)[а-я]*$/,'$1'));
}
// Build the search index once, including the labels used by the group filters.
const exerciseTerms=new Map(exerciseCatalog.map(e=>[e,exerciseWords([e.name,e.aliases,e.equipment,e.muscles,exerciseGroups[e.group]].join(' '))]));
function findExercises(query='',group='all',strengthOnly=false){
 const terms=exerciseWords(query),key=normalizeExercise(query);
 return exerciseCatalog.filter(e=>(group==='all'||e.group===group)&&(!strengthOnly||e.strength&&e.group!=='hyrox')&&
  (exerciseAliases[key]===e.id||terms.every(t=>exerciseTerms.get(e).some(w=>w.startsWith(t)))))
  .sort((a,b)=>Number(normalizeExercise(b.name)===key||exerciseAliases[key]===b.id)-Number(normalizeExercise(a.name)===key||exerciseAliases[key]===a.id));
}
function resolveExercise(q){
 const key=normalizeExercise(q);
 if(!key)return null;
 const exact=exerciseCatalog.find(e=>normalizeExercise(e.name)===key||exerciseAliases[key]===e.id);
 if(exact)return exact;
 const words=exerciseWords(q);
 if(words.includes('смит')&&words.includes('жим')&&words.every(t=>['жим','смит','лежа','тренажер','машин','штанг','горизонтальный','скамь'].includes(t)))return exerciseCatalog.find(e=>e.id==='smith-bench');
 const matches=findExercises(q,'all',true);
 return matches.length===1&&exerciseWords(q).every(t=>t.length>=2&&exerciseWords(matches[0].name+' '+matches[0].aliases).includes(t))?matches[0]:null;
}
function exerciseVideo(e){
 // Curated HTTPS links only; no client IDs, initData, health or fitness logs are attached.
 if(!exerciseCatalog.includes(e)||!e.url)return;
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
  const video=el('button','▶','exercise-play');video.type='button';video.setAttribute('aria-label','Видео: '+e.name);video.addEventListener('click',()=>exerciseVideo(e));if(e.url)top.append(video);else if(typeof programView==="function")top.append(programView.thumbnail(e));
  const details=el('details',undefined,'exercise-detail');details.append(el('summary','Подсказка по технике'),el('p',e.tip));
  const source=el('button','Смотреть видео · '+e.publisher+' ↗','text-button');source.type='button';source.addEventListener('click',()=>exerciseVideo(e));if(e.url)details.append(source);
  card.append(top,details);root.append(card);
 }
}
function exercisePicker(input){
 const wrap=el('div',undefined,'exercise-picker'),list=el('div',undefined,'ex-results'),video=el('button','▶ Видео техники','text-button'),browse=el('button','Выбрать из базы','text-button');
 const groups=el('div',undefined,'ex-groups');
 groups.setAttribute('role','group');groups.setAttribute('aria-label','Группа мышц');
 const filters=new Map();
 let browsing=false;
 video.type=browse.type='button';wrap.append(browse,video,groups,list);
 function showGroup(id){
  for(const [key,b] of filters)b.setAttribute('aria-pressed',String(key===id));
  renderItems(findExercises('',id,true));
 }
 function initGroups(){
  if(filters.size)return;
  for(const [id,title] of [['all','Все'],...Object.entries(exerciseGroups)]){
   if(id!=='all'&&!findExercises('',id,true).length)continue;
   const chip=el('button',title);chip.type='button';
   chip.addEventListener('click',()=>showGroup(id));
   filters.set(id,chip);groups.append(chip);
  }
 }
 function match(all=false){
  list.replaceChildren();
  const q=input.value.trim(),current=resolveExercise(q);
  video.hidden=!current?.url;
  const exact=current&&normalizeExercise(current.name)===normalizeExercise(q);
  browsing=all;groups.hidden=!all;
  browse.setAttribute('aria-expanded',String(all));
  browse.textContent=all?'Свернуть базу':exact?'Другие варианты':'Выбрать из базы';
  if(all){
   initGroups();showGroup(filters.has(current?.group)?current.group:'all');
   groups.querySelector?.('[aria-pressed=true]')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
   return;
  }
  if(!all&&(!q||exact))return;
  renderItems(findExercises(q,'all',true));
 }
 function renderItems(items){
  list.replaceChildren();list.scrollTop=0;
  if(!items.length)list.append(el('small','Нет в базе. Можно оставить своё название без анимации.'));
  for(const e of items){
   const row=el('div',undefined,'ex-result'),pick=el('button',e.name);
   pick.type='button';
   if(typeof programView==='function'&&programView.thumbnail)row.append(programView.thumbnail(e));
   pick.addEventListener('click',()=>{
    input.value=e.name;
    for(const type of ['change','input'])input.dispatchEvent?.(new Event(type,{bubbles:true}));
    match();
   });
   row.append(pick);list.append(row);
  }
 }
 browse.addEventListener('click',()=>match(!browsing));
 video.addEventListener('click',()=>{const item=resolveExercise(input.value);if(item?.url)exerciseVideo(item)});
 input.addEventListener('input',()=>match());match();return wrap;
}
$('exercise-training').addEventListener('click',()=>openExerciseCatalog('all','profile'));
$('exercise-hyrox').addEventListener('click',()=>openExerciseCatalog('hyrox','hyrox'));
$('exercise-journal').addEventListener('click',()=>openExerciseCatalog('all','journal'));
$('exercise-back').addEventListener('click',()=>selectTab(exerciseBack));
$('exercise-search').addEventListener('input',renderExerciseCatalog);

$('exercise-ai').addEventListener('click',()=>{if(typeof openJournalAI==='function')openJournalAI()});


