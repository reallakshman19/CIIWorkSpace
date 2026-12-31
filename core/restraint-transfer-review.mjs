// Native restraint review only. No pointer assignment, CII mutation, or write authority.
// Basis: core/native-profile.mjs (24-row RESTRANT blocks), pinned vendor/dialect/
// cii_v11_v14_records.py (4-row slots), core/cii-graphic-bridge.mjs (raw terms).
import {restraintSlotAdmission,restraintCoexistenceAdmission,exactNativeRestraintToken} from './restraint-transfer-postimage.mjs';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function fixed(row,n){
 if(typeof row!=='string'||row.length<2+13*n||row.slice(0,2).trim()||row.slice(2+13*n).trim())throw Error('Invalid fixed restraint row width');
 const tokens=Array.from({length:n},(_,i)=>row.slice(2+13*i,15+13*i));
 const values=tokens.map(t=>{const s=t.trim();if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?$/.test(s))throw Error('Invalid restraint field');const v=Number(s.replace(/[dD]/g,'E'));if(!Number.isFinite(v))throw Error('Nonfinite restraint field');return v;});
 return {tokens,values};
}
// Separate immutable reverse edge inventory keyed by each freshly parsed
// primary-node index. Incoming edges never impersonate local slots.
const reverseByIndex=new WeakMap(),emptyReferences=Object.freeze([]);
export function incomingRestraintReferences(index,node){
 const reverse=reverseByIndex.get(index);
 return reverse?.get(node)??emptyReferences;
}
export function restraintNodeCoexistenceAdmission(sourceIndex,targetIndex,sourceNode,targetNode){
 for(const [side,index,node] of [['source',sourceIndex,sourceNode],['target',targetIndex,targetNode]]){
  if(!reverseByIndex.has(index))return 'Missing native restraint reference inventory at '+side+'; native copy held.';
  const refs=incomingRestraintReferences(index,node);
  if(refs.length){const r=refs[0];return (r.unresolvedOpaqueAssociation?'Unresolved opaque node-zero CNODE association at ':'Incoming CNODE at ')+side+' node '+node+' from node '+r.node+' (RESTRANT pointer '+r.pointer+', slot '+r.slot+', type '+r.type+'; '+refs.length+' reference(s)); compound restraint pair requires independent coupling review, not native copy.';}
 }
 return restraintCoexistenceAdmission(sourceIndex.get(sourceNode)??[],targetIndex.get(targetNode)??[]);
}
export function restraintIndex(native){
 const result=new Map(),reverse=new Map(),byPtr=new Map(),physical=new Map(native.nodes.map(n=>[n.id,n]));
 for(const o of native.owners.filter(o=>o.family==='RESTRANT')){
  if(!byPtr.has(o.pointer))byPtr.set(o.pointer,{pointer:o.pointer,rawRows:o.rawRows,owners:[]});
  const q=byPtr.get(o.pointer);q.owners.push({element:o.element,from:o.from,to:o.to});
  if(!equal(q.rawRows,o.rawRows))throw Error('Conflicting restraint owner records');
 }
 for(const q of byPtr.values()){
  if(q.rawRows.length!==24)throw Error('Unexpected native restraint record size');
  for(let i=0;i<24;i+=4){
   const rawRows=q.rawRows.slice(i,i+4),first=fixed(rawRows[0],6),cos=fixed(rawRows[1],3),[node,type,stiffness,gap,friction,cnode]=first.values;
   if(!Number.isSafeInteger(node)||node<0||!exactNativeRestraintToken(first.tokens[0],node))throw Error('Invalid exact native restraint node identity');
   if(node===0){
    // Node-zero records are NOT active restraints. Explicit CNODE establishes
    // unresolved association; retain distinct evidence in the reverse index.
    if(Number.isSafeInteger(cnode)&&cnode>0){
     const id=String(cnode),ref=Object.freeze({node:'0',cnode:id,type,pointer:q.pointer,slot:i/4+1,rawCnodeToken:first.tokens[5],physical:false,cnodePhysical:physical.has(id),incidentOwner:false,unresolvedOpaqueAssociation:true,exactCnode:exactNativeRestraintToken(first.tokens[5],cnode),ownerElements:Object.freeze(q.owners.map(o=>Object.freeze({...o})))});
     if(!reverse.has(id))reverse.set(id,[]);reverse.get(id).push(ref);
    }
    continue;
   }
   if(!Number.isSafeInteger(type)||!Number.isSafeInteger(cnode)||cnode<0||!exactNativeRestraintToken(first.tokens[1],type)||!exactNativeRestraintToken(first.tokens[5],cnode))throw Error('Invalid exact native restraint type/CNODE identity');
   const id=String(node),record={node:id,type,stiffness,gap,friction,cnode:cnode?String(cnode):null,cos:cos.values,pointer:q.pointer,slot:i/4+1,ownerElements:q.owners,rawRows,rawFields:first.tokens,physical:physical.has(id),incidentOwner:q.owners.some(o=>o.from===id||o.to===id)};
   if(!result.has(id))result.set(id,[]);result.get(id).push(record);
   if(record.cnode!==null){
    const ref=Object.freeze({node:id,cnode:record.cnode,type,pointer:q.pointer,slot:record.slot,rawCnodeToken:first.tokens[5],physical:record.physical,cnodePhysical:physical.has(record.cnode),incidentOwner:record.incidentOwner,ownerElements:Object.freeze(q.owners.map(o=>Object.freeze({...o})))});
    if(!reverse.has(record.cnode))reverse.set(record.cnode,[]);reverse.get(record.cnode).push(ref);
   }
  }
 }
 for(const refs of reverse.values())Object.freeze(refs);
 reverseByIndex.set(result,reverse);
 return result;
}
const knownAxis=r=>r.type===14&&equal(r.cos,[0,1,0])&&r.cnode===null&&r.physical&&r.incidentOwner&&r.ownerElements.length===1&&r.stiffness>=0&&r.gap>=0&&r.friction>=0;
const law=r=>[r.stiffness,r.gap,r.friction];
const fmt=r=>r.type===14?'type 14 (+Y), k(raw) '+r.stiffness+', gap(raw) '+r.gap+', μ '+r.friction:'type '+r.type+', k(raw) '+r.stiffness+', gap(raw) '+r.gap+', μ '+r.friction;
export function reviewRestraints({sourceModel,targetModel,sourceIndex,targetIndex,sourceNode,targetNode,frameStatus='UNQUALIFIED'}){
 const from=sourceIndex.get(sourceNode)??[],to=targetIndex.get(targetNode)??[],sameNative=sourceModel.profile===targetModel.profile&&sourceModel.izup===targetModel.izup&&equal(sourceModel.units,targetModel.units),actions=[],warnings=[];
 const sourceIncoming=incomingRestraintReferences(sourceIndex,sourceNode),targetIncoming=incomingRestraintReferences(targetIndex,targetNode),nodeAdmission=restraintNodeCoexistenceAdmission(sourceIndex,targetIndex,sourceNode,targetNode);
 if(sourceIncoming.length||targetIncoming.length)warnings.push(nodeAdmission);
 if(!sameNative)warnings.push('Native dialect, vertical-axis convention or UNITS differ; no raw transfer.');
 for(const r of from){
  const candidates=to.filter(t=>t.type===r.type&&equal(t.cos,r.cos)&&t.cnode===r.cnode);
  // Shared with the private writer: keep unsupported compound contexts
  // visible in the ledger without offering a native write.
  const coexistence=r.type===14?nodeAdmission:null;
  if(coexistence&&(from.filter(x=>x.type===14).length!==1||to.filter(x=>x.type===14).length!==1||candidates.length!==1||!equal(law(r),law(candidates[0])))){
   actions.push({source:r,target:candidates.length===1?candidates[0]:null,status:'HOLD_UNQUALIFIED_OR_MISSING_SLOT',reason:coexistence});continue;
  }
  if(!sameNative||!knownAxis(r)||from.filter(x=>x.type===r.type&&equal(x.cos,r.cos)).length!==1||candidates.length!==1||!knownAxis(candidates[0])){
   actions.push({source:r,target:candidates.length===1?candidates[0]:null,status:'HOLD_UNQUALIFIED_OR_MISSING_SLOT',reason:'Only a unique existing, same-dialect metric +Y slot with no CNODE and verified incident owner is in this proof scope.'});continue;
  }
  const t=candidates[0],admission=restraintSlotAdmission(r,t);
  if(admission){actions.push({source:r,target:t,status:'HOLD_UNQUALIFIED_OR_MISSING_SLOT',reason:admission});continue;}
  // Exact equal raw terms can still be reported without authorizing any write.
  if(coexistence)warnings.push(coexistence);
  const changed=law(r).map((v,i)=>v!==law(t)[i]);
  actions.push({source:r,target:t,status:changed.some(Boolean)?'CONDITIONAL_EXISTING_SLOT_CHANGE':'RAW_LAW_EQUAL_REVIEW_ONLY',changedFields:['stiffness','gap','friction'].filter((_,i)=>changed[i]),conditional:changed.some(Boolean),reason:changed.some(Boolean)?'Requires independently confirmed common axes and explicit physical mapping; preserve all target pointers, other slots and tags.':'Raw numeric terms match; no physical equivalence claim.'});
 }
 if(!from.length)warnings.push('Source has no native restraint here: preserve all target restraints; no inferred deletion.');
 if(actions.some(x=>x.status==='CONDITIONAL_EXISTING_SLOT_CHANGE'))warnings.push('Direction/frame remains '+frameStatus+'; conditional difference is not authorized for native write.');
 if(actions.some(x=>x.status.startsWith('HOLD')))warnings.push('Missing, ambiguous or unsupported restraint law remains reviewed warning; no new slot or deletion.',...[...new Set(actions.filter(x=>x.status.startsWith('HOLD')).map(x=>x.reason))]);
 const kept=to.filter(t=>!actions.some(a=>!a.status.startsWith('HOLD')&&a.target?.pointer===t.pointer&&a.target?.slot===t.slot));
 if(kept.length)warnings.push('Retain '+kept.length+' other target restraint slot(s), including guides/line stops; source absence is not deletion.');
 return {before:{value:to.length?to.map(fmt).join(' | '):null,owners:to,...(targetIncoming.length?{incomingCnodeReferences:targetIncoming}:{})},proposed:{value:from.length?from.map(fmt).join(' | '):null,owners:from,...(sourceIncoming.length?{incomingCnodeReferences:sourceIncoming}:{}),actions,retainedTargetSlots:kept.map(({pointer,slot,type})=>({pointer,slot,type})),frameStatus,sameNative},status:actions.some(a=>a.status==='CONDITIONAL_EXISTING_SLOT_CHANGE')?'WARNING_REVIEW_ONLY':'UNASSESSED',warnings,writeAuthority:'NONE',basis:'Exact fixed-field RESTRANT slot/IEL ownership; same raw UNITS and IZUP, unique existing +Y scope; no frame or native write authority.'};
}
