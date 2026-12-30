import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/app/interaction.js',import.meta.url),'utf8');
function fixture(){
 const calls=[],listeners={},ctx=vm.createContext({document:{hidden:false,addEventListener:(k,f)=>listeners[k]=f},window:{},Date,console});
 vm.runInContext(source,ctx);
 let now=1000,visible=true,reduced=false,available=true,version=true;
 const app={isVersionAtLeast:()=>version,HapticFeedback:{selectionChanged:()=>calls.push('selection'),impactOccurred:v=>calls.push(v),notificationOccurred:v=>calls.push(v)}};
 const ui=ctx.createGsUI({telegram:()=>available?app:null,clock:()=>now,reduced:()=>reduced,visible:()=>visible});
 return {ui,calls,listeners,tick:n=>now+=n,hide:()=>visible=false,reduce:()=>reduced=true,disable:()=>available=false,old:()=>version=false};
}
test('Telegram feedback throttles fast taps, distinguishes selection and confirmed success, and safely skips unsupported clients',()=>{
 const f=fixture();assert.equal(f.ui.feedback('selection'),true);assert.equal(f.ui.feedback('light'),false);
 f.tick(101);assert.equal(f.ui.feedback('light'),true);f.tick(101);assert.equal(f.ui.feedback('success'),true);
 assert.deepEqual(f.calls,['selection','light','success']);f.tick(101);f.old();assert.equal(f.ui.feedback('success'),false);
 const g=fixture();g.disable();assert.equal(g.ui.feedback(),false);const h=fixture();h.hide();assert.equal(h.ui.feedback(),false);
});
test('only trusted enabled taps receive feedback; exercise marks handle their own post-validation feedback',()=>{
 const f=fixture();
 const event=(extra={},flags={})=>{
  const node={disabled:!!flags.disabled,closest:q=>q==='button,summary,[role="button"]'?node:q==='.shell,dialog'?node:flags.ariaDisabled?node:null,matches:q=>q.startsWith('.set-mark')?!!flags.mark:!!flags.selection};
  return {isTrusted:true,defaultPrevented:false,detail:1,target:node,...extra};
 };
 f.ui.onClick(event({isTrusted:false}));f.ui.onClick(event({detail:0}));f.ui.onClick(event({}, {disabled:true}));f.ui.onClick(event({}, {ariaDisabled:true}));f.ui.onClick(event({}, {mark:true}));
 assert.deepEqual(f.calls,[]);
 f.ui.onClick(event({}, {selection:true}));f.tick(101);f.ui.onClick(event());assert.deepEqual(f.calls,['selection','light']);
});
test('internal transition is short, only runs for a navigation change, cancels previous animation, respects reduced motion',()=>{
 const f=fixture(),frames=[];let cancelled=0;
 const node={animate:(values,opts)=>{frames.push({values,opts});return {cancel:()=>cancelled++}}};
 assert.equal(f.ui.enter(node,'clients'),true);assert.equal(f.ui.enter(node,'clients'),false);
 assert.equal(f.ui.enter(node,'finance'),true);assert.equal(cancelled,1);assert.equal(frames.length,2);
 assert.equal(frames[0].opts.duration,150);assert.deepEqual(Object.keys(frames[0].values[0]),['opacity']);
 f.reduce();assert.equal(f.ui.enter(node,'programs'),false);assert.equal(cancelled,2);assert.equal(frames.length,2);
 assert.equal(f.ui.imageUrl(7),'/app/images/motion-7.webp');
});

test('running decoration pauses offscreen and while webview is hidden; returning resumes without animation loop',()=>{
 const docEvents={},winEvents={},attrs=new Set();let deliver;
 const target={toggleAttribute:(name,enabled)=>enabled?attrs.add(name):attrs.delete(name)};
 const doc={hidden:false,addEventListener:(k,f)=>docEvents[k]=f};
 const win={addEventListener:(k,f)=>winEvents[k]=f,IntersectionObserver:class{constructor(fn){deliver=fn}observe(t){assert.equal(t,target)}}};
 const ctx=vm.createContext({document:{addEventListener(){}},window:{},Date,console});
 vm.runInContext(source,ctx);ctx.watchVisibleMotion(target,doc,win);
 const paused=()=>attrs.has('data-motion-paused');
 assert.equal(paused(),true);deliver([{target,isIntersecting:true}]);assert.equal(paused(),false);
 deliver([{target,isIntersecting:false}]);assert.equal(paused(),true);
 doc.hidden=true;deliver([{target,isIntersecting:true}]);assert.equal(paused(),true);
 doc.hidden=false;docEvents.visibilitychange();assert.equal(paused(),false);
 winEvents.pagehide();assert.equal(paused(),true);winEvents.pageshow();assert.equal(paused(),false);
});

test('visible ticker cancels all scheduled work on hide, resumes from wall time and stops permanently after expiry or invalidation',()=>{
 const ctx=vm.createContext({document:{addEventListener(){}},window:{},Date,console});vm.runInContext(source,ctx);
 const events={},page={},timers=new Map(),doc={hidden:false,addEventListener:(k,f)=>events[k]=f},win={addEventListener:(k,f)=>page[k]=f};
 let serial=0,now=0,active=true,valid=true,paint=[];
 const tickers=ctx.createGsTickers({doc,win,schedule:(fn,ms)=>{timers.set(++serial,{fn,ms});return serial},cancel:id=>timers.delete(id)});
 const stop=tickers.start({active:()=>active,valid:()=>valid,tick:()=>{paint.push(now);return now<10000},delay:1000});
 assert.deepEqual(paint,[0]);assert.equal(timers.size,1);
 now=2000;doc.hidden=true;events.visibilitychange();assert.equal(timers.size,0);assert.deepEqual(paint,[0]);
 now=5000;doc.hidden=false;events.visibilitychange();assert.deepEqual(paint,[0,5000]);assert.equal(timers.size,1);
 active=false;tickers.sync();assert.equal(timers.size,0);active=true;tickers.sync();assert.equal(timers.size,1);
 page.pagehide();assert.equal(timers.size,0);now=12000;page.pageshow();assert.equal(paint.at(-1),12000);assert.equal(timers.size,0);
 tickers.sync();assert.equal(paint.at(-1),12000);assert.equal(timers.size,0);stop();
 const other=tickers.start({tick:()=>paint.push(20),delay:1000,valid:()=>valid});assert.equal(timers.size,1);valid=false;tickers.sync();assert.equal(timers.size,0);other();
});

test('day countdown wakes at Sakhalin midnight, including new year, or once an hour at most',()=>{
 const ctx=vm.createContext({document:{addEventListener(){}},window:{},Date});vm.runInContext(source,ctx);
 const at=Date.parse('2026-12-31T12:59:45Z');assert.equal(ctx.gsNextClubDayCheck(at,'2026-12-31'),15000);
 assert.equal(ctx.gsNextClubDayCheck(Date.parse('2026-12-31T13:00:00Z'),'2027-01-01'),3600000);
 assert.equal(ctx.gsNextClubDayCheck(Date.parse('2026-12-31T04:00:00Z'),'2026-12-31'),3600000);
});
