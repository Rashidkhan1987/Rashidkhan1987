import {createHmac} from 'node:crypto';
import {storage} from './memory.mjs';
const TTL=365,MAX=5000;
const today=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export const financePath=token=>'finance/v1/'+createHmac('sha256',token).update('manual-ledger/v1').digest('hex')+'.json';
const fresh=()=>({version:1,events:[]});
export const money=n=>Math.round(n).toLocaleString('ru-RU')+' ₽';
export function parsePackage(text){
 const m=String(text).trim().match(/^(\d{1,3})\s+(\d{1,7})(?:\s+(\d{1,7}))?$/);
 if(!m)return null;
 const units=Number(m[1]),price=Number(m[2]),paid=m[3]===undefined?price:Number(m[3]);
 return units>=1&&units<=100&&price<=1000000&&paid<=price?{units,price,paid}:null;
}
export function parsePayment(text){
 const t=String(text).trim();if(!/^\d{1,7}$/.test(t))return null;
 const paid=Number(t);return paid>=1&&paid<=1000000?paid:null;
}
export const paymentMethods=Object.freeze({cash:'Наличные',transfer:'Перевод',sbp:'СБП',unspecified:'Не указан'});
export function financeDate(value,now=Date.now()){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const at=Date.parse(value+'T00:00:00Z'),max=today(new Date(now));
 if(!Number.isFinite(at)||new Date(at).toISOString().slice(0,10)!==value||value>max||at<Date.parse(max+'T00:00:00Z')-365*86400000)return null;
 return value;
}
export function paymentMethod(value){
 return typeof value==='string'&&Object.hasOwn(paymentMethods,value)?value:null;
}
export async function loadFinance(token,db=storage){const row=await db.read(financePath(token));return row?.profile?.version===1?row.profile:fresh()}
export function activeVisits(events){
 const undone=new Set(events.filter(e=>e.kind==='visit_undo').map(e=>e.target));
 return events.filter(e=>e.kind==='visit'&&!undone.has(e.id));
}
export function slotVisitState(events,slot,code){
 const list=events.filter(e=>e.code===code&&(e.slot===slot||e.id==='visit:'+slot));
 const last=list.at(-1);
 return {version:last?.id||null,active:last?.kind==='visit'?last:null,known:!!last};
}
export function account(ledger,code){
 const events=ledger.events.filter(e=>e.code===code);
 return {units:events.reduce((n,e)=>n+(e.units||0),0),price:events.reduce((n,e)=>n+(e.price||0),0),paid:events.reduce((n,e)=>n+(e.paid||0),0),visits:activeVisits(events).length,events};
}
// Receipt edits are append-only, independently of the original package charge
// and attendance. The amount delta participates in the account; the effective
// receipt date/amount participate in cash reporting. Legacy voids keep their date.
export function receiptStates(events){
 const states=new Map();
 for(const e of events){
  if(e.kind==='pack'||e.kind==='payment')states.set(e.id,{event:e,version:e.id,paid:e.paid||0,date:e.date,method:paymentMethod(e.method)||'unspecified',voided:false});
  else if(e.kind==='receipt_change'){
   const r=states.get(e.target);
   if(r&&r.event.code===e.code&&!r.voided){r.version=e.id;r.paid=e.newPaid;r.date=e.receiptDate;r.method=e.receiptMethod}
  }else if(e.kind==='void'){
   const r=states.get(e.target);if(r&&r.event.code===e.code)r.voided=true;
  }
 }
 return states;
}
export function lastVoidable(events){
 return [...receiptStates(events).values()].filter(r=>!r.voided&&(r.event.kind==='pack'||r.paid>0)).at(-1)||null;
}
export function receiptDetails(state,a){
 if(!state||state.voided||state.paid<=0)return null;
 const max=Math.max(state.paid,Math.min(1000000,state.paid+a.price-a.paid,state.event.kind==='pack'?state.event.price:1000000));
 return {id:state.event.id,version:state.version,paid:state.paid,date:state.date,method:state.method,maxPaid:max};
}
export function financeMonth(ledger,month,states=receiptStates(ledger.events)){
 const active=new Set(activeVisits(ledger.events).map(e=>e.id));
 const operations=[];let charged=0,received=0,correction=0,visits=0;
 for(const e of ledger.events){
  const inMonth=e.date.startsWith(month);
  if(inMonth){charged+=e.price||0;if(e.kind==='visit'&&active.has(e.id))visits++}
  if(e.kind==='void'&&inMonth){correction+=e.paid||0;operations.push(e)}
  if(e.kind!=='pack'&&e.kind!=='payment')continue;
  const r=states.get(e.id),cashMonth=r.date.startsWith(month),paid=cashMonth?r.paid:0;
  received+=paid;
  if((e.kind==='pack'&&inMonth)||paid>0)operations.push({...e,date:cashMonth&&paid>0?r.date:e.date,price:inMonth?e.price:0,paid,method:r.method});
 }
 return {month,receipts:received+correction,charged,received,correction,visits,operations};
}
// The ledger stores calendar dates, not trustworthy times of day. Build a
// daily cash/charge index once so period toggles do not trigger network reads.
const blankFinanceDay=()=>({receipts:0,charged:0,received:0,correction:0,visits:0,methods:{cash:0,transfer:0,sbp:0,unspecified:0}});
const shiftDate=(date,days)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
export function financeDailyIndex(ledger,states=receiptStates(ledger.events)){
 const active=new Set(activeVisits(ledger.events).map(e=>e.id));
 const index=new Map(),at=date=>{if(!index.has(date))index.set(date,blankFinanceDay());return index.get(date)};
 for(const e of ledger.events){
  const d=at(e.date);d.charged+=e.price||0;
  if(e.kind==='visit'&&active.has(e.id))d.visits++;
  if(e.kind==='void'){d.correction+=e.paid||0;d.receipts+=e.paid||0}
  if(e.kind==='pack'||e.kind==='payment'){
   const r=states.get(e.id),cash=at(r.date);
   cash.received+=r.paid;cash.receipts+=r.paid;cash.methods[r.method]+=r.paid;
  }
 }
 return index;
}
function financeRange(index,start,end){
 const totals=blankFinanceDay(),days=[];
 for(let date=start;date<=end;date=shiftDate(date,1)){
  const d=index.get(date)||blankFinanceDay();
  for(const k of ['receipts','charged','received','correction','visits'])totals[k]+=d[k];
  for(const k of Object.keys(totals.methods))totals.methods[k]+=d.methods[k];
  days.push({date,receipts:d.receipts});
 }
 return {...totals,start,end,days};
}
export function financeCurrentPeriods(index,date){
 const weekday=new Date(date+'T00:00:00Z').getUTCDay(),start=shiftDate(date,-((weekday+6)%7));
 return {day:financeRange(index,date,date),week:financeRange(index,start,date)};
}
export function financeMonthSeries(index,month,todayKey){
 const start=month+'-01',next=new Date(start+'T00:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);
 const last=shiftDate(next.toISOString().slice(0,10),-1),end=todayKey.slice(0,7)===month?todayKey:last;
 const bins=[];
 for(let from=start;from<=end;from=shiftDate(from,7)){
  const to=[shiftDate(from,6),end].sort()[0],total=financeRange(index,from,to);
  bins.push({start:from,end:to,receipts:total.receipts});
 }
 return bins;
}
export function accountText(a){return 'Осталось тренировок: '+a.units+'\nВсего начислено: '+money(a.price)+'\nОплачено: '+money(a.paid)+'\nК оплате: '+money(a.price-a.paid)+'\nПосещения по учёту: '+a.visits}
export function historyText(a){
 return a.events.slice(-12).reverse().map(e=>e.date+' · '+(e.kind==='pack'?'Абонемент '+e.units+' занятий, '+money(e.price)+', оплачено '+money(e.paid):e.kind==='payment'?'Оплата '+money(e.paid):e.kind==='visit'?'Посещение'+(e.units?' · списано 1':' · без списания'):e.kind==='visit_undo'?'Отмена посещения':e.kind==='balance_adjust'?'Коррекция остатка '+e.units:e.kind==='void'?'Отмена записи':e.kind==='receipt_change'?'Исправление поступления '+money(e.previousPaid)+' → '+money(e.newPaid):'Коррекция')).join('\n')||'Операций пока нет.';
}
export function monthlyReport(ledger,month=today().slice(0,7)){
 const {receipts,charged,visits}=financeMonth(ledger,month);
 const codes=[...new Set(ledger.events.map(e=>e.code))];
 const debt=codes.reduce((n,c)=>{const a=account(ledger,c);return n+Math.max(0,a.price-a.paid)},0);
 return 'Финансы · '+month+' (Сахалин)\nПоступления за месяц: '+money(receipts)+'\nНачислено за месяц: '+money(charged)+'\nВсего неоплачено: '+money(debt)+'\nПосещений за месяц: '+visits+'\nКлиентов в учёте: '+codes.length+'\nРучной учёт, не банковская выписка.';
}
export async function recordFinance(token,code,id,kind,data={},db=storage){
 if(!/^[a-f0-9]{16}$/.test(code)||typeof id!=='string'||id.length>100)throw Error('finance_invalid');
 const path=financePath(token);
 // Only new pack/payment entries may carry a manually selected date and method.
 // Existing bot callers continue using today's date and an unspecified method.
 const financial=kind==='pack'||kind==='payment';
 const chosenDate=financial&&data.date!==undefined?financeDate(data.date):today();
 const method=financial&&data.method!==undefined?paymentMethod(data.method):'unspecified';
 if(!chosenDate||!method)throw Error('finance_invalid');
 for(let i=0;i<4;i++){
  const row=await db.read(path),ledger=row?.profile?.version===1?structuredClone(row.profile):fresh();
  const slotOp=kind==='slot_visit'||kind==='visit_undo';
  const state=slotOp?slotVisitState(ledger.events,data.slot,code):null;
  if(slotOp){
   if(typeof data.slot!=='string'||!data.slot||data.slot.length>24)throw Error('finance_invalid');
   if(kind==='slot_visit'&&state.active)return {status:'duplicate',event:state.active,account:account(ledger,code)};
   if(Object.hasOwn(data,'expectedVersion')&&state.version!==data.expectedVersion)return {status:'stale_visit',account:account(ledger,code)};
   if(kind==='visit_undo'&&!state.active)return {status:'stale_visit',account:account(ledger,code)};
   if(kind==='slot_visit'&&!state.known)id='visit:'+data.slot;
  }
  const existing=ledger.events.find(e=>e.id===id);
  if(existing)return {status:'duplicate',event:existing,account:account(ledger,code)};
  if(ledger.events.length>=MAX)throw Error('finance_full');
  const a=account(ledger,code),event={id,code,date:chosenDate,kind,units:0,price:0,paid:0};
  if(kind==='pack'){
   if(!Number.isInteger(data.units)||data.units<1||data.units>100||!Number.isInteger(data.price)||data.price<0||data.price>1000000||!Number.isInteger(data.paid)||data.paid<0||data.paid>data.price)throw Error('finance_invalid');
   Object.assign(event,{units:data.units,price:data.price,paid:data.paid});
  }else if(kind==='payment'){
   if(!Number.isInteger(data.paid)||data.paid<1||data.paid>a.price-a.paid)return {status:'invalid_payment',account:a};
   event.paid=data.paid;
  }else if(kind==='visit'||kind==='slot_visit'){event.kind='visit';event.units=a.units>0?-1:0;if(slotOp)event.slot=data.slot}
  else if(kind==='visit_undo'){Object.assign(event,{slot:data.slot,target:state.active.id,units:-state.active.units})}
  else if(kind==='balance_adjust'){
   if(!Number.isInteger(data.units)||Math.abs(data.units)>1000||!data.units||a.units+data.units<0||a.units+data.units>1000)return {status:'invalid_balance',account:a};
   if(data.expectedUnits!==a.units)return {status:'stale_balance',account:a};
   event.units=data.units;event.expectedUnits=data.expectedUnits;
  }
  else if(kind==='receipt_change'){
   const r=receiptStates(a.events).get(data.target);
   if(!r||r.voided||r.paid<=0||r.version!==data.expectedVersion)return {status:'stale_receipt',account:a};
   const paid=data.newPaid,receiptDate=paid===0?r.date:financeDate(data.receiptDate),receiptMethod=paid===0?r.method:paymentMethod(data.receiptMethod);
   if(!Number.isInteger(paid)||paid<0||paid>1000000||!receiptDate||!receiptMethod)throw Error('finance_invalid');
   if(paid>receiptDetails(r,a).maxPaid)return {status:'invalid_payment',account:a};
   Object.assign(event,{target:r.event.id,expectedVersion:r.version,previousPaid:r.paid,previousDate:r.date,previousMethod:r.method,newPaid:paid,receiptDate,receiptMethod,paid:paid-r.paid});
  }else if(kind==='void'){
   const r=receiptStates(a.events).get(data.target),t=r?.event;
   if(!t||r.voided||(data.expectedVersion!==undefined&&r.version!==data.expectedVersion)||t.kind==='payment'&&r.paid<=0||a.units<t.units||a.price-a.paid<t.price-r.paid)return {status:'invalid_void',account:a};
   Object.assign(event,{target:t.id,units:-t.units,price:-t.price,paid:-r.paid});
  }else throw Error('finance_invalid');
  if(financial&&event.paid>0&&method!=='unspecified')event.method=method;
  ledger.events.push(event);
  try{await db.write(path,ledger,row?.etag,TTL);return {status:'saved',event,account:account(ledger,code)}}catch(e){if(i===3)throw e;}
 }
}
