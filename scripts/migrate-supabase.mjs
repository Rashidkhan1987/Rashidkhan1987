// Run once with BOTH stores quiescent, before switching GSPORT_STORAGE.
// Never run on startup or replay after cutover (would restore user deletions).
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {blobStorage,probeMemory} from '../lib/memory.mjs';
import {createSupabaseStorage} from '../lib/supabase.mjs';

export async function migrate(source,target,head){
 const paths=(await source.listPaths('')).sort();
 if(!paths.length)throw Error('empty source');
 const versions=new Map();
 for(const path of paths){
  const meta=await head(path);
  const expiry=new Date(meta.expiresAt??NaN).getTime();
  if(!Number.isFinite(expiry)||!meta.etag||!path.endsWith('.json'))throw Error('unknown record or lifetime');
  if(expiry<=Date.now())continue;
  const row=await source.read(path);
  if(!row||row.etag!==meta.etag)throw Error('source changed');
  if(!await target.read(path))await target.importRecord(path,row.profile,new Date(expiry).toISOString());
  const copy=await target.read(path);
  if(!copy||!isDeepStrictEqual(copy.profile,row.profile)||Date.parse(copy.expiresAt)!==expiry)throw Error('target mismatch');
  versions.set(path,meta.etag);
 }
 if(!versions.size||!isDeepStrictEqual(paths,(await source.listPaths('')).sort())||
   !isDeepStrictEqual([...versions.keys()],(await target.listPaths('')).sort()))throw Error('inventory mismatch');
 for(const [path,etag] of versions)if((await head(path)).etag!==etag)throw Error('source changed');
 return versions.size;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.env.GSPORT_STORAGE==='supabase'||process.argv[2]!=='--writes-paused')throw Error('unsafe migration');
  const {head}=await import('@vercel/blob');
  const target=createSupabaseStorage();
  await probeMemory(target);
  console.log('Verified records',await migrate(blobStorage,target,head));
 }catch{console.error('Migration incomplete. Keep current provider and reconcile before switching.');process.exitCode=1}
}
