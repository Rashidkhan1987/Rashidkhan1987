'use strict';
let storyData=null,storyBusy=false,storyKey=null,storyObjectUrl=null,storyExpiry=null,storyLoadAt=0,storyAdvance=null;
const storySymbols={coach:'G.',hyrox:'H',club:'●'};
const storyOverlay=()=>$('story-overlay'),storyDialog=()=>$('story-dialog');
const storyStatus=t=>{$('story-status').textContent=t||''};
const iconFor={fire:'🔥',strong:'💪',clap:'👏'};
async function storyRequest(action,fields={}){
 if(!tg?.initData||storyBusy)return null;storyBusy=true;
 try{const r=await fetch('/api/stories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...fields}),cache:'no-store'}),out=await r.json();if(!r.ok){if(r.status===401||r.status===403){storyData=null;closeStory();renderStoryStrip()}throw Error(out.error||'Не удалось загрузить историю.')}storyStatus('');return out}catch(e){storyStatus(e.message||'Ошибка соединения');return null}finally{storyBusy=false}
}
async function loadStories(force=false){
 if(storyBusy||!data)return;
 if(!force&&storyData&&Date.now()-storyLoadAt<10000){renderStoryStrip();return}
 const out=await storyRequest('list');if(out){storyData=out;storyLoadAt=Date.now();renderStoryStrip()}else if(!storyData){$('stories').hidden=true}
}
function renderStoryStrip(){
 const strip=$('story-strip');strip.replaceChildren();const list=(storyData?.stories||[]).filter(s=>s.expiresAt>Date.now());
 $('stories').hidden=!storyData;if($('stories').hidden)return;
 if(storyData){const add=jbutton('',()=>storyData.canPublish?openStoryPublisher():selectTab('social'),'story-chip');add.append(el('span','＋','story-avatar add'),el('span','Моя история'));strip.append(add)}
 for(const s of list){const b=jbutton('',()=>openStory(s.id),'story-chip'),avatar=el('span',undefined,'story-avatar'+(s.seen?' seen':''));
  if(s.thumb){const img=el('img');img.src='data:image/jpeg;base64,'+s.thumb;img.alt='';avatar.append(img)}else avatar.append(el('span',s.label?.slice(0,1)||'G.','story-symbol'));
  if(storyData.owner&&s.reports)avatar.append(el('span',String(s.reports),'story-report-badge'));b.append(avatar,el('span',s.label));b.setAttribute('aria-label','История · '+s.label);strip.append(b)
 }
}
function releaseStoryMedia(){clearTimeout(storyExpiry);clearTimeout(storyAdvance);storyAdvance=null;storyExpiry=null;if(storyObjectUrl){URL.revokeObjectURL(storyObjectUrl);storyObjectUrl=null}}
function closeStory(){releaseStoryMedia();storyKey=null;storyOverlay().hidden=true;storyOverlay().classList.remove('fullscreen');storyDialog().replaceChildren();document.body.classList.remove('story-open');$('story-refresh')?.focus?.()}
function showStoryDialog(){storyOverlay().hidden=false;document.body.classList.add('story-open')}
function storyHeader(title){
 const header=el('div',undefined,'story-view-header');header.append(el('strong',title),jbutton('✕',closeStory,'icon story-close'));return header;
}
function base64Blob(value,type){const bytes=atob(value),a=new Uint8Array(bytes.length);for(let i=0;i<bytes.length;i++)a[i]=bytes.charCodeAt(i);return new Blob([a],{type})}
async function openStory(id){
 if(storyBusy)return;releaseStoryMedia();storyKey=id;const root=storyDialog();root.replaceChildren(storyHeader('GSPORT'),el('p','Загружаем…','muted'));showStoryDialog();storyOverlay().classList.add('fullscreen');
 const out=await storyRequest('open',{id});if(storyKey!==id)return;if(!out){root.replaceChildren(storyHeader('GSPORT'),el('p',$('story-status').textContent||'История недоступна.','status'));return}
 const s=out.story;if(s.expiresAt<=Date.now()){closeStory();loadStories(true);return}
 const index=storyData.stories.findIndex(x=>x.id===id);if(index>=0)storyData.stories[index]=s;renderStoryStrip();
 root.replaceChildren(storyHeader('GSPORT / '+s.label));const progress=el('div',undefined,'story-progress');const count=storyData.stories.length;for(let i=0;i<count;i++)progress.append(el('span',undefined,i<index?'active':i===index?'active current':''));root.append(progress);
 const advance=()=>{if(storyKey!==id)return;if(document.hidden){storyAdvance=setTimeout(advance,1000);return}if(storyBusy){storyAdvance=setTimeout(advance,1000);return}if(index<count-1)openStory(storyData.stories[index+1].id);else closeStory()};
 const body=el('div',undefined,'story-body');
 if(s.kind==='photo'&&out.media){const img=el('img');img.alt='История '+s.label;img.src='data:image/jpeg;base64,'+out.media;body.append(img)}
 else if(s.kind==='video'&&out.media){const v=el('video');v.controls=true;v.playsInline=true;v.preload='metadata';storyObjectUrl=URL.createObjectURL(base64Blob(out.media,'video/mp4'));v.src=storyObjectUrl;v.addEventListener('ended',advance);body.append(v)}
 else body.append(el('div',s.caption,'story-text'));
 if(s.kind!=='video'){const pause=()=>{clearTimeout(storyAdvance);storyAdvance=null;progress.classList.add('paused')};body.addEventListener('click',pause);storyAdvance=setTimeout(advance,10000);progress.classList.add('timed')}
 root.append(body);if(s.kind!=='text'&&s.caption)root.append(el('p',s.caption,'story-caption'));
 const footer=el('div',undefined,'story-footer'),navigation=el('div',undefined,'story-nav');const prev=jbutton('‹ Предыдущая',()=>openStory(storyData.stories[index-1].id),'secondary'),next=jbutton('Следующая ›',()=>openStory(storyData.stories[index+1].id),'secondary');prev.disabled=index<1;next.disabled=index>=count-1;navigation.append(prev,next);
 const marks=el('div',undefined,'story-reactions');
 function updateMarks(story){marks.replaceChildren();for(const [k,icon] of Object.entries(iconFor)){const label=icon+' '+(story.reactions[k]||0);const b=jbutton(label,async()=>{if(storyBusy||s.mine)return;clearTimeout(storyAdvance);storyAdvance=null;progress.classList.add('paused');const result=await storyRequest('react',{id,reaction:story.reaction===k?null:k});if(result&&storyKey===id){storyData.stories[index]=result.story;updateMarks(result.story)}},'story-reaction'+(story.reaction===k?' active':''));b.disabled=s.mine;b.setAttribute('aria-label',icon+' реакций: '+(story.reactions[k]||0));b.setAttribute('aria-pressed',String(story.reaction===k));marks.append(b)}}
 updateMarks(s);footer.append(marks);if(s.mine)footer.append(el('p','Просмотров: '+s.views,'muted'));if(storyData.owner&&s.reports)footer.append(el('p','Жалоб: '+s.reports,'status'));if(s.canDelete){footer.append(jbutton('Удалить историю',()=>journalConfirm('Удалить историю у всех участников?',async()=>{const result=await storyRequest('delete',{id,confirm:true});if(result){storyData=result;closeStory();renderStoryStrip()}}),'text-button'))}
 if(!s.mine&&!storyData.owner)footer.append(jbutton(s.reported?'Жалоба отправлена':'Пожаловаться',()=>!s.reported&&journalConfirm('Отправить жалобу тренеру?',async()=>{const result=await storyRequest('report',{id});if(result){openStory(id)}}),'text-button'));
 if(s.kind!=='video')footer.append(jbutton('Пауза / продолжить',()=>{if(storyAdvance){clearTimeout(storyAdvance);storyAdvance=null;progress.classList.add('paused')}else{progress.classList.remove('paused');storyAdvance=setTimeout(advance,10000)}},'text-button'));
 if(s.peer&&!s.mine&&typeof replyToStory==='function')footer.append(jbutton('Написать автору',()=>replyToStory(s.peer,'Ответ на историю: '),'secondary'));
 footer.append(navigation);root.append(footer);
 storyExpiry=setTimeout(()=>{if(storyKey===id){closeStory();loadStories(true)}},Math.max(0,s.expiresAt-Date.now()));
}
async function photoThumb(file){
 const bitmap=await createImageBitmap(file);try{const c=document.createElement('canvas'),scale=Math.min(1,96/Math.max(bitmap.width,bitmap.height));c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));const x=c.getContext('2d');x.fillStyle='#111';x.fillRect(0,0,c.width,c.height);x.drawImage(bitmap,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.65).split(',')[1]}finally{bitmap.close()}
}
function readVideo(file){return new Promise((resolve,reject)=>{if(!file||file.type!=='video/mp4'||file.size>2000000){reject(Error('Выбери MP4 до 2 МБ.'));return}const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('Не удалось прочитать видео.'));r.readAsDataURL(file)})}
function openStoryPublisher(){
 if(!storyData?.canPublish||storyBusy)return;storyOverlay().classList.remove('fullscreen');releaseStoryMedia();storyKey='publish';const root=storyDialog();root.replaceChildren(storyHeader('Новая история'));showStoryDialog();
 const form=el('form',undefined,'panel hy-form story-form'),id=nonce(),kind=hyPlanSelect('Формат',[['photo','Фото'],['video','Видео'],['text','Текст']],'photo'),category=hyPlanSelect('Тема',storyData.owner?[['coach','Тренер'],['hyrox','HYROX'],['club','Клуб']]:[['hyrox','HYROX'],['club','Клуб']],storyData.owner?'coach':'club'),caption=jfield('Текст истории','text','',{maxLength:240,required:false}),file=fileField('Фото или видео'),hint=el('p','Фото · до 10 МБ исходный файл (уменьшим на устройстве).','muted'),consent=consentField('У меня есть право публиковать этот материал и согласия изображённых людей. История доступна участникам группы/канала 24 часа.');
 const update=()=>{const text=kind.input.value==='text',video=kind.input.value==='video';file.wrap.hidden=text;file.input.required=!text;file.input.accept=video?'video/mp4':'image/jpeg,image/png,image/webp';file.input.value='';caption.input.required=text;hint.textContent=text?'До 240 символов.':video?'MP4 · до 15 секунд и 2 МБ.':'Фото будет уменьшено на устройстве.'};
 kind.input.addEventListener('change',update);form.append(kind.wrap,category.wrap,caption.wrap,file.wrap,hint,consent.wrap);update();const error=el('p','','status');error.setAttribute('role','status');const submit=submitButton('Опубликовать на 24 часа');form.append(error,submit);
 form.addEventListener('submit',async e=>{e.preventDefault();if(storyBusy||!consent.input.checked)return;submit.disabled=true;form.inert=true;error.textContent='';try{
  const format=kind.input.value,selected=file.input.files[0],fields={id,category:category.input.value,kind:format,caption:caption.input.value,confirm:true};if(format==='photo'){fields.media=await jpegData(selected);fields.thumb=await photoThumb(selected)}else if(format==='video')fields.media=await readVideo(selected);
  if(storyKey!=='publish')return;const result=await storyRequest('publish',fields);if(result){storyData=result;closeStory();renderStoryStrip()}else error.textContent=$('story-status').textContent||'Не удалось опубликовать историю.';
 }catch(e){error.textContent=e.message||'Ошибка файла.'}finally{submit.disabled=false;form.inert=false}});
 root.append(form);
}
$('story-refresh').addEventListener('click',()=>loadStories(true));storyOverlay().addEventListener('click',e=>{if(e.target===storyOverlay())closeStory()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!storyOverlay().hidden)closeStory()});
if(data&&tab==='home')loadStories();
