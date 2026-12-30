// M13: pointer-first carrier reconciliation, with explicit review-only alternatives.
// Node ranking and physical carrier ownership are deliberately separate. A node
// with many pointers cannot select the OD/WT of a different physical station.
import {intervalOverlaps,intervalPlans,sub,dot,norm,scale,unit} from './topology-resolver.mjs';
import {geometryClass} from './same-class-spatial-order.mjs';
const geometryFamilies=new Set(['RIGID','BEND','REDUCERS','EXPJT','OFFSETS','SIF&TEES','FLANGES','EQUIPMNT']);
const propKey=p=>JSON.stringify([p?.od_mm,p?.wt_mm,p?.material,p?.pressure1,p?.temperatures,p?.corrosion_mm,p?.insulation_mm]);
const station=(p,origin,axis)=>dot(sub(p,origin),axis);
const perp=(p,origin,axis)=>norm(sub(sub(p,origin),scale(axis,station(p,origin,axis))));
function segmentInfo(inv,e){
 const props=inv.ports.get(e.index)?.[0]?.properties??null,owners=inv.owners.get(e.index)||[];
 return {element:e.index,from:e.from,to:e.to,geometry_class:geometryClass(inv,e.index),properties:props,
  component_owners:owners.filter(o=>geometryFamilies.has(o.family)),other_owners:owners.filter(o=>!geometryFamilies.has(o.family))};
}
// No implication that near-axis projection is physical identity. The second
// tolerance expands evidence only, never the M08 normal overlap gate.
export function carrierPriorityReview(inv,{lateral=1,reviewLateral=25,budget=500000}={}){
 if(!inv.complete||!Number.isFinite(lateral)||!Number.isFinite(reviewLateral)||lateral<=0||reviewLateral<lateral||reviewLateral>100||!Number.isFinite(budget)||budget<1)return {complete:false,groups:[],findings:[],reason:'invalid or incomplete input'};
 const overlap=intervalOverlaps(inv,{lateral,angle:2,budget});if(!overlap.complete)return {complete:false,groups:[],findings:[],reason:'overlap budget'};
 const broad=intervalOverlaps(inv,{lateral:reviewLateral,angle:2,budget});if(!broad.complete)return {complete:false,groups:[],findings:[],reason:'review expansion budget'};
 const by=new Map(inv.segs.map(e=>[e.index,e])),groups=[],findings=[];let checks=0;
 for(const g of intervalPlans(inv,overlap)){
  if(!g.stations||!g.axis)continue;
  const ids=new Set(g.elements),adjacent=new Set;
  // Direct broad-overlap evidence only. No transitive expansion or inferred joining.
  for(const f of broad.findings){if(++checks>budget)return {complete:false,groups:[],findings:[],reason:'review pair budget'};if(f.elements.some(i=>ids.has(i)))for(const i of f.elements)if(!ids.has(i))adjacent.add(i)}
  const eids=[...ids,...adjacent].sort((a,b)=>a-b),origin=g.origin,axis=g.axis;
  const stations=[...new Set(eids.flatMap(i=>[by.get(i).from,by.get(i).to]))].map(n=>{
   const v=inv.nodes.get(n),refs=[...(inv.refs.get(n)?.values()||[])];
   return {node:n,xyz:v.xyz,station_mm:station(v.xyz,origin,axis),cross_track_mm:perp(v.xyz,origin,axis),semantic_pointer_count:refs.length,seed:inv.seeds.has(n),references:refs,incident_elements:v.incident};
  }).sort((a,b)=>a.station_mm-b.station_mm||a.node-b.node);
  const spans=eids.map(i=>{const e=by.get(i),a=station(e.a,origin,axis),b=station(e.b,origin,axis);
   return {...segmentInfo(inv,e),lo:Math.min(a,b),hi:Math.max(a,b),review_expansion_only:!ids.has(i),signed_length_mm:b-a};});
  const intervals=[],rebind=[];
  for(let k=1;k<stations.length;k++){
   if(++checks>budget)return {complete:false,groups:[],findings:[],reason:'interval budget'};
   const a=stations[k-1],b=stations[k];if(b.station_mm-a.station_mm<0.01)continue;
   checks+=spans.length;if(checks>budget)return {complete:false,groups:[],findings:[],reason:'interval coverage budget'};
   const t=(a.station_mm+b.station_mm)/2,cover=spans.filter(s=>s.lo<=t&&s.hi>=t);
   if(!cover.length)continue;
   const protectedCover=cover.filter(s=>s.component_owners.length>0),classes=[...new Set(protectedCover.map(s=>s.geometry_class))];
   const propertyConflict=new Set(cover.map(s=>propKey(s.properties))).size>1;
   const candidate=protectedCover.length===1?protectedCover[0]:null;
   const status=protectedCover.length>1?'MULTIPLE_COMPONENT_OWNERS':propertyConflict?'PROPERTY_CONFLICT':candidate?'ONE_COMPONENT_PRIORITY_REVIEW':cover.length>1?'DUPLICATE_PLAIN_REVIEW':'SINGLE_CARRIER_REVIEW';
   intervals.push({from:a.node,to:b.node,length_mm:b.station_mm-a.station_mm,coverage:cover.map(s=>s.element),component_priority:candidate?.element??null,classes,property_conflict:propertyConflict,status});
  }
  for(const p of stations.filter(s=>s.semantic_pointer_count>0)){
   checks+=spans.length;if(checks>budget)return {complete:false,groups:[],findings:[],reason:'semantic reference budget'};
   const covering=spans.filter(s=>s.lo+0.01<p.station_mm&&s.hi-0.01>p.station_mm);
   for(const s of covering){
    const e=by.get(s.element),v=sub(e.b,e.a),u=unit(v),t=dot(sub(p.xyz,e.a),u),offset=perp(p.xyz,e.a,u);
    if(t<=.01||t>=norm(v)-.01||offset>reviewLateral)continue;
    rebind.push({node:p.node,element:s.element,geometry_class:s.geometry_class,offset_mm:offset,station_from_mm:t,station_to_mm:norm(v)-t,semantic_references:p.references,
     status:offset>lateral?'OFF_AXIS_SOURCE_CONFIRMATION':s.geometry_class==='RIGID'?'INTERIOR_RIGID_SPLIT_WEIGHT_REVIEW':s.geometry_class==='PIPE'?'INTERIOR_PIPE_STATION_REVIEW':'PROTECTED_FITTING_INTERIOR_REVIEW'});
   }
  }
  const ranked=stations.slice().sort((a,b)=>b.semantic_pointer_count-a.semantic_pointer_count||Number(b.seed)-Number(a.seed)||a.node-b.node);
  const branch=stations.filter(s=>s.incident_elements.length>2).map(s=>s.node);
  const duplicateNames=[];
  for(const p of stations){
   const names=p.references.filter(r=>r.family==='NODENAME');
   if(names.length>1&&names.every(r=>r.value===names[0].value))duplicateNames.push({node:p.node,records:names,disposition:'SAME_NODE_SAME_NAME_CANONICALIZE_ONLY_WITH_ALIAS_LEDGER'});
  }
  const reasons=[...new Set(intervals.filter(i=>i.status==='MULTIPLE_COMPONENT_OWNERS'||i.property_conflict).map(i=>i.status)),...new Set(rebind.map(r=>r.status))];
  if(branch.length)reasons.push('BRANCH_PORT_AUTHORITY');
  if(duplicateNames.length)reasons.push('DUPLICATE_NAME_SLOT_REBIND');
  const review={id:'M13:'+g.elements.join(':'),kind:'CARRIER_PRIORITY_OVERLAP_REVIEW',disposition:'HOLD',nodes:stations.map(s=>s.node),elements:eids,distance_mm:null,
    detail:'Rank exact station references first; preserve geometric component owners separately. All expanded cross-track evidence and property conflicts require explicit review. No mutation.',
    strict_elements:g.elements,expanded_elements:[...adjacent].sort((a,b)=>a-b),node_ranking:ranked,ranking_scope:'informational across distinct stations; canonical node selection only by M09 physical-equivalence clusters',spans,intervals,interior_references:rebind,duplicate_names:duplicateNames,branch_nodes:branch,hold_reasons:reasons,
    write_authority:'NONE',strict_lateral_mm:lateral,review_lateral_mm:reviewLateral};
  groups.push(review);findings.push(review);
 }
 return {complete:true,groups,findings,checks,strict_overlap_count:overlap.findings.length,broad_overlap_count:broad.findings.length,write_authority:'NONE'};
}
