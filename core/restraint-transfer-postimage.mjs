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
 // Gap/stiffness expansion is qualified only against the two observed SI(mm)
 // conversion-factor records (S1/T benchmark and pinned V14 format). Friction
 // remains dimensionless under the previous matching-unit contract.
 const factors=a.units.slice(0,4).map(l=>l.trim()),prefixes=[
 ['2.540000E+01 4.448220E+00 4.535920E-01 1.129850E-01 1.129850E-01 6.894760E+00','5.555560E-01-1.777780E+01 6.894760E+00 6.894760E+00 2.768000E-02 2.768000E-02','2.768000E-02 1.751270E+00 1.129850E-01 1.751270E+00 1.000000E+00 6.894760E+00','2.540000E-02 2.540000E+01 2.540000E+01 2.540000E+01'],
 ['2.540000E+01 4.448000E+00 4.536000E-01 1.129800E-01 1.129800E-01 6.894600E+00','5.556000E-01-1.777778E+01 6.894600E+00 6.894600E+00 2.768000E-02 2.768000E-02','2.768000E-02 1.751200E+00 1.129800E-01 1.751200E+00 1.000000E+00 6.894600E+00','2.540000E-02 2.540000E+01 2.540000E+01 2.540000E+01']];
 const lawUnits=prefixes.some(p=>same(p,factors))&&a.units[4]?.trim()==='SI (mm)'&&a.units[19]?.trim()==='N./cm.'&&a.engineeringUnits?.length?.verified===true&&a.engineeringUnits.length.scale===1;
 return allow('Matching admitted ASCII V14, common units and Y-up; uniform LF or CRLF per file',{lawUnits});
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
// Native law candidates: only existing simple +Y restraint slots, never
// treat element-owner pointers as node identities. Both raw attachment-only
// and typed restraint selectors use this same read-only candidate path.
const LAW_FIELDS=Object.freeze(['stiffness','gap','friction']);
const fieldIndex={stiffness:2,gap:3,friction:4};
const decimalKey=t=>{
 const m=String(t).trim().match(/^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[EeDd]([+-]?\d+))?$/);if(!m)return null;
 const [w,f='']=m[2].split('.'),digits=(w+f).replace(/^0+/,'');if(!digits)return '0';
 const tail=digits.match(/0*$/)[0].length,e=Number(m[3]??0)-f.length+tail;
 return Number.isSafeInteger(e)?(m[1]==='-'?'-':'')+(tail?digits.slice(0,-tail):digits)+'e'+e:null;
};
const exact=(t,n)=>typeof t==='string'&&t.length===13&&Number.isFinite(n)&&(!n||Math.abs(n)>=2.2250738585072014e-308)&&decimalKey(t)!==null&&decimalKey(t)===decimalKey(String(n));
export const exactNativeRestraintToken=exact;
// V14 rows 3–4 are compact length-prefixed text (vendor dialect writer).
const textRow=t=>{if(typeof t!=='string'||!/^ {7} *\d+ /.test(t))return false;const n=Number(t.slice(7,12));return Number.isSafeInteger(n)&&n>=0&&n<=100&&t[12]===' '&&t.slice(13+n).trim()===''&&t.slice(13,13+n).length===n&&/^[\x20-\x7e]*$/.test(t.slice(13,13+n));};
const simple=r=>r&&r.type===14&&r.cnode===null&&same(r.cos,[0,1,0])&&r.physical&&r.incidentOwner&&r.ownerElements.length===1&&r.rawFields.length===6&&r.rawFields.every((t,i)=>exact(t,[Number(r.node),14,r.stiffness,r.gap,r.friction,0][i]))&&r.rawRows.length===4&&r.rawRows[1].slice(0,2).trim()===''&&[0,1,0].every((v,i)=>exact(r.rawRows[1].slice(2+13*i,15+13*i),v))&&r.rawRows[1].slice(41).trim()===''&&r.rawRows.slice(2).every(textRow)&&r.stiffness>=0&&r.gap>=0&&r.friction>=0;
// Coexistence authority applies to all native slots at the physical node,
// not only the selected type-14. The only companions admitted here are
// explicitly horizontal, zero-friction, unconnected, incident simple slots
// with exact native evidence. No arbitrary-direction, rotational, anchor,
// snubber or coupled restraint is inferred to be independent.
const horizontalCompanion=r=>{
 const x=[1,0,0],z=[0,0,1],nx=[-1,0,0],nz=[0,0,-1];
 const allowed={2:[x,nx],4:[z,nz],8:[x,nx,z,nz],9:[x,nx,z,nz],13:[x],15:[z],16:[nx],18:[nz]}[r.type];
 return !!allowed&&allowed.some(v=>same(v,r.cos))&&r.cnode===null&&r.physical&&r.incidentOwner&&r.ownerElements.length===1&&r.stiffness>=0&&r.gap>=0&&r.friction===0&&r.rawFields.length===6&&r.rawFields.every((t,i)=>exact(t,[Number(r.node),r.type,r.stiffness,r.gap,0,0][i]))&&r.rawRows.length===4&&r.rawRows[1].slice(0,2).trim()===''&&r.cos.every((v,i)=>exact(r.rawRows[1].slice(2+13*i,15+13*i),v))&&r.rawRows[1].slice(41).trim()===''&&r.rawRows.slice(2).every(textRow);
};
export function restraintCoexistenceAdmission(sourceSlots,targetSlots){
 for(const [side,records] of [['source',sourceSlots],['target',targetSlots]]){
  if(records.filter(r=>r.type===14).length>1)return 'Multiple native type-14 slots at '+side+'; compound restraint pair requires independent review, not native copy.';
  const other=records.filter(r=>r.type!==14);
  const incompatible=other.find(r=>!horizontalCompanion(r));
  if(incompatible)return 'Overlapping or unqualified restraint type '+incompatible.type+' at '+side+' (slot '+incompatible.slot+'); compound restraint pair requires independent review, not native copy.';
  if(other.length>1)return 'Multiple companion slots at '+side+'; compound restraint pair requires independent review, not native copy.';
 }
 return null;
}
export function restraintSlotAdmission(s,t){return !simple(s)||!simple(t)?'Unsupported restraint slot, auxiliary text, native numeric token, owner or signed axis':null;}
export const restraintStiffnessTransitionHold=(s,t)=>s.stiffness!==t.stiffness&&(!(s.stiffness>0&&t.stiffness>0)||s.stiffness>=1751200000000*(1-5e-8)||t.stiffness>=1751200000000*(1-5e-8));
export function restraintLawAdmission(s,t,fields){
 const slot=restraintSlotAdmission(s,t);if(slot)return slot;
 if(!Array.isArray(fields)||!fields.length||new Set(fields).size!==fields.length||!fields.every(f=>LAW_FIELDS.includes(f)&&s[f]!==t[f]))return 'Invalid explicit law field selection';
 // Known native rigid-rest sentinel must not be converted into a finite
 // spring (or vice versa) without a separate stiffness authority.
 if(fields.includes('stiffness')&&restraintStiffnessTransitionHold(s,t))return 'Zero/rigid/default stiffness transition requires separate engineering authority';
 return null;
}
export function restraintLawCandidates(preview){
 if(preview?.sourceProfile!=='V14'||preview?.targetProfile!=='V14'||preview?.nativeCopyScope?.eligible!==true)return [];
 const result=new Map();
 for(const r of preview.rows??[]){
  const q=r.property==='nodeRestraints'?r.proposed:r.property==='nodeAttachments'?r.proposed?.restraintReview:null;
  if(q?.sameNative!==true||q.nativeCopy?.eligible!==true)continue;
  for(const a of q.actions??[]){
   if(a.status!=='CONDITIONAL_EXISTING_SLOT_CHANGE'||restraintLawAdmission(a.source,a.target,a.changedFields)||(a.changedFields.some(f=>f!=='friction')&&!preview.nativeCopyScope.lawUnits))continue;
   const x={sourceNode:r.source.node,targetNode:r.target.node,pointer:a.target.pointer,slot:a.target.slot,fields:a.changedFields.map(property=>({property,from:a.target[property],to:a.source[property],index:fieldIndex[property]}))};
   result.set(JSON.stringify([x.sourceNode,x.targetNode]),x);
  }
 }
 return [...result.values()];
}
// Compatibility: original friction-only clients receive the same shape and
// cannot accidentally authorize any other changed law.
export function frictionCandidates(preview){
 return restraintLawCandidates(preview).filter(x=>same(x.fields.map(f=>f.property),['friction'])).map(x=>({sourceNode:x.sourceNode,targetNode:x.targetNode,from:x.fields[0].from,to:x.fields[0].to,pointer:x.pointer,slot:x.slot}));
}
