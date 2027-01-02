import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

// Extract the signing certificate from the verified APK Signing Block.
function signerFingerprint(apk){
 const end=apk.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
 assert.ok(end>=0,'ZIP central directory missing');
 const central=apk.readUInt32LE(end+16);
 assert.equal(apk.subarray(central-16,central).toString('ascii'),'APK Sig Block 42');
 const size=Number(apk.readBigUInt64LE(central-24));
 const start=central-size-8;
 const lp=(buf,offset=0)=>{const len=buf.readUInt32LE(offset);return [buf.subarray(offset+4,offset+4+len),offset+4+len]};
 for(let i=start+8;i<central-24;){
  const len=Number(apk.readBigUInt64LE(i));const id=apk.readUInt32LE(i+8);
  if(id===0x7109871a||id===0xf05368c0){
   const [signers]=lp(apk.subarray(i+12,i+8+len));const [signer]=lp(signers);const [signed]=lp(signer);
   const [,certOffset]=lp(signed);const [certs]=lp(signed,certOffset);const [cert]=lp(certs);
   return createHash('sha256').update(cert).digest('hex');
  }
  assert.ok(len>=4);i+=8+len;
 }
 throw Error('APK v2/v3 signature not found');
}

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
 const stablePath='/downloads/SakhVPN-0.1.2.apk';
 const stableApk=readFileSync(new URL('../public'+stablePath,import.meta.url));
 assert.equal(stableApk.length,15000234);
 assert.equal(signerFingerprint(stableApk),'133951a363f263d94019795c93ad37b8749a1d5c1e1ee95e3baa257fd0326075');
 assert.equal(createHash('sha256').update(stableApk).digest('hex'),'461550964455765ea7b7dd7c414b56b7cd7d005a29738769620efe015244760b');
 const stableHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===stablePath).headers.map(h=>[h.key,h.value]));
 assert.equal(stableHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.match(stableHeaders['Content-Disposition'],/attachment; filename=SakhVPN-0\.1\.2\.apk/);
 const qrPath='/downloads/SakhVPN-0.1.3.apk';
 const qrApk=readFileSync(new URL('../public'+qrPath,import.meta.url));
 assert.equal(qrApk.length,17631243);
 assert.equal(signerFingerprint(qrApk),signerFingerprint(stableApk));
 assert.equal(createHash('sha256').update(qrApk).digest('hex'),'fac02aea998d58fd950bfd2535fa3f0dcb8702ada511eed71cbbd0853731db88');
 const qrHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===qrPath).headers.map(h=>[h.key,h.value]));
 assert.equal(qrHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.equal(qrHeaders['Content-Disposition'],'attachment; filename=SakhVPN-0.1.3.apk');
 const tcpPath='/downloads/SakhVPN-0.1.4.apk';
 const tcpApk=readFileSync(new URL('../public'+tcpPath,import.meta.url));
 assert.equal(tcpApk.length,17647627);
 assert.equal(signerFingerprint(tcpApk),signerFingerprint(stableApk));
 assert.equal(createHash('sha256').update(tcpApk).digest('hex'),'fd9292744f2f13e8ca4321d0e4d2a468211536343bf295c00ceb9fc12896c9a7');
 const tcpHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===tcpPath).headers.map(h=>[h.key,h.value]));
 assert.equal(tcpHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.equal(tcpHeaders['Content-Disposition'],'attachment; filename=SakhVPN-0.1.4.apk');
 const regionPath='/downloads/SakhVPN-0.1.5.apk';
 const regionApk=readFileSync(new URL('../public'+regionPath,import.meta.url));
 assert.equal(createHash('sha1').update('blob '+regionApk.length+'\0').update(regionApk).digest('hex'),'3d66af6174110b1d2d9a0754d8d9b0739161db3c');
 assert.equal(signerFingerprint(regionApk),signerFingerprint(stableApk));
 const regionHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===regionPath).headers.map(h=>[h.key,h.value]));
 assert.equal(regionHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.equal(regionHeaders['Content-Disposition'],'attachment; filename=SakhVPN-0.1.5.apk');
 const fastPath='/downloads/SakhVPN-0.1.6.apk';
 const fastApk=readFileSync(new URL('../public'+fastPath,import.meta.url));
 assert.equal(createHash('sha1').update('blob '+fastApk.length+'\0').update(fastApk).digest('hex'),'d0cf6b0c3997c4449545792f69dd61fac5820b9b');
 assert.equal(signerFingerprint(fastApk),signerFingerprint(stableApk));
 const fastHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===fastPath).headers.map(h=>[h.key,h.value]));
 assert.equal(fastHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.equal(fastHeaders['Content-Disposition'],'attachment; filename=SakhVPN-0.1.6.apk');
 const bundlePath='/downloads/SakhVPN-0.1.7.apk';
 const bundleApk=readFileSync(new URL('../public'+bundlePath,import.meta.url));
 assert.equal(createHash('sha1').update('blob '+bundleApk.length+'\0').update(bundleApk).digest('hex'),'bb40720a8f755f326bc103f5e336eb8fbf402781');
 assert.equal(signerFingerprint(bundleApk),signerFingerprint(stableApk));
 const bundleHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===bundlePath).headers.map(h=>[h.key,h.value]));
 assert.equal(bundleHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.equal(bundleHeaders['Content-Disposition'],'attachment; filename=SakhVPN-0.1.7.apk');
 const retryPath='/downloads/SakhVPN-0.1.8.apk';
 const retryApk=readFileSync(new URL('../public'+retryPath,import.meta.url));
 assert.equal(createHash('sha1').update('blob '+retryApk.length+'\0').update(retryApk).digest('hex'),'163e2c41ea9d0cb805f6a26667e44cc994bb29df');
 assert.equal(signerFingerprint(retryApk),signerFingerprint(stableApk));
 const retryHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===retryPath).headers.map(h=>[h.key,h.value]));
 assert.equal(retryHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.equal(retryHeaders['Content-Disposition'],'attachment; filename=SakhVPN-0.1.8.apk');
 const networkPath='/downloads/SakhVPN-0.1.9.apk';
 const networkApk=readFileSync(new URL('../public'+networkPath,import.meta.url));
 assert.equal(createHash('sha1').update('blob '+networkApk.length+'\0').update(networkApk).digest('hex'),'3af2f1a8505714480939c66d9186a4f6482d98e2');
 assert.equal(signerFingerprint(networkApk),signerFingerprint(stableApk));
 const networkHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===networkPath).headers.map(h=>[h.key,h.value]));
 assert.equal(networkHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.equal(networkHeaders['Content-Disposition'],'attachment; filename=SakhVPN-0.1.9.apk');
 const recoveryPath='/downloads/SakhVPN-0.1.10.apk';
 const recoveryApk=readFileSync(new URL('../public'+recoveryPath,import.meta.url));
 assert.equal(recoveryApk.length,17647951);
 assert.equal(createHash('sha1').update('blob '+recoveryApk.length+'\0').update(recoveryApk).digest('hex'),'07917c87442b5822fc646aade3d66c8fe91bef72');
 assert.equal(signerFingerprint(recoveryApk),signerFingerprint(stableApk));
 const recoveryHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===recoveryPath).headers.map(h=>[h.key,h.value]));
 assert.equal(recoveryHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.equal(recoveryHeaders['Content-Disposition'],'attachment; filename=SakhVPN-0.1.10.apk');

 const latestPath='/downloads/SakhVPN-0.1.11.apk';
 const latestApk=readFileSync(new URL('../public'+latestPath,import.meta.url));
 assert.equal(latestApk.length,17647951);
 assert.equal(createHash('sha1').update('blob '+latestApk.length+'\0').update(latestApk).digest('hex'),'819c51abd557a93ba8f2489e97ef4bfe191849cf');
 assert.equal(signerFingerprint(latestApk),signerFingerprint(stableApk));
 const latestHeaders=Object.fromEntries(cfg.headers.find(h=>h.source===latestPath).headers.map(h=>[h.key,h.value]));
 assert.equal(latestHeaders['Content-Type'],'application/vnd.android.package-archive');
 assert.equal(latestHeaders['Content-Disposition'],'attachment; filename=SakhVPN-0.1.11.apk');

 assert.equal(readFileSync(new URL('../public/sakhvpn-connectivity.txt',import.meta.url),'utf8'),'SakhVPN\n');
 const logo=readFileSync(new URL('../public/app/sakhvpn-logo.png',import.meta.url));
 assert.equal(createHash('sha256').update(logo).digest('hex'),'8b3955667ad88d71e6657ed2c3fee24e60359e544695d8b7835e6bece22d91d5');
 const source=readFileSync(new URL('../public/app/gforce.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../public/app/wireguard.html',import.meta.url),'utf8');
 assert.ok(html.includes('href="'+path+'"'));
 assert.ok(html.includes('href="'+newPath+'"'));
 assert.ok(html.includes('href="'+stablePath+'"'));
 assert.ok(html.includes('href="'+qrPath+'"'));
 assert.ok(html.includes('href="'+tcpPath+'"'));
 assert.ok(html.includes('href="'+regionPath+'"'));
 assert.ok(html.includes('href="'+fastPath+'"'));
 assert.ok(html.includes('href="'+bundlePath+'"'));
 assert.ok(html.includes('href="'+retryPath+'"'));
 assert.ok(html.includes('href="'+networkPath+'"'));
 assert.ok(html.includes('href="'+recoveryPath+'"'));
 assert.ok(html.includes('href="'+latestPath+'"'));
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
   assert.equal(links[0].href,'https://example.test'+latestPath);
   assert.equal(links[0].download,'SakhVPN-0.1.11.apk');
   assert.equal(links[0].icon.src,'/app/sakhvpn-logo.png');
   assert.equal(links[0].icon.alt,'');
   assert.equal(links[1].href,'https://example.test'+recoveryPath);
   assert.equal(links[1].download,'SakhVPN-0.1.10.apk');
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
