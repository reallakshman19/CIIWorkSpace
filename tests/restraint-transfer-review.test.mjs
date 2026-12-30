import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectNativeProfile,shaText,parseSections} from '../core/native-profile.mjs';
import {restraintIndex,reviewRestraints} from '../core/restraint-transfer-review.mjs';
import {reviewedCandidates} from '../ui/mapping-review.mjs';
import {run} from './worker-smoke.mjs';
const a=readFileSync(new URL('../benchmarks/method-c/S1.CII',import.meta.url),'utf8'),b=readFileSync(new URL('../benchmarks/method-c/T.CII',import.meta.url),'utf8');
const A=inspectNativeProfile(a),B=inspectNativeProfile(b),ai=restraintIndex(A),bi=restraintIndex(B);
const review=(x,y)=>reviewRestraints({sourceModel:A,targetModel:B,sourceIndex:ai,targetIndex:bi,sourceNode:x,targetNode:y,frameStatus:'TWO_ANCHORS / TWIST_UNDETERMINED'});
test('Exact native S1/T anchor support review retains target guide, zero and raw stiffness sentinel',()=>{
 assert.equal([...ai.values()].flat().length,39);assert.equal([...bi.values()].flat().length,1258);
 const row=review('4960','1060');assert.equal(row.proposed.actions[0].status,'RAW_LAW_EQUAL_REVIEW_ONLY');
 assert.equal(row.proposed.owners[0].stiffness,1751270000000);assert.equal(row.proposed.owners[0].gap,0);assert.equal(row.proposed.owners[0].friction,.3);
 const x=review('3870','870');assert.equal(x.proposed.actions[0].status,'RAW_LAW_EQUAL_REVIEW_ONLY');assert.equal(x.proposed.retainedTargetSlots[0].type,8);assert.equal(x.writeAuthority,'NONE');
 const y=review('4560','1000');assert.equal(y.proposed.actions[0].status,'CONDITIONAL_EXISTING_SLOT_CHANGE');assert.deepEqual(y.proposed.actions[0].changedFields,['friction']);assert.equal(y.before.owners[0].friction,0);assert.equal(y.proposed.owners[0].friction,.3);assert.ok(y.proposed.retainedTargetSlots.some(o=>o.type===8));assert.equal(y.writeAuthority,'NONE');
 const no=review('4060','905');assert.equal(no.proposed.actions.length,0);assert.ok(no.warnings.some(w=>w.includes('no inferred deletion')));
});
test('Qualification-only existing-slot postimage changes exactly the friction token and nothing else',async()=>{
 const q=review('4560','1000').proposed.actions[0];assert.equal(q.status,'CONDITIONAL_EXISTING_SLOT_CHANGE');
 // This is an isolated test oracle, not an application writer or owner-authorized physical mapping.
 const p=parseSections(b),line=p.headers.get('RESTRANT')+1+(q.target.pointer-1)*24+(q.target.slot-1)*4;assert.equal(p.lines[line],q.target.rawRows[0]);
 const field=4,start=2+field*13,end=start+13,prior=p.lines[line];p.lines[line]=prior.slice(0,start)+q.source.rawFields[field]+prior.slice(end);
 const output=p.lines.join(p.eol),Q=inspectNativeProfile(output),after=restraintIndex(Q);
 assert.ok(Q.geometryOk);assert.deepEqual(Q.counts,B.counts);assert.deepEqual(Q.elements,B.elements);assert.deepEqual(Q.nodes,B.nodes);assert.deepEqual(Q.seeds,B.seeds);
 const beforeLines=parseSections(b).lines,afterLines=parseSections(output).lines;
 assert.deepEqual(beforeLines.map((v,i)=>v!==afterLines[i]?i:-1).filter(i=>i>=0),[line]);assert.equal(afterLines[line].slice(0,start),prior.slice(0,start));assert.equal(afterLines[line].slice(end),prior.slice(end));
 const changed=after.get('1000').find(x=>x.pointer===q.target.pointer&&x.slot===q.target.slot);assert.equal(changed.friction,.3);
 assert.deepEqual(after.get('1000').filter(x=>x.type!==14),bi.get('1000').filter(x=>x.type!==14));
 p.lines[line]=prior;assert.equal(p.lines.join(p.eol),b);assert.equal(await shaText(p.lines.join(p.eol)),await shaText(b));
});
test('Worker-issued 41-pair review: native restraints separate from names, no output or write authority',async()=>{
 const h={sourceSha:await shaText(a),targetSha:await shaText(b)},pairs=[{nodeA:'4960',nodeB:'1060',...h},{nodeA:'3870',nodeB:'870',...h}],anchors=[...pairs].reverse().map(p=>({source:p.nodeA,target:p.nodeB,...h}));
 const first=await run('compareC',{a,b,options:{anchors,pairs,tolerance:{x:100,y:100,z:100}}});assert.equal(first.error,undefined);
 const all=[...pairs,...reviewedCandidates(first.receipt,pairs,anchors,new Set()).accepted.map(p=>({...p,...h}))];assert.equal(all.length,41);
 const q=await run('compareC',{a,b,options:{anchors,pairs:all,tolerance:{x:100,y:100,z:100}}});assert.equal(q.error,undefined);
 const t=await run('transfer_preview',{a,b,options:{...h,mappingReceipt:q.receipt,confirmedPairs:all.map(p=>({...p,confirmed:true})),properties:['nodeName','nodeRestraints'],direction:'A_TO_B',acknowledged:true}});assert.equal(t.error,undefined,t.error);
 const r=t.receipt;assert.equal(r.counts.rows,82);assert.equal(r.write_authority,'NONE');assert.equal(r.output_text,undefined);
 const rs=r.rows.filter(x=>x.property==='nodeRestraints'),sources=rs.flatMap(x=>x.proposed.owners??[]),actions=rs.flatMap(x=>x.proposed.actions??[]);
 assert.equal(sources.length,32);assert.equal(actions.filter(x=>x.status==='CONDITIONAL_EXISTING_SLOT_CHANGE').length,1);assert.equal(actions.find(x=>x.status==='CONDITIONAL_EXISTING_SLOT_CHANGE').target.node,'1000');assert.equal(actions.filter(x=>x.status==='RAW_LAW_EQUAL_REVIEW_ONLY').length,31);assert.equal(r.rows.filter(x=>x.property==='nodeName'&&x.proposed.value).length,32);
 assert.equal(await shaText(a),h.sourceSha);assert.equal(await shaText(b),h.targetSha);
 console.log(JSON.stringify({mapped:41,nativeRestraints:32,rawLawEqual:31,conditionalFriction:1,names:32,sourceUnmapped:16,writeAuthority:r.write_authority}));
});
test('Duplicate slots, CNODE, mismatched units or unsupported type remain held without deletion',()=>{
 const source=ai.get('4560')[0],target=bi.get('1000').find(x=>x.type===14);
 const base={sourceModel:A,targetModel:B,sourceIndex:new Map([['4560',[source]]]),targetIndex:new Map([['1000',[target]]]),sourceNode:'4560',targetNode:'1000'};
 for(const override of [{targetIndex:new Map([['1000',[target,{...target,slot:2}]]])},{sourceIndex:new Map([['4560',[{...source,cnode:'1'}]]])},{targetModel:{...B,units:['different']}},{sourceIndex:new Map([['4560',[{...source,type:1}]]])},{targetIndex:new Map()}])assert.equal(reviewRestraints({...base,...override}).proposed.actions[0].status,'HOLD_UNQUALIFIED_OR_MISSING_SLOT');
});
