'use strict';
// Shared request lifecycle for all Mini App screens. Do not retry mutations
// automatically: a timed-out save can have succeeded on the server.
async function appFetch(url,options={},timeoutMs=65000){
 if(typeof navigator!=='undefined'&&navigator.onLine===false)throw Error('Нет интернета. Подключись к сети и попробуй снова.');
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),timeoutMs);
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
  if(controller.signal.aborted)throw Error('Сервер отвечает слишком долго. Обнови экран и проверь результат перед повтором.');
  if(error instanceof TypeError)throw Error('Не удалось подключиться. Проверь интернет и результат перед повтором.');
  throw error;
 }finally{clearTimeout(timeout)}
}
