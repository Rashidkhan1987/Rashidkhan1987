import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {personalAction,personalPath} from '../lib/personal.mjs';
import {fitnessPath} from '../lib/fitness.mjs';
import {clubPath} from '../lib/club.mjs';
const token='new-tests',now=Date.parse('2026-12-19T10:00:00Z'),day='2026-12-19';
const code=id=>createHmac('sha256',token).update('club-member/v1:'+id).digest('hex').slice(0,16);
function setup(){const rows=new Map();let n=0;const db={read:async k=>structuredClone(rows.get(k)),write:async(k,profile,etag)=>{assert.equal(rows.get(k)?.etag,etag);rows.set(k,{profile:structuredClone(profile),etag:String(++n)})}};const m=id=>({id,until:now+86400000,manual:false,hyrox:[],recovery:[],marks:[]});rows.set(clubPath(token),{profile:{version:1,members:{[code(1)]:m(1),[code(2)]:m(2)},slots:[],notified:{}},etag:'initial'});return {db,rows,p:(id,action,b)=>personalAction(token,id,action,b,{db,now}),c:(id,action,b)=>communityAction(token,id,action,b,{db,now})}}
test('food questions are private, bounded and quota checked',async()=>{
 const {db,rows}=setup(),initial=structuredClone(rows);
 const ask=(id,b,quota=async()=>true)=>personalAction(token,id,'food_ask',b,{db,now,auth:'test',quota,fetcher:async(url,options)=>{
  assert.match(url,/ai-gateway/);
  const {messages}=JSON.parse(options.body);
  assert.equal(messages.length,2);
  assert.equal(messages[1].content,'Что на завтрак?');
  assert.match(messages[0].content,/без числовых/);
  return Response.json({choices:[{message:{content:'Овсянка'}}]});
 }});
 const body={confirm:true,question:'Что на завтрак?',adult:true};
 await assert.rejects(ask(3,body),{status:403});
 await assert.rejects(ask(1,{...body,confirm:false}),{status:400});
 await assert.rejects(ask(1,{...body,question:'x'.repeat(801)}),{status:400});
 await assert.rejects(ask(1,body,async()=>false),{status:429});
 assert.deepEqual(await ask(1,body),{reply:'Овсянка'});
 const metrics=[...rows].filter(([k])=>k.startsWith('ai-usage/'));
 assert.equal(metrics.length,1);assert.doesNotMatch(JSON.stringify(metrics),/Овсянка|Что на завтрак/);
 assert.deepEqual(new Map([...rows].filter(([k])=>!k.startsWith('ai-usage/'))),initial);
});
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('inline answer stays on nutrition screen and clears locally',async()=>{
 const src=readFileSync('public/app/personal.js','utf8');
 const el=(tag,text)=>({tag,textContent:text,style:{},setAttribute(){},focus(){},append(...nodes){this.nodes=nodes},addEventListener(k,cb){this[k]=cb}});
 const root=el('section');
 vm.runInNewContext(src.slice(src.indexOf('function nutritionQuestion'),src.indexOf('\n}',src.indexOf('function nutritionQuestion'))+2)+';nutritionQuestion(root)',{
 root,el,submitButton:()=>el('button'),jbutton:(text,click)=>({click}),tg:{initData:'signed'},appFetch:async(url,o)=>{
 assert.equal(url,'/api/personal');assert.equal(JSON.parse(o.body).question,'Белок?');
 return Response.json({reply:'Ответ здесь'});
 }});
 const [form]=root.nodes,[,input,,send,result,clear]=form.nodes;
 input.value='Белок?';await form.submit({preventDefault(){}});
 assert.equal(result.textContent,'Ответ здесь');assert.equal(send.disabled,false);
 clear.click();assert.equal(result.hidden,true);assert.equal(input.value,'');
});
