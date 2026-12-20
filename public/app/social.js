'use strict';
let soc=null,socTab='inbox',socRoom=null,socBusy=false,socGeneration=0,socReply=null,socPoll=null,socMediaUrls=[],socRecording=null,socRoomView=null,socTarget=null,socBackgroundBusy=false,socRequestVersion=0;
const isSocial=()=>tab==='social'||tab==='feed';
function socialChrome(title,{back=false,add=false,room=false}={}){
 $('social-title').textContent=title;$('social-back').hidden=!back;$('social-new').hidden=!add;
 $('social-new').textContent=tab==='feed'?'＋':'✎';$('social-new').setAttribute('aria-label',tab==='feed'?'Создать публикацию':'Новый чат');
 document.body.classList.toggle('soc-in-room',room);
}
function exitSocial(){clearInterval(socPoll);socPoll=null;socGeneration++;socRequestVersion++;socRoom=null;socRoomView=null;socReply=null;stopSocRecording();releaseSocMedia();document.body.classList.remove('soc-active','soc-in-room');socRoot().replaceChildren()}
function enterSocial(name){exitSocial();document.body.classList.add('soc-active');socTab=name==='feed'?'feed':socTarget?.settings?'settings':socTarget?.peer?'people':'inbox';socialChrome(name==='feed'?'Лента':'Чаты',{add:true});loadSocial();socPoll=setInterval(()=>{if(document.hidden||socBusy||!isSocial()||socRecording)return;if(socRoomView)refreshSocialRoom(true);else if(soc&&!soc.profile)return;else refreshSocialState()},15000)}
function updateSocBadges(){const u=soc?.unread||{},count=Object.entries(u).filter(([k])=>k!=='feed').reduce((n,[,v])=>n+v,0)+(soc?.links||[]).filter(l=>l.to===soc.me&&l.status==='pending').length;for(const [id,n] of [['chat-badge',count],['feed-badge',u.feed||0]]){const b=$(id);b.textContent=n>99?'99+':String(n);b.hidden=!n}}
async function refreshSocialState(){const out=await socRequest('state',{},()=>{},true);if(out&&isSocial()){const before=JSON.stringify(soc);soc=out;updateSocBadges();if(!socRoom&&before!==JSON.stringify(out)&&socTab!=='settings'&&!document.activeElement?.matches('input,textarea'))renderSocial()}}
function releaseSocMedia(){for(const url of socMediaUrls)URL.revokeObjectURL(url);socMediaUrls=[]}
function stopSocRecording(){if(socRecording){socRecording.cancel=true;try{socRecording.rec.stop()}catch{}socRecording.stream.getTracks().forEach(t=>t.stop());clearTimeout(socRecording.timer);socRecording=null}}

const socStatus=t=>{$('social-status').textContent=t||''};
const socRoot=()=>$('social-content');
async function socRequest(action,fields={},onError=socStatus,background=false){
 if(!tg?.initData){if(!background)onError('Открой приложение заново из Telegram.');return null;}
 if(background){if(socBusy||socBackgroundBusy)return null;socBackgroundBusy=true}
 else{
  if(socBusy){if(!['state','delete'].includes(action)){onError('Подожди завершения предыдущего запроса.');return null}for(let i=0;i<80&&socBusy;i++)await new Promise(r=>setTimeout(r,100));if(socBusy){onError('Соединение занято. Попробуй ещё раз.');return null}}
  socBusy=true;socRequestVersion++;socStatus('');
 }
 const version=socRequestVersion;
 try{
  const r=await appFetch('/api/social',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...fields}),cache:'no-store'},background?12000:65000),out=await r.json();
  // A new tap/navigation invalidates an older background response.
  if(background&&(version!==socRequestVersion||socBusy||!isSocial()))return null;
  if(!r.ok){if(r.status===401||r.status===403&&action==='state'){soc=null;socRoot().replaceChildren();socStatus(out.error||'Открой приложение заново из Telegram.')}throw Error(out.error||'Ошибка соединения');}
  return out;
 }catch(e){if(!background)onError(e.message||'Нет соединения. Попробуй ещё раз.');return null}
 finally{if(background)socBackgroundBusy=false;else socBusy=false}
}
async function loadSocial(){
 const n=++socGeneration;const out=await socRequest('state');if(n!==socGeneration||!isSocial())return;
 if(out){soc=out;updateSocBadges();const target=socTarget;
  if(soc.profile){socTarget=null;if(target?.story){await loadStories(true);selectTab('home');if(storyData?.canPublish)openStoryPublisher();return}
   if(target?.peer){const link=soc.links.find(l=>l.person.id===target.peer&&l.status==='accepted');if(link){socTab='inbox';openSocialRoom({peer:target.peer,title:link.person.name},target.text);return}socTab='people';renderSocial(target.peer);return}}
  renderSocial()
 }else if(!soc)socRoot().replaceChildren(el('p','Не удалось открыть сообщество.','muted'),jbutton('Попробовать снова',loadSocial,'secondary'));
}
function socialPanel(title,description){const p=el('div',undefined,'panel social-panel');if(title)p.append(el('h2',title));if(description)p.append(el('p',description,'muted'));return p}
function socialButton(label,action,style='secondary'){return jbutton(label,action,style)}
async function socMut(action,fields={},after=loadSocial){if(await socRequest(action,fields))await after()}
function switchSocial(t){socTab=t;socRoom=null;socRoomView=null;socReply=null;stopSocRecording();releaseSocMedia();renderSocial()}
const chatIcon={club:'G.',hyrox:'H',strength:'S',nutrition:'N'};
const chatSubtitle={club:'Весь клуб',hyrox:'Бег и станции',strength:'Силовые тренировки',nutrition:'Обсуждение питания'};
function chatRow(title,sub,icon,action,unread=0,at=0){
 const b=socialButton('',action,'chat-row'),a=el('span',icon,'chat-avatar'),main=el('div',undefined,'chat-row-main'),name=el('strong',title),desc=el('small',sub||''),end=el('div',undefined,'chat-row-end');main.append(name,desc);
 if(at)end.append(el('time',date(at,dayKey(at)===dayKey(Date.now())?{hour:'2-digit',minute:'2-digit'}:{day:'numeric',month:'short'})));
 if(unread)end.append(el('b',String(Math.min(99,unread)),'chat-count'));
 b.append(a,main,end);return b
}
function renderSocial(focusPeer){
 if(!soc||!isSocial())return;const root=socRoot();root.replaceChildren();socRoomView=null;
 if(soc.banned){socialChrome('Сообщество');root.append(socialPanel('Доступ ограничен','Обратись к тренеру.'));return}
 if(!soc.profile){socialChrome('Gsport Club',{back:!!socTarget?.story});root.append(socialProfile());if(soc.owner)root.append(socialModeration());return}
 if(socRoom){renderSocialRoom();return}
 if(socTab==='settings'){socialChrome('Мой профиль',{back:true});root.append(socialProfile());if(soc.blocked.length){const p=socialPanel('Заблокированные');for(const person of soc.blocked)p.append(socialButton('Разблокировать '+person.name,()=>socMut('unblock',{peer:person.id})));root.append(p)}if(soc.owner)root.append(socialModeration());return}
 if(socTab==='feed'){openSocialRoom({room:'feed',title:'Лента'});return}
 if(socTab==='people'){
  socialChrome('Новый чат',{back:true});const search=el('input',undefined,'chat-search');search.type='search';search.placeholder='Найти человека';search.setAttribute('aria-label','Поиск спортсмена');root.append(search);
  const list=el('div',undefined,'chat-list');root.append(list);
  const draw=()=>{list.replaceChildren();const people=soc.people.filter(p=>(p.name+' '+p.focus).toLowerCase().includes(search.value.toLowerCase())).sort((a,b)=>(b.id===focusPeer)-(a.id===focusPeer));for(const p of people){const l=soc.links.find(l=>l.person.id===p.id);
    list.append(chatRow(p.name,l?.status==='pending'?'Запрос на общение':p.focus,p.name.slice(0,1).toUpperCase(),()=>{if(l?.status==='accepted')openSocialRoom({peer:p.id,title:p.name});else if(l?.status==='pending'&&l.to===soc.me)journalConfirm('Принять запрос от '+p.name+'?',()=>socMut('respond',{peer:p.id,accept:true},async()=>{await loadSocial();openSocialRoom({peer:p.id,title:p.name})}));else if(!l)journalConfirm('Пригласить '+p.name+' в личный чат?',()=>socMut('request',{peer:p.id}));else socStatus('Запрос уже отправлен.')}));}
   if(!people.length)list.append(el('p','Никого не найдено.','chat-empty'))};search.addEventListener('input',draw);draw();return
 }
 socialChrome('Чаты',{add:true});const search=el('input',undefined,'chat-search');search.type='search';search.placeholder='Поиск по чатам';search.setAttribute('aria-label','Поиск по чатам');root.append(search);
 const requests=soc.links.filter(l=>l.status==='pending'&&l.to===soc.me),outgoing=soc.links.filter(l=>l.status==='pending'&&l.from===soc.me);
 if(requests.length||outgoing.length)root.append(chatRow('Запросы на общение',requests.length?'Новые приглашения':'Ожидают ответа','↗',()=>switchSocial('requests'),requests.length));
 if(socTab==='requests'){
  root.replaceChildren();socialChrome('Запросы',{back:true});
  for(const l of requests){const p=el('div',undefined,'request-card');p.append(el('strong',l.person.name),el('small',l.person.focus));const r=el('div',undefined,'social-actions');r.append(socialButton('Принять',()=>socMut('respond',{peer:l.person.id,accept:true},async()=>{await loadSocial();openSocialRoom({peer:l.person.id,title:l.person.name})}),'primary'),socialButton('Скрыть',()=>socMut('respond',{peer:l.person.id,accept:false})));p.append(r);root.append(p)}
  for(const l of outgoing)root.append(chatRow(l.person.name,'Ожидает ответа',l.person.name.slice(0,1),()=>socStatus('Запрос отправлен')));
  if(!requests.length&&!outgoing.length)root.append(el('p','Нет запросов.','chat-empty'));return
 }
 const rows=Object.entries(soc.groups).filter(([k])=>k!=='feed').map(([k,title])=>({key:k,title,icon:chatIcon[k],room:{room:k,title},fallback:chatSubtitle[k]}));
 for(const l of soc.links.filter(l=>l.status==='accepted'))rows.push({key:l.key,title:l.person.name,icon:l.person.name.slice(0,1).toUpperCase(),room:{peer:l.person.id,title:l.person.name},fallback:l.person.focus});
 rows.sort((a,b)=>(soc.previews?.[b.key]?.at||0)-(soc.previews?.[a.key]?.at||0));
 const list=el('div',undefined,'chat-list');root.append(list);
 const draw=()=>{list.replaceChildren();for(const x of rows.filter(x=>x.title.toLowerCase().includes(search.value.toLowerCase()))){const p=soc.previews?.[x.key],sub=p?(x.room.room?p.name+': ':'')+p.text:x.fallback;list.append(chatRow(x.title,sub,x.icon,()=>openSocialRoom(x.room),soc.unread?.[x.key]||0,p?.at||0))}};search.addEventListener('input',draw);draw()
}
function socialProfile(){
 const p=el('div',undefined,'club-join');p.append(el('div','G.','join-mark'),el('h2',soc.profile?'Профиль сообщества':'Добро пожаловать в клуб'));
 const f=el('form',undefined,'hy-form'),name=jfield('Имя','text',soc.profile?.name||tg?.initDataUnsafe?.user?.first_name||'',{maxLength:28,placeholder:'Как к тебе обращаться?'}),focus=jfield('Спорт (необязательно)','text',soc.profile?.focus||'',{maxLength:40,required:false,placeholder:'Например, HYROX'});
 if(!soc.profile)p.append(el('p','Общайся со спортсменами, делись историями и достижениями.','muted'));
 const notice=el('p','Имя и публикации видны только участникам клуба. Сообщения хранятся до 30 дней. Нажимая кнопку, ты соглашаешься с этим.','join-notice');
 const submit=submitButton(soc.profile?'Сохранить':'Вступить в клуб');f.append(name.wrap);if(soc.profile)f.append(focus.wrap);f.append(notice,submit);f.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;try{await socMut('join',{name:name.input.value,focus:focus.input.value.trim()||'Фитнес',confirm:true},async()=>{storyData=null;socTab=tab==='feed'?'feed':'inbox';await loadSocial()})}finally{submit.disabled=false}});p.append(f);
 if(soc.profile)p.append(socialButton('Удалить профиль сообщества',()=>journalConfirm('Удалить профиль, свои сообщения и личные чаты? Истории перестанут быть видны участникам.',()=>socMut('leave',{confirm:true},async()=>{storyData=null;socRoom=null;await loadSocial()})),'text-button'));return p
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
function setReply(m){socReply=m;const v=socRoomView;if(!v)return;v.reply.replaceChildren(el('span',(v.room.room==='feed'?'Комментарий к ':'Ответ: ')+(m.author?.name||'Публикация')+' · '+(m.text||socKind(m.media)).slice(0,80)),socialButton('✕',()=>{socReply=null;v.reply.hidden=true},'text-button'));v.reply.hidden=false;v.input.focus();if(v.room.room==='feed')v.input.scrollIntoView({block:'center',behavior:'smooth'})}
function ownPostDelete(m,bubble){
 const area=el('div',undefined,'post-delete-area'),button=socialButton('Удалить',()=>{button.hidden=true;confirm.hidden=false},'post-delete-button');
 button.setAttribute('aria-label',m.isReply?'Удалить свой комментарий':'Удалить свою публикацию');
 const confirm=el('div',undefined,'post-delete-confirm');confirm.hidden=true;
 const label=el('span',m.isReply?'Удалить комментарий?':'Удалить публикацию со всеми вложениями?');
 const error=el('span',undefined,'post-delete-error');error.hidden=true;error.setAttribute('role','alert');
 const cancel=socialButton('Отмена',()=>{confirm.hidden=true;button.hidden=false;error.hidden=true},'secondary');
 const yes=socialButton('Удалить',async()=>{
  if(yes.disabled)return;yes.disabled=cancel.disabled=true;yes.textContent='Удаляем…';error.hidden=true;
  const v=socRoomView;
  try{const out=await socRequest('delete',{message:m.id},message=>{error.textContent=message;error.hidden=false});if(!out?.ok)return;if(socReply?.id===m.id){socReply=null;if(v)v.reply.hidden=true}
   // Remove only after the server confirms the deletion, then sync the feed.
   bubble.remove();if(v===socRoomView){v.signature=null;await refreshSocialRoom();socStatus(out.attachmentsRemoved===false?'Публикация удалена из ленты; очистка файла ожидается.':'Публикация удалена.')}
  }finally{yes.disabled=cancel.disabled=false;yes.textContent='Удалить'}
 },'post-delete-yes');
 confirm.append(label,cancel,yes,error);area.append(button,confirm);return area
}
function socBubble(m,feed=false){
 const bubble=el('article',undefined,feed?'feed-post':'social-message'+(m.mine?' mine':'')),meta=el('div',undefined,'social-meta'),who=el('div',undefined,'soc-person-meta');
 if(feed||!m.mine){if(feed)who.append(el('span',(m.author?.name||'G').slice(0,1).toUpperCase(),'soc-mini-avatar'));who.append(el('strong',m.mine?'Вы':m.author?.name||'Участник'))}
 const menu=el('details',undefined,'message-menu'),toggle=el('summary','⋯');toggle.setAttribute('aria-label','Действия');menu.append(toggle);
 const options=el('div',undefined,'message-options');
 if(!feed||!m.isReply)options.append(socialButton(feed?'Комментировать':'Ответить',()=>{menu.open=false;setReply(m)},'text-button'));
 if(!feed)for(const [key,label] of [['like','♥ Нравится'],['fire','🔥 Огонь']])options.append(socialButton(label,()=>socMut('react',{message:m.id,reaction:m.myReaction===key?null:key},()=>refreshSocialRoom()),'text-button'));
 if(!(feed&&m.mine))options.append(socialButton(m.mine?'Удалить':'Пожаловаться',()=>journalConfirm(m.mine?'Удалить сообщение?':'Отправить выбранное сообщение тренеру?',()=>socMut(m.mine?'delete':'report',{message:m.id},()=>refreshSocialRoom())),'text-button'));menu.append(options);if(feed&&m.mine&&!options.children.length)menu.hidden=true;
 meta.append(who,el('small',date(m.at,{hour:'2-digit',minute:'2-digit'})),menu);bubble.append(meta);
 if(m.reply&&!feed)bubble.append(el('div',m.reply.name+' · '+(m.reply.text||'Медиа'),'soc-quote'));
 if(m.text)bubble.append(el('p',m.text));
 if(m.thumbnail){const img=el('img',undefined,'feed-thumb');img.alt='Фото участника';img.src='data:image/jpeg;base64,'+m.thumbnail;const preview=socialButton('',()=>{const holder=socMediaButton(m.id,m.media);preview.replaceWith(holder);holder.querySelector('button')?.click()},'media-preview');preview.setAttribute('aria-label','Открыть фото');preview.append(img);bubble.append(preview)}else if(m.media)bubble.append(socMediaButton(m.id,m.media));
 if(feed||m.likes||m.fire){const actions=el('div',undefined,'soc-message-actions');for(const [key,label,num] of [['like','♡',m.likes],['fire','🔥',m.fire]])if(feed||num)actions.append(socialButton(label+(num?' '+num:''),()=>socMut('react',{message:m.id,reaction:m.myReaction===key?null:key},()=>refreshSocialRoom()),'soc-reaction'+(m.myReaction===key?' active':'')));if(feed&&!m.isReply)actions.append(socialButton('Комментарий',()=>setReply(m),'text-button'));bubble.append(actions)}
 if(feed&&m.mine)bubble.append(ownPostDelete(m,bubble));
 return bubble
}
async function refreshSocialRoom(automatic=false){
 const v=socRoomView;if(!v||!isSocial()||socBusy)return;
 // Skip polling entirely while the user is inspecting media or a confirmation.
 const canRefresh=()=>!v.list.querySelector('audio,video,.social-media img,details[open],.post-delete-confirm:not([hidden])');
 if(automatic&&!canRefresh())return;
 const result=await socRequest('messages',v.room,automatic?()=>{}:socStatus,automatic);if(v!==socRoomView||!result)return;
 const signature=JSON.stringify(result.messages),changed=signature!==v.signature;
 const canRender=!automatic||canRefresh();
 if(changed&&canRender){
  const wasNearBottom=v.list.scrollHeight-v.list.scrollTop-v.list.clientHeight<100;const oldTop=v.list.scrollTop;v.signature=signature;releaseSocMedia();v.list.replaceChildren();const feed=v.room.room==='feed';
  if(feed){const top=result.messages.filter(m=>!m.isReply).reverse();for(const m of top){const card=socBubble(m,true),comments=result.messages.filter(c=>c.reply?.id===m.id);if(comments.length){const block=el('div',undefined,'feed-comments');block.append(el('small','Комментарии · '+comments.length));for(const c of comments)block.append(socBubble(c,true));card.append(block)}v.list.append(card)}if(!top.length)v.list.append(el('p','Поделись первым результатом клуба.','muted'))}
  else{for(const m of result.messages)v.list.append(socBubble(m));if(!result.messages.length)v.list.append(el('p','Начни разговор первым.','muted'));v.list.scrollTop=wasNearBottom||!automatic?v.list.scrollHeight:oldTop}
 }
 if(!automatic||changed&&canRender){const read=await socRequest('read',v.room,automatic?()=>{}:socStatus,automatic);if(read&&soc&&result.room){soc.unread||={};soc.unread[result.room]=0;updateSocBadges()}}
}
const socReadFile=file=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('Не удалось прочитать файл'));r.readAsDataURL(file)});
async function prepareSocMedia(file){if(!file)return null;if(file.type.startsWith('image/'))return {type:'image/jpeg',data:await jpegData(file)};const type=file.type.split(';')[0];if(file.size>1500000||!['video/mp4','audio/mp4','audio/ogg','audio/webm','audio/mpeg'].includes(type))throw Error('До 1,5 МБ: MP4, OGG, WebM или MP3.');return {type,data:await socReadFile(file)}}
async function recordSocVoice(v){
 if(socRecording){socRecording.rec.stop();return}
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){socStatus('Запись недоступна в этом Telegram. Выбери готовый аудиофайл.');return}
 try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});if(v!==socRoomView){stream.getTracks().forEach(t=>t.stop());return}
 const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));if(!mime){stream.getTracks().forEach(t=>t.stop());throw Error('Формат записи не поддерживается.')}
 let rec;try{rec=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:32000})}catch(e){stream.getTracks().forEach(t=>t.stop());throw e}const parts=[],r={rec,stream,cancel:false,timer:null};socRecording=r;v.mic.textContent='■';
 rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};rec.onstop=()=>{clearTimeout(r.timer);stream.getTracks().forEach(t=>t.stop());if(socRecording===r)socRecording=null;v.mic.textContent='🎙';if(r.cancel||v!==socRoomView)return;v.recorded=new Blob(parts,{type:mime.split(';')[0]});v.file.value='';v.hint.textContent='Голосовое готово к отправке';v.hint.hidden=false;v.cancel.hidden=false};
 rec.start();r.timer=setTimeout(()=>{if(rec.state!=='inactive')rec.stop()},45000);socStatus('Запись до 45 секунд. Нажми ■ для остановки.');
 }catch(e){socStatus('Не удалось начать запись. Можно выбрать аудиофайл.')}
}
async function renderSocialRoom(prefill=''){
 if(!socRoom)return;const room=socRoom,root=socRoot();socRoomView=null;stopSocRecording();releaseSocMedia();root.replaceChildren();const feed=room.room==='feed';
 socialChrome(room.title,{back:!feed,add:feed,room:!feed});
 if(room.peer){const menu=el('details',undefined,'chat-room-menu');menu.append(el('summary','⋯'),socialButton('Заблокировать',()=>journalConfirm('Закрыть личный чат и скрыть публикации?',()=>socMut('block',{peer:room.peer},async()=>{socRoom=null;socRoomView=null;await loadSocial()})),'text-button'));root.append(menu)}
 const list=el('div',undefined,feed?'feed-list':'social-messages');list.append(el('p','Загрузка…','muted'));
 const form=el('form',undefined,'social-composer'),reply=el('div',undefined,'soc-reply'),row=el('div',undefined,'social-compose'),input=el('textarea');reply.hidden=true;input.placeholder=feed?'Что нового?':'Сообщение';input.value=prefill;input.maxLength=700;input.rows=1;input.setAttribute('aria-label','Сообщение');
 const file=el('input');file.type='file';file.accept='image/jpeg,image/png,image/webp,video/mp4,audio/mp4,audio/ogg,audio/webm,audio/mpeg';file.hidden=true;
 const attach=socialButton('＋',()=>file.click(),'soc-tool'),mic=socialButton('🎙',()=>recordSocVoice(v),'soc-tool'),send=submitButton('➤');attach.setAttribute('aria-label','Прикрепить файл');mic.setAttribute('aria-label','Запись голоса');send.setAttribute('aria-label',feed?'Опубликовать':'Отправить');
 const hint=el('p','','media-hint'),cancel=socialButton('✕',()=>{v.recorded=null;file.value='';hint.hidden=true;cancel.hidden=true},'text-button');hint.hidden=true;cancel.hidden=true;
 row.append(attach,input,mic,send);form.append(reply,row,file,hint,cancel);if(feed)root.append(form,list);else root.append(list,form);
 const v={room,list,input,reply,file,mic,hint,cancel,recorded:null,signature:null,pendingSend:null};socRoomView=v;
 file.addEventListener('change',()=>{v.recorded=null;hint.textContent=file.files[0]?'Прикреплено: '+file.files[0].name:'';hint.hidden=!file.files.length;cancel.hidden=hint.hidden});
 form.addEventListener('submit',async e=>{e.preventDefault();if(socBusy||socRecording||send.disabled)return;const selected=v.recorded||file.files[0];if(!selected&&!input.value.trim())return;
 const transmit=async()=>{
  if(send.disabled||v!==socRoomView)return;
  const text=input.value,replyId=socReply?.id||null,old=v.pendingSend;
  if(!old||old.text!==text||old.replyId!==replyId||old.selected!==selected)v.pendingSend={text,replyId,selected,nonce:nonce()};
  const id=v.pendingSend.nonce;
  send.disabled=input.disabled=attach.disabled=mic.disabled=cancel.disabled=true;
  try{
   const media=await prepareSocMedia(selected),thumbnail=media?.type==='image/jpeg'?await photoThumb(selected):null;
   if(v!==socRoomView)return;
   const out=await socRequest('send',{...room,text,nonce:id,...(media?{media,confirmMedia:true,thumbnail}:{}),...(replyId?{reply:replyId}:{})});
   // Keep the same nonce and draft after an uncertain network failure.
   if(out?.ok&&v===socRoomView){v.pendingSend=null;input.value='';file.value='';v.recorded=null;hint.hidden=true;cancel.hidden=true;socReply=null;reply.hidden=true;await refreshSocialRoom()}
  }catch(e){socStatus(e.message)}finally{send.disabled=input.disabled=attach.disabled=mic.disabled=cancel.disabled=false}
 };
 if(selected)journalConfirm('Отправить файл? Подтверди, что у тебя есть право поделиться им.',transmit);else await transmit()});
 await refreshSocialRoom()
}
$('social-back').addEventListener('click',()=>{if(!soc?.profile&&socTarget?.story){socTarget=null;selectTab('home');return}switchSocial(tab==='feed'?'feed':'inbox')});
$('social-new').addEventListener('click',()=>{if(tab==='feed'){socRoomView?.input.focus();return}if(soc?.profile)switchSocial('people')});
$('social-refresh').addEventListener('click',()=>socRoomView?refreshSocialRoom():loadSocial());
$('social-profile-link').addEventListener('click',()=>{socTarget={settings:true};selectTab('social')});
function joinForStory(){socTarget={story:true};selectTab('social')}
function replyToStory(peer,text){socTarget={peer,text};closeStory();selectTab('social')}

// Low-frequency in-app alerts when the app remains open on another screen.
// No background push or AI calls; discard response if navigation changed.
let socBadgeBusy=false;
async function refreshPassiveBadge(){if(!tg?.initData||!data||isSocial()||document.hidden||socBusy||socBadgeBusy)return;socBadgeBusy=true;try{const r=await appFetch('/api/social',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action:'state'}),cache:'no-store'},12000);if(!r.ok||isSocial())return;const out=await r.json();if(!isSocial()){soc=out;updateSocBadges()}}catch{}finally{socBadgeBusy=false}}
setInterval(refreshPassiveBadge,60000);
if(tg?.initData)setTimeout(refreshPassiveBadge,2000);
