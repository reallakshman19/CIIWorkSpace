// M14 owner rule: protected component > ordinary pipe. Determine disputed
// pipe diameter from both adjoining retained port sizes, with reducer end
// direction, not by a global majority or weight. Review-only, never deletes.
import {carrierPriorityReview} from './carrier-priority-review.mjs';
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<.01;
function reducerRows(text){
 const ls=text.split(/\r?\n/),i=ls.findIndex(l=>l.trim()==='#$ REDUCERS');if(i<0)return [];
 let j=ls.findIndex((l,k)=>k>i&&l.trim().startsWith('#$'));if(j<0)j=ls.length;
 return ls.slice(i+1,j).map(l=>{const a=l.trim().split(/\s+/).map(v=>Number(v.replace(/[dD]/,'E')));return a.length===5&&a.every(Number.isFinite)&&a[0]>0&&a[1]>0?{od_mm:a[0],wt_mm:a[1]}:null});
}
export function voteDiameter(choices,left,right){
 // A choice must agree with the maximum number of independently available
 // left/right retained port observations. Both sides are required to authorize
 // a review proposal; conflicting or tied votes are not silently broken.
 const candidates=[...new Set(choices.filter(x=>Number.isFinite(x)&&x>0))];
 const scores=candidates.map(od=>({od_mm:od,left:close(od,left),right:close(od,right),score:Number(close(od,left))+Number(close(od,right))})).sort((a,b)=>b.score-a.score||a.od_mm-b.od_mm);
 const winner=scores[0];return {left_od_mm:left??null,right_od_mm:right??null,scores,selected_od_mm:Number.isFinite(left)&&Number.isFinite(right)&&winner?.score>0&&(!scores[1]||winner.score>scores[1].score)?winner.od_mm:null};
}
export function componentSuperposition(inv,text,{lateral=1,reviewLateral=25,budget=500000}={}){
 const base=carrierPriorityReview(inv,{lateral,reviewLateral,budget});
 if(!base.complete)return {complete:false,groups:[],findings:[],write_authority:'NONE'};
 const reducers=reducerRows(text),groups=[],findings=[];
 for(const g of base.groups){
  const rows=new Map(g.spans.map(s=>[s.element,s]));
  const ports=g.spans.map(s=>{
   let from=s.properties?.od_mm??null,to=from,fromWT=s.properties?.wt_mm??null,toWT=fromWT,reducer=null;
   if(s.geometry_class==='REDUCERS'){
    const owner=s.component_owners.find(o=>o.family==='REDUCERS'),raw=reducers[(owner?.pointer??0)-1];to=raw?.od_mm??null;toWT=raw?.wt_mm??null;
    // Independent exact incident pipe/component end checks, avoiding this reducer.
    const adjacent=(node,od)=>[...(inv.nodes.get(node)?.incident||[])].filter(i=>i!==s.element).map(i=>{const p=(inv.ports.get(i)||[]).find(p=>p.node===node),ro=(inv.owners.get(i)||[]).find(o=>o.family==='REDUCERS');
     const endOD=ro&&p?.end==='TO'?reducers[ro.pointer-1]?.od_mm??null:p?.properties?.od_mm??null;return {element:i,od_mm:endOD,agrees:close(endOD,od)}});
    reducer={pointer:owner?.pointer??null,raw_outlet:raw??null,from_connected:adjacent(s.from,from),to_connected:adjacent(s.to,to)};
    reducer.from_verified=reducer.from_connected.some(v=>v.agrees);reducer.to_verified=reducer.to_connected.some(v=>v.agrees);
   }
   return {element:s.element,from_node:s.from,to_node:s.to,from_od_mm:from,to_od_mm:to,from_wt_mm:fromWT,to_wt_mm:toWT,reducer};
  });
  const pm=new Map(ports.map(p=>[p.element,p]));
  function onSide(s,node){
   const p=pm.get(s.element);if(!p)return null;
   if(s.geometry_class==='REDUCERS'){
    if(node===s.from&&p.reducer?.from_verified)return p.from_od_mm;
    if(node===s.to&&p.reducer?.to_verified)return p.to_od_mm;
    return null; // never vote a single diameter through a taper interior
   }return p.from_od_mm;
  }
  const intervals=g.intervals.map(it=>{
   const cover=it.coverage.map(i=>rows.get(i)),fit=cover.filter(s=>s.component_owners.length),pipe=cover.filter(s=>s.geometry_class==='PIPE');
   return {...it,component_candidates:fit.map(s=>s.element),pipe_candidates:pipe.map(s=>s.element),selected_element:fit.length===1?fit[0].element:fit.length===0&&pipe.length===1?pipe[0].element:null,
    pipe_trim_candidates:fit.length>0?pipe.map(s=>s.element):[],decision:fit.length>1?'KEEP_ALL_COMPONENTS_REALLOCATE_REVIEW':fit.length===1?'COMPONENT_PRIORITY_PIPE_CHOP':pipe.length===1?'KEEP_SINGLE_PIPE':'VOTE_ADJOINING_DIAMETERS'};
  });
  const initial=intervals.map(i=>i.selected_element);const at=(index,n)=>initial[index]!=null?onSide(rows.get(initial[index]),n):null;
  for(let i=0;i<intervals.length;i++){
   const it=intervals[i];if(it.decision!=='VOTE_ADJOINING_DIAMETERS')continue;
   const left=at(i-1,it.from),right=at(i+1,it.to);
   const v=voteDiameter(it.pipe_candidates.map(j=>rows.get(j).properties?.od_mm),left,right);it.diameter_vote=v;
   const matching=it.pipe_candidates.filter(j=>close(rows.get(j).properties?.od_mm,v.selected_od_mm));
   if(matching.length===1){
    it.selected_element=matching[0];it.pipe_trim_candidates=it.pipe_candidates.filter(j=>j!==matching[0]);it.decision='ADJOINING_DIAMETER_WINNER_REVIEW';
   }else it.decision='HOLD_DIAMETER_TIE_OR_PROPERTY_AUTHORITY';
  }
  // For nested same-class components keep the exact bounded component
  // footprint and offer reallocation of only the conflicting outer tail.
  // This is a review hypothesis, not license to discard/split component mass.
  const reallocation=[],nested=new Map(),stationMap=new Map(g.node_ranking.map(n=>[n.node,n.station_mm]));
  for(const it of intervals.filter(i=>i.component_candidates.length>1)){
   const candidates=it.component_candidates.map(i=>rows.get(i)),lo=stationMap.get(it.from),hi=stationMap.get(it.to);
   const exact=candidates.filter(s=>Math.abs(s.lo-lo)<.01&&Math.abs(s.hi-hi)<.01);
   if(exact.length!==1||!candidates.every(s=>s.geometry_class==='RIGID'&&close(s.properties?.od_mm,exact[0].properties?.od_mm)))continue;
   const inner=exact[0],outer=candidates.filter(s=>s.element!==inner.element);
   if(outer.some(s=>s.lo>lo+.01||s.hi<hi-.01))continue;
   it.preferred_review_element=inner.element;it.reallocation_reason='EXACT_NESTED_RIGID_FOOTPRINT';
   for(const o of outer)nested.set(o.element,inner.element);
   reallocation.push({from:it.from,to:it.to,preferred_component:inner.element,outer_components:outer.map(s=>s.element),reason:it.reallocation_reason,write_authority:'NONE'});
  }
  const side=(it,n)=>{let id=it?.preferred_review_element??it?.selected_element;if(id==null)return null;let s=rows.get(id),p=pm.get(id),od=onSide(s,n);if(!Number.isFinite(od))return null;return {od_mm:od,wt_mm:s.geometry_class==='REDUCERS'&&n===s.to?p.to_wt_mm:p.from_wt_mm};};
  for(let i=0;i<intervals.length;i++){
   const it=intervals[i],outer=it.selected_element;
   if(!nested.has(outer)||!it.pipe_candidates.length)continue;
   const l=side(intervals[i-1],it.from),r=side(intervals[i+1],it.to);
   if(!l||!r||!close(l.od_mm,r.od_mm)||!close(l.wt_mm,r.wt_mm))continue;
   const comp=rows.get(outer);if(close(comp.properties?.od_mm,l.od_mm)&&close(comp.properties?.wt_mm,l.wt_mm))continue;
   const matching=it.pipe_candidates.map(j=>rows.get(j)).filter(s=>close(s.properties?.od_mm,l.od_mm)&&close(s.properties?.wt_mm,l.wt_mm));
   const free=matching.filter(s=>s.other_owners.length===0);
   if(free.length!==1)continue;
   const remains=intervals.some(k=>k!==it&&k.selected_element===outer&&k.preferred_review_element==null);
   if(!remains)continue;
   it.preferred_review_element=free[0].element;it.reallocation_reason='NESTED_RIGID_OUTER_TAIL_TWO_SIDED_SECTION_AGREEMENT';
   reallocation.push({from:it.from,to:it.to,preferred_pipe:free[0].element,retained_outer_component:outer,left:l,right:r,reason:it.reallocation_reason,write_authority:'NONE'});
  }
  const fullTrim=g.spans.filter(s=>s.geometry_class==='PIPE'&&intervals.some(i=>i.coverage.includes(s.element))&&intervals.filter(i=>i.coverage.includes(s.element)).every(i=>i.pipe_trim_candidates.includes(s.element)&&i.selected_element!=null)).map(s=>({element:s.element,from:s.from,to:s.to,original_properties:s.properties,retained_node_refs:g.node_ranking.filter(n=>n.node===s.from||n.node===s.to).flatMap(n=>n.references),raw_owner_records:s.other_owners,disposition:'TRIM_REVIEW_REBIND_BEFORE_REMOVAL'}));
  const out={id:g.id.replace('M13:','M14:'),kind:'COMPONENT_SUPERPOSITION_OVERLAP_REVIEW',disposition:'HOLD',nodes:g.nodes,elements:g.elements,distance_mm:null,detail:'Components outrank ordinary pipe; disputed plain pipe diameter voted from adjoining retained port sizes and verified reducer ends. Preserve all node references and component payloads; review cuts and splits before native write.',intervals,component_span_reallocation_review:reallocation,port_evidence:ports,full_pipe_trim_candidates:fullTrim,interior_references:g.interior_references,duplicate_names:g.duplicate_names,branch_nodes:g.branch_nodes,write_authority:'NONE'};
  groups.push(out);findings.push(out);
 }
 return {complete:true,groups,findings,write_authority:'NONE'};
}
