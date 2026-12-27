import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitnessUpdate,fitnessPath,parseWorkout,parsePortions,reserveAI,analyzeFoodPhoto,estimateNutrition,getFitnessContext} from '../lib/fitness.mjs';
function fake(){
 const rows=new Map(),sent=[];let n=0,u=0;
 const db={read:async k=>rows.get(k)??null,write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})},remove:async(k,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.delete(k)}};
 const send=async(t,method,body)=>{sent.push({method,...body});return {}};
 const token='test-secret';
 const callback=(action,id=1,type='private')=>({update_id:++u,callback_query:{id:String(u),data:'fit:'+action,from:{id,is_bot:false},message:{message_id:u,chat:{id:type==='private'?id:-20,type},from:{id:99,is_bot:true}}}});
 const message=(text,id=1,extra={})=>({update_id:++u,message:{message_id:u,chat:{id,type:'private'},from:{id,is_bot:false},text,...extra}});
 return {db,rows,sent,send,token,callback,message,run:(update,fetcher)=>fitnessUpdate(update,token,{db,send,fetcher})};
}
test('workout parsing supports structured and natural text without AI',()=>{
 assert.deepEqual(parseWorkout('Жим лёжа; 4х10; 80 кг'),{exercise:'Жим лёжа',sets:4,reps:10,kg:80});
 assert.deepEqual(parseWorkout('Сегодня жим лёжа 80 кг, 4 подхода по 10 повторений'),{exercise:'жим лёжа',sets:4,reps:10,kg:80});
 assert.equal(parseWorkout('Жим; 0х10; 80'),null);
 assert.equal(parseWorkout('Жим; 4х10; 999'),null);
});
test('private profile consent, isolation, save, export, delete and progress',async()=>{
 const f=fake();const p=fitnessPath(f.token,1);
 await f.run(f.message('/start'));assert.equal(f.rows.size,0);
 assert.equal(await f.run(f.callback('profile',1,'group')),false);
 await f.run(f.callback('profile'));assert.equal(f.rows.size,0);
 await f.run(f.callback('consent'));assert.ok(f.rows.has(p));
 await f.run(f.callback('set:goal:strength'));assert.match((await getFitnessContext(f.token,1,f.db)).goal,/Сила/);
 await f.run(f.callback('workout_add'));const u=f.message('Жим лёжа; 4х10; 80 кг');await f.run(u);await f.run(u);
 assert.equal(f.rows.get(p).profile.workouts.length,1);
 await f.run(f.callback('progress'));assert.match(f.sent.at(-1).text,/3200 кг/);
 await f.run(f.callback('export',2));assert.ok(!f.rows.has(fitnessPath(f.token,2)));assert.doesNotMatch(f.sent.at(-1).text,/Жим/);
 await f.run(f.callback('food_add'));await f.run(f.message('Курица и рис'));assert.equal(f.rows.get(p).profile.meals.length,1);
 await f.run(f.callback('delete'));assert.ok(f.rows.has(p));await f.run(f.callback('delete_confirm'));assert.ok(!f.rows.has(p));
});
test('quotas are independent by user and limited globally',async()=>{
 const f=fake();const prior=process.env.FITNESS_MONTHLY_REQUEST_LIMIT;process.env.FITNESS_MONTHLY_REQUEST_LIMIT='2';
 try{assert.equal(await reserveAI(f.token,1,'text',f.db),true);assert.equal(await reserveAI(f.token,2,'photo',f.db),true);assert.equal(await reserveAI(f.token,1,'text',f.db),false)}finally{if(prior===undefined)delete process.env.FITNESS_MONTHLY_REQUEST_LIMIT;else process.env.FITNESS_MONTHLY_REQUEST_LIMIT=prior}
});
test('vision uploads only image bytes, no Telegram token or URL, rejects nonfood',async()=>{
 const images=[];
 const fetcher=async(url,opts)=>{
  if(url.endsWith('/getFile'))return Response.json({ok:true,result:{file_path:'photos/file_1.jpg',file_size:4}});
  if(url.includes('/file/bot'))return new Response(Uint8Array.from([255,216,255,217]));
  if(url.includes('ai-gateway')){const body=JSON.parse(opts.body);images.push(body);assert.ok(!opts.body.includes('telegram-secret'));assert.match(body.messages[1].content[1].image_url.url,/^data:image\/jpeg;base64,/);return Response.json({choices:[{message:{content:'{"food":true,"description":"рис и курица"}'}}]})}
  throw Error('unexpected');
 };
 assert.equal(await analyzeFoodPhoto('telegram-secret',{file_id:'x',file_size:4},'gateway-auth',fetcher),'рис и курица');assert.equal(images.length,1);
 await assert.rejects(analyzeFoodPhoto('telegram-secret',{file_id:'x',file_size:4000000},'gateway-auth',fetcher));
});
test('portion estimates require explicit grams, validated structured results',async()=>{
 assert.deepEqual(parsePortions('рис 150 г, курица 100 г'),[{food:'рис',grams:150},{food:'курица',grams:100}]);
 assert.equal(parsePortions('голодание 10 г'),null);assert.equal(parsePortions('рис'),null);
 const resp=content=>async()=>Response.json({choices:[{message:{content:JSON.stringify(content)}}]});
 assert.equal(await estimateNutrition([{food:'рис',grams:150}],'auth',resp({ok:false})),null);
 assert.equal(await estimateNutrition([{food:'рис',grams:150}],'auth',resp({ok:true,kcal:[200,100]})),null);
 assert.deepEqual(await estimateNutrition([{food:'рис',grams:150}],'auth',resp({ok:true,kcal:[180,220],protein:[3,5],fat:[0,2],carbs:[38,48]})),{kcal:[180,220],protein:[3,5],fat:[0,2],carbs:[38,48]});
});
test('photo flow requires consent, draft confirmation, avoids raw photo retention and gates numeric estimates',async()=>{
 const f=fake(),p=fitnessPath(f.token,1);
 await f.run(f.callback('consent'));await f.run(f.callback('food_photo'));
 const old=process.env.AI_GATEWAY_API_KEY;process.env.AI_GATEWAY_API_KEY='fake';
 const fetcher=async url=>url.endsWith('/getFile')?Response.json({ok:true,result:{file_path:'photos/file_1.jpg',file_size:4}}):url.includes('/file/bot')?new Response(Uint8Array.from([255,216,255,217])):Response.json({choices:[{message:{content:'{"food":true,"description":"рис"}'}}]});
 try{await f.run(f.message('',1,{photo:[{file_id:'sensitive-id',file_size:4,width:400,height:400}]}),fetcher);
 assert.equal(f.rows.get(p).profile.meals.length,0);assert.equal(f.rows.get(p).profile.state.description,'рис');assert.ok(!JSON.stringify(f.rows.get(p)).includes('sensitive-id'));
 await f.run(f.callback('food_estimate'));assert.match(f.sent.at(-1).text,/только взрослым/);
 await f.run(f.callback('food_save'));assert.equal(f.rows.get(p).profile.meals[0].description,'рис');
 }finally{if(old===undefined)delete process.env.AI_GATEWAY_API_KEY;else process.env.AI_GATEWAY_API_KEY=old}
});

test('diary state does not intercept a request for a training plan or nutrition advice',async()=>{
 const f=fake(),p=fitnessPath(f.token,1);
 await f.run(f.callback('consent'));await f.run(f.callback('workout_add'));
 assert.equal(await f.run(f.message('Составь план тренировки на день акцент грудь')),false);
 assert.equal(f.rows.get(p).profile.state,null);assert.equal(f.rows.get(p).profile.workouts.length,0);
 await f.run(f.callback('food_add'));
 assert.equal(await f.run(f.message('Напиши план питания')),false);
 assert.equal(f.rows.get(p).profile.meals.length,0);
});
test('voice diary requires consent, verifies confirmation, ignores stale button and never stores audio',async()=>{
 const f=fake(),p=fitnessPath(f.token,1),voice={file_id:'private_audio_id',duration:10,file_size:20};
 let calls=0;const original=process.env.AI_GATEWAY_API_KEY;process.env.AI_GATEWAY_API_KEY='fake';
 const fetcher=async(url,opts)=>{
  if(url.endsWith('/getFile'))return Response.json({ok:true,result:{file_path:'voice/file_42.oga',file_size:20}});
  if(url.includes('/file/bot'))return new Response(Buffer.from('OggS0000000000000000'));
  if(url.endsWith('/transcription-model')){calls++;const b=JSON.parse(opts.body);assert.equal(b.mediaType,'audio/ogg');assert.ok(!opts.body.includes('private_audio_id'));assert.ok(!opts.body.includes(f.token));return Response.json({text:'Курица, рис и овощи',segments:[],language:'ru',durationInSeconds:10})}
  throw Error('unexpected '+url);
 };
 try{
  await f.run(f.message('',1,{voice}),fetcher);assert.equal(calls,0);
  await f.run(f.callback('consent'));await f.run(f.callback('food_voice'));
  await f.run(f.message('',1,{voice}),fetcher);
  assert.equal(calls,1);assert.equal(f.rows.get(p).profile.meals.length,0);
  const state=f.rows.get(p).profile.state;assert.equal(state.description,'Курица, рис и овощи');assert.equal(state.mode,'voice_confirm');assert.ok(!JSON.stringify(f.rows.get(p)).includes('private_audio_id'));
  await f.run(f.callback('voice_save:old'));assert.equal(f.rows.get(p).profile.meals.length,0);
  await f.run(f.callback('voice_save:'+state.nonce));assert.equal(f.rows.get(p).profile.meals[0].description,'Курица, рис и овощи');
  await f.run(f.callback('voice_save:'+state.nonce));assert.equal(f.rows.get(p).profile.meals.length,1);
  await f.run(f.callback('food_voice'));await f.run(f.message('',1,{voice:{...voice,duration:31}}),fetcher);assert.equal(calls,1)
 }finally{if(original===undefined)delete process.env.AI_GATEWAY_API_KEY;else process.env.AI_GATEWAY_API_KEY=original}
});
test('voice exercise extraction validates multiple records and saves only on confirmation',async()=>{
 const f=fake(),p=fitnessPath(f.token,1),voice={file_id:'voice',duration:12,file_size:20};
 const original=process.env.AI_GATEWAY_API_KEY;process.env.AI_GATEWAY_API_KEY='fake';
 const fetcher=async(url,opts)=>{
  if(url.endsWith('/getFile'))return Response.json({ok:true,result:{file_path:'voice/file_42.oga',file_size:20}});
  if(url.includes('/file/bot'))return new Response(Buffer.from('OggS0000000000000000'));
  if(url.endsWith('/transcription-model'))return Response.json({text:'Жим лёжа четыре подхода по десять, восемьдесят килограммов; отжимания три по двадцать',segments:[],language:'ru'});
  if(url.includes('/chat/completions'))return Response.json({choices:[{message:{content:JSON.stringify({entries:[{exercise:'Жим лёжа',sets:4,reps:10,kg:80},{exercise:'Отжимания',sets:3,reps:20,kg:null}]})}}]});
  throw Error('unexpected');
 };
 try{await f.run(f.callback('consent'));await f.run(f.callback('workout_voice'));await f.run(f.message('',1,{voice}),fetcher);
 const state=f.rows.get(p).profile.state;assert.equal(state.entries.length,2);assert.equal(f.rows.get(p).profile.workouts.length,0);
 await f.run(f.callback('voice_save:'+state.nonce));assert.equal(f.rows.get(p).profile.workouts.length,2);assert.equal(f.rows.get(p).profile.workouts[0].kg,80)
 }finally{if(original===undefined)delete process.env.AI_GATEWAY_API_KEY;else process.env.AI_GATEWAY_API_KEY=original}
});

test('real webhook route sends chest-plan request to AI even when workout diary open',async()=>{
 const {default:handler}=await import('../api/telegram.js');
 const {storage}=await import('../lib/memory.mjs');
 const {secretFor}=await import('../lib/bot.mjs');
 const f=fake(),oldStorage={...storage},oldFetch=globalThis.fetch,oldEnv={...process.env};
 const sent=[];let aiCalls=0;
 try{
  Object.assign(storage,f.db);process.env.TELEGRAM_BOT_TOKEN=f.token;process.env.AI_GATEWAY_API_KEY='fake';process.env.FITNESS_V2_PILOT='1';process.env.ADMIN_TELEGRAM_CHAT_ID='1';
  globalThis.fetch=async(url,opts)=>{
   if(url.endsWith('/getMe'))return Response.json({ok:true,result:{username:'FitBot'}});
   if(url.endsWith('/sendMessage')){sent.push(JSON.parse(opts.body));return Response.json({ok:true,result:{}})}
   if(url.includes('/chat/completions')){aiCalls++;assert.ok(opts.body.includes('Составь план тренировки на день акцент грудь'));return Response.json({choices:[{message:{content:'План тренировки груди: разминка, жим, отжимания.'}}]})}
   throw Error('unexpected');
  };
  await f.run(f.callback('consent'));await f.run(f.callback('workout_add'));
  const update=f.message('Составь план тренировки на день акцент грудь');
  const response=await handler.fetch(new Request('https://test.example/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':secretFor(f.token)},body:JSON.stringify(update)}));
  assert.equal(response.status,200);assert.equal(aiCalls,1);assert.match(sent.at(-1).text,/План тренировки груди/);assert.equal(f.rows.get(fitnessPath(f.token,1)).profile.workouts.length,0);
 }finally{Object.assign(storage,oldStorage);globalThis.fetch=oldFetch;for(const k of ['TELEGRAM_BOT_TOKEN','AI_GATEWAY_API_KEY','FITNESS_V2_PILOT','ADMIN_TELEGRAM_CHAT_ID']){if(oldEnv[k]===undefined)delete process.env[k];else process.env[k]=oldEnv[k]}}
});

test('owner skips exhausted daily AI quotas but remains within the shared monthly budget',async()=>{
 const f=fake(),now=new Date('2026-12-27T15:00:00Z');
 const limits={ADMIN_TELEGRAM_CHAT_ID:'999',FITNESS_MONTHLY_REQUEST_LIMIT:'11'};
 const kinds=['program','text','voice','photo','video'];
 for(const kind of kinds)limits['FITNESS_'+kind.toUpperCase()+'_DAILY_LIMIT']='1';
 const previous={...process.env};
 const claim=(id,kind)=>reserveAI(f.token,id,kind,f.db,now,{accessChecked:true});
 try{
  Object.assign(process.env,limits);
  for(const kind of kinds)assert.equal(await claim(11,kind),true);
  assert.equal(await claim(11,'program'),false);
  process.env.ADMIN_TELEGRAM_CHAT_ID='11';
  for(const kind of kinds)assert.equal(await claim(11,kind),true);
  assert.equal(await claim(12,'program'),true);
  assert.equal(await claim(12,'program'),false);
  assert.equal(await claim(11,'program'),false);
  assert.equal(f.rows.get('fitness-quota/v1/2026-12/total.json').profile.count,11);
 }finally{
  for(const key of Object.keys(limits))if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];
 }
});
