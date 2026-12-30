import {measureStorageRpc} from './performance.mjs';
// Server only. Never switch providers after a failed request.
export function selectStorage(blob,env=process.env){
 const driver=env.GSPORT_STORAGE||'blob';
 if(driver==='blob')return blob;
 if(driver!=='supabase')throw Error('unknown_storage');
 return createSupabaseStorage(env);
}
export function createSupabaseStorage(env=process.env,request=globalThis.fetch){
 const url=env.SUPABASE_URL?.replace(/\/$/,'');
 const key=env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!key)throw Error('supabase_config');
 const headers={'Content-Type':'application/json',apikey:key};
 if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;
 else if(!key.startsWith('sb_secret_'))throw Error('supabase_server_key_required');
 async function callRpc(name,args,timeout=7000){return measureStorageRpc(name==='gsport_read_many_v1',async()=>{
  const response=await request(url+'/rest/v1/rpc/'+name,{
   method:'POST',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout),
   body:JSON.stringify(args)
  });
  if(response.status===409)throw Error('precondition conflict');
  if(!response.ok)throw Error('storage_http_'+response.status);
  return response.json().catch(()=>{throw Error('storage_invalid_json')});
 })}
 async function rpc(op,path,args={}){
  const data=await callRpc('gsport_v1',{op,path,...args});
  if(op==='read' && data===null)return null;
  if(op==='list' ? !Array.isArray(data)||data.some(x=>typeof x!=='string'||!x.startsWith(path)) :
   op==='remove' ? data!==true : !data?.etag||op==='read'&&!Object.hasOwn(data,'profile'))throw Error('storage_invalid_response');
  return data;
 }
 const read=path=>rpc('read',path);
 async function readMany(paths){
  if(!Array.isArray(paths)||paths.length<1||paths.length>8||paths.some(p=>typeof p!=='string'||p.length<1||p.length>1024))throw Error('storage_invalid_paths');
  const data=await callRpc('gsport_read_many_v1',{paths},5000);
  if(!Array.isArray(data)||data.length!==paths.length||data.some(row=>row!==null&&(!row||typeof row!=='object'||Array.isArray(row)||typeof row.etag!=='string'||!row.etag||!Object.hasOwn(row,'profile'))))throw Error('storage_invalid_response');
  return data;
 }
 return {read,readMany,readConsistent:read,
  write:(path,doc,expected,days=90)=>rpc('write',path,{doc,expected:expected||null,days}),
  remove:(path,expected)=>rpc('remove',path,{expected:expected||null}),
  importRecord:(path,doc,deadline)=>rpc('import',path,{doc,deadline}),
  async listPaths(prefix){
   const paths=[];
   for(;;){
    const after_key=paths.at(-1)||'';
    const page=await rpc('list',prefix,{after_key});
    if(page.length&&page.at(-1)<=after_key)throw Error('storage_cursor');
    paths.push(...page);
    if(page.length<100)return paths;
   }
  }
 };
}

// Only for explicitly selected independent reads in one dashboard invocation.
// Never cache writes, consent rechecks, or data across HTTP requests. If the
// batch is unavailable (e.g. during rollout), preserve the old read behavior.
export async function readSnapshot(db,paths){
 try{
  const rows=await db.readMany(paths);
  const snapshot=new Map(paths.map((p,i)=>[p,rows[i]]));
  return {read:p=>snapshot.has(p)?Promise.resolve(snapshot.get(p)):db.read(p)};
 }catch{return db}
}
