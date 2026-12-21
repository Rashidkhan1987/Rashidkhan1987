'use strict';
function todaySummary(d,now){
 const a=d.activity||{},today=dayKey(now),from=dayKey(now-6*dayms);
 const done=(a.planned||[]).filter(x=>x.done);
 const dates=new Set([...(a.strength||[]),...(a.hyrox||[]),...(a.visits||[]),...done.map(x=>x.date)].filter(x=>x>=from&&x<=today));
 const plans=(a.planned||[]).filter(x=>x.date===today&&!x.done);
 const next=d.slots.find(x=>x.mine&&x.at>now);
 const f=d.food;
 let food='Открыть дневник питания';
 if(f){
  food='Питание · записей '+f.count;
  if(f.count>f.missing)food='Питание · '+(f.kcal[0]===f.kcal[1]?f.kcal[0]:f.kcal.join('–'))+(f.goal?' из '+f.goal:'')+' ккал'+(f.missing?' · неполные данные':'');
 }
 return {days:dates.size,plans,next,food,completed:dates.has(today)};
}
function renderToday(d){
 const s=todaySummary(d,Date.now()),kind=s.plans[0]?.kind;
 $('today-panel').hidden=false;
 $('today-title').textContent='Сегодня'+(kind?' · '+s.plans.map(p=>p.kind).join(', '):s.completed?' · занятие отмечено':'');
 $('today-week').textContent='Активность '+s.days+'/7 дн.';
 const b=$('today-appointment');b.hidden=!s.next;
 b.textContent=s.next?'Тренер · '+date(s.next.at,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})+' · Сахалин ›':'';
 $('today-food').textContent=s.food+' ›';
 const start=$('today-start');
 start.hidden=!journalDraft&&!['Бег','HYROX'].includes(kind);
 start.textContent=start.hidden?'':journalDraft?'Продолжить силовую':kind==='Бег'?'Открыть бег':'Открыть HYROX';
 start.onclick=()=>{
  if(!journalDraft&&['Бег','HYROX'].includes(kind)){selectTab(kind==='Бег'?'run':'hyrox');return}
  if(journalDraft)selectTab('journal');
 };
}
$('today-appointment').onclick=()=>{week=0;pickedDay=null;moving=null;selectTab('schedule');request('dashboard')};
function refreshToday(){
 if(data&&!busy&&tg?.initData){renderToday(data);request('dashboard')}
}
