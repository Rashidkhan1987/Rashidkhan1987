'use strict';
let soc=null,socTab='groups',socRoom=null,socBusy=false,socGeneration=0,socReply=null,socPoll=null,socMediaUrls=[],socRecording=null,socRoomView=null,socTarget=null;
const isSocial=()=>tab==='social'||tab==='feed';
function exitSocial(){clearInterval(socPoll);socPoll=null;socGeneration++;socRoom=null;socRoomView=null;socReply=null;stopSocRecording();releaseSocMedia();socRoot().replaceChildren()}
function enterSocial(name){exitSocial();socTab=name==='feed'?'feed':socTarget?.settings?'settings':socTarget?.peer?'direct':'groups';$('social-title').textContent=name==='feed'?'Лента клуба.':'Чаты.';$('social-tabs').hidden=name==='feed';loadSocial();socPoll=setInterval(()=>{if(document.hidden||socBusy||!isSocial()||socRecording)return;if(socRoomView)refreshSocialRoom(true);else if(soc&&!soc.profile)return;else refreshSocialState()},15000)}
function updateSocBadges(){const u=soc?.unread||{},count=Object.entries(u).filter(([k])=>k!=='feed').reduce((n,[,v])=>n+v,0)+(soc?.links||[]).filter(l=>l.to===soc.me&&l.status==='pending').length;for(const [id,n] of [['chat-badge',count],['feed-badge',u.feed||0]]){const b=$(id);b.textContent=n>99?'99+':String(n);b.hidden=!n}}
async function refreshSocialState(){const out=await socRequest('state');if(out&&isSocial()){const before=JSON.stringify(soc);soc=out;updateSocBadges();if(!socRoom&&before!==JSON.stringify(out)&&socTab!=='settings'&&!document.activeElement?.matches('input,textarea'))renderSocial()}}
function releaseSocMedia(){for(const url of socMediaUrls)URL.revokeObjectURL(url);socMediaUrls=[]}
function stopSocRecording(){if(socRecording){socRecording.cancel=true;try{socRecording.rec.stop()}catch{}socRecording.stream.getTracks().forEach(t=>t.stop());clearTimeout(socRecording.timer);socRecording=null}}

const socStatus=t=>{$('social-status').textContent=t||''};
const socRoot=()=>$('social-content');
async function socRequest(action,fields={}){
 if(!tg?.initData||socBusy)return null;socBusy=true;socStatus('');
 try{const r=await fetch('/api/social',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...fields}),cache:'no-store'}),out=await r.json();if(!r.ok){if(r.status===401||r.status===403){soc=null;socRoot().replaceChildren()}throw Error(out.error||'Ошибка соединения');}return out}catch(e){socStatus(e.message);return null}finally{socBusy=false}
}
async function loadSocial(){
 const n=++socGeneration;const out=await socRequest('state');if(n!==socGeneration||!isSocial())return;
 if(out){soc=out;updateSocBadges();const target=socTarget;socTarget=null;if(target?.peer&&soc.profile&&soc.links.some(l=>l.person.id===target.peer&&l.status==='accepted')){socTab='direct';openSocialRoom({peer:target.peer,title:soc.links.find(l=>l.person.id===target.peer).person.name},target.text);return}renderSocial();if(target?.peer&&soc.profile&&!soc.links.some(l=>l.person.id===target.peer&&l.status==='accepted'))socStatus('Чтобы ответить на историю, сначала отправь запрос автору в списке участников.')}else if(!soc)socRoot().replaceChildren(el('p','Не удалось открыть сообщество.','muted'),jbutton('Попробовать снова',loadSocial,'secondary'));
}
function socialPanel(title,description){const p=el('div',undefined,'panel social-panel');if(title)p.append(el('h2',title));if(description)p.append(el('p',description,'muted'));return p}
function socialButton(label,action,style='secondary'){return jbutton(label,action,style)}
async function socMut(action,fields={},after=loadSocial){if(await socRequest(action,fields))await after()}
function switchSocial(t){socTab=t;socRoom=null;socRoomView=null;socReply=null;stopSocRecording();releaseSocMedia();renderSocial()}
function renderSocial(){
 if(!soc||!isSocial())return;const root=socRoot();root.replaceChildren();
 document.querySelectorAll('[data-social-tab]').forEach(b=>b.classList.toggle('active',b.dataset.socialTab===socTab));
 if(soc.banned){root.append(socialPanel('Доступ ограничен','Обратись к тренеру.'));return}
 if(!soc.profile){root.append(socialProfile());if(soc.owner)root.append(socialModeration());return}
 if(socRoom){renderSocialRoom();return}
 if(socTab==='settings'){root.append(socialProfile());if(soc.blocked.length){const p=socialPanel('Заблокированные');for(const person of soc.blocked)p.append(socialButton('Разблокировать '+person.name,()=>socMut('unblock',{peer:person.id})));root.append(p)}if(soc.owner)root.append(socialModeration());return}
 if(socTab==='feed'){openSocialRoom({room:'feed',title:'Лента клуба'});return}
 if(socTab==='groups'){
  const icons={club:'G.',hyrox:'H',strength:'S',nutrition:'N'},descs={club:'Знакомства и общение',hyrox:'Подготовка и поиск напарников',strength:'Техника и тренировки',nutrition:'Обмен идеями и рецептами'};
  for(const [k,title] of Object.entries(soc.groups)){if(k==='feed')continue;const b=socialButton('',()=>openSocialRoom({room:k,title}),'social-group');const a=el('span',icons[k],'social-avatar'),labels=el('div');labels.append(el('strong',title),el('small',descs[k]+(soc.unread?.[k]?' · '+soc.unread[k]+' новых':'')));b.append(a,labels,el('span','›','social-arrow'));root.append(b)}
  root.append(socialButton('Обновить',loadSocial));return
 }
 const pending=soc.links.filter(l=>l.status==='pending'&&l.to===soc.me);
 if(pending.length){const p=socialPanel('Входящие запросы');for(const l of pending){p.append(el('strong',l.person.name));const r=el('div',undefined,'social-actions');r.append(socialButton('Принять',()=>socMut('respond',{peer:l.person.id,accept:true}),'primary'),socialButton('Отклонить и скрыть',()=>socMut('respond',{peer:l.person.id,accept:false})));p.append(r)}root.append(p)}
 const chats=socialPanel('Личные чаты');for(const l of soc.links.filter(l=>l.status==='accepted'))chats.append(socialButton(l.person.name+(soc.unread?.[l.key]?' · '+soc.unread[l.key]+' новых':'')+'  ›',()=>openSocialRoom({peer:l.person.id,title:l.person.name}),'social-group'));if(!soc.links.some(l=>l.status==='accepted'))chats.append(el('p','Пока нет личных чатов.','muted'));root.append(chats);
 const people=socialPanel('Найти спортсмена','Видны только те, кто добровольно создал профиль.');const search=el('input');search.type='search';search.placeholder='Имя или направление';search.setAttribute('aria-label','Поиск участника');people.append(search);search.addEventListener('input',()=>{for(const row of people.querySelectorAll('.social-person'))row.hidden=!row.textContent.toLowerCase().includes(search.value.toLowerCase())});for(const p of soc.people){const row=el('div',undefined,'social-person'),name=el('div');name.append(el('strong',p.name),el('small',p.focus));row.append(name);const l=soc.links.find(l=>l.person.id===p.id);if(!l)row.append(socialButton('Написать',()=>socMut('request',{peer:p.id})));else if(l.status==='pending')row.append(el('small','Запрос'));people.append(row)}if(!soc.people.length)people.append(el('p','Пока нет других открытых профилей.','muted'));root.append(people,socialButton('Обновить',loadSocial));
}
function socialProfile(){
 const p=socialPanel(soc.profile?'Мой профиль сообщества':'Присоединиться к Gsport','Имя и спортивное направление увидят только участники клуба. Абонемент, замеры и тренировки остаются личными.');
 const f=el('form',undefined,'hy-form'),name=jfield('Имя или псевдоним','text',soc.profile?.name||'',{maxLength:28}),focus=jfield('Направление','text',soc.profile?.focus||'',{maxLength:40}),c=consentField('Согласен на видимость имени, направления и опубликованных материалов внутри клуба. Сообщения хранятся до 30 дней; выбранная жалоба может быть передана тренеру.');
 const submit=submitButton(soc.profile?'Сохранить профиль':'Вступить в сообщество');f.append(name.wrap,focus.wrap,c.wrap,submit);f.addEventListener('submit',async e=>{e.preventDefault();if(!c.input.checked)return;submit.disabled=true;try{await socMut('join',{name:name.input.value,focus:focus.input.value,confirm:true},async()=>{storyData=null;socTab=tab==='feed'?'feed':'groups';await loadSocial()})}finally{submit.disabled=false}});p.append(f);
 if(soc.profile)p.append(socialButton('Удалить профиль сообщества',()=>journalConfirm('Удалить профиль, свои сообщения и личные чаты? Истории перестанут быть видны участникам.',()=>socMut('leave',{confirm:true},async()=>{storyData=null;socRoom=null;await loadSocial()})),'text-button'));
 return p
}
function socialModeration(){
 const p=socialPanel('Модерация','Только тренер. Здесь видны сообщения, на которые пожаловались.');
 for(const r of soc.reports||[]){const box=el('div',undefined,'social-message');box.append(el('strong',r.author+' · '+r.room),el('p',r.text));if(r.media)box.append(socMediaButton(r.message,r.media));for(const [decision,title] of [['delete','Удалить'],['ban','Удалить и ограничить'],['dismiss','Отклонить жалобу']])box.append(socialButton(title,()=>journalConfirm(title+'?',()=>socMut('moderate',{report:r.id,decision})),'text-button'));p.append(box)}
 if(!soc.reports?.length)p.append(el('p','Нет жалоб.','muted'));for(const b of soc.bans||[])p.append(socialButton('Снять ограничение: '+b.name,()=>socMut('unban',{peer:b.id})));return p
}
function openSocialRoom(r,prefill=''){socRoom=r;socReply=null;renderSocialRoom(prefill)}
const socKind=t=>t?.startsWith('image/')?'Фото':t?.startsWith('video/')?'Видео':'Аудио';
function socMediaButton(id,type){const holder=el('div',undefined,'social-media');const btn=socialButton('Открыть '+socKind(type).toLowerCase(),async()=>{
 const out=await socRequest('media',{message:id});if(!out?.media||!holder.isConnected)return;const m=out.media,tag=m.type.startsWith('image/')?'img':m.type.startsWith('video/')?'video':'audio',node=el(tag);
 if(tag==='img'){node.alt='Фото участника';node.src='data:image/jpeg;base64,'+m.data}else{const url=URL.createObjectURL(base64Blob(m.data,m.type));socMediaUrls.push(url);node.controls=true;node.playsInline=true;node.preload='metadata';node.src=url}holder.replaceChildren(node)
 });holder.append(btn);return holder}
function setReply(m){socReply=m;const v=socRoomView;if(!v)return;v.reply.replaceChildren(el('span',(v.room.room==='feed'?'Комментарий к ':'Ответ: ')+(m.author?.name||'Публикация')+' · '+(m.text||socKind(m.media)).slice(0,80)),socialButton('✕',()=>{socReply=null;v.reply.hidden=true},'text-button'));v.reply.hidden=false;v.input.focus()}
function socBubble(m,feed=false){const bubble=el('article',undefined,feed?'feed-post':'social-message'+(m.mine?' mine':'')),meta=el('div',undefined,'social-meta'),who=el('div',undefined,'soc-person-meta');who.append(el('span',(m.author?.name||'G').slice(0,1).toUpperCase(),'soc-mini-avatar'),el('strong',m.mine?'Вы':m.author?.name||'Участник'));meta.append(who,el('small',date(m.at,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})));bubble.append(meta);
 if(m.reply&&!feed)bubble.append(el('div',m.reply.name+' · '+(m.reply.text||'Медиа'),'soc-quote'));
 if(m.text)bubble.append(el('p',m.text));if(m.thumbnail){const img=el('img',undefined,'feed-thumb');img.alt='Фото участника';img.src='data:image/jpeg;base64,'+m.thumbnail;bubble.append(img)}if(m.media)bubble.append(socMediaButton(m.id,m.media));
 const actions=el('div',undefined,'soc-message-actions');
 for(const [key,label,num] of [['like','♥',m.likes],['fire','🔥',m.fire]])actions.append(socialButton(label+' '+(num||0),()=>socMut('react',{message:m.id,reaction:m.myReaction===key?null:key},()=>refreshSocialRoom()),'soc-reaction'+(m.myReaction===key?' active':'')));
 if(!feed||!m.isReply)actions.append(socialButton(feed?'Комментировать':'Ответить',()=>setReply(m),'text-button'));
 actions.append(socialButton(m.mine?'Удалить':'Жалоба',()=>journalConfirm(m.mine?'Удалить сообщение?':'Отправить выбранное сообщение тренеру?',()=>socMut(m.mine?'delete':'report',{message:m.id},()=>refreshSocialRoom())),'text-button'));bubble.append(actions);return bubble}
async function refreshSocialRoom(automatic=false){
 const v=socRoomView;if(!v||!isSocial()||socBusy)return;const result=await socRequest('messages',v.room);if(v!==socRoomView||!result)return;
 const signature=JSON.stringify(result.messages),changed=signature!==v.signature;
 // Never interrupt media playback or discard a selected attachment during polling.
 if(changed&&(!automatic||!v.list.querySelector('audio,video,.social-media img'))){
  v.signature=signature;releaseSocMedia();v.list.replaceChildren();const feed=v.room.room==='feed';
  if(feed){const top=result.messages.filter(m=>!m.isReply).reverse();for(const m of top){const card=socBubble(m,true),comments=result.messages.filter(c=>c.reply?.id===m.id);if(comments.length){const block=el('div',undefined,'feed-comments');block.append(el('small','Комментарии · '+comments.length));for(const c of comments)block.append(socBubble(c,true));card.append(block)}v.list.append(card)}if(!top.length)v.list.append(el('p','Поделись первым результатом клуба.','muted'))}
  else{for(const m of result.messages)v.list.append(socBubble(m));if(!result.messages.length)v.list.append(el('p','Начни разговор первым.','muted'));v.list.scrollTop=v.list.scrollHeight}
 }
 if(!automatic||changed){await socRequest('read',v.room);if(soc&&result.room){soc.unread||={};soc.unread[result.room]=0;updateSocBadges()}}
}
const socReadFile=file=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('Не удалось прочитать файл'));r.readAsDataURL(file)});
async function prepareSocMedia(file){if(!file)return null;if(file.type.startsWith('image/'))return {type:'image/jpeg',data:await jpegData(file)};const type=file.type.split(';')[0];if(file.size>1500000||!['video/mp4','audio/mp4','audio/ogg','audio/webm','audio/mpeg'].includes(type))throw Error('До 1,5 МБ: MP4, OGG, WebM или MP3.');return {type,data:await socReadFile(file)}}
async function recordSocVoice(v){
 if(socRecording){socRecording.rec.stop();return}
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){socStatus('Запись недоступна в этом Telegram. Выбери готовый аудиофайл.');return}
 try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});if(v!==socRoomView){stream.getTracks().forEach(t=>t.stop());return}
 const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));if(!mime){stream.getTracks().forEach(t=>t.stop());throw Error('Формат записи не поддерживается.')}
 let rec;try{rec=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:32000})}catch(e){stream.getTracks().forEach(t=>t.stop());throw e}const parts=[],r={rec,stream,cancel:false,timer:null};socRecording=r;v.mic.textContent='■';
 rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};rec.onstop=()=>{clearTimeout(r.timer);stream.getTracks().forEach(t=>t.stop());if(socRecording===r)socRecording=null;v.mic.textContent='🎙';if(r.cancel||v!==socRoomView)return;v.recorded=new Blob(parts,{type:mime.split(';')[0]});v.file.value='';v.hint.textContent='Голосовое готово · отправь с подтверждением';v.consent.wrap.hidden=false;v.consent.input.checked=false};
 rec.start();r.timer=setTimeout(()=>{if(rec.state!=='inactive')rec.stop()},45000);socStatus('Запись до 45 секунд. Нажми ■ для остановки.');
 }catch(e){socStatus('Не удалось начать запись. Можно выбрать аудиофайл.')}
}
async function renderSocialRoom(prefill=''){
 if(!socRoom)return;const room=socRoom,root=socRoot();socRoomView=null;stopSocRecording();releaseSocMedia();root.replaceChildren();const feed=room.room==='feed';
 const header=el('div',undefined,'social-room-head');if(!feed)header.append(socialButton('‹',()=>switchSocial(socTab),'icon'));header.append(el('h2',room.title),socialButton('↻',()=>refreshSocialRoom(),'icon'));root.append(header);
 if(room.peer)root.append(socialButton('Заблокировать участника',()=>journalConfirm('Закрыть личный чат и скрыть его публикации?',()=>socMut('block',{peer:room.peer},async()=>{socRoom=null;socRoomView=null;await loadSocial()})),'text-button'));
 const list=el('div',undefined,feed?'feed-list':'social-messages');list.append(el('p','Загрузка…','muted'));
 const form=el('form',undefined,'social-composer'),reply=el('div',undefined,'soc-reply'),row=el('div',undefined,'social-compose'),input=el('textarea');reply.hidden=true;input.placeholder=feed?'Поделись новостью…':'Сообщение…';input.value=prefill;input.maxLength=700;input.rows=2;input.setAttribute('aria-label','Сообщение');
 const file=el('input');file.type='file';file.accept='image/jpeg,image/png,image/webp,video/mp4,audio/mp4,audio/ogg,audio/webm,audio/mpeg';file.hidden=true;
 const attach=socialButton('＋',()=>file.click(),'soc-tool'),mic=socialButton('🎙',()=>recordSocVoice(v),'soc-tool'),send=submitButton(feed?'Опубликовать':'↑');attach.setAttribute('aria-label','Прикрепить файл');mic.setAttribute('aria-label','Запись голоса');
 const hint=el('p','','muted'),consent=consentField('У меня есть право отправить этот материал.');consent.wrap.hidden=true;consent.input.required=false;
 row.append(attach,mic,input,send);form.append(reply,row,file,hint,consent.wrap);if(feed)root.append(form,list);else root.append(list,form);
 const v={room,list,input,reply,file,mic,hint,consent,recorded:null,signature:null};socRoomView=v;
 file.addEventListener('change',()=>{v.recorded=null;hint.textContent=file.files[0]?.name||'';consent.wrap.hidden=!file.files.length;consent.input.checked=false});
 form.addEventListener('submit',async e=>{e.preventDefault();if(socBusy||socRecording)return;const selected=v.recorded||file.files[0];if(selected&&!consent.input.checked){socStatus('Подтверди право на отправку файла.');return}send.disabled=true;try{const media=await prepareSocMedia(selected),thumbnail=media?.type==='image/jpeg'?await photoThumb(selected):null;if(v!==socRoomView)return;const out=await socRequest('send',{...room,text:input.value,nonce:nonce(),...(media?{media,confirmMedia:true,thumbnail}:{}),...(socReply?{reply:socReply.id}:{})});if(out&&v===socRoomView){input.value='';file.value='';v.recorded=null;hint.textContent='';consent.wrap.hidden=true;socReply=null;reply.hidden=true;await refreshSocialRoom()}}catch(e){socStatus(e.message)}finally{send.disabled=false}});
 await refreshSocialRoom();
}
document.querySelectorAll('[data-social-tab]').forEach(b=>b.addEventListener('click',()=>switchSocial(b.dataset.socialTab)));
$('social-refresh').addEventListener('click',()=>socRoomView?refreshSocialRoom():loadSocial());
$('social-profile-link').addEventListener('click',()=>{socTarget={settings:true};selectTab('social')});
function replyToStory(peer,text){socTarget={peer,text};closeStory();selectTab('social')}

// Low-frequency in-app alerts when the app remains open on another screen.
// No background push or AI calls; discard response if navigation changed.
let socBadgeBusy=false;
async function refreshPassiveBadge(){if(!tg?.initData||!data||isSocial()||document.hidden||socBusy||socBadgeBusy)return;socBadgeBusy=true;try{const r=await fetch('/api/social',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action:'state'}),cache:'no-store'});if(!r.ok||isSocial())return;const out=await r.json();if(!isSocial()){soc=out;updateSocBadges()}}catch{}finally{socBadgeBusy=false}}
setInterval(refreshPassiveBadge,60000);
if(tg?.initData)setTimeout(refreshPassiveBadge,2000);
