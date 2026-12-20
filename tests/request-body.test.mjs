import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boundedBody,parseJsonBody} from '../lib/request-body.mjs';
import mini from '../api/miniapp.js';
import personal from '../api/personal.js';
import social from '../api/social.js';
import stories from '../api/stories.js';
const req=(body,headers={})=>new Request('https://test.invalid/api',{method:'POST',body,headers,...(body instanceof ReadableStream?{duplex:'half'}:{})});
test('body reader enforces byte caps even without Content-Length, and cancels the stream',async()=>{
 let canceled=false;
 const stream=new ReadableStream({pull(c){c.enqueue(new Uint8Array(6))},cancel(){canceled=true}});
 await assert.rejects(boundedBody(req(stream),10),{status:413});assert.equal(canceled,true);
 await assert.rejects(boundedBody(req('x',{'content-length':'500'}),10),{status:413});
 assert.deepEqual(parseJsonBody(await boundedBody(req('{"x":"я"}'),20)),{x:'я'});
});
test('JSON parser rejects malformed, empty, null, array and scalar payloads',()=>{
 for(const x of ['', 'null','[]','123','{','"a"'])assert.throws(()=>parseJsonBody(Buffer.from(x)),{status:400});
});
test('Mini App endpoints return client errors for malformed or oversized requests, still reject unsigned actions',async()=>{
 const old=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';
 try{for(const handler of [mini,personal,social,stories]){
  assert.equal((await handler.fetch(req('null'))).status,400);
  assert.equal((await handler.fetch(req('{"bad":'))).status,400);
  assert.equal((await handler.fetch(req('x',{'content-length':'5000000'}))).status,413);
  assert.equal((await handler.fetch(req('{"action":"delete","id":1}'))).status,401);
 }}finally{if(old===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=old}
});
