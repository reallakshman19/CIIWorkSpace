// Actual native full import, physical mapping, issued preview and approval
// on industrial models, with a practical 64 reviewed whole-member selection.
// This is a software transaction scale test, not CAESAR qualification.
import fs from 'node:fs';import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {shaText} from '../core/native-profile.mjs';import {run} from './worker-smoke.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const n=Number(process.argv[2]);assert.ok([10000,50000].includes(n));
const a=fs.readFileSync(root+'/benchmarks/synthetic/D01_facing_40mm.CII','utf8').split('\r\n'),i=a.indexOf('#$ ELEMENTS'),m=a.indexOf('#$ MISCEL_1'),u=a.indexOf('#$ UNITS'),c=a.indexOf('#$ COORDS'),fixed=x=>String(x).padStart(13,' '),patch=(r,k,x)=>r.slice(0,2+13*k)+fixed(x)+r.slice(15+13*k);
const ids=Array.from({length:64},(_,j)=>Math.floor(j*(n-2)/64)),selected=new Set(ids);
const top=a.slice(0,i+1);top[1]=top[1].replace('11.0000','14.0000');top[3]=patch(top[3],0,n);
const template=a.slice(i+1,i+16),rows=[],sourceRows=[];
for(let k=0;k<n;k++){const row=patch(patch(template[0],0,(k+1).toFixed(5)),1,(k+2).toFixed(5));rows.push(row,...template.slice(1));sourceRows.push(row,...(selected.has(k)?[patch(template[1],0,'7.02'),...template.slice(2)]:template.slice(1)));}
const mats=[];for(let k=0;k<n;k+=6)mats.push('  '+Array.from({length:Math.min(6,n-k)},()=>fixed('106.00000')).join(''));
const text=r=>[...top,...r,'#$ MISCEL_1',...mats,...a.slice(m+2,u),'#$ UNITS',...a.slice(u+1,c),'#$ COORDS','              1','              1        0.000        0.000        0.000',''].join('\r\n');
const source=text(sourceRows),target=text(rows),h={sourceSha:await shaText(source),targetSha:await shaText(target)},pairs=ids.flatMap(i=>[i+1,i+2]).map(x=>({nodeA:String(x),nodeB:String(x),...h,confirmed:true}));
const call=async(kind,args)=>{const r=await run(kind,args);assert.ok(r.receipt,r.error);return r.receipt};
const start=performance.now(),mappingReceipt=await call('compareC',{a:source,b:target,options:{pairs}}),mapped=performance.now();
const options={...h,mappingReceipt,confirmedPairs:pairs,confirmedMembers:ids.map(e=>({elementA:e,elementB:e,confirmed:true})),properties:['wall_thickness'],acknowledged:true,direction:'A_TO_B'};
const p=await call('transfer_preview',{a:source,b:target,options}),previewed=performance.now();assert.equal(p.engineeringOverrides.length,64);
const req={previewSha:p.receiptSha256,overrideSelections:p.engineeringOverrides.map(c=>({id:c.id,action:'source'})),overrideAcknowledged:true,commonGlobalAxesReviewed:false};
const plan=await call('reviewed_transfer_copy',{a:source,b:target,options,reviewCopy:{...req,overridePhase:'preview'}}),planned=performance.now();assert.equal(plan.output_text,undefined);
const r=await call('reviewed_transfer_copy',{a:source,b:target,options,reviewCopy:{...req,overridePlanId:plan.overridePlanId}}),end=performance.now();
assert.equal(r.output_text,source);assert.equal(r.undoSha256,h.targetSha);assert.equal(r.postSha256,h.sourceSha);assert.equal(r.wallChanges.length,64);
console.log(JSON.stringify({elementsPerSide:n,bytesPerSide:target.length,reviewedMembers:64,selectedFields:64,mapMs:Math.round(mapped-start),previewMs:Math.round(previewed-mapped),planMs:Math.round(planned-previewed),approveMs:Math.round(end-planned),rssMiB:Math.round(process.memoryUsage().rss/1048576),exactExpectedPostimage:true,exactUndo:true}));
