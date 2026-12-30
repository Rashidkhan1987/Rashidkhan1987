import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=name=>readFileSync(new URL('../public/app/'+name+'.js',import.meta.url),'utf8');
function setup(name){
 const nodes=new Map(),calls=[],waiting=[];
 const node=()=>({children:[],elements:[],hidden:true,textContent:'',value:'run',listeners:{},classList:{toggle(){}},append(...c){this.children.push(...c)},replaceChildren(...c){this.children=c},querySelectorAll(){return []},querySelector(){return null},addEventListener(k,f){this.listeners[k]=f},setAttribute(){}});
 let now=Date.parse('2026-12-29T00:00:00Z');
 const $=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 const ctx=vm.createContext({$,tg:{initData:'signed'},tab:name,data:{member:true},document:{hidden:false,createElement:node,querySelectorAll:()=>[]},Date:class extends Date{static now(){return now}},dayKey:at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Sakhalin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at)),coach(){},console,window:{},setTimeout,clearTimeout,AbortController,TypeError,Error});
 vm.runInContext(source('network'),ctx);
 vm.runInContext(source(name),ctx);
 ctx.appFetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return new Promise(resolve=>waiting.push(resolve))};
 const run=s=>vm.runInContext(s,ctx);
 const reply=(i,body,status=200)=>waiting[i]({ok:status===200,status,json:async()=>body});
 return {ctx,$,calls,waiting,reply,run,tick:ms=>now+=ms};
}
test('strength re-entry keeps existing form and checks stale data without blocking or repainting unchanged content',async()=>{
 const {ctx,$,calls,run,reply,tick}=setup('journal');
 ctx.model={member:true,draftKey:'d',sessions:[],plan:null,aiPlan:null};
 run("journalData=model;journalReadState().mark(tg.initData,journalReadDay());renderJournal=()=>{journalRoot().replaceChildren({rendered:true})};renderJournal()");
 const previous=$('journal-content').children[0];
 await run('loadJournal()');assert.equal(calls.length,0);assert.equal($('journal-content').children[0],previous);
 tick(21000);run('journalDraft={exercises:[{name:"Жим"}]}');await run('loadJournal()');assert.equal(calls.length,0);
 run('journalDraft=null');const pending=run('loadJournal()');assert.equal(calls.length,1);assert.equal(run('journalBusy'),false);
 reply(0,{journal:structuredClone(ctx.model)});await pending;
 assert.equal($('journal-content').children[0],previous);
});
test('strength background read never replaces a newly begun workout or newer mutation',async()=>{
 const {ctx,$,run,calls,reply,tick}=setup('journal');
 ctx.model={member:true,draftKey:'d',sessions:[]};
 run("journalData=model;journalReadState().mark(tg.initData,journalReadDay());renderJournal=()=>{journalRoot().replaceChildren({rendered:true})};renderJournal()");
 tick(21000);let p=run('loadJournal()');run('journalDraft={id:"active",exercises:[]}');
 reply(0,{journal:{...ctx.model,sessions:[{id:'stale'}]}});await p;
 assert.equal(run('journalDraft.id'),'active');assert.equal(run('journalData.sessions.length'),0);
 run('journalDraft=null');p=run('loadJournal()');const write=run("journalRequest('journal_save',{id:'new'})");
 assert.equal(calls.length,3);reply(2,{journal:{...ctx.model,sessions:[{id:'new'}]}});assert.equal(await write,true);
 reply(1,{journal:{...ctx.model,sessions:[{id:'stale'}]}});await p;assert.equal(run('journalData.sessions[0].id'),'new');
});
test('HYROX preserves an open result form, refreshes in background, and bypasses freshness at 09:00 Sakhalin',async()=>{
 const {ctx,run,calls,reply,tick}=setup('hyrox');
 ctx.model={member:true,results:[],workout:{key:'2026-12-29'}};
 run("hyData=model;hyReadState().mark(tg.initData,hyReadDay());hyRender=()=>{}");
 await run('loadHyrox()');assert.equal(calls.length,0);
 tick(21000);run("hyNonce='draft'");await run('loadHyrox()');assert.equal(calls.length,0);
 run('hyNonce=null');let p=run('loadHyrox()');assert.equal(run('hyBusy'),false);reply(0,{hyrox:ctx.model});await p;
 assert.equal(calls.length,1);
 // Set UTC time just before 09:00 Sakhalin, then cross the workout boundary within the 20s TTL.
 tick(Date.parse('2026-12-29T21:59:55Z')-run('Date.now()'));run('hyReadState().mark(tg.initData,hyReadDay())');tick(10000);
 p=run('loadHyrox()');assert.equal(calls.length,2);reply(1,{hyrox:{...ctx.model,workout:{key:'2026-12-30'}}});await p;
 assert.equal(run('hyData.workout.key'),'2026-12-30');
});
test('personal diary keeps unsaved input, refreshes a clean re-entry, and drops displayed photos on leaving',async()=>{
 const {ctx,$,run,calls,reply,tick}=setup('personal');
 ctx.model={daily:null,meals:[],measurements:[],photos:[]};
 run("personalData=model;personalReadState().mark(tg.initData,dayKey(Date.now()));personalPaintedTab='food';renderPersonal=()=>{personalCache.rendered();personalPaintedTab=personalTab;personalRoot().replaceChildren({rendered:true})};renderPersonal()");
 const previous=$('personal-content').children[0];
 await run('loadPersonal()');assert.equal(calls.length,0);
 tick(21000);$('personal-content').listeners.input();await run('loadPersonal()');assert.equal(calls.length,0);assert.equal($('personal-content').children[0],previous);
 run('personalCache.rendered()');const p=run('loadPersonal()');reply(0,{personal:{...ctx.model,meals:[{description:'Новое'}]}});await p;
 assert.equal(run('personalData.meals.length'),1);
 run("personalTab='photos';renderPersonal();leavePersonal()");assert.equal($('personal-content').children.length,0);assert.equal(run('personalPaintedTab'),null);
});
test('background section request checks authorization, coalesces, and discards response after interaction or account switch',async()=>{
 const {ctx,run}=setup('journal');ctx.root=$dummy();function $dummy(){return {listeners:{},addEventListener(k,f){this.listeners[k]=f}}}
 ctx.queue=[];ctx.applied=[];ctx.session='a';ctx.day='one';
 run("var cache=createScreenReadState(root);cache.mark(session,day);cache.invalidate();var opts={read:()=>new Promise(resolve=>queue.push(resolve)),active:()=>session==='a',safe:()=>true,apply:o=>applied.push(o),denied:()=>applied.push('denied'),error:()=>applied.push('error')}");
 let a=run('cache.refresh(session,day,opts)');await run('cache.refresh(session,day,opts)');assert.equal(ctx.queue.length,1);
 ctx.root.listeners.input();ctx.queue[0]({ok:true,json:async()=>({x:1})});await a;assert.equal(ctx.applied.length,0);
 run('cache.rendered()');a=run('cache.refresh(session,day,opts)');ctx.queue[1]({ok:false,status:403,json:async()=>({})});await a;assert.deepEqual(ctx.applied,['denied']);
 run('cache.reset();cache.mark(session,day);cache.invalidate()');a=run('cache.refresh(session,day,opts)');ctx.session='b';ctx.queue[2]({ok:true,json:async()=>({private:true})});await a;assert.deepEqual(ctx.applied,['denied']);
});

test('HYROX Race Mode uses actual workout metadata, never alternative WOD metrics for race guidance',()=>{
 const {ctx,run}=setup('hyrox');
 ctx.model={member:true,workout:{title:'Run & Row',duration:'30–40 мин',level:'Умеренная',steps:['3 круга','300 м гребли','Отдых'],runMeters:1500}};
 const summary=()=>JSON.parse(run('JSON.stringify(hyRaceSummary(model))'));
 assert.deepEqual(summary(),{title:'Run & Row',caption:'Умеренная',minutes:'30–40',steps:'3',km:'1,5',ready:true,race:false});
 ctx.model.raceDate='2027-02-01';
 assert.deepEqual(summary(),{title:'Подготовка к гонке',caption:'Личный план',minutes:'—',steps:'—',km:'—',ready:true,race:true});
 ctx.model={workout:{title:'Recovery',duration:'20–30 мин',steps:['Ходьба'],runMeters:null}};
 assert.equal(summary().km,'—');
 ctx.model=null;assert.equal(summary().ready,false);
});
test('HYROX Race Mode navigation opens existing sections without saving and returns to hub',()=>{
 const {ctx,$,run,calls}=setup('hyrox');
 run('hyRender=()=>{};hySelectTab("hub")');
 assert.equal($('hy-hub').hidden,false);
 assert.equal($('hy-today').hidden,true);
 for(const section of ['today','training','journal','stations']){
  run('hyNavigate('+JSON.stringify(section)+')');
  assert.equal($('hy-hub').hidden,true);
  assert.equal($('hy-'+section).hidden,false);
  assert.equal($('hy-hub-back').hidden,false);
  $('hy-hub-back').listeners.click();
  assert.equal($('hy-hub').hidden,false);
  assert.equal($('hy-'+section).hidden,true);
 }
 assert.equal(calls.length,0);
});

test('HYROX station illustrations remain visible only on the workout entry and daily workout',()=>{
 const {$,run}=setup('hyrox');
 for(const name of ['hub','today','training','journal','stations']){
  run('hySelectTab('+JSON.stringify(name)+')');
  assert.equal($('hy-race-stations').hidden,!['hub','today'].includes(name));
 }
});

test('diary revision refresh keeps the rendered screen on unchanged response and applies changed content',async()=>{
 const {ctx,$,calls,run,reply,tick}=setup('journal');ctx.model={member:true,draftKey:'d',sessions:[],revision:'a'.repeat(64)};
 run("journalData=model;journalReadState().mark(tg.initData,journalReadDay());renderJournal=()=>{journalRoot().replaceChildren({rendered:true})};renderJournal()");
 const node=$('journal-content').children[0];tick(21000);const p=run('loadJournal()');assert.equal(calls[0].knownRevision,ctx.model.revision);
 reply(0,{unchanged:true,revision:ctx.model.revision});await p;assert.equal($('journal-content').children[0],node);
 await run('loadJournal()');assert.equal(calls.length,1);tick(21000);const q=run('loadJournal()');reply(1,{journal:{...ctx.model,revision:'b'.repeat(64),sessions:[{id:'new'}]}});await q;assert.equal(run('journalData.sessions[0].id'),'new');
});
