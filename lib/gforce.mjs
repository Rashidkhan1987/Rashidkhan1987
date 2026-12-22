import {isIPv4} from 'node:net';
import {createHmac,createHash,timingSafeEqual,randomUUID} from 'node:crypto';
const day=86400000;
const digest=s=>createHash('sha256').update(s).digest();
const hmac=(token,s)=>createHmac('sha256',token).update(s).digest('hex');
const valid=k=>typeof k==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(k)&&Buffer.from(k,'base64').toString('base64')===k&&Buffer.from(k,'base64').some(Boolean);
export class VPNError extends Error{constructor(message,status=400){super(message);this.status=status}}
function requireVPN(ok,msg='Нет доступа',status=403){if(!ok)throw new VPNError(msg,status)}
function cleanStats(s,now){
 if(!s||![s.rx,s.tx,s.seen].every(x=>Number.isSafeInteger(x)&&x>=0)||s.seen>now+60000)return null;
 return {rx:s.rx,tx:s.tx,seen:s.seen};
}
export async function vpnAction({token,id,name,owner,db,clubPath,body,now=Date.now(),secret}){
 const base='gforce/v1/'+hmac(token,'vpn-registry');
 const path=base+'.json',live=base+'-live.json';
 const node=body.action==='vpn_node';
 const claim=body.action==='vpn_claim';
 // A short-lived bearer grant can only bind one public key to the approved revision.
 const sign=value=>hmac(token,'gforce-device/v1:'+value);
 let grant;
 if(claim){
  requireVPN(typeof body.ticket==='string'&&/^[a-f0-9]{16}\.[a-f0-9-]{36}\.[a-f0-9-]{36}\.\d{13}\.[a-f0-9]{64}$/.test(body.ticket));
  grant=body.ticket.split('.');
  requireVPN(timingSafeEqual(Buffer.from(sign(grant.slice(0,4).join('.')),'hex'),Buffer.from(grant[4],'hex'))&&Number(grant[3])>now,'Ссылка устарела. Открой GForce VPN заново.');
 }
 const admin=!!id&&id===owner;
 const op=body.op||'view';
 if(!node&&!admin&&!claim)requireVPN(['view','apply','cancel','request','start','renew'].includes(op));
 if(node)requireVPN(/^Bearer [a-f0-9]{32}$/.test(secret||''));
 const old=await db.read(path),state=old?.profile||{rows:{}},rows=state.rows;
 if(node)requireVPN(state.hash&&timingSafeEqual(digest(secret.slice(7)),Buffer.from(state.hash,'hex')));
 const code=id?hmac(token,'club-member/v1:'+id).slice(0,16):null;
 const members=(await db.read(clubPath))?.profile?.members||{};
 // New Telegram requests have their own approval lifecycle. Never reactivate
 // an older club-bound grant merely because the entry rule changed.
 const clubActive=c=>members[c]?.until>now&&!members[c].manual&&!!members[c].id;
 const eligible=c=>rows[c]?.direct===true||clubActive(c);
 const signedIn=Number.isSafeInteger(id)&&id>0&&!admin;
 const allowed=signedIn&&(!rows[code]||rows[code].direct===true||(clubActive(code)&&members[code].id===id));
 const prev=await db.read(live);
 let snapshot=prev?.profile;
 const fresh=()=>!!(snapshot&&snapshot.epoch===state.epoch&&now-snapshot.at<150000);
 if(node){
  requireVPN(isIPv4(body.ip)&&valid(body.pub)&&Array.isArray(body.stats)&&body.stats.length<=253,'Invalid report',400);
  const devices=Object.values(rows).filter(r=>r.key&&eligible(r.code)&&r.until>now).map(({ip,key,until})=>({ip,key,until}));
  const stats={};
  for(const d of devices){
   const s=body.stats.find(x=>x?.key===d.key&&x?.ip===d.ip);
   if(s)stats[d.key]=cleanStats(s,now);
  }
  snapshot={epoch:state.epoch,at:now,stats,ip:body.ip,pub:body.pub,personal:cleanStats(body.personal,now)};
  await db.write(live,snapshot,prev?.etag,1);
  return {devices};
 }
 if(claim){
  const r=rows[grant[0]];
  requireVPN(r&&grant[1]===r.rev&&grant[2]===state.epoch&&eligible(r.code)&&r.until>now,'Ссылка недействительна. Вернись в Gsport.');
  requireVPN(fresh(),'Сервер временно недоступен. Повтори через минуту.',503);
  requireVPN(valid(body.key)&&body.key!==snapshot.pub&&!Object.values(rows).some(x=>x.key===body.key),'Нужен новый ключ.',400);
  requireVPN(old.etag);
  r.key=body.key;r.rev=randomUUID();
  try{await db.write(path,state,old.etag,730)}
  catch{throw new VPNError('Обнови раздел GForce VPN и попробуй снова.',409)}
  return {ip:'10.78.0.'+r.ip+'/32',pub:snapshot.pub,endpoint:snapshot.ip+':51821'};
 }
 const current=rows[code];
 const checkRevision=r=>requireVPN(r&&body.rev===r.rev,'Данные изменились. Обнови раздел.',409);
 function freeIP(){
  const used=new Set(Object.values(rows).filter(r=>!r.until||r.until>now).map(r=>r.ip));
  let ip=2;while(used.has(ip))ip++;
  requireVPN(ip<=254,'Нет свободных мест.',409);
  return ip;
 }
 if(op==='auto'){
  requireVPN(admin&&typeof body.enabled==='boolean'&&body.rev===state.epoch&&!!state.hash);
  state.paused=!body.enabled;
 }else if(op==='start'){
  requireVPN(signedIn&&body.consent===true&&allowed);
  requireVPN(!current||(!current.until&&current.direct&&!current.key),'Пробный период уже использован.',409);
  requireVPN(!state.paused&&fresh(),'Пробный доступ временно недоступен. Обнови раздел.',409);
  rows[code]={code,direct:true,name:name||'',key:null,ip:current?.ip??freeIP(),created:now,until:now+3*day,rev:randomUUID()};
 }else if(op==='renew'){
  requireVPN(signedIn&&allowed&&current?.until&&!current.renewal);
  checkRevision(current);
  current.renewal=now;current.rev=randomUUID();

 }else if(op==='pair'){
  requireVPN(admin&&!state.hash);
  requireVPN(typeof body.pin==='string'&&/^[a-f0-9]{32}$/.test(body.pin),'Введи 32 символа из консоли.',400);
  state.hash=digest(body.pin).toString('hex');state.epoch=randomUUID();
 }else if(op==='reset'){
  requireVPN(admin&&!fresh()&&state.hash&&body.rev===state.epoch);
  delete state.hash;delete state.epoch;snapshot=null;
 }else if(op==='apply'||op==='request'){
  requireVPN(signedIn);
  if(op==='apply')requireVPN(fresh()&&clubActive(code)&&members[code].id===id);
  requireVPN((op==='request'||(valid(body.key)&&body.key!==snapshot.pub))&&body.consent===true,'Проверь публичный ключ и согласие.',400);
  requireVPN(!current,'Заявка уже существует.',409);
  requireVPN(op==='request'||!Object.values(rows).some(r=>r.key===body.key),'Этот ключ уже зарегистрирован.',409);
  const ip=freeIP();
  rows[code]={code,direct:op==='request',key:op==='request'?null:body.key,ip,created:now,until:0,rev:randomUUID()};
 }else if(op==='cancel'){
  checkRevision(current);requireVPN(!current.until);delete rows[code];
 }else if(['trial','extend','stop','reject','decline'].includes(op)){
  requireVPN(admin&&/^[a-f0-9]{16}$/.test(body.code));
  const r=rows[body.code];checkRevision(r);
  if(op==='reject'){requireVPN(!r.until);delete rows[body.code]}
  else{
   if(op==='decline'){requireVPN(r.renewal);delete r.renewal}
   else if(op==='stop'){requireVPN(r.until>now);r.until=now;delete r.renewal}
   else{
    requireVPN(fresh()&&eligible(r.code),'Нет связи с сервером или истёк профиль клуба.',409);
    requireVPN(op==='trial'?!r.until:!!r.until);
    const days=body.days??30;
    requireVPN([7,30,90].includes(days),'Выбери 7, 30 или 90 дней.',400);
    if(r.until&&r.until<=now&&Object.values(rows).some(x=>x!==r&&x.ip===r.ip&&(!x.until||x.until>now)))r.ip=freeIP();
    r.until=op==='trial'?now+3*day:Math.max(now,r.until)+days*day;
    delete r.renewal;
    requireVPN(r.until<=now+365*day,'Максимум год вперёд.',400);
   }
   r.rev=randomUUID();
  }
 }else requireVPN(op==='view','Неизвестное действие.',400);
 if(op!=='view'){
  try{await db.write(path,state,old?.etag,730)}
  catch(e){if(/conflict|precondition/i.test(e.message))throw new VPNError('Обнови раздел и проверь изменения.',409);throw e}
 }
 function info(r){
  const stats=fresh()?snapshot.stats[r.key]:null;
  const granted=eligible(r.code)&&r.until>now;
  return {code:r.code,rev:r.rev,until:r.until,eligible:eligible(r.code),created:r.created,
   renewal:!!r.renewal,pending:!r.until,configured:!!r.key,granted,stats:granted?stats:null,removing:!granted&&!!stats,
   ...(granted&&stats&&r.code===code?{ip:'10.78.0.'+r.ip+'/32',pub:snapshot.pub,endpoint:snapshot.ip+':51821'}:{})};
 }
 const result={admin,auto:!state.paused,now,online:fresh(),allowed,at:snapshot?.at||0};
 if(admin)Object.assign(result,{paired:!!state.hash,rev:state.epoch,personal:fresh()?snapshot.personal:null,
  clients:Object.values(rows).map(r=>({...info(r),label:members[r.code]?.label||r.name||''})).sort((a,b)=>Number(b.pending||b.renewal)-Number(a.pending||a.renewal)||b.created-a.created)});
 else if(rows[code]){
  result.mine=info(rows[code]);
  if(allowed&&result.mine.granted&&fresh()){
   const value=[code,rows[code].rev,state.epoch,now+300000].join('.');
   result.mine.ticket=value+'.'+sign(value);
  }
 }
 return result;
}
