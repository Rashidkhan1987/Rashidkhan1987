import {isIPv4} from 'node:net';
import {createHmac,createHash,timingSafeEqual,randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
const day=86400000;
const forever=253402300799000;
const slots=r=>[r,r.extra?.[1],r.extra?.[2]];
// Existing profiles and the primary node retain the original registry and credentials.
export const vpnRegions=Object.freeze(['jp','nl','sg','de']);
const regionOf=d=>d?.region||'nl';
const regionOK=r=>vpnRegions.includes(r);
const regionsOf=s=>({nl:{hash:s.hash,epoch:s.epoch,probe:s.probe},...(s.regions||{})});
const livePath=(base,region)=>base+(region==='nl'?'-live.json':'-live-'+region+'.json');
const isFresh=(snap,config,now)=>!!(snap&&config?.epoch&&snap.epoch===config.epoch&&now-snap.at<150000);
export async function vpnLive(base,state,db,now){
 const configs=regionsOf(state);
 const results=await Promise.all(vpnRegions.filter(r=>configs[r]?.hash).map(async r=>isFresh((await db.read(livePath(base,r)))?.profile,configs[r],now)));
 return results.some(Boolean);
}
// Derive the direct HTTPS probe only from the authenticated node's public address.
function publicIPv4(ip){
 if(!isIPv4(ip))return false;
 const [a,b,c]=ip.split('.').map(Number);
 return a>0&&a<224&&a!==10&&a!==127&&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&(b===168||b===0||b===88&&c===99))&&!(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113);
}
function safeProbe(value,ip){
 if(value==='')return '';
 if(typeof value!=='string'||value.length>250)throw new VPNError('Укажи HTTPS-адрес сервера.',400);
 try{
  const u=new URL(value);
  if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.pathname==='/gforce-ping'&&((/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)&&!u.hostname.endsWith('.local'))||(publicIPv4(u.hostname)&&u.hostname===ip)))return publicIPv4(u.hostname)?'':u.href;
 }catch{}
 throw new VPNError('Укажи HTTPS-адрес сервера с путём /gforce-ping.',400);
}
export const registry=token=>'gforce/v1/'+hmac(token,'vpn-registry');
const digest=s=>createHash('sha256').update(s).digest();
const hmac=(token,s)=>createHmac('sha256',token).update(s).digest('hex');
const valid=k=>typeof k==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(k)&&Buffer.from(k,'base64').toString('base64')===k&&Buffer.from(k,'base64').some(Boolean);
export class VPNError extends Error{constructor(message,status=400){super(message);this.status=status}}
function requireVPN(ok,msg='Нет доступа',status=403){if(!ok)throw new VPNError(msg,status)}
function cleanStats(s,now){
 if(!s||![s.rx,s.tx,s.seen].every(x=>Number.isSafeInteger(x)&&x>=0)||s.seen>now+60000)return null;
 return {rx:s.rx,tx:s.tx,seen:s.seen};
}
// The external browser receives a short-lived first-device grant, never Telegram initData.
function trialKey(token){return createHmac('sha256',token).update('gforce-first/v1').digest()}
function offer(token,data){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',trialKey(token),iv);
 const raw=Buffer.concat([iv,c.update(JSON.stringify(data),'utf8'),c.final(),c.getAuthTag()]);
 return 'first.'+raw.toString('base64url');
}
function readOffer(token,ticket){
 try{
  if(ticket.length>1024)throw Error();
  const bytes=Buffer.from(ticket.slice(6),'base64url');
  if(bytes.toString('base64url')!==ticket.slice(6))throw Error();
  const d=createDecipheriv('aes-256-gcm',trialKey(token),bytes.subarray(0,12));
  d.setAuthTag(bytes.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString());
 }catch{throw new VPNError('Обнови раздел GForce VPN.',403)}
}
const periods=[1,3,6,12];
const defaults={rev:'initial',prices:[199,499,899,1499],rent:1380};
const amount=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000;
function addMonths(ms,n){
 const d=new Date(ms),date=d.getUTCDate();
 d.setUTCMonth(d.getUTCMonth()+n,1);
 const last=new Date(d);last.setUTCMonth(last.getUTCMonth()+1,0);
 d.setUTCDate(Math.min(date,last.getUTCDate()));return d.getTime();
}
// Separate from the WireGuard registry. A bookkeeping edit cannot change service access.
async function ledger(db,path,body,now,receipts=[]){
 const old=await db.read(path),book=old?.profile||{rev:'initial',entries:[]};
 const merged=()=>({rev:book.rev,entries:[...book.entries,...receipts.map(e=>({...e,voided:book.corrections?.[e.id]||null}))].sort((a,b)=>b.at-a.at)});
 if(body.op==='ledger')return merged();
 requireVPN(body.rev===book.rev,'Журнал изменился. Открой его заново.',409);
 if(body.op==='void'){
  const entry=book.entries.find(e=>e.id===body.entry);
  if(entry){requireVPN(!entry.voided);entry.voided=now}
  else{
   requireVPN(receipts.some(e=>e.id===body.entry)&&!book.corrections?.[body.entry]);
   book.corrections??={};book.corrections[body.entry]=now;
  }
 }else{
  requireVPN(['income','expense'].includes(body.kind)&&amount(body.amount),'Введи сумму от 1 до 1 000 000 ₽.',400);
  requireVPN(typeof body.memo==='string'&&body.memo.length<=64,'До 64 символов.',400);
  book.entries.unshift({id:randomUUID(),at:now,kind:body.kind,amount:body.amount,memo:body.memo.trim()});
 }
 book.rev=randomUUID();
 try{await db.write(path,book,old?.etag,730)}catch{throw new VPNError('Проверь журнал перед повтором.',409)}
 return merged();
}
function nextIP(rows,now,reserved=[]){
  const used=new Set(Object.values(rows).filter(r=>!r.until||r.until>now).flatMap(r=>slots(r).filter(Boolean).map(d=>d.ip)).concat(reserved));
  let ip=2;while(used.has(ip))ip++;
  requireVPN(ip<=254,'Нет свободных мест.',409);
  return ip;
 }
export function restoreAddress(rows,r,now){
    if(r.until&&r.until<=now){
     const busy=new Set(Object.values(rows).filter(x=>x!==r&&(!x.until||x.until>now)).flatMap(x=>slots(x).filter(Boolean).map(d=>d.ip)));
     for(const [i,d] of slots(r).entries()){
      if(!d||!busy.has(d.ip))continue;
      if(i)delete r.extra[i];
      else{r.ip=nextIP(rows,now,slots(r).filter(Boolean).map(d=>d.ip));r.key=null;delete r.bundle;delete r.bundleHash}
     }
    }
}
export async function vpnAction({token,id,name,owner,db,clubPath,body,now=Date.now(),secret}){
 const base=registry(token);
 const path=base+'.json';
 const node=body.action==='vpn_node';
 const bundleClaim=body.action==='vpn_bundle_claim',bundleSync=body.action==='vpn_bundle_sync';
 const claim=body.action==='vpn_claim'||bundleClaim;
 // A short-lived bearer grant can only bind one public key to the approved revision.
 const sign=value=>hmac(token,'gforce-device/v1:'+value);
 let grant,first;
 if(claim&&typeof body.ticket==='string'&&body.ticket.startsWith('first.')){
  first=readOffer(token,body.ticket);
  requireVPN(first.expires>now&&body.consent===true,'Ссылка устарела. Открой GForce VPN заново.');
 }else if(claim){
  requireVPN(typeof body.ticket==='string'&&/^[a-f0-9]{16}\.[a-f0-9-]{36}\.[a-f0-9-]{36}\.\d{13}\.[a-f0-9]{64}$/.test(body.ticket));
  grant=body.ticket.split('.');
  requireVPN(timingSafeEqual(Buffer.from(sign(grant.slice(0,4).join('.')),'hex'),Buffer.from(grant[4],'hex'))&&Number(grant[3])>now,'Ссылка устарела. Открой GForce VPN заново.');
 }
 const admin=!!id&&id===owner;
 // Independent, owner-only profile on wgclub; the legacy wgpilot is unchanged.
 const ownerCode=Number.isSafeInteger(owner)&&owner>0?hmac(token,'gforce-owner/v1:'+owner).slice(0,16):null;
 const op=body.op||'view';
 if(!node&&!admin&&!claim&&!bundleSync)requireVPN(['view','apply','cancel','request','start','renew','notify','remove_device','request_restore','cancel_restore'].includes(op));
 if(['ledger','record','void'].includes(op)){
  requireVPN(admin&&!claim&&!node&&!bundleSync);
  const receipts=(await db.read(path))?.profile?.receipts||[];
  return ledger(db,base+'-ledger.json',body,now,receipts);
 }
 if(node)requireVPN(/^Bearer [a-f0-9]{32}$/.test(secret||''));
 const old=await db.read(path),state=old?.profile||{rows:{}},rows=state.rows;
 const configs=regionsOf(state);
 const nodeRegion=node?vpnRegions.find(r=>configs[r]?.hash&&timingSafeEqual(digest(secret.slice(7)),Buffer.from(configs[r].hash,'hex'))):null;
 if(node)requireVPN(nodeRegion);

 const freeIP=reserved=>nextIP(rows,now,reserved);
 const code=id?hmac(token,'club-member/v1:'+id).slice(0,16):null;
 const members=(await db.read(clubPath))?.profile?.members||{};
 // New Telegram requests have their own approval lifecycle. Never reactivate
 // an older club-bound grant merely because the entry rule changed.
 const clubActive=c=>members[c]?.until>now&&!members[c].manual&&!!members[c].id;
 const eligible=c=>rows[c]?.ownerProfile===true?c===ownerCode:rows[c]?.direct===true||clubActive(c);
 const signedIn=Number.isSafeInteger(id)&&id>0&&!admin;
 const removed=!!state.deleted?.[code];
 const restoration=c=>state.restoration?.[c];
 const restoreRev=c=>hmac(token,'vpn-restore/v1:'+c+':'+state.deleted?.[c]+':'+(restoration(c)?.rev||''));
 const allowed=signedIn&&!removed&&(!rows[code]||rows[code].direct===true||(clubActive(code)&&members[code].id===id));
 const snapshots={};
 const regionKeys=node?[nodeRegion]:vpnRegions.filter(r=>configs[r]?.hash);
 await Promise.all(regionKeys.map(async r=>{snapshots[r]=await db.read(livePath(base,r))}));
 const snapshotFor=r=>snapshots[r]?.profile;
 const regionalFresh=r=>isFresh(snapshotFor(r),configs[r],now);
 const fresh=()=>vpnRegions.some(regionalFresh);
 if(node){
  const previous=snapshotFor(nodeRegion)?.epoch===configs[nodeRegion].epoch?snapshotFor(nodeRegion):null;
  requireVPN(isIPv4(body.ip)&&valid(body.pub)&&Array.isArray(body.stats)&&body.stats.length<=253,'Invalid report',400);
  const devices=Object.values(rows).filter(r=>eligible(r.code)&&r.until>now)
   .flatMap(r=>slots(r).filter(d=>d?.key&&(d.bundle===true||regionOf(d)===nodeRegion)).map(({ip,key})=>({ip,key,until:r.until})));
  const stats={},connections={};
  for(const d of devices){
   const s=body.stats.find(x=>x?.key===d.key&&x?.ip===d.ip);
   if(s)stats[d.key]=cleanStats(s,now);
   const prior=previous?.connections?.[d.key],seen=stats[d.key]?.seen;
   if(prior&&now-prior<day)connections[d.key]=prior;
   if(seen&&!previous?.stats?.[d.key]?.seen&&!prior&&now-seen<180000)connections[d.key]=seen;
  }
  const snapshot={epoch:configs[nodeRegion].epoch,at:now,stats,connections,ip:body.ip,pub:body.pub,personal:cleanStats(body.personal,now)};
  await db.write(livePath(base,nodeRegion),snapshot,snapshots[nodeRegion]?.etag,1);
  return {devices};
 }
 // Bundle capability is scoped to one device, not the Telegram account or node.
 const bundleDirectory=(r,d)=>({active:eligible(r.code)&&r.until>now,until:r.until,ip:'10.78.0.'+d.ip+'/32',
  regions:vpnRegions.flatMap(region=>{
   const snap=snapshotFor(region),cfg=configs[region];
   return cfg?.hash&&cfg.epoch&&snap?.epoch===cfg.epoch&&publicIPv4(snap.ip)&&valid(snap.pub)
    ?[{region,online:regionalFresh(region),pub:snap.pub,endpoint:snap.ip+':51821'}]:[];
  })});
 const bundleToken=(c,slot)=>'bundle.'+c+'.'+slot+'.'+hmac(token,'gforce-bundle/v1:'+body.ticket+':'+body.key);
 const matchesBundle=(d,cap)=>d?.bundle===true&&valid(d.key)&&/^[a-f0-9]{64}$/.test(d.bundleHash||'')&&timingSafeEqual(digest(cap),Buffer.from(d.bundleHash,'hex'));
 if(bundleSync){
  requireVPN(typeof secret==='string'&&/^Bearer bundle\.[a-f0-9]{16}\.[012]\.[a-f0-9]{64}$/.test(secret));
  const cap=secret.slice(7),parts=cap.split('.'),r=rows[parts[1]],d=r&&slots(r)[Number(parts[2])];
  requireVPN(matchesBundle(d,cap));
  return bundleDirectory(r,d);
 }
 if(bundleClaim){
  requireVPN(body.consent===true&&valid(body.key));
  const r=rows[first?.code??grant?.[0]];
  if(r&&eligible(r.code)&&r.until>now){
   for(const [slot,d] of slots(r).entries()){
    const cap=bundleToken(r.code,slot);
    if(d?.key===body.key&&matchesBundle(d,cap))return {...bundleDirectory(r,d),token:cap,slot};
   }
  }
 }
 const revision=(r,i)=>i?hmac(token,'vpn-slot/'+r.rev+'/'+i).slice(0,36):r.rev;
 if(claim){
  if(first){
   const previous=rows[first.code];
   requireVPN(state.hash&&state.epoch===first.epoch&&fresh(),'Сервер временно недоступен. Обнови раздел.',409);
   const rev=randomUUID();
   if(first.kind==='owner'){
    requireVPN(ownerCode&&first.code===ownerCode&&first.rev===null&&!previous,'Личный профиль уже создан. Обнови раздел.',409);
    rows[ownerCode]={code:ownerCode,ownerProfile:true,direct:true,key:null,ip:freeIP(),created:now,until:forever,rev};
   }else{
    requireVPN(!state.deleted?.[first.code]&&first.code!==ownerCode&&!previous?.ownerProfile,'Доступ закрыт администратором.',403);
    requireVPN(!state.paused,'Пробный доступ временно недоступен. Обнови раздел.',409);
    requireVPN((previous?.rev??null)===first.rev&&(!previous||(!previous.until&&previous.direct&&!previous.key)),'Профиль уже изменился. Вернись в GForce VPN и нажми «Обновить».',409);
    rows[first.code]={code:first.code,direct:true,name:first.name,key:null,ip:previous?.ip??freeIP(),created:now,until:now+3*day,rev};
   }
   grant=[first.code,rev,first.epoch];
  }
  const r=rows[grant[0]];
  const slot=r?[0,1,2].find(i=>revision(r,i)===grant[1]):undefined;
  requireVPN(slot!==undefined&&grant[2]===state.epoch&&eligible(r.code)&&r.until>now,'Ссылка недействительна. Вернись в Gsport.');
  const region=bundleClaim?vpnRegions.find(r=>regionalFresh(r)&&publicIPv4(snapshotFor(r)?.ip)&&valid(snapshotFor(r)?.pub)):(body.region??regionOf(slots(r)[slot]));
  requireVPN(regionOK(region)&&regionalFresh(region),'Выбранный сервер временно недоступен.',503);
  const snapshot=snapshotFor(region);
  requireVPN(valid(body.key)&&!vpnRegions.some(r=>snapshotFor(r)?.pub===body.key)&&!Object.values(rows).some(x=>slots(x).some(d=>d?.key===body.key)),'Нужен новый ключ.',400);
  requireVPN(old.etag);
  const device=slots(r)[slot]||{ip:freeIP()};
  if(slot){r.extra??={};r.extra[slot]=device}
  device.key=body.key;device.region=region;r.rev=randomUUID();
  let cap;
  if(bundleClaim){cap=bundleToken(r.code,slot);device.bundle=true;device.bundleHash=digest(cap).toString('hex')}
  else{delete device.bundle;delete device.bundleHash}
  try{await db.write(path,state,old.etag,730)}
  catch{throw new VPNError('Обнови раздел GForce VPN и попробуй снова.',409)}
  if(bundleClaim)return {...bundleDirectory(r,device),token:cap,slot};
  return {slot,region,ip:'10.78.0.'+device.ip+'/32',pub:snapshot.pub,endpoint:snapshot.ip+':51821'};
 }
 const current=rows[code],draft=state.draft||defaults;
 const checkRevision=r=>requireVPN(r&&body.rev===r.rev,'Данные изменились. Обнови раздел.',409);
 if(op==='stars_price'){
  requireVPN(admin&&body.rev===(state.stars?.rev||'initial')&&Number.isInteger(body.price)&&body.price>=0&&body.price<=10000,'Проверь цену и обнови данные.',409);
  state.stars={price:body.price,rev:randomUUID()};
 }else if(['save_rates','publish_rates','hide_rates'].includes(op)){
  requireVPN(admin&&body.rev===draft.rev,'Обнови тарифы перед изменением.',409);
  if(op==='hide_rates'){
   delete state.rates;state.draft={...draft,rev:randomUUID()};
  }else{
   requireVPN(Array.isArray(body.prices)&&body.prices.length===4&&body.prices.every(amount)&&Number.isSafeInteger(body.rent)&&body.rent>=0&&body.rent<=1000000,'Проверь цены и расходы в рублях.',400);
   state.draft={prices:body.prices,rent:body.rent,rev:randomUUID()};
   if(op==='publish_rates')state.rates={prices:[...body.prices],rev:state.draft.rev};
  }
 }else if(op==='owner_remove'){
  const r=rows[ownerCode];
  requireVPN(admin&&r?.ownerProfile===true);
  checkRevision(r);
  requireVPN([0,1,2].includes(body.slot)&&slots(r)[body.slot]?.key);
  if(body.slot)delete r.extra[body.slot];else{r.key=null;delete r.bundle;delete r.bundleHash}
  r.rev=randomUUID();
 }else if(op==='notify'||op==='remove_device'){
  requireVPN(signedIn&&current?.until);
  checkRevision(current);
  if(op==='notify'){
   requireVPN(typeof body.enabled==='boolean');
   if(body.enabled)current.chat=id;else delete current.chat;
  }else{
   requireVPN([0,1,2].includes(body.slot)&&slots(current)[body.slot]?.key);
   if(body.slot)delete current.extra[body.slot];else{current.key=null;delete current.bundle;delete current.bundleHash}
  }
  current.rev=randomUUID();
 }else if(op==='auto'){
  requireVPN(admin&&typeof body.enabled==='boolean'&&body.rev===state.epoch&&!!state.hash);
  state.paused=!body.enabled;
 }else if(op==='start'){
  requireVPN(signedIn&&body.consent===true&&allowed);
  requireVPN(!current||(!current.until&&current.direct&&!current.key),'Пробный период уже использован.',409);
  requireVPN(!state.paused&&fresh(),'Пробный доступ временно недоступен. Обнови раздел.',409);
  rows[code]={code,direct:true,name:name||'',key:null,ip:current?.ip??freeIP(),created:now,until:now+3*day,rev:randomUUID()};
 }else if(op==='renew'){
  requireVPN(signedIn&&allowed&&current?.until&&current.until!==forever&&!current.renewal&&!(current.sub?.end>now||current.checkout?.lock>now));
  checkRevision(current);
  if(body.months!==undefined){
   requireVPN(state.rates&&body.rateRev===state.rates.rev&&periods.includes(body.months),'Тарифы изменились. Обнови раздел.',409);
   current.order={months:body.months,price:state.rates.prices[periods.indexOf(body.months)]};
  }
  current.renewal=now;current.rev=randomUUID();

 }else if(op==='pair_region'){
  requireVPN(admin&&state.hash&&regionOK(body.region)&&body.region!=='nl'&&!configs[body.region]?.hash);
  requireVPN(typeof body.pin==='string'&&/^[a-f0-9]{32}$/.test(body.pin),'Введи 32 символа из консоли.',400);
  const hash=digest(body.pin).toString('hex');
  requireVPN(!Object.values(configs).some(c=>c.hash===hash),'У сервера должен быть отдельный код.',400);
  state.regions??={};state.regions[body.region]={hash,epoch:randomUUID()};
 }else if(op==='probe'){
  requireVPN(admin&&regionOK(body.region)&&configs[body.region]?.hash);
  const probe=safeProbe(body.probe,regionalFresh(body.region)?snapshotFor(body.region).ip:null);
  if(body.region==='nl')state.probe=probe;else state.regions[body.region].probe=probe;
 }else if(op==='reset_region'){
  requireVPN(admin&&regionOK(body.region)&&body.region!=='nl'&&configs[body.region]?.hash&&!regionalFresh(body.region)&&body.rev===configs[body.region].epoch);
  delete state.regions[body.region];delete configs[body.region];
 }else if(op==='pair'){
  requireVPN(admin&&!state.hash);
  requireVPN(typeof body.pin==='string'&&/^[a-f0-9]{32}$/.test(body.pin),'Введи 32 символа из консоли.',400);
  const hash=digest(body.pin).toString('hex');
  requireVPN(!Object.values(configs).some(c=>c.hash===hash),'У сервера должен быть отдельный код.',400);
  state.hash=hash;state.epoch=randomUUID();
 }else if(op==='reset'){
  requireVPN(admin&&!fresh()&&state.hash&&body.rev===state.epoch);
  delete state.hash;delete state.epoch;snapshots.nl=null;delete configs.nl;
 }else if(op==='request_restore'||op==='cancel_restore'){
  requireVPN(signedIn&&removed&&!current,'Доступ не был удалён.',409);
  if(op==='request_restore'){
   requireVPN(body.consent===true,'Подтверди согласие.',400);
   requireVPN(!restoration(code),'Заявка уже отправлена.',409);
   state.restoration??={};
   state.restoration[code]={at:now,name:name||'',rev:randomUUID()};
  }else{
   requireVPN(restoration(code)&&body.rev===restoreRev(code),'Обнови раздел.',409);
   delete state.restoration[code];
  }
 }else if(op==='restore_client'||op==='reject_restore'){
  const c=body.code;
  requireVPN(admin&&/^[a-f0-9]{16}$/.test(c)&&c!==ownerCode&&state.deleted?.[c]&&!rows[c]);
  requireVPN(body.rev===restoreRev(c),'Данные изменились. Обнови раздел.',409);
  if(op==='reject_restore'){
   requireVPN(restoration(c),'Заявка уже изменена.',409);
  }else{
   requireVPN([7,30,90].includes(body.days),'Выбери срок доступа.',400);
   requireVPN(fresh(),'Нет связи с сервером.',409);
   // Only the director may grant a new access period. No reused key, bundle or trial.
   rows[c]={code:c,direct:true,name:restoration(c)?.name||'',key:null,ip:freeIP(),created:now,until:now+body.days*day,rev:randomUUID()};
   delete state.deleted[c];
  }
  if(state.restoration)delete state.restoration[c];
 }else if(op==='apply'||op==='request'){
  requireVPN(signedIn&&!removed,'Доступ закрыт администратором.');
  if(op==='apply')requireVPN(regionalFresh('nl')&&clubActive(code)&&members[code].id===id);
  requireVPN((op==='request'||(valid(body.key)&&body.key!==snapshotFor('nl')?.pub))&&body.consent===true,'Проверь публичный ключ и согласие.',400);
  requireVPN(!current,'Заявка уже существует.',409);
  requireVPN(op==='request'||!Object.values(rows).some(r=>slots(r).some(d=>d?.key===body.key)),'Этот ключ уже зарегистрирован.',409);
  const ip=freeIP();
  rows[code]={code,direct:op==='request',key:op==='request'?null:body.key,ip,created:now,until:0,rev:randomUUID()};
 }else if(op==='cancel'){
  checkRevision(current);requireVPN(!current.until);delete rows[code];
 }else if(['trial','extend','grant_plan','sber_confirm','lifetime','stop','reject','decline','delete_client'].includes(op)){
  requireVPN(admin&&/^[a-f0-9]{16}$/.test(body.code));
  const r=rows[body.code];checkRevision(r);requireVPN(!r.ownerProfile);
  requireVPN(!(r.sub?.end>now||r.checkout?.lock>now),'Есть оплаченная подписка или идёт оплата. Проверь статус в Telegram.',409);
  if(op==='delete_client'){
   // Keep only the pseudonymous blocked code to prevent reuse of the free trial.
   // Receipts are independent of the profile and must remain in the registry.
   state.deleted??={};state.deleted[body.code]=now;
   if(state.restoration)delete state.restoration[body.code];
   delete rows[body.code];
  }else if(op==='reject'){requireVPN(!r.until);delete rows[body.code]}
  else{
   if(op==='decline'){requireVPN(r.renewal);delete r.renewal}
   else if(op==='stop'){requireVPN(r.until>now);r.until=now;r.stopped=true;delete r.renewal}
   else{
    requireVPN(fresh()&&eligible(r.code),'Нет связи с сервером или истёк профиль клуба.',409);
    const paid=op==='sber_confirm';
    if(paid){
     requireVPN(body.verified===true&&periods.includes(body.months)&&amount(body.amount),'Проверь сумму и срок.',400);
     requireVPN(!r.order||(r.renewal&&r.order.price===body.amount&&r.order.months===body.months),'Проверь сумму и срок заявки.',409);
     requireVPN(!(r.stopped||r.checkout?.query&&r.checkout.lock>now),'Проверь статус клиента.',409);
    }else requireVPN(op==='trial'?!r.until:!!r.until);
    const days=body.days??30;
    requireVPN([7,30,90].includes(days),'Выбери 7, 30 или 90 дней.',400);
    requireVPN(r.until!==forever);
    // Expired addresses may have been reassigned. Never re-enable a stale config on a different address.
    restoreAddress(rows,r,now);
    if(op==='grant_plan')requireVPN(r.renewal&&periods.includes(r.order?.months));
    if(paid){
     // Record the verified transfer and access in the same conditional write.
     state.receipts??=[];
     state.receipts.unshift({id:randomUUID(),at:now,kind:'income',amount:body.amount,memo:'Сбер · '+r.code.slice(0,8)+' · '+body.months+' мес.',transfer:true});
     r.lastTransfer={at:now,amount:body.amount,months:body.months};
     delete r.checkout;
    }
    r.until=paid?addMonths(Math.max(now,r.until),body.months):op==='grant_plan'?addMonths(Math.max(now,r.until),r.order.months):op==='lifetime'?forever:op==='trial'?now+3*day:Math.max(now,r.until)+days*day;
    delete r.renewal;delete r.stopped;delete r.notice;
    requireVPN(r.until===forever||r.until<=now+732*day,'Максимум два года вперёд.',400);
   }
   delete r.order;
   r.rev=randomUUID();
  }
 }else requireVPN(op==='view','Неизвестное действие.',400);
 if(op!=='view'){
  try{await db.write(path,state,old?.etag,730)}
  catch(e){if(/conflict|precondition/i.test(e.message))throw new VPNError('Обнови раздел и проверь изменения.',409);throw e}
 }
 function info(r){
  const region=regionOf(r),snapshot=snapshotFor(region),stats=regionalFresh(region)?snapshot.stats[r.key]:null;
  const granted=eligible(r.code)&&r.until>now;
  return {...(admin?{lastTransfer:r.lastTransfer,stopped:!!r.stopped}:{}),starsEligible:!!(r.direct&&r.until&&!r.stopped&&r.until!==forever&&!r.renewal),
   subscription:r.sub?.end>now?{price:r.sub.price,end:r.sub.end,canceled:!!r.sub.canceled}:null,
   code:r.code,rev:r.rev,until:r.until,eligible:eligible(r.code),created:r.created,
   lifetime:r.until===forever,notify:!!r.chat,
   devices:slots(r).map((d,slot)=>{
    const region=regionOf(d),snap=snapshotFor(region),online=regionalFresh(region);
    if(d?.bundle===true&&d.key){
     const live=vpnRegions.filter(regionalFresh).map(snapshotFor);
     const samples=live.map(s=>s.stats[d.key]).filter(Boolean);
     const stats=samples.length?{rx:samples.reduce((a,s)=>a+s.rx,0),tx:samples.reduce((a,s)=>a+s.tx,0),seen:Math.max(...samples.map(s=>s.seen))}:null;
     const connectedAt=Math.max(0,...live.map(s=>s.connections?.[d.key]||0));
     return {slot,region,bundle:true,online:fresh(),configured:true,stats:granted?stats:null,...(admin&&granted&&connectedAt?{connectedAt}:{})};
    }
    return {slot,region,online,configured:!!d?.key,
     ...(admin&&granted&&online&&d?.key&&snap.connections?.[d.key]?{connectedAt:snap.connections[d.key]}:{}),stats:granted&&online&&d?.key?snap.stats[d.key]||null:null};
   }),
   order:r.renewal?r.order:undefined,renewal:!!r.renewal,pending:!r.until,configured:!!r.key,granted,stats:granted?stats:null,removing:!granted&&!!stats,
   ...(granted&&stats&&r.code===code?{ip:'10.78.0.'+r.ip+'/32',pub:snapshot.pub,endpoint:snapshot.ip+':51821'}:{})};
 }
 const result={admin,stars:state.stars||{price:0,rev:'initial'},rates:state.rates,auto:!state.paused,now,online:fresh(),allowed,removed,at:Math.max(0,...vpnRegions.filter(regionalFresh).map(r=>snapshotFor(r).at))};
 result.regions=vpnRegions.map(region=>{
  const config=regionsOf(state)[region],online=regionalFresh(region);
  const ip=online?snapshotFor(region).ip:null;
  const probe=config?.probe||(publicIPv4(ip)?'https://'+ip+'/gforce-ping':'');
  return {region,online,paired:!!config?.hash,probe,...(admin?{rev:config?.epoch,at:online?snapshotFor(region).at:0,customProbe:config?.probe||''}:{})};
 });
 if(allowed&&fresh()&&!state.paused&&(!rows[code]||(!rows[code].until&&rows[code].direct&&!rows[code].key))){
  result.firstExpires=now+5*60000;
  result.firstTicket=offer(token,{code,name:name||'',rev:rows[code]?.rev??null,expires:result.firstExpires,epoch:state.epoch});
 }
 if(removed&&signedIn){
  result.removedCode=code;
  result.restorePending=!!restoration(code);
  if(result.restorePending)result.restoreRev=restoreRev(code);
 }
 if(admin){
  result.deletedClients=Object.entries(state.deleted||{}).filter(([c])=>/^[a-f0-9]{16}$/.test(c)&&c!==ownerCode&&!rows[c]).map(([c,at])=>({
   code:c,deletedAt:at,rev:restoreRev(c),label:restoration(c)?.name||members[c]?.label||'',requestedAt:restoration(c)?.at||null
  })).sort((a,b)=>(b.requestedAt||0)-(a.requestedAt||0)||b.deletedAt-a.deletedAt);
  Object.assign(result,{draft:state.draft||defaults,paired:!!state.hash,rev:state.epoch,personal:regionalFresh('nl')?snapshotFor('nl').personal:null,
   clients:Object.values(rows).filter(r=>!r.ownerProfile).map(r=>({...info(r),label:members[r.code]?.label||r.name||''})).sort((a,b)=>Number(b.pending||b.renewal)-Number(a.pending||a.renewal)||b.created-a.created)});
  const personalRow=rows[ownerCode];
  if(personalRow?.ownerProfile){
   result.myVPN=info(personalRow);
   if(fresh())for(const d of result.myVPN.devices){
    const value=[ownerCode,revision(personalRow,d.slot),state.epoch,now+300000].join('.');
    d.ticket=value+'.'+sign(value);
   }
  }else if(ownerCode&&!personalRow&&fresh()&&state.hash){
   result.ownerFirstExpires=now+300000;
   result.ownerFirstTicket=offer(token,{kind:'owner',code:ownerCode,rev:null,expires:result.ownerFirstExpires,epoch:state.epoch});
  }
 }else if(rows[code]){
  result.mine=info(rows[code]);
  if(allowed&&result.mine.granted&&fresh()){
   for(const d of result.mine.devices){
    const value=[code,revision(rows[code],d.slot),state.epoch,now+300000].join('.');
    d.ticket=value+'.'+sign(value);
   }
   result.mine.ticket=result.mine.devices[0].ticket;
  }
 }
 return result;
}

// Reserve each delivery with a conditional write before contacting Telegram.
export async function vpnReminders(token,db,send,now=Date.now()){
 const path=registry(token)+'.json',old=await db.read(path);
 if(!old?.etag)return;
 const state=old.profile,queue=[];
 for(const r of Object.values(state.rows)){
  if(!r.chat||!r.until||r.stopped||r.until===forever||r.until-now>day||now-r.until>=day)continue;
  if(hmac(token,'club-member/v1:'+r.chat).slice(0,16)!==r.code)continue;
  const kind=now>=r.until?'end':'soon',mark=kind+'-'+r.until;
  if(r.notice===mark)continue;
  r.notice=mark;queue.push({code:r.code,chat:r.chat,mark,kind});
  if(queue.length===15)break;
 }
 if(!queue.length&&state.keepUntil>now)return;
 state.keepUntil=now+90*day;
 await db.write(path,state,old.etag,730);
 if(!queue.length)return;
 const failed=[];
 for(let i=0;i<queue.length;i+=5){
  await Promise.all(queue.slice(i,i+5).map(async item=>{
   try{
    const text=item.kind==='end'?'Срок доступа к GForce VPN истёк.':'До окончания доступа к GForce VPN осталось не больше суток.';
    await send(token,'sendMessage',{chat_id:item.chat,text:text+' В Gsport Fitness открой GForce VPN → «Запросить продление».'});
   }catch(e){if(e.telegramRejected&&!/429/.test(e.message))return;failed.push(item)}
  }));
 }
 if(failed.length){
  const latest=await db.read(path);
  if(!latest?.etag)return;
  for(const {code,mark} of failed){
   const r=latest.profile.rows[code];
   if(r?.notice===mark)delete r.notice;
  }
  await db.write(path,latest.profile,latest.etag,730);
 }
}




