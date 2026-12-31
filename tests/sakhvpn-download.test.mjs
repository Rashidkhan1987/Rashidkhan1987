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
 assert.ok(source.includes('if(!ios)downloadSakhVPN();'));
 const links=[];let opened,prevented=false;
 const add=(parent,tag,text,cls)=>{const node={tag,text,cls};if(tag==='a')links.push(node);return node};
 const start=source.indexOf(' function downloadSakhVPN()'),end=source.indexOf(' function installLinks(',start);
 assert.ok(start>=0&&end>start);
 const draw=runInNewContext(source.slice(start,end)+'\ndownloadSakhVPN;',{
  add,card:()=>({}),URL,location:{origin:'https://example.test'},tg:{openLink:url=>{opened=url}}
 });
 draw();
 assert.equal(links.length,1);
 assert.equal(links[0].href,'https://example.test'+path);
 assert.equal(links[0].download,'SakhVPN-0.1.0-beta.apk');
 links[0].onclick({preventDefault(){prevented=true}});
 assert.equal(opened,'https://example.test'+path);assert.equal(prevented,true);
});
