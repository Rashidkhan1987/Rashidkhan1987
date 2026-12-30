'use strict';
// One explicitly confirmed, immutable result per signed device account. No
// Telegram credentials or server histories are stored in localStorage.
const hyroxQueueActions=new Set(['hyrox_save','hyrox_wod','hyrox_plan_save','hyrox_custom_save']);
let hyroxQueueFlight=null;
const hyroxQueueKey=()=>{const key=typeof verifiedDraftKey==='function'?verifiedDraftKey():null;return key&&data?.member?'gsport:hyrox-pending:'+key:null};
function validHyroxQueue(q){return q?.version===1&&hyroxQueueActions.has(q.action)&&q.payload?.confirm===true&&typeof q.payload.nonce==='string'&&/^[a-f0-9-]{16,64}$/i.test(q.payload.nonce)&&Number.isFinite(q.until)&&typeof q.attempted==='boolean'&&typeof q.paused==='boolean'}
function readHyroxQueue(key=hyroxQueueKey()){
 if(!key)return null;
 try{const q=JSON.parse(localStorage.getItem(key)||'null');if(!validHyroxQueue(q))return null;if(q.until<=Date.now()){localStorage.removeItem(key);return null}return q}catch{return null}
}
function pendingHyroxHint(){return !!readHyroxQueue()}
function updateHyroxPending(){renderHyroxPending();if(typeof renderHomeWorkout==='function')renderHomeWorkout()}
const sameHyroxQueue=(a,b)=>!!a&&!!b&&a.action===b.action&&JSON.stringify(a.payload)===JSON.stringify(b.payload);
function deleteHyroxQueue(key,q){
 try{const fresh=readHyroxQueue(key);if(!sameHyroxQueue(fresh,q))return false;localStorage.removeItem(key);return true}catch{return false}
}
function renderHyroxPending(){
 const root=$('hy-pending');if(!root)return;
 const key=hyroxQueueKey(),q=readHyroxQueue(key);root.replaceChildren();root.hidden=!q;if(!q)return;
 const locked=!!hyroxQueueFlight;
 root.append(hyEl('h3','Ожидает сохранения'),hyEl('strong',q.payload.title||hyTypes[q.payload.benchmark]?.name||'Результат HYROX'),hyEl('p',q.paused?'Сервер не принял запись. Проверь историю или повтори вручную.':q.attempted?'Результат на устройстве. Проверяем подтверждение сервера.':'Результат на устройстве. Отправим после восстановления связи.','muted'),hyEl('small','Очередь хранится до 24 часов. В историю попадёт после подтверждения сервера.','muted'));
 const button=(label,fn,cls)=>{const b=hyEl('button',label,cls);b.type='button';b.disabled=locked||hyBusy;b.addEventListener('click',fn);root.append(b)};
 button('Синхронизировать',()=>syncPendingHyrox(true),'primary');
 button('Убрать из очереди',()=>hyConfirm('Удалить локальную очередь? Если результат уже принят сервером, он останется в истории.',()=>{if(!hyroxQueueFlight&&hyroxQueueKey()===key&&deleteHyroxQueue(key,q)){updateHyroxPending();hyStatus('Локальная очередь удалена.')}}),'text-button');
}
function queueHyroxResult(action,payload){
 // null means local queue unavailable; the caller may keep the form and
 // use its existing online save path rather than silently lose a result.
 const key=hyroxQueueKey();if(!key||!hyData?.member||!hyReadState().same(tg.initData))return null;
 if(readHyroxQueue(key)||hyroxQueueFlight){hyStatus('Сначала сохрани или убери предыдущий результат из очереди.');renderHyroxPending();return false}
 const q={version:1,action,payload:JSON.parse(JSON.stringify(payload)),until:Date.now()+86400000,attempted:false,paused:false};
 if(action==='hyrox_wod')q.payload.deferred=true;
 if(!validHyroxQueue(q))return null;
 try{localStorage.setItem(key,JSON.stringify(q))}catch{hyStatus('Не удалось сохранить результат на устройстве. Освободи память и повтори.');return false}
 closeHyForm();closeWodForm();if(typeof closeHyroxPlanForm==='function')closeHyroxPlanForm();if(typeof closeHyroxCustomForm==='function')closeHyroxCustomForm();hySelectTab('journal');hyRender();updateHyroxPending();
 return syncPendingHyrox(true).then(()=>true); // accepted locally, not necessarily sent
}
async function syncPendingHyrox(manual=false){
 const key=hyroxQueueKey(),q=readHyroxQueue(key),session=tg?.initData;
 if(!key||!q||!session||hyroxQueueFlight||hyBusy||document.hidden||typeof gsTickers!=='undefined'&&!gsTickers.visible()||typeof navigator!=='undefined'&&navigator.onLine===false||q.paused&&!manual)return false;
 const ticket={};hyroxQueueFlight=ticket;hyReadState().invalidate();renderHyroxPending();
 const current=()=>tg.initData===session&&hyroxQueueKey()===key&&sameHyroxQueue(readHyroxQueue(key),q);
 const request=async(action,extra={})=>{const r=await appFetch('/api/miniapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:session,action,...extra}),cache:'no-store'});return {r,out:await r.json()}};
 try{
  let result;
  if(q.attempted){
   // Unknown prior response: check only on automatic reconnect. A manual
   // retry also checks first, then can send the exact same nonce/payload.
   result=await request('hyrox_dashboard');if(!current())return false;
   if(!result.r.ok||!Array.isArray(result.out.hyrox?.results))throw Error(result.out.error||'Не удалось проверить историю.');
   if(!result.out.hyrox.results.some(x=>x.id===q.payload.nonce)){
    if(!manual){hyStatus('Запись не найдена в истории. Для повтора нажми «Синхронизировать».');return false}
    if(!result.out.hyrox.member)throw Error('Участие в клубе недоступно.');
    result=null;
   }
  }
  if(!result){
   if(!current()||document.hidden||(typeof gsTickers!=='undefined'&&!gsTickers.visible())||(typeof navigator!=='undefined'&&navigator.onLine===false))return false;
   q.attempted=true;q.paused=false;localStorage.setItem(key,JSON.stringify(q));
   result=await request(q.action,q.payload);if(!current())return false;
   if(!result.r.ok){if(result.r.status>=400&&result.r.status<500){q.paused=true;localStorage.setItem(key,JSON.stringify(q))}throw Error(result.out.error||'Не удалось сохранить результат.')}
  }
  const model=result.out.hyrox;
  if(!Array.isArray(model?.results)||!model.results.some(x=>x.id===q.payload.nonce))throw Error('Сервер не подтвердил результат. Запись остаётся на устройстве.');
  if(!deleteHyroxQueue(key,q))throw Error('Не удалось удалить подтверждённую очередь.');
  // Never repaint an unrelated editor or another signed account.
  if(!hyHasEditor()&&(!hyData||hyReadState().same(session))){hyData=model;hyReadState().mark(session,hyReadDay());if(typeof syncClubRace==='function')syncClubRace(model);hyRender()}
  if(typeof tab==='undefined'||tab==='hyrox'){hyStatus('Результат сохранён.');if(typeof gsUI!=='undefined')gsUI.feedback('success')}
  return true;
 }catch(e){if(current())hyStatus(e.message||'Нет связи. Результат на устройстве.');return false}
 finally{if(hyroxQueueFlight===ticket)hyroxQueueFlight=null;if(tg.initData===session&&hyroxQueueKey()===key){updateHyroxPending();if(typeof tab!=='undefined'&&tab==='hyrox'&&!hyData&&!document.hidden)hyRequest('hyrox_dashboard')}}
}
