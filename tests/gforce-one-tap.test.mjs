import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/app/gforce.js',import.meta.url),'utf8');
const begin=source.indexOf(' function primaryConnect('),end=source.indexOf(' function client(',begin);
const now=1798800000000,expiry=now+300000;
const devices=(count,bundleSlot=-1)=>[0,1,2].map(slot=>({slot,configured:slot<count,bundle:slot===bundleSlot,region:slot===1?'jp':'nl',ticket:'account.'+slot+'.epoch.'+expiry+'.sig'}));
const view=(d,extra={})=>({online:true,allowed:true,now,regions:[{region:'jp',online:true},{region:'nl',online:true}],mine:{granted:true,devices:d},...extra});
function draw(v,android=true){
 const buttons=[],folders=[],calls=[],copy=[];
 const create=()=>({classList:{add(){}},parentElement:{open:false}});
 const render=runInNewContext(source.slice(begin,end)+'\nprimaryConnect;',{
  android,Date:{now:()=>now},places:{jp:['🇯🇵','Япония'],nl:['🇳🇱','Нидерланды']},
  card:create,add:(parent,tag,value)=>{copy.push(value);return create()},
  fold:(label,parent)=>{const f=create();folders.push({label,f});return f},
  button:(parent,label,fn,cls)=>{buttons.push({label,fn,cls});return create()},
  launchBundle:(...args)=>calls.push(['claim',...args]),launchSakhVPN:(...args)=>calls.push(['open',...args]),
  country:r=>r,window:{confirm:()=>true},send:(...args)=>calls.push(['send',...args])
 });
 const visible=render(v);
 return {visible,buttons,folders,calls,copy,main:buttons.find(b=>b.cls==='gf-primary')};
}
test('client with two legacy country profiles can link both countries using the remaining slot with one prominent action',()=>{
 const rows=devices(2),r=draw(view(rows));
 assert.equal(r.visible,true);
 assert.equal(r.buttons.filter(b=>b.cls==='gf-primary').length,1);
 assert.equal(r.main.label,'Подключить VPN');
 r.main.fn();
 assert.deepEqual(r.calls,[['claim',rows[2].ticket,expiry,false]]);
 assert.equal(r.folders.length,0);
 assert.ok(r.copy.some(t=>t?.includes('Япония')));
 assert.ok(r.copy.some(t=>t?.includes('Нидерланды')));
});
test('already linked account opens SakhVPN without issuing/replacing a key; explicitly selected restore is scoped',()=>{
 const rows=devices(2,0),r=draw(view(rows));
 assert.equal(r.main.label,'Открыть SakhVPN');
 r.main.fn();assert.deepEqual(r.calls,[['open','open']]);
 r.buttons.find(b=>b.label==='Восстановить подключение').fn();
 assert.deepEqual(r.calls[1],['claim',rows[0].ticket,expiry,true]);
 r.buttons.find(b=>b.label==='Добавить новый телефон').fn();
 assert.deepEqual(r.calls[2],['claim',rows[2].ticket,expiry,false]);
});
test('full slots are never overwritten automatically; explicit chosen device required',()=>{
 const rows=devices(3),r=draw(view(rows));
 r.main.fn();assert.deepEqual(r.calls,[]);
 assert.equal(r.folders[0].f.parentElement.open,true);
 r.buttons.find(b=>b.label==='Заменить профиль 2 на SakhVPN').fn();
 assert.deepEqual(r.calls,[['claim',rows[1].ticket,expiry,true]]);
});
test('linked SakhVPN with full slots opens directly, offers direct recovery and only changes explicitly selected profiles',()=>{
 const rows=devices(3,1),r=draw(view(rows));
 r.main.fn();assert.deepEqual(r.calls,[['open','open']]);
 r.buttons.find(b=>b.label==='Добавить новый телефон').fn();
 assert.equal(r.folders[0].f.parentElement.open,true);
 assert.equal(r.calls.length,1);
 assert.equal(r.folders[0].label,'Управление профилями · 3/3');
 r.buttons.find(b=>b.label==='Восстановить подключение').fn();
 assert.deepEqual(r.calls[1],['claim',rows[1].ticket,expiry,true]);
 r.buttons.find(b=>b.label==='Заменить профиль 1 на SakhVPN').fn();
 assert.deepEqual(r.calls[2],['claim',rows[0].ticket,expiry,true]);
 r.buttons.find(b=>b.label==='Отключить профиль 3').fn();
 assert.equal(r.calls[3][0],'send');assert.equal(r.calls[3][1],'remove_device');assert.equal(r.calls[3][2].slot,2);
 const admin=draw(view(rows,{admin:true,myVPN:{granted:true,devices:rows,rev:'owner-rev'}}));
 admin.buttons.find(b=>b.label==='Отключить профиль 3').fn();
 assert.equal(admin.calls[0][1],'owner_remove');assert.equal(admin.calls[0][2].rev,'owner-rev');
});
test('first trial and owner use an existing signed grant, while revoked or expired clients are never offered a claim',()=>{
 const trial=draw(view([], {mine:null,firstTicket:'first.opaque',firstExpires:expiry}));
 trial.main.fn();assert.deepEqual(trial.calls,[['claim','first.opaque',expiry]]);
 const admin=draw(view([], {admin:true,allowed:false,myVPN:null,ownerFirstTicket:'first.owner',ownerFirstExpires:expiry}));
 admin.main.fn();assert.deepEqual(admin.calls,[['claim','first.owner',expiry]]);
 for(const v of [view(devices(0),{removed:true}),view(devices(0),{allowed:false}),view(devices(0),{mine:{granted:false,devices:devices(0)}}),view(devices(0),{online:false})])assert.equal(draw(v).visible,false);
 assert.equal(draw(view(devices(0)),false).visible,false);
 const linkedOffline=draw(view(devices(1,0),{online:false}));linkedOffline.main.fn();assert.deepEqual(linkedOffline.calls,[['open','open']]);
});
test('launch validates expiry and requires confirmation only for replacing an existing key',()=>{
 const start=source.indexOf(' function launchBundle('),end=source.indexOf(' // Main Android onboarding.',start);
 const calls=[],note={};let confirmed=false,asked=0;
 const launch=runInNewContext(source.slice(start,end)+'\nlaunchBundle;',{
  Date:{now:()=>now},note,window:{confirm:()=>{asked++;return confirmed;}},launchSakhVPN:ticket=>calls.push(ticket)
 });
 launch('old',now-1,false);assert.deepEqual(calls,[]);assert.match(note.textContent,/устарела/);
 launch('free',expiry,false);assert.deepEqual(calls,['free']);assert.equal(asked,0);
 launch('replace',expiry,true);assert.deepEqual(calls,['free']);assert.equal(asked,1);
 confirmed=true;launch('replace',expiry,true);assert.deepEqual(calls,['free','replace']);
 assert.match(source,/primaryConnect\(v\);\s*downloadClients\(\);/);
});
test('opening an already linked app never includes an enrollment token; invalid link cannot launch',()=>{
 const script=readFileSync(new URL('../public/app/sakhvpn-connect.js',import.meta.url),'utf8');
 function handoff(hash){
  const link={hidden:true},note={},warning={hidden:false};let cleared;
  runInNewContext(script,{location:{hash,pathname:'/app/sakhvpn-connect.html'},history:{replaceState:(...a)=>{cleared=a[2]}},document:{getElementById:id=>id==='open-sakhvpn'?link:id==='connect-note'?note:warning},encodeURIComponent});
  return {link,note,warning,cleared};
 }
 const open=handoff('#open');
 assert.equal(open.cleared,'/app/sakhvpn-connect.html');
 assert.equal(open.link.href,'intent://connect#Intent;scheme=sakhvpn;package=com.gsport.sakhvpn;end');
 assert.equal(open.warning.hidden,true);
 assert.equal(handoff('#junk').link.hidden,true);
});

test('Android update links and download headers use the new APK, retaining the previous version',()=>{
 assert.match(source,/const filename='SakhVPN-0\.1\.11\.apk'/);
 assert.match(source,/const previous='SakhVPN-0\.1\.10\.apk'/);
 for(const page of ['wireguard.html','sakhvpn-connect.html']){
  assert.match(readFileSync(new URL('../public/app/'+page,import.meta.url),'utf8'),/\/downloads\/SakhVPN-0\.1\.11\.apk/);
 }
 const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 const headers=config.headers.find(h=>h.source==='/downloads/SakhVPN-0.1.11.apk').headers;
 assert.equal(headers.find(h=>h.key==='Content-Type').value,'application/vnd.android.package-archive');
 assert.equal(headers.find(h=>h.key==='Content-Disposition').value,'attachment; filename=SakhVPN-0.1.11.apk');
});
