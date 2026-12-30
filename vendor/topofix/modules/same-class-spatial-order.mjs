// Unified overlap-carrier review for PIPES and RIGIDS.
// Class matching ignores auxiliary payload/subparameters (e.g. rigid weight).
// Exact existing XYZ and node IDs remain authoritative. Raw payloads remain
// tied to their source owner records; reassigned intervals and length changes
// are visible review items, not an automatic write.
import {sub,dot,norm,unit,intervalOverlaps,intervalPlans} from './topology-resolver.mjs';
const geomFamilies=new Set(['BEND','RIGID','REDUCERS','EXPJT','OFFSETS','SIF&TEES','FLANGES','EQUIPMNT']);
export function geometryClass(inv,i){
 const classes=[...new Set((inv.owners.get(i)||[]).filter(o=>geomFamilies.has(o.family)).map(o=>o.family))].sort();
 return classes.length===0?'PIPE':classes.length===1?classes[0]:'COMPOSITE:'+classes.join('+');
}
export function sameClassSpatialOrder(inv,{lateral=1,budget=500000}={}){return spatialOrder(inv,{lateral,budget,mixed:false});}
export function spatialOrder(inv,{lateral=1,budget=500000,mixed=false}={}){
 if(!inv.complete)return {complete:false,candidates:[],holds:[]};
 const overlaps=intervalOverlaps(inv,{lateral,angle:2,budget});if(!overlaps.complete)return {complete:false,candidates:[],holds:[]};
 const by=new Map(inv.segs.map(e=>[e.index,e])),candidates=[],holds=[];
 for(const plan of intervalPlans(inv,overlaps)){
  const ids=plan.elements,classes=[...new Set(ids.map(i=>geometryClass(inv,i)))];
  const hold=reason=>holds.push({elements:ids,classes,reason});
  if(ids.length<2||ids.length>1000||(!mixed&&(classes.length!==1||!['PIPE','RIGID'].includes(classes[0])))||(mixed&&(classes.length<2||classes.some(c=>!['PIPE','RIGID','BEND'].includes(c))))){hold('mixed or protected geometric classes; no indiscriminate reordering');continue}
  const rows=ids.map(i=>by.get(i)),inc=new Map();
  for(const r of rows)for(const n of [r.from,r.to]){if(!inc.has(n))inc.set(n,[]);inc.get(n).push(r)}
  const ends=[...inc].filter(([n,e])=>e.length===1).map(([n])=>n);
  if(inc.size!==ids.length+1||ends.length!==2||[...inc].some(([n,e])=>e.length>2||(e.length===2&&inv.nodes.get(n).incident.length!==2))){hold('not a simple path with unchanged end boundaries');continue}
  // Source direction only for ranking original row order. No guessed reversal of source member metadata.
  const first=ends.find(n=>inc.get(n)[0].from===n);if(first===undefined){hold('source path direction ambiguous');continue}
  const path=[first],ordered=[],visited=new Set();let n=first,ok=true;
  while(ordered.length<ids.length){let r=inc.get(n).find(e=>!visited.has(e.index));if(!r||r.from!==n){ok=false;break}visited.add(r.index);ordered.push(r);n=r.to;path.push(n);}
  if(!ok||path.at(-1)===first){hold('source path direction not continuous');continue}
  const origin=inv.nodes.get(first).xyz,end=inv.nodes.get(path.at(-1)).xyz,axis=unit(sub(end,origin));if(!Number.isFinite(norm(axis))){hold('degenerate boundaries');continue}
  const pts=path.map(node=>{const p=inv.nodes.get(node).xyz,d=sub(p,origin),t=dot(d,axis),off=norm(sub(d,axis.map(x=>x*t)));return {node,xyz:p,t,off}}).sort((a,b)=>a.t-b.t||a.node-b.node);
  if(pts[0].node!==first||pts.at(-1).node!==path.at(-1)||pts.some((p,i)=>p.off>lateral||(i>0&&p.t-pts[i-1].t<.01))){hold('boundary order or spatial stations ambiguous');continue}
  const props=ordered.map(e=>inv.ports.get(e.index)?.[0]?.properties);
  const geom=p=>JSON.stringify([p?.od_mm,p?.wt_mm,p?.material]);if(props.some(p=>!p||geom(p)!==geom(props[0]))){hold('diameter/wall/material transition must be resolved before reordering');continue}
  if(mixed){
   // Keep the geometric owner order, retain the terminal bend corner and
   // refuse any non-geometric owner requiring a second-pass rewrite.
   if(props.some(p=>JSON.stringify(p)!==JSON.stringify(props[0]))){hold('mixed carrier engineering property mismatch');continue}
   const bendRows=ordered.filter(r=>geometryClass(inv,r.index)==='BEND');
   if(bendRows.length>1||(bendRows.length===1&&bendRows[0]!==ordered.at(-1))){hold('only a unique terminal bend corner is supported');continue}
   if(ordered.some(r=>(inv.owners.get(r.index)||[]).some(o=>!['RIGID','BEND'].includes(o.family)))){hold('node/element owner rebind requires separate resolver review');continue}
   if(bendRows.length){
    const r=bendRows[0],old=unit(sub(r.b,r.a)),revised=unit(sub(pts.at(-1).xyz,pts.at(-2).xyz));
    const corner=inv.nodes.get(r.to),out=inv.segs.filter(e=>e.index!==r.index&&(e.from===r.to||e.to===r.to));
    if(pts.at(-1).node!==r.to||corner.incident.length!==2||out.length!==1||dot(old,revised)<Math.cos(.01*Math.PI/180)){hold('bend corner or incoming axis would change');continue}
   }
  }
  const changes=ordered.map((r,i)=>{const a=pts[i],b=pts[i+1],old=sub(r.b,r.a),d=sub(b.xyz,a.xyz);return {element:r.index,old_nodes:[r.from,r.to],new_nodes:[a.node,b.node],old_delta_mm:old,new_delta_mm:d,old_length_mm:norm(old),new_length_mm:norm(d),owner_records:(inv.owners.get(r.index)||[])}});
  // Node-semantic references are retained at their exact station; identify owner changes
  // explicitly, rather than treating the reference payload as part of class matching.
  const refs=pts.flatMap(p=>[...(inv.refs.get(p.node)?.values()||[])]);
  const rebind=refs.map(r=>({reference:r,eligible_new_owners:changes.filter(c=>c.new_nodes.includes(r.node)).map(c=>c.element)}));
  const changesBy=new Map(changes.map(c=>[c.element,c]));const revised=inv.segs.map(e=>{const c=changesBy.get(e.index);if(!c)return e;return {...e,from:c.new_nodes[0],to:c.new_nodes[1],a:inv.nodes.get(c.new_nodes[0]).xyz,b:inv.nodes.get(c.new_nodes[1]).xyz}});
  const after=intervalOverlaps({...inv,segs:revised},{lateral,angle:2,budget});if(!after.complete){hold('postimage overlap scan incomplete');continue}
  const prior=new Set(overlaps.findings.map(x=>x.id));if(after.findings.some(x=>!prior.has(x.id))){hold('new overlap in proposed carrier');continue}
  const removed=overlaps.findings.filter(x=>!after.findings.some(y=>y.id===x.id)).map(x=>x.id);
  if(!removed.length){hold('no overlap eliminated');continue}
  candidates.push({id:(mixed?'M12:':'M11:')+ids.join(':'),kind:mixed?'MIXED_CLASS_SPATIAL_ORDER_REVIEW':'SAME_CLASS_SPATIAL_ORDER_REVIEW',disposition:'REVIEW_NOT_AUTHORIZED',class:mixed?'MIXED':classes[0],classes,elements:ids,nodes:pts.map(p=>p.node),distance_mm:0,detail:`${mixed?'Compatible mixed carrier; keep source element class order and terminal bend corner. Bend effective/default radius and changed spans require native review.':'Same '+classes[0]+' class; sort exact stations, never match by weight or raw auxiliary subfields.'} ${removed.length} overlap pairs removed in preview; no movement. Length/owner changes require review.`,source_chain:path,sorted_chain:pts.map(p=>p.node),station_refs:rebind,changed_segments:changes,removed_overlap_ids:removed,property_review:props.some(p=>JSON.stringify(p)!==JSON.stringify(props[0])),write_authority:'NONE'});
 }
 return {complete:true,candidates,holds};
}
