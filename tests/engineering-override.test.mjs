import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {shaText,inspectNativeProfile,parseSections} from '../core/native-profile.mjs';
import {reviewedCandidates} from '../ui/mapping-review.mjs';
import {transferMemberCandidates} from '../core/transfer-preview.mjs';
import {restraintIndex} from '../core/restraint-transfer-review.mjs';
import {run} from './worker-smoke.mjs';
const save=(name,r)=>{if(process.env.OVERRIDE_EVIDENCE_DIR){fs.mkdirSync(process.env.OVERRIDE_EVIDENCE_DIR,{recursive:true});fs.writeFileSync(process.env.OVERRIDE_EVIDENCE_DIR+'/'+name+'.CII',r.output_text);fs.writeFileSync(process.env.OVERRIDE_EVIDENCE_DIR+'/'+name+'.json',JSON.stringify(r,null,2));}};
const read=f=>fs.readFileSync(new URL('../benchmarks/'+f,import.meta.url),'utf8'),a=read('method-c/S1.CII'),b=read('method-c/T.CII');
const call=async(kind,args)=>{const r=await run(kind,args);assert.ok(r.receipt,r.error);return r.receipt};
async function setup(a,b,pairs,props,direction='B_TO_A',anchors=[]){
 const h={sourceSha:await shaText(a),targetSha:await shaText(b)},ps=pairs.map(([nodeA,nodeB])=>({nodeA,nodeB,...h,confirmed:true})),as=anchors.map(([source,target])=>({source,target,...h}));
 const mappingReceipt=await call('compareC',{a,b,options:{pairs:ps,anchors:as,tolerance:{x:100,y:100,z:100}}});
 const confirmedMembers=transferMemberCandidates(inspectNativeProfile(a),inspectNativeProfile(b),ps).filter(q=>q.status==='UNIQUE_ENDPOINT_MEMBER_REVIEW').map(q=>({elementA:q.elementA,elementB:q.elementB,confirmed:true}));
 const options={...h,mappingReceipt,confirmedPairs:ps,confirmedMembers,properties:props,acknowledged:true,direction};
 const preview=await call('transfer_preview',{a,b,options});
 return {preview,options};
}
const request=(p,rows)=>({previewSha:p.receiptSha256,overrideSelections:rows,overrideAcknowledged:true,commonGlobalAxesReviewed:true});
async function approve(a,b,options,p,rows){const args=request(p,rows),plan=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...args,overridePhase:'preview'}});assert.equal(plan.output_text,undefined);assert.equal(plan.status,'PREVIEW_ONLY');const out=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...args,overridePlanId:plan.overridePlanId}});assert.equal(out.postSha256,plan.postSha256);return out;}
test('Real S1/T B→A: exact missing +Y, orthogonal type8 addition; equal pair retained; explicit wall and custom wall changes',async()=>{
 const h={sourceSha:await shaText(a),targetSha:await shaText(b)},anchors=[['3870','870'],['4960','1060']],ps=anchors.map(([nodeA,nodeB])=>({nodeA,nodeB,...h,confirmed:true})),as=anchors.map(([source,target])=>({source,target,...h}));
 const first=await call('compareC',{a,b,options:{pairs:ps,anchors:as,tolerance:{x:100,y:100,z:100}}});
 const all=[...ps,...reviewedCandidates(first,ps,as,new Set()).accepted].map(x=>[x.nodeA,x.nodeB]);
 const {preview,options}=await setup(a,b,all,['wall_thickness','nodeAttachments'],'B_TO_A',anchors);
 const cs=preview.engineeringOverrides;
 console.log('Benchmark',JSON.stringify({rows:preview.counts,override:cs.map(x=>[x.kind,x.target.node??x.target.element,x.actions,x.before,x.proposed])}));
 const plus=cs.find(c=>c.target.node==='3790'&&c.actions.includes('add')),guide=cs.find(c=>c.target.node==='3870'&&c.sourceSlot?.type===8),wall=cs.find(c=>c.kind==='wall'&&c.actions.includes('source'));
 assert.ok(plus&&guide&&wall);assert.ok(!cs.some(c=>c.target.node==='4960'));
 for(const selections of [[{id:plus.id,action:'add'},{id:guide.id,action:'add'},{id:wall.id,action:'source'}],[{id:wall.id,action:'custom',value:'19'}]]){
  const r=await approve(a,b,options,preview,selections);
  const m=inspectNativeProfile(r.output_text);assert.ok(m.geometryOk);assert.equal(r.undoSha256,await shaText(a));
  if(selections.length>1){const ix=restraintIndex(m);assert.equal(ix.get('3790').length,1);assert.equal(ix.get('3790')[0].type,14);assert.deepEqual(ix.get('3870').map(x=>x.type).sort((a,b)=>a-b),[8,14]);assert.equal(m.elements[wall.target.element].wall,wall.proposed);}
  else assert.equal(m.elements[wall.target.element].wall,19);
  save(selections.length>1?'S1-T-explicit-wall-plus-guide-rest':'S1-T-custom-wall',r);console.log('Actual CII review copy',r.postSha256,'undo',r.undoSha256);
 }
 // Bulk source-approved candidates except deletion and custom-only.
 const picked=cs.filter(c=>c.actions.some(a=>a!=='delete'&&a!=='custom')).map(c=>({id:c.id,action:c.actions.find(a=>a!=='delete'&&a!=='custom')}));
 const bulk=await approve(a,b,options,preview,picked);save('S1-T-bulk-reviewed',bulk);assert.equal(bulk.undoSha256,await shaText(a));
 console.log('Bulk review copy',JSON.stringify({selected:picked.length,wall:bulk.wallChanges.length,slots:bulk.slotChanges.length,hash:bulk.postSha256,undo:bulk.undoSha256}));
 const planArgs=request(preview,[{id:plus.id,action:'add'}]),plan1=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,overridePhase:'preview'}});
 const plan2=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,overridePhase:'preview'}});assert.notEqual(plan1.overridePlanId,plan2.overridePlanId);
 for(const patch of [{overridePlanId:plan1.overridePlanId},{overridePlanId:plan2.overridePlanId,overrideAcknowledged:false},{overridePlanId:plan2.overridePlanId,overrideSelections:[{id:guide.id,action:'add'}]}]){const denied=await run('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,...patch}});assert.ok(denied.error);assert.equal(denied.receipt,undefined);}
 const valid=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,overridePlanId:plan2.overridePlanId}});assert.equal(valid.postSha256,plan2.postSha256);
 // A new preview cannot grant authority for an earlier plan even with identical choices.
 const regenerated=await call('transfer_preview',{a,b,options});const stale=await run('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,previewSha:regenerated.receiptSha256,overridePlanId:plan2.overridePlanId}});assert.ok(stale.error);
 for(const patch of [{overrideAcknowledged:false},{commonGlobalAxesReviewed:false},{overrideSelections:[{id:plus.id,action:'add'},{id:'forged',action:'add'}]},{overrideSelections:[{id:wall.id,action:'custom',value:'1e-400'}]}]){
  const denied=await run('reviewed_transfer_copy',{a,b,options,reviewCopy:{...request(regenerated,[{id:plus.id,action:'add'}]),...patch}});assert.ok(denied.error);assert.equal(denied.receipt,undefined);
 }
});
test('V11/V14 native explicit deletion and replacement in source-preserving identical native pair',async()=>{
 for(const dialect of ['v11','v14']){
  const target=read('private/Q_V'+(dialect==='v11'?'11':'14')+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'),m=inspectNativeProfile(target),ix=restraintIndex(m),slot=[...ix.values()].flat().find(r=>r.type===14&&r.cnode===null&&r.rawRows.slice(2).every(x=>/^ {7} *0 *$/.test(x))&&ix.get(r.node).length===1);
  assert.ok(slot,dialect);
  const p=parseSections(target),row=p.headers.get('RESTRANT')+1+(slot.pointer-1)*24+(slot.slot-1)*4;
  p.lines[row]=p.lines[row].slice(0,54)+'0.2'.padStart(13,' ')+p.lines[row].slice(67);
  const source=p.lines.join(p.eol),{preview,options}=await setup(source,target,[[slot.node,slot.node]],['nodeAttachments'],'A_TO_B');
  const replace=preview.engineeringOverrides.find(c=>c.actions.includes('replace'));assert.ok(replace,dialect);
  const r=await approve(source,target,options,preview,[{id:replace.id,action:'replace'}]);
  assert.equal(restraintIndex(inspectNativeProfile(r.output_text)).get(slot.node)[0].friction,.2);assert.equal(r.undoSha256,await shaText(target));
  // Independent direct source omission: explicit deletion candidate must not
  // implicitly remove anything else; exact target block ownership is rebased.
  const q=parseSections(target);q.lines[row]=q.lines[row].slice(0,2)+'0'.padStart(13,' ')+q.lines[row].slice(15);const missing=q.lines.join(q.eol);
  const d=await setup(missing,target,[[slot.node,slot.node]],['nodeAttachments'],'A_TO_B'),del=d.preview.engineeringOverrides.find(c=>c.actions.includes('delete'));assert.ok(del,dialect);
  const out=await approve(missing,target,d.options,d.preview,[{id:del.id,action:'delete'}]);assert.equal(restraintIndex(inspectNativeProfile(out.output_text)).has(slot.node),false);assert.equal(out.undoSha256,await shaText(target));
  save(dialect+'-replacement',r);save(dialect+'-delete',out);console.log(dialect,'replacement/delete/undo',out.postSha256);
 }
});

test('Incoming CNODE on either side or unresolved compound law never receives override authority; actual malformed plan denied',async()=>{
 const mutate=(text,node,field,value)=>{const model=inspectNativeProfile(text),r=restraintIndex(model).get(node).find(x=>x.type===14),p=parseSections(text),line=p.headers.get('RESTRANT')+1+(r.pointer-1)*24+(r.slot-1)*4,start=2+13*field;p.lines[line]=p.lines[line].slice(0,start)+String(value).padStart(13,' ')+p.lines[line].slice(start+13);return p.lines.join(p.eol);};
 for(const [x,y] of [[mutate(a,'3870',5,'3790'),b],[a,mutate(b,'870',5,'855')]]){
  const {preview,options}=await setup(x,y,[['3790','855']],['nodeAttachments'],'B_TO_A');
  assert.equal(preview.engineeringOverrides.length,0);
  const denied=await run('reviewed_transfer_copy',{a:x,b:y,options,reviewCopy:{...request(preview,[{id:JSON.stringify(['slot','3790',260,1,'add']),action:'add'}]),overridePhase:'preview'}});assert.ok(denied.error);assert.equal(denied.receipt,undefined);
 }
});
