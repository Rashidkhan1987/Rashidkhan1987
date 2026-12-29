// Fingerprint public, static Mini App assets at build time. Never cache API
// responses, HTML, or private client photos with this policy.
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,basename,extname} from 'node:path';
import {fileURLToPath} from 'node:url';

export function cacheAppAssets(publicDir){
 const root=resolve(publicDir),entry=resolve(root,'app/index.html'),outDir=resolve(root,'app-cache');
 const html=readFileSync(entry,'utf8'),assets=new Map();
 mkdirSync(outDir,{recursive:true});
 const result=html.replace(/\b(src|href)="(\/app\/[a-zA-Z0-9_/-]+\.(?:js|css|webp|svg|png|jpe?g))(?:\?[^"]*)?"/g,(match,attr,url)=>{
  if(!assets.has(url)){
   let bytes=readFileSync(resolve(root,url.slice(1)));
   if(url.endsWith('.css')){
    // CSS moves out of /app: preserve relative image references.
    bytes=Buffer.from(bytes.toString('utf8').replace(/url\((['"]?)(images\/[a-zA-Z0-9_.-]+)\1\)/g,(_,q,p)=>'url('+q+'/app/'+p+q+')'));
   }
   const ext=extname(url),name=basename(url,ext),hash=createHash('sha256').update(bytes).digest('hex').slice(0,20),file=name+'.'+hash+ext;
   writeFileSync(resolve(outDir,file),bytes);assets.set(url,{url:'/app-cache/'+file,bytes:bytes.length});
  }
  return attr+'="'+assets.get(url).url+'"';
 });
 if(!assets.size)throw Error('No public Mini App assets found');
 writeFileSync(entry,result);return [...assets.values()];
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const items=cacheAppAssets(fileURLToPath(new URL('../public/',import.meta.url)));
 console.log('Mini App static assets fingerprinted: '+items.length+' files, '+items.reduce((n,a)=>n+a.bytes,0)+' bytes');
}
