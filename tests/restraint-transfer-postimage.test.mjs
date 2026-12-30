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

test('Issued preview cannot be replayed after identical mapping or identical preview regeneration',async()=>{
 const f=await setup(),original=JSON.stringify(f.options.mappingReceipt);
 const newMapping=await call('compareC',{a,b,options:{pairs}});assert.equal(JSON.stringify(newMapping),original);
 const opts={...f.options,mappingReceipt:newMapping};
 const old=await run('restraint_review_copy',{a,b,options:opts,reviewCopy:f.reviewCopy});assert.match(old.error,/stale issued transfer preview/i);assert.equal(old.receipt,undefined);
 const p1=await call('transfer_preview',{a,b,options:opts}),p2=await call('transfer_preview',{a,b,options:opts});
 assert.notEqual(p1.previewIssueId,p2.previewIssueId);assert.notEqual(p1.receiptSha256,p2.receiptSha256);
 const replay=await run('restraint_review_copy',{a,b,options:opts,reviewCopy:{...f.reviewCopy,previewSha:p1.receiptSha256}});assert.ok(replay.error);assert.equal(replay.receipt,undefined);
 const fresh=await call('restraint_review_copy',{a,b,options:opts,reviewCopy:{...f.reviewCopy,previewSha:p2.receiptSha256}});assert.equal(fresh.previewIssueId,p2.previewIssueId);assert.equal(fresh.postSha256,'34807ed5077d81c807f9a73fb9e8cb811bf977c2583514590869eb8c58d9c07c');
});
test('Contradictory signed axes and out-of-tolerance pairs remain visible HOLD, both directions',async()=>{
 const anchors=[['3870','870'],['4960','1060']].map(([source,target])=>({source,target,sourceSha,targetSha})),mapPairs=pairs.slice(0,2);
 for(const twist of [180,90,0]){
  const mappingReceipt=await call('compareC',{a,b,options:{anchors,pairs:mapPairs,tolerance:{x:100,y:100,z:100},twist}});
  for(const direction of ['A_TO_B','B_TO_A']){
   const options={sourceSha,targetSha,mappingReceipt,confirmedPairs:mapPairs,properties:['nodeRestraints'],direction,acknowledged:true},p=await call('transfer_preview',{a,b,options});
   assert.equal(p.rows.length,2);const first=p.rows[0].proposed.nativeCopy,second=p.rows[1].proposed.nativeCopy;
   assert.equal(first.eligible,twist===0);assert.equal(second.eligible,false);
   assert.match(twist===0?second.axis.reason:first.axis.reason,twist===0?/outside.*XYZ tolerance/:/signed \+Y/);
   const chosen=twist===0?mapPairs[1]:mapPairs[0],selectedPairs=[{sourceNode:direction==='A_TO_B'?chosen.nodeA:chosen.nodeB,targetNode:direction==='A_TO_B'?chosen.nodeB:chosen.nodeA,confirmed:true}];
   const r=await run('restraint_review_copy',{a,b,options,reviewCopy:{previewSha:p.receiptSha256,selectedPairs,commonGlobalAxesReviewed:true,acknowledged:true}});assert.ok(r.error);assert.equal(r.receipt,undefined);
  }
 }
});
test('No direct native writer export; caller preview receipt cannot override worker issuance',async()=>{
 const api=await import('../core/restraint-transfer-postimage.mjs'),transfer=await import('../core/transfer-preview.mjs');
 assert.equal(api.buildFrictionPostimage,undefined);assert.equal(transfer.buildFrictionPostimage,undefined);
 const f=await setup(),forged=structuredClone(f.preview);forged.rows[0].source.node='3910';forged.confirmedPairs=[];forged.receiptSha256='forged';
 const r=await run('restraint_review_copy',{a,b,options:{...f.options,preview:forged},reviewCopy:{...f.reviewCopy,previewSha:'forged',preview:forged,selectedPairs:[{sourceNode:'3910',targetNode:'1000',confirmed:true}]}});
 assert.ok(r.error);assert.equal(r.receipt,undefined);
});
test('V11/mixed profile and mixed source or target EOL have no native eligible rows',async()=>{
 // Native admission is shared with the writer. V11 profile policy is exercised
 // directly here and with actual converted fixture pairs by the sealed audit.
 const {frictionNativeScope}=await import('../core/restraint-transfer-postimage.mjs');
 const x=inspectNativeProfile(a),y=inspectNativeProfile(b);assert.ok(frictionNativeScope(x,y,a,b).eligible);
 assert.equal(frictionNativeScope({...x,profile:'V11'},{...y,profile:'V11'},a,b).eligible,false);
 assert.equal(frictionNativeScope({...x,profile:'V11'},y,a,b).eligible,false);
 for(const [src,dst] of [[a.replace('\r\n','\n'),b],[a,b.replace('\r\n','\n')]]){
  const h={sourceSha:await shaText(src),targetSha:await shaText(dst)},ps=[{nodeA:'4560',nodeB:'1000',...h,confirmed:true}];
  const mappingReceipt=await call('compareC',{a:src,b:dst,options:{pairs:ps}}),options={...h,mappingReceipt,confirmedPairs:ps,properties:['nodeRestraints'],acknowledged:true},p=await call('transfer_preview',{a:src,b:dst,options});
  assert.equal(p.rows.length,1);assert.match(p.nativeCopyScope.reason,/line endings/);assert.deepEqual(frictionCandidates(p),[]);
  const r=await run('restraint_review_copy',{a:src,b:dst,options,reviewCopy:{previewSha:p.receiptSha256,selectedPairs:[selectedPairs[0]],commonGlobalAxesReviewed:true,acknowledged:true}});assert.ok(r.error);assert.equal(r.receipt,undefined);
 }
});
test('Reconciled A/C evidence cannot discard a contradictory signed registration',async()=>{
 // Use an exact same-geometry target with one raw friction field changed so
 // Method A can match the same physical ID without a cross-model premise.
 const slot=restraintIndex(inspectNativeProfile(a)).get('4560').find(r=>r.type===14),marker=slot.rawRows[0],changed=marker.slice(0,54)+String(0).padStart(13,' ')+marker.slice(67),t=a.replace(marker,changed);assert.notEqual(t,a);
 const h={sourceSha,targetSha:await shaText(t)},manual=[{nodeA:'4560',nodeB:'4560',...h,confirmed:true}],anchors=[{source:'3870',target:'3870',...h},{source:'4960',target:'4960',...h}];
 const ma=await call('compareA',{a,b:t,options:{tolerance:1}});
 const mc=await call('compareC',{a,b:t,options:{pairs:manual,anchors,tolerance:{x:100,y:100,z:100},twist:180}});
 const mappingReceipt=await call('reconcile',{a,b:t,methodA:ma,methodC:mc});
 const options={...h,mappingReceipt,confirmedPairs:manual,properties:['nodeRestraints'],acknowledged:true},p=await call('transfer_preview',{a,b:t,options});
 assert.equal(p.rows.length,1);assert.match(p.rows[0].proposed.nativeCopy.axis.reason,/signed \+Y/);assert.deepEqual(frictionCandidates(p),[]);
 const r=await run('restraint_review_copy',{a,b:t,options,reviewCopy:{previewSha:p.receiptSha256,selectedPairs:[{sourceNode:'4560',targetNode:'4560',confirmed:true}],commonGlobalAxesReviewed:true,acknowledged:true}});assert.ok(r.error);assert.equal(r.receipt,undefined);
});

test('Copy delivery fails when a fresh preview is issued during final receipt digest',async()=>{
 const f=await setup(),digest=crypto.subtle.digest.bind(crypto.subtle),messages=[],oldPost=self.postMessage;
 let enter,release,triggered=false;const reached=new Promise(r=>enter=r),gate=new Promise(r=>release=r);
 crypto.subtle.digest=async(alg,bytes)=>{
  if(!triggered&&new TextDecoder().decode(bytes).startsWith('{"schema":"cii-friction-transfer-review-copy-v1"')){
   triggered=true;enter();await gate;
  }return digest(alg,bytes);
 };
 self.postMessage=m=>messages.push(m);const pending=self.onmessage({data:{request:200,kind:'restraint_review_copy',a,b,options:f.options,reviewCopy:f.reviewCopy}});
 let timer;try{
  assert.equal(await Promise.race([reached.then(()=>true),new Promise(r=>timer=setTimeout(()=>r(false),5000))]),true);
  await self.onmessage({data:{request:201,kind:'transfer_preview',a,b,options:f.options}});
  const fresh=messages.find(m=>m.request===201)?.receipt;assert.ok(fresh);assert.notEqual(fresh.receiptSha256,f.preview.receiptSha256);
 }finally{clearTimeout(timer);release();await pending;crypto.subtle.digest=digest;self.postMessage=oldPost}
 const result=messages.find(m=>m.request===200);assert.match(result.error,/stale issued transfer preview/i);assert.equal(result.receipt,undefined);
});

test('Method A and reconciliation also revoke preview approval on identical reissuance',async()=>{
 const slot=restraintIndex(inspectNativeProfile(a)).get('4560').find(r=>r.type===14),marker=slot.rawRows[0],t=a.replace(marker,marker.slice(0,54)+String(0).padStart(13,' ')+marker.slice(67));
 const h={sourceSha,targetSha:await shaText(t)},ps=[{nodeA:'4560',nodeB:'4560',...h,confirmed:true}],request={selectedPairs:[{sourceNode:'4560',targetNode:'4560',confirmed:true}],commonGlobalAxesReviewed:true,acknowledged:true};
 const methodA=()=>call('compareA',{a,b:t,options:{tolerance:1}});
 const ma=await methodA(),mc=await call('compareC',{a,b:t,options:{pairs:ps}});
 const reconcile=methodA=>call('reconcile',{a,b:t,methodA,methodC:mc});
 const prove=async(mappingReceipt,regenerate)=>{
  const options={...h,mappingReceipt,confirmedPairs:ps,properties:['nodeRestraints'],acknowledged:true};
  const p=await call('transfer_preview',{a,b:t,options}),reviewCopy={...request,previewSha:p.receiptSha256};
  assert.equal(frictionCandidates(p).length,1);
  const copy=await call('restraint_review_copy',{a,b:t,options,reviewCopy});assert.equal(copy.changes.length,1);
  const newer=await regenerate();assert.equal(JSON.stringify(newer),JSON.stringify(mappingReceipt));
  const stale=await run('restraint_review_copy',{a,b:t,options:{...options,mappingReceipt:newer},reviewCopy});
  assert.match(stale.error,/stale issued transfer preview/i);assert.equal(stale.receipt,undefined);
  return newer;
 };
 const ma2=await prove(ma,methodA);
 await prove(await reconcile(ma2),()=>reconcile(ma2));
});
