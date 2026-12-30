// Independent Method A registration receipt. The pure Horn routine is shared
// math only; no Method C mapping, options, or candidate evidence is reused.
import {fitProperRigidAnchors} from '../vendor/method-c/cii-workspace-method-c-rigid-fit.js';
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),mv=(r,p)=>r.map(x=>dot(x,p)),add=(a,b)=>a.map((v,i)=>v+b[i]),distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const det=r=>r[0][0]*(r[1][1]*r[2][2]-r[1][2]*r[2][1])-r[0][1]*(r[1][0]*r[2][2]-r[1][2]*r[2][0])+r[0][2]*(r[1][0]*r[2][1]-r[1][1]*r[2][0]);
export function registerA(a,b,anchors,{sourceSha,targetSha,tolerance=1,translationOnly=false}={}){
 if(!a.geometryOk||!b.geometryOk||a.izup!==b.izup||!Number.isFinite(tolerance)||tolerance<=0||!Array.isArray(anchors)||(translationOnly?anchors.length!==1:anchors.length<3)||anchors.length>32)return {accepted:false,status:'HOLD_REGISTRATION_INPUT'};
 const aa=new Map(a.nodes.map(x=>[x.id,x])),bb=new Map(b.nodes.map(x=>[x.id,x])),ua=new Set(),ub=new Set(),pairs=[];
 for(const p of anchors){const source=aa.get(String(p.source)),target=bb.get(String(p.target));if(p.sourceSha!==sourceSha||p.targetSha!==targetSha||!source||!target||ua.has(source.id)||ub.has(target.id))return {accepted:false,status:'HOLD_ANCHOR_CUSTODY'};ua.add(source.id);ub.add(target.id);pairs.push({source,target})}
 const ca=pairs[0].source.component,cb=pairs[0].target.component;if(translationOnly){const q=pairs[0];return {accepted:true,status:'TRANSLATION_ONLY_ASSUMED_COMMON_XYZ_REVIEW',sourceSha,targetSha,tolerance,sourceComponent:ca,targetComponent:cb,rotation:[[1,0,0],[0,1,0],[0,0,1]],translation:q.target.xyz.map((x,i)=>x-q.source.xyz[i]),determinant:1,scale:1,residuals:[{source:q.source.id,target:q.target.id,residualMm:0}],maxResidualMm:0,independentRedundantCheck:false,physicalIdentityQualified:false,writeAuthority:'NONE'}}if(pairs.some(p=>p.source.component!==ca||p.target.component!==cb))return {accepted:false,status:'HOLD_CROSS_COMPONENT'};
 const fit=fitProperRigidAnchors(pairs);if(!fit)return {accepted:false,status:'HOLD_NONCOLLINEAR_BASIS'};
 const residuals=pairs.map(p=>({source:p.source.id,target:p.target.id,residualMm:distance(add(mv(fit.rotation,p.source.xyz),fit.translation),p.target.xyz)}));const maxResidualMm=Math.max(...residuals.map(r=>r.residualMm));let loo=[];
 if(pairs.length>3)for(let i=0;i<pairs.length;i++){const f=fitProperRigidAnchors(pairs.filter((_,j)=>i!==j));loo.push({source:pairs[i].source.id,target:pairs[i].target.id,residualMm:f?distance(add(mv(f.rotation,pairs[i].source.xyz),f.translation),pairs[i].target.xyz):null})}
 const accepted=Math.abs(det(fit.rotation)-1)<=1e-8&&maxResidualMm<=tolerance&&loo.every(x=>x.residualMm!==null&&x.residualMm<=tolerance);
 return {accepted,status:accepted?'PROPER_RIGID_NUMERIC_REVIEW_ONLY':'HOLD_RESIDUAL_OR_REDUNDANT_ANCHOR',sourceSha,targetSha,tolerance,sourceComponent:ca,targetComponent:cb,rotation:fit.rotation,translation:fit.translation,determinant:det(fit.rotation),scale:1,residuals,maxResidualMm,leaveOneOut:loo,independentRedundantCheck:loo.length>0,physicalIdentityQualified:false,writeAuthority:'NONE'};
}
