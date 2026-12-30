// Direct native browser-target WASM diagnostic scale, synthetic straight chain.
// No conversion, no CAESAR execution, no engineering qualification.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {initSync,diagnose_cii_topology} from '../vendor/topofix/pkg/cii_topology_fixer.js';
const root=fileURLToPath(new URL('..',import.meta.url));
initSync({module:fs.readFileSync(root+'/vendor/topofix/pkg/cii_topology_fixer_bg.wasm')});
const a=fs.readFileSync(root+'/benchmarks/synthetic/D01_facing_40mm.CII','utf8').split('\r\n'),i=a.indexOf('#$ ELEMENTS'),m=a.indexOf('#$ MISCEL_1'),u=a.indexOf('#$ UNITS'),c=a.indexOf('#$ COORDS'),fixed=x=>String(x).padStart(13,' '),patch=(r,k,x)=>r.slice(0,2+13*k)+fixed(x)+r.slice(15+13*k);
for(const n of [10000,50000]){
 const before=performance.now(),top=a.slice(0,i+1);top[1]=top[1].replace('11.0000','14.0000');top[3]=patch(top[3],0,n);const template=a.slice(i+1,i+16),rows=[];
 for(let k=0;k<n;k++){let row=patch(patch(template[0],0,(k+1).toFixed(5)),1,(k+2).toFixed(5));rows.push(row,...template.slice(1));}
 const mats=[];for(let k=0;k<n;k+=6)mats.push('  '+Array.from({length:Math.min(6,n-k)},()=>fixed('106.00000')).join(''));
 const text=[...top,...rows,'#$ MISCEL_1',...mats,...a.slice(m+2,u),'#$ UNITS',...a.slice(u+1,c),'#$ COORDS','              1','              1        0.000        0.000        0.000',''].join('\r\n');
 const start=performance.now(),r=diagnose_cii_topology(text,null);
 assert.equal(r.admission,'PASS_BOUNDED_V14');assert.equal(r.scan_complete,true);assert.equal(r.header.elements,n);assert.equal(r.issues.length,0);assert.equal(r.status,'DIAGNOSTIC_COMPLETE_NOT_ENGINEERING_QUALIFIED');
 console.log(JSON.stringify({n,bytes:text.length,generatedMs:Math.round(start-before),diagnosisMs:Math.round(performance.now()-start),admission:r.admission,status:r.status,scanComplete:r.scan_complete,issues:r.issues.length,pairChecks:r.inspected_pairs,rssMiB:Math.round(process.memoryUsage().rss/1048576)}));
}
