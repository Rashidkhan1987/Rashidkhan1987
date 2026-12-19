import {createHmac,randomUUID} from 'node:crypto';
import {storage} from './memory.mjs';
import {personalChat,administratorId,coachUrl} from './privacy.mjs';
import {telegram} from './bot.mjs';
import {fitnessMenu,fitnessPath,fitnessEnabledFor,reserveAI,isConsultation} from './fitness.mjs';
import {validTechniqueVideo,analyzeTechniqueVideo} from './video.mjs';
const DAY=86400000,TTL=90,ZONE='Asia/Sakhalin',MAX=100;
const day=(now=Date.now())=>new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
const key=(token,id)=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
export const clubPath=token=>'club/v1/'+createHmac('sha256',token).update('registry/v1').digest('hex')+'.json';
const kb=(rows)=>({inline_keyboard:[...rows.map(r=>r.map(([text,id])=>({text,callback_data:'club:'+id}))),[{text:'🏠 Главное меню',callback_data:'fit:home'}]]});
const menu=admin=>kb([[['📋 Моя программа','program'],['📅 Записаться','slots']],[['🌅 Восстановление','recovery'],['🏃 HYROX','hyrox']],[['🏆 Челлендж','challenge'],['🎥 Техника видео','video']],[['💬 Обратная связь','contact'],['⚙️ Настройки клуба','settings']],...(admin?[[['👨‍🏫 Кабинет тренера','coach']]]:[])]);
const adminMenu=kb([[['Клиенты','clients'],['Расписание','schedule']],[['Назначить программу','assign'],['Посещаемость','attendance']],[['Расходы — счётчик','usage'],['Активность клуба','club_stats']],[['← Клуб','home']]]);
const consent='Клуб добровольный. Сохраняем идентификатор Telegram, псевдоним, записи клуба и бронирования до 90 дней после активности; тренер видит код клиента и бронь, может назначить программу и отправить уведомление о назначении; подробности восстановления и личные дневники не передаются. Отдельно можно разрешить тренеру сводку тренировок, включить утренние напоминания и участие в челлендже. Выход удаляет клубные данные и будущие брони. Личный дневник удаляется отдельно.';
const fresh=()=>({version:1,members:{},slots:[],coachState:null,notified:{},updated:Date.now()});
function normalize(record,now=Date.now()){
 const r=record?.version===1?structuredClone(record):fresh();
 for(const [k,m] of Object.entries(r.members))if(!m||m.until<=now){delete r.members[k];delete r.notified[k]}
 r.slots=r.slots.filter(s=>s.at>=now-30*DAY).map(s=>({...s,booked:s.booked&&r.members[s.booked]?s.booked:null}));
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
function validText(t,n){return typeof t==='string'&&t.trim().length>0&&t.trim().length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(t)}
const bookingStart=t=>/^\/start(?:@\w+)?\s+book$/i.test(String(t||'').trim())||/^записаться на тренировку[.!]?$/i.test(String(t||'').trim());
const bookingActions=/^club:(?:slots|week:\d{1,2}:\d{1,2}|join_booking(?::\d{1,2}:\d{1,2})?|book:[a-z0-9-]+|cancel:[a-z0-9-]+|booking_delete|booking_delete_yes|contact)$/i;
export const bookingRoute=update=>bookingStart(update.message?.text)||bookingActions.test(update.callback_query?.data||'');
const bookingKb=rows=>({inline_keyboard:rows.map(r=>r.map(([text,id])=>({text,callback_data:'club:'+id})))});
const bookingMenu=bookingKb([[['📅 Свободное время','slots']],[['👨‍🏫 Связаться с тренером','contact']],[['Удалить данные и отменить записи','booking_delete']]]);
export async function clubUpdate(update,token,{db=storage,send=telegram,fetcher=fetch,adminId=administratorId(),bookingOnly=false}={}){
 const cb=update.callback_query,msg=cb?.message||update.message;if(!msg)return false;
 const user=cb?.from||msg.from;if(!personalChat({...msg,from:user}))return false;
 const id=user.id,admin=id===adminId,k=key(token,id),path=clubPath(token),text=String(msg.text||'').trim();
 const data=cb?.data||'',action=data==='fit:club'?'home':data.startsWith('club:')?data.slice(5):null;
 // Ignore unrelated callbacks and cancel club pending input when switching sections.
 if(cb&&!action){const row=await db.read(path);if(row){const r=normalize(row.profile),m=r.members[k];if(admin&&r.coachState||m?.state){if(admin)r.coachState=null;if(m)m.state=null;await db.write(path,r,row.etag,TTL)}}return false}
 if(!action&&!text&&!msg.video)return false;
 const row=await db.read(path),r=normalize(row?.profile),m=r.members[k],s=stateOf(admin?r.coachState:m?.state)||stateOf(m?.state);
 const command=bookingStart(text)?'slots':admin&&/^расписание тренировок$/i.test(text)?'schedule':/^(?:клуб|кабинет тренера)$/i.test(text)?(text.toLowerCase()==='клуб'?'home':'coach'):null;
 const a=action||command;
 if(!a&&!s&&!msg.video)return false;
 const reply=(text,markup=bookingOnly?bookingMenu:menu(admin))=>send(token,'sendMessage',{chat_id:id,text,reply_markup:markup,protect_content:true},fetcher);
 if(cb&&action)await send(token,'answerCallbackQuery',{callback_query_id:cb.id},fetcher);
 const save=async()=>{r.updated=Date.now();if(m)m.until=Date.now()+TTL*DAY;await db.write(path,r,row?.etag,TTL)};
 const setPending=(mode,extra={})=>{if(admin)r.coachState=pending(mode,extra);else m.state=pending(mode,extra)};
 const clear=()=>{if(admin)r.coachState=null;if(m)m.state=null};
 if(!cb&&!bookingStart(text)&&(/^(?:меню|\/(?:start|help)(?:@\w+)?(?:\s.*)?)$/i.test(text))){if(s){clear();await save()}return false}
 if(a==='home'){if(data==='fit:club'||command==='home'){const d=await db.read(fitnessPath(token,id));if(d?.profile?.state){const next=structuredClone(d.profile);next.state=null;await db.write(fitnessPath(token,id),next,d.etag,TTL)}}clear();if(row)await save();await reply('Спортивный клуб — выбери раздел. Все записи добровольны.');return true}
 if(a==='coach'||a?.startsWith('co:')||['clients','schedule','assign','attendance','usage','club_stats'].includes(a)){
  if(!admin){await reply('Этот раздел доступен только владельцу бота.');return true}
  const members=Object.entries(r.members);
  if(a==='coach'){clear();if(row)await save();await reply('Кабинет тренера. Клиенты клуба присоединяются добровольно.',adminMenu);return true}
  if(a==='clients'){await reply('Клиенты клуба: '+members.length+'\n'+members.slice(0,30).map(([code,x])=>'Клиент '+code.slice(0,8)+(x.share?' · сводка разрешена':' · только клуб')).join('\n'),kb([...members.slice(0,15).map(([code])=>[['Клиент '+code.slice(0,8),'co:client:'+code]]),[['← Кабинет','coach']]]));return true}
  if(a?.startsWith('co:client:')){
   const code=a.split(':')[2],client=r.members[code];if(!client){await reply('Клиент недоступен.',adminMenu);return true}
   let summary='Клиент '+code.slice(0,8)+'\nБрони: '+r.slots.filter(x=>x.booked===code).length;
   if(client.share){const diary=await db.read(fitnessPath(token,client.id)),p=diary?.profile;if(p?.expiresAt>Date.now()){const recent=p.workouts.filter(x=>x.date>=day(Date.now()-6*DAY));summary+='\nПоследние 7 дней: '+new Set(recent.map(x=>x.date)).size+' тренировочных дней; '+recent.reduce((n,x)=>n+x.sets,0)+' подходов.'}}else summary+='\nСводка не разрешена.';
   await reply(summary,kb([[['Назначить программу','co:plan:'+code]],[['← Клиенты','clients']]]));return true
  }
  if(a==='assign'){await reply('Выбери клиента:',kb([...members.slice(0,20).map(([code])=>[['Клиент '+code.slice(0,8),'co:plan:'+code]]),[['← Кабинет','coach']]]));return true}
  if(a?.startsWith('co:plan:')){const code=a.split(':')[2];if(!r.members[code]){await reply('Клиент недоступен.',adminMenu);return true}setPending('coach_plan',{target:code});await save();await reply('Напиши программу для клиента '+code.slice(0,8)+' (до 1800 символов). Не включай медицинские данные.',kb([[['Отмена','coach']]]));return true}
  if(a==='schedule'||a?.startsWith('co:week:')){
   const {week,page}=parseWeek(a,'co:week'),window=weeklyWindow(week);
   const all=r.slots.filter(x=>x.at>Date.now()&&x.at>=window.start&&x.at<window.end).sort((x,y)=>x.at-y.at);
   const pages=Math.max(1,Math.ceil(all.length/15)),p=Math.min(page,pages-1),part=all.slice(p*15,(p+1)*15);
   const summary=datesList(all,x=>timeLabel(x.at)+(x.booked?' (занято)':''));
   await reply('Расписание '+weekLabel(window)+' (Сахалин)\n'+(summary||'Пока нет занятий.'),kb([...part.filter(x=>!x.booked).map(x=>[['Удалить '+showSlot(x),'co:del:'+x.id]]),...navigation('co:week',week,p,pages),[['Добавить время на неделю','co:addslot']],[['← Кабинет','coach']]]));return true;
  }
  if(a==='attendance'){
   const upcoming=r.slots.filter(x=>a==='attendance'?x.booked:x.at>Date.now()).sort((x,y)=>x.at-y.at).slice(0,20);
   await reply((a==='attendance'?'Записанные занятия, отметка факта посещения:':'Расписание персональных тренировок:')+'\n'+(upcoming.map(x=>showSlot(x)+' · '+(x.booked?'Клиент '+x.booked.slice(0,8):'свободно')+(x.attended?' · посещено':'')).join('\n')||'Пока нет.'),kb([...upcoming.map(x=>[[a==='attendance'?'Посещено '+showSlot(x):'Удалить '+showSlot(x),a==='attendance'?'co:att:'+x.id:'co:del:'+x.id]]),...(a==='schedule'?[[['Добавить время','co:addslot']]]:[]),[['← Кабинет','coach']]]));return true
  }
  if(a==='co:addslot'){setPending('coach_slot');await save();await reply('Введи свободное время на неделю одним сообщением, по Сахалину. Дата и часы, каждая дата с новой строки. Например:\n2026-12-21 10:00, 14:00\n2026-12-22 09:00, 18:00\nМожно указать и одну тренировку.',kb([[['Отмена','coach']]]));return true}
  if(a?.startsWith('co:del:')){const slot=r.slots.find(x=>x.id===a.split(':')[2]);if(!slot||slot.booked){await reply('Удалять можно только свободный слот. Забронированный сначала согласуй с клиентом.',adminMenu);return true}r.slots=r.slots.filter(x=>x!==slot);await save();await reply('Свободный слот удалён.',adminMenu);return true}
  if(a?.startsWith('co:att:')){const slot=r.slots.find(x=>x.id===a.split(':')[2]&&x.booked);if(!slot||slot.at>Date.now()){await reply('Отметка доступна только после начала записанного занятия.',adminMenu);return true}slot.attended=true;await save();await reply('Посещение отмечено.',adminMenu);return true}
  if(a==='usage'){const q=await db.read('fitness-quota/v1/'+new Date().toISOString().slice(0,7)+'/total.json');await reply('В этом месяце зарезервировано запросов ИИ в Fitness 2.0: '+(q?.profile?.count||0)+'. Это число запросов, не точные доллары или токены. Состояние баланса: Vercel → AI Gateway.',adminMenu);return true}
  if(a==='club_stats'){await reply('Участников: '+members.length+'\nБудущих броней: '+r.slots.filter(x=>x.booked&&x.at>Date.now()).length+'\nОтмеченных посещений: '+r.slots.filter(x=>x.attended).length+'\nУчастников челленджа: '+members.filter(([,x])=>x.challenge).length,adminMenu);return true}
  await reply('Раздел недоступен.',adminMenu);return true
 }
 if(a==='contact'){await reply('Напиши тренеру напрямую: '+coachUrl);return true}
 const joining=a==='join_booking'||a?.startsWith('join_booking:');
 const choosing=a==='slots'||a?.startsWith('week:');
 const {week,page}=parseWeek(a,joining?'join_booking':'week');
 const showSlots=()=>{
  const window=weeklyWindow(week),slots=r.slots.filter(x=>x.at>Date.now()&&x.at>=window.start&&x.at<window.end&&(!x.booked||x.booked===k)).sort((x,y)=>x.at-y.at);
  const free=slots.filter(x=>!x.booked),mine=slots.filter(x=>x.booked===k);
  const pages=Math.max(1,Math.ceil(slots.length/15)),p=Math.min(page,pages-1);
  const rows=slots.slice(p*15,(p+1)*15).map(x=>[[(x.booked?'Отменить ':'Записаться ')+showSlot(x),(x.booked?'cancel:':'book:')+x.id]]);
  const consentText=!m&&!joining&&free.length?'\n\nДля записи сохраним Telegram ID, код клиента и брони до 90 дней после активности. Тренер видит код и время записи. Данные можно удалить и отменить будущие брони. Нажимая кнопку, ты соглашаешься.':'';
  const lines='📅 Свободное время '+weekLabel(window)+' (Сахалин):\n'+(free.length?datesList(free):'Пока нет свободных занятий на эту неделю. Выбери следующую неделю или напиши тренеру.')+(mine.length?'\n\nТвои записи:\n'+datesList(mine):'')+consentText;
  return reply(lines,bookingKb([...(m||joining?rows:free.length?[[['Согласен и выбрать время','join_booking:'+week+':'+p]]]:[]),...navigation('week',week,p,m||joining?pages:1),[['Связаться с тренером','contact']],...(m||joining?[[['Удалить данные и отменить записи','booking_delete']]]:[])]));
 };
 if(choosing&&s){clear();if(row)await save()}
 if(choosing&&!m){await showSlots();return true}
 if(a==='join'||joining){
  if(!m){if(Object.keys(r.members).length>=MAX){await reply('Клуб заполнен. Напиши тренеру.');return true}r.members[k]={id,until:Date.now()+TTL*DAY,share:false,remind:false,challenge:false,recovery:[],hyrox:[],marks:[],program:null,state:null};await db.write(path,r,row?.etag,TTL)}
  if(joining){await showSlots();return true}
  await reply('Клуб подключён. Твой код клиента: '+k.slice(0,8));return true
 }
 if(admin&&s?.mode==='coach_slot'&&!a){const times=parseSlots(text);if(!times){await reply('Не удалось распознать расписание. Введи даты и время, например 2026-12-21 10:00, 14:00. Допустимо только будущее время в пределах 90 дней.',kb([[['Отмена','coach']]]));return true}const added=times.filter(at=>!r.slots.some(x=>x.at===at));if(r.slots.length+added.length>200){await reply('Слишком много занятий. Уменьши список.',adminMenu);return true}r.slots.push(...added.map(at=>({id:randomUUID().slice(0,12),at,booked:null,attended:false})));clear();await save();await reply('Добавлено занятий: '+added.length+(times.length>added.length?' · уже было: '+(times.length-added.length):'')+'\n'+datesList(added.sort((a,b)=>a-b).map(at=>({at})))+'\nВремя по Сахалину.',adminMenu);return true}
 if(admin&&s?.mode==='coach_plan'&&!a){const target=r.members[s.target];if(!target||!validText(text,1800)){await reply('Клиент недоступен или текст слишком длинный.',adminMenu);return true}target.program=text;clear();await save();await reply('Программа сохранена в личном кабинете клиента.',adminMenu);try{const latest=normalize((await db.read(path))?.profile);if(latest.members[s.target]?.id===target.id)await send(token,'sendMessage',{chat_id:target.id,text:'Тренер назначил тебе программу. Открой «Спортивный клуб» → «Моя программа».',reply_markup:kb([[['Моя программа','program']]]),protect_content:true},fetcher)}catch{}return true}
 if(!m){if(a||msg.video){await reply(consent,kb([[['Согласен, вступить','join']]]));return true}return false}
 if(a==='settings'){clear();await save();await reply(consent+'\nТвой код: '+k.slice(0,8),settings(m));return true}
 if(a==='share_terms'){if(m.share){m.share=false;await save();await reply('Сводка тренеру отключена.',settings(m))}else await reply('Разрешить тренеру только агрегированную сводку за 7 дней: число тренировочных дней и подходов? Вопросы, питание, видео и самочувствие не передаются.',kb([[['Разрешаю сводку','share_yes']],[['Отмена','settings']]]));return true}
 if(a==='share_yes'){m.share=true;await save();await reply('Сводка разрешена. Можно отключить в настройках.',settings(m));return true}
 if(a==='remind'){m.remind=!m.remind;await save();await reply(m.remind?'Утреннее напоминание включено, около 08:00 по Сахалину.':'Напоминание отключено.',settings(m));return true}
 if(a==='booking_delete'){await reply('Удалить данные клуба и отменить будущие записи? Дневники не затрагиваются.',bookingKb([[['Да, удалить','booking_delete_yes']],[['Отмена','slots']]]));return true}
 if(a==='leave'){await reply('Удалить данные клуба и отменить будущие брони? Дневник Fitness остаётся отдельно.',kb([[['Да, удалить','leave_yes']],[['Отмена','settings']]]));return true}
 if(a==='leave_yes'||a==='booking_delete_yes'){delete r.members[k];for(const slot of r.slots)if(slot.booked===k){slot.booked=null;slot.attended=false}if(admin)r.coachState=null;delete r.notified[k];await db.write(path,r,row?.etag,TTL);await reply('Данные клуба удалены.');return true}
 if(a==='export'){const lines=['Твой клубный код: '+k.slice(0,8),'Сводка: '+(m.share?'да':'нет')+'; напоминания: '+(m.remind?'да':'нет'),'Программа: '+(m.program||'нет'),'Восстановление:',...m.recovery.map(x=>x.date+' '+x.score),'HYROX:',...m.hyrox.map(x=>x.date+' '+x.text),'Отметки челленджа: '+m.marks.join(', '),'Брони:',...r.slots.filter(x=>x.booked===k).map(showSlot)];let part='';for(const line of lines){if(part.length+line.length>3200){await reply(part,settings(m));part=''}part+=line+'\n'}if(part)await reply(part,settings(m));return true}
 if(a==='program'){await reply(m.program?'Твоя программа от тренера:\n'+m.program:'Тренер пока не назначил программу.');return true}
 if(choosing){await showSlots();return true}
 if(a?.startsWith('book:')||a?.startsWith('cancel:')){
  const slot=r.slots.find(x=>x.id===a.split(':')[1]&&x.at>Date.now());if(!slot||slot.booked&&slot.booked!==k){await reply('Время уже занято или недоступно.');return true}
  if(a.startsWith('book:')){if(slot.booked===k){await reply('Ты уже записан: '+showSlot(slot));return true}slot.booked=k;slot.attended=false;await save();await reply('Запись подтверждена: '+showSlot(slot));if(adminId&&adminId!==id)try{await send(token,'sendMessage',{chat_id:adminId,text:'📅 Новая запись: '+showSlot(slot)+' · клиент '+k.slice(0,8)},fetcher)}catch{}return true}
  if(slot.booked!==k){await reply('Эта запись не твоя.');return true}slot.booked=null;slot.attended=false;await save();await reply('Запись отменена.');if(adminId&&adminId!==id)try{await send(token,'sendMessage',{chat_id:adminId,text:'Запись отменена: '+showSlot(slot)+' · клиент '+k.slice(0,8)},fetcher)}catch{}return true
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
  clear();await save();let output;try{output=await analyzeTechniqueVideo(token,msg.video,process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN,fetcher)}catch{}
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
 const r=normalize(old.profile,now),today=day(now),recipients=Object.entries(r.members).filter(([k,m])=>m.remind&&enabledFor(m.id)&&r.notified[k]!==today).slice(0,MAX);
 if(!recipients.length)return {sent:0};
 // Reserve the day before external sends to avoid duplicate notifications on retries.
 for(const [k] of recipients)r.notified[k]=today;
 await db.write(path,r,old.etag,TTL);
 let sent=0;
 for(let i=0;i<recipients.length;i+=8)await Promise.all(recipients.slice(i,i+8).map(async([code])=>{
  try{const fresh=normalize((await db.read(path))?.profile,now),actual=fresh.members[code];if(!actual?.remind||!enabledFor(actual.id))return;const slots=fresh.slots.filter(x=>x.booked===code&&x.at>=now&&day(x.at)===today);await send(token,'sendMessage',{chat_id:actual.id,text:'Доброе утро! Как твоё восстановление?'+(slots.length?' Сегодня занятие: '+slots.map(showSlot).join(', '):''),reply_markup:kb([[['Отметить самочувствие','rec_add'],['Отключить напоминания','remind']]]),protect_content:true});sent++}catch{}
 }));
 return {sent}
}

