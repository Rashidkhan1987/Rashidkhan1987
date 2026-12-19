import {test} from 'node:test';
import assert from 'node:assert/strict';
import {profilePath,memoryCommand,parseField,handleMemory,safeProfile,rememberTopic,probeMemory} from '../lib/memory.mjs';
const memory=new Map();let counter=0;
const db={async read(k){return memory.get(k)||null},async write(k,v,etag){if(memory.has(k)&&memory.get(k).etag!==etag)throw Error('conflict');const r={profile:structuredClone(v),etag:String(++counter)};memory.set(k,r);return r},async remove(k,etag){if(memory.get(k)?.etag!==etag)throw Error('conflict');memory.delete(k)}};
test('isolated clients and chats',()=>{const k=profilePath('test',1,5);assert.notEqual(k,profilePath('test',1,6));assert.notEqual(k,profilePath('test',2,5));assert.equal(profilePath('test',1,undefined),null)});
test('explicit consent, safe profile, deletion',async()=>{const k=profilePath('test',100,1);assert.match(await handleMemory({name:'remember',arg:'цель масса'},k,db),/выключена/);assert.equal(await db.read(k),null);await handleMemory({name:'memory_on'},k,db);await handleMemory({name:'remember',arg:'цель масса'},k,db);assert.equal(safeProfile((await db.read(k)).profile).attrs.goal,'набор мышечной массы');assert.match(await handleMemory({name:'remember',arg:'диагноз тест'},k,db),/Не могу/);await rememberTopic(k,await db.read(k),'У меня вопрос про креатин',db);assert.deepEqual(safeProfile((await db.read(k)).profile).topics,['креатин']);await handleMemory({name:'forget'},k,db);assert.equal(await db.read(k),null)});
test('command routing and validation',()=>{assert.equal(memoryCommand('/memory@OtherBot','FitBot'),null);assert.deepEqual(memoryCommand('/remember@FitBot опыт новичок','FitBot'),{name:'remember',arg:'опыт новичок'});assert.equal(parseField('тренировки 999'),null);assert.equal(parseField('цель масса телефон 123'),null)});
test('probe creates and deletes',async()=>{const before=memory.size;await probeMemory(db);assert.equal(memory.size,before)});

test('natural training frequency is saved only in consented profile',async()=>{
 const k=profilePath('test',100,77);
 await rememberTopic(k,null,'Хочу тренироваться три раза в неделю',db);assert.equal(await db.read(k),null);
 await handleMemory({name:'memory_on'},k,db);
 await rememberTopic(k,await db.read(k),'Хочу тренироваться три раза в неделю',db);
 assert.equal(safeProfile((await db.read(k)).profile).attrs.frequency,'3 в неделю');
 await rememberTopic(k,await db.read(k),'Можно 5 раз в неделю?',db);
 assert.equal(safeProfile((await db.read(k)).profile).attrs.frequency,'3 в неделю');
 await handleMemory({name:'forget'},k,db);
});
