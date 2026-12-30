import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {shaText,inspectNativeProfile} from '../core/native-profile.mjs';
import {restraintIndex} from '../core/restraint-transfer-review.mjs';
import {frictionCandidates} from '../core/restraint-transfer-postimage.mjs';
import {run} from './worker-smoke.mjs';
const a=fs.readFileSync(new URL('../benchmarks/method-c/S1.CII',import.meta.url),'utf8'),b=fs.readFileSync(new URL('../benchmarks/method-c/T.CII',import.meta.url),'utf8'),sourceSha=await shaText(a),targetSha=await shaText(b);
const call=async(kind,args)=>{const r=await run(kind,args);assert.ok(r.receipt,r.error);return r.receipt};
const pairs=[['4560','1000'],['5190','1115'],['5229','580'],['3870','870']].map(([nodeA,nodeB])=>({nodeA,nodeB,sourceSha,targetSha,confirmed:true}));
const selectedPairs=pairs.slice(0,2).map(p=>({sourceNode:p.nodeA,targetNode:p.nodeB,confirmed:true}));
async function setup(direction='A_TO_B'){
 const mappingReceipt=await call('compareC',{a,b,options:{pairs}}),options={sourceSha,targetSha,mappingReceipt,confirmedPairs:pairs,properties:['nodeRestraints','nodeName'],direction,acknowledged:true};
 const preview=await call('transfer_preview',{a,b,options});
 return {options,preview,reviewCopy:{previewSha:preview.receiptSha256,selectedPairs:direction==='A_TO_B'?selectedPairs:selectedPairs.map(p=>({sourceNode:p.targetNode,targetNode:p.sourceNode,confirmed:true})),commonGlobalAxesReviewed:true,acknowledged:true}};
}
test('S1/T bounded reviewed native copy, both directions, exact two token edits and byte-exact reverse',async()=>{
 for(const direction of ['A_TO_B','B_TO_A']){
  const {options,preview,reviewCopy}=await setup(direction),c=frictionCandidates(preview);assert.equal(c.length,2);
  assert.equal(preview.write_authority,'NONE');assert.equal(preview.output_text,undefined);
  const out=await call('restraint_review_copy',{a,b,options,reviewCopy}),target=direction==='A_TO_B'?b:a;
  assert.equal(out.changes.length,2);assert.equal(out.undoSha256,await shaText(target));assert.equal(out.postSha256,await shaText(out.output_text));
  let oracle=target;for(const change of out.changes){assert.equal(change.oldToken,target.slice(change.byteOffset,change.byteOffset+13));oracle=oracle.slice(0,change.byteOffset)+change.newToken+oracle.slice(change.byteOffset+13);}
  assert.equal(out.output_text,oracle);const Q=inspectNativeProfile(out.output_text);assert.ok(Q.geometryOk);
  const old=restraintIndex(inspectNativeProfile(target)),updated=restraintIndex(Q);
  for(const x of out.changes){assert.equal(updated.get(x.targetNode).find(y=>y.type===14).friction,x.to);assert.deepEqual(updated.get(x.targetNode).filter(y=>y.type!==14),old.get(x.targetNode).filter(y=>y.type!==14));}
  assert.equal(out.status,'REVIEW_COPY_ONLY');assert.equal(await shaText(a),sourceSha);assert.equal(await shaText(b),targetSha);
 }
});
test('Exact preview and explicit axes, no terminal anchor, unsupported slot or duplicates, stale mapping rejected',async()=>{
 const {options,reviewCopy}=await setup();
 for(const o of [{previewSha:'forged'},{commonGlobalAxesReviewed:false},{acknowledged:false},{selectedPairs:[{sourceNode:'5229',targetNode:'580',confirmed:true}]},{selectedPairs:[{...selectedPairs[0],confirmed:false}]},{selectedPairs:[selectedPairs[0],selectedPairs[0]]},{selectedPairs:[{sourceNode:'3870',targetNode:'870',confirmed:true}]}]){
  const res=await run('restraint_review_copy',{a,b,options,reviewCopy:{...reviewCopy,...o}});assert.ok(res.error);assert.equal(res.receipt,undefined);
 }
 await run('invalidate_mapping',{method:'C'});assert.match((await run('restraint_review_copy',{a,b,options,reviewCopy})).error,/Untrusted or stale/);
});
test('Actual 57-node third-anchor benchmark: 53 reviewed candidates, exactly two eligible friction fields, no inferred terminal anchor',async()=>{
 const {reviewedCandidates}=await import('../ui/mapping-review.mjs');
 const h={sourceSha,targetSha},first=[['3870','870'],['4960','1060'],['4300','945']].map(([nodeA,nodeB])=>({nodeA,nodeB,...h,confirmed:true})),anchors=first.map(p=>({source:p.nodeA,target:p.nodeB,...h})),tolerance={x:350,y:350,z:350};
 const start=await call('compareC',{a,b,options:{anchors,pairs:first,tolerance}});assert.equal(start.candidates.rows.length,57);
 const chosen=[...first,...reviewedCandidates(start,first,anchors,new Set()).accepted.map(p=>({...p,...h,confirmed:true}))];assert.equal(chosen.length,53);assert.ok(!chosen.some(p=>p.nodeA==='5229'));
 const mappingReceipt=await call('compareC',{a,b,options:{anchors,pairs:chosen,tolerance}}),options={...h,mappingReceipt,confirmedPairs:chosen,properties:['nodeRestraints','nodeName'],acknowledged:true,direction:'A_TO_B'};
 const preview=await call('transfer_preview',{a,b,options});assert.equal(preview.counts.rows,106);
 const candidates=frictionCandidates(preview);assert.equal(candidates.length,2);assert.deepEqual(candidates.map(p=>p.targetNode).sort(),['1000','1115']);
 const out=await call('restraint_review_copy',{a,b,options,reviewCopy:{previewSha:preview.receiptSha256,selectedPairs:candidates.map(p=>({...p,confirmed:true})),commonGlobalAxesReviewed:true,acknowledged:true}});
 assert.equal(out.changes.length,2);assert.equal(out.postSha256,'34807ed5077d81c807f9a73fb9e8cb811bf977c2583514590869eb8c58d9c07c');assert.equal(out.undoSha256,targetSha);
});
