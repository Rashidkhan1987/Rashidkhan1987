import {createHmac} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {storage} from './memory.mjs';
import {telegram} from './bot.mjs';
import {administratorId} from './privacy.mjs';

const NIH='https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/';
const EAA='https://pubmed.ncbi.nlm.nih.gov/37800468/';
const REVIEW='https://pubmed.ncbi.nlm.nih.gov/32363897/';
const topics=[
 ['BCAA','Лейцин, изолейцин и валин','Участвуют в образовании мышечного белка.','При достаточном полноценном белке дополнительная польза не доказана; безопасность долгого приёма изучена ограниченно.',NIH],
 ['Бета-аланин','Выносливость в интенсивной работе','Увеличивает мышечный карнозин, который помогает буферизовать кислотность при нагрузке.','Эффект не универсален; возможны покалывание и зуд кожи.',NIH],
 ['Цитруллин','Кровоток','Участвует в образовании аргинина и оксида азота.','Результаты исследований спортивной эффективности противоречивы; возможен дискомфорт в животе.',NIH],
 ['Аргинин','Сосудистая функция','Участвует в образовании оксида азота и расширении сосудов.','Добавка редко улучшает спортивные результаты; возможны расстройство ЖКТ и падение давления.',NIH],
 ['Глютамин','Обмен азота','Участвует в переносе азота и служит топливом для некоторых клеток.','У здоровых спортсменов убедительной пользы для силы и мышечной массы нет; длительный приём высоких количеств изучен недостаточно.',NIH],
 ['EAA','Незаменимые аминокислоты','Все девять незаменимых аминокислот нужны для синтеза белка.','Порошок не заменяет полноценный рацион, а долгосрочные преимущества сверх достаточного питания не гарантированы.',EAA],
 ['Лейцин','Сигнал к синтезу белка','Помогает активировать механизмы синтеза мышечного белка.','Одного лейцина для построения полноценного белка недостаточно; избыток не доказывает дополнительного роста мышц.',NIH],
 ['Изолейцин','Компонент мышечных белков','Одна из трёх BCAA и одна из незаменимых аминокислот.','Спортивная польза изолированного приёма не доказана; сбалансированный белок предпочтительнее.',NIH],
 ['Валин','Незаменимая аминокислота','Входит в состав белков и BCAA, поступает с пищей.','Нет убедительных данных, что отдельная добавка улучшает силу или выносливость.',NIH],
 ['Таурин','Работа мышц','Аминосульфоновая кислота, исследуемая в связи с мышечной функцией и выносливостью.','Результаты неоднородны; длительная спортивная эффективность и безопасность добавок остаются недостаточно определёнными.','https://pubmed.ncbi.nlm.nih.gov/34039357/'],
 ['Тирозин','Нервная система','Предшественник дофамина и норадреналина; может поддерживать некоторые когнитивные функции при кратком стрессе.','Надёжного улучшения физической работоспособности не показано, поэтому добавка не заменяет сон.','https://pubmed.ncbi.nlm.nih.gov/26424423/'],
 ['Глицин','Сон и восстановление','Небольшие исследования предполагают возможное улучшение сна.','Данные получены на малых выборках с риском систематической ошибки; долгосрочные эффекты неясны.','https://pubmed.ncbi.nlm.nih.gov/37851316/'],
 ['BCAA и болезненность мышц','Восстановление после нагрузки','Некоторые исследования рассматривают влияние BCAA на мышечную болезненность.','Доказательства непоследовательны; уменьшение боли не равно ускорению восстановления тканей.',NIH],
 ['EAA и силовая тренировка','Мышечный белковый обмен','Незаменимые аминокислоты стимулируют синтез мышечного белка.','Краткосрочная реакция не гарантирует прирост силы без регулярных тренировок и полноценного питания.',EAA],
 ['Лейцин и полноценный белок','Почему важен состав','Лейцин участвует в запуске синтеза белка, а другие незаменимые аминокислоты дают материал для его построения.','Изолированный лейцин не является равноценной заменой полноценному пищевому белку.',REVIEW],
 ['Бета-аланин и покалывание','Побочный эффект','Может быть полезен для некоторых повторных интенсивных усилий.','Покалывание кожи не служит показателем эффективности; долгосрочная безопасность изучена слабее.',NIH],
 ['Цитруллин и силовые результаты','Что известно','Механизм связан с обменом оксида азота и кровотоком.','Исследования не подтверждают стабильного повышения силы; добавка может раздражать ЖКТ.',NIH],
 ['Аргинин и давление','Влияние на сосуды','Оксид азота способствует расслаблению сосудистой стенки.','Падение давления и желудочно-кишечные реакции особенно важны при проблемах с давлением и приёме лекарств.',NIH],
 ['Глютамин и рост мышц','Миф о массе','Аминокислота важна для азотного обмена.','В исследованиях взрослых тяжелоатлетов не найдено убедительных преимуществ для состава тела и силы.',REVIEW],
 ['BCAA и усталость','Выносливость','Изучается конкуренция BCAA с триптофаном при транспорте в мозг.','Гипотеза о снижении усталости не равна доказанному улучшению результата на дистанции.',NIH],
 ['EAA и возраст','Поддержание мышц','Незаменимые аминокислоты участвуют в сохранении белкового обмена и изучаются у пожилых людей.','Для индивидуальных клинических потребностей необходима медицинская оценка; добавка не заменяет лечение.',EAA],
 ['Тирозин и выносливость','Спорт в жару','Тирозин нужен для синтеза катехоламинов.','Убедительных преимуществ для выносливости не установлено; при жаре нельзя заменять им отдых и охлаждение.','https://pubmed.ncbi.nlm.nih.gov/38290812/'],
 ['Таурин и восстановление','После нагрузки','Отдельные исследования отмечают изменения показателей мышечной болезненности и обмена.','Результаты неоднозначны, и добавка не доказала надёжное ускорение восстановления.','https://pubmed.ncbi.nlm.nih.gov/34039357/'],
 ['Аминокислоты из еды','Полноценное питание','Молочные продукты, яйца, мясо, рыба и разнообразные растительные белки обеспечивают незаменимые аминокислоты.','Изолированные добавки не обязательны при достаточном полноценном питании и могут вытеснять полезную пищу.',REVIEW],
 ['BCAA или EAA','Различие составов','BCAA содержат три незаменимые аминокислоты, EAA — все девять.','Ни один комплекс не гарантирует дополнительного прироста мышц при уже достаточном рационе.',EAA],
 ['Бета-аланин и спринты','Применимость к нагрузкам','Карнозин помогает мышцам переносить накопление ионов водорода при интенсивных усилиях.','Польза зависит от длительности и характера нагрузки; для любой дистанции эффекта не гарантировано.',NIH],
 ['Цитруллин и желудок','Переносимость','Цитруллин участвует в обмене аргинина.','Возможен желудочно-кишечный дискомфорт, а данные о долгосрочной безопасности ограничены.',NIH],
 ['Глютамин и восстановление силы','Данные исследований','В отдельных исследованиях обнаруживали улучшение некоторых показателей восстановления.','Данные недостаточны для уверенной рекомендации всем спортсменам; важны отдых и питание.',NIH]
];
const dateKey=(now)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export function articleFor(now=new Date()){
 const key=dateKey(now),day=Math.floor(Date.parse(key+'T00:00:00Z')/86400000),index=((day-Math.floor(Date.parse('2026-12-20T00:00:00Z')/86400000))%topics.length+topics.length)%topics.length;
 const [title,tag,benefit,risk,source]=topics[index];
 const body='✅ Польза: '+benefit+'\n\n⚠️ Риски и ограничения: '+risk;
 return {key,index,title,tag,body,source,caption:'<b>🧬 Аминокислоты: '+title+'</b>\n<i>'+tag+'</i>\n\n'+body+'\n\n<a href="'+source+'">Научный источник</a> · Общая информация, не назначение.'};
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


