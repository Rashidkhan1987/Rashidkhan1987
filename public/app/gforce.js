'use strict';
(()=>{
 const panel=document.getElementById('gf-panel');
 if(!panel)return;
 const body=document.getElementById('gf-body'),note=document.getElementById('gf-note');
 let pending=false,opened=false;
 function add(box,tag,text='',cls=''){
  const el=document.createElement(tag);el.className=cls;el.textContent=text;box.append(el);return el;
 }
 function card(title,parent=body){
  const el=add(parent,'div','','gf-box');add(el,'strong',title);return el;
 }
 function button(box,title,fn,cls=''){
  const b=add(box,'button',title,cls);b.type='button';b.onclick=fn;return b;
 }
 const time=ms=>new Date(ms).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
 function counts(box,s){
  if(!s)return;
  add(box,'p',s.seen?'Последнее соединение · '+time(s.seen):'Подключений пока нет');
  add(box,'p','Получено '+(s.tx/1048576).toFixed(1)+' МиБ · отправлено '+(s.rx/1048576).toFixed(1)+' МиБ с запуска подключения');
 }
 function input(box,title,secret=false){
  const label=add(box,'label',title),i=add(label,'input');
  i.type=secret?'password':'text';i.autocomplete='off';i.autocapitalize='none';i.spellcheck=false;i.maxLength=secret?32:44;
  return i;
 }
 function action(box,title,op,r,cls=''){
  button(box,title,()=>{if(window.confirm(title+'?'))send(op,{code:r.code,rev:r.rev})},cls);
 }
 function admin(v){
  if(!v.paired){
   const box=card('Связать сервер');
   add(box,'p','Запусти модуль GForce на сервере в Амстердаме. Введи его секретный код здесь один раз. Никому не пересылай этот код.');
   const i=input(box,'Код сервера',true);
   button(box,'Связать',()=>send('pair',{pin:i.value.trim()}),'gf-primary');
  }else{
   const box=card('Мой телефон');counts(box,v.personal);
   if(!v.personal)add(box,'p','Нет свежих данных. Личный профиль WireGuard работает независимо.');
   if(!v.online)action(box,'Сбросить привязку клиентского сервера','reset',v,'gf-danger');
  }
  const list=card('Управление доступом');
  const active=v.clients.filter(r=>r.granted&&r.stats).length;
  add(list,'p','Заявок · '+v.clients.filter(r=>r.pending).length+'  /  Подтверждено сервером · '+active);
  if(!v.clients.length)add(list,'p','Здесь появятся заявки на VPN. Сверь код с клиентом перед одобрением.');
  for(const r of v.clients){
   const box=card((r.label||'Участник')+' · '+r.code.slice(0,8));
   add(box,'p',r.pending?'Заявка от '+time(r.created):describe(r,v));
   counts(box,r.stats);
   if(!r.eligible)add(box,'p','Профиль клуба неактивен');
   if(v.online&&r.eligible)action(box,r.pending?'Открыть на 72 часа':'Продлить на 30 дней',r.pending?'trial':'extend',r,'gf-primary');
   if(r.pending||r.granted)action(box,r.pending?'Отклонить заявку':'Отключить доступ',r.pending?'reject':'stop',r,'gf-danger');
  }
 }
 function describe(r,v){
  if(r.pending)return 'Заявка у администратора';
  if(!v.online)return 'Нет свежих данных сервера';
  if(!r.granted)return r.removing?'Отключаем на сервере':'Доступ завершён';
  if(r.configured===false)return 'Доступ одобрен до '+time(r.until);
  return r.stats?'Доступ до '+time(r.until):'Ждём подтверждения сервера';
 }
 function client(v){
  const r=v.mine;
  if(r&&!v.allowed&&!r.pending){add(card('Доступ приостановлен'),'p','Обратись к администратору для проверки старого профиля.');return}
  if(!r){
   const box=card('Пробный доступ · 72 часа');
   add(box,'p','После одобрения скачай готовый файл и открой его в WireGuard. Срок начнётся с одобрения. Без автосписаний.');
   button(box,'Получить VPN',()=>send('request',{consent:true}),'gf-primary');
   add(box,'p','Нажимая кнопку, ты соглашаешься на хранение кода профиля, публичного ключа и статистики подключения. Заявку увидит администратор.');return;
  }
  const box=card(describe(r,v));
  if(r.pending){add(box,'p','Код заявки · '+r.code.slice(0,8));button(box,'Отменить заявку',()=>send('cancel',{rev:r.rev}));return}
  counts(box,r.stats);
  if(r.ticket){
   const expires=Number(r.ticket.split('.')[3]);
   const open=()=>{
    if(Date.now()>=expires){note.textContent='Обнови раздел, чтобы получить новую ссылку.';return}
    if(r.configured&&!window.confirm('Заменить профиль? После создания нового файла старый перестанет работать.'))return;
    const url=new URL('/app/wireguard.html',location.origin);
    url.hash=r.ticket;
    try{
     tg.openLink(url.href);
     opened=true;
     note.textContent='После загрузки обнови раздел. Подключение может занять до двух минут.';
    }catch{note.textContent='Обнови Telegram и открой приложение заново.'}
   };
   if(!r.configured)add(box,'p','Скачай файл на этом телефоне. В WireGuard нажми «+» → «Импорт из файла» и выбери GForce.conf.');
   else add(box,'p','Если файл уже скачан, импортируй его в WireGuard. При замене старый профиль отключится.');
   button(box,r.configured?'Заменить профиль':'Скачать профиль',open,r.configured?'':'gf-primary');
   add(box,'p','Не пересылай ссылку или файл. Ссылка действует 5 минут.');
  }
  if(!r.granted&&v.online)add(box,'p','Для продления свяжись с администратором клуба.');
 }
 function render(v){
  body.replaceChildren();
  const head=add(body,'div','','gf-box gf-head');
  add(head,'span',v.admin?'Кабинет администратора':'Личный доступ','gf-tag');
  add(head,'strong','Амстердам · WireGuard');
  add(head,'p',v.online?'Данные сервера · '+time(v.at):'Сервер управления пока недоступен. Новые подключения приостановлены.');
  button(head,'Обновить',()=>send());
  if(!v.admin&&v.mine?.granted)installLinks();
  if(v.admin)admin(v);else client(v);
  if(v.admin||!v.mine?.granted)installLinks();
 }
 function installLinks(){
  const box=card('Скачать WireGuard');
  const row=add(box,'div','','gf-stores');
  for(const [name,device,url] of [['App Store','iPhone и iPad','https://apps.apple.com/app/wireguard/id1441195209'],['Google Play','Android','https://play.google.com/store/apps/details?id=com.wireguard.android']]){
   const a=add(row,'a',name);
   a.href=url;a.target='_blank';a.rel='noopener noreferrer';
   add(a,'span',device+' ↗');
   a.onclick=e=>{if(typeof tg?.openLink==='function'){try{tg.openLink(url);e.preventDefault()}catch{}}};
  }
  if(tg?.platform==='ios'||/iPhone|iPad|iPod/i.test(navigator.userAgent))add(box,'p','На iPhone открой GForce.conf, нажми «Поделиться» → «Сохранить в Файлы». В WireGuard нажми «+» и выбери импорт из файла.');
 }
 async function send(op='view',extra={}){
  if(pending)return;
  pending=true;note.textContent='Проверяем доступ…';
  for(const b of body.querySelectorAll('button'))b.disabled=true;
  try{
   const res=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'vpn',op,...extra})});
   const v=await res.json();if(!res.ok)throw Error(v.error||'Не удалось загрузить доступ');
   if(panel.open)render(v);
   note.textContent=op==='view'?'':op==='request'?'Заявка отправлена. После одобрения вернись сюда.':op==='pair'?'Код сохранён. Обнови через минуту.':'Сохранено. Обнови через минуту.';
  }catch(e){note.textContent=e.message;if(!body.childElementCount)button(body,'Повторить',()=>send())}
  finally{pending=false;for(const b of body.querySelectorAll('button'))b.disabled=false}
 }
 document.addEventListener('visibilitychange',()=>{
  if(opened&&!document.hidden&&panel.open&&!pending){opened=false;send()}
 });
 panel.addEventListener('toggle',()=>{body.replaceChildren();note.textContent='';if(panel.open)send()});
})();
