// M15: independent reducer resolution. Detect isolated size outlier versus
// true transition; source reducer analogues are review candidates, not authority.
import {sub,dot,norm,unit,scale} from './topology-resolver.mjs';
import {geometryClass} from './same-class-spatial-order.mjs';
const same=(a,b,t=.01)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=t;
function rawReducers(text){
 const ls=text.split(/\r?\n/),a=ls.findIndex(l=>l.trim()==='#$ REDUCERS');if(a<0)return [];
 let b=ls.findIndex((l,k)=>k>a&&l.trim().startsWith('#$'));if(b<0)b=ls.length;
 return ls.slice(a+1,b).map(l=>{const v=l.trim().split(/\s+/).map(x=>Number(x.replace(/[dD]/,'E')));return v.length===5&&v.every(Number.isFinite)&&v[0]>0&&v[1]>0?{outlet_od_mm:v[0],outlet_wt_mm:v[1],raw:v}:null});
}
export function reducerResolution(inv,report,text,{angle=2,axialTolerance=1,offsetTolerance=1,budget=500000}={}){
 if(!inv.complete||!report.scan_complete||!Number.isFinite(budget)||budget<1)return {complete:false,findings:[],outliers:[],transition_reviews:[]};
 const by=new Map(inv.segs.map(e=>[e.index,e])),raw=rawReducers(text),missing=report.port_graph.diameter_transitions.filter(t=>t.fitting_authority==='HOLD_MISSING_REDUCER_DEFINITION'),missingNodes=new Set(missing.map(t=>t.node));
 let checks=0;const outliers=[],resolved=new Set(),transition_reviews=[],findings=[];
 const port=(i,n)=>(inv.ports.get(i)||[]).find(p=>p.node===n);
 const properties=(i,n)=>port(i,n)?.properties;
 const owner=(i)=>(inv.owners.get(i)||[]).find(o=>o.family==='REDUCERS');
 function size(i,n){
  const p=properties(i,n),r=owner(i),e=by.get(i);
  if(!p)return null;if(r&&n===e.to){const q=raw[r.pointer-1];return q?{od_mm:q.outlet_od_mm,wt_mm:q.outlet_wt_mm,material:p.material}:null}
  return {od_mm:p.od_mm,wt_mm:p.wt_mm,material:p.material};
 }
 function other(e,n){return e.from===n?e.to:e.from}
 function terminalAnchor(e,n){return (inv.nodes.get(n)?.incident||[]).length===1&&[...(inv.refs.get(n)?.values()||[])].some(r=>r.family==='RESTRANT'&&r.role==='PRIMARY'&&r.raw_type===1)}
 function uniqueAdjacent(e,n){const ids=(inv.nodes.get(n)?.incident||[]).filter(i=>i!==e.index);return ids.length===1?by.get(ids[0]):null}
 function axisAt(e,n){return unit(sub(inv.nodes.get(other(e,n)).xyz,inv.nodes.get(n).xyz))}
 function shape(e,prior,from){if(!prior)return null;const toward=scale(axisAt(prior,from),-1),d=sub(inv.nodes.get(other(e,from)).xyz,inv.nodes.get(from).xyz);const axial=dot(d,toward);return {axial_mm:axial,cross_track_mm:norm(sub(d,scale(toward,axial))),length_mm:norm(d)}}
 // A double mismatch on one unchanged component is resolved as a size
 // candidate only with two independent agreeing neighbors, both collinear.
 for(const e of inv.segs){
  if(++checks>budget)return {complete:false,findings:[],outliers:[],transition_reviews:[]};
  if(!missingNodes.has(e.from)||!missingNodes.has(e.to)||!['RIGID','PIPE'].includes(geometryClass(inv,e.index)))continue;
  const a=uniqueAdjacent(e,e.from),b=uniqueAdjacent(e,e.to);if(!a||!b||a.index===b.index)continue;
  const x=size(a.index,e.from),y=size(b.index,e.to),p=size(e.index,e.from);if(!x||!y||!p)continue;
  if(!same(x.od_mm,y.od_mm)||same(x.od_mm,p.od_mm)||!same(x.wt_mm,y.wt_mm)||!same(x.wt_mm,p.wt_mm)||x.material!==y.material||x.material!==p.material)continue;
  if(dot(axisAt(e,e.from),axisAt(a,e.from))>-Math.cos(angle*Math.PI/180)||dot(axisAt(e,e.to),axisAt(b,e.to))>-Math.cos(angle*Math.PI/180))continue;
  const owners=inv.owners.get(e.index)||[];if(owners.some(o=>!['RIGID','RESTRANT','NODENAME'].includes(o.family)))continue;
  const r={id:'M15:OUTLIER:'+e.index,kind:'REDUCER_DIAMETER_OUTLIER_REVIEW',disposition:'REVIEW_NOT_AUTHORIZED',nodes:[e.from,e.to],elements:[a.index,e.index,b.index],distance_mm:null,
   detail:'Both independent adjacent ports agree on OD/WT; isolated outlier size can be reviewed without adding reducers or changing component geometry/weight.',
   element:e.index,component_class:geometryClass(inv,e.index),old_od_mm:p.od_mm,proposed_od_mm:x.od_mm,wt_mm:p.wt_mm,neighbor_ports:[{element:a.index,node:e.from,...x},{element:b.index,node:e.to,...y}],owner_records:owners,write_authority:'NONE'};
  outliers.push(r);findings.push(r);resolved.add(e.from);resolved.add(e.to);
 }
 // Source library includes explicit reducer owners only. Require orientation
 // corroboration at initial and terminal ports where physical neighbors exist.
 const templates=[];
 for(const e of inv.segs){
  const r=owner(e.index);if(!r)continue;const q=raw[r.pointer-1],p=size(e.index,e.from);if(!q||!p)continue;
  const prev=uniqueAdjacent(e,e.from),next=uniqueAdjacent(e,e.to);
  const a=prev?size(prev.index,e.from):null,b=next?size(next.index,e.to):null;
  const sourceInletCorroborated=a?same(a.od_mm,p.od_mm):terminalAnchor(e,e.from),sourceOutletCorroborated=b?same(b.od_mm,q.outlet_od_mm):terminalAnchor(e,e.to);
  if(!sourceInletCorroborated||!sourceOutletCorroborated||!prev&&!next)continue;
  const forward=shape(e,prev,e.from),reverse=shape(e,next,e.to);
  templates.push({element:e.index,pointer:r.pointer,inlet:p,outlet:{od_mm:q.outlet_od_mm,wt_mm:q.outlet_wt_mm,material:p.material},raw:q.raw,forward,reverse,sourceInletCorroborated,sourceOutletCorroborated,terminal_anchor_at_from:!prev&&terminalAnchor(e,e.from),terminal_anchor_at_to:!next&&terminalAnchor(e,e.to)});
 }
 for(const t of missing){
  if(resolved.has(t.node))continue;
  const n=t.node,incident=t.incident_members.map(i=>by.get(i)),hypotheses=[];
  for(const e of incident){
   const prior=incident.find(x=>x.index!==e.index),end=other(e,n),next=uniqueAdjacent(e,end),a=size(prior.index,n),b=size(e.index,end),sh=shape(e,prior,n),far=next?size(next.index,end):null;
   if(!a||!b||!sh)continue;
   const matches=[];
   for(const q of templates){
    if(++checks>budget)return {complete:false,findings:[],outliers:[],transition_reviews:[]};
    const direct=same(a.od_mm,q.inlet.od_mm)&&same(b.od_mm,q.outlet.od_mm),rev=same(a.od_mm,q.outlet.od_mm)&&same(b.od_mm,q.inlet.od_mm);if(!direct&&!rev)continue;
    const s=direct?q.forward:q.reverse;if(!s)continue;
    matches.push({template_element:q.element,pointer:q.pointer,orientation:direct?'FORWARD':'REVERSED',raw:q.raw,axial_difference_mm:Math.abs(sh.axial_mm-s.axial_mm),offset_difference_mm:Math.abs(sh.cross_track_mm-s.cross_track_mm),shape_match:same(sh.axial_mm,s.axial_mm,axialTolerance)&&same(sh.cross_track_mm,s.cross_track_mm,offsetTolerance),wall_match:direct?same(a.wt_mm,q.inlet.wt_mm)&&same(b.wt_mm,q.outlet.wt_mm):same(a.wt_mm,q.outlet.wt_mm)&&same(b.wt_mm,q.inlet.wt_mm)});
   }
   const matching=matches.filter(m=>m.shape_match),profileCount=new Set(matching.map(m=>JSON.stringify(m.raw.slice(2)))).size;
   const safeClass=geometryClass(inv,e.index)==='PIPE';
   const nativeForward=e.from===n; // no automatic reversal of native row owner fields
   const eligible=safeClass&&nativeForward&&sh.axial_mm>0&&matching.length>0&&profileCount===1&&(far?same(far.od_mm,b.od_mm):terminalAnchor(e,end));
   const reviewedOutlet=far&&same(far.od_mm,b.od_mm)?far:b;
   hypotheses.push({element:e.index,from:n,to:end,geometry_class:geometryClass(inv,e.index),inlet:a,outlet:reviewedOutlet,original_span_outlet:b,far_connected_port:far,shape:sh,template_matches:matches,eligible_for_review:eligible,proposed_raw_reducer:eligible?[reviewedOutlet.od_mm,reviewedOutlet.wt_mm,...matching[0].raw.slice(2)]:null,provisional_template_only:eligible,wall_disagreement_with_templates:matching.some(m=>!m.wall_match),wall_disagreement_at_far_port:!!far&&!same(far.wt_mm,b.wt_mm)});
  }
  const candidates=hypotheses.filter(h=>h.eligible_for_review);
  const r={id:'M15:TRANSITION:'+n,kind:'REDUCER_TRANSITION_TEMPLATE_REVIEW',disposition:'HOLD',nodes:[n],elements:t.incident_members,distance_mm:null,detail:candidates.length===1?'Unique geometric analogue on existing plain span. Native reducer parameters remain template-derived and require owner review.':'No unique source-backed plain span/reducer shape. Retain transition and obtain fitting authority.',transition_node:n,hypotheses,selected_review:candidates.length===1?candidates[0]:null,write_authority:'NONE'};
  transition_reviews.push(r);findings.push(r);
 }
 return {complete:true,checks,outliers,transition_reviews,findings,source_templates:templates,write_authority:'NONE'};
}
