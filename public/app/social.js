'use strict';
let soc=null,socTab='groups',socRoom=null,socBusy=false,socGeneration=0;
const socStatus=t=>{$('social-status').textContent=t||''};
const socRoot=()=>$('social-content');
async function socRequest(action,fields={}){
 if(!tg?.initData||socBusy)return null;socBusy=true;socStatus('');
 try{const r=await fetch('/api/social',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...fields}),cache:'no-store'}),out=await r.json();if(!r.ok){if(r.status===401||r.status===403){soc=null;socRoot().replaceChildren()}throw Error(out.error||'Ошибка соединения');}return out}catch(e){socStatus(e.message);return null}finally{socBusy=false}
}
async function loadSocial(){
 const n=++socGeneration;const out=await socRequest('state');if(n!==socGeneration||tab!=='social')return;
 if(out){soc=out;renderSocial()}else if(!soc)socRoot().replaceChildren(el('p','Не удалось открыть сообщество.','muted'),jbutton('Попробовать снова',loadSocial,'secondary'));
}
function socialPanel(title,description){const p=el('div',undefined,'panel social-panel');if(title)p.append(el('h2',title));if(description)p.append(el('p',description,'muted'));return p}
function socialButton(label,action,style='secondary'){return jbutton(label,action,style)}
async function socMut(action,fields={},after=loadSocial){if(await socRequest(action,fields))await after()}
function switchSocial(t){socTab=t;socRoom=null;renderSocial()}
function renderSocial(){
 if(!soc||tab!=='social')return;const root=socRoot();root.replaceChildren();
 document.querySelectorAll('[data-social-tab]').forEach(b=>b.classList.toggle('active',b.dataset.socialTab===socTab));
 if(soc.banned){root.append(socialPanel('Доступ ограничен','Обратись к тренеру.'));return}
 if(!soc.profile){root.append(socialProfile());if(soc.owner)root.append(socialModeration());return}
 if(socRoom){renderSocialRoom();return}
 if(socTab==='settings'){root.append(socialProfile());if(soc.blocked.length){const p=socialPanel('Заблокированные');for(const person of soc.blocked)p.append(socialButton('Разблокировать '+person.name,()=>socMut('unblock',{peer:person.id})));root.append(p)}if(soc.owner)root.append(socialModeration());return}
 if(socTab==='feed'){openSocialRoom({room:'feed',title:'Лента клуба'});return}
 if(socTab==='groups'){
  const icons={club:'G.',hyrox:'H',strength:'S',nutrition:'N'},descs={club:'Знакомства и общение',hyrox:'Подготовка и поиск напарников',strength:'Техника и тренировки',nutrition:'Обмен идеями и рецептами'};
  for(const [k,title] of Object.entries(soc.groups)){if(k==='feed')continue;const b=socialButton('',()=>openSocialRoom({room:k,title}),'social-group');const a=el('span',icons[k],'social-avatar'),labels=el('div');labels.append(el('strong',title),el('small',descs[k]));b.append(a,labels,el('span','›','social-arrow'));root.append(b)}
  root.append(socialButton('Обновить',loadSocial));return
 }
 const pending=soc.links.filter(l=>l.status==='pending'&&l.to===soc.me);
 if(pending.length){const p=socialPanel('Входящие запросы');for(const l of pending){p.append(el('strong',l.person.name));const r=el('div',undefined,'social-actions');r.append(socialButton('Принять',()=>socMut('respond',{peer:l.person.id,accept:true}),'primary'),socialButton('Отклонить и скрыть',()=>socMut('respond',{peer:l.person.id,accept:false})));p.append(r)}root.append(p)}
 const chats=socialPanel('Личные чаты');for(const l of soc.links.filter(l=>l.status==='accepted'))chats.append(socialButton(l.person.name+'  ›',()=>openSocialRoom({peer:l.person.id,title:l.person.name}),'social-group'));if(!soc.links.some(l=>l.status==='accepted'))chats.append(el('p','Пока нет личных чатов.','muted'));root.append(chats);
 const people=socialPanel('Участники','Видны только те, кто добровольно создал профиль.');for(const p of soc.people){const row=el('div',undefined,'social-person'),name=el('div');name.append(el('strong',p.name),el('small',p.focus));row.append(name);const l=soc.links.find(l=>l.person.id===p.id);if(!l)row.append(socialButton('Написать',()=>socMut('request',{peer:p.id})));else if(l.status==='pending')row.append(el('small','Запрос'));people.append(row)}if(!soc.people.length)people.append(el('p','Пока нет других открытых профилей.','muted'));root.append(people,socialButton('Обновить',loadSocial));
}
function socialProfile(){
 const p=socialPanel(soc.profile?'Мой профиль сообщества':'Присоединиться к Gsport','Имя и спортивное направление увидят только участники клуба. Абонемент, замеры и тренировки остаются личными.');
 const f=el('form',undefined,'hy-form'),name=jfield('Имя или псевдоним','text',soc.profile?.name||'',{maxLength:28}),focus=jfield('Направление','text',soc.profile?.focus||'',{maxLength:40}),c=consentField('Согласен на видимость имени, направления и опубликованных материалов внутри клуба. Сообщения хранятся до 30 дней; выбранная жалоба может быть передана тренеру.');
 const submit=submitButton(soc.profile?'Сохранить профиль':'Вступить в сообщество');f.append(name.wrap,focus.wrap,c.wrap,submit);f.addEventListener('submit',async e=>{e.preventDefault();if(!c.input.checked)return;submit.disabled=true;try{await socMut('join',{name:name.input.value,focus:focus.input.value,confirm:true},async()=>{storyData=null;socTab='groups';await loadSocial()})}finally{submit.disabled=false}});p.append(f);
 if(soc.profile)p.append(socialButton('Удалить профиль сообщества',()=>journalConfirm('Удалить профиль, свои сообщения и личные чаты? Истории перестанут быть видны участникам.',()=>socMut('leave',{confirm:true},async()=>{storyData=null;socRoom=null;await loadSocial()})),'text-button'));
 return p
}
function socialModeration(){
 const p=socialPanel('Модерация','Только тренер. Здесь видны сообщения, на которые пожаловались.');
 for(const r of soc.reports||[]){const box=el('div',undefined,'social-message');box.append(el('strong',r.author+' · '+r.room),el('p',r.text));for(const [decision,title] of [['delete','Удалить'],['ban','Удалить и ограничить'],['dismiss','Отклонить жалобу']])box.append(socialButton(title,()=>journalConfirm(title+'?',()=>socMut('moderate',{report:r.id,decision})),'text-button'));p.append(box)}
 if(!soc.reports?.length)p.append(el('p','Нет жалоб.','muted'));for(const b of soc.bans||[])p.append(socialButton('Снять ограничение: '+b.name,()=>socMut('unban',{peer:b.id})));return p
}
function openSocialRoom(r){socRoom=r;renderSocialRoom()}
async function renderSocialRoom(){
 if(!socRoom)return;const room=socRoom,root=socRoot();root.replaceChildren();const header=el('div',undefined,'social-room-head');header.append(socialButton('‹',()=>switchSocial(socTab==='feed'?'groups':socTab),'icon'),el('h2',room.title),socialButton('↻',renderSocialRoom,'icon'));root.append(header);
 if(room.peer)root.append(socialButton('Заблокировать участника',()=>journalConfirm('Закрыть личный чат и скрыть его публикации?',()=>socMut('block',{peer:room.peer},async()=>{socRoom=null;await loadSocial()})),'text-button'));
 const list=el('div',undefined,'social-messages');list.append(el('p','Загрузка…','muted'));root.append(list);
 const form=el('form',undefined,'social-compose'),input=el('textarea');input.placeholder=room.room==='feed'?'Поделись новостью…':'Сообщение…';input.maxLength=700;input.required=true;input.rows=2;input.setAttribute('aria-label','Сообщение');const send=submitButton('↑');form.append(input,send);root.append(form);
 form.addEventListener('submit',async e=>{e.preventDefault();send.disabled=true;try{await socMut('send',{...room,text:input.value,nonce:nonce()},async()=>{if(socRoom===room)await renderSocialRoom()})}finally{send.disabled=false}});
 const result=await socRequest('messages',room);if(socRoom!==room||tab!=='social'||!result)return;list.replaceChildren();
 for(const m of result.messages){const bubble=el('article',undefined,'social-message'+(m.mine?' mine':''));const meta=el('div',undefined,'social-meta');meta.append(el('strong',m.mine?'Вы':m.author?.name||'Участник'),el('small',date(m.at,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})));bubble.append(meta,el('p',m.text));bubble.append(socialButton(m.mine?'Удалить':'Пожаловаться',()=>journalConfirm(m.mine?'Удалить сообщение?':'Передать это сообщение тренеру для проверки?',()=>socMut(m.mine?'delete':'report',{message:m.id},async()=>{if(socRoom===room)await renderSocialRoom()})),'text-button'));list.append(bubble)}
 if(!result.messages.length)list.append(el('p','Начни разговор первым.','muted'));list.scrollTop=list.scrollHeight;
}
document.querySelectorAll('[data-social-tab]').forEach(b=>b.addEventListener('click',()=>switchSocial(b.dataset.socialTab)));
