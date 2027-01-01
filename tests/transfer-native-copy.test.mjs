import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {shaText,inspectNativeProfile,parseSections} from '../core/native-profile.mjs';
import {reviewedCandidates} from '../ui/mapping-review.mjs';
import {reviewedNativeCandidates,transferMemberCandidates} from '../core/transfer-preview.mjs';
import {frictionCandidates} from '../core/restraint-transfer-postimage.mjs';
import {restraintIndex} from '../core/restraint-transfer-review.mjs';
import {run} from './worker-smoke.mjs';
import {nativeChangeCsv} from '../core/transfer-evidence-export.mjs';
import {readCsv} from './transfer-evidence-csv.mjs';
const read=f=>fs.readFileSync(new URL('../benchmarks/method-c/'+f,import.meta.url),'utf8'),a=read('S1.CII'),b=read('T.CII');
const call=async(kind,args)=>{const r=await run(kind,args);assert.ok(r.receipt,r.error);return r.receipt};
async function scenario(src=a,dst=b,direction='A_TO_B'){
 const h={sourceSha:await shaText(src),targetSha:await shaText(dst)},pairs=[['3870','870'],['4960','1060']].map(([nodeA,nodeB])=>({nodeA,nodeB,...h,confirmed:true})),anchors=pairs.map(p=>({source:p.nodeA,target:p.nodeB,...h})),tolerance={x:100,y:100,z:100};
 const first=await call('compareC',{a:src,b:dst,options:{anchors,pairs,tolerance}});
 const chosen=[...pairs,...reviewedCandidates(first,pairs,anchors,new Set()).accepted.map(p=>({...p,...h,confirmed:true}))];
 const mappingReceipt=await call('compareC',{a:src,b:dst,options:{anchors,pairs:chosen,tolerance}});
 const members=transferMemberCandidates(inspectNativeProfile(src),inspectNativeProfile(dst),chosen);
 const confirmedMembers=members.filter(q=>q.status==='UNIQUE_ENDPOINT_MEMBER_REVIEW').map(q=>({elementA:q.elementA,elementB:q.elementB,confirmed:true}));
 const options={...h,mappingReceipt,confirmedPairs:chosen,confirmedMembers,properties:['nodeName','nodeRestraints','nodeAttachments','temperature1','temperature2','temperature3','pressure1','insulation_thickness','insulationDensity','fluidDensity','diameter','wall_thickness','materialId','memberAttachments'],acknowledged:true,direction};
 const preview=await call('transfer_preview',{a:src,b:dst,options});
 return {options,preview,reviewCopy:{previewSha:preview.receiptSha256,selectedRows:reviewedNativeCandidates(preview).map(x=>x.row),selectedPairs:frictionCandidates(preview).map(x=>({...x,confirmed:true})),commonGlobalAxesReviewed:true,acknowledged:true}};
}
const stripNames=e=>{const {fromName,toName,pointers,...r}=e;return {...r,pointers:pointers.map((p,i)=>i===11?0:p)}};
test('S1/T: 41 mappings, 38 whole members, one actual combined native copy; 29 names, 87 explicit member fields, one friction change',async()=>{
 const {options,preview,reviewCopy}=await scenario();
 assert.equal(preview.counts.pairs,41);assert.equal(preview.counts.members,38);
 assert.equal(reviewedNativeCandidates(preview).filter(x=>x.kind==='name').length,29);
 assert.equal(reviewedNativeCandidates(preview).filter(x=>x.kind==='member').length,87);
 assert.equal(frictionCandidates(preview).length,1);
 for(const row of preview.rows.filter(r=>['diameter','wall_thickness','materialId','nodeAttachments','memberAttachments'].includes(r.property)))assert.equal(row.nativeTransfer?.eligible,false);
 const out=await call('reviewed_transfer_copy',{a,b,options,reviewCopy});
 assert.equal(out.nameChanges.length,29);assert.equal(out.memberChanges.length,87);assert.equal(out.frictionChanges.length,1);
 const schedule=readCsv(nativeChangeCsv(out));assert.equal(schedule.length,117);assert.equal(schedule.filter(x=>x.kind==='NAME').length,29);assert.equal(schedule.filter(x=>x.kind==='MEMBER').length,87);assert.equal(schedule.filter(x=>x.kind==='RESTRAINT').length,1);assert.ok(schedule.every(x=>x.post_sha===out.postSha256&&x.undo_sha===out.undoSha256));
 const originalLines=b.split(/\r?\n/);for(const x of schedule.filter(x=>x.kind==='MEMBER'))assert.equal(originalLines[Number(x.native_line_1based)-1].slice(Number(x.column_start_0based),Number(x.column_end_exclusive)),x.old_fixed_token);
 for(const x of schedule.filter(x=>x.kind==='NAME'))assert.equal(x.after,out.nameChanges.find(n=>String(n.findNode)===x.target_node).replaceName);
 assert.equal(out.proposalCoverage.restraintLedgerRowsAffected,2);assert.equal(out.proposalCoverage.rawAttachmentRowsStillReviewOnly,1);console.log(JSON.stringify({combinedChangeSchedule:{rows:schedule.length,names:29,memberFields:87,restraintFields:1,post:out.postSha256,undo:out.undoSha256}}));
 assert.equal(out.undoSha256,await shaText(b));assert.equal(out.postSha256,await shaText(out.output_text));
 const before=inspectNativeProfile(b),after=inspectNativeProfile(out.output_text);assert.ok(after.geometryOk);assert.deepEqual(before.frames,after.frames);
 const rows=reviewedNativeCandidates(preview),map=new Map(rows.filter(x=>x.kind==='name').map(x=>[x.target.node,x.proposed]));
 for(const n of after.nodes){const old=before.nodes.find(p=>p.id===n.id);assert.equal(n.nodeName,map.get(n.id)??old.nodeName);}
 const intended=structuredClone(before.elements.map(stripNames));
 for(const e of out.memberChanges){const src=inspectNativeProfile(a).elements[e.sourceElement].engineeringProperties[e.property];const t=intended[e.targetElement];t.rawFields[src.index]=src.raw;t.engineeringProperties[e.property]=src;if(src.index<=11||src.index===18)t.resolvedProperties[e.property]=src.raw;}
 assert.deepEqual(after.elements.map(stripNames),intended);
 const slot=restraintIndex(after).get('1000');assert.equal(slot.find(x=>x.type===14).friction,.3);assert.deepEqual(slot.filter(x=>x.type!==14),restraintIndex(before).get('1000').filter(x=>x.type!==14));
 // Independent exact undo from exported inverse witnesses.
 const p=parseSections(out.output_text),u=out.nameUndo;
 if(u.insertedLines.length)assert.deepEqual(p.lines.splice(u.insertionLine-1,u.insertedLines.length),u.insertedLines);
 for(const e of u.changedLines){assert.equal(p.lines[e.line-1],e.newLine);p.lines[e.line-1]=e.oldLine;}
 for(const e of out.memberChanges){const line=p.lines[e.row-1];assert.equal(line.slice(e.start,e.end),e.newToken);p.lines[e.row-1]=line.slice(0,e.start)+e.oldToken+line.slice(e.end);}
 let restored=p.lines.join(p.eol);for(const e of out.frictionChanges){assert.equal(restored.slice(e.byteOffset,e.byteOffset+13),e.newToken);restored=restored.slice(0,e.byteOffset)+e.oldToken+restored.slice(e.byteOffset+13);}
 assert.equal(restored,b);assert.equal(out.status,'REVIEW_COPY_ONLY');console.log(JSON.stringify({names:29,members:87,friction:1,pairs:41,wholeMembers:38,postSha:out.postSha256,undoSha:out.undoSha256}));
});
test('Composite writer rejects raw/geometry/material proposals, duplicate selection, stale issuance and missing copy acknowledgement',async()=>{
 const {options,preview,reviewCopy}=await scenario();const denied=preview.rows.findIndex(r=>r.property==='nodeAttachments');
 const good=reviewCopy.selectedRows[0];
 for(const patch of [{selectedRows:[denied]},{selectedRows:[good,good]},{selectedRows:[-1]},{acknowledged:false},{previewSha:'fake'},{commonGlobalAxesReviewed:false}]){
  const r=await run('reviewed_transfer_copy',{a,b,options,reviewCopy:{...reviewCopy,...patch}});assert.ok(r.error,JSON.stringify(patch));assert.equal(r.receipt,undefined);
 }
 const reverse=await call('transfer_preview',{a,b,options:{...options,direction:'B_TO_A'}});
 const stale=await run('reviewed_transfer_copy',{a,b,options,reviewCopy});assert.ok(stale.error);
 const reverseRows=reviewedNativeCandidates(reverse).filter(x=>x.kind==='name').slice(0,2);
 if(reverseRows.length){const r=await call('reviewed_transfer_copy',{a,b,options:{...options,direction:'B_TO_A'},reviewCopy:{previewSha:reverse.receiptSha256,selectedRows:reverseRows.map(x=>x.row),acknowledged:true}});assert.equal(r.undoSha256,await shaText(a));assert.equal(r.nameChanges.length,reverseRows.length);}
});
// Real explicit member input: make the succeeding target temperature token
// inherit the preceding field, which must hold the preceding edit.
test('Native member dependency is held rather than changing unselected carry-forward values',async()=>{
 const first=await scenario(),candidate=reviewedNativeCandidates(first.preview).find(x=>x.property==='temperature2');
 assert.ok(candidate);
 const p=parseSections(b),i=candidate.target.element+1,row=p.headers.get('ELEMENTS')+1+15*i+1,start=2+4*13;
 // temperature2 index 10: second row, fifth 13-character field.
 p.lines[row]=p.lines[row].slice(0,start)+String(-1.0101).padStart(13,' ')+p.lines[row].slice(start+13);
 const t=p.lines.join(p.eol),r=await scenario(a,t),held=r.preview.rows.find(x=>x.property==='temperature2'&&x.target.element===candidate.target.element);
 assert.equal(held.nativeTransfer.eligible,false);assert.match(held.nativeTransfer.reason,/Following native row/);
});
test('Qualified Names writer allocates absent target name slots without changing unrelated native records, V11 and V14',async()=>{
 const names=await import('../ports/names/core.mjs');
 for(const fixture of ['../benchmarks/compare-source/BM_CII_SOURCE.CII','../benchmarks/private/BM_CII.CII']){
  const target=fs.readFileSync(new URL(fixture,import.meta.url),'utf8'),t=await names.loadNameSource(new TextEncoder().encode(target)),rows=[{id:'synthetic-name',findNode:'20',replaceName:'TRANSFER_NEW20'}],plan=await names.generateNodal(t,rows);
  const s=await names.validateNodal(t,rows,plan,['synthetic-name']),source=new TextDecoder().decode(s.bytes),h={sourceSha:await shaText(source),targetSha:await shaText(target)},pairs=[{nodeA:'20',nodeB:'20',...h,confirmed:true}];
  const mappingReceipt=await call('compareC',{a:source,b:target,options:{pairs}}),options={...h,mappingReceipt,confirmedPairs:pairs,properties:['nodeName'],acknowledged:true};
  const preview=await call('transfer_preview',{a:source,b:target,options}),eligible=reviewedNativeCandidates(preview);
  assert.equal(eligible.length,1);
  const out=await call('reviewed_transfer_copy',{a:source,b:target,options,reviewCopy:{previewSha:preview.receiptSha256,selectedRows:[eligible[0].row],acknowledged:true}});
  assert.ok(out.nameUndo.insertedLines.length>0);assert.equal(out.output_text,source);assert.equal(out.undoSha256,h.targetSha);
 }
});
test('Exact member token lexical admission rejects nonzero source underflow before a native write',async()=>{
 const first=await scenario(),candidate=reviewedNativeCandidates(first.preview).find(x=>x.property==='fluidDensity'),p=parseSections(a);
 const idx=31,row=p.headers.get('ELEMENTS')+1+15*candidate.source.element+Math.floor(idx/6),start=2+(idx%6)*13;
 p.lines[row]=p.lines[row].slice(0,start)+'1E-999'.padStart(13,' ')+p.lines[row].slice(start+13);
 const src=p.lines.join(p.eol),{preview}=await scenario(src,b),held=preview.rows.find(x=>x.property==='fluidDensity'&&x.source.element===candidate.source.element);
 assert.equal(held.nativeTransfer.eligible,false);assert.match(held.nativeTransfer.reason,/fixed-field witness/);
});
