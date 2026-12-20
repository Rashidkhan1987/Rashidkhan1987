// Bound request streams before parsing. Never return request contents in errors.
export class RequestBodyError extends Error{
 constructor(message,status=400){super(message);this.status=status}
}
export async function boundedBody(req,limit){
 const declared=req.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||!Number.isSafeInteger(Number(declared))))throw new RequestBodyError('Некорректный запрос.');
 if(declared!==null&&Number(declared)>limit)throw new RequestBodyError('Запрос слишком большой.',413);
 if(!req.body)throw new RequestBodyError('Пустой запрос.');
 const reader=req.body.getReader(),chunks=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){try{await reader.cancel()}catch{}throw new RequestBodyError('Запрос слишком большой.',413)}chunks.push(value)}
 }finally{reader.releaseLock()}
 return Buffer.concat(chunks,size);
}
export function parseJsonBody(bytes){
 let result;try{result=JSON.parse(bytes.toString('utf8'))}catch{throw new RequestBodyError('Некорректный JSON.')}
 if(!result||typeof result!=='object'||Array.isArray(result))throw new RequestBodyError('Некорректный запрос.');
 return result;
}
