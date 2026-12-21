'use strict';
let storyData=null,storyBusy=false,storyKey=null,storyObjectUrl=null,storyExpiry=null,storyLoadAt=0,storyAdvance=null;
const storySymbols={coach:'G.',hyrox:'H',club:'●'};
const storyOverlay=()=>$('story-overlay'),storyDialog=()=>$('story-dialog');
const storyStatus=t=>{$('story-status').textContent=t||''};
const iconFor={fire:'🔥',strong:'💪',clap:'👏'};
async function storyRequest(action,fields={}){
 if(!tg?.initData||storyBusy)return null;storyBusy=true;
 try{const r=await appFetch('/api/stories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...fields}),cache:'no-store'}),out=await r.json();if(!r.ok){if(r.status===401||r.status===403){storyData=null;closeStory();renderStoryStrip()}throw Error(out.error||'Не удалось загрузить историю.')}storyStatus('');return out}catch(e){storyStatus(e.message||'Ошибка соединения');return null}finally{storyBusy=false}
}
async function loadStories(force=false){
 if(storyBusy||!data)return;
 if(!force&&storyData&&Date.now()-storyLoadAt<10000){renderStoryStrip();return}
 const out=await storyRequest('list');if(out){storyData=out;storyLoadAt=Date.now();renderStoryStrip()}else if(!storyData){$('stories').hidden=true}
}
function storyGroups(items){const groups=new Map();for(const s of items.filter(s=>s.expiresAt>Date.now())){const key=s.group||s.label;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s)}return [...groups.values()].sort((a,b)=>Number(a.every(s=>s.seen))-Number(b.every(s=>s.seen)))}
let storySequence=[],storyPreviewUrl=null;
function storyChip(items,own=false){
 const s=items.find(s=>!s.seen)||items.at(-1),wrap=el('div',undefined,'story-chip-wrap'),b=jbutton('',()=>openStory(s.id,storyGroups(storyData.stories).flatMap(g=>g.map(x=>x.id))),'story-chip'),avatar=el('span',undefined,'story-avatar'+(items.every(x=>x.seen)?' seen':''));
 if(s.thumb){const img=el('img');img.src='data:image/jpeg;base64,'+s.thumb;img.alt='';avatar.append(img)}else avatar.append(el('span',(s.authorLabel||s.label||'G').slice(0,1),'story-symbol'));
 if(storyData.owner&&items.some(x=>x.reports))avatar.append(el('span','!','story-report-badge'));
 b.append(avatar,el('span',own?'Моя история':s.authorLabel||s.label));b.setAttribute('aria-label',own?'Моя история':'Истории · '+(s.authorLabel||s.label));wrap.append(b);
 if(own){const plus=jbutton('＋',openStoryPublisher,'story-plus');plus.setAttribute('aria-label','Добавить историю');wrap.append(plus)}return wrap
}
function renderStoryStrip(){
 const strip=$('story-strip');strip.replaceChildren();$('stories').hidden=!storyData;if(!storyData)return;
 const groups=storyGroups(storyData.stories),own=groups.flatMap(g=>g.filter(x=>x.mine));
 if(own.length)strip.append(storyChip(own,true));else {const add=jbutton('',()=>storyData.canPublish?openStoryPublisher():typeof joinForStory==='function'?joinForStory():selectTab('social'),'story-chip');add.append(el('span','＋','story-avatar add'),el('span','Моя история'));strip.append(add)}
 for(const g of groups){const other=g.filter(s=>!s.mine);if(other.length)strip.append(storyChip(other))}
}
function releaseStoryMedia(){clearTimeout(storyExpiry);clearTimeout(storyAdvance);storyAdvance=null;storyExpiry=null;if(storyObjectUrl){URL.revokeObjectURL(storyObjectUrl);storyObjectUrl=null}if(storyPreviewUrl){URL.revokeObjectURL(storyPreviewUrl);storyPreviewUrl=null}}
function closeStory(){releaseStoryMedia();storyKey=null;storySequence=[];storyOverlay().hidden=true;storyOverlay().classList.remove('fullscreen');storyDialog().replaceChildren();document.body.classList.remove('story-open')}
function showStoryDialog(){storyOverlay().hidden=false;document.body.classList.add('story-open')}
function storyHeader(title){
 const header=el('div',undefined,'story-view-header');header.append(el('strong',title),jbutton('✕',closeStory,'icon story-close'));return header;
}
function base64Blob(value,type){const bytes=atob(value),a=new Uint8Array(bytes.length);for(let i=0;i<bytes.length;i++)a[i]=bytes.charCodeAt(i);return new Blob([a],{type})}
async function openStory(id,sequence=null){
 if(storyBusy)return;releaseStoryMedia();if(sequence)storySequence=sequence;else if(!storySequence.includes(id))storySequence=storyGroups(storyData?.stories||[]).flatMap(g=>g.map(s=>s.id));storyKey=id;
 const root=storyDialog();root.replaceChildren(storyHeader('Истории'),el('p','Загрузка…','muted'));showStoryDialog();storyOverlay().classList.add('fullscreen');
 const out=await storyRequest('open',{id});if(storyKey!==id)return;if(!out){root.replaceChildren(storyHeader('Истории'),el('p',$('story-status').textContent||'История недоступна.','status'));return}
 const s=out.story;if(s.expiresAt<=Date.now()){closeStory();loadStories(true);return}
 const storeIndex=storyData.stories.findIndex(x=>x.id===id);if(storeIndex>=0)storyData.stories[storeIndex]=s;renderStoryStrip();
 const authorGroup=(storyData.stories.filter(x=>x.group===s.group&&x.expiresAt>Date.now()).map(x=>x.id));if(!authorGroup.includes(id))authorGroup.push(id);
 const index=authorGroup.indexOf(id),all=storyGroups(storyData.stories).flatMap(g=>g.map(x=>x.id));
 // Keep the sequence stable across viewing so seen indicators cannot reorder navigation.
 if(!storySequence.includes(id))storySequence=all;
 root.replaceChildren();const progress=el('div',undefined,'story-progress');for(let i=0;i<authorGroup.length;i++)progress.append(el('span',undefined,i<index?'active':i===index?'active current':''));
 const head=el('div',undefined,'story-view-header'),avatar=el('span',(s.authorLabel||s.label||'G').slice(0,1),'story-mini-avatar'),name=el('div',undefined,'story-author');name.append(el('strong',s.authorLabel||s.label),el('small',Date.now()-s.createdAt<3600000?'только что':Math.floor((Date.now()-s.createdAt)/3600000)+' ч назад'));head.append(avatar,name);
 const menu=el('details',undefined,'story-menu');menu.append(el('summary','⋯'));const opts=el('div',undefined,'story-menu-options');menu.append(opts);
 head.append(menu,jbutton('✕',closeStory,'icon story-close'));root.append(progress,head);
 let v=null,remaining=10000,started=0,paused=false,pointer=null,suppressClick=false;
 const next=(step=1)=>{if(storyKey!==id||storyBusy)return;const i=storySequence.indexOf(id),n=storySequence[i+step];if(n)openStory(n);else if(step>0){const nextGroup=storyGroups(storyData.stories).find(g=>g.some(x=>!x.seen&&!x.mine&&!storySequence.includes(x.id)));if(nextGroup)openStory(nextGroup.find(x=>!x.seen).id,nextGroup.map(x=>x.id));else closeStory()}else resume()};
 const pause=()=>{if(paused)return;paused=true;clearTimeout(storyAdvance);storyAdvance=null;if(started)remaining=Math.max(0,remaining-(Date.now()-started));progress.classList.add('paused');if(v&&!v.paused){v.pause();v.dataset.resume='1'}};
 const resume=()=>{if(storyKey!==id)return;paused=false;progress.classList.remove('paused');if(v){if(v.dataset.resume==='1'){delete v.dataset.resume;v.play().catch(()=>{})}return}clearTimeout(storyAdvance);started=Date.now();storyAdvance=setTimeout(()=>{if(document.hidden||storyBusy){remaining=1000;resume()}else next()},Math.max(100,remaining))};
 menu.addEventListener('toggle',()=>menu.open?pause():resume());
 if(s.canDelete)opts.append(jbutton('Удалить историю',()=>journalConfirm('Удалить историю у всех участников?',async()=>{const result=await storyRequest('delete',{id,confirm:true});if(result){storyData=result;closeStory();renderStoryStrip()}}),'text-button'));
 if(!s.mine&&!storyData.owner)opts.append(jbutton(s.reported?'Жалоба отправлена':'Пожаловаться',()=>!s.reported&&journalConfirm('Отправить жалобу тренеру?',async()=>{const result=await storyRequest('report',{id});if(result){menu.open=false;openStory(id)}}),'text-button'));
 if(s.mine)opts.append(el('small','Просмотров: '+s.views));if(storyData.owner&&s.reports)opts.append(el('small','Жалоб: '+s.reports));if(!opts.children.length)menu.hidden=true;
 const body=el('div',undefined,'story-body');
 if(s.kind==='photo'&&out.media){const img=el('img');img.alt='История';img.src='data:image/jpeg;base64,'+out.media;body.append(img)}
 else if(s.kind==='video'&&out.media){v=el('video');v.controls=true;v.playsInline=true;v.preload='metadata';v.muted=true;storyObjectUrl=URL.createObjectURL(base64Blob(out.media,'video/mp4'));v.src=storyObjectUrl;v.addEventListener('ended',()=>next());body.append(v);v.play().catch(()=>{})}
 else body.append(el('div',s.caption,'story-text'));
 if(s.kind!=='video'){progress.classList.add('timed');resume()}
 const gesture=el('div',undefined,'story-gestures');const left=jbutton('',()=>next(-1),'story-side'),right=jbutton('',()=>next(1),'story-side');left.setAttribute('aria-label','Предыдущая история');right.setAttribute('aria-label','Следующая история');
 if(s.kind!=='video'){
  gesture.append(left,right);body.append(gesture);
  gesture.addEventListener('pointerdown',e=>{suppressClick=false;pointer={x:e.clientX,y:e.clientY,at:Date.now()};pause()});
  gesture.addEventListener('pointerup',e=>{if(!pointer)return;const dy=e.clientY-pointer.y,dx=e.clientX-pointer.x,held=Date.now()-pointer.at>250;pointer=null;if(dy>70){suppressClick=true;e.preventDefault();closeStory();return}if(Math.abs(dx)>55){suppressClick=true;e.preventDefault();next(dx<0?1:-1);return}if(held){suppressClick=true;e.preventDefault();resume();return}resume()});
  gesture.addEventListener('pointercancel',()=>{pointer=null;resume()});
  // Suppress the synthetic click following a long hold/swipe.
  gesture.addEventListener('click',e=>{if(suppressClick||storyKey!==id){e.preventDefault();e.stopPropagation();suppressClick=false;return}},true);
 }
 root.append(body);if(s.kind!=='text'&&s.caption)root.append(el('p',s.caption,'story-caption'));
 const footer=el('div',undefined,'story-quick'),heart=jbutton('♡',async()=>{pause();const result=await storyRequest('react',{id,reaction:s.reaction?null:'fire'});if(result&&storyKey===id){s.reaction=result.story.reaction;storyData.stories[storeIndex]=result.story;heart.textContent=s.reaction?'♥':'♡';heart.classList.toggle('liked',!!s.reaction)}resume()},'story-heart');heart.textContent=s.reaction?'♥':'♡';heart.classList.toggle('liked',!!s.reaction);heart.setAttribute('aria-label','Реакция на историю');
 if(!s.mine&&s.peer&&typeof replyToStory==='function'){const reply=jbutton('Ответить…',()=>replyToStory(s.peer,'Ответ на историю: '),'story-reply');footer.append(reply,heart)}else if(!s.mine)footer.append(heart);else footer.append(el('small','Просмотров: '+s.views,'muted'));
 if(s.kind==='video'){const nav=el('div',undefined,'story-video-nav');nav.append(left,right);footer.append(nav)}
 root.append(footer);storyExpiry=setTimeout(()=>{if(storyKey===id){closeStory();loadStories(true)}},Math.max(0,s.expiresAt-Date.now()));
}
async function photoThumb(file){
 const bitmap=await createImageBitmap(file);try{const c=document.createElement('canvas'),scale=Math.min(1,96/Math.max(bitmap.width,bitmap.height));c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));const x=c.getContext('2d');x.fillStyle='#111';x.fillRect(0,0,c.width,c.height);x.drawImage(bitmap,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.65).split(',')[1]}finally{bitmap.close()}
}
function readVideo(file){return new Promise((resolve,reject)=>{if(!file||file.type!=='video/mp4'||file.size>2000000){reject(Error('Выбери MP4 до 2 МБ.'));return}const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('Не удалось прочитать видео.'));r.readAsDataURL(file)})}
function openStoryPublisher(){
 if(!storyData?.canPublish||storyBusy)return;releaseStoryMedia();storyKey='publish';storyOverlay().classList.add('fullscreen');const root=storyDialog();root.replaceChildren(storyHeader('Новая история'));showStoryDialog();
 const id=nonce(),form=el('form',undefined,'story-create'),file=el('input');file.type='file';file.accept='image/jpeg,image/png,image/webp,video/mp4';file.hidden=true;
 let mode='media',selected=null;const preview=el('div',undefined,'story-create-preview'),caption=el('textarea');caption.maxLength=240;caption.placeholder='Подпись…';caption.rows=2;caption.setAttribute('aria-label','Подпись истории');
 const choices=el('div',undefined,'story-create-choices'),gallery=jbutton('Фото / видео',()=>{mode='media';file.click()},'story-choice active'),text=jbutton('Текст',()=>{mode='text';selected=null;file.value='';if(storyPreviewUrl)URL.revokeObjectURL(storyPreviewUrl);storyPreviewUrl=null;draw();caption.focus()},'story-choice');choices.append(gallery,text);
 const draw=()=>{preview.replaceChildren();gallery.classList.toggle('active',mode==='media');text.classList.toggle('active',mode==='text');caption.placeholder=mode==='text'?'Что нового?':'Добавить подпись…';caption.classList.toggle('story-type-text',mode==='text');submit.disabled=mode==='media'&&!selected||mode==='text'&&!caption.value.trim();if(mode==='media'&&selected){const tag=selected.type==='video/mp4'?'video':'img',node=el(tag);node.src=storyPreviewUrl;if(tag==='video'){node.controls=true;node.playsInline=true}else node.alt='Предпросмотр';preview.append(node,jbutton('Заменить',()=>file.click(),'story-replace'))}else if(mode==='media'){preview.append(jbutton('＋ Выбрать фото или видео',()=>file.click(),'story-add-media'))}else{preview.append(el('span','G.','story-compose-brand'))}};
 const error=el('p','','status'),submit=submitButton('Опубликовать историю');const notice=el('small','Видно участникам клуба 24 часа. Публикуй только материалы, которыми имеешь право делиться.','story-publish-notice');form.append(choices,preview,file,caption,error,notice,submit);root.append(form);
 file.addEventListener('change',()=>{if(!file.files[0])return;selected=file.files[0];mode='media';if(storyPreviewUrl)URL.revokeObjectURL(storyPreviewUrl);storyPreviewUrl=URL.createObjectURL(selected);draw()});caption.addEventListener('input',()=>{submit.disabled=mode==='media'&&!selected||mode==='text'&&!caption.value.trim()});draw();
 form.addEventListener('submit',async e=>{e.preventDefault();if(storyBusy||submit.disabled)return;submit.disabled=true;error.textContent='';try{
 const format=mode==='text'?'text':selected.type==='video/mp4'?'video':'photo',fields={id,category:storyData.owner?'coach':'club',kind:format,caption:caption.value,confirm:true};
 if(format==='photo'){fields.media=await jpegData(selected);fields.thumb=await photoThumb(selected)}else if(format==='video')fields.media=await readVideo(selected);
 if(storyKey!=='publish')return;const result=await storyRequest('publish',fields);if(result){storyData=result;closeStory();renderStoryStrip()}else error.textContent=$('story-status').textContent||'Не удалось опубликовать историю.'
 }catch(e){error.textContent=e.message||'Не удалось подготовить файл.'}finally{if(storyKey==='publish')submit.disabled=false}});
}
$('story-refresh').addEventListener('click',()=>loadStories(true));storyOverlay().addEventListener('click',e=>{if(e.target===storyOverlay())closeStory()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!storyOverlay().hidden)closeStory()});
if(data&&tab==='profile')loadStories();
