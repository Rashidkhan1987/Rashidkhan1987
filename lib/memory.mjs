import {selectStorage} from './supabase.mjs';
import {createHmac,randomUUID} from 'node:crypto';
const days=90, duration=days*86400000;
const topicAge=30*86400000;
export const help='Память добровольная и отдельная для каждого чата. /memory_on — включить на 90 дней с последнего обновления и разрешить хранение выбранных фитнес-целей, опыта, частоты тренировок, предпочтений питания, добавок и до трёх общих тем консультаций (30 дней). /remember — указать параметры. /memory — посмотреть. /forget — удалить и отключить. Полная переписка, анализы, заболевания, вес и контакты не сохраняются в профиле. Отдельная добровольная краткая память последнего ответа: /dialog_help. /forget удаляет обе памяти текущего чата и отменяет передачу новых консультаций администратору, но доставленные копии не удаляются. В группе команды и ответы видны участникам; личная память в группу не передаётся.';
export const examples='Напиши одну из команд:\n/remember цель масса\n/remember цель сила\n/remember цель выносливость\n/remember цель здоровье\n/remember опыт новичок\n/remember опыт средний\n/remember опыт продвинутый\n/remember тренировки 3\nДопустимы 1–7 тренировок в неделю. /remember питание вегетарианское; /remember добавки креатин.';
export const fields={
 'цель':{key:'goal',values:{'масса':'набор мышечной массы','сила':'развитие силы','выносливость':'выносливость','здоровье':'общая физическая форма','вес':'управление весом'}},
 'опыт':{key:'experience',values:{'новичок':'новичок','средний':'средний','продвинутый':'продвинутый'}},
 'тренировки':{key:'frequency',values:Object.fromEntries([1,2,3,4,5,6,7].map(n=>[String(n),n+' в неделю']))},
 'питание':{key:'nutrition',values:{'обычное':'без особых предпочтений','вегетарианское':'вегетарианское','веганское':'веганское','растительное':'преимущественно растительное'}},
 'добавки':{key:'supplements',values:{'нет':'не принимает','креатин':'креатин','протеин':'протеин','оба':'креатин и протеин'}}
};
const topicPatterns=[['креатин',/креатин|creatine/i],['спортивные добавки',/протеин|добавк|бета.?аланин|аминокислот|supplement/i],['тренировки',/тренир|упражнен|подход|кардио|жим|workout/i],['питание',/питани|рацион|углевод|белок|nutrition/i],['восстановление',/восстановлен|сон|отдых/i]];
export function profilePath(token,chat,user) {
 if(!token||!Number.isSafeInteger(chat)||!Number.isSafeInteger(user)||user<=0) return null;
 return 'profiles/v1/'+createHmac('sha256',token).update('memory/v1:'+chat+':'+user).digest('hex')+'.json';
}
export function memoryCommand(text,username) {
 const m=String(text||'').trim().match(/^\/(memory_help|memory_on|memory|remember|forget)(?:@([a-zA-Z0-9_]+))?(?:\s+([\s\S]*))?$/i);
 if(!m || m[2]&&m[2].toLowerCase()!==username.toLowerCase())return null;
 return {name:m[1].toLowerCase(),arg:(m[3]||'').trim()};
}
export function parseField(arg) {
 const [field,value,...rest]=String(arg||'').toLowerCase().trim().split(/\s+/);
 const spec=fields[field];
 if(!spec||rest.length||!Object.hasOwn(spec.values,value))return null;
 return [spec.key,spec.values[value]];
}
export function topicFor(text) {return topicPatterns.find(([,rx])=>rx.test(text))?.[0]||null;}
function valid(record) {return record?.version===1 && Number.isFinite(record.expiresAt) && record.expiresAt>Date.now();}
export function safeProfile(p) {
 if(!valid(p))return null;
 const attrs={};for(const spec of Object.values(fields))if(Object.values(spec.values).includes(p.attrs?.[spec.key]))attrs[spec.key]=p.attrs[spec.key];
 const allowed=topicPatterns.map(([name])=>name);
 return {attrs,topics:Array.isArray(p.topics)?p.topics.filter(t=>allowed.includes(t)&&Number.isFinite(p.topicDates?.[t])&&Date.now()-p.topicDates[t]<topicAge&&p.topicDates[t]<=Date.now()).slice(0,3):[]};
}
export function describe(p) {
 const x=safeProfile(p);
 if(!x)return 'Память выключена. Сначала прочитай /memory_help и при желании отправь /memory_on.';
 const a=x.attrs;return 'Твоя память в этом чате:\nЦель: '+(a.goal||'не указана')+'\nОпыт: '+(a.experience||'не указан')+'\nТренировки: '+(a.frequency||'не указаны')+'\nПитание: '+(a.nutrition||'не указано')+'\nДобавки: '+(a.supplements||'не указаны')+'\nТемы: '+(x.topics.join(', ')||'пока нет')+'\nИзменить: /remember. Удалить: /forget.';
}
export function refresh(profile){return {version:1,expiresAt:Date.now()+duration,attrs:profile.attrs||{},topics:profile.topics||[],topicDates:profile.topicDates||{},coach:profile.coach||null,useJournal:profile.useJournal===true};}
async function sdk(){return import('@vercel/blob');}
export const blobStorage={
 async read(path){
  const {get}=await sdk();
  for(let attempt=0;attempt<2;attempt++)try{
   const r=await get(path,{access:'private',useCache:false,abortSignal:AbortSignal.timeout(7000)});if(!r)return null;if(r.statusCode!==200||!r.stream)throw Error('memory_read_failed');return {profile:await new Response(r.stream).json(),etag:r.blob?.etag||r.headers?.get('etag')||undefined};
  }catch(e){
   const reason=String(e?.name)+' '+String(e?.message);
   const code=/token|credential|denied|unauthorized|forbidden/i.test(reason)?'auth':/quota|limit|too many/i.test(reason)?'limit':/timeout|abort/i.test(reason)?'timeout':/paused|suspended/i.test(reason)?'paused':/network|fetch failed/i.test(reason)?'network':e instanceof SyntaxError?'json':'other';
   if(!attempt&&['timeout','network'].includes(code)){await new Promise(resolve=>setTimeout(resolve,300));continue}
   console.error('Storage read failed',code);
   throw e;
  }
 },
 // List only an application-owned prefix; follow all pages, never a stale cached list.
 async listPaths(prefix){const {list}=await sdk();const signal=AbortSignal.timeout(10000);let cursor;const paths=[];do{const page=await list({prefix,limit:1000,...(cursor?{cursor}:{}),abortSignal:signal});paths.push(...page.blobs.map(b=>b.pathname));if(!page.hasMore)break;if(!page.cursor||page.cursor===cursor)throw Error('blob_list_cursor');cursor=page.cursor;}while(true);return paths;},
 // For a conflicted legacy index, get the authoritative CAS version from HEAD
 // on both sides of an origin read; do not overwrite if the version changed.
 async readConsistent(path){const {head}=await sdk();const opts={abortSignal:AbortSignal.timeout(7000)};const first=await head(path,opts);const row=await this.read(path);const last=await head(path,opts);if(!row||!first.etag||first.etag!==last.etag)throw Error('precondition: changed during read');return {...row,etag:last.etag};},
 async write(path,profile,etag,ttlDays=days){const {put}=await sdk();return put(path,JSON.stringify(profile),{access:'private',addRandomSuffix:false,contentType:'application/json',ttlDays,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{}),abortSignal:AbortSignal.timeout(7000)});},
 async remove(path,etag){const {del}=await sdk();await del(path,{...(etag?{ifMatch:etag}:{}),abortSignal:AbortSignal.timeout(7000)});}
};
export const storage=selectStorage(blobStorage);
export async function handleMemory(cmd,path,db=storage){
 if(cmd.name==='memory_help')return help;
 if(!path)return 'Память доступна только для личных аккаунтов, не для анонимных сообщений.';
 if(cmd.name==='remember'&&!cmd.arg)return examples;
 const old=await db.read(path);const p=old?.profile;const active=safeProfile(p);
 if(cmd.name==='memory')return describe(p);
 if(cmd.name==='forget'){if(old)await db.remove(path,old.etag);return 'Память этого чата удалена и выключена.';}
 if(cmd.name==='memory_on'){
  if(active)return 'Память уже включена. '+examples;
  await db.write(path,refresh({attrs:{},topics:[]}),old?.etag);
  return 'Память включена. Сохраняются только разрешённые фитнес-параметры до 90 дней без обновлений и общие темы до 30 дней. '+examples;
 }
 if(!active)return 'Память выключена. /memory_help объясняет условия, /memory_on включает её.';
 const parsed=parseField(cmd.arg);if(!parsed)return 'Не могу сохранить свободный текст или чувствительные сведения. '+examples;
 const [key,value]=parsed;active.attrs[key]=value;
 await db.write(path,refresh({...active,topicDates:p.topicDates,coach:p.coach,useJournal:p.useJournal}),old.etag);
 return 'Запомнил: '+value+'. /memory покажет профиль.';
}
export async function rememberTopic(path,old,text,db=storage){
 const p=safeProfile(old?.profile),topic=topicFor(text);if(!p)return;
 const before=JSON.stringify(p);
 const topicDates={...(old.profile.topicDates||{})};
 if(topic){p.topics=[topic,...p.topics.filter(t=>t!==topic)].slice(0,3);topicDates[topic]=Date.now();}
 // Only explicit, allowlisted fitness parameters, not raw messages or inferred health data.
 const t=String(text||'').toLowerCase();
 const count=t.match(/(?:^|[^\p{L}\d])([1-7]|один|одна|два|две|три|четыре|пять|шесть|семь)\s*(?:раз(?:а)?|трениров(?:ки|ок|ку))\s*(?:в|за)\s*недел/iu);
 if(count&&(/(?:^|\s)(?:я|хочу|могу|буду|планирую|тренируюсь|занимаюсь)(?:\s|$)/u.test(t)||/^(?:[1-7]|один|одна|два|две|три|четыре|пять|шесть|семь)\s/.test(t))&& !/[?？]/.test(t) && !/или|либо|(?:не|меньше|больше)\s+(?:хочу|могу|буду|тренир|[1-7]|один|два|три|четыре|пять|шесть|семь)|(?:[1-7]\s*[-–—]\s*[1-7])/.test(t)){
  const nums={один:1,одна:1,два:2,две:2,три:3,четыре:4,пять:5,шесть:6,семь:7};
  p.attrs.frequency=(nums[count[1]]||Number(count[1]))+' в неделю';
 }
 if(!/[?？]/.test(t)&&!/(?:^|\s)(?:не|или|либо)(?:\s|$)/.test(t)){
  const goal=t.match(/(?:моя цель|цель|хочу)\s*[:—-]?\s*(?:набрать\s+(?:мышечную\s+)?массу|набор\s+(?:мышечной\s+)?массы|набор мышц|развить силу|развитие силы|стать сильнее|улучшить выносливость|развитие выносливости|общая физическая форма)/u)?.[0];
  if(goal)p.attrs.goal=/масс|мышц/.test(goal)?'набор мышечной массы':/сил/.test(goal)?'развитие силы':/вынослив/.test(goal)?'выносливость':'общая физическая форма';
  const exp=t.match(/^(?:я\s+)?(новичок|средний|продвинутый)(?:\s+уровень)?[.!]?$/u)?.[1];
  if(exp)p.attrs.experience=exp;
 }
 if(!/[?？]/.test(t)&&!/(?:^|\s)(?:не|или|либо)(?:\s|$)/.test(t)){
  if(/^(?:я )?вегетариан(?:ец|ка)[.!]?$/.test(t))p.attrs.nutrition='вегетарианское';
  if(/^(?:я )?веган(?:ка)?[.!]?$/.test(t))p.attrs.nutrition='веганское';
  if(/^(?:я )?(?:принимаю|пью) креатин[.!]?$/.test(t))p.attrs.supplements='креатин';
  if(/^(?:я )?(?:принимаю|пью) протеин[.!]?$/.test(t))p.attrs.supplements='протеин';
 }
 if(JSON.stringify(p)===before&&!topic)return;
 await db.write(path,refresh({...p,topicDates:Object.fromEntries(p.topics.map(k=>[k,topicDates[k]])),coach:old.profile.coach,useJournal:old.profile.useJournal}),old.etag);
}
export async function probeMemory(db=storage){
 const path='probe/'+randomUUID()+'.json';
 const value=refresh({attrs:{},topics:[]});
 let out=await db.write(path,value,undefined,1);
 try{
  const r=await db.read(path);if(r?.profile?.version!==1)throw Error('probe_read_failed');
  if(!r.etag)throw Error('etag_missing');
  out=await db.write(path,{...value,probeUpdated:true},r.etag,1);
  const updated=await db.read(path);if(updated?.profile?.probeUpdated!==true||!updated.etag)throw Error('probe_update_failed');
  out=updated;
 }finally{const current=await db.read(path);if(current)await db.remove(path,current.etag||out?.etag);}
 
}
