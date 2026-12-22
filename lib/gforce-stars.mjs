import {createHmac,randomUUID} from 'node:crypto';
import {registry,restoreAddress,VPNError} from './gforce.mjs';
const period=2592000;
const help='По оплате GForce VPN и возвратам напиши @Rashidos. Укажи дату и сумму в Stars. Не отправляй ключи и файл VPN.';
function check(ok,message='Обнови GForce VPN и проверь статус подписки.'){
 if(!ok)throw new VPNError(message,409);
}
async function context(token,db,id){
 const base=registry(token),path=base+'.json';
 const old=await db.read(path),s=old?.profile;
 const code=createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
 const r=s?.rows?.[code];
 check(r&&old.etag&&r.direct&&r.until);
 return {r,s,save:()=>db.write(path,s,old.etag,730),live:async now=>{
  const snap=(await db.read(base+'-live.json'))?.profile;
  check(s.epoch&&snap?.epoch===s.epoch&&now-snap.at<150000,'Нет свежего отчёта VPN. Повтори позже.');
  check(!r.stopped&&!r.renewal&&r.until!==253402300799000&&!(r.sub?.end>now)&&s.stars?.price);
  restoreAddress(s.rows,r,now);
 }};
}
export async function starsAction(token,db,api,id,body,now=Date.now()){
 const {r,s,save,live}=await context(token,db,id);
 check(body.rev===r.rev);
 if(body.op==='stars_cancel'){
  check(r.sub?.end>now&&!r.sub.canceled);
  await api(token,'editUserStarSubscription',{user_id:id,telegram_payment_charge_id:r.sub.first,is_canceled:true});
  r.sub.canceled=true;r.rev=randomUUID();await save();return {canceled:true};
 }
 check(body.op==='stars_buy'&&body.consent===true&&body.rate===s.stars?.rev&&!(r.checkout?.lock>now));
 await live(now);
 const price=s.stars.price,payload='gf1.'+randomUUID();
 const url=await api(token,'createInvoiceLink',{title:'GForce VPN · 30 дней',description:'До 3 устройств. Продление каждые 30 дней до отмены. Поддержка /paysupport.',payload,provider_token:'',currency:'XTR',prices:[{label:'30 дней',amount:price}],subscription_period:period});
 check(typeof url==='string'&&url.startsWith('https://t.me/'));
 r.checkout={price,payload,rate:s.stars.rev,expires:now+600000};
 await save();return {url};
}
// Called only after verification of the Telegram webhook secret.
export async function starsUpdate(token,db,api,u,now=Date.now()){
 const q=u.pre_checkout_query,m=u.message;
 if(q){
  let ok=false;
  try{
   const {r,s,save,live}=await context(token,db,q.from.id);
   const c=r.checkout;
   check(q.currency==='XTR'&&c&&c.payload===q.invoice_payload&&c.expires>now&&c.price===q.total_amount&&c.rate===s.stars?.rev&&(!c.query||c.query===q.id));
   await live(now);
   c.query=q.id;c.lock=now+900000;await save();ok=true;
  }catch{}
  await api(token,'answerPreCheckoutQuery',{pre_checkout_query_id:q.id,ok,...(ok?{}:{error_message:'Оплата недоступна. Обнови GForce VPN и проверь подписку.'})});
  return true;
 }
 if(!m||m.chat?.type!=='private'||m.chat.id!==m.from?.id)return false;
 if(/^\/(paysupport|terms)(@\w+)?(\s|$)/i.test(m.text||'')){
  await api(token,'sendMessage',{chat_id:m.chat.id,text:'Подписка GForce VPN оплачивается сразу и каждые 30 дней до отмены. Отключить продление можно в GForce VPN или в подписках Telegram. '+help});return true;
 }
 const p=m.successful_payment||m.refunded_payment;
 if(!p||!p.invoice_payload?.startsWith('gf1.'))return false;
 const {r,s,save}=await context(token,db,m.from.id);
 const charge=p.telegram_payment_charge_id;
 check(p.currency==='XTR'&&typeof charge==='string'&&charge.length);
 const prior=r.sub?.payload===p.invoice_payload?r.sub:null;
 if(m.refunded_payment){
  if(prior?.last===charge&&!prior.refunded){
   prior.refunded=true;prior.end=now;r.until=Math.min(r.until,Math.max(now,prior.before));r.rev=randomUUID();await save();
  }
  return true;
 }
 const end=p.subscription_expiration_date*1000;
 check(p.is_recurring===true&&Number.isSafeInteger(end));
 if(end<=now||end<=(r.sub?.lastEnd||0))return true;
 const c=r.checkout;
 check(prior?prior.price===p.total_amount:c?.query&&c.payload===p.invoice_payload&&c.price===p.total_amount&&p.is_first_recurring===true);
 check(!r.stopped);
 restoreAddress(s.rows,r,now);
 const before=r.until;
 const carry=prior?prior.carry:Math.max(0,before-(end-period*1000));
 r.sub={payload:p.invoice_payload,first:prior?.first||charge,last:charge,price:p.total_amount,end,lastEnd:end,carry,before};
 r.until=Math.max(before,end+carry);
 delete r.checkout;delete r.renewal;delete r.order;delete r.notice;
 r.rev=randomUUID();await save();return true;
}
