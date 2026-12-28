'use strict';
// Sharing is client-side and explicit. Only the previewed aggregate metrics
// enter the image or Telegram share text: no client names, IDs, titles, or diary rows.
function workoutShareData(completed,elapsed){
 const t=workoutTotals(completed);
 return {exercises:completed.length,sets:t.sets,reps:t.reps,volume:t.volume,elapsed:Number.isFinite(elapsed)&&elapsed>=0?workoutElapsedLabel(elapsed):null};
}
function workoutShareText(s){
 const fmt=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
 return 'GSPORT FITNESS CLUB · Тренировка выполнена\nОбъём: '+fmt(s.volume)+' кг\nУпражнения: '+s.exercises+' · Подходы: '+s.sets+' · Повторения: '+s.reps+(s.elapsed?'\nС момента старта: '+s.elapsed:'');
}
function workoutSharePaint(ctx,s,logo=null){
 const fmt=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const text=(value,x,y,size,color='#f6f6f6',weight=700,max=950,align='center')=>{
  ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';
  let n=size;ctx.font=weight+' '+n+'px system-ui, sans-serif';
  while(n>24&&ctx.measureText(value).width>max){n-=2;ctx.font=weight+' '+n+'px system-ui, sans-serif'}
  ctx.fillText(value,x,y,max);
 };
 const rect=(x,y,w,h,r,fill,stroke)=>{
  ctx.beginPath();
  if(typeof ctx.roundRect==='function')ctx.roundRect(x,y,w,h,r);
  else{ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
  ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.lineWidth=2;ctx.strokeStyle=stroke;ctx.stroke()}
 };
 const bg=ctx.createLinearGradient(0,0,1080,1350);bg.addColorStop(0,'#25221a');bg.addColorStop(.36,'#141515');bg.addColorStop(1,'#101111');ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1350);
 ctx.fillStyle='#ffdb19';ctx.fillRect(0,0,1080,12);
 if(logo)ctx.drawImage(logo,74,70,116,116);
 const brandX=logo?208:76;text('GSPORT',brandX,115,59,'#ffdb19',850,780,'left');text('FITNESS CLUB',brandX,159,27,'#eee',700,780,'left');
 ctx.fillStyle='#3b392d';ctx.fillRect(76,208,928,3);
 ctx.beginPath();ctx.arc(540,344,81,0,Math.PI*2);ctx.fillStyle='#ffdb19';ctx.fill();
 ctx.strokeStyle='#171719';ctx.lineWidth=15;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(507,344);ctx.lineTo(530,367);ctx.lineTo(574,321);ctx.stroke();
 text('ТРЕНИРОВКА ВЫПОЛНЕНА',540,470,43,'#f7f7f7',850,910);
 rect(76,535,928,259,32,'#302a1c','#6d5c25');
 text('ОБЩИЙ ОБЪЁМ',540,591,29,'#e8d7a0',650);
 text(fmt(s.volume)+' кг',540,685,114,'#ffdb19',850,835);
 const metrics=[['Упражнения',s.exercises],['Подходы',s.sets],['Повторения',s.reps]];
 metrics.forEach(([label,value],i)=>{const x=76+i*314;rect(x,823,300,183,25,'#242526','#3c3c3e');text(String(value),x+150,881,70,'#fff',850,260);text(label,x+150,955,29,'#c4c4c4',600,268)});
 if(s.elapsed){rect(76,1032,928,112,25,'#242526','#3c3c3e');text('С момента старта',109,1088,30,'#c4c4c4',600,430,'left');text(s.elapsed,971,1088,43,'#ffdb19',800,410,'right')}
 ctx.fillStyle='#3b392d';ctx.fillRect(76,1189,928,3);
 text('GSPORT FITNESS CLUB',540,1254,30,'#ffdb19',750,928);
}
function workoutShareLogo(){
 return new Promise(resolve=>{
  if(typeof Image==='undefined'){resolve(null);return}
  const img=new Image();let done=false;
  const finish=value=>{if(done)return;done=true;resolve(value)};
  img.onload=()=>finish(img);img.onerror=()=>finish(null);img.src='/app/images/rr-monogram.svg';
  setTimeout(()=>finish(null),1800);
 });
}
function openWorkoutShare(completed,elapsed){
 const data=workoutShareData(completed,elapsed),dialog=el('dialog',undefined,'workout-share-dialog');
 dialog.setAttribute('aria-label','Поделиться тренировкой');
 const heading=el('div',undefined,'ws-heading'),close=jbutton('✕',()=>typeof dialog.close==='function'&&dialog.open?dialog.close():cleanup(),'ws-close');close.setAttribute('aria-label','Закрыть');
 heading.append(el('h2','Поделиться результатом'),close);
 const status=el('p','Готовим изображение…','ws-note'),preview=el('div',undefined,'ws-preview'),actions=el('div',undefined,'ws-actions');
 status.setAttribute('role','status');
 const share=jbutton('Поделиться изображением',()=>{
  if(!file)return;
  try{const result=navigator.share({files:[file],title:'GSPORT FITNESS CLUB'});Promise.resolve(result).catch(e=>{if(e?.name!=='AbortError')status.textContent='Не удалось открыть отправку. Сохрани PNG и прикрепи его в Telegram.'})}
  catch{status.textContent='Не удалось открыть отправку. Сохрани PNG и прикрепи его в Telegram.'}
 },'primary');
 const download=jbutton('Сохранить PNG',()=>{
  if(!url)return;const link=el('a');link.href=url;link.download='GSPORT-workout.png';document.body.append(link);link.click();link.remove();
  status.textContent='Если загрузка не началась, удерживай картинку для сохранения или отправь текст.';
 },'secondary');
 const textShare=jbutton('Отправить текст в Telegram',()=>{
  const link='https://t.me/share/url?url='+encodeURIComponent('https://fitness-ai-bot-kappa.vercel.app/app/')+'&text='+encodeURIComponent(workoutShareText(data));
  try{if(typeof tg?.openTelegramLink==='function')tg.openTelegramLink(link);else window.open(link,'_blank','noopener,noreferrer')}catch{window.open(link,'_blank','noopener,noreferrer')}
 },'secondary');
 let file=null,url=null,closed=false;share.hidden=true;download.disabled=true;
 actions.append(share,download,textShare);dialog.append(heading,preview,el('p','На карточке только общие показатели. Имя, упражнения и личные данные не добавляются.','ws-note'),status,actions);
 const cleanup=()=>{if(closed)return;closed=true;if(url)URL.revokeObjectURL(url);dialog.remove()};
 dialog.addEventListener('close',cleanup);
 document.body.append(dialog);
 try{dialog.showModal()}catch{dialog.setAttribute('open','')}
 (async()=>{
  try{
   const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas');const logo=await workoutShareLogo();if(closed)return;
   workoutSharePaint(ctx,data,logo);
   const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG')),'image/png'));
   if(closed)return;url=URL.createObjectURL(blob);
   const img=el('img');img.src=url;img.alt='Карточка результата GSPORT: '+workoutShareText(data);preview.replaceChildren(img);
   if(typeof File==='function'){file=new File([blob],'GSPORT-workout.png',{type:'image/png'});try{share.hidden=!(typeof navigator.share==='function'&&navigator.canShare?.({files:[file]}))}catch{share.hidden=true}}
   download.disabled=false;status.textContent=share.hidden?'Сохрани PNG и добавь его в сообщение Telegram.':'Выбери Telegram в меню отправки.';
  }catch{if(!closed)status.textContent='Изображение недоступно на этом устройстве. Можно отправить текст.'}
 })();
 return dialog;
}
