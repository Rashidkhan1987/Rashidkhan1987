import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('local PDF embeds JPEG with valid offsets and no external resources',async()=>{
 const ctx=vm.createContext({Blob,TextEncoder,jpeg:Uint8Array.from([255,216,255,217])});
 vm.runInContext(readFileSync(new URL('../public/app/coach-report-pdf.js',import.meta.url),'utf8'),ctx);
 const blob=vm.runInContext('coachPdfBytes(jpeg,1240,1754)',ctx);assert.equal(blob.type,'application/pdf');
 const bytes=Buffer.from(await blob.arrayBuffer()),s=bytes.toString('latin1');
 assert.ok(s.startsWith('%PDF-1.4'));const xref=Number(s.match(/startxref\n(\d+)/)[1]);
 assert.equal(s.slice(xref,xref+4),'xref');
 const offsets=s.slice(xref).split('\n').slice(3,8);
 offsets.forEach((x,i)=>assert.equal(s.slice(Number(x.slice(0,10)),Number(x.slice(0,10))+7),String(i+1)+' 0 obj'));
 assert.ok(s.includes('/DCTDecode'));assert.ok(!s.includes('http'));assert.ok(bytes.includes(Buffer.from([255,216,255,217])));
});
