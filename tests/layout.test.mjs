import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../public/app/index.html',import.meta.url),'utf8');
const script=readFileSync(new URL('../public/app/app.js',import.meta.url),'utf8');
const section=id=>html.match(new RegExp('<section id="'+id+'"[^>]*>([\\s\\S]*?)</section>'))?.[1];
function setup(telegram){
 const ids=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(x=>[x[1],element()]));
 function element(){const classes=new Set();return {hidden:true,dataset:{},classList:{toggle:(k,v)=>{if(v)classes.add(k);else classes.delete(k)},contains:k=>classes.has(k)},addEventListener(){},replaceChildren(){this.children=[]},append(...c){this.children=(this.children||[]).concat(c)},setAttribute(){},children:[]}}
 const nav=[];
 const document={getElementById:id=>ids.get(id),querySelectorAll:q=>q==='nav button'?nav:nav,createElement:element};
 const ctx=vm.createContext({document,window:{Telegram:telegram,scrollTo(){}},location:{search:'',hash:''},URLSearchParams,Intl,Date,console});vm.runInContext(script,ctx);return {ids,nav,ctx,run:s=>vm.runInContext(s,ctx)}
}
test('home contains no profile information and personal routes remain accessible',()=>{
 const home=section('home'),profile=section('profile');assert.ok(home&&profile);
 for(const id of ['next-value','next-caption','profile-units','profile-visits','profile-code','program']){assert.ok(profile.includes('id="'+id+'"'));assert.ok(!home.includes('id="'+id+'"'))}
 assert.doesNotMatch(home,/data-tab="schedule"|quick-ai|home-workout|home-nav|home-tile|gf-profile/);assert.match(home,/data-tab="run"/);
 assert.match(profile,/data-tab="schedule"/);assert.match(profile,/data-tab="pass"/);
 assert.match(section('schedule'),/data-tab="profile"/);assert.match(section('pass'),/data-tab="profile"/);
 for(const id of ['run','journal','garmin','exercises'])assert.ok(section(id));
 assert.match(section('profile'),/data-tab="journal"/);assert.match(section('profile'),/data-tab="garmin"/);
});
test('header profile and owner-only coach replace bottom navigation',()=>{
 const {ids,nav,ctx,run}=setup();
 assert.doesNotMatch(html,/<nav |data-tab="social"|id="chat-badge"/);
 assert.match(html,/<header>.*id="coach-nav" data-tab="coach" hidden.*id="avatar" data-tab="profile"/);
 assert.match(section('profile'),/data-tab="home"/);assert.match(section('coach'),/data-tab="home"/);
 assert.doesNotMatch(script,/avatar'\).textContent/);
 ctx.fixture={member:true,isOwner:false,slots:[],account:{units:8,visits:2,paid:42,debt:0},code:'ABC',program:'План',remind:true};
 run('data=fixture;render();selectTab("home")');
 assert.equal(ids.get('coach-nav').hidden,true);assert.equal(ids.get('profile-units').textContent,8);assert.equal(ids.get('profile-visits').textContent,2);
 assert.equal(ids.get('home').hidden,false);assert.equal(ids.get('profile').hidden,true);
 for(const [child,parent] of [['schedule','schedule'],['pass','profile'],['journal','home'],['garmin','profile'],['exercises','home'],['hyrox','home']]){
  run('selectTab('+JSON.stringify(child)+')');assert.equal(ids.get(child).hidden,false);assert.equal(ids.get('home').hidden,true);
 }
 run('selectTab("feed")');assert.equal(run('tab'),'home');assert.equal(ids.get('social').hidden,true);
 run('selectTab("coach")');assert.equal(ids.get('coach').hidden,true);assert.equal(ids.get('home').hidden,false);
 run('data.isOwner=true;render();selectTab("coach")');assert.equal(ids.get('coach').hidden,false);assert.equal(ids.get('coach-nav').hidden,false);
});

test('Garmin is only accessible through profile, not home',()=>{assert.ok(!/Garmin|data-tab="garmin"/.test(section("home")));assert.match(section("profile"),/data-tab="garmin"/);assert.ok(section("garmin"));});
test('home keeps photo cards; monthly progress and exercise library appear in profile',()=>{
 const home=section('home');assert.match(home,/fullscreen-strength\.webp/);assert.match(home,/fullscreen-running\.webp/);assert.match(home,/fullscreen-hyrox\.webp/);
 assert.match(home,/class="sport-card sport-strength" data-tab="journal"/);assert.match(home,/class="sport-card sport-hybrid" data-tab="hyrox"/);
 const sport=section('profile');assert.doesNotMatch(home,/Мой прогресс|home-sessions|home-sets|exercise-home|Техника и видео/);assert.match(sport,/Мой прогресс/);assert.match(sport,/id="home-sessions"/);assert.match(sport,/id="home-sets"/);assert.match(sport,/id="exercise-training"/);
 const {ids,ctx,run}=setup();
 ctx.fixture={member:true,isOwner:false,slots:[],progress:{month:run('dayKey(Date.now()).slice(0,7)'),sessions:3,sets:21}};
 run('data=fixture;render()');assert.equal(ids.get('home-sessions').textContent,3);assert.equal(ids.get('home-sets').textContent,21);
 run('data.progress=null;render()');assert.equal(ids.get('home-sessions').textContent,'—');
 run('data.progress={month:dayKey(Date.now()).slice(0,7),sessions:0,sets:0};render()');assert.equal(ids.get('home-sessions').textContent,0);
});
test('approved home concept preserves the clean brand-first layout and concise titles',()=>{
 const home=section('home');
 assert.ok(!home.includes('class="home-title"'));assert.ok(!home.includes('sport-arrow'));
 assert.doesNotMatch(home,/Программа · Дневник|Подготовка · Результаты/);
 assert.ok(html.includes('<img class="mark" src="/app/images/rr-monogram.svg" alt="" width="48" height="48">'));
 assert.equal([...home.matchAll(/class="sport-card-photo"[^>]*width="250" height="1420"/g)].length,3);
});
test('HYROX no longer offers a live simulation but race date is retained in My plan',()=>{
 const live=readFileSync(new URL('../public/app/hyrox-live.js',import.meta.url),'utf8');
 assert.doesNotMatch(live,/Начать симуляцию|Таймер симуляции|Завершить этап/);
 assert.match(live,/hyrox_race_date/);
 assert.match(section('hyrox'),/id="hy-training" hidden><div id="hy-plan"><\/div><div id="hy-live"><\/div>/);
 assert.doesNotMatch(section('hyrox'),/Таймер симуляции/);
});
test('home starts with workouts and profile retains food without stories',()=>{
 assert.match(section('home'),/^\s*<div class="sport-directions"/);
 const home=section('home'),profile=section('profile');
 assert.equal([...home.matchAll(/<button[^>]*class="sport-card /g)].length,3);
 assert.deepEqual([...home.matchAll(/data-tab="([^"]+)"/g)].map(x=>x[1]),['journal','run','hyrox']);
 assert.match(profile,/profile-settings[\s\S]*id="gf-profile"/);
 assert.match(profile,/id="strength-trends"/);assert.match(profile,/id="exercise-training"/);assert.match(section('exercises'),/id="exercise-ai"/);
 assert.match(home,/id="gf-local"[^>]*hidden/);
 assert.doesNotMatch(section('home'),/today-panel|id="stories"/);
 assert.doesNotMatch(section('profile'),/id="stories"/);
 assert.match(section('profile'),/data-diary="food"/);
 assert.doesNotMatch(html,/id="story-overlay"[^>]*role="dialog"/);
});
test('community settings preserve stories without chat entry points',()=>{
 assert.match(section('social'),/id="social-new"/);assert.match(section('social'),/id="social-back"/);assert.doesNotMatch(section('social'),/data-social-tab/);
 const social=readFileSync(new URL('../public/app/social.js',import.meta.url),'utf8');
 assert.doesNotMatch(social,/function replyToStory|setInterval\(refreshPassiveBadge/);assert.match(social,/socTab='settings'/);
 const stories=readFileSync(new URL('../public/app/stories.js',import.meta.url),'utf8');
 assert.match(stories,/storyGroups/);assert.match(stories,/story-gestures/);assert.match(stories,/Опубликовать историю/);assert.doesNotMatch(stories,/hyPlanSelect/);
});

test('feed has no visible navigation or badge, and profile retains client shortcuts and settings',()=>{
 assert.doesNotMatch(html,/data-tab="feed"|id="feed-badge"/);
 const profile=section('profile');assert.match(profile,/class="profile-membership" data-tab="pass"/);assert.match(profile,/data-tab="schedule"/);assert.match(profile,/data-tab="journal"/);assert.doesNotMatch(profile,/data-tab="hyrox"|Вернуться в бот|Мои тренировки/);
 assert.ok(profile.indexOf('profile-membership')<profile.indexOf('Мой прогресс'));
 assert.match(profile,/profile-settings[\s\S]*data-tab="garmin"/);
 for(const item of ['strength-trends','data-diary="body"','data-diary="photos"','data-tab="community"'])assert.ok(profile.includes(item));
 assert.match(profile,/<details class="profile-disclosure profile-settings">/);assert.match(profile,/id="reminder"/);assert.match(profile,/id="profile-code"/);
 assert.match(section('coach'),/data-coach-tab="today" class="active"/);
 assert.doesNotMatch(section('home'),/data-tab="feed"/);
});

test('booking is in the calendar above the weekly slots',()=>{
 assert.doesNotMatch(section('home'),/quick-book/);
 assert.match(section('schedule'),/Запись к тренеру[\s\S]*quick-book[\s\S]*quick-action[\s\S]*id="slots"/);
});
test('daily Sakhalin running cycle with one interval and one rest day',()=>{

 const {ctx,run}=setup();
 for(let w=0;w<4;w++){
  const plans=Array.from({length:7},(_,i)=>{ctx.at=Date.UTC(2026,11,20+w*7+i,13);return run('dailyRun(at)')});
  assert.equal(plans.filter(p=>p.title.startsWith('Интервалы')).length,1);
  assert.equal(plans.filter(p=>!p.stages.length).length,1);
  assert.equal(plans[6].title,'День отдыха');
  if(!w)assert.equal(plans[2].title,'Интервалы · 10 км');
 }
});
test('running shows today only with a detailed session and photo',()=>{
 assert.match(section('home'),/running\.webp/);
 assert.doesNotMatch(section('run'),/run-week|План недели/);
 const {ctx,run}=setup();
 for(let i=0;i<28;i++){
  ctx.at=Date.UTC(2026,11,21+i);
  const plan=run('dailyRun(at)');
  if(plan.title==='День отдыха'){assert.ok(plan.desc.length>80);continue}
  assert.ok(plan.stages.length>=4);
  if(plan.title.endsWith('мин'))assert.equal(plan.stages.reduce((n,x)=>n+Number(x.match(/(\d+) мин/)[1]),0),Number(plan.title.match(/(\d+) мин/)[1]));
 }
});
test('calendar opens coach chat only when no free times remain',()=>{
 let opened;
 const {ids,run}=setup({WebApp:{openTelegramLink:url=>opened=url}});
 const contact=ids.get('schedule-contact');
 run("data={slots:[],coachUrl:'https://t.me/Rashidos'};buildSlots()");
 assert.equal(contact.hidden,false);
 contact.onclick();
 assert.equal(opened,'https://t.me/Rashidos');
 run('data.slots=[{at:Date.now()+3600000,mine:false}];buildSlots()');
 assert.equal(contact.hidden,true);
 run('data.slots[0].mine=true;buildSlots()');
 assert.equal(contact.hidden,false);
});
test('progress charts group exercise names, keep daily maximum and render a flat trend',()=>{
 const node=(tag,text)=>({tag,text,children:[],append(...items){this.children.push(...items)},setAttribute(k,v){this[k]=v}});
 const context=vm.createContext({el:node,$:()=>node('button'),document:{querySelectorAll:()=>[],createElementNS:(_,tag)=>node(tag)}});
 vm.runInContext(readFileSync(new URL('../public/app/personal.js',import.meta.url),'utf8'),context);
 const session=(date,name,weight)=>({date,exercises:[{name,sets:[{weight}]}]});
 const series=context.strengthSeries([session('2026-12-05','Жим',45),session('2026-12-01','жим',40),session('2026-12-01','Жим',45),session('2026-12-01','Планка',0)]);
 assert.equal(series.length,1);
 assert.equal(series[0].points[0].date,'2026-12-01');
 assert.equal(series[0].points.length,2);
 const graph=context.kiloChart('Жим',series[0].points).children.find(n=>n.tag==='svg');
 assert.equal(graph.children.find(n=>n.tag==='polyline').points,'6,49 294,49');
});
test('remaining nutrition handles exact, uncertain and exceeded targets',()=>{
 const context=vm.createContext({$:()=>({}),document:{querySelectorAll:()=>[]}});
 vm.runInContext(readFileSync(new URL('../public/app/personal.js',import.meta.url),'utf8'),context);
 assert.equal(context.remainingFood([30,40],100,'г'),'Осталось 60–70 г');
 assert.equal(context.remainingFood([40,40],100,'г'),'Осталось 60 г');
 assert.equal(context.remainingFood([90,105],100,'г'),'Цель в пределах оценки');
 assert.equal(context.remainingFood([110,120],100,'г'),'Сверх цели 10–20 г');
 assert.equal(context.remainingFood([100,100],100,'г'),'Цель достигнута');
});

 test('HYROX has the same visible return-to-home control as the workout diary',()=>{
  for(const id of ['journal','run'])assert.match(section(id),/<button data-tab="home" class="icon" aria-label="На главную">‹<\/button>/);
  assert.match(section('hyrox'),/<div class="hy-hero"><button type="button" data-tab="home" class="hy-back" aria-label="На главную">‹<\/button>/);
  assert.doesNotMatch(section('hyrox'),/garmin-heading/);
  const css=readFileSync(new URL('../public/app/premium.css',import.meta.url),'utf8');assert.match(css,/\.hy-hero \.hy-back\{position:absolute;[^}]*width:44px;height:44px/);
  const {ids,run}=setup();run('selectTab("hyrox");selectTab("home")');assert.equal(ids.get('hyrox').hidden,true);assert.equal(ids.get('home').hidden,false);
 });

test('trainer profile separates the owner from client controls without modifying personal records',()=>{
 const {ids,ctx,run}=setup();
 ctx.fixture={member:true,isOwner:true,slots:[{id:'own-old-booking',at:Date.now()+3600000,mine:true},{id:'free',at:Date.now()+7200000,mine:false}],account:{units:8,visits:2,paid:42,debt:0},code:'ABC',program:'План',remind:true,progress:{month:run('dayKey(Date.now()).slice(0,7)'),sessions:3,sets:21}};
 run('data=fixture;render();selectTab("profile")');
 assert.equal(ids.get('profile-title').textContent,'Профиль тренера');
 for(const id of ['client-profile-booking','client-profile-membership','client-profile-note','client-profile-code','client-profile-reminders','coach-main'])assert.equal(ids.get(id).hidden,true,id);
 assert.equal(ids.get('owner-calendar-link').hidden,false);
 assert.doesNotMatch(section('profile'),/data-tab="coach"|owner-profile-entry/);assert.equal(ids.get('coach-nav').hidden,false);
 assert.equal(ids.get('home-sessions').textContent,3);assert.equal(ids.get('home-sets').textContent,21);
 assert.equal(ids.get('profile-community-label').textContent,'Достижения');
 run('selectTab("schedule");buildSlots()');assert.equal(ids.get('calendar-title').textContent,'Личный календарь');assert.equal(ids.get('slots').hidden,true);assert.equal(ids.get('booking-summary').hidden,true);assert.equal(ids.get('schedule-contact').hidden,true);assert.equal(ids.get('cal-alert').hidden,true);assert.equal(ids.get('cal-days').children.length,7);
 run('selectTab("pass")');assert.equal(run('tab'),'profile');
 assert.equal(ctx.fixture.account.units,8);assert.equal(ctx.fixture.slots.length,2);assert.equal(ctx.fixture.program,'План');
 run('data.isOwner=false;render()');
 assert.equal(ids.get('profile-title').textContent,'Мой профиль');assert.equal(ids.get('coach-nav').hidden,true);assert.equal(ids.get('owner-calendar-link').hidden,true);
 for(const id of ['client-profile-booking','client-profile-membership','client-profile-note','client-profile-code','client-profile-reminders','coach-main'])assert.equal(ids.get(id).hidden,false,id);
 assert.equal(ids.get('calendar-title').textContent,'Запись к тренеру');assert.equal(ids.get('slots').hidden,false);assert.equal(ids.get('cal-alert').hidden,false);assert.equal(ids.get('profile-units').textContent,8);
});

test('background dashboard refresh does not reopen the current screen or rebuild the hidden calendar',async()=>{
 const webApp={initData:''}, {ids,ctx,run}=setup({WebApp:webApp});
 ctx.fixture={member:true,isOwner:false,slots:[],account:{units:8,visits:2,paid:42,debt:0},code:'ABC',remind:true};
 webApp.initData='signed';let loads=0,scrolls=0;
 ctx.loadJournal=()=>{loads++};ctx.window.scrollTo=()=>{scrolls++};
 let requests=0;ctx.appFetch=async()=>{requests++;return {ok:true,json:async()=>({dashboard:{...ctx.fixture,progress:null}})}};
 run('data=fixture;selectTab("journal")');assert.equal(loads,1);assert.equal(scrolls,1);
 await run('request("dashboard")');
 assert.equal(loads,1);assert.equal(scrolls,1);assert.equal(run('tab'),'journal');assert.equal(ids.get('cal-days').children.length,0);
 run('selectTab("schedule")');assert.equal(ids.get('cal-days').children.length,7);
 await run('refreshDashboardIfStale()');assert.equal(requests,1);await run('request("dashboard")');assert.equal(requests,2);
 await run('lastDashboardAt=Date.now()-6000;refreshDashboardIfStale()');assert.equal(requests,3);
});

test('home uses real assigned plans, prioritizes unfinished drafts and respects dated workouts',()=>{
 const {ctx,run}=setup();ctx.now=Date.now();const today=run('dayKey(now)');
 ctx.fixture={homePlan:{strength:'План А',aiToday:'ИИ'},activity:{planned:[{date:today,kind:'HYROX'}]}};
 assert.equal(run('homeWorkoutChoice(fixture,now).kind'),'hyrox');
 assert.equal(run('homeWorkoutChoice(fixture,now,{title:"Черновик"}).title'),'Черновик');
 ctx.fixture.activity.planned=[];ctx.fixture.runWorkouts=[{date:today,type:'interval',km:8}];
 assert.match(run('homeWorkoutChoice(fixture,now).title'),/8 км/);
 ctx.fixture.runWorkouts=[];ctx.fixture.homePlan.aiToday=null;
 assert.equal(run('homeWorkoutChoice(fixture,now).label'),'План тренера');
});

test('home resumes strength via the existing card and never displays generic workout status',()=>{
 const {ids,ctx,run}=setup();ctx.fixture={member:true,isOwner:false,slots:[],activity:{planned:[]},homePlan:{strength:'План А'}};
 run('data=fixture;render();selectTab("home")');
 assert.equal(ids.get('strength-summary').hidden,true);
 assert.equal(ids.get('hyrox-summary').hidden,true);
 assert.equal(ids.get('gf-local').hidden,true);
 ctx.fixture.activity.planned=[{date:run('dayKey(Date.now())'),kind:'Силовые'}];
 run('render()');assert.equal(ids.get('strength-summary').textContent,'План А');assert.equal(ids.get('strength-summary').hidden,false);
 ctx.fixture.activity.planned=[{date:run('dayKey(Date.now())'),kind:'HYROX'}];
 run('render()');assert.equal(ids.get('strength-summary').hidden,true);assert.equal(ids.get('hyrox-summary').hidden,false);
 ctx.fixture.activity.planned=[];run('render()');assert.equal(ids.get('hyrox-summary').hidden,true);
});

test('approved portrait cards are all in one row, with compressed local images and visible one-line labels',()=>{
 const css=readFileSync(new URL('../public/app/refined.css',import.meta.url),'utf8');
 assert.match(css,/#home \.sport-directions\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
 assert.match(css,/height:var\(--tg-viewport-stable-height,100dvh\)/);
 assert.match(css,/#home \.sport-card\{[^}]*height:100%[^}]*max-height:none/);
 assert.match(css,/\.sport-card-photo\{[^}]*width:100%;height:100%[^}]*aspect-ratio:auto;object-fit:cover/);
 assert.doesNotMatch(section('home'),/sport-card-fill/);assert.doesNotMatch(css,/sport-card-fill|mask-image/);
 assert.match(css,/#home \.sport-card-title\{[^}]*white-space:nowrap/);
 for(const name of ['strength','running','hyrox']){
  const bytes=readFileSync(new URL('../public/app/images/fullscreen-'+name+'.webp',import.meta.url));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<100000);
 }
});

test('HYROX heading includes eight ordered accessible station drawings without a separate card',()=>{
 const hy=section('hyrox');
 assert.match(hy,/<div class="hy-hero">[\s\S]*?<div id="hy-race-stations" class="hy-station-icons"/);
 assert.deepEqual([...hy.matchAll(/<svg data-station="([^"]+)" viewBox="0 0 48 48" role="img" aria-label="[^"]+">/g)].map(m=>m[1]),['ski','push','pull','burpee','row','carry','lunges','wall']);
 assert.doesNotMatch(hy,/id="hy-race-format"/);
 const css=readFileSync(new URL('../public/app/navigation.css',import.meta.url),'utf8');
 assert.match(css,/\.hy-station-icons\{display:grid;grid-template-columns:repeat\(8,minmax\(0,1fr\)\)/);
 assert.match(css,/#hyrox>\.hy-hero\{[^}]*grid-template-columns:44px auto minmax\(0,1fr\)[^}]*grid-template-rows:44px[^}]*height:52px;min-height:52px/);
 assert.match(css,/\.hy-station-icons\{[^}]*grid-column:3;grid-row:1;min-width:0/);

});

test('running heading has a compact animated decorative athlete without changing workout controls',()=>{
 const run=section('run');
 assert.match(run,/<div class="garmin-heading run-heading"><button data-tab="home" class="icon" aria-label="На главную">‹<\/button><h1>Бег<\/h1>/);
 assert.match(run,/<svg class="gs-runner" viewBox="0 0 64 52" aria-hidden="true" focusable="false">/);
 assert.equal((run.match(/id="run-start"/g)||[]).length,1);
 assert.equal((run.match(/id="run-next"/g)||[]).length,1);
 assert.doesNotMatch(section('home'),/class="gs-runner"/);
 const css=readFileSync(new URL('../public/app/navigation.css',import.meta.url),'utf8');
 assert.match(css,/animation:gs-runner-stride/);assert.match(css,/animation:gs-runner-knee/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\s*\.gs-runner-body[^}]+animation:none!important/);
});


test('running athlete traverses a marked track entirely inside the yellow heading',()=>{
 const run=section('run');
 assert.match(run,/<div class="gs-run-track" aria-hidden="true">\s*<div class="gs-run-lanes"><\/div>\s*<div class="gs-run-traveler">\s*<svg class="gs-runner"/);
 assert.match(run,/<\/svg><\/div><\/div><\/div>\s*<div id="run-options">/);
 const css=readFileSync(new URL('../public/app/navigation.css',import.meta.url),'utf8');
 assert.match(css,/animation:gs-run-track-travel 5s linear infinite/);
 assert.match(css,/\.run-heading\{[^}]*grid-template-columns:44px auto minmax\(0,1fr\)[^}]*height:52px;min-height:52px/);
 assert.match(css,/@keyframes gs-run-track-travel[^\n]*translateX\(100%\)/);
 assert.match(css,/@keyframes gs-run-track-turn[^\n]*scaleX\(-1\)/);
 assert.match(css,/\.gs-run-lanes:after[^}]*border-top:1px dashed/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{[^}]*gs-run-traveler[^}]*animation:none!important/);
});
