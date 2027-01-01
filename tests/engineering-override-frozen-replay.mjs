import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url)),out=process.env.EO_FROZEN_OUTPUT??fs.mkdtempSync(path.join(os.tmpdir(),'eo-frozen-'));
fs.mkdirSync(out,{recursive:true});
let total=0;
for(const [name,expected] of [['adversarial',34],['additional',17],['fresh-boundaries',82],['fresh-identity',26],['fresh-wall-identity',10]]){
 const r=spawnSync(process.execPath,[path.join(root,'tests/frozen-pr19',name+'.mjs'),root,path.join(out,name)],{encoding:'utf8',maxBuffer:16*1024*1024});
 fs.writeFileSync(path.join(out,name+'.jsonl'),r.stdout??'');fs.writeFileSync(path.join(out,name+'.stderr'),r.stderr??'');
 assert.equal(r.status,0,r.stderr);const rows=r.stdout.trim().split('\n').map(JSON.parse);
 assert.equal(rows.length,expected);for(const row of rows){assert.equal(row.result,'PASS',JSON.stringify(row));if(row.expect==='HOLD')assert.equal(row.produced,false,row.id);}
 total+=rows.length;
}
console.log('Frozen independent PR19 predicates:',total,'/ 169 PASS');
