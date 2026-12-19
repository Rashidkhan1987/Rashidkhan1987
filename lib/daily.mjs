import {createHmac} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {administratorId} from './privacy.mjs';

const NIH='https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-Consumer/';
const AIS='https://www.ais.gov.au/nutrition/supplements';
const topics=[
 ['Креатин','Сила и мощность','Помогает быстрее восстанавливать АТФ при коротких интенсивных усилиях. Хорошо изучен для силовых тренировок и повторных спринтов. Возможна прибавка массы из-за воды; при заболеваниях почек обсуди применение с врачом.',NIH],
 ['Бета-аланин','Интенсивная нагрузка','Повышает содержание карнозина в мышцах, который помогает буферизовать ионы водорода. Эффект обычно небольшой и зависит от характера нагрузки. Покалывание кожи — известный побочный эффект.',NIH],
 ['Кофеин','Бодрость и выносливость','Блокирует аденозиновые рецепторы и может уменьшать ощущение усталости. Особенно изучен в нагрузках на выносливость. Может ухудшать сон, вызывать тревогу и сердцебиение; больше не значит лучше.',NIH],
 ['Протеин','Восстановление мышц','Даёт аминокислоты для синтеза мышечного белка. Удобен, когда сложно получить белок из еды. При достаточном питании порошок не обязательный; учитывай аллергию и переносимость.',NIH],
 ['Свекольный сок','Аэробная работа','Содержит нитраты, из которых образуется оксид азота. Это может влиять на кровоток и экономичность нагрузки. Эффект различается; порошки не обязательно эквивалентны соку.',NIH],
 ['Электролиты','Гидратация','Помогают восполнять соли, теряемые с потом при длительных нагрузках, особенно в жару. Для коротких занятий часто достаточно воды и обычной еды. Избыточное потребление воды тоже опасно.',AIS],
 ['BCAA','Аминокислоты','Лейцин, изолейцин и валин входят в состав пищевого белка. Доказательств дополнительной пользы при достаточном полноценном белке мало. Не заменяют сбалансированное питание.',NIH],
 ['Цитруллин','Кровоток','Участвует в образовании аргинина и оксида азота. Исследования спортивной эффективности пока неоднозначны. Возможен дискомфорт ЖКТ; не гарантирует рост силы.',NIH],
 ['Аргинин','Оксид азота','Участвует в образовании оксида азота. Убедительных доказательств улучшения спортивных результатов мало. Возможны желудочно-кишечные реакции и снижение давления.',NIH],
 ['Глютамин','Восстановление','Аминокислота, участвующая в обмене азота и энергии. У здоровых атлетов преимущества для силы и роста мышц не установлены убедительно. Не заменяет отдых и полноценный рацион.',NIH],
 ['Железо','Перенос кислорода','Необходимо для работы гемоглобина. Коррекция установленного дефицита может помочь работоспособности, но при нормальном статусе добавка не нужна. Приём без анализов и врача опасен.',NIH],
 ['Спортивный гель','Энергия на дистанции','Концентрированный источник углеводов, удобный при длительной нагрузке. Помогает поддерживать доступность топлива. Важно проверять переносимость заранее и не заменять им обычное питание.',AIS],
 ['Бикарбонат натрия','Буферная система','Может улучшать результат в отдельных интенсивных нагрузках за счёт буферизации кислотности вне мышц. Часты ЖКТ-реакции; из-за натрия и риска побочных эффектов не стоит экспериментировать самостоятельно.',AIS],
 ['L-карнитин','Обмен жиров','Участвует в переносе жирных кислот в митохондрии. Сам по себе не гарантирует снижение жировой массы или улучшение результатов; спортивные данные ограничены.',AIS],
 ['Коллаген','Соединительная ткань','Источник аминокислот, изучаемый в контексте соединительной ткани и нагрузки. Данные пока развиваются. Не заменяет реабилитацию, достаточный белок или лечение травмы.',AIS],
 ['Омега-3','Жирные кислоты','EPA и DHA участвуют в работе клеточных мембран. Данные о прямом улучшении спортивных результатов ограничены. Рыба и полноценный рацион остаются важными; при лекарствах обсуди добавку с врачом.',AIS],
 ['Магний','Минеральный обмен','Участвует в работе мышц и нервной системы. При достаточном поступлении добавка не доказала надёжного улучшения результатов. Избыток может вызвать диарею.',AIS],
 ['Витамин D','Кости и мышцы','Важен для обмена кальция и здоровья костей. Коррекция дефицита отличается от приёма ради спортивной мощности. Не выбирай высокие дозы без медицинских показаний.',AIS],
 ['HMB','Мышечный обмен','Метаболит лейцина, который изучают в контексте мышечного белка. Результаты для тренированных спортсменов неоднозначны. Не заменяет силовую нагрузку и достаточное питание.',AIS],
 ['Кетоновые добавки','Энергетический обмен','Изменяют доступность кетоновых тел как топлива. Доказательства преимуществ у спортсменов пока ограничены, а переносимость различается. Не являются обязательным элементом подготовки.',AIS],
 ['Куркумин','Восстановление','Изучается в связи с воспалительными процессами и мышечной болезненностью. Надёжность и величина спортивной пользы остаются неопределёнными. Возможны лекарственные взаимодействия.',AIS],
 ['Спортивный напиток','Топливо и жидкость','Удобный способ получать углеводы и жидкость во время длительных интенсивных нагрузок. Для обычной короткой тренировки он часто не нужен. Выбирай исходя из нагрузки и переносимости.',AIS],
 ['Тирозин','Нервная система','Аминокислота, из которой образуются катехоламины. Добавка изучалась в условиях стресса, но убедительного улучшения спортивной результативности нет.',AIS],
 ['Цинк','Иммунная функция','Необходим для работы ферментов и иммунной системы. Дополнительный приём без дефицита не гарантирует роста силы; избыток может нарушать обмен других минералов.',AIS]
];
const dateKey=(now)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export function articleFor(now=new Date()){
 const key=dateKey(now),day=Math.floor(Date.parse(key+'T00:00:00Z')/86400000),index=((day-Math.floor(Date.parse('2026-12-20T00:00:00Z')/86400000))%topics.length+topics.length)%topics.length;
 const [title,tag,body,source]=topics[index];
 return {key,index,title,tag,body,source,caption:'<b>💪 Добавка дня: '+title+'</b>\n<i>'+tag+'</i>\n\n'+body+'\n\n<a href="'+source+'">Научный источник</a> · Общая информация, не назначение.'};
}
const keyFor=token=>'daily/v1/'+createHmac('sha256',token).update('telegram-daily-group').digest('hex')+'.json';
export async function bindDaily(message,token,db=storage,send=telegram){
 const admin=administratorId();
 if(!admin||message.from?.id!==admin||message.from?.is_bot||!['group','supergroup'].includes(message.chat?.type)||!Number.isSafeInteger(message.chat.id)||message.chat.id>=0)return false;
 const member=await send(token,'getChatMember',{chat_id:message.chat.id,user_id:admin});
 if(!['administrator','creator'].includes(member?.status))return false;
 await bindDestination(token,{chatId:message.chat.id,...(message.message_thread_id?{threadId:message.message_thread_id}:{}),owner:admin},db);
 return true;
}
// Only called after owner identity and target permissions have been verified.
export async function getBoundDestination(token,db=storage){return (await db.read(keyFor(token)))?.profile||null;}
export async function bindDestination(token,destination,db=storage){
 const path=keyFor(token),old=await db.read(path);
 await db.write(path,destination,old?.etag,90);
}
export async function verifyPrivateChannel(token,chatId,owner,send=telegram){
 if(!owner||!Number.isSafeInteger(chatId)||chatId>=0)return 'invalid';
 const chat=await send(token,'getChat',{chat_id:chatId});
 if(chat?.id!==chatId||chat.type!=='channel'||chat.username||chat.active_usernames?.length)return 'not_private_channel';
 const member=await send(token,'getChatMember',{chat_id:chatId,user_id:owner});
 if(!['administrator','creator'].includes(member?.status))return 'owner_not_admin';
 const bot=await send(token,'getMe');
 if(!Number.isSafeInteger(bot?.id))return 'bot_not_admin';
 const rights=await send(token,'getChatMember',{chat_id:chatId,user_id:bot.id});
 if(rights?.status!=='administrator'||rights.can_post_messages!==true||rights.can_edit_messages!==true)return 'bot_not_admin';
 return 'verified';
}
export function isDailyBind(text,username){const m=String(text||'').trim().match(/^\/daily_bind(?:@([a-zA-Z0-9_]+))?$/i);return !!m&&(!m[1]||m[1].toLowerCase()===username.toLowerCase());}
export async function publishDaily(token,now=new Date(),db=storage,send=telegram,fetcher=fetch){
 const path=keyFor(token),entry=await db.read(path),group=entry?.profile;
 if(!group||!Number.isSafeInteger(group.chatId)||group.chatId>=0||group.owner!==administratorId())return {status:'not_bound'};
 if(group.chatType==='channel'&&await verifyPrivateChannel(token,group.chatId,group.owner,send)!=='verified')return {status:'channel_not_verified'};
 const a=articleFor(now),lock=path.replace('.json','/'+a.key+'.json');
 if(await db.read(lock))return {status:'already_sent'};
 // At-most-once reservation: do not retry an ambiguous Telegram network failure.
 try{await db.write(lock,{date:a.key},undefined,3)}catch(e){if(await db.read(lock))return {status:'already_sent'};throw e;}
 const form=new FormData();
 form.set('chat_id',String(group.chatId));if(group.threadId)form.set('message_thread_id',String(group.threadId));
 form.set('caption',a.caption);form.set('parse_mode','HTML');form.set('photo',new Blob([articleImage(a.index)],{type:'image/png'}),'supplement.png');
 const result=await fetcher('https://api.telegram.org/bot'+token+'/sendPhoto',{method:'POST',body:form,signal:AbortSignal.timeout(20000)});
 const out=await result.json();
 if(!result.ok||!out.ok){
  // Telegram explicitly rejected delivery: allow a later retry. On an ambiguous
  // network/5xx outcome keep the reservation to avoid duplicate posts.
  if(result.status>=400&&result.status<500&&out.ok===false){
   const claimed=await db.read(lock);
   if(claimed?.etag)await db.remove(lock,claimed.etag);
  }
  throw Error('daily_photo_failed');
 }
 // Renew the binding while preserving an administrator's concurrent change.
 try{await db.write(path,group,entry.etag,90)}catch{console.warn('Daily binding renewal skipped');}
 return {status:'published'};
}
// Original graphic: gradient, dumbbell silhouette and illustrated supplement container.
// No extra image API, external asset, or AI request is needed.
export function articleImage(index){
 const w=720,h=420,pixels=Buffer.alloc((w*3+1)*h),colors=[[38,212,174],[91,153,255],[252,165,69],[177,134,255],[245,99,127]];
 const accent=colors[index%colors.length],row=w*3+1;
 function put(x,y,c){if(x<0||x>=w||y<0||y>=h)return;const i=y*row+1+x*3;pixels[i]=c[0];pixels[i+1]=c[1];pixels[i+2]=c[2];}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const g=Math.max(0,1-Math.hypot(x-500,y-120)/600);put(x,y,[Math.round(12+accent[0]*g*.14),Math.round(20+accent[1]*g*.17),Math.round(30+accent[2]*g*.20)]);}
 function rounded(x,y,ww,hh,r,c){for(let yy=y;yy<y+hh;yy++)for(let xx=x;xx<x+ww;xx++){const dx=Math.max(x+r-xx,0,xx-(x+ww-r-1)),dy=Math.max(y+r-yy,0,yy-(y+hh-r-1));if(dx*dx+dy*dy<=r*r)put(xx,yy,c);}}
 function circle(cx,cy,r,c){for(let y=cy-r;y<=cy+r;y++)for(let x=cx-r;x<=cx+r;x++)if((x-cx)**2+(y-cy)**2<=r*r)put(x,y,c);}
 for(let i=0;i<8;i++){const x=54+i*25;rounded(x,52,14,5,2,i%2?accent:[83,113,134]);}
 rounded(48,330,624,8,4,accent);
 // stylized dumbbell
 rounded(128,193,232,24,12,[176,187,200]);rounded(119,156,42,98,10,[50,66,85]);rounded(158,138,45,134,10,[78,97,119]);rounded(293,138,45,134,10,[78,97,119]);rounded(334,156,42,98,10,[50,66,85]);
 // illustrated product jar, with three graphic lines and an accent stripe
 rounded(444,115,175,205,22,[226,234,239]);rounded(453,93,157,42,10,[46,59,75]);rounded(444,177,175,94,3,accent);
 rounded(467,195,128,11,5,[22,34,47]);rounded(467,219,91,8,4,[22,34,47]);rounded(467,236,65,7,3,[22,34,47]);
 circle(406,295,20,accent);circle(62,297,6,accent);circle(652,76,8,accent);
 const CRC=(bytes)=>{let crc=0xffffffff;for(const v of bytes){crc^=v;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;};
 function chunk(type,data){const t=Buffer.from(type),len=Buffer.alloc(4),sum=Buffer.alloc(4);len.writeUInt32BE(data.length);sum.writeUInt32BE(CRC(Buffer.concat([t,data])));return Buffer.concat([len,t,data,sum]);}
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}

