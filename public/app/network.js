'use strict';
// Shared request lifecycle for all Mini App screens. Do not retry mutations
// automatically: a timed-out save can have succeeded on the server.
const pendingAppReads=new Map();
const concurrentReadActions=new Set(['dashboard','journal_dashboard','journal_history','coach_dashboard']);
function appReadKey(url,options,timeoutMs){
 if(url!=='/api/miniapp'||options.method!=='POST'||typeof options.body!=='string'||options.signal)return null;
 try{
  const body=JSON.parse(options.body);
  if(!concurrentReadActions.has(body.action)||typeof body.initData!=='string'||!body.initData )return null;
  const conditional=['journal_dashboard','coach_dashboard'].includes(body.action)&&typeof body.knownRevision==='string'&&/^[a-f0-9]{64}$/.test(body.knownRevision)&&Object.keys(body).length===3;
  if(Object.keys(body).length!==2&&!conditional)return null;
  return JSON.stringify([body.action,body.initData,timeoutMs,conditional?body.knownRevision:null]);
 }catch{return null}
}
async function appFetch(url,options={},timeoutMs=65000){
 const key=appReadKey(url,options,timeoutMs);
 // Every other request invalidates in-flight sharing. A mutation is never coalesced,
 // retried or satisfied from a previous read.
 if(!key){pendingAppReads.clear();return appFetchOnce(url,options,timeoutMs)}
 let pending=pendingAppReads.get(key);
 if(!pending){
  pending=appFetchOnce(url,options,timeoutMs);
  pendingAppReads.set(key,pending);
 }
 try{
  const response=await pending,body=await response.json();
  return {ok:response.ok,status:response.status,json:async()=>JSON.parse(JSON.stringify(body))};
 }finally{if(pendingAppReads.get(key)===pending)pendingAppReads.delete(key)}
}
async function appFetchOnce(url,options={},timeoutMs=65000){
 if(typeof navigator!=='undefined'&&navigator.onLine===false)throw Error('Нет интернета. Подключись к сети и попробуй снова.');
 const controller=new AbortController();
 const external=options.signal,abort=()=>controller.abort();
 if(external?.aborted)abort();else external?.addEventListener('abort',abort,{once:true});
 const timeout=setTimeout(abort,timeoutMs);
 try{
  const response=await fetch(url,{...options,signal:controller.signal});
  let body;
  try{body=await response.json()}catch(error){
   if(controller.signal.aborted)throw error;
   throw Error(response.status===401?'Открой приложение заново из Telegram.':'Сервер временно недоступен. Проверь результат перед повтором.');
  }
  if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Сервер вернул неполный ответ. Проверь результат перед повтором.');
  return {ok:response.ok,status:response.status,json:async()=>body};
 }catch(error){
  if(external?.aborted)throw Error('Запрос отменён.');
  if(controller.signal.aborted)throw Error('Сервер отвечает слишком долго. Обнови экран и проверь результат перед повтором.');
  if(error instanceof TypeError)throw Error('Не удалось подключиться. Проверь интернет и результат перед повтором.');
  throw error;
 }finally{clearTimeout(timeout);external?.removeEventListener('abort',abort)}
}

// Preserve the attempt ID when a response is lost. A new goal or a definite
// response starts a new attempt, whereas a duplicate still running does not.
function createAIRequestTracker(createId=()=>nonce(),clock=Date.now){
 let pending=null;
 return {
  prepare(payload){
   const signature=JSON.stringify(payload),now=clock();
   if(!pending||pending.signature!==signature||now-pending.at>=15*60*1000)pending={signature,id:createId(),at:now};
   return {...payload,requestId:pending.id};
  },
  received(status,message='',requestId){
   if(requestId!==undefined&&pending?.id!==requestId)return;
   if(status===409&&/уже составляет|уже обрабатывает/.test(message))return;
   if(status===503)return; // an uncertain server response might have saved the plan
   pending=null;
  }
 };
}

// Short-lived, signed-session snapshot metadata. The actual section data stays
// in JS memory. Reads never block controls and cannot outlive a newer write.
function createScreenReadState(root,clock=Date.now){
 let session=null,stamp=null,at=-Infinity,epoch=0,pending=null,interaction=0,dirty=false;
 for(const name of ['pointerdown','click','keydown','input','change'])root?.addEventListener?.(name,()=>{interaction++;if(name==='input'||name==='change')dirty=true},true);
 const fresh=(key,day)=>session===key&&stamp===day&&clock()-at<20000;
 const mark=(key,day)=>{session=key;stamp=day;at=clock()};
 const invalidate=()=>{epoch++;pending=null;at=-Infinity};
 return {
  same:key=>session===key,fresh,mark,invalidate,
  reset(){invalidate();session=stamp=null;dirty=false;interaction++},
  rendered(){dirty=false;interaction++},
  async refresh(key,day,{read,active,safe,apply,denied,error}){
   if(!key||session!==key||fresh(key,day)||pending||dirty||!active()||!safe())return;
   const ticket={},version=epoch,gesture=interaction;pending=ticket;
   const current=()=>epoch===version&&pending===ticket&&active();
   const paintable=()=>current()&&interaction===gesture&&!dirty&&safe();
   try{
    const r=await read(),out=await r.json();
    if(!current())return;
    if(!r.ok){if(r.status===401||r.status===403){denied(out);return}throw Error(out.error||'Обновление недоступно.')}
    if(paintable()&&apply(out)!==false)mark(key,day);
   }catch(e){if(paintable())error(e)}
   finally{if(pending===ticket)pending=null}
  }
 };
}
