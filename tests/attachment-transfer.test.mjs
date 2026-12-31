import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {inspectNativeProfile,parseSections,shaText} from '../core/native-profile.mjs';
import {restraintIndex,incomingRestraintReferences,restraintNodeCoexistenceAdmission} from '../core/restraint-transfer-review.mjs';
import {restraintLawCandidates,frictionCandidates,restraintCoexistenceAdmission} from '../core/restraint-transfer-postimage.mjs';
import {reviewedCandidates} from '../ui/mapping-review.mjs';
import {run} from './worker-smoke.mjs';
const a=fs.readFileSync(new URL('../benchmarks/method-c/S1.CII',import.meta.url),'utf8'),b=fs.readFileSync(new URL('../benchmarks/method-c/T.CII',import.meta.url),'utf8');
const call=async(kind,args)=>{const r=await run(kind,args);assert.ok(r.receipt,r.error);return r.receipt};
async function setup(src,dst,pairs,properties=['nodeAttachments'],direction='A_TO_B',anchors=[]){
 const h={sourceSha:await shaText(src),targetSha:await shaText(dst)},ps=pairs.map(([nodeA,nodeB])=>({nodeA,nodeB,...h,confirmed:true})),as=anchors.map(([source,target])=>({source,target,...h})),options={...h,confirmedPairs:ps,properties,direction,acknowledged:true};
 options.mappingReceipt=await call('compareC',{a:src,b:dst,options:{pairs:ps,anchors:as,tolerance:{x:100,y:100,z:100}}});
 const preview=await call('transfer_preview',{a:src,b:dst,options});return {options,preview};
}
const selection=(p,c)=>({previewSha:p.receiptSha256,commonGlobalAxesReviewed:true,acknowledged:true,selectedRows:[],selectedPairs:c.map(x=>({sourceNode:x.sourceNode,targetNode:x.targetNode,fields:x.fields.map(f=>f.property),confirmed:true}))});
const token=(text,node,field,value)=>{const q=restraintIndex(inspectNativeProfile(text)).get(node).find(r=>r.type===14),p=parseSections(text),line=p.headers.get('RESTRANT')+1+(q.pointer-1)*24+(q.slot-1)*4,i=2+13*field;p.lines[line]=p.lines[line].slice(0,i)+String(value).padStart(13,' ')+p.lines[line].slice(i+13);return p.lines.join(p.eol);};
test('Raw attachment-only S1/T review resolves actual +Y terms, preserves guides and exports changed slot with exact inverse',async()=>{
 const h={sourceSha:await shaText(a),targetSha:await shaText(b)},anchors=[['3870','870'],['4960','1060']],ps=anchors.map(([nodeA,nodeB])=>({nodeA,nodeB,...h,confirmed:true})),as=anchors.map(([source,target])=>({source,target,...h}));
 const first=await call('compareC',{a,b,options:{pairs:ps,anchors:as,tolerance:{x:100,y:100,z:100}}});
 const all=[...ps,...reviewedCandidates(first,ps,as,new Set()).accepted].map(x=>[x.nodeA,x.nodeB]);assert.equal(all.length,41);
 const {options,preview}=await setup(a,b,all,['nodeAttachments'],'A_TO_B',anchors);
 assert.equal(preview.rows.length,41);assert.equal(preview.rows.find(r=>r.source.node==='4960').status,'RESTRAINT_TERMS_EQUAL');
 const row=preview.rows.find(r=>r.source.node==='4560');assert.equal(row.status,'RESTRAINT_CHANGE_REVIEW');assert.ok(row.proposed.restraintReview.retainedTargetSlots.some(x=>x.type===8));assert.equal(row.nativeTransfer.eligible,false);
 assert.equal(preview.rows.filter(r=>r.status==='RESTRAINT_TERMS_EQUAL').length,31);const c=restraintLawCandidates(preview);assert.equal(c.length,1);
 const out=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:selection(preview,c)});assert.equal(out.output_text,token(b,'1000',4,'3.000000E-01'));assert.equal(out.undoSha256,h.targetSha);
 assert.equal(out.frictionChanges.length,1);assert.equal(out.restraintLawChanges.length,0);
 console.log(JSON.stringify({rows:41,status:preview.counts.byStatus,friction:out.frictionChanges.length,post:out.postSha256,undo:out.undoSha256}));
 // Including both property selectors cannot duplicate a native pair.
 const both=await call('transfer_preview',{a,b,options:{...options,properties:['nodeAttachments','nodeRestraints']}});assert.equal(restraintLawCandidates(both).length,1);assert.equal(frictionCandidates(both).length,1);
});
test('Explicit finite stiffness, gap and friction transfer across existing +Y pair; exact selected fields, byte-exact undo both ways',async()=>{
 const src=token(token(a,'4560',2,'20000'), '4560',3,'2'),dst=token(token(b,'1000',2,'10000'),'1000',3,'1');
 for(const direction of ['A_TO_B','B_TO_A']){
  const {options,preview}=await setup(src,dst,[['4560','1000']],['nodeAttachments'],direction);
  const c=restraintLawCandidates(preview);assert.equal(c.length,1);assert.deepEqual(c[0].fields.map(x=>x.property),['stiffness','gap','friction']);
  const request=selection(preview,c);
  for(const fields of [undefined,['friction'],['gap','friction'],['stiffness','gap','friction','node']]){
   const denied=await run('reviewed_transfer_copy',{a:src,b:dst,options,reviewCopy:{...request,selectedPairs:[{...request.selectedPairs[0],fields}]}});
   assert.ok(denied.error);assert.equal(denied.receipt,undefined);
  }
  const out=await call('reviewed_transfer_copy',{a:src,b:dst,options,reviewCopy:request});
  assert.equal(out.restraintLawChanges.length,2);assert.equal(out.frictionChanges.length,1);
  const original=direction==='A_TO_B'?dst:src;
  let expected=original;for(const x of [...out.restraintLawChanges,...out.frictionChanges]){assert.equal(expected.slice(x.byteOffset,x.byteOffset+13),x.oldToken);expected=expected.slice(0,x.byteOffset)+x.newToken+expected.slice(x.byteOffset+13);}
  assert.equal(out.output_text,expected);assert.equal(out.undoSha256,await shaText(original));const before=restraintIndex(inspectNativeProfile(original)).get(c[0].targetNode),after=restraintIndex(inspectNativeProfile(expected)).get(c[0].targetNode);assert.deepEqual(before.filter(r=>r.type!==14),after.filter(r=>r.type!==14));
 }
});
test('Rigid stiffness transition, zero/negative/nonrepresentable numeric terms and raw pointer requests are not native candidates',async()=>{
 for(const src of [token(a,'4560',2,'20000'), token(a,'4560',3,'-1'),token(a,'4560',3,'1E-400'),token(a,'4560',4,'1E-400')]){
  const {options,preview}=await setup(src,b,[['4560','1000']]);assert.deepEqual(restraintLawCandidates(preview),[]);
  const bad=await run('reviewed_transfer_copy',{a:src,b,options,reviewCopy:{previewSha:preview.receiptSha256,commonGlobalAxesReviewed:true,acknowledged:true,selectedRows:[0],selectedPairs:[]}});assert.ok(bad.error);
 }
});

test('Compound same-type different-CNODE slot is held consistently in both directions and selectors; clean bulk copy proceeds',async()=>{
 const orig=token(token(b,'1000',2,'10000'),'1000',3,'1'),src=token(token(a,'4560',2,'20000'),'4560',3,'2');
 const q=restraintIndex(inspectNativeProfile(orig)).get('1000').find(r=>r.type===14),p=parseSections(orig),at=p.headers.get('RESTRANT')+1+(q.pointer-1)*24+8;
 // This is an inactive slot in the real target's unique owner block.
 assert.equal(Number(p.lines[at].slice(2,15)),0);
 const compound=q.rawRows.slice();compound[0]=compound[0].slice(0,67)+'995'.padStart(13,' ')+compound[0].slice(80);p.lines.splice(at,4,...compound);
 const dst=p.lines.join(p.eol),model=inspectNativeProfile(dst);assert.ok(model.geometryOk);const inventory=restraintIndex(model);assert.equal(inventory.get('1000').filter(r=>r.type===14).length,2);assert.equal(inventory.get('1000').find(r=>r.cnode==='995').slot,3);
 for(const direction of ['A_TO_B','B_TO_A'])for(const properties of [['nodeAttachments'],['nodeRestraints'],['nodeAttachments','nodeRestraints']]){
  const {options,preview}=await setup(src,dst,[['4560','1000'],['5190','1115']],properties,direction);
  const held=preview.rows.filter(r=>r.source.node===(direction==='A_TO_B'?'4560':'1000'));assert.ok(held.length);
  for(const row of held){const sub=row.property==='nodeAttachments'?row.proposed.restraintReview:row.proposed;assert.ok(sub.actions.some(a=>a.status.startsWith('HOLD')&&a.reason.includes('Multiple native type-14')));assert.ok(row.warnings.join(' ').includes('compound restraint pair'));}
  const c=restraintLawCandidates(preview);assert.equal(c.length,1);assert.equal(c[0].targetNode,direction==='A_TO_B'?'1115':'5190');
  const request=selection(preview,c),bad=await run('reviewed_transfer_copy',{a:src,b:dst,options,reviewCopy:{...request,selectedPairs:[...request.selectedPairs,{sourceNode:direction==='A_TO_B'?'4560':'1000',targetNode:direction==='A_TO_B'?'1000':'4560',confirmed:true,fields:['stiffness','gap','friction']}]}});assert.ok(bad.error);assert.equal(bad.receipt,undefined);
  const out=await call('reviewed_transfer_copy',{a:src,b:dst,options,reviewCopy:request}),original=direction==='A_TO_B'?dst:src,heldNode=direction==='A_TO_B'?'1000':'4560';assert.equal(out.frictionChanges.length,1);assert.equal(out.restraintLawChanges.length,0);assert.equal(out.undoSha256,await shaText(original));
  assert.deepEqual(restraintIndex(inspectNativeProfile(out.output_text)).get(heldNode),restraintIndex(inspectNativeProfile(original)).get(heldNode));
  const x=out.frictionChanges[0];assert.equal(out.output_text,original.slice(0,x.byteOffset)+x.newToken+original.slice(x.byteOffset+13));
 }
 console.log('Compound native worker: both directions × raw/typed/both selectors, rejected atomic mixed selection, clean bulk exact output and undo.');
});

test('Overlapping and coupled companions on either side hold only the affected law group; clean copy and undo remain exact',async()=>{
 const src=token(token(a,'4560',2,'20000'),'4560',3,'2'),orig=token(token(b,'1000',2,'10000'),'1000',3,'1');
 const q=restraintIndex(inspectNativeProfile(orig)).get('1000').find(r=>r.type===14);
 const anchor=restraintIndex(inspectNativeProfile(a)).get('5229').find(r=>r.type===1);
 const replace=(row,i,v)=>row.slice(0,2+13*i)+String(v).padStart(13,' ')+row.slice(15+13*i);
 const variant=(type,cos,cnode=0,mu=0)=>{
  const p=parseSections(orig),at=p.headers.get('RESTRANT')+1+(q.pointer-1)*24+8;
  assert.equal(Number(p.lines[at].slice(2,15)),0);
  const rows=(type===1?anchor:q).rawRows.slice();rows[0]=replace(replace(replace(replace(rows[0],0,1000),1,type),5,cnode),4,mu);
  for(let i=0;i<3;i++)rows[1]=replace(rows[1],i,cos[i]);
  p.lines.splice(at,4,...rows);return p.lines.join(p.eol);
 };
 for(const [type,cos,cnode,mu] of [[3,[0,1,0]],[1,[0,0,0]],[17,[0,1,0]],[8,[0,1,0]],[2,[1,0,0],995],[8,[1,0,0],0,0.3],[99,[1,0,0]]]){
  const dst=variant(type,cos,cnode,mu);
  for(const direction of ['A_TO_B','B_TO_A'])for(const properties of (type===1||type===3||type===17?[['nodeAttachments'],['nodeRestraints'],['nodeAttachments','nodeRestraints']]:[['nodeAttachments']])){
   const {options,preview}=await setup(src,dst,[['4560','1000'],['5190','1115']],properties,direction);
   const held=preview.rows.filter(r=>r.source.node===(direction==='A_TO_B'?'4560':'1000'));
   for(const row of held){const sub=row.property==='nodeAttachments'?row.proposed.restraintReview:row.proposed;assert.ok(sub.actions.some(a=>a.source.type===14&&a.status.startsWith('HOLD')&&a.reason.includes('compound restraint pair')));}
   const c=restraintLawCandidates(preview);assert.equal(c.length,1);assert.equal(c[0].targetNode,direction==='A_TO_B'?'1115':'5190');
   const request=selection(preview,c),unsafe={sourceNode:direction==='A_TO_B'?'4560':'1000',targetNode:direction==='A_TO_B'?'1000':'4560',confirmed:true,fields:['stiffness','gap','friction']};
   for(const selectedPairs of [[unsafe],[...request.selectedPairs,unsafe]]){
    const bad=await run('reviewed_transfer_copy',{a:src,b:dst,options,reviewCopy:{...request,selectedPairs}});assert.ok(bad.error);assert.equal(bad.receipt,undefined);
   }
   const out=await call('reviewed_transfer_copy',{a:src,b:dst,options,reviewCopy:request}),original=direction==='A_TO_B'?dst:src,heldNode=direction==='A_TO_B'?'1000':'4560';assert.equal(out.frictionChanges.length,1);assert.equal(out.restraintLawChanges.length,0);assert.equal(out.undoSha256,await shaText(original));
   assert.deepEqual(restraintIndex(inspectNativeProfile(out.output_text)).get(heldNode),restraintIndex(inspectNativeProfile(original)).get(heldNode));
   const x=out.frictionChanges[0];assert.equal(out.output_text,original.slice(0,x.byteOffset)+x.newToken+original.slice(x.byteOffset+13));
  }
 }
});

test('Single companion policy checks axes, type, CNODE, friction and exact owner evidence rather than merely counting slots',()=>{
 const [rest,guide]=restraintIndex(inspectNativeProfile(b)).get('1000');
 const change=(r,type,cos,cnode=0,friction=0)=>{
  const q=structuredClone(r);q.type=type;q.cos=cos;q.cnode=cnode?String(cnode):null;q.friction=friction;
  for(const [i,v] of [[1,type],[4,friction],[5,cnode]])q.rawFields[i]=String(v).padStart(13,' ');
  q.rawRows[0]=q.rawRows[0].slice(0,2)+q.rawFields.join('');q.rawRows[1]='  '+cos.map(v=>String(v).padStart(13,' ')).join('');return q;
 };
 for(const q of [guide,change(guide,2,[1,0,0]),change(guide,4,[0,0,1]),change(guide,9,[0,0,1])])assert.equal(restraintCoexistenceAdmission([rest],[rest,q]),null);
 for(const q of [change(guide,1,[0,0,0]),change(guide,3,[0,1,0]),change(guide,17,[0,1,0]),change(guide,8,[0,1,0]),change(guide,8,[1,0,0],995),change(guide,8,[1,0,0],0,0.3),change(guide,99,[1,0,0]),{...guide,incidentOwner:false},{...guide,rawRows:[guide.rawRows[0],guide.rawRows[1],'malformed',guide.rawRows[3]]}]){
  assert.match(restraintCoexistenceAdmission([rest],[rest,q]),/compound restraint pair/);
  assert.match(restraintCoexistenceAdmission([rest,q],[rest]),/compound restraint pair/);
 }
 assert.match(restraintCoexistenceAdmission([rest],[rest,guide,change(guide,9,[1,0,0])]),/Multiple companion slots/);
});

test('Incoming CNODE references on either mapped side hold only the affected pair, no held or mixed native output',async()=>{
 const src=token(token(a,'4560',2,'20000'),'4560',3,'2'),dst=token(token(b,'1000',2,'10000'),'1000',3,'1');
 for(const [label,ss,tt,ref,referenced] of [['source',token(src,'5140',5,'4560'),dst,'5140','4560'],['target',src,token(dst,'685',5,'1000'),'685','1000']]){
  for(const direction of ['A_TO_B','B_TO_A'])for(const properties of [['nodeAttachments'],['nodeRestraints'],['nodeAttachments','nodeRestraints']]){
   const {options,preview}=await setup(ss,tt,[['4560','1000'],['5190','1115']],properties,direction);
   const held=preview.rows.filter(r=>r.source.node===(direction==='A_TO_B'?'4560':'1000'));
   for(const row of held){
    const review=row.property==='nodeAttachments'?row.proposed.restraintReview:row.proposed,before=row.property==='nodeAttachments'?row.before.restraintReview:row.before;
    assert.ok(review.actions.some(a=>a.source.type===14&&a.status.startsWith('HOLD')&&a.reason.includes('Incoming CNODE')));
    const edge=(review.incomingCnodeReferences??before.incomingCnodeReferences)[0];assert.equal(edge.node,ref);assert.equal(edge.cnode,referenced);assert.ok(edge.pointer>0&&edge.slot>0&&edge.rawCnodeToken.length===13);
   }
   const c=restraintLawCandidates(preview);assert.equal(c.length,1);assert.equal(c[0].targetNode,direction==='A_TO_B'?'1115':'5190');
   const request=selection(preview,c),unsafe={sourceNode:direction==='A_TO_B'?'4560':'1000',targetNode:direction==='A_TO_B'?'1000':'4560',confirmed:true,fields:['stiffness','gap','friction']};
   for(const selectedPairs of [[unsafe],[...request.selectedPairs,unsafe]]){
    const bad=await run('reviewed_transfer_copy',{a:ss,b:tt,options,reviewCopy:{...request,selectedPairs}});assert.ok(bad.error);assert.equal(bad.receipt,undefined);
   }
   const out=await call('reviewed_transfer_copy',{a:ss,b:tt,options,reviewCopy:request}),original=direction==='A_TO_B'?tt:ss;assert.equal(out.frictionChanges.length,1);assert.equal(out.undoSha256,await shaText(original));const x=out.frictionChanges[0];assert.equal(out.output_text,original.slice(0,x.byteOffset)+x.newToken+original.slice(x.byteOffset+13));
  }
 }
 // A remote CNODE outside the selected pair does not disqualify the file.
 const tt=token(dst,'685',5,'995');
 for(const direction of ['A_TO_B','B_TO_A']){
  const {options,preview}=await setup(src,tt,[['4560','1000'],['5190','1115']],['nodeAttachments','nodeRestraints'],direction);
  const c=restraintLawCandidates(preview);assert.equal(c.length,2);const out=await call('reviewed_transfer_copy',{a:src,b:tt,options,reviewCopy:selection(preview,c)}),original=direction==='A_TO_B'?tt:src;
  assert.equal(out.restraintLawChanges.length,2);assert.equal(out.frictionChanges.length,2);assert.equal(out.undoSha256,await shaText(original));
 }
});

test('Reverse index keeps immutable referring slot provenance independent of primary slots, handles duplicate/non-Y/self-loop and lexical identities',()=>{
 const original=inspectNativeProfile(b),base=restraintIndex(original),r=base.get('685').find(x=>x.type===14),t=base.get('1000').find(x=>x.type===14);
 assert.equal(incomingRestraintReferences(base,'1000').length,0);
 const replace=(row,i,v)=>row.slice(0,2+13*i)+String(v).padStart(13,' ')+row.slice(15+13*i);
 // Build synthetic native model clone from actual raw owner rows; both
 // owner and mapped node IDs are existing physical nodes.
 const change=(opts)=>{const model=structuredClone(original);for(const [record,field,v] of opts)for(const o of model.owners.filter(o=>o.family==='RESTRANT'&&o.pointer===record.pointer)){const at=(record.slot-1)*4;o.rawRows[at]=replace(o.rawRows[at],field,v);}return restraintIndex(model);};
 for(const type of [1,2,5,8,17,99]){
  const ix=change([[r,1,type],[r,5,'1000']]),incoming=incomingRestraintReferences(ix,'1000');
  assert.equal(ix.get('1000').length,base.get('1000').length);assert.equal(incoming.length,1);assert.equal(incoming[0].type,type);assert.equal(incoming[0].node,'685');assert.ok(Object.isFrozen(incoming)&&Object.isFrozen(incoming[0])&&Object.isFrozen(incoming[0].ownerElements));assert.match(restraintNodeCoexistenceAdmission(base,ix,'1000','1000'),/Incoming CNODE/);
 }
 const duplicate=change([[r,5,'1000'],[t,5,'1000']]);assert.equal(incomingRestraintReferences(duplicate,'1000').length,2);
 assert.match(restraintNodeCoexistenceAdmission(duplicate,base,'1000','1000'),/2 reference/);
 const unrelated=change([[r,5,'995']]);assert.equal(incomingRestraintReferences(unrelated,'1000').length,0);assert.equal(restraintNodeCoexistenceAdmission(base,unrelated,'1000','1000'),null);
 for(const value of ['1E-400','0.000001','1000.1','-1','1E+99'])assert.throws(()=>change([[r,5,value]]),/Invalid exact native restraint type\/CNODE identity/);
 for(const value of ['0','-0','0E-400','0.000000E+00'])assert.equal(incomingRestraintReferences(change([[r,5,value]]),'1000').length,0);
 for(const value of ['1000','1E3','1.0000D+03'])assert.equal(incomingRestraintReferences(change([[r,5,value]]),'1000').length,1);
 // Missing or conflicting owner record evidence cannot be accepted.
 const ambiguous=structuredClone(original),owner=ambiguous.owners.find(o=>o.family==='RESTRANT'&&o.pointer===r.pointer),other=structuredClone(owner);other.rawRows[(r.slot-1)*4]=replace(other.rawRows[(r.slot-1)*4],5,'1000');ambiguous.owners.push(other);assert.throws(()=>restraintIndex(ambiguous),/Conflicting restraint owner records/);
});
test('Reverse restraint indexing at 10k and 50k active slots uses one parse pass and constant-time mapped lookup',()=>{
 for(const n of [10000,50000]){
  const model={nodes:Array.from({length:n+1},(_,i)=>({id:String(i+1)})),owners:[]};
  const fixed=values=>'  '+values.map(v=>String(v).padStart(13,' ')).join('');
  for(let i=1;i<=n;i++){const active=[fixed([i,14,100,0,0,i===n?1:i+1]),fixed([0,1,0]),'           0 ','           0 '],inactive=[fixed([0,0,0,0,0,0]),fixed([0,0,0]),'           0 ','           0 '];model.owners.push({family:'RESTRANT',pointer:i,from:String(i),to:String(i+1),element:i,rawRows:[...active,...inactive,...inactive,...inactive,...inactive,...inactive]});}
  const t=performance.now(),ix=restraintIndex(model),indexMs=performance.now()-t,q=performance.now();let refs=0;
  for(let i=1;i<=n;i++)refs+=incomingRestraintReferences(ix,String(i)).length;
  assert.equal(refs,n);assert.equal(ix.size,n);console.log(JSON.stringify({reverseCnodeScale:n,indexMs,lookupMs:performance.now()-q,refs}));
 }
});
