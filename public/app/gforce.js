'use strict';
(()=>{
 const panel=document.getElementById('gf-panel');
 if(!panel)return;
 const body=document.getElementById('gf-body'),note=document.getElementById('gf-note');
 let pending=false;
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
  if(!v.clients.length)add(list,'p','Здесь появятся заявки из профилей участников клуба.');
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
  return r.stats?'Доступ до '+time(r.until):'Ждём подтверждения сервера';
 }
 function client(v){
  const r=v.mine;
  if(!v.allowed&&!r?.pending){add(card('Доступ для участников'),'p','Для подключения нужен активный профиль клуба.');return}
  if(!r){
   if(!v.online)return;
   const box=card('Пробный доступ · 72 часа');
   add(box,'p','В WireGuard нажми «+» → «Создать с нуля». Создай пару ключей для нового профиля. Скопируй только публичный ключ телефона. Приватный ключ остаётся на телефоне.');
   const i=input(box,'Публичный ключ телефона');
   add(box,'p','Отправляя заявку, ты соглашаешься на хранение публичного ключа, кода профиля и статистики подключения. Администратор увидит заявку. Пробный срок начнётся после одобрения. Без автосписаний.');
   button(box,'Отправить заявку',()=>send('apply',{key:i.value.trim(),consent:true}),'gf-primary');return;
  }
  const box=card(describe(r,v));
  if(r.pending){button(box,'Отменить заявку',()=>send('cancel',{rev:r.rev}));return}
  counts(box,r.stats);
  if(r.pub){
   const help=card('Настройки WireGuard');
   add(help,'p','На том же телефоне укажи поля интерфейса и добавь пир. Нажми на значение для выделения.');
   for(const [name,value] of [['Адреса',r.ip],['DNS','1.1.1.1, 8.8.8.8'],['MTU','1280'],['Пир · публичный ключ сервера',r.pub],['Конечная точка',r.endpoint],['Разрешённые IP','0.0.0.0/0, ::/0'],['Постоянное соединение, сек','25']]){
    add(help,'p',name);add(help,'code',value);
   }
   add(help,'p','Сохрани профиль и включи его в WireGuard. Сервер поддерживает выход по IPv4.');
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
  if(v.admin)admin(v);else client(v);
 }
 async function send(op='view',extra={}){
  if(pending)return;
  pending=true;note.textContent='Проверяем доступ…';
  for(const b of body.querySelectorAll('button'))b.disabled=true;
  try{
   const res=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'vpn',op,...extra})});
   const v=await res.json();if(!res.ok)throw Error(v.error||'Не удалось загрузить доступ');
   if(panel.open)render(v);
   note.textContent=op==='view'?'':op==='pair'?'Код сохранён. Обнови через минуту.':'Сохранено. Обнови через минуту.';
  }catch(e){note.textContent=e.message;if(!body.childElementCount)button(body,'Повторить',()=>send())}
  finally{pending=false;for(const b of body.querySelectorAll('button'))b.disabled=false}
 }
 panel.addEventListener('toggle',()=>{body.replaceChildren();note.textContent='';if(panel.open)send()});
})();
