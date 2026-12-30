'use strict';
// The build replaces this static map with content-addressed public atlas URLs;
// source/dev mode still works with the original files. No private photos here.
const gsMotionAssets=/* @gsport-motion-assets */null;
const gsMotionThumbs=/* @gsport-motion-thumbs */null;
function createGsUI({telegram=()=>window.Telegram?.WebApp,clock=Date.now,reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,visible=()=>!document.hidden}={}){
 let last=-Infinity;
 const views=new WeakMap(),animations=new WeakMap();
 function feedback(kind='light'){
  // The host may not implement haptics. Never vibrate or throw as a fallback.
  if(!visible()||clock()-last<100)return false;
  try{
   const app=telegram();if(!app||app.isVersionAtLeast&&!app.isVersionAtLeast('6.1'))return false;
   const h=app.HapticFeedback;if(!h)return false;
   const method=kind==='selection'?'selectionChanged':kind==='success'?'notificationOccurred':'impactOccurred';
   if(typeof h[method]!=='function')return false;
   if(kind==='selection')h[method]();else h[method](kind==='success'?'success':'light');
   last=clock();return true;
  }catch{return false}
 }
 function enter(node,key,force=false){
  // No DOM rebuilding, scrolling, layout properties or transition delays.
  if(!node||!force&&views.get(node)===key)return false;
  views.set(node,key);animations.get(node)?.cancel();animations.delete(node);
  if(reduced()||!visible()||typeof node.animate!=='function')return false;
  try{
   const animation=node.animate([{opacity:.90},{opacity:1}],{duration:150,easing:'cubic-bezier(.2,.7,.3,1)'});
   animations.set(node,animation);return true;
  }catch{return false}
 }
 function onClick(event){
  if(event.isTrusted!==true||event.defaultPrevented||event.detail===0)return;
  const target=event.target?.closest?.('button,summary,[role="button"]');
  if(!target||!target.closest('.shell,dialog')||target.disabled||target.closest('[disabled],[aria-disabled="true"]'))return;
  // The actual set check-in produces feedback only after validation, not on tap.
  if(target.matches('.set-mark,.pv-mark,.pv-undo,.pv-manual-mark'))return;
  const selection=target.matches('[data-tab],[data-coach-tab],[data-hy-tab],[data-personal-tab],[aria-pressed],.pv-tab,.pv-choice,.pv-date,.program-day-button,.sp-section');
  feedback(selection?'selection':'light');
 }
 return {feedback,enter,onClick,imageUrl:(n,compact=false)=>(compact?gsMotionThumbs?.[n]:null)||gsMotionAssets?.[n]||'/app/images/motion-'+n+'.webp'};
}
const gsUI=createGsUI();
document.addEventListener('click',gsUI.onClick,true);


// Continuous decorative motion runs only while the element is on-screen and
// the document is active. No JS animation loop or geometry polling.
function watchVisibleMotion(target,doc=document,win=window){
 if(!target)return;
 let inView=true,pageHidden=false,observer;
 const sync=()=>target.toggleAttribute('data-motion-paused',!inView||!!doc.hidden||pageHidden);
 if(typeof win.IntersectionObserver==='function')try{
  inView=false;
  observer=new win.IntersectionObserver(entries=>{for(const entry of entries)if(entry.target===target)inView=entry.isIntersecting;sync()});
  observer.observe(target);
 }catch{inView=true;observer?.disconnect?.()}
 doc.addEventListener?.('visibilitychange',sync);
 win.addEventListener?.('pagehide',()=>{pageHidden=true;sync()});
 win.addEventListener?.('pageshow',()=>{pageHidden=false;sync()});
 sync();
}
watchVisibleMotion(document.querySelector?.('.gs-run-track'));

// A visible-only scheduler with no polling when the WebView sleeps. Time is
// always recomputed by the caller from wall-clock timestamps, not tick counts.
function createGsTickers({doc=document,win=window,schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id)}={}){
 const jobs=new Set();let pageHidden=false;
 const visible=()=>!doc.hidden&&!pageHidden;
 function sync(){for(const job of [...jobs])job.sync()}
 function page(active){pageHidden=!active;sync()}
 doc.addEventListener?.('visibilitychange',sync);
 win.addEventListener?.('pagehide',()=>page(false));
 win.addEventListener?.('pageshow',()=>page(true));
 function start({tick,delay,active=()=>true,valid=()=>true}){
  let handle=null,stopped=false;
  const clear=()=>{if(handle!==null)cancel(handle);handle=null};
  const stop=()=>{stopped=true;clear();jobs.delete(job)};
  function update(){
   clear();
   if(stopped)return;
   if(!valid()){stop();return}
   if(!visible()||!active())return;
   // A false result means the timer reached its terminal state.
   if(tick()===false){stop();return}
   if(stopped||!visible()||!active())return;
   if(!valid()){stop();return}
   const ms=typeof delay==='function'?delay():delay;
   if(Number.isFinite(ms)&&ms>0)handle=schedule(()=>{handle=null;update()},ms);
  }
  const job={sync:update};jobs.add(job);update();return stop;
 }
 return {start,sync,visible};
}
const gsTickers=createGsTickers();
// The club calendar follows Sakhalin (+11). Wake for midnight, with a sparse
// hourly safety check in case the device clock changes while the app is open.
function gsNextClubDayCheck(now,key){
 const next=Date.parse(key+'T00:00:00+11:00')+86400000;
 return Math.max(100,Math.min(3600000,next-now));
}
