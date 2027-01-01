import {csv} from './csv-export.mjs';
import {operatingCaseState} from './transfer-property-audit.mjs';
import {restraintLawCandidates} from './restraint-transfer-postimage.mjs';
// Flat, spreadsheet-safe schedules accompany, but do not replace, the exact JSON receipt.
const key=(a,b)=>JSON.stringify([a,b]),numeric=v=>typeof v==='number'&&Number.isFinite(v);
const delta=(a,b)=>numeric(a)&&numeric(b)?b-a:null;
const pairOf=r=>key(r.source?.node,r.target?.node);
const summary=r=>r.property==='nodeRestraints'?r.proposed:r.property==='nodeAttachments'?r.proposed?.restraintReview:null;
const lawFieldIndex={stiffness:2,gap:3,friction:4};
// Every selected proposal remains represented; a decoded restraint slot may be
// reported by both selectors but its native action is only counted once.
export function restraintSchedule(preview){
 const qualified=new Map(restraintLawCandidates(preview).map(c=>[key(c.sourceNode,c.targetNode),c])),seen=new Map();
 for(const [index,r]of (preview.rows??[]).entries()){
  if(!['nodeAttachments','nodeRestraints'].includes(r.property))continue;
  const q=summary(r);
  const actions=q?.actions?.length?[...q.actions]:[{status:q?'NO_SOURCE_RESTRAINT_OR_NO_ACTION':'DECODE_UNASSESSED',reason:r.warnings?.join(' · ')??null}];
  const targetSlots=(r.property==='nodeRestraints'?r.before?.owners:r.before?.restraintReview?.owners)??[];
  for(const keep of q?.retainedTargetSlots??[]){const target=targetSlots.find(t=>t.pointer===keep.pointer&&t.slot===keep.slot);if(target)actions.push({target,status:'RETAINED_TARGET_SLOT_NO_CHANGE',reason:'Existing target slot preserved; no inferred deletion or write.'});}
  for(const a of actions){
   const s=a.source,t=a.target,k=JSON.stringify([pairOf(r),s?.pointer,s?.slot,t?.pointer,t?.slot]);
   if(seen.has(k)){seen.get(k).ledgerRows.push(index);continue;}
   const c=qualified.get(pairOf(r)),admitted=a.status==='CONDITIONAL_EXISTING_SLOT_CHANGE'&&c&&t&&c.pointer===t.pointer&&c.slot===t.slot?c.fields.map(f=>f.property):[];
   const fields=['stiffness','gap','friction'].map(property=>({property,before:t?.[property]??null,proposed:s?.[property]??null,delta:delta(t?.[property],s?.[property]),targetToken:t?.rawFields?.[lawFieldIndex[property]]??null,sourceToken:s?.rawFields?.[lawFieldIndex[property]]??null,changed:a.changedFields?.includes(property)===true,eligible:admitted.includes(property)}));
   seen.set(k,{source:r.source,target:r.target,sourcePointer:s?.pointer??null,sourceSlot:s?.slot??null,targetPointer:t?.pointer??null,targetSlot:t?.slot??null,sourceType:s?.type??null,targetType:t?.type??null,sourceCos:s?.cos??null,targetCos:t?.cos??null,sourceCnode:s?.cnode??null,targetCnode:t?.cnode??null,sourceOwners:s?.ownerElements??[],targetOwners:t?.ownerElements??[],status:a.status,reason:a.reason??null,ledgerRows:[index],fields,retainedTargetSlots:q?.retainedTargetSlots??[],nativeScope:q?.nativeCopy??null});
  }
 }
 return [...seen.values()];
}
export function engineeringScheduleCsv(r){
 const lawPairs=new Set(restraintLawCandidates(r).map(x=>key(x.sourceNode,x.targetNode)));
 const rows=(r.rows??[]).map((q,i)=>{
  const b=q.before??{},p=q.proposed??{},sameUnit=b.unit!=null&&p.unit===b.unit;
  return [r.fromSha,r.toSha,r.receiptSha256,r.mappingReceiptSha,r.direction,i+1,q.source?.side,q.source?.node,q.source?.element==null?null:q.source.element+1,q.source?.nodes,q.target?.side,q.target?.node,q.target?.element==null?null:q.target.element+1,q.target?.nodes,q.property,b.value,p.value,sameUnit?b.unit:null,sameUnit?delta(b.value,p.value):null,b.status,p.status,b.raw,p.raw,b.sourceUnit,p.sourceUnit,b.fieldWitness?.raw,p.fieldWitness?.raw,b.fieldWitness?.recordSha256,p.fieldWitness?.recordSha256,q.status,q.nativeTransfer?.eligible===true?'QUALIFIED_REVIEW_COPY_CANDIDATE':(['nodeAttachments','nodeRestraints'].includes(q.property)&&lawPairs.has(pairOf(q)))?'SCOPED_RESTRAINT_LAW_CANDIDATE':'REVIEW_ONLY',q.nativeTransfer?.reason,q.warnings,'NONE',b.fieldWitness?.row,p.fieldWitness?.row,b.fieldWitness?.carryForward?.origin?.raw,p.fieldWitness?.carryForward?.origin?.raw,b.fieldWitness?.carryForward?.origin?.row,p.fieldWitness?.carryForward?.origin?.row,b.fieldWitness?.carryForward?.origin?.recordSha256,p.fieldWitness?.carryForward?.origin?.recordSha256,operatingCaseState(q.property,b),operatingCaseState(q.property,p)];
 });
 return csv(['from_sha','to_sha','receipt_sha256','mapping_receipt_sha256','direction','ledger_row_1based','source_side','source_node','source_element_1based','source_endpoints','target_side','target_node','target_element_1based','target_endpoints','property','before_target','proposed_source','canonical_unit','signed_delta_proposed_minus_before','before_state','proposed_state','target_native_raw','source_native_raw','target_native_unit','source_native_unit','target_fixed_token','source_fixed_token','target_record_sha256','source_record_sha256','status','native_copy_disposition','native_copy_reason','warnings','write_authority','target_native_line_1based','source_native_line_1based','target_carry_origin_token','source_carry_origin_token','target_carry_origin_line','source_carry_origin_line','target_carry_origin_record_sha256','source_carry_origin_record_sha256','target_operating_case_state','source_operating_case_state'],rows);
}
export function restraintScheduleCsv(r){return csv(['from_sha','to_sha','receipt_sha256','direction','source_node','target_node','source_pointer','source_slot','target_pointer','target_slot','source_type','target_type','source_cos','target_cos','source_cnode','target_cnode','field','before_target_raw','proposed_source_raw','signed_raw_delta','target_fixed_token','source_fixed_token','changed','eligible_scoped_native_review_copy','action_status','reason','ledger_rows_1based','retained_target_slots','source_owners','target_owners','native_scope','write_authority'],restraintSchedule(r).flatMap(q=>q.fields.map(f=>[r.fromSha,r.toSha,r.receiptSha256,r.direction,q.source.node,q.target.node,q.sourcePointer,q.sourceSlot,q.targetPointer,q.targetSlot,q.sourceType,q.targetType,q.sourceCos,q.targetCos,q.sourceCnode,q.targetCnode,f.property,f.before,f.proposed,f.delta,f.targetToken,f.sourceToken,f.changed,f.eligible,q.status,q.reason,q.ledgerRows.map(i=>i+1),q.retainedTargetSlots,q.sourceOwners,q.targetOwners,q.nativeScope,'NONE'])));}
export function memberCoverageCsv(r,{fromSha,toSha,mappingMethod}={}){return csv(['from_sha','to_sha','mapping_method','direction','source_side','source_element_1based','source_endpoints','mapped_target_endpoints','target_side','target_element_1based','target_endpoints','target_alternatives_1based','orientation','source_length_mm','target_length_mm','signed_length_delta_mm','source_od_mm','target_od_mm','source_wall_mm','target_wall_mm','source_od_state','target_od_state','source_wall_state','target_wall_state','status','selected_for_property_review','write_authority'],r.rows.map(q=>[fromSha,toSha,mappingMethod,r.direction,q.sourceSide,q.sourceElement+1,q.sourceNodes,q.mappedTargetNodes,q.targetSide,q.targetElement==null?null:q.targetElement+1,q.targetNodes,q.targetAlternatives.map(i=>i+1),q.orientation,q.sourceLengthMm,q.targetLengthMm,q.signedLengthDeltaMm,q.proposedOdMm,q.beforeOdMm,q.proposedWallMm,q.beforeWallMm,q.sourceOdState,q.targetOdState,q.sourceWallState,q.targetWallState,q.status,q.selectedForReview,'NONE']));}
export function nativeChangeCsv(r){
 const common=[r.sourceSha,r.targetSha,r.previewSha,r.receiptSha256,r.direction,r.postSha256,r.undoSha256],rows=[];
 for(const q of [...(r.frictionChanges??[]),...(r.restraintLawChanges??[]),...(r.changes??[])])rows.push([...common,'RESTRAINT',q.property??'friction',q.sourceNode,q.targetNode,null,q.pointer,q.slot,q.line,q.byteOffset,null,null,q.oldToken,q.newToken,q.from,q.to,'EXACT_FIXED_FIELD']);
 for(const q of r.memberChanges??[])rows.push([...common,'MEMBER',q.property,null,null,q.elementB??q.targetElement??q.element??null,null,null,q.row,null,q.start,q.end,q.oldToken,q.newToken,q.from??q.before,q.to??q.after,'EXACT_FIXED_FIELD']);
 for(const q of r.nameChanges??[])rows.push([...common,'NAME','nodeName',null,q.findNode??q.node??q.nodeId??null,null,null,null,null,null,null,null,null,null,q.previousNames??q.before??q.oldName??q.find??null,q.replaceName??q.after??q.newName??q.replace??null,q]);
 return csv(['source_sha','original_target_sha','preview_sha','copy_receipt_sha','direction','post_sha','undo_sha','kind','property','source_node','target_node','target_element_index_0based','target_pointer','target_slot','native_line_1based','original_target_byte_offset_0based','column_start_0based','column_end_exclusive','old_fixed_token','new_fixed_token','before','after','witness'],rows);
}
