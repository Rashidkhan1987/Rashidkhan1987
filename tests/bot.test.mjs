import {test} from 'node:test';import assert from 'node:assert/strict';import {question,verify,secretFor,answer} from '../lib/bot.mjs';
const msg=(text,type='group')=>({text,chat:{type},from:{is_bot:false}});
test('authentication',()=>{assert.equal(verify('sample',secretFor('sample')),true);assert.equal(verify('sample','wrong'),false);assert.equal(verify('',''),false)});
test('routing',()=>{assert.equal(question(msg('hello'),'FitBot'),null);assert.deepEqual(question(msg('/ask@FitBot Креатин?'),'FitBot'),{text:'Креатин?'});assert.equal(question(msg('/ask@OtherBot Креатин?'),'FitBot'),null);assert.deepEqual(question(msg('Привет','private'),'FitBot'),{text:'Привет'});assert.deepEqual(question(msg('/start'),'FitBot'),{welcome:true})});
test('AI response',async()=>{const reply=await answer('тест','fake',async(url,opts)=>{assert.ok(url.includes('ai-gateway'));assert.equal(JSON.parse(opts.body).model,'openai/gpt-4.1-mini');return Response.json({choices:[{message:{content:'Ответ'}}]})});assert.equal(reply,'Ответ')});

test('ordinary group questions and chatter',()=>{for(const text of ['Для чего нужен креатин?','Сколько протеина принимать','Как тренироваться после перерыва?','Объясни, как работает бета-аланин','How does creatine work?'])assert.deepEqual(question(msg(text),'FitBot'),{text,screen:true});for(const text of ['Привет!','Спасибо!'])assert.equal(question(msg(text),'FitBot'),null);assert.equal(question({...msg('Что такое креатин?'),from:{is_bot:true}},'FitBot'),null)});

test('short supplement lookups and spelling variants',()=>{for(const text of ['лкарнитин','Л-карнитин','L-carnitine','карнитин','Что дает лкарнитин?','л карнитин дозировка','Бета аланин','Креатин','Что такое таурин?','Цинк польза'])assert.deepEqual(question(msg(text),'FitBot'),{text,screen:true});for(const text of ['Привет всем','До завтра!'])assert.equal(question(msg(text),'FitBot'),null)});

test('nutrition lookups and menu requests',()=>{for(const text of ['Питание','Рацион','БЖУ','Меню на неделю','Составь план питания','Напиши меню на день','Что есть до тренировки','Что съесть на завтрак?','Сколько белка в твороге?','Подбери рацион питания'])assert.deepEqual(question(msg(text),'FitBot'),{text,screen:true});for(const text of ['Всем привет!'])assert.equal(question(msg(text),'FitBot'),null)});


test('hybrid athlete nutrition and ambiguous questions',()=>{
 for(const text of ['Как правильно питаться чтобы выглядеть как элитные гибридные атлеты','Как правильно питаться, чтобы выглядеть как элитные гибридные атлеты?','HYROX','Как готовиться к хайроксу','Что есть перед стартом?','Как восстановить силы?']) {
  const q=question(msg(text),'FitBot');assert.equal(q?.text,text);assert.equal(q.screen,true);
 }
 for(const text of ['Как распределить интенсивность между двумя сессиями?','Как праельно петаться','Кто пойдет завтра?','Какая завтра погода?']) {
  assert.deepEqual(question(msg(text),'FitBot'),{text,screen:true,uncertain:true});
 }
 for(const text of ['Привет всем','Спасибо!','Увидимся завтра'])assert.equal(question(msg(text),'FitBot'),null);
});
test('semantic screening uses one AI request and suppresses irrelevant group replies',async()=>{
 let calls=0;
 const mock=reply=>async(url,opts)=>{calls++;const body=JSON.parse(opts.body);assert.match(body.messages[0].content,/NO_FITNESS_REPLY/);assert.equal(body.model,'openai/gpt-4.1-mini');return Response.json({choices:[{message:{content:reply}}]})};
 assert.equal(await answer('Какая завтра погода?','fake',mock('NO_FITNESS_REPLY'),null,true),null);
 assert.equal(await answer('Как правильно питаться чтобы выглядеть как элитные гибридные атлеты','fake',mock('Для гибридного тренинга важно достаточно питаться.'),null,true),'Для гибридного тренинга важно достаточно питаться.');
 assert.equal(calls,2);
});

test('production webhook remains silent in group even for direct fitness requests, mentions and commands',async()=>{
 const {default:handler}=await import('../api/telegram.js');
 const originalFetch=globalThis.fetch,oldToken=process.env.TELEGRAM_BOT_TOKEN;
 let externalCalls=0;
 process.env.TELEGRAM_BOT_TOKEN='test-token';
 globalThis.fetch=async()=>{externalCalls++;throw Error('group chatter must not call Telegram or AI')};
 const run=(text,id=1)=>handler.fetch(new Request('https://example.test/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':secretFor('test-token')},body:JSON.stringify({message:{message_id:1,chat:{type:'supergroup',id:-42},from:{id,is_bot:false},text}})}));
 try{
  for(const text of ['Для чего нужен креатин?','Креатин','Составь план тренировок','Как связаться с тренером?','@FitBot привет','Спасибо!','/consult','/ask Креатин?','/start','/pin_entry','/daily_bind']){
   assert.equal((await run(text)).status,200);
  }
  assert.equal(externalCalls,0);
 }finally{globalThis.fetch=originalFetch;if(oldToken===undefined)delete process.env.TELEGRAM_BOT_TOKEN;else process.env.TELEGRAM_BOT_TOKEN=oldToken;}
});

test('ordinary request fragments without question words reach semantic screening',()=>{
 for(const text of ['Распиши питание на 1500 ккал преимущественно белки','Питание на день 1500 ккал','Меню на 3 дня','Программа на 3 дня','Тренировки 4 раза в неделю','Бег 5 км подготовка','План на силу','Рацион для марафона','Магнезия','Рассказывай про карниин']){const q=question(msg(text),'FitBot');assert.equal(q?.text,text);assert.equal(q.screen,true);}
 for(const text of ['Я купил креатин вчера','Сегодня купил продукты','Так я не понимаю как правильно'])assert.equal(question(msg(text),'FitBot')?.screen,true);
 for(const text of ['Тупит😁','👍','!!!','Привет всем!','Спасибо большое'])assert.equal(question(msg(text),'FitBot'),null);
});

test('reference is sent separately with follow-up request',async()=>{
 let calls=0;const previous='План питания на день: овсянка, курица и овощи.';
 const result=await answer('Составь рецепты по плану выше','fake',async(url,opts)=>{
  calls++;const body=JSON.parse(opts.body);assert.equal(body.messages.length,3);assert.match(body.messages[1].content,/овсянка, курица и овощи/);assert.equal(body.messages[2].content,'Составь рецепты по плану выше');return Response.json({choices:[{message:{content:'Рецепты по указанным блюдам.'}}]});
 },null,true,previous);assert.equal(calls,1);assert.equal(result,'Рецепты по указанным блюдам.');
});


test('Telegram pin failure identifies a missing message without treating transient or permission failures as deletion',async()=>{
 const {telegram}=await import('../lib/bot.mjs');
 const fail=(description,status=400)=>async()=>Response.json({ok:false,description},{status});
 await assert.rejects(telegram('fake','pinChatMessage',{},fail('Bad Request: message to pin not found')),e=>e.telegramMessageMissing===true);
 await assert.rejects(telegram('fake','pinChatMessage',{},fail('Bad Request: not enough rights')),e=>e.telegramMessageMissing===false);
 await assert.rejects(telegram('fake','pinChatMessage',{},fail('message not found',503)),e=>e.telegramMessageMissing===false);
});
