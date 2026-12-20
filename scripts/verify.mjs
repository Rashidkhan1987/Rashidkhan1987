// Deployment gate: run tests without production credentials, before touching
// the Telegram webhook or any real member data in setup.mjs.
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const files=readdirSync(new URL('../tests/',import.meta.url)).filter(x=>x.endsWith('.test.mjs')).sort().map(x=>'tests/'+x);
const result=spawnSync(process.execPath,['--test',...files],{
 cwd:new URL('../',import.meta.url),
 env:{PATH:process.env.PATH||'',NODE_ENV:'test',TZ:'UTC'},
 stdio:'inherit',timeout:120000
});
if(result.status!==0)throw Error('Automated tests failed; deployment stopped before production initialization');
console.log('Automated isolated verification passed');
