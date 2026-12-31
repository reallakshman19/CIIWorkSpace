// Frozen independent scripts from the owner-supplied 31 December review.
// Enforce each predicate at CI, rather than accepting a script exit alone.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
let count=0;
for(const script of ['temperature-boundary','worker-scope']){
 const output=execFileSync(process.execPath,[root+'tests/independent-pr14/'+script+'.mjs',root],{encoding:'utf8',maxBuffer:2*1024*1024});
 const rows=output.trim().split('\n').map(JSON.parse);
 for(const row of rows){console.log(JSON.stringify(row));if(row.pass!==null){assert.equal(row.pass,true,row.id);count++}}
}
assert.equal(count,19);console.log('Independent PR14 frozen predicates: 19/19 PASS');
