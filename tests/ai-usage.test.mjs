import test from 'node:test';
import assert from 'node:assert/strict';
import {meteredGatewayFetch,meteredSdk,aiUsageReport} from '../lib/ai-usage.mjs';
import {coachAIUsage} from '../lib/coachapp.mjs';
const url='https://ai-gateway.vercel.sh/v1/chat/completions';
function store(){const rows=new Map();return {rows,async read(k){return structuredClone(rows.get(k)||null)},async write(k,profile,etag){if(rows.get(k)?.etag!==etag)throw Error('precondition conflict');rows.set(k,{profile:structuredClone(profile),etag:String((Number(etag)||0)+1)})}}}
test('AI usage aggregates actual calls, preserves response and excludes content',async()=>{
 const db=store(),context={token:'secret',db,kind:'weekly'},payload={usage:{prompt_tokens:100,completion_tokens:20},providerMetadata:{gateway:{cost:'0.0012'}},choices:[{message:{content:'private client'}}]};
 const fetcher=meteredGatewayFetch(async()=>Response.json(payload),context);
 const [a,b]=await Promise.all([fetcher(url),fetcher(url)]);assert.deepEqual(await a.json(),payload);assert.deepEqual(await b.json(),payload);
 await fetcher('https://api.telegram.org/file');
 const r=await aiUsageReport('secret','week',db);
 assert.equal(r.totals.requests,2);assert.equal(r.totals.inputTokens,200);assert.equal(r.totals.outputTokens,40);assert.equal(r.totals.costNanoUsd,2400000);assert.equal(r.totals.costReports,2);
 assert.doesNotMatch(JSON.stringify([...db.rows]),/private client|secret|choices/);
});
test('unknown cost and failed requests are distinct from zero and SDK usage is included',async()=>{
 const db=store(),ctx={token:'t',db,kind:'video'};
 await meteredSdk(async()=>({usage:{inputTokens:20,outputTokens:10},providerMetadata:{gateway:{cost:'0'}}}),ctx);
 await meteredGatewayFetch(async()=>Response.json({usage:{prompt_tokens:9,completion_tokens:8}}),ctx)(url);
 await assert.rejects(meteredGatewayFetch(async()=>{throw Error('network')},ctx)(url),/network/);
 const {totals:t,byDay}=await aiUsageReport('t','week',db);
 assert.equal(t.requests,3);assert.equal(t.failed,1);assert.equal(t.tokenReports,2);assert.equal(t.costReports,1);assert.equal(t.costNanoUsd,0);assert.equal(t.inputTokens,29);assert.equal(byDay.length,7);
});
test('storage unavailable does not break generation and owner authorization is enforced',async()=>{
 const db={async read(){throw Error('storage')}};const r=await meteredGatewayFetch(async()=>Response.json({ok:true}),{token:'t',db,kind:'weekly'})(url);
 assert.deepEqual(await r.json(),{ok:true});
 await assert.rejects(coachAIUsage('t',-1,'week',db),e=>e.status===403);
});

test('week distribution model calls are included in actual AI expense statistics',async()=>{
 const db=store(),context={token:'t',db,kind:'coach_week'};
 await meteredGatewayFetch(async()=>Response.json({usage:{prompt_tokens:20,completion_tokens:9},providerMetadata:{gateway:{cost:'0.0001'}}}),context)(url);
 const r=await aiUsageReport('t','month',db);
 assert.equal(r.totals.requests,1);assert.equal(r.totals.inputTokens,20);assert.equal(r.byKind[0].kind,'coach_week');assert.equal(r.byKind[0].label,'Распределение недели');
});
