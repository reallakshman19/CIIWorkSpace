// Independent explicitly scoped Method A registrations. No node-name/ID inference.
// All source and target components are disjoint; rejected groups stay unregistered.
import {registerA} from './registration-a.mjs';
import {compareGeometry} from './compare-geometry.mjs';
const identity=r=>r.rotation?.flat().every((v,i)=>Math.abs(v-(i%4===0?1:0))<1e-10);
export function compareRegisteredComponents(a,b,groups,{sourceSha,targetSha,tolerance=1,registrationTolerance=1,angle=2,budget=500000}={}){
 const empty=(reason,registrations=[])=>({registration:{accepted:false,allAccepted:false,status:reason,registrations,physicalIdentityQualified:false,writeAuthority:'NONE'},geometry:{complete:false,reason,pairs:[],intervals:[],unresolved:[],authority:'HOLD'},rotationIdentity:false});
 if(!Array.isArray(groups)||!groups.length||groups.length>32||!Number.isFinite(budget)||budget<1||!a.geometryOk||!b.geometryOk||a.izup!==b.izup)return empty('HOLD_COMPONENT_REGISTRATION_INPUT');
 const A=new Map(a.nodes.map(x=>[x.id,x])),B=new Map(b.nodes.map(x=>[x.id,x]));
 const rows=groups.map((g,i)=>{
  if(!Array.isArray(g?.anchors)||!g.anchors.length||g.anchors.some(p=>p.sourceSha!==sourceSha||p.targetSha!==targetSha||!A.has(String(p.source))||!B.has(String(p.target))))return {group:i+1,accepted:false,status:'HOLD_ANCHOR_CUSTODY',sourceComponents:[],targetComponents:[]};
  const sourceComponents=[...new Set(g.anchors.map(p=>A.get(String(p.source)).component))],targetComponents=[...new Set(g.anchors.map(p=>B.get(String(p.target)).component))];
  const r=registerA(a,b,g.anchors,{sourceSha,targetSha,tolerance:registrationTolerance,translationOnly:g.translationOnly===true});
  return {...r,group:i+1,sourceComponents,targetComponents};
 });
 // Stale/missing identities cannot be scoped safely. Conflicts hold ALL affected rows.
 if(rows.some(r=>r.status==='HOLD_ANCHOR_CUSTODY'))return empty('HOLD_ANCHOR_CUSTODY',rows);
 const countsA=new Map(),countsB=new Map();
 for(const r of rows){for(const c of r.sourceComponents)countsA.set(c,(countsA.get(c)??0)+1);for(const c of r.targetComponents)countsB.set(c,(countsB.get(c)??0)+1);}
 for(const r of rows)if(r.sourceComponents.some(c=>countsA.get(c)>1)||r.targetComponents.some(c=>countsB.get(c)>1)){r.accepted=false;r.status='HOLD_COMPONENT_REUSE';}
 const accepted=rows.filter(r=>r.accepted);if(!accepted.length)return empty('HOLD_NO_ACCEPTED_COMPONENT_REGISTRATION',rows);
 const byComp=(m)=>{const map=new Map();for(const n of m.nodes){if(!map.has(n.component))map.set(n.component,{...m,nodes:[],elements:[]});map.get(n.component).nodes.push(n);}const nmap=new Map(m.nodes.map(n=>[n.id,n.component]));for(const e of m.elements){const c=nmap.get(e.from);if(c===nmap.get(e.to)&&map.has(c))map.get(c).elements.push(e)}return map};
 const ac=byComp(a),bc=byComp(b),pairs=[],intervals=[],unresolved=[],componentCorrespondence=[],relocatedStationCandidates=[],targetCoverage=[],coverage=[],usedA=new Set(),usedB=new Set();
 let checks=0,complete=true;
 for(const r of accepted){
  const aa=ac.get(r.sourceComponent),bb=bc.get(r.targetComponent);const remaining=budget-checks;const q=remaining>0?compareGeometry(aa,bb,{tolerance,angle,budget:remaining,rotation:r.rotation,offset:r.translation,sourceComponent:r.sourceComponent,targetComponent:r.targetComponent}):{complete:false,reason:'Shared pair budget exhausted'};
  coverage.push({group:r.group,componentA:r.sourceComponent,componentB:r.targetComponent,sourceNodes:aa.nodes.length,targetNodes:bb.nodes.length,matched:q.complete?q.pairs.length:0,complete:q.complete,status:q.complete?'REVIEWED_COMPONENT':'NOT_EVALUATED',reason:q.reason??null});
  usedA.add(r.sourceComponent);usedB.add(r.targetComponent);
  if(!q.complete){complete=false;checks=budget;for(const n of aa.nodes)unresolved.push({side:'A',node:n.id,status:'NOT_EVALUATED_COMPONENT'});for(const n of bb.nodes)unresolved.push({side:'B',node:n.id,status:'NOT_EVALUATED_COMPONENT'});continue;}
  checks+=q.checks??0;
  pairs.push(...q.pairs.map(p=>({...p,registrationGroup:r.group})));intervals.push(...q.intervals.map(p=>({...p,registrationGroup:r.group})));unresolved.push(...q.unresolved);componentCorrespondence.push(...q.componentCorrespondence);relocatedStationCandidates.push(...q.relocatedStationCandidates);targetCoverage.push(...q.targetCoverage.map(z=>({...z,registrationGroup:r.group})));
 }
 for(const n of a.nodes)if(!usedA.has(n.component))unresolved.push({side:'A',node:n.id,status:'UNREGISTERED_COMPONENT'});
 for(const n of b.nodes)if(!usedB.has(n.component))unresolved.push({side:'B',node:n.id,status:'UNREGISTERED_COMPONENT'});
 const fullRegistration=usedA.size===ac.size&&usedB.size===bc.size&&rows.every(r=>r.accepted);
 const registration={accepted:true,allAccepted:rows.every(r=>r.accepted),status:fullRegistration&&complete?'ALL_COMPONENTS_REGISTERED_REVIEW':'PARTIAL_COMPONENT_REGISTRATION_REVIEW',registrations:rows,coverage,fullRegistration,sourceSha,targetSha,physicalIdentityQualified:false,writeAuthority:'NONE'};
 return {registration,geometry:{complete,pairs,intervals,unresolved,componentCorrespondence,relocatedStationCandidates,targetCoverage,checks,sourceNodeCount:a.nodes.length,targetNodeCount:b.nodes.length,coverage:{matched:pairs.length,unresolved:unresolved.length,components:coverage,unregisteredA:[...ac.keys()].filter(c=>!usedA.has(c)),unregisteredB:[...bc.keys()].filter(c=>!usedB.has(c))},authority:'GEOMETRIC_REVIEW_ONLY',limitations:'Independent reviewed transforms per component; unregistered or failed scopes explicitly remain unassessed. Physical identity and transfer are not qualified.'},rotationIdentity:accepted.every(identity)};
}
