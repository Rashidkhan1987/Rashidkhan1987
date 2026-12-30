import {createHmac,randomUUID} from 'node:crypto';
import {discardCardPhoto} from './coach-card-photo.mjs';
import {backupBusiness} from './backup.mjs';
import {miniButton,workoutMenuButton} from './app-link.mjs';
import {storage} from './memory.mjs';
import {personalChat,administratorId,coachUrl} from './privacy.mjs';
import {telegram} from './bot.mjs';
import {fitnessMenu,fitnessPath,fitnessEnabledFor,reserveAI,isConsultation} from './fitness.mjs';
import {slotVisitState,account,accountText,historyText,monthlyReport,parsePackage,parsePayment,recordFinance,loadFinance,money,lastVoidable} from './finance.mjs';
import {validTechniqueVideo,analyzeTechniqueVideo} from './video.mjs';
const DAY=86400000,TTL=90,ZONE='Asia/Sakhalin',MAX=100;
const day=(now=Date.now())=>new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
const key=(token,id)=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
export const clubPath=token=>'club/v1/'+createHmac('sha256',token).update('registry/v1').digest('hex')+'.json';
const kb=(rows)=>({inline_keyboard:[...rows.map(r=>r.map(([text,id])=>({text,callback_data:'club:'+id}))),[{text:'🏠 Главное меню',callback_data:'fit:home'}]]});
const menu=admin=>kb([[['📋 Моя программа','program'],['📅 Записаться','slots']],[['💳 Мой абонемент','pass'],['🔔 Напоминания','booking_remind']],[['🌅 Восстановление','recovery'],['🏃 HYROX','hyrox']],[['🏆 Челлендж','challenge'],['🎥 Техника видео','video']],[['💬 Обратная связь','contact'],['⚙️ Настройки клуба','settings']],...(admin?[[['👨‍🏫 Кабинет тренера','coach']]]:[])]);
const adminMenu=kb([[['Клиенты','clients'],['➕ Добавить клиента','co:new_client']],[['Расписание','schedule']],[['Назначить программу','assign'],['Посещаемость','attendance']],[['💰 Финансы','finance'],['🔒 Резервная копия','co:backup']],[['Расходы — счётчик','usage'],['Активность клуба','club_stats']],[['← Клуб','home']]]);
adminMenu.inline_keyboard.push([miniButton]);
const consent='Клуб добровольный. Сохраняем идентификатор Telegram, псевдоним, записи клуба и бронирования до 90 дней после активности; тренер видит код клиента и бронь, может назначить программу и отправить уведомление о назначении; подробности восстановления и личные дневники по умолчанию не передаются. В приложении отдельно можно разрешить тренеру сводку тренировок, рабочие веса, запись новых результатов силовых занятий в личный дневник, отметки восстановления, фото профиля Telegram для карточки тренера и обработку суммарной статистики сервисом ИИ; включить утренние напоминания и участие в челлендже. Выход удаляет клубные данные и будущие брони. Личный дневник удаляется отдельно. Тренер может указать согласованное имя и загрузить с твоего согласия фото в закрытую карточку до 90 дней. Удалить загруженное фото можно через тренера; выход из клуба отключает доступ к фото. Учёт вручную зарегистрированных абонементов, оплат и посещений ведётся отдельно по коду клиента до года после последней операции; деньги через бот не переводятся. Зашифрованные резервные копии карточек, бронирований и финансового учёта сохраняются до 30 дней. По вопросам исправления или удаления финансовых записей обратись к тренеру.';
const fresh=()=>({version:1,members:{},slots:[],coachState:null,notified:{},updated:Date.now()});
export function normalize(record,now=Date.now()){
 const r=record?.version===1?structuredClone(record):fresh();
 for(const [k,m] of Object.entries(r.members))if(!m||!m.manual&&m.until<=now){delete r.members[k];delete r.notified[k]}
 r.slots=r.slots.filter(s=>s.at>=now-30*DAY).map(s=>{const slot={...s,booked:s.booked&&r.members[s.booked]?s.booked:null};if(!slot.booked||slot.attended||slot.at>now)delete slot.missed;return slot});
 return r;
}
const showSlot=s=>new Intl.DateTimeFormat('ru-RU',{timeZone:ZONE,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(s.at))+' (Сахалин)';
export function parseSlot(text,now=Date.now()){
 const m=String(text).trim().match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
 if(!m)return null;const [,y,mo,d,h,min]=m;const at=Date.parse(y+'-'+mo+'-'+d+'T'+h+':'+min+':00+11:00');
 if(!Number.isFinite(at)||at<=now||at>now+90*DAY||Number(h)>23||Number(min)>59)return null;
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(at));const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return p.year===y&&p.month===mo&&p.day===d&&p.hour===h&&p.minute===min?at:null;
}
export function parseSlots(text,now=Date.now()){
 const lines=String(text||'').trim().split(/\n/).map(x=>x.trim()).filter(Boolean);
 if(!lines.length||lines.length>70)return null;
 const out=[];
 for(const line of lines){
  const m=line.match(/^(\d{4}-\d{2}-\d{2})[ :]+(\d{2}:\d{2}(?:[\s,;]+\d{2}:\d{2})*)$/);
  if(!m)return null;
  for(const t of m[2].split(/[\s,;]+/)){
   const at=parseSlot(m[1]+' '+t,now);if(!at||out.length>=70)return null;out.push(at);
  }
 }
 return [...new Set(out)];
}
const weeklyWindow=(week,now=Date.now())=>{
 const start=Date.parse(day(now)+'T00:00:00+11:00')+week*7*DAY;
 return {start,end:start+7*DAY};
};
const dateLabel=at=>new Intl.DateTimeFormat('ru-RU',{timeZone:ZONE,day:'2-digit',month:'2-digit'}).format(new Date(at));
const timeLabel=at=>new Intl.DateTimeFormat('ru-RU',{timeZone:ZONE,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(at));
const weekLabel=w=>dateLabel(w.start)+'–'+dateLabel(w.end-DAY);
const datesList=(slots,format=x=>timeLabel(x.at))=>{
 const groups=new Map();for(const x of slots){const d=dateLabel(x.at);if(!groups.has(d))groups.set(d,[]);groups.get(d).push(format(x));}
 return [...groups].map(([d,t])=>d+': '+t.join(', ')).join('\n');
};
const parseWeek=(a,prefix)=>{
 const m=String(a||'').match(new RegExp('^'+prefix+':(\\d{1,2}):(\\d{1,2})$'));
 return m?{week:Math.min(12,Number(m[1])),page:Math.min(20,Number(m[2]))}:{week:0,page:0};
};
const navigation=(prefix,week,page,pages)=>[
 ...(pages>1?[[...(page>0?[['← Время',prefix+':'+week+':'+(page-1)]]:[]),...(page+1<pages?[['Время →',prefix+':'+week+':'+(page+1)]]:[])]]:[]),
 [...(week>0?[['← Неделя',prefix+':'+(week-1)+':0']]:[]),...(week<12?[['Неделя →',prefix+':'+(week+1)+':0']]:[])]
];
function stateOf(s){return s?.until>Date.now()?s:null}
const pending=(mode,extra={})=>({mode,until:Date.now()+15*60000,...extra});
const settings=m=>kb([[ [m.share?'Выключить сводку тренеру':'Разрешить сводку тренеру','share_terms'] ],[[m.remind?'Отключить напоминания':'Включить утренние напоминания','remind']],[['Мои данные клуба','export'],['Выйти и удалить данные','leave']],[['← Клуб','home']]]);
const recoveryMenu=kb([[['Записать самочувствие','rec_add'],['Последние отметки','rec_history']],[['← Клуб','home']]]);
const hyroxMenu=kb([[['Пример подготовки','hy_plan'],['Записать результат','hy_add']],[['Мои результаты','hy_history']],[['← Клуб','home']]]);
hyroxMenu.inline_keyboard.push([workoutMenuButton]);
function validText(t,n){return typeof t==='string'&&t.trim().length>0&&t.trim().length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(t)}
const bookingStart=t=>/^\/start(?:@\w+)?\s+book$/i.test(String(t||'').trim())||/^записаться на тренировку[.!]?$/i.test(String(t||'').trim());
const bookingActions=/^club:(?:slots|week:\d{1,2}:\d{1,2}|join_booking(?::\d{1,2}:\d{1,2})?|book:[a-z0-9-]+|cancel:[a-z0-9-]+|booking_delete|booking_delete_yes|pass|pass_history|booking_remind|booking_remind_toggle|move:[a-z0-9-]+|move_to:[a-z0-9-]+:[a-z0-9-]+|contact)$/i;
export const bookingRoute=update=>bookingStart(update.message?.text)||/^мой абонемент[.!]?$/i.test(String(update.message?.text||'').trim())||bookingActions.test(update.callback_query?.data||'');
const bookingKb=rows=>({inline_keyboard:rows.map(r=>r.map(([text,id])=>({text,callback_data:'club:'+id})))});
const bookingMenu=bookingKb([[['📅 Свободное время','slots']],[['💳 Мой абонемент','pass'],['🔔 Напоминания','booking_remind']],[['👨‍🏫 Связаться с тренером','contact']],[['Удалить данные и отменить записи','booking_delete']]]);
bookingMenu.inline_keyboard.push([miniButton]);
export async function clubUpdate(update,token,{db=storage,send=telegram,fetcher=fetch,adminId=administratorId(),bookingOnly=false}={}){
 const cb=update.callback_query,msg=cb?.message||update.message;if(!msg)return false;
 const user=cb?.from||msg.from;if(!personalChat({...msg,from:user}))return false;
 const id=user.id,admin=id===adminId,k=key(token,id),path=clubPath(token),text=String(msg.text||'').trim();
 const data=cb?.data||'',action=data==='fit:club'?'home':data.startsWith('club:')?data.slice(5):null;
 // Ignore unrelated callbacks and cancel club pending input when switching sections.
 if(cb&&!action){const row=await db.read(path);if(row){const r=normalize(row.profile),m=r.members[k];if(admin&&r.coachState||m?.state){if(admin)r.coachState=null;if(m)m.state=null;await db.write(path,r,row.etag,TTL)}}return false}
 if(!action&&!text&&!msg.video)return false;
 const row=await db.read(path),r=normalize(row?.profile),m=r.members[k],s=stateOf(admin?r.coachState:m?.state)||stateOf(m?.state);
 const command=bookingStart(text)?'slots':/^мой абонемент[.!]?$/i.test(text)?'pass':admin&&/^расписание тренировок$/i.test(text)?'schedule':/^(?:клуб|кабинет тренера)$/i.test(text)?(text.toLowerCase()==='клуб'?'home':'coach'):null;
 const a=action||command;
 if(!a&&!s&&!msg.video)return false;
 const reply=(text,markup=bookingOnly?bookingMenu:menu(admin))=>send(token,'sendMessage',{chat_id:id,text,reply_markup:markup,protect_content:true},fetcher);
 if(cb&&action)await send(token,'answerCallbackQuery',{callback_query_id:cb.id},fetcher);
 const save=async()=>{r.updated=Date.now();if(m)m.until=Date.now()+TTL*DAY;await db.write(path,r,row?.etag,TTL)};
 const setPending=(mode,extra={})=>{if(admin)r.coachState=pending(mode,extra);else m.state=pending(mode,extra)};
 const clear=()=>{if(admin)r.coachState=null;if(m)m.state=null};
 if(!cb&&!bookingStart(text)&&(/^(?:меню|\/(?:start|help)(?:@\w+)?(?:\s.*)?)$/i.test(text))){if(s){clear();await save()}return false}
 if(a==='home'){if(data==='fit:club'||command==='home'){const d=await db.read(fitnessPath(token,id));if(d?.profile?.state){const next=structuredClone(d.profile);next.state=null;await db.write(fitnessPath(token,id),next,d.etag,TTL)}}clear();if(row)await save();await reply('Спортивный клуб — выбери раздел. Все записи добровольны.');return true}
 if(a==='coach'||a?.startsWith('co:')||['clients','schedule','assign','attendance','finance','usage','club_stats'].includes(a)){
  if(!admin){await reply('Этот раздел доступен только владельцу бота.');return true}
  const members=Object.entries(r.members);
  if(a==='coach'){clear();if(row)await save();await reply('Кабинет тренера. Клиенты могут вступить сами или быть добавлены вручную.',adminMenu);return true}
  if(a==='co:backup'){
   try{const out=await backupBusiness(token,{db});await reply(out.status==='empty'?'Пока нет данных для резервной копии.':('🔒 Резервная копия проверена за '+out.day+' (Сахалин). Хранятся зашифрованные карточки, расписание и финансовый журнал. Срок хранения 30 дней.'),adminMenu)}catch{await reply('Не удалось проверить резервную копию. Попробуй позже.',adminMenu)}
   return true
  }
  if(a==='finance'){await reply(monthlyReport(await loadFinance(token,db)),kb([[['Клиенты и операции','clients']],[['← Кабинет','coach']]]));return true}
  if(a==='clients'||a?.startsWith('co:clients:')){
   const page=Math.max(0,Math.min(Math.ceil(members.length/15)-1,Number(a.split(':')[2])||0)),part=members.slice(page*15,(page+1)*15);
   await reply('Клиенты клуба: '+members.length+' · страница '+(page+1)+'\n'+part.map(([code,x])=>(x.label||'Клиент '+code.slice(0,8))+(x.manual?' · вручную':x.share?' · сводка разрешена':' · Telegram')).join('\n'),kb([...part.map(([code,x])=>[[(x.label||'Клиент')+' · '+code.slice(0,8),'co:client:'+code]]),[...(page>0?[['← Клиенты','co:clients:'+(page-1)]]:[]),...((page+1)*15<members.length?[['Клиенты →','co:clients:'+(page+1)]]:[])],[['➕ Добавить клиента','co:new_client']],[['← Кабинет','coach']]].filter(row=>row.length)));return true
  }
  if(a==='co:new_client'){
   if(members.length>=MAX){await reply('Достигнут лимит карточек.',adminMenu);return true}
   setPending('coach_new_client');await save();
   await reply('Введи согласованное с клиентом имя или псевдоним (до 40 символов). Не указывай контакты, документы и медицинские сведения.',kb([[['Отмена','coach']]]));return true
  }
  if(a?.startsWith('co:new_confirm:')){
   if(s?.mode!=='coach_new_confirm'||a.split(':')[2]!==s.nonce){await reply('Подтверждение устарело.',adminMenu);return true}
   if(members.length>=MAX||r.members[s.code]){await reply('Карточка уже существует или достигнут лимит.',adminMenu);return true}
   const code=s.code;
   r.members[code]={manual:true,id:null,label:s.label,until:Date.now()+TTL*DAY,share:false,remind:false,bookingRemind:false,challenge:false,recovery:[],hyrox:[],marks:[],program:null,state:null};
   clear();await save();
   await reply('✅ Клиент добавлен: '+s.label+' · '+code.slice(0,8),kb([[['Открыть карточку','co:client:'+code]],[['Добавить абонемент','co:pack:'+code],['Записать на тренировку','co:book_for:'+code]],[['← Клиенты','clients']]]));
   return true
  }
  if(a?.startsWith('co:client:')){
   const code=a.split(':')[2],client=r.members[code];if(!client){await reply('Клиент недоступен.',adminMenu);return true}
   const ledger=await loadFinance(token,db);let summary=(client.label||'Клиент')+' · '+code.slice(0,8)+(client.manual?'\nРучная карточка (без Telegram)':'')+'\nБлижайшие занятия:\n'+(r.slots.filter(x=>x.booked===code&&x.at>Date.now()).sort((a,b)=>a.at-b.at).slice(0,5).map(showSlot).join('\n')||'Нет записей')+'\n\n'+accountText(account(ledger,code));
   if(client.share&&!client.manual&&Number.isSafeInteger(client.id)){const diary=await db.read(fitnessPath(token,client.id)),p=diary?.profile;if(p?.expiresAt>Date.now()){const recent=p.workouts.filter(x=>x.date>=day(Date.now()-6*DAY));summary+='\nПоследние 7 дней: '+new Set(recent.map(x=>x.date)).size+' тренировочных дней; '+recent.reduce((n,x)=>n+x.sets,0)+' подходов.'}}else if(!client.manual)summary+='\nСводка не разрешена.';
   if(client.manual&&client.program)summary+='\n\nПрограмма:\n'+client.program;
   await reply(summary,kb([[['Назначить программу','co:plan:'+code],['Имя в карточке','co:label:'+code]],[['Добавить абонемент','co:pack:'+code],['Записать оплату','co:pay:'+code]],[['История оплат','co:history:'+code]],[['Записать на тренировку','co:book_for:'+code]],...(client.manual?[[['Отметить занятие без записи','co:visit_manual:'+code]]]:[]),[['← Клиенты','clients']]]));return true
  }
  if(a?.startsWith('co:book_for:')||a?.startsWith('co:book_confirm:')){
   const parts=a.split(':'),code=parts[2],client=r.members[code];if(!client){await reply('Клиент недоступен.',adminMenu);return true}
   if(parts[1]==='book_for'){
    const free=r.slots.filter(x=>!x.booked&&x.at>Date.now()).sort((a,b)=>a.at-b.at).slice(0,25);
    await reply('Выбери согласованное свободное время для '+(client.label||code.slice(0,8))+'.\n'+(!free.length?'Свободного времени нет. Добавь его в расписании.':''),kb([...free.map(x=>[[showSlot(x),'co:book_confirm:'+code+':'+x.id]]),[['Отмена','co:client:'+code]]]));
    return true
   }
   const slot=r.slots.find(x=>x.id===parts[3]&&!x.booked&&x.at>Date.now());if(!slot){await reply('Время уже занято или недоступно.',adminMenu);return true}
   slot.booked=code;slot.attended=false;delete slot.reminders;client.until=Date.now()+TTL*DAY;await save();
   await reply('Запись создана: '+(client.label||code.slice(0,8))+' · '+showSlot(slot),kb([[['Карточка клиента','co:client:'+code]],[['Расписание','schedule']]]));
   if(!client.manual&&Number.isSafeInteger(client.id)&&client.id>0)try{await send(token,'sendMessage',{chat_id:client.id,text:'Тренер записал тебя: '+showSlot(slot),reply_markup:bookingMenu,protect_content:true},fetcher)}catch{}
   return true
  }
  if(a?.startsWith('co:visit_manual:')){
   const code=a.split(':')[2],client=r.members[code];if(!client?.manual){await reply('Ручная отметка доступна для клиентов без Telegram.',adminMenu);return true}
   const nonce=randomUUID().slice(0,12);setPending('coach_manual_visit',{target:code,nonce});await save();
   await reply('Подтверди одно уже проведённое занятие для '+client.label+'. Если оно есть в расписании, отметь посещение там, чтобы не списать дважды.',kb([[['Подтвердить посещение','co:visit_confirm:'+nonce]],[['Отмена','coach']]]));return true
  }
  if(a?.startsWith('co:visit_confirm:')){
   if(s?.mode!=='coach_manual_visit'||s.nonce!==a.split(':')[2]||!r.members[s.target]?.manual){await reply('Подтверждение устарело.',adminMenu);return true}
   const out=await recordFinance(token,s.target,'manual-visit:'+s.nonce,'visit',{},db);clear();await save();
   await reply('Посещение отмечено. '+(out.event.units===-1?'Списана 1 тренировка.':'Нет остатка — посещение без списания.')+'\nОсталось: '+out.account.units,kb([[['Карточка клиента','co:client:'+s.target]],[['← Клиенты','clients']]]));return true
  }
  if(a?.startsWith('co:label:')){
   const code=a.split(':')[2];if(!r.members[code]){await reply('Клиент недоступен.',adminMenu);return true}
   setPending('coach_label',{target:code});await save();await reply('Введи согласованное с клиентом короткое имя или псевдоним (до 40 символов). Не вводи контакты и чувствительные сведения.',kb([[['Отмена','coach']]]));return true
  }
  if(a?.startsWith('co:history:')){
   const code=a.split(':')[2];if(!r.members[code]){await reply('Клиент недоступен.',adminMenu);return true}
   const acc=account(await loadFinance(token,db),code);
   const last=lastVoidable(acc.events);
   await reply(accountText(acc)+'\n\n'+historyText(acc),kb([...(last?[[['Отменить последнюю финансовую запись','co:void:'+code]]]:[]),[['← Клиент','co:client:'+code]]]));
   return true
  }
  if(a?.startsWith('co:pack:')||a?.startsWith('co:pay:')||a?.startsWith('co:void:')){
   const [_,mode,code]=a.split(':');if(!r.members[code]){await reply('Клиент недоступен.',adminMenu);return true}
   if(mode==='void'){
    const acc=account(await loadFinance(token,db),code),last=lastVoidable(acc.events);
    if(!last){await reply('Нет операции для отмены.',adminMenu);return true}
    const nonce=randomUUID().slice(0,12);setPending('finance_confirm',{target:code,kind:'void',draft:{target:last.event.id,expectedVersion:last.version},nonce});await save();
    await reply('Подтверди отмену финансовой записи. Это изменение учёта, не возврат денег.',kb([[['Подтвердить','co:finconfirm:'+nonce]],[['Отмена','coach']]]));return true
   }
   setPending('finance_input',{target:code,kind:mode==='pack'?'pack':'payment'});await save();
   await reply(mode==='pack'?'Введи число тренировок, стоимость и (необязательно) уже оплаченную сумму в рублях. Например: 10 15000 10000. Если третье число не указано, считается полностью оплачено.':'Введи полученную сумму в рублях, например 5000. Только уже фактически полученные деньги.',kb([[['Отмена','coach']]]));return true
  }
  if(a?.startsWith('co:finconfirm:')){
   if(s?.mode!=='finance_confirm'||a.split(':')[2]!==s.nonce||!r.members[s.target]){await reply('Подтверждение устарело.',adminMenu);return true}
   const out=await recordFinance(token,s.target,'manual:'+s.nonce,s.kind,s.draft,db);
   clear();await save();
   await reply(out.status==='invalid_payment'?'Сумма превышает текущий долг.':out.status==='invalid_void'?'Отмена невозможна: есть связанные занятия или оплаты.':'Запись сохранена.\n'+accountText(out.account),adminMenu);return true
  }
  if(a==='assign'){await reply('Выбери клиента:',kb([...members.slice(0,20).map(([code])=>[[(r.members[code]?.label||'Клиент')+' · '+code.slice(0,8),'co:plan:'+code]]),[['← Кабинет','coach']]]));return true}
  if(a?.startsWith('co:plan:')){const code=a.split(':')[2];if(!r.members[code]){await reply('Клиент недоступен.',adminMenu);return true}setPending('coach_plan',{target:code});await save();await reply('Напиши программу для клиента '+code.slice(0,8)+' (до 1800 символов). Не включай медицинские данные.',kb([[['Отмена','coach']]]));return true}
  if(a==='schedule'||a?.startsWith('co:week:')){
   const {week,page}=parseWeek(a,'co:week'),window=weeklyWindow(week);
   const all=r.slots.filter(x=>x.at>Date.now()&&x.at>=window.start&&x.at<window.end).sort((x,y)=>x.at-y.at);
   const pages=Math.max(1,Math.ceil(all.length/15)),p=Math.min(page,pages-1),part=all.slice(p*15,(p+1)*15);
   const summary=datesList(all,x=>timeLabel(x.at)+(x.booked?' (занято)':''));
   await reply('Расписание '+weekLabel(window)+' (Сахалин)\n'+(summary||'Пока нет занятий.'),kb([...part.map(x=>[[x.booked?'Перенести '+showSlot(x):'Удалить '+showSlot(x),(x.booked?'co:move:':'co:del:')+x.id]]),...navigation('co:week',week,p,pages),[['Добавить время на неделю','co:addslot']],[['← Кабинет','coach']]]));return true;
  }
  if(a==='attendance'){
   const upcoming=r.slots.filter(x=>x.booked&&x.at<=Date.now()&&!x.attended&&!x.missed).sort((x,y)=>y.at-x.at).slice(0,20);
   await reply((a==='attendance'?'Записанные занятия, отметка факта посещения:':'Расписание персональных тренировок:')+'\n'+(upcoming.map(x=>showSlot(x)+' · '+(x.booked?(r.members[x.booked]?.label||'Клиент '+x.booked.slice(0,8)):'свободно')+(x.attended?' · посещено':'')).join('\n')||'Пока нет.'),kb([...upcoming.map(x=>[[a==='attendance'?'Посещено '+showSlot(x):'Удалить '+showSlot(x),a==='attendance'?'co:att:'+x.id:'co:del:'+x.id]]),...(a==='schedule'?[[['Добавить время','co:addslot']]]:[]),[['← Кабинет','coach']]]));return true
  }
  if(a==='co:addslot'){setPending('coach_slot');await save();await reply('Введи свободное время на неделю одним сообщением, по Сахалину. Дата и часы, каждая дата с новой строки. Например:\n2026-12-21 10:00, 14:00\n2026-12-22 09:00, 18:00\nМожно указать и одну тренировку.',kb([[['Отмена','coach']]]));return true}
  if(a?.startsWith('co:move:')||a?.startsWith('co:move_to:')){
   const parts=a.split(':'),old=r.slots.find(x=>x.id===parts[2]&&x.booked&&x.at>Date.now());if(!old){await reply('Запись недоступна.',adminMenu);return true}
   if(parts[1]==='move'){const free=r.slots.filter(x=>!x.booked&&x.at>Date.now()).sort((a,b)=>a.at-b.at).slice(0,25);await reply('Выбери новое время после согласования с клиентом.',kb([...free.map(x=>[[showSlot(x),'co:move_to:'+old.id+':'+x.id]]),[['Отмена','schedule']]]));return true}
   const next=r.slots.find(x=>x.id===parts[3]&&!x.booked&&x.at>Date.now());if(!next){await reply('Новое время уже занято, старая запись сохранена.',adminMenu);return true}
   const code=old.booked,client=r.members[code];old.booked=null;old.attended=false;delete old.reminders;next.booked=code;next.attended=false;delete next.reminders;await save();
   await reply('Перенесено: '+showSlot(old)+' → '+showSlot(next),adminMenu);
   if(client&&!client.manual&&Number.isSafeInteger(client.id)&&client.id>0)try{await send(token,'sendMessage',{chat_id:client.id,text:'Тренер перенёс тренировку: '+showSlot(old)+' → '+showSlot(next),reply_markup:bookingMenu,protect_content:true},fetcher)}catch{}return true
  }
  if(a?.startsWith('co:del:')){const slot=r.slots.find(x=>x.id===a.split(':')[2]);if(!slot||slot.booked){await reply('Удалять можно только свободный слот. Забронированный сначала согласуй с клиентом.',adminMenu);return true}r.slots=r.slots.filter(x=>x!==slot);await save();await reply('Свободный слот удалён.',adminMenu);return true}
  if(a?.startsWith('co:att:')){const slot=r.slots.find(x=>x.id===a.split(':')[2]&&x.booked);if(!slot||slot.at>Date.now()){await reply('Отметка доступна только после начала записанного занятия.',adminMenu);return true}const visitState=slotVisitState((await loadFinance(token,db)).events,slot.id,slot.booked);if(visitState.active||!visitState.known&&slot.attended){await reply('Посещение уже отмечено. Повторного списания нет.',adminMenu);return true}if(slot.missed===true&&!visitState.active){await reply('Отмечен пропуск. Сначала сними отметку в приложении GSPORT.',adminMenu);return true}const visit=await recordFinance(token,slot.booked,'visit-next:'+randomUUID(),'slot_visit',{slot:slot.id,expectedVersion:visitState.version},db);if(visit.status==='stale_visit'){await reply('Отметка изменилась. Обнови расписание.',adminMenu);return true}slot.attended=true;delete slot.missed;await save();await reply('Посещение отмечено. '+(visit.event.units===-1?'С абонемента списана 1 тренировка.':'Нет остатка абонемента — посещение записано без списания.')+'\nОсталось: '+visit.account.units,adminMenu);return true}
  if(a==='usage'){const q=await db.read('fitness-quota/v1/'+new Date().toISOString().slice(0,7)+'/total.json');await reply('В этом месяце зарезервировано запросов ИИ в Fitness 2.0: '+(q?.profile?.count||0)+'. Это число запросов, не точные доллары или токены. Состояние баланса: Vercel → AI Gateway.',adminMenu);return true}
  if(a==='club_stats'){await reply('Участников: '+members.length+'\nБудущих броней: '+r.slots.filter(x=>x.booked&&x.at>Date.now()).length+'\nОтмеченных посещений: '+r.slots.filter(x=>x.attended).length+'\nУчастников челленджа: '+members.filter(([,x])=>x.challenge).length,adminMenu);return true}
  await reply('Раздел недоступен.',adminMenu);return true
 }
 if(a==='pass'||a==='pass_history'){
  const acc=account(await loadFinance(token,db),k);
  await reply((a==='pass'?'💳 Мой абонемент\nТвой код: '+k.slice(0,8)+'\n'+accountText(acc):historyText(acc))+'\nДанные вносит тренер вручную.',bookingKb([[['История операций','pass_history'],['Мой абонемент','pass']],[['Записаться','slots'],['Тренер','contact']]]));return true
 }
 if(a==='contact'){await reply('Напиши тренеру напрямую: '+coachUrl);return true}
 const joining=a==='join_booking'||a?.startsWith('join_booking:');
 const choosing=a==='slots'||a?.startsWith('week:');
 const {week,page}=parseWeek(a,joining?'join_booking':'week');
 const showSlots=()=>{
  const window=weeklyWindow(week),slots=r.slots.filter(x=>x.at>Date.now()&&x.at>=window.start&&x.at<window.end&&(!x.booked||x.booked===k)).sort((x,y)=>x.at-y.at);
  const free=slots.filter(x=>!x.booked),mine=slots.filter(x=>x.booked===k);
  const pages=Math.max(1,Math.ceil(slots.length/15)),p=Math.min(page,pages-1);
  const rows=slots.slice(p*15,(p+1)*15).map(x=>[[(x.booked?'Отменить ':'Записаться ')+showSlot(x),(x.booked?'cancel:':'book:')+x.id],...(x.booked?[['Перенести','move:'+x.id]]:[])]);
  const consentText=!m&&!joining&&free.length?'\n\nДля записи сохраним Telegram ID, код клиента и брони до 90 дней после активности. Тренер видит код и время записи. Данные можно удалить и отменить будущие брони. Нажимая кнопку, ты соглашаешься. Оплаты и абонементы учитываются отдельно по коду клиента; напоминания можно включить добровольно. Зашифрованные резервные копии хранятся до 30 дней.':'';
  const lines='📅 Свободное время '+weekLabel(window)+' (Сахалин):\n'+(free.length?datesList(free):'Пока нет свободных занятий на эту неделю. Выбери следующую неделю или напиши тренеру.')+(mine.length?'\n\nТвои записи:\n'+datesList(mine):'')+consentText;
  return reply(lines,bookingKb([...(m||joining?rows:free.length?[[['Согласен и выбрать время','join_booking:'+week+':'+p]]]:[]),...navigation('week',week,p,m||joining?pages:1),[['Связаться с тренером','contact']],...(m||joining?[[['💳 Мой абонемент','pass'],['🔔 Напоминания','booking_remind']]]:[]),...(m||joining?[[['Удалить данные и отменить записи','booking_delete']]]:[])]));
 };
 if(choosing&&s){clear();if(row)await save()}
 if(choosing&&!m){await showSlots();return true}
 if(a==='join'||joining){
  if(!m){if(Object.keys(r.members).length>=MAX){await reply('Клуб заполнен. Напиши тренеру.');return true}r.members[k]={id,until:Date.now()+TTL*DAY,share:false,remind:false,challenge:false,recovery:[],hyrox:[],marks:[],program:null,state:null};await db.write(path,r,row?.etag,TTL)}
  if(joining){await showSlots();return true}
  await reply('Клуб подключён. Твой код клиента: '+k.slice(0,8));return true
 }
 if(admin&&s?.mode==='coach_new_client'&&!a){
  if(!validText(text,40)||/@|\d{5,}|[\r\n]/u.test(text)){await reply('Введи только короткое имя или псевдоним без контактов.',kb([[['Отмена','coach']]]));return true}
  const nonce=randomUUID().slice(0,12),code=createHmac('sha256',token).update('manual-client/v1:'+randomUUID()).digest('hex').slice(0,16);
  const duplicate=Object.values(r.members).some(x=>x.label?.toLowerCase()===text.toLowerCase());
  setPending('coach_new_confirm',{label:text,code,nonce});await save();
  await reply('Создать карточку «'+text+'»?'+(duplicate?' Уже есть клиент с таким именем: проверь, чтобы не создать дубликат.':''),kb([[['Создать клиента','co:new_confirm:'+nonce]],[['Отмена','coach']]]));return true
 }
 if(admin&&s?.mode==='coach_label'&&!a){
  if(!r.members[s.target]||!validText(text,40)){await reply('Имя не сохранено: введи короткое имя или псевдоним.',adminMenu);return true}
  r.members[s.target].label=text;clear();await save();await reply('Имя в карточке обновлено.',adminMenu);return true
 }
 if(admin&&s?.mode==='finance_input'&&!a){
  const draft=s.kind==='pack'?parsePackage(text):{paid:parsePayment(text)};
  if(!draft||s.kind==='payment'&&!draft.paid){await reply('Не удалось разобрать сумму. Проверь формат.',kb([[['Отмена','coach']]]));return true}
  const nonce=randomUUID().slice(0,12);setPending('finance_confirm',{target:s.target,kind:s.kind,draft,nonce});await save();
  await reply(s.kind==='pack'?'Проверь: '+draft.units+' занятий, стоимость '+money(draft.price)+', оплачено '+money(draft.paid)+', остаток к оплате '+money(draft.price-draft.paid):'Записать полученную оплату '+money(draft.paid)+'?',kb([[['Подтвердить','co:finconfirm:'+nonce]],[['Отмена','coach']]]));return true
 }
 if(admin&&s?.mode==='coach_slot'&&!a){const times=parseSlots(text);if(!times){await reply('Не удалось распознать расписание. Введи даты и время, например 2026-12-21 10:00, 14:00. Допустимо только будущее время в пределах 90 дней.',kb([[['Отмена','coach']]]));return true}const added=times.filter(at=>!r.slots.some(x=>x.at===at));if(r.slots.length+added.length>200){await reply('Слишком много занятий. Уменьши список.',adminMenu);return true}r.slots.push(...added.map(at=>({id:randomUUID().slice(0,12),at,booked:null,attended:false})));clear();await save();await reply('Добавлено занятий: '+added.length+(times.length>added.length?' · уже было: '+(times.length-added.length):'')+'\n'+datesList(added.sort((a,b)=>a-b).map(at=>({at})))+'\nВремя по Сахалину.',adminMenu);return true}
 if(admin&&s?.mode==='coach_plan'&&!a){const target=r.members[s.target];if(!target||!validText(text,1800)){await reply('Клиент недоступен или текст слишком длинный.',adminMenu);return true}target.program=text;clear();await save();await reply(target.manual?'Программа сохранена в ручной карточке. Передай клиенту самостоятельно.':'Программа сохранена в личном кабинете клиента.',adminMenu);if(!target.manual&&Number.isSafeInteger(target.id)&&target.id>0)try{const latest=normalize((await db.read(path))?.profile);if(latest.members[s.target]?.id===target.id)await send(token,'sendMessage',{chat_id:target.id,text:'Тренер назначил тебе программу. Открой «Спортивный клуб» → «Моя программа».',reply_markup:kb([[['Моя программа','program']]]),protect_content:true},fetcher)}catch{}return true}
 if(!m&&(['booking_remind','booking_remind_toggle','booking_remind_on','booking_remind_off'].includes(a))){await reply('Сначала выбери тренировку и подтверди участие.',bookingMenu);return true}
 if(!m){if(a||msg.video){await reply(consent,kb([[['Согласен, вступить','join']]]));return true}return false}
 if(['booking_remind','booking_remind_toggle','booking_remind_on','booking_remind_off'].includes(a)){
  if(a!=='booking_remind'){const desired=a==='booking_remind_toggle'?!m.bookingRemind:a==='booking_remind_on';if(!!m.bookingRemind!==desired){m.bookingRemind=desired;await save()}}
  await reply(m.bookingRemind?'Напоминания о тренировках включены: примерно за сутки и за 2 часа.':'Напоминания о тренировках выключены. Включи, если хочешь получать их в личном чате.',bookingKb([[[m.bookingRemind?'Выключить':'Включить','booking_remind_toggle']],[['Расписание','slots']]]));return true
 }
 if(a?.startsWith('move:')||a?.startsWith('move_to:')){
  const parts=a.split(':'),old=r.slots.find(x=>x.id===parts[1]&&x.booked===k&&x.at>Date.now());
  if(!old){await reply('Запись недоступна.');return true}
  if(parts[0]==='move'){
   const free=r.slots.filter(x=>!x.booked&&x.at>Date.now()).sort((a,b)=>a.at-b.at).slice(0,25);
   await reply('Выбери новое время. Старая запись останется, пока перенос не подтверждён.',bookingKb([...free.map(x=>[[showSlot(x),'move_to:'+old.id+':'+x.id]]),[['Отмена','slots']]]));return true
  }
  const next=r.slots.find(x=>x.id===parts[2]&&!x.booked&&x.at>Date.now());if(!next){await reply('Новое время уже занято. Старая запись сохранена.',bookingMenu);return true}
  old.booked=null;old.attended=false;delete old.reminders;next.booked=k;next.attended=false;delete next.reminders;await save();
  await reply('Перенесено: '+showSlot(old)+' → '+showSlot(next),bookingMenu);
  if(adminId&&adminId!==id)try{await send(token,'sendMessage',{chat_id:adminId,text:'Перенос: '+showSlot(old)+' → '+showSlot(next)+' · клиент '+k.slice(0,8)},fetcher)}catch{}return true
 }
 if(a==='settings'){clear();await save();await reply(consent+'\nТвой код: '+k.slice(0,8),settings(m));return true}
 if(a==='share_terms'){if(m.share){m.share=false;await save();await reply('Сводка тренеру отключена.',settings(m))}else await reply('Разрешить тренеру только агрегированную сводку за 7 дней: число тренировочных дней и подходов? Вопросы, питание, видео и самочувствие не передаются.',kb([[['Разрешаю сводку','share_yes']],[['Отмена','settings']]]));return true}
 if(a==='share_yes'){m.share=true;await save();await reply('Сводка разрешена. Можно отключить в настройках.',settings(m));return true}
 if(a==='remind'){m.remind=!m.remind;await save();await reply(m.remind?'Утреннее напоминание включено, около 08:00 по Сахалину.':'Напоминание отключено.',settings(m));return true}
 if(a==='booking_delete'){await reply('Удалить данные клуба и отменить будущие записи? Дневники не затрагиваются. Финансовый учёт хранится отдельно.',bookingKb([[['Да, удалить','booking_delete_yes']],[['Отмена','slots']]]));return true}
 if(a==='leave'){await reply('Удалить данные клуба и отменить будущие брони? Дневник Fitness и финансовый учёт остаются отдельно.',kb([[['Да, удалить','leave_yes']],[['Отмена','settings']]]));return true}
 if(a==='leave_yes'||a==='booking_delete_yes'){delete r.members[k];for(const slot of r.slots)if(slot.booked===k){slot.booked=null;slot.attended=false;delete slot.missed;delete slot.reminders}if(admin)r.coachState=null;delete r.notified[k];await db.write(path,r,row?.etag,TTL);await discardCardPhoto(token,k,m.cardPhoto?.ref,db);await reply('Данные клуба удалены. Зашифрованные резервные копии хранятся до 30 дней. Финансовый учёт ведётся отдельно; для его сверки или удаления обратись к тренеру.');return true}
 if(a==='export'){const acc=account(await loadFinance(token,db),k);const lines=['Твой клубный код: '+k.slice(0,8),'Имя в карточке: '+(m.label||'нет'),accountText(acc),'Сводка: '+(m.share?'да':'нет')+'; напоминания: '+(m.remind?'да':'нет'),'Запись тренировок тренером: '+(m.coachJournalGrant?'разрешена':'отключена'),'Программа: '+(m.program||'нет'),'Восстановление:',...m.recovery.map(x=>x.date+' '+x.score),'HYROX:',...m.hyrox.flatMap(x=>[x.date+' '+x.text,...(x.benchmark==='custom'&&Array.isArray(x.blocks)?x.blocks.map(b=>'  '+b.name+' · '+b.rounds+' × '+b.amount+' '+({meters:'м',seconds:'с',reps:'повт.'}[b.unit]||'')+(b.load==null?'':' · '+b.load+' кг')):[])]),'Отметки челленджа: '+m.marks.join(', '),'Брони:',...r.slots.filter(x=>x.booked===k).map(showSlot)];let part='';for(const line of lines){if(part.length+line.length>3200){await reply(part,settings(m));part=''}part+=line+'\n'}if(part)await reply(part,settings(m));return true}
 if(a==='program'){await reply(m.program?'Твоя программа от тренера:\n'+m.program:'Тренер пока не назначил программу.');return true}
 if(choosing){await showSlots();return true}
 if(a?.startsWith('book:')||a?.startsWith('cancel:')){
  const slot=r.slots.find(x=>x.id===a.split(':')[1]&&x.at>Date.now());if(!slot||slot.booked&&slot.booked!==k){await reply('Время уже занято или недоступно.');return true}
  if(a.startsWith('book:')){if(slot.booked===k){await reply('Ты уже записан: '+showSlot(slot));return true}slot.booked=k;slot.attended=false;delete slot.reminders;await save();await reply('Запись подтверждена: '+showSlot(slot),bookingKb([[['🔔 Напоминания','booking_remind'],['Мой абонемент','pass']],[['Расписание','slots']]]));if(adminId&&adminId!==id)try{await send(token,'sendMessage',{chat_id:adminId,text:'📅 Новая запись: '+showSlot(slot)+' · клиент '+k.slice(0,8)},fetcher)}catch{}return true}
  if(slot.booked!==k){await reply('Эта запись не твоя.');return true}slot.booked=null;slot.attended=false;delete slot.reminders;await save();await reply('Запись отменена.');if(adminId&&adminId!==id)try{await send(token,'sendMessage',{chat_id:adminId,text:'Запись отменена: '+showSlot(slot)+' · клиент '+k.slice(0,8)},fetcher)}catch{}return true
 }
 if(a==='recovery'){await reply('Контроль восстановления — добровольная личная самооценка, не медицинская диагностика.',recoveryMenu);return true}
 if(a==='rec_add'){setPending('recovery');await save();await reply('Как спал и как себя чувствуешь? Выбери общую оценку. При боли или необычном самочувствии отложи нагрузку и при необходимости обратись к специалисту.',kb([[['Хорошо','rec:good'],['Средне','rec:medium'],['Устал','rec:tired']],[['Отмена','home']]]));return true}
 if(a?.startsWith('rec:')){if(s?.mode!=='recovery'||!['good','medium','tired'].includes(a.split(':')[1])){await reply('Сначала открой восстановление.',recoveryMenu);return true}const score=a.split(':')[1],today=day();m.recovery=m.recovery.filter(x=>x.date!==today).concat({date:today,score}).slice(-30);clear();await save();await reply(score==='tired'?'Отмечено. Рассмотри отдых или лёгкую активность, не форсируй нагрузку.':'Отмечено. Ориентируйся на самочувствие и согласованный план.',recoveryMenu);return true}
 if(a==='rec_history'){const names={good:'хорошо',medium:'средне',tired:'устал'};await reply(m.recovery.slice(-7).map(x=>x.date+' · '+names[x.score]).join('\n')||'Пока нет отметок.',recoveryMenu);return true}
 if(a==='hyrox'){await reply('Подготовка к HYROX: бег, функциональная сила, выносливость и восстановление.',hyroxMenu);return true}
 if(a==='hy_plan'){await reply('Пример недели (не индивидуальная программа): 1 лёгкая беговая сессия; 1 силовая с техникой приседа, тяг и переносов; 1 комбинированная с умеренными интервалами; дни восстановления. Начинай с подходящего объёма, меняй нагрузку с тренером.',hyroxMenu);return true}
 if(a==='hy_add'){setPending('hy_result');await save();await reply('Запиши дисциплину и результат, например: Бег 1 км; 5:10 или гребля 500 м; 2:05. До 100 символов.',kb([[['Отмена','home']]]));return true}
 if(a==='hy_history'){await reply(m.hyrox.slice(-12).map(x=>x.date+' · '+x.text).join('\n')||'Результатов пока нет.',hyroxMenu);return true}
 if(a==='challenge'){await reply('Челлендж регулярности: отмечай день осознанной активности или отдыха по плану. Не нужно тренироваться ежедневно или увеличивать нагрузку. Псевдоним и число отметок видят только участники клуба. Участие добровольно.',kb([[ [m.challenge?'Выйти из челленджа':'Участвовать','challenge_toggle'] ],...(m.challenge?[[['Отметить день','challenge_mark'],['Результаты','challenge_board']]]:[]),[['← Клуб','home']]]));return true}
 if(a==='challenge_toggle'){m.challenge=!m.challenge;if(!m.challenge)m.marks=[];await save();await reply(m.challenge?'Участие включено. Отметь день в разделе челленджа.':'Ты вышел из челленджа.');return true}
 if(a==='challenge_mark'){if(!m.challenge){await reply('Сначала вступи добровольно.');return true}m.marks=[...new Set([...m.marks,day()])].slice(-30);await save();await reply('День отмечен. Отдых тоже считается.');return true}
 if(a==='challenge_board'){if(!m.challenge){await reply('Только для участников.');return true}const start=day(Date.now()-6*DAY);await reply('Последние 7 дней, без сравнения веса или нагрузки:\n'+Object.entries(r.members).filter(([,x])=>x.challenge).slice(0,30).map(([code,x])=>'Клиент '+code.slice(0,8)+': '+x.marks.filter(d=>d>=start).length+' отметок').join('\n'));return true}
 if(a==='video'){setPending('video');await save();await reply('Пришли короткое видео упражнения MP4 до 12 секунд и 3 МБ. Снимай только себя с согласия, без лиц посторонних, документов и медицинских данных. Видео передаётся ИИ Google через AI Gateway и не сохраняется нашей базой. Оценка предварительная, не заменяет тренера.',kb([[['Отмена','home']]]));return true}
 if(a){await reply('Раздел недоступен.');return true}
 if(s&&text&&isConsultation(text)&&!['coach_plan','coach_slot'].includes(s.mode)){clear();await save();return false}
 if(msg.video){
  if(s?.mode!=='video'){await reply('Для анализа открой «Техника видео» и ознакомься с условиями.');return true}
  if(!validTechniqueVideo(msg.video)){await reply('Видео должно быть MP4 до 12 секунд и 3 МБ.');return true}
  if(!await reserveAI(token,id,'video',db)){await reply('Видео доступно участникам клуба в пределах дневного лимита. Можно обратиться к тренеру.');return true}
  clear();await save();let output;try{output=await analyzeTechniqueVideo(token,msg.video,process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN,fetcher,{token,db,kind:'video'})}catch{}
  // Recheck membership after external call; never deliver on revoked consent.
  const latest=normalize((await db.read(path))?.profile);if(!latest.members[k])return true;
  await reply(output?'Предварительная оценка видео:\n'+output:'Не удалось проанализировать видео. Можно показать его тренеру.');return true
 }
 if(s?.mode==='hy_result'){if(!validText(text,100)){await reply('Запиши короткий результат.',hyroxMenu);return true}m.hyrox=[...m.hyrox,{date:day(),text}].slice(-60);clear();await save();await reply('Результат сохранён.',hyroxMenu);return true}
 if(s){await reply('Выбери нужный раздел или нажми «Главное меню».');return true}
 return false
}
export async function morningReminders(token,{db=storage,send=telegram,now=Date.now(),enabledFor=fitnessEnabledFor}={}){
 const path=clubPath(token),old=await db.read(path);if(!old)return {sent:0};
 const r=normalize(old.profile,now),today=day(now),recipients=Object.entries(r.members).filter(([k,m])=>!m.manual&&Number.isSafeInteger(m.id)&&m.id>0&&m.remind&&enabledFor(m.id)&&r.notified[k]!==today).slice(0,MAX);
 if(!recipients.length)return {sent:0};
 // Reserve the day before external sends to avoid duplicate notifications on retries.
 for(const [k] of recipients)r.notified[k]=today;
 await db.write(path,r,old.etag,TTL);
 let sent=0;
 for(let i=0;i<recipients.length;i+=8)await Promise.all(recipients.slice(i,i+8).map(async([code])=>{
  try{const fresh=normalize((await db.read(path))?.profile,now),actual=fresh.members[code];if(!actual?.remind||actual.manual||!Number.isSafeInteger(actual.id)||actual.id<=0||!enabledFor(actual.id))return;const slots=fresh.slots.filter(x=>x.booked===code&&x.at>=now&&day(x.at)===today);await send(token,'sendMessage',{chat_id:actual.id,text:'Доброе утро! Как твоё восстановление?'+(slots.length?' Сегодня занятие: '+slots.map(showSlot).join(', '):''),reply_markup:kb([[['Отметить самочувствие','rec_add'],['Отключить напоминания','remind']]]),protect_content:true});sent++}catch{}
 }));
 return {sent}
}


// Appointment reminders are independent from the pilot and morning recovery.
// Reserve per slot before sending; re-read to avoid notifying a cancelled or moved booking.
export async function bookingReminders(token,{db=storage,send=telegram,now=Date.now()}={}){
 const path=clubPath(token),old=await db.read(path);if(!old)return {sent:0};
 const r=normalize(old.profile,now),due=[];
 for(const slot of r.slots){
  const m=r.members[slot.booked],delta=slot.at-now;
  if(!m?.bookingRemind||m.manual||!Number.isSafeInteger(m.id)||m.id<=0||delta<=0||delta>DAY)continue;
  const kind=delta<=2*3600000?'2h':'24h';
  const reminders=slot.reminders||{};
  if(reminders[kind]||kind==='24h'&&reminders['2h'])continue;
  if(due.length>=16)break;
  const nonce=randomUUID();slot.reminders={...reminders,[kind]:nonce};
  due.push({slot:slot.id,code:slot.booked,kind,nonce});
 }
 if(!due.length)return {sent:0};
 await db.write(path,r,old.etag,TTL);
 let sent=0,failed=0;
 for(let i=0;i<due.length;i+=8)await Promise.all(due.slice(i,i+8).map(async item=>{
  try{
   const latest=normalize((await db.read(path))?.profile,now);
   const slot=latest.slots.find(x=>x.id===item.slot&&x.booked===item.code&&x.reminders?.[item.kind]===item.nonce);
   const m=latest.members[item.code];if(!slot||!m?.bookingRemind||m.manual||!Number.isSafeInteger(m.id)||m.id<=0)return;
   await send(token,'sendMessage',{chat_id:m.id,text:(item.kind==='2h'?'🔔 Скоро тренировка!':'📅 Напоминаю о предстоящей тренировке.')+'\n'+showSlot(slot),reply_markup:bookingKb([[['Расписание','slots'],['Настроить напоминания','booking_remind']]]),protect_content:true});sent++;
  }catch{failed++}
 }));
 if(failed)console.warn('Booking reminders failed:',failed);
 return {sent,failed};
}

