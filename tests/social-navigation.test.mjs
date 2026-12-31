import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

const app=readFileSync(new URL('../public/app/app.js',import.meta.url),'utf8');
const social=readFileSync(new URL('../public/app/social.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/app/index.html',import.meta.url),'utf8');
function setup(){
 const nodes=new Map(),classes=new Set(),pending=[];
 const make=()=>({hidden:true,dataset:{},children:[],listeners:{},setAttribute(){},append(...child){this.children.push(...child)},replaceChildren(...child){this.children=child},addEventListener(name,fn){(this.listeners[name]??=[]).push(fn)},click(){for(const fn of this.listeners.click||[])fn({})}});
 for(const id of html.matchAll(/\bid="([^"]+)"/g))nodes.set(id[1],make());
 const back=nodes.get('social-back');
 assert.match(html,/<button id="social-back" type="button" data-tab="profile"/);
 back.dataset.tab='profile';
 const document={getElementById:id=>nodes.get(id),querySelectorAll:()=>[back],body:{classList:{add:(...k)=>k.forEach(x=>classes.add(x)),remove:(...k)=>k.forEach(x=>classes.delete(x)),toggle:(k,on)=>on?classes.add(k):classes.delete(k)}}};
 const ctx=createContext({document,$:id=>nodes.get(id),window:{scrollTo(){}},tab:'profile',data:{isOwner:true},renderHomeWorkout(){},console,Date,clearInterval,clearTimeout,setTimeout,URL,tg:{initData:'fixture'},
  appFetch:async()=>new Promise(resolve=>pending.push(resolve)),
  el:()=>make(),jbutton:()=>make()});
 const routing=app.slice(app.indexOf('function selectTab('),app.indexOf('function coach()'));
 const binding=app.split('\n').find(x=>x.startsWith("for(const b of document.querySelectorAll('[data-tab]'))"));
 assert.ok(binding);
 runInContext(routing+'\n'+social+'\n'+binding+'\nsocialProfile=()=>({joinForm:true});socialModeration=()=>({moderation:true});',ctx);
 const answer=(out={profile:null,banned:false,owner:true},status=200)=>{const next=pending.shift();assert.ok(next);next({ok:status===200,status,json:async()=>out})};
 const flush=()=>new Promise(r=>setImmediate(r));
 return {nodes,back,classes,pending,answer,flush,run:s=>runInContext(s,ctx)};
}

test('club back goes to profile without joining, and remains available after state loads',async()=>{
 const {nodes,back,classes,answer,flush,run}=setup();
 nodes.get('social-profile-link').click();
 assert.equal(run('tab'),'social');assert.equal(back.hidden,false);assert.equal(back.dataset.tab,'profile');
 answer();await flush();
 assert.equal(nodes.get('social-title').textContent,'Gsport Club');assert.equal(nodes.get('social-content').children[0].joinForm,true);
 back.click();
 assert.equal(run('tab'),'profile');assert.equal(nodes.get('profile').hidden,false);assert.equal(nodes.get('social').hidden,true);
 assert.equal(classes.has('soc-active'),false);assert.equal(nodes.get('social-content').children.length,0);
});

test('leaving during loading is instant and stale success or denial cannot reopen club',async()=>{
 const {nodes,back,classes,answer,flush,run}=setup();
 nodes.get('social-profile-link').click();back.click();answer();await flush();
 assert.equal(run('tab'),'profile');assert.equal(nodes.get('social-content').children.length,0);
 nodes.get('social-profile-link').click();back.click();answer({error:'late denial'},403);await flush();
 assert.equal(run('tab'),'profile');assert.equal(classes.has('soc-active'),false);
 assert.notEqual(nodes.get('social-status').textContent,'late denial');
});

test('home entry returns to home and route is applied even if optional view sync fails',async()=>{
 const {nodes,back,classes,answer,flush,run}=setup();
 run('selectTab("home");selectTab("social")');answer();await flush();
 assert.equal(back.dataset.tab,'home');run('selectTab("social")');assert.equal(back.dataset.tab,'home');
 run('globalThis.syncRestClocks=()=>{throw Error("optional ticker")}' );
 assert.throws(()=>back.click(),/optional ticker/);
 assert.equal(run('tab'),'home');assert.equal(nodes.get('home').hidden,false);assert.equal(nodes.get('social').hidden,true);assert.equal(classes.has('soc-active'),false);
});
