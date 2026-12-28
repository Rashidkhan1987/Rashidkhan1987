'use strict';
// Private, on-device PDF. Canvas uses the device's Cyrillic font;
// the PDF embeds its raster image, without remote fonts, analytics or uploads.
function coachPdfBytes(jpeg,width,height){
 const encoder=new TextEncoder(),parts=[],offsets=[0];let length=0;
 const add=v=>{const a=typeof v==='string'?encoder.encode(v):v;parts.push(a);length+=a.length};
 const object=(id,value)=>{offsets[id]=length;add(id+' 0 obj\n');add(value);add('\nendobj\n')};
 add('%PDF-1.4\n');object(1,'<< /Type /Catalog /Pages 2 0 R >>');object(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
 object(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
 offsets[4]=length;add('4 0 obj\n<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n');add(jpeg);add('\nendstream\nendobj\n');
 const stream='q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n';
 object(5,'<< /Length '+encoder.encode(stream).length+' >>\nstream\n'+stream+'endstream');
 const xref=length;add('xref\n0 6\n0000000000 65535 f \n');for(let i=1;i<=5;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
function coachReportPdf(name,r){
 const canvas=document.createElement('canvas');canvas.width=1240;canvas.height=1754;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('PDF недоступен на этом устройстве.');
 const fmt=n=>n==null?'—':Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const draw=(value,x,y,size=29,color='#202124',weight=500,max=1100)=>{const t=String(value);const font=n=>Math.round(weight/100)*100+' '+n+'px Arial, sans-serif';ctx.font=font(size);const measured=ctx.measureText(t).width;if(measured>max)ctx.font=font(Math.max(12,Math.floor(size*max/measured)));ctx.fillStyle=color;ctx.textBaseline='middle';ctx.fillText(t,x,y)};
 const line=(y)=>{ctx.fillStyle='#e2e3e5';ctx.fillRect(64,y,1112,2)};
 ctx.fillStyle='#fff';ctx.fillRect(0,0,1240,1754);
 ctx.fillStyle='#151515';ctx.fillRect(0,0,1240,232);ctx.fillStyle='#ffd500';ctx.fillRect(0,0,1240,12);
 draw('GSPORT.',64,79,55,'#ffd500',850);draw('FITNESS CLUB',65,125,26,'#fff',700);
 draw('Недельный отчёт',64,185,34,'#fff',700);
 draw(name,64,281,42,'#151515',780);draw(r.start+' — '+r.end+'  ·  Сахалин',64,334,28,'#555');
 const card=(x,y,label,val)=>{ctx.fillStyle='#f1f2f3';ctx.fillRect(x,y,542,106);ctx.fillStyle='#ffd500';ctx.fillRect(x,y,8,106);draw(label,x+22,y+28,23,'#515151',550,500);draw(fmt(val),x+22,y+72,37,'#161616',800,500)};
 const b=r.booking;draw('Посещаемость',64,399,35,'#181818',750);
 card(64,435,'Посещения по учёту',r.visits);card(634,435,'Подтверждено из записей',b.attended);
 card(64,555,'Подтверждённые пропуски',b.missed);card(634,555,'Без отметки (не пропуски)',b.pending);
 draw('Всего записей: '+b.booked+'   ·   Предстоящих: '+b.upcoming,64,697,26,'#555');
 line(733);draw('Выполненные тренировки',64,775,35,'#181818',750);
 if(r.strength){const s=r.strength;card(64,812,'Силовые записи',s.count);card(634,812,'Подходы',s.sets);card(64,930,'Повторения',s.reps);card(634,930,'Объём, кг',s.volume)}
 else draw('Личный дневник не предоставлен.',64,875,30,'#666');
 if(r.activity)draw('Сводка: силовые '+r.activity.strength+' дн.   ·   HYROX '+r.activity.hyrox+' дн.',64,1064,26,'#555');
 else draw('Сводка активности за неделю не предоставлена.',64,1064,26,'#666');
 line(1101);draw('Рабочие веса',64,1142,35,'#181818',750);
 if(r.strength){const s=r.strength;draw('Новых максимумов: '+s.records+'   ·   Сравнимых упражнений: '+s.compared,64,1191,26,'#555');
  for(const [i,x] of (s.changes||[]).slice(0,6).entries()){
   const y=1235+i*55;draw(x.name,64,y,26,'#181818',650,675);draw(fmt(x.previous)+' → '+fmt(x.best)+' кг',750,y,24,'#555',500,270);draw((x.delta>0?'+':'')+fmt(x.delta),1055,y,25,x.delta>0?'#18753b':'#555',750,120);
  }
  if(!s.changes?.length)draw('Недостаточно сопоставимых записей.',64,1245,26,'#555');
 }else draw('Данные рабочих весов не предоставлены.',64,1191,26,'#666');
 line(1591);draw('Данные из учёта и разрешённых записей дневника'+(r.today&&r.today<r.end?' · по '+r.today:'')+'.',64,1621,23,'#555');draw('Пустые данные не означают отсутствие тренировок. Сравнение — не тест силы.',64,1655,21,'#555');
 ctx.fillStyle='#ffd500';ctx.fillRect(0,1712,1240,42);draw('КОНФИДЕНЦИАЛЬНО  ·  GSPORT FITNESS CLUB',64,1733,20,'#151515',780);
 const raw=canvas.toDataURL('image/jpeg',0.92).split(',')[1];if(!raw)throw Error('Не удалось создать PDF.');
 return coachPdfBytes(Uint8Array.from(atob(raw),x=>x.charCodeAt(0)),canvas.width,canvas.height);
}
function downloadCoachPdf(pdf,name){
 const href=URL.createObjectURL(pdf),a=document.createElement('a');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
}
function canShareCoachPdf(pdf,name){
 try{return typeof File==='function'&&typeof navigator.share==='function'&&navigator.canShare?.({files:[new File([pdf],name,{type:'application/pdf'})]})===true}catch{return false}
}
function shareCoachPdf(pdf,name,notice){
 try{Promise.resolve(navigator.share({files:[new File([pdf],name,{type:'application/pdf'})]})).catch(e=>{if(e?.name!=='AbortError')notice.textContent='Не удалось открыть отправку. Попробуй скачать PDF.'})}
 catch{notice.textContent='Не удалось открыть отправку. Попробуй скачать PDF.'}
}
