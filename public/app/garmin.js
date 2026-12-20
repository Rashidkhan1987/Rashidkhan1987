'use strict';
let gData=[],gActivity=null,gBusy=false;
const ge=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const gStatus=t=>{$('garmin-message').textContent=t||''};
const gSport=s=>({running:'Бег',cycling:'Велосипед',swimming:'Плавание',walking:'Ходьба',training:'Тренировка',fitnessEquipment:'Тренажёр',multisport:'Мультиспорт',strengthTraining:'Силовая',rowing:'Гребля',other:'Другая тренировка'}[s]||s||'Тренировка');
const gDur=v=>v==null?'—':Math.floor(v/3600)+':'+String(Math.floor(v/60)%60).padStart(2,'0')+':'+String(Math.floor(v)%60).padStart(2,'0');
const gNum=(v,unit='',digits=0)=>v==null?'—':v.toLocaleString('ru-RU',{maximumFractionDigits:digits})+(unit?' '+unit:'');
const gDist=v=>v==null?'—':gNum(v/1000,'км',2);
const gPace=v=>v>0?Math.floor(1000/v/60)+':'+String(Math.floor(1000/v)%60).padStart(2,'0')+' /км':'—';
const gDate=t=>date(t,{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
function gConfirm(message,fn){try{if(tg?.showConfirm){tg.showConfirm(message,ok=>{if(ok)fn()});return}}catch{}if(confirm(message))fn()}
function gHome(){gActivity=null;$('garmin-home').hidden=false;$('garmin-detail').hidden=true;$('garmin-details').replaceChildren()}
function gRenderList(){
 $('garmin-count').textContent=gData.length+' / 30';const root=$('garmin-list');root.replaceChildren();$('garmin-delete-all').hidden=!gData.length;
 if(!gData.length)root.append(ge('div','Импортируй первую тренировку Garmin.','empty'));
 for(const a of [...gData].sort((a,b)=>b.start-a.start)){const b=ge('button',undefined,'garmin-list-card');b.type='button';b.append(ge('strong',gSport(a.sport)),ge('small',gDate(a.start)),ge('span',gDur(a.timer)+' · '+gDist(a.distance)+(a.avgHr!=null?' · '+a.avgHr+' уд/мин':'')));b.addEventListener('click',()=>gRequest('detail',{id:a.id}));root.append(b)}
}
async function gRequest(action,extra={},form=null){
 if(gBusy)return;gBusy=true;gStatus('Загрузка…');for(const e of $('garmin').querySelectorAll('button,input'))e.disabled=true;
 try{const body=form||JSON.stringify({initData:tg.initData,action,...extra}),opts={method:'POST',body,cache:'no-store',...(form?{}:{headers:{'Content-Type':'application/json'}})};
  const r=await appFetch('/api/garmin',opts),out=await r.json();if(!r.ok){if(r.status===401){gData=[];gHome();gRenderList()}throw Error(out.error||'Ошибка импорта.')}
  if(out.activities){gData=out.activities;gRenderList()}
  if(out.activity){$('garmin-form').hidden=true;$('garmin-form').reset();gActivity=out.activity;gRenderDetail()}
  if(action==='delete'){gHome();gRenderList()}gStatus(out.message||'');
 }catch(e){gStatus(e.message||'Не удалось выполнить запрос.')}
 finally{gBusy=false;for(const e of $('garmin').querySelectorAll('button,input'))e.disabled=false}
}
async function loadGarmin(){gHome();$('garmin-join').hidden=!!(data?.member||data?.isOwner);$('garmin-upload').hidden=!(data?.member||data?.isOwner);await gRequest('list')}
function gCanvas(points,route=false){
 const canvas=ge('canvas',undefined,'garmin-chart');canvas.width=660;canvas.height=300;
 const ctx=canvas.getContext('2d');if(!ctx)return canvas;
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const left=30,right=630,top=35,bottom=270,dx=maxX-minX||1,dy=maxY-minY||1;
 ctx.fillStyle='#191919';ctx.fillRect(0,0,660,300);
 ctx.strokeStyle='#333333';ctx.lineWidth=2;for(let i=0;i<=3;i++){const y=top+i*(bottom-top)/3;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke()}
 const scale=Math.min((right-left)/dx,(bottom-top)/dy);
 const x=p=>route?left+(right-left-dx*scale)/2+(p[0]-minX)*scale:left+(p[0]-minX)/dx*(right-left);
 const y=p=>route?bottom-(bottom-top-dy*scale)/2-(p[1]-minY)*scale:bottom-(p[1]-minY)/dy*(bottom-top);
 ctx.beginPath();ctx.strokeStyle='#ffd500';ctx.lineWidth=4;ctx.lineJoin='round';
 points.forEach((p,i)=>i?ctx.lineTo(x(p),y(p)):ctx.moveTo(x(p),y(p)));ctx.stroke();
 if(points.length===1){ctx.fillStyle='#ffd500';ctx.beginPath();ctx.arc(x(points[0]),y(points[0]),4,0,Math.PI*2);ctx.fill()}
 if(!route){ctx.fillStyle='#bbbbbb';ctx.font='22px sans-serif';ctx.fillText(String(Math.round(maxY*10)/10),left,25);ctx.fillText(String(Math.round(minY*10)/10),left,295)}
 return canvas
}
function gRenderDetail(){
 const a=gActivity;if(!a)return;$('garmin-home').hidden=true;$('garmin-detail').hidden=false;const root=$('garmin-details');root.replaceChildren();
 root.append(ge('h2',gSport(a.sport)),ge('p',gDate(a.start)+' · Garmin FIT','garmin-date'));const metrics=ge('div',undefined,'garmin-metrics');
 const fields=[['Время движения',gDur(a.timer)],['Общее время',gDur(a.elapsed)],['Дистанция',gDist(a.distance)],['Расход энергии',gNum(a.calories,'ккал')],['Средний пульс',gNum(a.avgHr,'уд/мин')],['Макс. пульс',gNum(a.maxHr,'уд/мин')],['Средняя скорость',gNum(a.avgSpeed==null?null:a.avgSpeed*3.6,'км/ч',1)],['Средний темп',gPace(a.avgSpeed)],['Макс. скорость',gNum(a.maxSpeed==null?null:a.maxSpeed*3.6,'км/ч',1)],['Набор высоты',gNum(a.ascent,'м')],['Спуск',gNum(a.descent,'м')],['Каденс (FIT)',gNum(a.avgCadence,'',1)],['Макс. каденс',gNum(a.maxCadence)],['Средняя мощность',gNum(a.avgPower,'Вт')],['Макс. мощность',gNum(a.maxPower,'Вт')],['Training Effect',gNum(a.trainingEffect,'',1)],['Анаэробный эффект',gNum(a.anaerobicEffect,'',1)]];
 for(const [label,value] of fields){if(value==='—')continue;const item=ge('article');item.append(ge('small',label),ge('strong',value));metrics.append(item)}root.append(metrics);
 const chart=(title,key,unit,transform=x=>x)=>{const points=(a.series||[]).filter(p=>p[key]!=null).map(p=>[p.t,transform(p[key])]);if(!points.length)return;const box=ge('div',undefined,'garmin-chart-box');box.append(ge('h3',title),ge('p',unit+' · по времени тренировки (выборка)'),gCanvas(points));root.append(box)};
 chart('Пульс','hr','уд/мин');chart('Скорость','speed','км/ч',v=>v*3.6);chart('Каденс','cadence','FIT');chart('Мощность','power','Вт');chart('Высота','altitude','м');
 if(a.route?.length){const box=ge('div',undefined,'garmin-chart-box');box.append(ge('h3','GPS-маршрут'),ge('p','Схема траектории без внешней карты'),gCanvas(a.route.map(([lat,lon])=>[lon,lat]),true));root.append(box)}
 for(const [title,items] of [['Этапы',a.sessions?.length>1?a.sessions:[]],['Круги',a.laps||[]]])if(items.length){const box=ge('div',undefined,'garmin-chart-box');box.append(ge('h3',title));items.forEach((s,i)=>{const row=ge('div',undefined,'garmin-lap');row.append(ge('strong',String(i+1)+'. '+(title==='Этапы'?gSport(s.sport):'')),ge('span',gDur(s.timer)+' · '+gDist(s.distance)+(s.avgHr==null?'':' · '+s.avgHr+' уд/мин')));box.append(row)});root.append(box)}
 root.append(ge('p','Показаны доступные в FIT показатели, до 240 точек графиков, 300 GPS-точек и 100 кругов. Отсутствующие данные не рассчитываются как факты.','muted'));window.scrollTo(0,0)
}
$('garmin-upload').addEventListener('click',()=>{$('garmin-form').hidden=false;$('garmin-form').scrollIntoView({behavior:'smooth'})});
$('garmin-cancel').addEventListener('click',()=>{$('garmin-form').hidden=true;$('garmin-form').reset()});
$('garmin-form').addEventListener('submit',e=>{e.preventDefault();const f=$('garmin-file').files[0];if(!f||!f.name.toLowerCase().endsWith('.fit')||f.size>2*1024*1024){gStatus('Выбери FIT-файл до 2 МБ.');return}const form=new FormData();form.set('initData',tg.initData);form.set('file',f);form.set('consent',String($('garmin-consent').checked));form.set('gps',String($('garmin-gps').checked));gRequest('import',{},form)});
$('garmin-back').addEventListener('click',gHome);
$('garmin-delete').addEventListener('click',()=>gConfirm('Удалить эту тренировку и её показатели?',()=>gRequest('delete',{id:gActivity?.id,confirm:true})));
$('garmin-delete-all').addEventListener('click',()=>gConfirm('Удалить все импортированные тренировки Garmin?',()=>gRequest('delete',{id:'all',confirm:true})));
