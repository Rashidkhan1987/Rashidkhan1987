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
 const source=readFileSync(new URL('../public/app/gforce.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../public/app/wireguard.html',import.meta.url),'utf8');
 assert.ok(html.includes('href="'+path+'"'));
 assert.ok(source.includes('downloadClients();'));
 const css=readFileSync(new URL('../public/app/gforce.css',import.meta.url),'utf8');
 assert.match(css,/\.gf-store-grid\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 const start=source.indexOf(' function downloadClients()'),end=source.indexOf(' async function send(',start);
 assert.ok(start>=0&&end>start);
 for(const ios of [false,true]){
  const links=[];let opened,prevented=false;
  const add=(parent,tag,text,cls)=>{const node={parent,tag,text,cls,classList:{add(){}}};if(tag==='a')links.push(node);else if(parent?.tag==='a'&&tag==='strong')parent.title=text;return node};
  const draw=runInNewContext(source.slice(start,end)+'\ndownloadClients;',{
   add,card:()=>({classList:{add(){}}}),ios,URL,location:{origin:'https://example.test'},tg:{openLink:url=>{opened=url}}
  });
  draw();
  assert.equal(links.length,ios?2:3);
  if(!ios){
   assert.equal(links[0].href,'https://example.test'+path);
   assert.equal(links[0].download,'SakhVPN-0.1.0-beta.apk');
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
