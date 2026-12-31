// Original reviewer probes and fixtures remain byte-exact, including old
// independent predicates not in the R3 repository wrapper.
import {spawnSync} from 'node:child_process';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url)),dir=path.join(root,'tests/frozen-uxml-r4'),out=process.env.UXML_R4_EVIDENCE??fs.mkdtempSync(path.join(os.tmpdir(),'uxml-r4-')),pr=Number(process.argv[2]);assert.ok([16,17,18].includes(pr));fs.mkdirSync(out,{recursive:true});
function run(script,label,n,args=[root,dir,path.join(out,label),String(pr)]){
 const r=spawnSync(process.execPath,[path.join(dir,script),...args],{encoding:'utf8',maxBuffer:32*1024*1024});fs.writeFileSync(path.join(out,label+'.jsonl'),r.stdout??'');fs.writeFileSync(path.join(out,label+'.stderr'),r.stderr??'');assert.equal(r.status,0,r.stderr);const rows=r.stdout.trim().split('\n').map(JSON.parse);assert.equal(rows.length,n);
 for(const row of rows){if(row.pass===undefined){assert.ok(row.id==='section-catalogue-alias-field-review'&&row.status==='ENGINEERING_AUTHORITY_REVIEW'||row.count===24,JSON.stringify(row));continue}assert.equal(row.pass,true,JSON.stringify(row));if(row.expect==='HOLD'&&Object.hasOwn(row,'produced'))assert.equal(row.produced,false,row.id);if(pr===18&&label==='third-section')assert.equal(row.directPass,true,row.id);}return rows;
}
run('adversarial-worker.mjs','original',pr===16?26:pr===17?32:51);
run('extended-adversarial.mjs','extended',pr===16?30:pr===17?36:68);
const fresh=run('third-fresh-boundaries.mjs','third-fresh',pr===18?88:52);let count=fresh.length;
if(pr>=17){run('third-cross-container.mjs','third-section',16);count+=pr===18?32:16;}
if(pr===18){
 run('actual-source-ref.mjs','actual-source-ref',4,[root,dir,path.join(out,'actual-source-ref'),String(pr),path.join(dir,'BM-v14-target.uxml')]);
 const co=path.join(out,'cross-authority');fs.mkdirSync(co,{recursive:true});for(const side of ['A','B'])fs.copyFileSync(path.join(dir,'18-section-catalogue-alias-'+side+'.uxml'),path.join(co,'18-section-catalogue-alias-'+side+'.uxml'));
 run('cross-authority.mjs','cross-authority',11,[root,dir,dir,co]);
 run('both-dialect-guard.mjs','native-guards',25,[root,dir,path.join(out,'native-guards')]);
}
console.log('Frozen independent R08–R12 predicates: '+count+'/'+count+' PASS');
