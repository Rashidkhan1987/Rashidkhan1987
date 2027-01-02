'use strict';
(()=>{
 const panel=document.getElementById('gf-panel');
 if(!panel)return;
 const body=document.getElementById('gf-body'),note=document.getElementById('gf-note');
 let pending=false,opened=false,stopRemaining=null;
 const clearRemaining=()=>{stopRemaining?.();stopRemaining=null};
 let page='clients',focusReturn,filter='all',query='',readThrough=0,selectedRegion=null,myRegion=null;
 const places={jp:['🇯🇵','Япония','Токио'],nl:['🇳🇱','Нидерланды','Амстердам'],sg:['🇸🇬','Сингапур','Сингапур'],de:['🇩🇪','Германия','Франкфурт']};
 const country=region=>places[region]?.[1]||places.nl[1];
 const usable=v=>(v.regions||[{region:'nl',online:v.online}]).find(r=>r.region===selectedRegion&&r.online);
 const probing=new WeakMap();
 async function measure(box,region){
  const previous=probing.get(box);previous?.abort();
  const controller=new AbortController();probing.set(box,controller);
  box.classList.remove('gf-ping-fast','gf-ping-mid','gf-ping-slow');
  if(!region.online){box.textContent='—';return}
  if(!region.probe){box.textContent='Пинг —';box.title='HTTPS-проверка ещё не настроена';return}
  box.textContent='…';box.title='Измеряем задержку HTTPS';
  const run=async()=>{
   const start=performance.now(),attempt=new AbortController(),timer=setTimeout(()=>attempt.abort(),3500);
   const abort=()=>attempt.abort();controller.signal.addEventListener('abort',abort,{once:true});
   if(controller.signal.aborted)attempt.abort();
   try{
    const response=await fetch(region.probe,{mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:attempt.signal});
    if(!response.ok||await response.text()!=='GForce')throw Error();
    return Math.round(performance.now()-start);
   }finally{clearTimeout(timer);controller.signal.removeEventListener('abort',abort)}
  };
  try{
   await run(); // DNS/TLS warmup is deliberately excluded
   const samples=[];
   for(let i=0;i<3&&!controller.signal.aborted;i++){
    try{samples.push(await run())}catch{}
   }
   if(!box.isConnected||probing.get(box)!==controller||controller.signal.aborted)return;
   if(!samples.length)throw Error();
   samples.sort((a,b)=>a-b);
   const ms=samples.length===2?Math.round((samples[0]+samples[1])/2):samples[Math.floor(samples.length/2)];
   box.textContent=ms+' мс';box.title='HTTPS-задержка с устройства';
   box.classList.add(ms<100?'gf-ping-fast':ms<200?'gf-ping-mid':'gf-ping-slow');
  }catch{if(box.isConnected&&probing.get(box)===controller&&!controller.signal.aborted){box.textContent='Нет замера';box.title='Сервер не ответил по HTTPS. Можно повторить проверку.'}}
 }
 function regions(v,parent=body){
  const box=card('Локации VPN',parent),rows=add(box,'div','','gf-regions');
  const all=v.regions||[{region:'nl',online:v.online,paired:true}];
  if(!all.some(r=>r.region===selectedRegion&&r.online))selectedRegion=all.find(r=>r.online)?.region||null;
  const controls=[],probes=[];
  for(const region of all){
   const [flag,name,city]=places[region.region]||places.nl;
   const row=button(rows,'',()=>{
    if(!region.online||v.admin)return;
    selectedRegion=region.region;
    for(const [r,b] of controls)b.setAttribute('aria-pressed',String(r.region===selectedRegion));
   },'gf-region');
   controls.push([region,row]);
   row.setAttribute('aria-pressed',String(!v.admin&&region.region===selectedRegion&&region.online));
   row.setAttribute('aria-disabled',String(!region.online||v.admin));
   add(row,'span',flag,'gf-flag');
   const label=add(row,'span','','gf-region-label');add(label,'strong',name);add(label,'small',city);
   const meta=add(row,'span','','gf-region-meta');
   const ping=add(meta,'strong','','gf-ping');
   ping.setAttribute('aria-live','polite');probes.push([ping,region]);
   measure(ping,region);
   add(meta,'small',region.online?'Доступен':region.paired?'Нет связи':'Не подключён');
  }
  button(box,'Обновить пинг',()=>{for(const [el,r] of probes)measure(el,r)});
  if(!v.admin)add(box,'p','Задержка измеряется с этого устройства по HTTPS. Включённый VPN может влиять на результат.','gf-fine');
  else add(box,'p','Задержка измеряется с твоего устройства. Для замера нужен HTTPS endpoint на сервере.','gf-fine');
  return box;
 }
 function regionAdmin(v,parent){
  for(const r of v.regions||[]){
   if(r.region==='nl'&&!r.paired)continue;
   const box=fold(country(r.region)+' · '+(r.online?'на связи':r.paired?'нет связи':'не подключён'),parent);
   if(!r.paired){
    const i=input(box,'Отдельный код сервера',true);
    button(box,'Связать сервер',()=>send('pair_region',{region:r.region,pin:i.value.trim()}),'gf-primary');
   }else{
    if(r.online)add(box,'p','Отчёт · '+time(r.at));
    const i=input(box,'HTTPS-адрес для пинга');i.maxLength=250;i.placeholder='Автоматически по IP';i.value=r.customProbe||'';
    if(r.probe&&!r.customProbe)add(box,'p','Автоадрес · '+r.probe,'gf-fine');
    button(box,'Сохранить адрес пинга',()=>send('probe',{region:r.region,probe:i.value.trim()}));
    if(r.region!=='nl'&&!r.online)button(box,'Сбросить привязку',()=>{if(window.confirm('Сбросить привязку '+country(r.region)+'?'))send('reset_region',{region:r.region,rev:r.rev})},'gf-danger');
   }
  }
 }
 let followUp,watchClient=false,checks=0,lastResumeAt=0;
 const recentPeer=(d,v)=>!!(v.online&&d.stats?.seen&&Math.abs(v.now-d.stats.seen)<180000);
 function stopCheck(){
  clearTimeout(followUp);checks=0;
  if(note.dataset.check){note.textContent='';delete note.dataset.check}
 }
 function schedule(v){
  const devices=v.mine?.devices.filter(d=>d.configured)||[];
  watchClient=!v.admin&&(v.restorePending||v.allowed&&v.mine?.granted&&devices.length>0);
  if(v.restorePending)return;
  if(!watchClient||!checks||document.hidden||typeof gsTickers!=='undefined'&&!gsTickers.visible()||!v.online||devices.every(d=>recentPeer(d,v)))return;
  const delay=Math.min(70000,Math.max(15000,70000-(v.now-v.at||0)));
  note.dataset.check='1';
  note.textContent='Ждём отчёт сервера. Проверим связь автоматически.';
  followUp=setTimeout(()=>{
   if(panel.open&&!document.hidden&&(typeof gsTickers==='undefined'||gsTickers.visible())&&!pending&&checks)return send('view',{},checks-1);
  },delay);
 }
 body.addEventListener('pointerdown',stopCheck);
 body.addEventListener('keydown',stopCheck);
 const refresh=document.getElementById('gf-refresh');
 function showPanel(e){
  if(panel.open)return;
  focusReturn=e.currentTarget;page='clients';filter='all';query='';activeFold='';
  panel.showModal();panel.scrollTop=0;
  document.documentElement.classList.add('gf-modal');
  send();
 }
 for(const id of ['gf-local','gf-profile'])document.getElementById(id)?.addEventListener('click',showPanel);
 document.getElementById('gf-back').onclick=()=>panel.close();
 refresh.onclick=()=>send();
 panel.addEventListener('close',()=>{
  document.documentElement.classList.remove('gf-modal');
  stopCheck();watchClient=false;clearRemaining();opened=false;lastResumeAt=0;body.replaceChildren();note.textContent='';
  focusReturn?.focus({preventScroll:true});
 });
 const ios=tg?.platform==='ios'||/iPhone|iPad|iPod/i.test(navigator.userAgent);
 const android=!ios&&(tg?.platform?.startsWith('android')||/Android/i.test(navigator.userAgent));
 function remaining(box,r,v){
  const line=add(box,'p','','gf-rest'),start=Date.now();
  function tick(){
   const left=r.until-(v.now||start)-(Date.now()-start),mins=Math.ceil(left/60000);
   line.textContent=left<=0?'Срок истёк. Обнови раздел.':(left<=86400000?'Срок истекает · осталось ':'Осталось ')+Math.floor(mins/60)+' ч '+mins%60+' мин';
   if(left<=0){if(!pending)send();return false}
  }
  if(typeof gsTickers!=='undefined')stopRemaining=gsTickers.start({tick,delay:30000,valid:()=>panel.open&&line.isConnected!==false});else tick();
 }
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
  const recent=s.seen&&Math.abs(Date.now()-s.seen)<180000;
  add(box,'span',recent?'● Недавнее соединение':'○ Нет недавнего соединения',recent?'gf-recent':'gf-quiet');
  add(box,'p',s.seen?'Последнее соединение · '+time(s.seen):'В текущем отчёте нет соединения');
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
 const rub=n=>n.toLocaleString('ru-RU')+' ₽';
 const months=[1,3,6,12],labels=['1 месяц','3 месяца','6 месяцев','12 месяцев'];
 function planList(box,prices,choose){
  const list=add(box,'div','','gf-plans');
  prices.forEach((price,i)=>{
   const row=choose?button(list,'',()=>choose(months[i],price),'gf-rate'):add(list,'div','','gf-rate');
   const left=add(row,'span',labels[i]);
   const saved=prices[0]*months[i]-price;
   add(left,'small',saved>0?'Экономия '+rub(saved):'До 3 устройств');
   const right=add(row,'span',rub(price));
   if(i)add(right,'small','≈ '+rub(Math.round(price/months[i]))+'/мес.');
  });
  return list;
 }
 function starPlan(v){
  const r=v.mine,sub=r?.subscription,price=sub?.price||v.stars?.price;
  if(!sub&&(!price||!r?.starsEligible||!v.allowed))return;
  const box=card('GForce VPN · '+price+' ⭐ / 30 дней');
  if(sub){
   add(box,'p','Доступ до '+time(r.until)+'. '+(sub.canceled?'Автопродление отключено.':'Оплаченный период Telegram до '+time(sub.end)+'. Статус списаний можно проверить в подписках Telegram.'));
   if(!sub.canceled)button(box,'Отключить автопродление',()=>{
    if(window.confirm('Отключить будущие списания? Оплаченный доступ сохранится.'))send('stars_cancel',{rev:r.rev});
   });
  }else{
   add(box,'p','До 3 устройств. Первое списание сразу, затем каждые 30 дней до отмены. Остаток доступа сохраняется. Отключить продление можно здесь или в Telegram.');
   if(v.online)button(box,'Подписаться за '+price+' ⭐',()=>{
    if(!tg?.openInvoice){note.textContent='Обнови Telegram для оплаты.';return}
    if(window.confirm('Подтверждаю условия GForce VPN и списание '+price+' ⭐ сейчас и каждые 30 дней до отмены. Открыть счёт?'))send('stars_buy',{rate:v.stars.rev,rev:r.rev,consent:true});
   },'gf-primary');
  }
  add(box,'p','Помощь с оплатой и возвраты · /paysupport в чате с ботом.');
 }
 function shop(v){
  starPlan(v);
  if(v.mine?.subscription||(v.stars?.price&&v.mine?.starsEligible))return;
  if(!v.rates||v.admin||v.mine?.lifetime)return;
  const r=v.mine,can=r?.until&&!r.renewal&&v.allowed;
  const box=fold(can?'Тарифы и продление':'Тарифы GForce VPN');
  if(r?.until&&!r.granted)box.parentElement.open=true;
  add(box,'p','До трёх устройств. Продление по заявке, без автоматического списания.');
  planList(box,v.rates.prices,can?(period,price)=>{
   if(window.confirm('Отправить заявку на '+period+' мес. за '+rub(price)+'? Деньги не спишутся.'))send('renew',{rev:r.rev,months:period,rateRev:v.rates.rev});
  }:null);
  if(r?.renewal)add(box,'p',r.order?'Заявка отправлена · '+r.order.months+' мес. · '+rub(r.order.price):'Заявка уже отправлена.');
  else if(can)add(box,'p','Нажми на тариф, чтобы запросить продление.');
 }
 function field(box,title,value){
  const label=add(box,'label',title),i=add(label,'input');
  i.type='number';i.min='0';i.step='1';i.max='1000000';i.inputMode='numeric';i.value=value;
  return i;
 }
 let activeFold='';
 function business(v,parent){
  const draft=v.draft;
  const stars=fold('Telegram Stars · '+(v.stars?.price?v.stars.price+' ⭐':'выключено'),parent);
  add(stars,'p','Автопродление каждые 30 дней для пользователей с личным доступом. Новая цена действует только на новые подписки. Выключение прекращает новые продажи. Действующие подписки сохраняются.');
  const price=field(stars,'Цена за 30 дней · ⭐',v.stars?.price||'');price.min=1;price.max=10000;price.required=true;
  button(stars,'Открыть продажи по этой цене',()=>{
   const n=price.valueAsNumber;
   if(!Number.isInteger(n)||n<1||n>10000){price.reportValidity();return}
   if(window.confirm('Включить реальные продажи за '+n+' ⭐ каждые 30 дней?'))send('stars_price',{price:n,rev:v.stars.rev});
  },'gf-primary');
  if(v.stars?.price)button(stars,'Остановить новые продажи',()=>{if(window.confirm('Закрыть новые продажи?'))send('stars_price',{price:0,rev:v.stars.rev})});
  const panel=fold('Тарифы · '+(v.rates?'опубликованы':'черновик'),parent);
  if(activeFold==='rates')panel.parentElement.open=true;
  if(v.rates&&draft.rev!==v.rates.rev){
   add(panel,'p','Сейчас у клиентов');
   planList(panel,v.rates.prices);
  }
  add(panel,'strong','Предпросмотр');
  add(panel,'p','Бесплатно 72 часа · до 3 устройств');
  const preview=add(panel,'div');
  const grid=add(panel,'div','','gf-grid');
  const inputs=labels.map((label,i)=>field(grid,label+' · ₽',draft.prices[i]));
  const rent=field(panel,'План аренды в месяц · ₽',draft.rent);
  const estimate=add(panel,'p','','gf-rest');
  const values=()=>inputs.map(i=>i.valueAsNumber);
  function redraw(){
   const prices=values();preview.replaceChildren();
   if(!prices.every(n=>Number.isInteger(n)&&n>0&&n<=1000000)||!rent.validity.valid||!rent.value){
    estimate.textContent='Укажи цены целыми рублями.';return;
   }
   planList(preview,prices);
   estimate.textContent='Аренду покроют '+Math.ceil(rent.valueAsNumber/prices[0])+' подписок на месяц по '+rub(prices[0])+' без учёта других расходов.';
  }
  for(const i of [...inputs,rent])i.oninput=redraw;
  redraw();
  const save=op=>{
   if(op==='publish_rates'&&!window.confirm('Показать эти цены всем клиентам GForce VPN?'))return;
   activeFold='rates';send(op,{prices:values(),rent:rent.valueAsNumber,rev:draft.rev});
  };
  button(panel,'Сохранить черновик',()=>save('save_rates'));
  button(panel,v.rates?'Обновить цены для клиентов':'Опубликовать тарифы',()=>save('publish_rates'),'gf-primary');
  if(v.rates)button(panel,'Скрыть тарифы',()=>{if(window.confirm('Скрыть цены для всех клиентов?'))save('hide_rates')});
  const finance=fold('Журнал доходов и расходов',parent);
  parent.prepend(finance.parentElement);
  finance.parentElement.ontoggle=()=>{if(finance.parentElement.open&&!finance.childElementCount)loadBook(finance)};
  activeFold='';return finance;
 }
 const monthKey=at=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'Asia/Sakhalin'}).format(at).slice(0,7);
 async function loadBook(box,op='ledger',extra={}){
  if(box.dataset.busy)return;
  box.dataset.busy='1';
  for(const b of box.querySelectorAll('button'))b.disabled=true;
  const status=add(box,'p','Проверяем журнал…');
  try{
   const res=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'vpn',op,...extra})});
   const book=await res.json();
   if(!res.ok)throw Error(book.error||'Проверь журнал.');
   box.replaceChildren();
   const now=monthKey(Date.now());
   const select=add(box,'select');
   select.setAttribute('aria-label','Месяц по Сахалину');
   for(const key of new Set([now,...book.entries.map(e=>monthKey(e.at))]))add(select,'option',key).value=key;
   const summary=add(box,'div','','gf-grid');
   add(box,'p','Ручной учёт по времени Сахалина. Аренду вноси как расход. Записи хранятся 730 дней с последнего изменения журнала. Не указывай платёжные данные.');
   const form=fold('Добавить запись',box);
   const amount=field(form,'Сумма · ₽','');
   const memo=input(form,'Комментарий или код клиента');memo.maxLength=64;
   const buttons=add(form,'div','','gf-grid');
   for(const [kind,title] of [['income','Приход'],['expense','Расход']]){
    button(buttons,title,()=>{
     const n=amount.valueAsNumber;
     if(!Number.isInteger(n)||n<1||n>1000000){amount.focus();amount.min=1;amount.required=true;amount.reportValidity();return}
     if(window.confirm(title+' · '+rub(n)+' за текущий месяц?'))loadBook(box,'record',{kind,amount:n,memo:memo.value,rev:book.rev});
    });
   }
   const history=add(box,'div','','gf-inner');
   function show(){
    summary.replaceChildren();history.replaceChildren();
    const entries=book.entries.filter(e=>monthKey(e.at)===select.value);
    const total=k=>entries.reduce((n,e)=>n+(!e.voided&&e.kind===k?e.amount:0),0);
    const incoming=total('income'),cost=total('expense');
    for(const [title,n] of [['Приход',incoming],['Расход',cost],['Разница за месяц',incoming-cost]]){
     const el=add(summary,'div',title,'gf-metric');add(el,'strong',rub(n));
    }
    if(!entries.length)add(history,'p','Пока нет записей.');
    for(const e of entries){
     const line=fold((e.voided?'Отменено · ':'')+(e.kind==='income'?'+ ':'− ')+rub(e.amount)+(e.memo?' · '+e.memo:''),history);
     add(line,'p',new Date(e.at).toLocaleString('ru-RU',{timeZone:'Asia/Sakhalin'}));
     if(!e.voided)button(line,'Отменить запись',()=>{if(window.confirm(e.transfer?'Исключить доход из итогов? Срок доступа останется прежним.':'Исключить запись из итогов?'))loadBook(box,'void',{entry:e.id,rev:book.rev})});
    }
   }
   select.onchange=show;show();
  }catch(e){
   status.textContent=e.message;
   button(box,'Обновить журнал',()=>loadBook(box));
  }finally{delete box.dataset.busy;for(const b of box.querySelectorAll('button'))b.disabled=false}
 }
 function transferForm(box,r){
  const form=fold('Сбербанк · подтвердить оплату',box);
  form.parentElement.open=!!r.renewal;
  add(form,'p','Сначала проверь зачисление в СберБанк Онлайн. Приложение не видит твой счёт.');
  const term=add(form,'select');term.setAttribute('aria-label','Срок доступа');
  for(const [i,n] of months.entries())add(term,'option',labels[i]).value=String(n);
  term.value=String(r.order?.months||1);term.disabled=!!r.order;
  const sum=field(form,'Зачислено, ₽',r.order?.price||'');
  sum.required=true;sum.min=1;sum.readOnly=!!r.order;
  button(form,'Подтвердить оплату',()=>{
   const amount=sum.valueAsNumber,period=Number(term.value);
   if(!Number.isSafeInteger(amount)||amount<1||amount>1000000){sum.reportValidity();return}
   const name=(r.label||'Участник')+' · '+r.code.slice(0,8);
   if(window.confirm(name+'\nВ Сбербанк поступило '+rub(amount)+'? Записать доход и добавить '+period+' мес. доступа?'))send('sber_confirm',{code:r.code,rev:r.rev,months:period,amount,verified:true});
  },'gf-primary');
 }
 function myVPN(v){
  const box=card('Мой VPN');box.classList.add('gf-personal');
  add(box,'span','Бессрочно · бесплатно','gf-personal-plan');
  const available=(v.regions||[]).filter(r=>r.online);
  if(!available.some(r=>r.region===myRegion))myRegion=available.find(r=>r.region==='nl')?.region||available[0]?.region||null;
  if(available.length){
   const label=add(box,'label','Страна');
   const select=add(label,'select');
   select.setAttribute('aria-label','Страна личного VPN');
   for(const r of available)add(select,'option',country(r.region)).value=r.region;
   select.value=myRegion;select.onchange=()=>{myRegion=select.value};
  }else add(box,'p','Сейчас нет доступных серверов. Обнови раздел.');
  const open=(ticket,method,expiry,replace=false)=>{
   if(!available.some(r=>r.region===myRegion)){note.textContent='Выбери доступный сервер.';return}
   if(Date.now()>=expiry){note.textContent='Ссылка устарела. Нажми «Обновить».';return}
   if(replace&&!window.confirm('Заменить только этот личный профиль? Его старый QR перестанет работать.'))return;
   launch(ticket,method,myRegion);
  };
  const methods=(parent,ticket,expiry,replace=false,bundled=false)=>{
   if(typeof android!=='undefined'&&android&&bundled){add(parent,'p','Профиль SakhVPN управляется через верхнюю кнопку подключения.','gf-fine');return;}
   const row=add(parent,'div','','gf-grid gf-personal-actions');
   button(row,replace?'Заменить QR':'Получить мой QR',()=>open(ticket,'qr',expiry,replace),'gf-primary');
   button(row,replace?'Заменить · файл':'Скачать .conf',()=>open(ticket,'file',expiry,replace));
  };
  if(v.ownerFirstTicket&&available.length)methods(box,v.ownerFirstTicket,Date.now()+v.ownerFirstExpires-v.now);
  if(v.myVPN){
   const r=v.myVPN;
   const free=r.devices.find(d=>!d.configured&&d.ticket);
   if(free&&available.length)methods(box,free.ticket,Number(free.ticket.split('.')[3]));
   const used=r.devices.filter(d=>d.configured);
   for(const d of used){
    const item=fold('Устройство '+(d.slot+1)+' · '+(d.bundle?'Все страны':country(d.region)),box);
    add(item,'p',recentPeer(d,v)?'Недавнее соединение':'Нет недавней связи');
    counts(item,d.stats);
    if(d.ticket&&available.length)methods(item,d.ticket,Number(d.ticket.split('.')[3]),true,d.bundle);
    button(item,'Отключить этот профиль',()=>{
     if(window.confirm('Отключить только личный профиль устройства '+(d.slot+1)+'?'))send('owner_remove',{slot:d.slot,rev:r.rev});
    },'gf-danger');
   }
  }
  add(box,'p','QR — с другого экрана, .conf — на этом телефоне. Не пересылай личный профиль.','gf-fine');
 }
 function admin(v){
  const online=r=>r.devices.some(d=>recentPeer(d,v));
  const expires=r=>r.granted&&!r.lifetime&&r.until-v.now<=3*86400000;
  const check=r=>v.online&&r.granted&&r.devices.some(d=>d.configured&&(!d.stats||(!d.stats.seen&&!d.stats.rx&&!d.stats.tx)));
  const deleted=v.deletedClients||[];
  const requests=v.clients.filter(r=>r.pending||r.renewal).length+deleted.filter(r=>r.requestedAt).length;
  const peers=v.clients.flatMap(r=>r.devices).filter(d=>d.stats);
  const metrics=add(body,'div','','gf-stats');
  for(const [title,n] of [['Связь за 3 мин',v.online?v.clients.filter(online).length:'—'],['С доступом',v.clients.filter(r=>r.granted).length],['Заявки',requests]]){
   const tile=add(metrics,'div');add(tile,'strong',String(n));add(tile,'span',title);
  }
  const tabs=add(body,'div','','gf-tabs');
  const panes={};
  function choose(id){
   page=id;
   if(id==='money'&&!journal.parentElement.open)journal.parentElement.open=true;
   for(const [key,part] of Object.entries(panes)){
    part.content.hidden=key!==id;
    part.tab.setAttribute('aria-pressed',String(key===id));
   }
  }
  for(const [id,label] of [['clients','Клиенты'],['money','Финансы'],['server','Сервер']]){
   const tab=button(tabs,label,()=>choose(id));
   panes[id]={tab,content:add(body,'div','','gf-pane')};
  }
  const server=panes.server.content,list=panes.clients.content;
  const journal=business(v,panes.money.content);
  regions(v,server);
  regionAdmin(v,server);
  if(!v.paired){
   const box=card('Связать сервер',server);
   add(box,'p','Введи секретный код из консоли сервера в Амстердаме. Никому не пересылай его.');
   const i=input(box,'Код сервера',true);
   button(box,'Связать',()=>send('pair',{pin:i.value.trim()}),'gf-primary');
  }else{
   const box=card('Мой телефон',server);counts(box,v.personal);
   if(!v.personal)add(box,'p','Нет свежих данных. Личный профиль работает независимо.');
   if(!v.online)action(box,'Сбросить привязку клиентского сервера','reset',v,'gf-danger');
   const auto=card('Пробный доступ',server);
   add(auto,'p',v.auto?'72 часа выдаются автоматически.':'Выдача по заявке.');
   button(auto,v.auto?'Приостановить автовыдачу':'Включить автовыдачу',()=>send('auto',{enabled:!v.auto,rev:v.rev}));
  }
  if(v.online){
   const info=card('WireGuard · Все серверы',server);
   add(info,'p','Последний отчёт · '+time(v.at));
   add(info,'p','Устройств · '+peers.length+' / За 3 минуты на связи · '+peers.filter(d=>d.stats.seen&&v.now-d.stats.seen<180000).length);
   add(info,'p','Трафик · '+(peers.reduce((n,d)=>n+d.stats.tx+d.stats.rx,0)/1048576).toFixed(1)+' МиБ по текущим счётчикам');
  }
  choose(v.paired?page:'server');
  const items=new Map();
  const storageKey='gforce-read-v1';
  try{readThrough=Math.max(readThrough,Number(localStorage.getItem(storageKey))||0)}catch{}
  const events=v.clients.flatMap(r=>r.devices.filter(d=>d.connectedAt>readThrough&&v.now-d.connectedAt<86400000).map(d=>({r,d}))).sort((a,b)=>b.d.connectedAt-a.d.connectedAt);
  if(events.length){
   const alert=card('Новые подключения · '+events.length,list);
   alert.setAttribute('role','status');
   for(const {r,d} of events.slice(0,5))add(alert,'p',(r.label||r.code.slice(0,8))+' · Устройство '+(d.slot+1)+' · '+time(d.connectedAt));
   if(events.length>5)add(alert,'p','Остальные подключения смотри в фильтре «За сутки».');
   button(alert,'Прочитано',()=>{
    readThrough=events[0].d.connectedAt;
    try{localStorage.setItem(storageKey,String(readThrough))}catch{}
    alert.hidden=true;
   });
  }
  if(deleted.length){
   const archived=fold('Удалённые клиенты · '+deleted.length,list);
   archived.parentElement.open=deleted.some(r=>r.requestedAt);
   for(const r of deleted){
    const box=fold((r.label||'Клиент')+' · '+r.code.slice(0,8)+(r.requestedAt?' · Повторная заявка':''),archived);
    box.parentElement.open=!!r.requestedAt;
    add(box,'p','Удалён '+time(r.deletedAt)+(r.requestedAt?' · Заявка '+time(r.requestedAt):''));
    add(box,'p','Восстановление выдаёт новый срок доступа без списания денег. Старые профили не восстановятся.','gf-fine');
    if(v.online){
     add(box,'p','Восстановить доступ на:');
     const row=add(box,'div','','gf-days');
     for(const days of [7,30,90])button(row,days+' дней',()=>{
      if(window.confirm('Восстановить доступ на '+days+' дн. для '+(r.label||r.code.slice(0,8))+'?'))send('restore_client',{code:r.code,rev:r.rev,days});
     },'gf-primary');
    }else add(box,'p','Для восстановления нужен доступный сервер.');
    if(r.requestedAt)button(box,'Отклонить заявку',()=>send('reject_restore',{code:r.code,rev:r.rev}),'gf-danger');
   }
  }
  const choices=[
   ['all','Все',()=>true],['requests','Заявки',r=>r.pending||r.renewal],
   ['check','Проверить',check],['expires','До 3 дней',expires],
   ['online','Связь за 3 мин',online],['new','За сутки',r=>r.devices.some(d=>d.connectedAt&&v.now-d.connectedAt<86400000)]
  ];
  const tools=add(list,'div','','gf-filters');
  const hint=add(list,'p');
  const search=add(list,'input','','gf-search');search.type='search';search.placeholder='Поиск по имени или коду';search.value=query;
  search.setAttribute('aria-label',search.placeholder);
  const zero=add(list,'p',v.clients.length?'Нет совпадений. Измени фильтр или поиск.':'Здесь появятся пользователи VPN.');
  const filters=choices.map(([key,title,test])=>button(tools,title+' · '+v.clients.filter(test).length,()=>{filter=key;apply()}));
  function apply(){
   const test=choices.find(c=>c[0]===filter)[2];
   filters.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(choices[i][0]===filter)));
   hint.textContent=({check:v.online?'Нет отчёта об устройстве или нет соединения и трафика. Возможно, профиль ещё не включали.':'Нет свежего отчёта сервера.',expires:'Доступ заканчивается в ближайшие 72 часа.',new:'Новые подключения устройств за последние 24 часа.',online:'Сервер видел устройство за последние 3 минуты.'})[filter]||'';
   hint.hidden=!hint.textContent;
   let count=0;
   for(const [r,item] of items){
    item.hidden=!test(r)||!((r.label||'Участник')+' '+r.code).toLowerCase().includes(query.trim().toLowerCase());
    if(!item.hidden)count++;
    if(filter==='expires'&&!item.hidden)item.open=true;
   }
   zero.hidden=count>0;
  }
  search.oninput=()=>{query=search.value;apply()};
  for(const r of v.clients){
   const box=fold((r.label||'Участник')+' · '+r.code.slice(0,8),list);
   const item=box.parentElement;items.set(r,item);
   const summary=item.querySelector('summary');
   const urgent=r.pending||r.renewal;
   if(urgent||!r.granted)add(summary,'span',r.renewal?'Продление':r.pending?'Заявка':!r.eligible?'Приостановлен':'Истёк','gf-state '+(urgent?'need':r.granted?'live':''));
   if(r.granted&&!urgent){
    const devices=r.devices.filter(d=>d.configured);
    const active=devices.filter(d=>recentPeer(d,v)).length;
    const state=!devices.length?'Нет профиля':!v.online?'Нет данных':active?'Связь за 3 мин · '+active+'/'+devices.length:devices.some(d=>!d.stats)?'Ждём отчёт':'Нет связи за 3 мин';
    add(summary,'span',state,'gf-state'+(active?' live':''));
   }
   if(r.subscription)add(box,'p','Telegram Stars · '+r.subscription.price+' ⭐ · оплачено до '+time(r.subscription.end)+(r.subscription.canceled?' · продление отключено':''));
   if(expires(r))add(summary,'span','До '+time(r.until),'gf-state need');
   item.open=!!urgent;
   if(v.online&&expires(r)&&!r.renewal&&!r.subscription)button(box,'Продлить на 30 дней',()=>{
    if(window.confirm((r.label||r.code.slice(0,8))+' · продлить до '+time(r.until+30*86400000)+' без списания денег?'))send('extend',{days:30,code:r.code,rev:r.rev});
   },'gf-primary');
   add(box,'p',r.pending?'Заявка от '+time(r.created):describe(r,v));
   for(const d of r.devices.filter(d=>d.configured)){
    add(box,'p','Устройство '+(d.slot+1)+' · '+(d.bundle?'Все страны':country(d.region)));counts(box,d.stats);
   }
   if(!r.eligible)add(box,'p','Профиль клуба неактивен');
   if(r.lastTransfer)add(box,'p','Последнее подтверждение · '+time(r.lastTransfer.at)+' · '+rub(r.lastTransfer.amount)+' · '+r.lastTransfer.months+' мес.');
   if(r.subscription)continue;
   if(v.online&&r.eligible&&!r.lifetime&&!r.stopped)transferForm(box,r);
   if(r.renewal)add(box,'strong','Запрос на продление','gf-rest');
   if(r.renewal&&r.order){
    add(box,'p',r.order.months+' мес. · '+rub(r.order.price)+' · Оплату проверь отдельно.');
    if(v.online&&r.eligible)action(box,'Продлить на '+r.order.months+' мес. без списания','grant_plan',r,'gf-primary');
   }
   if(v.online&&r.eligible){
    if(r.pending)action(box,'Открыть на 72 часа','trial',r,'gf-primary');
    else if(!r.lifetime){
     add(box,'p','Продлить доступ');
     const row=add(box,'div','','gf-days');
     for(const days of (expires(r)&&!r.renewal?[7,90]:[7,30,90]))button(row,days+' дн.',()=>{
      if(window.confirm('Продлить доступ на '+days+' дн.?'))send('extend',{days,code:r.code,rev:r.rev})
     });
    }
   }
   if(!r.pending&&!r.lifetime&&r.eligible&&v.online)action(box,'Дать бессрочный доступ','lifetime',r);
   if(r.renewal)action(box,'Отклонить продление','decline',r);
   if(r.pending||r.granted)action(box,r.pending?'Отклонить заявку':'Отключить доступ',r.pending?'reject':'stop',r,'gf-danger');
   button(box,'Удалить клиента',()=>{
    if(window.confirm('Удалить '+(r.label||'участника')+' · '+r.code.slice(0,8)+'? Все его VPN-профили будут отключены, повторный пробный доступ закрыт. История оплат сохранится.'))send('delete_client',{code:r.code,rev:r.rev});
   },'gf-danger');
  }
  apply();
 }
 function describe(r,v){
  if(r.pending)return 'Заявка у администратора';
  if(!v.online)return 'Нет свежих данных сервера';
  if(!r.granted)return r.removing?'Отключаем на сервере':'Доступ завершён';
  if(r.lifetime)return 'Бессрочный доступ';
  if(r.configured===false)return 'Доступ одобрен до '+time(r.until);
  return r.stats?'Доступ до '+time(r.until):'Ждём подтверждения сервера';
 }
 function fold(title,parent=body){
  const el=add(parent,'details','','gf-fold');
  add(el,'summary',title);
  return add(el,'div','','gf-inner');
 }
 function launch(ticket,method='file',region=selectedRegion){
  const url=new URL('/app/wireguard.html',location.origin);
  url.hash=ticket;
  if(region)url.searchParams.set('region',region);
  if(method==='qr')url.searchParams.set('method','qr');
  note.textContent='На открывшейся странице сохрани файл или QR. Если страница не открылась: ';
  const fallback=add(note,'a','Открыть профиль в браузере','gf-profile-link');
  fallback.href=url.href;fallback.target='_blank';fallback.rel='noopener noreferrer';
  fallback.onclick=()=>{opened=true};
  try{
   if(typeof tg?.openLink==='function'){tg.openLink(url.href);opened=true;return true}
   if(window.open(url.href,'_blank','noopener,noreferrer')){opened=true;return true}
  }catch{}
  // Keep a normal user-activated link if Telegram silently blocks a popup.
  return true;
 }
 function launchSakhVPN(fragment){
  const url=new URL('/app/sakhvpn-connect.html',location.origin);url.hash=fragment;
  note.textContent=fragment==='open'?'Открой SakhVPN. ':'Открой SakhVPN и подтверди подключение всех стран. ';
  const fallback=add(note,'a','Открыть SakhVPN','gf-profile-link');
  fallback.href=url.href;fallback.target='_blank';fallback.rel='noopener noreferrer';
  fallback.onclick=()=>{opened=true};
  try{if(typeof tg?.openLink==='function'){tg.openLink(url.href);opened=true;}else if(window.open(url.href,'_blank','noopener,noreferrer'))opened=true;}catch{}
 }
 function launchBundle(ticket,expiry,replace=false){
  if(Date.now()>=expiry){note.textContent='Ссылка устарела. Нажми «Обновить».';return;}
  if(replace&&!window.confirm('Заменить только выбранный слот устройства? Его прежние ключи перестанут работать. Остальные устройства и срок подписки сохранятся.'))return;
  launchSakhVPN(ticket);
 }
 // Main Android onboarding. Never allocate a second slot when the account
 // already has a linked SakhVPN device; recovery is an explicit choice.
 function primaryConnect(v){
  if(!android||(!v.admin&&(v.removed||!v.allowed)))return false;
  const row=v.admin?v.myVPN:v.mine;
  const first=v.admin?v.ownerFirstTicket:(!row||row.pending)?v.firstTicket:null;
  const firstExpires=v.admin?v.ownerFirstExpires:v.firstExpires;
  const devices=row?.granted?row.devices||[]:[];
  const linked=devices.filter(d=>d.configured&&d.bundle);
  const free=devices.find(d=>!d.configured&&d.ticket);
  const replacement=devices.filter(d=>d.configured&&d.ticket);
  const used=devices.filter(d=>d.configured);
  if(!linked.length&&(!v.online||!(first||free||replacement.length)))return false;
  const box=card('SakhVPN');box.classList.add('gf-connect');
  const available=(v.regions||[]).filter(r=>r.online);
  if(available.length){
   const countries=add(box,'div','','gf-connect-countries');
   for(const r of available){const place=places[r.region];if(place)add(countries,'span',place[0]+' '+place[1]);}
  }
  const claim=d=>launchBundle(d.ticket,Number(d.ticket.split('.')[3]),d.configured);
  if(linked.length){
   button(box,'Открыть SakhVPN',()=>launchSakhVPN('open'),'gf-primary');
   const recent=linked.some(d=>d.stats?.seen&&v.now-d.stats.seen<180000);
   add(box,'p',recent?'Есть недавний обмен ключами с сервером.':'Выбери страну и включи VPN в приложении. Один профиль для всех стран.','gf-fine');
  }else if(first){
   const expires=Date.now()+firstExpires-v.now;
   button(box,'Подключить VPN',()=>launchBundle(first,expires),'gf-primary');
   add(box,'p',v.admin?'Один профиль на телефон, все доступные страны.':'3 дня бесплатно. Один пробный период, без списаний.','gf-fine');
   if(!v.admin)add(box,'p','При подключении сохраняются имя Telegram, код профиля, публичный ключ и статистика. Их увидит администратор.','gf-fine');
  }else if(free){
   button(box,'Подключить VPN',()=>claim(free),'gf-primary');
   add(box,'p','Все доступные страны появятся в SakhVPN. Старые профили не изменятся.','gf-fine');
  }
  if(v.online&&replacement.length&&(linked.length||!first&&!free)){
   let management;
   if(linked.length){
    if(linked.length===1&&linked[0].ticket)button(box,'Восстановить подключение',()=>claim(linked[0]));
    button(box,'Добавить новый телефон',()=>{if(free)claim(free);else management.parentElement.open=true;});
   }else if(!first&&!free)button(box,'Подключить VPN',()=>{management.parentElement.open=true;},'gf-primary');
   management=fold('Управление профилями · '+used.length+'/'+devices.length,box);
   if(!free)add(management,'p','Свободных мест нет. Замени или отключи ненужный профиль, чтобы подключить другой телефон.','gf-fine');
   add(management,'p','SakhVPN: все страны доступны в одном профиле. Старые WireGuard-профили занимают отдельные места.','gf-fine');
   for(const d of replacement){
    const item=add(management,'div','','gf-device-choice');
    add(item,'strong','Профиль '+(d.slot+1)+' · '+(d.bundle?'SakhVPN · все страны':'WireGuard · '+country(d.region)));
    if(!d.bundle||linked.length>1)button(item,d.bundle?'Восстановить профиль '+(d.slot+1):'Заменить профиль '+(d.slot+1)+' на SakhVPN',()=>claim(d));
    button(item,'Отключить профиль '+(d.slot+1),()=>{
     if(window.confirm('Отключить профиль '+(d.slot+1)+'? Его ключ перестанет работать. Остальные подключения сохранятся.'))send(v.admin?'owner_remove':'remove_device',{slot:d.slot,rev:row.rev});
    },'gf-danger');
   }
  }
  if(!linked.length)add(box,'p','После подключения выбери страну в SakhVPN. Приложение можно скачать ниже.','gf-fine');
  return true;
 }
 function client(v){
  const r=v.mine;
  if(v.removed){
   const box=card(v.restorePending?'Заявка на восстановление':'Доступ закрыт');
   add(box,'p','Код клиента · '+(v.removedCode||'').slice(0,8));
   if(v.restorePending){
    add(box,'p','Ожидай решения директора. После одобрения обнови раздел и создай новый VPN-профиль.');
    button(box,'Отменить заявку',()=>send('cancel_restore',{rev:v.restoreRev}));
   }else{
    add(box,'p','VPN-профиль удалён. Запроси восстановление доступа у директора.');
    add(box,'p','Отправляя заявку, ты соглашаешься на хранение имени Telegram и кода профиля. Их увидит директор.','gf-fine');
    button(box,'Запросить повторное подключение',()=>send('request_restore',{consent:true}),'gf-primary');
   }
   return;
  }
  if(r&&!v.allowed&&!r.pending){add(card('Доступ приостановлен'),'p','Обратись к администратору для проверки старого профиля.');return}
  const used=r?.devices?.filter(d=>d.configured)||[];
  if((!r||r.pending)&&v.firstTicket){
   const first=android?fold('WireGuard · файл или QR'):card('Получи профиль');
   const expires=Date.now()+v.firstExpires-v.now;
   const launchFirst=method=>{
    if(Date.now()>=expires){send();return}
    if(!usable(v)){note.textContent='Выбери доступную локацию.';return}
    if(launch(v.firstTicket,method)){
     for(const b of methods.querySelectorAll('button'))b.disabled=true;
     setTimeout(()=>{if(methods.isConnected)for(const b of methods.querySelectorAll('button'))b.disabled=false},4000);
    }
   };
   const methods=add(first,'div','','gf-grid');
   button(methods,'Подключить · файл',()=>launchFirst('file'),'gf-primary');
   button(methods,'Подключить · QR',()=>launchFirst('qr'));
   add(first,'p','3 дня бесплатно. QR — для сканирования с другого экрана. Один пробный период, без списаний.');
   add(first,'p','Нажимая кнопку, ты соглашаешься на хранение имени Telegram, кода профиля, публичного ключа и статистики. Их увидит администратор.','gf-fine');
   guide(first);
   if(r)button(first,'Отменить заявку',()=>send('cancel',{rev:r.rev}));
   return;
  }
  if(!r||r.pending){
   const box=card('Пробный доступ на 72 часа');
   if(v.auto&&v.online){
    add(box,'p','Три дня с момента нажатия. Один раз на аккаунт Telegram, без автосписаний.');
    button(box,'Подключить бесплатно',()=>send('start',{consent:true}),'gf-primary');
    add(box,'p','Нажимая кнопку, ты соглашаешься на хранение имени из Telegram, кода профиля, публичного ключа и статистики. Их увидит администратор.');
   }else if(!r&&!v.auto){
    add(box,'p','Пробный срок начнётся после одобрения. Нажимая кнопку, ты соглашаешься на хранение кода профиля, публичного ключа и статистики.');
    button(box,'Отправить заявку',()=>send('request',{consent:true}),'gf-primary');
   }else if(!v.online)add(box,'p','Сервер временно недоступен. Обнови раздел через минуту.');
   if(r){add(box,'p','Заявка у администратора · '+r.code.slice(0,8));button(box,'Отменить заявку',()=>send('cancel',{rev:r.rev}))}
   return;
  }
  if(r.granted){
   const manual=android?fold('Устройства и ручные профили'):body;
   for(const d of used)deviceCard(r,d,v,manual);
   const next=r.devices.find(d=>!d.configured);
   if(next&&v.online)deviceCard(r,next,v,manual);
   if(!used.length||used.some(d=>!d.stats?.seen))guide(manual);
  }
  const box=(r.granted?fold:card)(r.lifetime&&r.granted?'Бессрочный доступ':r.granted?'Подписка до '+time(r.until):'Доступ завершён');
  if(r.granted&&!r.lifetime)remaining(box,r,v);
  add(box,'p','Код · '+r.code.slice(0,8)+'  /  Устройств · '+r.devices.filter(d=>d.configured).length+' из 3');
  if(!r.lifetime){
   if(r.renewal)add(box,'p','Запрос на продление у администратора.');
   else if(!v.rates&&!(v.stars?.price&&r.starsEligible)&&!r.subscription)button(box,'Запросить продление',()=>send('renew',{rev:r.rev}),r.granted?'':'gf-primary');
   if(r.granted||r.notify){
    const on=()=>send('notify',{enabled:!r.notify,rev:r.rev});
    button(box,r.notify?'Отключить напоминания':'Напомнить в Telegram',()=>{
     if(r.notify)return on();
     if(!window.confirm('Сохранить Telegram ID для двух сообщений о сроке VPN — за сутки и после окончания?'))return;
     if(typeof tg.requestWriteAccess==='function'&&tg.isVersionAtLeast?.('6.9')){
      tg.requestWriteAccess(ok=>{if(ok)on();else note.textContent='Напоминания не включены.'});
     }else on();
    });
    if(r.notify)add(box,'p','Напоминания включены. Разреши боту писать тебе в Telegram.');
   }
  }
 }
 function guide(parent=body){
  const box=card('Ручное подключение',parent);
  if(android)add(box,'p','Для SakhVPN используй верхнюю кнопку «Подключить VPN». Файл и QR — запасной способ.');
  add(box,'p',ios?'В окне файла нажми «Поделиться» → «Сохранить в Файлы».':android?'Файл профиля появится в «Загрузках».':'Сохрани файл или отсканируй QR-код с другого экрана.');
  add(box,'p',ios?'WireGuard → «+» → импорт файла или QR → включи GForce.': 'SakhVPN → «Добавить профиль» → импорт .conf или сканирование QR → «Подключить». WireGuard также поддерживается.');
  add(box,'p','Разреши VPN при первом запуске. Используй профиль только на одном устройстве.');
 }
 function deviceCard(r,d,v,parent=body){
  const n=d.slot+1;
  const extra=!d.configured&&r.devices.some(x=>x.configured);
  const box=(extra?fold:card)(d.configured?'Устройство '+n+' · '+(d.bundle?'Все страны':country(d.region)):!r.devices.some(x=>x.configured)?'Скачай профиль':'Добавить устройство',parent);
  if(d.configured){
   const recent=d.stats?.seen&&v.now-d.stats.seen<180000;
   if(recent)add(box,'span','● Недавнее соединение','gf-recent');
   const hint=!(d.online??v.online)?'Нет свежих данных сервера. Повтори проверку позже.':!d.stats?'Профиль создан. Если прошло больше двух минут, обнови данные.':!d.stats.seen?'Включи профиль в SakhVPN или WireGuard. Если он уже включён, попробуй другую сеть.':!recent?'Давно не было связи. Открой сайт с включённым VPN и обнови данные через минуту.':'Сервер недавно получил сигнал от устройства. Доступ к сайтам проверяется на самом устройстве.';
   add(box,'p',hint);
   button(box,'Обновить статус',()=>send());
   const help=fold('VPN включён, но интернет не работает',box);
   add(help,'p','1. Отключи VPN и открой сайт. Если сайт не загружается, проверь саму сеть.');
   add(help,'p','2. Снова включи GForce. Проверь сайт сначала по Wi-Fi, затем через мобильную сеть.');
   add(help,'p','3. Через минуту обнови статус. Если связи нет, сообщи тренеру время проверки и тип сети. Файл профиля и ключи оставь у себя.');
  }else add(box,'p','Открой этот раздел на нужном устройстве или отсканируй QR-код с другого экрана. Один профиль на одно устройство.');
  const controls=d.configured?fold('Управление устройством',box):box;
  if(d.configured)counts(controls,d.stats);
  if(d.ticket){
   const open=method=>{
    if(Date.now()>=Number(d.ticket.split('.')[3])){note.textContent='Обнови раздел для новой ссылки.';return}
    if(!usable(v)){note.textContent='Выбери доступную локацию.';return}
    if(d.configured&&!window.confirm('Заменить профиль устройства '+n+' на '+country(selectedRegion)+'? Старый перестанет работать.'))return;
    launch(d.ticket,method);
   };
   if(!d.bundle){
   const methods=add(controls,'div','','gf-grid');
   button(methods,d.configured?'Заменить · файл':'Скачать файл',()=>open('file'),d.configured?'':'gf-primary');
   button(methods,d.configured?'Заменить · QR':'Получить QR',()=>open('qr'));
   if(d.configured)add(controls,'p','При смене страны создаётся новый профиль; старый отключается. Для всех стран сразу используй SakhVPN.','gf-fine');
   }else add(controls,'p','Все доступные страны в одном профиле. Новые локации появятся при обновлении списка.','gf-fine');
   if(!d.configured)add(box,'p','Ссылка действует 5 минут. Не пересылай её, файл или QR-код.');
  }
  if(d.configured)button(controls,'Отключить устройство '+n,()=>{
   if(window.confirm('Удалить профиль устройства '+n+'? Для повторного подключения понадобится новый файл.'))send('remove_device',{slot:d.slot,rev:r.rev})
  },'gf-danger');
 }
 function render(v){
  clearRemaining();body.replaceChildren();
  const r=v.mine;
  const recent=r?.devices?.some(d=>recentPeer(d,v));
  const hero=add(body,'div','','gf-status-line');
  add(hero,'span',v.admin?'Администратор':'Доступ','gf-role');
  const status=!v.online?'Сервер недоступен':v.admin?'Сервер на связи':v.removed?(v.restorePending?'Заявка на восстановление':'Доступ закрыт'):recent?'Недавнее соединение':r?.granted&&r.devices.some(d=>d.configured)?'Нет недавней связи':r?.granted?'Доступ выдан':r?.pending?'Заявка отправлена':r?'Срок истёк':v.auto?'3 дня бесплатно':'По заявке';
  add(hero,'span',status,'gf-badge'+(v.online&&(v.admin||recent)?' live':''));
  if(!v.online)add(body,'p','Нет свежих данных. Новые подключения временно приостановлены.');
  if(!v.admin&&v.removed){client(v);return}
  primaryConnect(v);
  downloadClients();
  if(v.admin){myVPN(v);admin(v)}else{regions(v);client(v);shop(v)}
 }
 function downloadClients(){
  const box=card('Приложения VPN');box.classList.add('gf-apps');
  const link=(parent,title,detail,url,cls='',filename,icon)=>{
   const a=add(parent,'a','',cls);
   if(icon){const img=add(a,'img','','gf-app-icon');img.src=icon;img.alt='';img.width=36;img.height=36;}
   add(a,'strong',title);if(detail)add(a,'span',detail);
   a.href=url;a.target='_blank';a.rel='noopener noreferrer';
   if(filename)a.download=filename;
   a.onclick=e=>{if(typeof tg?.openLink==='function'){try{tg.openLink(url);e.preventDefault()}catch{}}};
   return a;
  };
  if(!ios){
   const filename='SakhVPN-0.1.10.apk';
   link(box,'SakhVPN · 0.1.10','Скачать APK ↓',new URL('/downloads/'+filename,location.origin).href,'gf-sakh-download',filename,'/app/sakhvpn-logo.png');
   const help=add(box,'div','','gf-apk-help');
   add(help,'small','Все страны по одной подписке. Отвязка профиля и проверка интернета. Обновление без удаления.');
   const previous='SakhVPN-0.1.9.apk';
   link(help,'0.1.9 APK','',new URL('/downloads/'+previous,location.origin).href,'gf-legacy-apk',previous);
  }
  add(box,'span','WireGuard','gf-client-label');
  const row=add(box,'div','','gf-store-grid');
  link(row,'Google Play','Android','https://play.google.com/store/apps/details?id=com.wireguard.android','gf-store-link');
  link(row,'App Store','iPhone / iPad','https://apps.apple.com/app/wireguard/id1441195209','gf-store-link');
 }
 async function send(op='view',extra={},retries=op==='view'?2:0){
  if(pending)return;
  stopCheck();checks=retries;
  pending=true;refresh.disabled=true;note.textContent='Проверяем доступ…';
  for(const b of body.querySelectorAll('button'))b.disabled=true;
  try{
   const res=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,action:'vpn',op,...extra})});
   const v=await res.json();if(!res.ok)throw Error(v.error||'Не удалось загрузить доступ');
   if(!panel.open)return;
   if(op==='stars_buy'){
    note.textContent='Подтверди оплату в Telegram.';
    tg.openInvoice(v.url,status=>{
     if(!panel.open)return;
     if(status==='paid'||status==='pending'){
      note.textContent='Ждём подтверждения Telegram. Если статус не изменится, обнови экран.';
      setTimeout(()=>{if(!panel.open)return;if(document.hidden||typeof gsTickers!=='undefined'&&!gsTickers.visible())opened=true;else send()},1800);
     }else note.textContent=status==='cancelled'?'Оплата отменена.':'Проверь статус оплаты в Telegram.';
    });return;
   }
   if(op==='stars_cancel'){pending=false;return await send()}
   render(v);
   note.textContent=op==='sber_confirm'?'Доход записан. Доступ до '+time(v.clients.find(r=>r.code===extra.code).until)+'.':op==='renew'?'Заявка отправлена. Деньги не списаны.':op.endsWith('_rates')?'Сохранено.':op==='view'||op==='start'||op==='auto'||op==='renew'||op==='notify'?'':['request','request_restore'].includes(op)?'Заявка отправлена. После одобрения вернись сюда.':op==='pair'?'Код сохранён. Обнови через минуту.':'Сохранено. Обнови через минуту.';
   if(op==='view'||!v.admin)schedule(v);
  }catch(e){note.textContent=op==='sber_confirm'?'Не удалось подтвердить результат. Обнови список и проверь журнал перед повтором. '+(e instanceof TypeError?'':e.message):e instanceof TypeError?'Не удалось получить статус. Если интернет пропал, выключи GForce в WireGuard и повтори проверку.':e.message;if(!body.childElementCount)button(body,'Повторить',()=>send())}
  finally{pending=false;refresh.disabled=false;for(const b of body.querySelectorAll('button'))b.disabled=false}
 }
 function resumeVPN(){
  if(document.hidden||typeof gsTickers!=='undefined'&&!gsTickers.visible()){stopCheck();return}
  if((opened||watchClient)&&panel.open&&!pending&&(opened||Date.now()-lastResumeAt>=3000)){lastResumeAt=Date.now();opened=false;send()}
 }
 document.addEventListener('visibilitychange',resumeVPN);
 window.addEventListener?.('pagehide',stopCheck);
 window.addEventListener?.('pageshow',resumeVPN);

})();



