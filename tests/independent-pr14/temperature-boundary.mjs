import fs from 'node:fs';import assert from 'node:assert/strict';import path from 'node:path';import {pathToFileURL} from 'node:url';
const root=path.resolve(process.argv[2]??'pr14-candidate'),mod=x=>import(pathToFileURL(root+'/'+x).href);
const {run}=await mod('tests/worker-smoke.mjs'),{inspectNativeProfile,parseSections,shaText}=await mod('core/native-profile.mjs'),T=fs.readFileSync(root+'/benchmarks/method-c/T.CII','utf8');
const field=(r,k,token)=>r.slice(0,2+k*13)+String(token).padStart(13,' ')+r.slice(15+k*13);
const F=(()=>{const p=parseSections(T),u=p.headers.get('UNITS')+1;p.lines[u+1]=field(field(p.lines[u+1],0,'1'),1,'0');p.lines[u+12]='  F';p.lines[u+13]='  F';return p.lines.join(p.eol)})();
assert.equal(inspectNativeProfile(F).engineeringUnits.temperature.verified,true);
const i=11;
for(const [id,target,property,k,raw,expect] of [
 ['T1-below-C',T,'temperature1',9,'-274',false],
 ['T2-below-C',T,'temperature2',10,'-273.151',false],
 ['T3-below-C',T,'temperature3',11,'-500',false],
 ['T2-above-C-control',T,'temperature2',10,'-273.149',true],
 ['T2-ordinary-C-control',T,'temperature2',10,'-40',true],
 ['T2-below-F',F,'temperature2',10,'-460',false],
 ['T2-above-F-control',F,'temperature2',10,'-459.66',true],
 ['T2-ordinary-F-control',F,'temperature2',10,'32',true],
]){
 const p=parseSections(target),line=p.headers.get('ELEMENTS')+1+15*i+Math.floor(k/6);p.lines[line]=field(p.lines[line],k%6,raw);const source=p.lines.join(p.eol);
 const M=inspectNativeProfile(source),N=inspectNativeProfile(target);assert.ok(M.geometryOk&&N.geometryOk);assert.ok(M.engineeringUnits.temperature.verified);const h={sourceSha:await shaText(source),targetSha:await shaText(target)},e=N.elements[i],pairs=[e.from,e.to].map(n=>({nodeA:n,nodeB:n,...h,confirmed:true}));
 const m=await run('compareC',{a:source,b:target,options:{pairs}});assert.ok(m.receipt,m.error);
 const options={...h,mappingReceipt:m.receipt,confirmedPairs:pairs,confirmedMembers:[{elementA:i,elementB:i,confirmed:true}],properties:[property],acknowledged:true};
 const prev=await run('transfer_preview',{a:source,b:target,options});assert.ok(prev.receipt,prev.error);const row=prev.receipt.rows[0];
 const q=await run('reviewed_transfer_copy',{a:source,b:target,options,reviewCopy:{previewSha:prev.receipt.receiptSha256,selectedRows:[0],acknowledged:true}});
 const accepted=!!q.receipt?.output_text;const exact=accepted?q.receipt.output_text===source&&q.receipt.undoSha256===h.targetSha:null;
 if(accepted)assert.ok(exact);
 console.log(JSON.stringify({id,property,raw,sourceUnit:row.proposed.sourceUnit,canonicalC:row.proposed.value,beforeC:row.before.value,previewStatus:row.status,eligible:row.nativeTransfer.eligible,accepted,expected:expect,pass:accepted===expect&&row.nativeTransfer.eligible===expect,exact,postSha:q.receipt?.postSha256??null,error:q.error??null}));
}
