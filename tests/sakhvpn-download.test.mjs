import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

test('SakhVPN beta download serves exact approved APK and opens from Telegram',()=>{
 const path='/downloads/SakhVPN-0.1.0-beta.apk';
 const apk=readFileSync(new URL('../public'+path,import.meta.url));
 assert.equal(apk.length,15448794);
 assert.equal(createHash('sha256').update(apk).digest('hex'),'9e25068f84bd971b63fda4f4b4707a20a8483d7176845756c9e2b3ffecbd06ff');
 const cfg=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 for(const route of cfg.headers)for(const h of route.headers)assert.deepEqual(Object.keys(h).sort(),['key','value']);
 const headers=Object.fromEntries(cfg.headers.find(h=>h.source===path).headers.map(h=>[h.key,h.value]));
 assert.equal(headers['Content-Type'],'application/vnd.android.package-archive');
 assert.match(headers['Content-Disposition'],/attachment; filename=SakhVPN-0\.1\.0-beta\.apk/);
 const newPath='/downloads/SakhVPN-0.1.1-beta.apk';
 const newApk=readFileSync(new URL('../public'+newPath,import.meta.url));
 // Exact staged Git blob, including the canonical Git blob header.
 assert.equal(createHash('sha1').update('blob '+newApk.length+'\0').update(newApk).digest('hex'),'417a4ca7958afc359670e3d8e784f2913805623e');
 assert.equal(newApk.length,15453470);
 assert.equal(createHash('sha256').update(newApk).digest('hex'),'c7fa5636469ff1cb6c03246a4ee4f3e523f5e1e5a1312240da3ee4d0995b13b3');
 const newHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===newPath).headers.map(h=>[h.key,h.value]));
 assert.equal(newHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.match(newHeaders['Content-Disposition'],/attachment; filename=SakhVPN-0\.1\.1-beta\.apk/);
 const logo=readFileSync(new URL('../public/app/sakhvpn-logo.png',import.meta.url));
 assert.equal(createHash('sha256').update(logo).digest('hex'),'8b3955667ad88d71e6657ed2c3fee24e60359e544695d8b7835e6bece22d91d5');
 const source=readFileSync(new URL('../public/app/gforce.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../public/app/wireguard.html',import.meta.url),'utf8');
 assert.ok(html.includes('href="'+path+'"'));
 assert.ok(html.includes('href="'+newPath+'"'));
 assert.ok(source.includes('downloadClients();'));
 const css=readFileSync(new URL('../public/app/gforce.css',import.meta.url),'utf8');
 assert.match(css,/\.gf-store-grid\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 const start=source.indexOf(' function downloadClients()'),end=source.indexOf(' async function send(',start);
 assert.ok(start>=0&&end>start);
 for(const ios of [false,true]){
  const links=[];let opened,prevented=false;
  const add=(parent,tag,text,cls)=>{const node={parent,tag,text,cls,classList:{add(){}}};if(tag==='a')links.push(node);else if(parent?.tag==='a'&&tag==='strong')parent.title=text;else if(parent?.tag==='a'&&tag==='img')parent.icon=node;return node};
  const draw=runInNewContext(source.slice(start,end)+'\ndownloadClients;',{
   add,card:()=>({classList:{add(){}}}),ios,URL,location:{origin:'https://example.test'},tg:{openLink:url=>{opened=url}}
  });
  draw();
  assert.equal(links.length,ios?2:4);
  if(!ios){
   assert.equal(links[0].href,'https://example.test'+newPath);
   assert.equal(links[0].download,'SakhVPN-0.1.1-beta.apk');
   assert.equal(links[0].icon.src,'/app/sakhvpn-logo.png');
   assert.equal(links[0].icon.alt,'');
   assert.equal(links[1].href,'https://example.test'+path);
   assert.equal(links[1].download,'SakhVPN-0.1.0-beta.apk');
  }
  const google=links.find(a=>a.title==='Google Play'),apple=links.find(a=>a.title==='App Store');
  assert.equal(google.href,'https://play.google.com/store/apps/details?id=com.wireguard.android');
  assert.equal(apple.href,'https://apps.apple.com/app/wireguard/id1441195209');
  assert.equal(google.parent,apple.parent);
  assert.equal(google.parent.cls,'gf-store-grid');
  for(const a of links){
   prevented=false;a.onclick({preventDefault(){prevented=true}});
   assert.equal(opened,a.href);assert.equal(prevented,true);
  }
 }
});
