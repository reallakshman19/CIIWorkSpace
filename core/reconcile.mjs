// Method outputs are evidence. No silent precedence or target reuse.
export function reconcileMethods(a,c,decisions={}){
 if(!a||!c||a.sourceSha!==c.sourceSha||a.targetSha!==c.targetSha)throw Error('Current independent A/C receipts with identical file hashes required');
 const src=new Map();for(const [method,pairs] of [['A',a.geometry?.pairs??[]],['C',c.pairs??[]]])for(const p of pairs){
  const x=String(p.nodeA),y=String(p.nodeB);if(!src.has(x))src.set(x,new Map());const m=src.get(x);if(!m.has(y))m.set(y,{nodeA:x,nodeB:y,origins:[],evidence:[]});const q=m.get(y);q.origins.push(method);q.evidence.push(p)
 }
 const rows=[],used=new Map();for(const [nodeA,m]of src){const alternatives=[...m.values()],chosen=decisions[nodeA];let selected=null,status;
  if(alternatives.length===1){selected=alternatives[0];status=selected.origins.length===2?'AGREEMENT_REVIEW':'SINGLE_METHOD_REVIEW'}else if(chosen!=null&&m.has(String(chosen))){selected=m.get(String(chosen));status='USER_SELECTED_CONFLICT_REVIEW'}else status='CONFLICT_HOLD';
  if(selected){if(!used.has(selected.nodeB))used.set(selected.nodeB,[]);used.get(selected.nodeB).push(nodeA)}
  rows.push({nodeA,alternatives,selected,status})
 }
 for(const r of rows)if(r.selected&&(used.get(r.selected.nodeB)||[]).length>1){r.status='TARGET_REUSE_HOLD';r.selected=null}
 return {method:'RECONCILE',methodStatus:{A:a.geometry?.complete===true?'COMPLETE_GEOMETRIC_REVIEW':'INCOMPLETE_OR_LEGACY',C:c.error?'REGISTRATION_HOLD':'MANUAL_REVIEW_ONLY'},sourceSha:a.sourceSha,targetSha:a.targetSha,rows,selected:rows.filter(r=>r.selected).map(r=>r.selected),conflicts:rows.filter(r=>!r.selected),decisions:{...decisions},write_authority:'NONE',status:'READ_ONLY_MAPPING_REVIEW'};
}
