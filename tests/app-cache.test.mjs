import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {cacheAppAssets} from '../scripts/cache-app-assets.mjs';

test('build fingerprints only public assets, preserves order, resolves CSS and changes URL on asset edit',()=>{
 const dir=mkdtempSync(join(tmpdir(),'gsport-assets-'));
 try{
  cpSync(new URL('../public/app/',import.meta.url),join(dir,'app'),{recursive:true});
  const index=join(dir,'app/index.html'),original=readFileSync(index,'utf8'),assets=cacheAppAssets(dir),html=readFileSync(index,'utf8');
  assert.ok(assets.length>=30);assert.match(html,/https:\/\/telegram\.org\/js\/telegram-web-app\.js/);
  const regex=/\b(?:src|href)="(\/app\/[a-zA-Z0-9_/-]+\.(?:js|css|webp|svg|png|jpe?g))(?:\?[^"]*)?"/g;
  const refs=[...original.matchAll(regex)];assert.deepEqual([...html.matchAll(/\b(?:src|href)="(\/app-cache\/[^"]+)"/g)].map(m=>m[1]),refs.map(m=>assets.find(a=>a.url.startsWith('/app-cache/'+m[1].split('/').at(-1).replace(/\.[^.]+$/,'')+'.')&&a.url.endsWith(extname(m[1]))).url));
  for(const a of assets){const bytes=readFileSync(join(dir,a.url));assert.ok(a.url.includes(createHash('sha256').update(bytes).digest('hex').slice(0,20)));assert.equal(a.bytes,bytes.length)}
  const css=assets.find(x=>x.url.startsWith('/app-cache/program.'));
  assert.match(readFileSync(join(dir,css.url),'utf8'),/url\(\/app\/images\/strength\.webp\)/);
  const atlases=assets.filter(x=>/^\/app-cache\/motion-\d+\.[a-f0-9]+\.webp$/.test(x.url));
  assert.equal(atlases.length,30);
  const interaction=assets.find(x=>x.url.startsWith('/app-cache/interaction.'));
  const manifest=JSON.parse(readFileSync(join(dir,interaction.url),'utf8').match(/const gsMotionAssets=(\{[^;]+\});/)[1]);
  assert.equal(Object.keys(manifest).length,30);
  for(const url of Object.values(manifest)){assert.ok(atlases.some(x=>x.url===url));assert.ok(!html.includes(url))}
  const thumbs=assets.filter(x=>/^\/app-cache\/motion-small-\d+\.[a-f0-9]+\.webp$/.test(x.url));
  const thumbManifest=JSON.parse(readFileSync(join(dir,interaction.url),'utf8').match(/const gsMotionThumbs=(\{[^;]+\});/)[1]);
  assert.equal(thumbs.length,30);assert.deepEqual(Object.keys(thumbManifest),Object.keys(manifest));
  assert.ok(thumbs.reduce((sum,a)=>sum+a.bytes,0)<atlases.reduce((sum,a)=>sum+a.bytes,0)*.3);
  for(const url of Object.values(thumbManifest)){assert.ok(thumbs.some(x=>x.url===url));assert.ok(!html.includes(url))}
  assert.match(html,/<script defer src="https:\/\/telegram\.org\/js\/telegram-web-app\.js"><\/script>/);

  const prior=assets.find(x=>x.url.startsWith('/app-cache/app.'));
  writeFileSync(index,original);const js=join(dir,'app/app.js');writeFileSync(js,readFileSync(js,'utf8')+'\n// updated');
  const next=cacheAppAssets(dir),after=next.find(x=>x.url.startsWith('/app-cache/app.'));
  assert.notEqual(after.url,prior.url);
  assert.equal(next.find(x=>x.url.startsWith('/app-cache/interaction.')).url,interaction.url);
  assert.ok(next.some(x=>x.url===manifest[7]));
  writeFileSync(index,original);const plate=join(dir,'app/images/motion-7.webp');writeFileSync(plate,Buffer.concat([readFileSync(plate),Buffer.from([0])]));
  const changed=cacheAppAssets(dir),newInteraction=changed.find(x=>x.url.startsWith('/app-cache/interaction.'));
  const newManifest=JSON.parse(readFileSync(join(dir,newInteraction.url),'utf8').match(/const gsMotionAssets=(\{[^;]+\});/)[1]);assert.notEqual(newManifest[7],manifest[7]);assert.equal(newManifest[8],manifest[8]);assert.notEqual(newInteraction.url,interaction.url);
  
  const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
  assert.equal(config.headers.find(h=>h.source==='/app-cache/(.*)').headers[0].value,'public, max-age=31536000, immutable');
  assert.equal(config.headers.find(h=>h.source==='/app/(.*)').headers[0].value,'no-cache');
 }finally{rmSync(dir,{recursive:true,force:true})}
});
