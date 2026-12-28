'use strict';
const sportMemoryLabels={goal:'Цель',experience:'Опыт',frequency:'Тренировки',nutrition:'Питание',supplements:'Добавки'};
const sportMemoryPanel=$('sport-memory-panel'),sportMemoryContent=$('sport-memory-content'),sportMemoryStatus=$('sport-memory-status');
let sportMemoryBusy=false;
const smEl=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
function smButton(text,fn){const b=smEl('button',text);b.type='button';b.className='secondary';b.onclick=fn;return b}
function smConfirm(text,fn){if(tg?.showConfirm)tg.showConfirm(text,ok=>{if(ok)fn()});else if(confirm(text))fn()}
async function sportMemoryRequest(op,extra={}){
 if(sportMemoryBusy||!tg?.initData)return;
 sportMemoryBusy=true;sportMemoryStatus.textContent='Загрузка…';
 const controls=[...sportMemoryContent.querySelectorAll('button,select')];controls.forEach(c=>c.disabled=true);
 try{
  const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action:'sport_memory',op,...extra}),cache:'no-store'});
  const x=await r.json();if(!r.ok)throw Error(x.error);
  renderSportMemory(x.memory);sportMemoryStatus.textContent=op==='view'?'':'Сохранено.';
 }catch(e){sportMemoryStatus.textContent=e.message||'Не удалось загрузить. Открой раздел снова.'}
 finally{sportMemoryBusy=false;controls.forEach(c=>c.disabled=false)}
}
function renderSportMemory(m){
 sportMemoryContent.replaceChildren();
 sportMemoryContent.append(smEl('p',m.enabled?'Память включена':'Память выключена'));
 sportMemoryContent.append(smEl('p','Храним только спортивные параметры до 90 дней без обновлений и до трёх общих тем вопросов на 30 дней. ИИ использует их для советов. Переписку новая память не хранит. Дневники независимы.'));
 if(!m.enabled){sportMemoryContent.append(smButton('Включить память',()=>smConfirm('Разрешить хранение спортивных параметров и общих тем для персональных рекомендаций?',()=>sportMemoryRequest('enable',{confirm:true}))));return}
 for(const [key,values] of Object.entries(m.options)){
  const label=smEl('label',sportMemoryLabels[key]+' '),select=smEl('select');
  const empty=smEl('option','Не указано');empty.value='';select.append(empty);
  for(const value of values){const option=smEl('option',value);option.value=value;select.append(option)}
  select.value=m.attrs[key]||'';select.onchange=()=>sportMemoryRequest('edit',{field:key,value:select.value||null});label.append(select);sportMemoryContent.append(label);
 }
 sportMemoryContent.append(smEl('p','Темы консультаций: '+(m.topics.join(', ')||'пока нет')));
 if(m.topics.length)sportMemoryContent.append(smButton('Очистить темы',()=>sportMemoryRequest('topics_clear')));
 if(!data?.isOwner||m.coach)sportMemoryContent.append(smEl('p',m.coach?'Тренер видит выбранные параметры. Темы и переписка не передаются.':'Тренер не видит эту память.'));
 sportMemoryContent.append(smButton(m.useJournal?'Отключить дневник для ИИ':'Учитывать силовые в чате с ИИ',()=>smConfirm(m.useJournal?'Прекратить передачу сводки ИИ? Дневник сохранится.':'При вопросах о тренировках передавать ИИ недельные итоги за 28 дней — число занятий, подходов, повторений и объём в кг? Без названий и заметок. Тренер доступа к сводке не получит.',()=>sportMemoryRequest('journal',{enabled:!m.useJournal,confirm:true}))));
 if(m.coachAvailable&&(!data?.isOwner||m.coach))sportMemoryContent.append(smButton(m.coach?'Закрыть доступ тренеру':'Разрешить доступ тренеру',()=>smConfirm(m.coach?'Закрыть доступ к спортивной памяти?':'Разрешить владельцу клуба видеть только выбранные параметры в карточке клиента, без вопросов и ответов?',()=>sportMemoryRequest('coach',{enabled:!m.coach,confirm:true}))));
 sportMemoryContent.append(smButton('Удалить и выключить',()=>smConfirm('Удалить спортивную и краткую память ИИ и закрыть доступ тренеру? Дневники и отдельное согласие на пересылку консультаций не изменятся.',()=>sportMemoryRequest('delete',{confirm:true}))));
}
sportMemoryPanel.addEventListener('toggle',()=>{if(sportMemoryPanel.open)sportMemoryRequest('view');else sportMemoryContent.replaceChildren()});

