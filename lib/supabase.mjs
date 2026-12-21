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
 async function rpc(op,path,args={}){
  const response=await request(url+'/rest/v1/rpc/gsport_v1',{
   method:'POST',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000),
   body:JSON.stringify({op,path,...args})
  });
  if(response.status===409)throw Error('precondition conflict');
  if(!response.ok)throw Error('storage_http_'+response.status);
  const data=await response.json().catch(()=>{throw Error('storage_invalid_json')});
  if(op==='read' && data===null)return null;
  if(op==='list' ? !Array.isArray(data)||data.some(x=>typeof x!=='string'||!x.startsWith(path)) :
   op==='remove' ? data!==true : !data?.etag||op==='read'&&!Object.hasOwn(data,'profile'))throw Error('storage_invalid_response');
  return data;
 }
 const read=path=>rpc('read',path);
 return {read,readConsistent:read,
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
