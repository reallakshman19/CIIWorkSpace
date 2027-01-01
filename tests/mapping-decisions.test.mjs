import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {mappingLedger,editMapping,rejectMapping,conflictingReview,restoreExclusions} from '../ui/mapping-decisions.mjs';
import {pairKey,reviewedCandidates} from '../ui/mapping-review.mjs';
import {buildOriginalGraphFromBytes} from '../vendor/method-c/cii-workspace-method-c-original-geometry.js';
import {inspectNativeProfile} from '../core/native-profile.mjs';
import {restraintIndex} from '../core/restraint-transfer-review.mjs';
import {run} from './worker-smoke.mjs';

const h={sourceSha:'A',targetSha:'B'},pair=(nodeA,nodeB)=>({nodeA,nodeB,...h}),anchor=(source,target)=>({source,target,...h});
test('Rejecting a dual-role pair removes both roles, preserves unrelated first anchor, and prevents bulk reapproval',()=>{
 const pairs=[pair('1','11'),pair('2','12')],anchors=[anchor('1','11'),anchor('2','12')];
 const q=rejectMapping(pairs,anchors,new Set(),'2','12');
 assert.deepEqual(q.pairs,[pairs[0]]);assert.deepEqual(q.anchors,[anchors[0]]);assert.ok(q.excluded.has(pairKey('2','12')));
 const receipt={candidates:{rows:[{source:'2',target:'12',status:'COORDINATE_NEAR_CANDIDATE'},{source:'3',target:'13',status:'COORDINATE_NEAR_CANDIDATE'}]}};
 const review=reviewedCandidates(receipt,q.pairs,[...q.anchors,anchor('2','12')],q.excluded);
 assert.deepEqual(review.accepted.map(p=>p.nodeA),['3']);
 assert.equal(q.pairs.length,1);assert.equal(pairs.length,2);
});
test('Editing an anchor with a confirmed role updates both exact identities without moving the first anchor',()=>{
 const pairs=[pair('1','11'),pair('2','12')],anchors=[anchor('1','11'),anchor('2','12')];
 const q=editMapping({pairs,anchors,excluded:new Set([pairKey('1','15')]),selected:{kind:'anchor',nodeA:'1',nodeB:'11'},a:'1',b:'15',...h});
 assert.deepEqual(q.anchors.map(x=>[x.source,x.target]),[['1','15'],['2','12']]);
 assert.deepEqual(q.pairs.map(x=>[x.nodeA,x.nodeB]),[['2','12'],['1','15']]);
 assert.ok(q.excluded.has(pairKey('1','11')));assert.ok(!q.excluded.has(pairKey('1','15')));
});
test('Exact identity conflicts across both roles warn rather than silently coalescing another pair',()=>{
 const pairs=[pair('1','11'),pair('2','12')],anchors=[anchor('3','13')];
 assert.deepEqual(conflictingReview('1','13',pairs,anchors),['1','11']);
 assert.deepEqual(conflictingReview('4','13',pairs,anchors),['3','13']);
 assert.equal(conflictingReview('3','13',pairs,anchors),null);
 const q=editMapping({pairs,anchors,excluded:new Set(),selected:{kind:'confirmed',nodeA:'1',nodeB:'11'},a:'1',b:'13',...h});
 assert.deepEqual(q.conflict,['3','13']);assert.equal(pairs[0].nodeB,'11');
});
test('Explicit confirmation of the same selected candidate clears a prior exact exclusion',()=>{
 const k=pairKey('1','11'),q=editMapping({pairs:[],anchors:[],excluded:new Set([k]),selected:{kind:'candidate',nodeA:'1',nodeB:'11'},a:'1',b:'11',...h});
 assert.equal(q.pairs.length,1);assert.equal(q.anchors.length,0);assert.equal(q.excluded.size,0);
});
test('Reload retains exact physical rejections and ignores invalid identities and legacy confirmed overlap',()=>{
 const a=new Set(['1','11']),b=new Set(['2','12']),confirmed=[pair('1','2')],valid=pairKey('11','12');
 const r=restoreExclusions([valid,'bad',pairKey('1','2'),pairKey('999','2'),JSON.stringify([1,'2']),valid],a,b,confirmed);
 assert.deepEqual([...r],[valid]);
});
test('Decision ledger accounts for warning-only segment, outside and rejected rows instead of fabricating a mapping',()=>{
 const receipt={...h,candidates:{rows:[{source:'1',target:'11',status:'OWNER_ANCHOR_EXPERIMENT'},{source:'2',target:'12',status:'COORDINATE_NEAR_CANDIDATE'},{source:'3',target:null,nearest:{target:'13'},status:'MISSING_TARGET_NODE_BUT_ALIGNED_SEGMENT'},{source:'4',target:null,nearest:{target:'14'},status:'OUTSIDE_TOLERANCE'},{source:'5',target:'15',status:'COORDINATE_NEAR_CANDIDATE'}]}};
 const pairs=[pair('1','11')],anchors=[anchor('1','11')],excluded=new Set([pairKey('2','12')]),r=mappingLedger(receipt,pairs,anchors,excluded,reviewedCandidates(receipt,pairs,anchors,excluded).accepted);
 assert.equal(r.uniqueSourceCount,5);assert.equal(r.anchorsWithinSourceCount,1);
 assert.deepEqual(r.counts,{CONFIRMED_REVIEW:1,REJECTED_REVIEW:1,UNRESOLVED_WARNING:2,AVAILABLE_FOR_REVIEW:1});
 assert.ok(r.rows.every(x=>x.source==='1'||x.confirmedTarget===null));assert.equal(r.authority,'REVIEW_ONLY_NO_TRANSFER_AUTHORITY');
});

test('Unresolved anchor references stay visible but bulk review will not promote them without current unique evidence',()=>{
 const anchors=[anchor('1','11'),anchor('2','12')],r={candidates:{rows:[{source:'1',target:'11',status:'ANCHORED_CONFLICT'},{source:'2',target:'12',status:'AMBIGUOUS'},{source:'3',target:'13',status:'COORDINATE_NEAR_CANDIDATE'}]}};
 assert.deepEqual(reviewedCandidates(r,[],anchors,new Set()).accepted.map(p=>p.nodeA),['3']);
 const q=mappingLedger(r,[],anchors,new Set(),reviewedCandidates(r,[],anchors,new Set()).accepted);
 assert.equal(q.anchorReferenceCount,2);assert.equal(q.counts.UNRESOLVED_WARNING,2);
});

const hash=x=>createHash('sha256').update(x).digest('hex');
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const n=Math.hypot(...a);return a.map(x=>x/n)};
const eps=(actual,expected,bound=1e-6)=>assert.ok(Math.abs(actual-expected)<=bound,actual+' vs '+expected);
const call=async(kind,args)=>{const r=await run(kind,args);assert.equal(r.error,undefined,r.error);return r.receipt};
test('Pinned S1/T: 57 stations + 2 overlapping anchor roles, independently calculated coordinate candidates and bounded transfer',async()=>{
 const A=fs.readFileSync(new URL('../benchmarks/method-c/S1.CII',import.meta.url)),B=fs.readFileSync(new URL('../benchmarks/method-c/T.CII',import.meta.url));
 const sourceSha='9a9cb14db4c13f5aac41cc74a60e7e528722eb5003d09f07192762ab6bfb1a2b',targetSha='abfa3ffc9281fe75d4170b2d885d554cb1f120dadedae7c7ab609548b63cc060';
 assert.equal(hash(A),sourceSha);assert.equal(hash(B),targetSha);
 const ga=await buildOriginalGraphFromBytes({bytes:A,member:'SOURCE',expectedSha256:sourceSha}),gb=await buildOriginalGraphFromBytes({bytes:B,member:'TARGET',expectedSha256:targetSha});
 assert.deepEqual([ga.nodes.length,ga.edges.length,gb.nodes.length,gb.edges.length],[57,56,1619,1614]);
 const a=A.toString('utf8'),b=B.toString('utf8'),ha={sourceSha,targetSha},anchors=[['3870','870'],['4960','1060']].map(([source,target])=>({source,target,...ha})),pairs=anchors.map(x=>({nodeA:x.source,nodeB:x.target,...ha,confirmed:true})),tolerance={x:100,y:100,z:100};
 const nativeA=inspectNativeProfile(a),nativeB=inspectNativeProfile(b);
 assert.deepEqual(nativeA.units,nativeB.units);assert.equal(nativeA.izup,0);assert.equal(nativeB.izup,0);
 assert.deepEqual([nativeA.profile,nativeB.profile],[ 'V14','V14']);
 assert.deepEqual([[...restraintIndex(nativeA).values()].flat().length,[...restraintIndex(nativeB).values()].flat().length],[39,1258]);
 const start=await call('compareC',{a,b,options:{anchors,pairs,tolerance}}),raw=start.candidates.rows;
 assert.equal(start.write_authority,'NONE');assert.equal(start.transform.qualified,false);
 assert.match(start.transform.status,/TWIST_UNDETERMINED/);
 assert.equal(raw.length,57);assert.deepEqual(new Set(raw.map(r=>r.source)),new Set(ga.nodes.map(n=>n.id)));
 const firstA=ga.nodeIndex.get('3870').xyz,firstB=gb.nodeIndex.get('870').xyz;
 const va=sub(ga.nodeIndex.get('4960').xyz,firstA),vb=sub(gb.nodeIndex.get('1060').xyz,firstB);
 const u=norm(va),v=norm(vb),k=cross(u,v),c=dot(u,v);
 const rotate=x=>{const kx=cross(k,x),kkx=cross(k,kx);return x.map((n,i)=>n+kx[i]+kkx[i]/(1+c));};
 const xyz=x=>rotate(sub(x,firstA)).map((n,i)=>n+firstB[i]);
 eps(start.transform.separationMismatchMm,Math.abs(Math.hypot(...va)-Math.hypot(...vb)));
 const targets=gb.nodes.filter(n=>n.component===gb.nodeIndex.get('870').component);
 let maxError=0;
 for(const r of raw){
  const src=ga.nodeIndex.get(r.source),q=xyz(src.xyz);for(let i=0;i<3;i++){maxError=Math.max(maxError,Math.abs(q[i]-r.xyz[i]));eps(q[i],r.xyz[i]);}
  const ranked=targets.map(t=>{const residual=sub(t.xyz,q);return {id:t.id,residual,d:Math.hypot(...residual)}}).sort((x,y)=>x.d-y.d||Number(x.id)-Number(y.id));
  const near=ranked.filter(t=>t.residual.every(x=>Math.abs(x)<=100+1e-9));
  assert.deepEqual(r.alternatives.map(x=>x.target),near.map(x=>x.id));
  assert.equal(r.nearest.target,ranked[0].id);eps(r.nearest.distance,ranked[0].d);
  for(let j=0;j<near.length;j++)eps(r.alternatives[j].distance,near[j].d);
  if(r.status==='MISSING_TARGET_NODE_BUT_ALIGNED_SEGMENT'){assert.equal(r.target,null);assert.equal(near.length,0);assert.ok(r.segment.distance<=100);}
  assert.equal(r.physicalNodeCorrespondenceQualified,false);assert.equal(r.writerEligible,false);
 }
 assert.deepEqual(start.candidates.counts,{COORDINATE_NEAR_CANDIDATE:39,OWNER_ANCHOR_EXPERIMENT:2,MISSING_TARGET_NODE_BUT_ALIGNED_SEGMENT:5,OUTSIDE_TOLERANCE:11});
 const reviewed=reviewedCandidates(start,pairs,anchors,new Set()),ledger=mappingLedger(start,pairs,anchors,new Set(),reviewed.accepted);
 assert.equal(ledger.anchorReferenceCount,2);assert.equal(ledger.anchorsWithinSourceCount,2);
 assert.deepEqual(ledger.counts,{AVAILABLE_FOR_REVIEW:39,CONFIRMED_REVIEW:2,UNRESOLVED_WARNING:16});
 const chosen=[...pairs,...reviewed.accepted.map(p=>({nodeA:p.nodeA,nodeB:p.nodeB,...ha,confirmed:true}))];
 assert.equal(chosen.length,41);assert.equal(new Set(chosen.map(p=>p.nodeA)).size,41);assert.equal(new Set(chosen.map(p=>p.nodeB)).size,41);
 const mappingReceipt=await call('compareC',{a,b,options:{anchors,pairs:chosen,tolerance}});
 const finalLedger=mappingLedger(mappingReceipt,chosen,anchors,new Set(),reviewedCandidates(mappingReceipt,chosen,anchors,new Set()).accepted);
 assert.deepEqual(finalLedger.counts,{CONFIRMED_REVIEW:41,UNRESOLVED_WARNING:16});
 const options={...ha,mappingReceipt,confirmedPairs:chosen,properties:['nodeRestraints','nodeName'],direction:'A_TO_B',acknowledged:true};
 const preview=await call('transfer_preview',{a,b,options});
 assert.equal(preview.rows.length,82);assert.equal(preview.write_authority,'NONE');assert.equal(preview.output_text,undefined);
 const row=preview.rows.find(x=>x.property==='nodeRestraints'&&x.source.node==='4560');
 assert.equal(row.target.node,'1000');assert.equal(row.proposed.actions[0].source.friction,.3);assert.equal(row.proposed.actions[0].target.friction,0);assert.ok(row.proposed.retainedTargetSlots.some(x=>x.type===8));
 // Literal byte splice independent of writer offset and formatter. The original line is unique.
 const literal='   1.000000E+03 1.400000E+01 1.751270E+12 0.000000E+00 0.000000E+00 0.000000E+00',i=b.indexOf(literal);
 assert.ok(i>0);assert.equal(b.indexOf(literal,i+1),-1);const offset=i+54,oldToken=' 0.000000E+00',newToken=' 3.000000E-01';
 assert.equal(b.slice(offset,offset+13),oldToken);const oracle=b.slice(0,offset)+newToken+b.slice(offset+13);
 const control={previewSha:preview.receiptSha256,selectedPairs:[{sourceNode:'4560',targetNode:'1000',confirmed:true}],commonGlobalAxesReviewed:true,acknowledged:true};
 const denied=await run('restraint_review_copy',{a,b,options,reviewCopy:{...control,commonGlobalAxesReviewed:false}});
 assert.ok(denied.error);assert.equal(denied.receipt,undefined);
 const copy=await call('restraint_review_copy',{a,b,options,reviewCopy:control});
 assert.equal(copy.status,'REVIEW_COPY_ONLY');assert.equal(copy.changes.length,1);assert.equal(copy.changes[0].byteOffset,offset);assert.equal(copy.changes[0].pointer,121);assert.equal(copy.changes[0].slot,1);assert.equal(copy.output_text,oracle);
 assert.equal(copy.postSha256,hash(oracle));assert.equal(hash(oracle.slice(0,offset)+oldToken+oracle.slice(offset+13)),targetSha);assert.equal(copy.undoSha256,targetSha);
 const parsed=inspectNativeProfile(oracle),oldSlots=restraintIndex(nativeB).get('1000'),newSlots=restraintIndex(parsed).get('1000');
 assert.deepEqual(newSlots.find(s=>s.type===8),oldSlots.find(s=>s.type===8));assert.equal(newSlots.find(s=>s.type===14).friction,.3);
 assert.deepEqual(parsed.nodes,nativeB.nodes);assert.equal(hash(A),sourceSha);assert.equal(hash(B),targetSha);
 const output={fixtureBasis:'Pinned S1/T',sourceSha,targetSha,sourceNodes:57,targetNodes:1619,sourceElements:56,targetElements:1614,sourceRestraintSlots:39,targetRestraintSlots:1258,activeTargetNodes:targets.length,separationMismatchMm:start.transform.separationMismatchMm,registrationStatus:start.transform.status,maxIndependentCoordinateErrorMm:maxError,originalCounts:start.candidates.counts,ledger:finalLedger,previewCounts:preview.counts,reviewCopy:{status:copy.status,change:copy.changes[0],postSha256:copy.postSha256,undoSha256:copy.undoSha256},authority:'TEST REVIEW ONLY; no owner physical approval or production write'};
 if(process.env.CII_E01_EVIDENCE)fs.writeFileSync(process.env.CII_E01_EVIDENCE,JSON.stringify(output,null,2)+'\n');
 console.log(JSON.stringify({...output,ledger:{sourceCount:57,anchorReferenceCount:2,counts:finalLedger.counts}}));
});
