// Read-only eligibility and signed-frame review for the bounded native copy.
// The actual postimage builder is PRIVATE to the worker transfer authority.
import {parseSections} from './native-profile.mjs';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const ascii=t=>/^[\x09\x0A\x0D\x20-\x7E]*$/.test(t);
const uniform=t=>{const p=parseSections(t);return p.lines.join(p.eol)===t&&!/\r(?!\n)/.test(t)};
const hold=(reason,detail={})=>({eligible:false,reason,...detail});
const allow=(reason,detail={})=>({eligible:true,reason,...detail});
export function frictionNativeScope(a,b,textA,textB){
 if(!a.ok||!a.geometryOk||!b.ok||!b.geometryOk||a.profile!=='V14'||b.profile!=='V14'||a.izup!==0||b.izup!==0||!same(a.units,b.units))return hold('Only matching admitted native V14 Y-up metric files are qualified');
 if(!ascii(textA)||!ascii(textB))return hold('Non-ASCII CII not qualified');
 if(!uniform(textA)||!uniform(textB))return hold('Mixed or unsupported source or target line endings not qualified');
 return allow('Matching admitted ASCII V14, common units and Y-up; uniform LF or CRLF per file');
}
// An observed registration may veto a native copy; it never proves physical
// identity. No registration means explicit independent owner confirmation is
// still required. A contradictory registration must be resolved by remapping,
// not overridden by the two generic acknowledgement booleans.
const MAX_AXIS_DEVIATION_DEG=0.01;
const finite3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
function rotationReview(r,method){
 const m=r?.rotation;
 if(!Array.isArray(m)||m.length!==3||!m.every(finite3)||m.some((row,i)=>m.some((col,j)=>Math.abs(dot(row,col)-(i===j?1:0))>1e-6)))return hold(method+' registration has no admissible rotation');
 const axis=m.map(row=>row[1]),deviationDeg=Math.acos(Math.max(-1,Math.min(1,axis[1])))*180/Math.PI,detail={method,projectedPositiveY:axis,deviationDeg,maxDeviationDeg:MAX_AXIS_DEVIATION_DEG};
 if(deviationDeg>MAX_AXIS_DEVIATION_DEG)return hold(method+' signed +Y registration contradicts common global +Y; resolve the registration before native copy',detail);
 return allow(method+' numeric signed +Y consistent; independent physical review still required',detail);
}
const applies=(r,a,b)=>r?.sourceComponent===a.component&&r?.targetComponent===b.component;
function methodCReview(e,a,b,selected){
 const r=e?.transform,hasRegistration=(e?.anchorCount??0)>0||!!r||!!e?.error;
 if(!hasRegistration)return allow('No registered transform; manual independent common +Y review required');
 if(!applies(r,a,b)){
  if(selected)return hold('Method C pair is outside a valid registered component scope; resolve registration before native copy');
  return allow('Method C registration belongs to another component scope');
 }
 if(e.error||r.numericFitAcceptable===false||!finite3(r.translation))return hold('Method C registration is incomplete or anchor fit conflicts; resolve registration before native copy');
 const axis=rotationReview(r,'Method C');if(!axis.eligible)return axis;
 const tolerance=e.tolerance??{x:100,y:100,z:100},tol=['x','y','z'].map(k=>Number(tolerance[k])),residual=b.xyz.map((v,i)=>v-dot(r.rotation[i],a.xyz)-r.translation[i]);
 if(!tol.every(v=>Number.isFinite(v)&&v>=0&&v<=100000)||!finite3(residual)||residual.some((v,i)=>Math.abs(v)>tol[i]+1e-9))return {...axis,eligible:false,reason:'Method C pair is outside its registered XYZ tolerance; resolve geometric conflict before native copy',residual,tolerance:tol};
 return {...axis,residual,tolerance:tol};
}
function methodAReview(registration,a,b,selected){
 if(!registration)return allow('Method A has no registered rotation; independent common +Y review required');
 const rows=registration.registrations??[registration],scope=rows.filter(r=>applies(r,a,b));
 if(!scope.length)return selected?hold('Method A pair is outside a registered component scope'):allow('Method A registration belongs to another component scope');
 if(scope.length!==1||scope[0].accepted!==true)return hold('Method A registration is ambiguous or held');
 return rotationReview(scope[0],'Method A');
}
// Reconciliation carries only the trusted, scope-specific registration facts
// (not its parent ledgers). The worker authenticates both parents at issuance.
export function frictionRegistrationEvidence(a,c){
 return {A:a.registration??null,C:{anchorCount:c.anchors?.length??0,transform:c.transform??null,error:c.error??null,tolerance:c.parameters?.tolerance??null}};
}
export function frictionAxisReview(mapping,pair,a,b){
 if(mapping.method==='A')return methodAReview(mapping.registration,a,b,true);
 if(mapping.method==='C')return methodCReview({anchorCount:mapping.anchors?.length??0,transform:mapping.transform,error:mapping.error,tolerance:mapping.parameters?.tolerance},a,b,true);
 if(mapping.method==='RECONCILE'){
  const e=mapping.frictionRegistrationEvidence;if(!e)return hold('Missing reconciled signed-axis provenance');
  const origins=pair.origins??[];
  const checks=[methodAReview(e.A,a,b,origins.includes('A')),methodCReview(e.C,a,b,origins.includes('C'))],failed=checks.find(x=>!x.eligible);
  return failed?hold(failed.reason,{checks}):allow('Reconciled registered scopes contain no signed-axis contradiction; explicit owner review required',{checks});
 }
 return hold('Unknown mapping method');
}
export function frictionCandidates(preview){
 if(preview?.sourceProfile!=='V14'||preview?.targetProfile!=='V14'||preview?.nativeCopyScope?.eligible!==true)return [];
 return (preview.rows??[]).filter(r=>r.property==='nodeRestraints'&&r.proposed?.sameNative===true&&r.proposed.nativeCopy?.eligible===true).flatMap(r=>
  (r.proposed.actions??[]).filter(a=>a.status==='CONDITIONAL_EXISTING_SLOT_CHANGE'&&same(a.changedFields,['friction'])).map(a=>({
   sourceNode:r.source.node,targetNode:r.target.node,from:a.target.friction,to:a.source.friction,pointer:a.target.pointer,slot:a.target.slot
  })));
}
