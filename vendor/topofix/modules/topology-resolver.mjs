import {admittedProfile,dialectFromText} from './native-dialect.mjs';
// M08/M09: immutable interval and second-pass semantic pointer review.
// Uses the admitted WASM report; never writes or guesses native records.
export const sub=(a,b)=>a.map((x,i)=>x-b[i]);
export const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export const norm=a=>Math.hypot(...a);
export const scale=(a,k)=>a.map(x=>x*k);
export const unit=a=>scale(a,1/norm(a));
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const validXYZ=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const key=(p,d)=>p.map(x=>Math.floor(x/d));
const grids=(p,d)=>{const a=key(p,d),out=[];for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)out.push([a[0]+x,a[1]+y,a[2]+z].join(','));return out};
export function inventory(report,text){
 const graph=report.original_graph,pg=report.port_graph;
 if(!admittedProfile(report,dialectFromText(text))||!graph||!pg||report.display_truncated||pg.ports_truncated||report.segments.length!==graph.element_count||pg.port_count!==pg.ports.length||graph.world_node_count!==graph.node_count)
   return {complete:false,reason:'Admitted complete world geometry and full untruncated port inventory required.'};
 const segs=report.segments, nodes=new Map(), ports=new Map(), owners=new Map(), component=new Map(), refs=new Map(), seeds=new Set();
 for(const c of graph.components){for(const n of c.nodes)component.set(n,c.id);for(const n of c.seed_nodes)seeds.add(n);}
 for(const e of segs){for(const [n,p] of [[e.from,e.a],[e.to,e.b]]){if(!validXYZ(p))return {complete:false,reason:'Invalid vertex'};if(!nodes.has(n))nodes.set(n,{node:n,xyz:p,incident:[]});nodes.get(n).incident.push(e.index)}}
 for(const p of pg.ports){if(!ports.has(p.element_index))ports.set(p.element_index,[]);ports.get(p.element_index).push(p)}
 for(const o of report.owners){if(!owners.has(o.element_index))owners.set(o.element_index,[]);owners.get(o.element_index).push(o)}
 function ref(n,r){if(!refs.has(n))refs.set(n,new Map());refs.get(n).set([r.family,r.pointer,r.slot,r.role].join('|'),r)}
 for(const r of report.node_references)ref(r.node,r);
 // NODENAME is attached by native FROM/TO position. Count only nonblank semantic slots.
 // The strict WASM parser has already validated block count/order.
 const lines=text.split(/\r?\n/);const start=lines.findIndex(x=>x.trim()==='#$ NODENAME');
 const end=lines.findIndex((x,i)=>i>start&&x.trim().startsWith('#$'));
 const names=start<0?[]:lines.slice(start+1,end<0?undefined:end);
 for(const o of report.owners.filter(x=>x.family==='NODENAME')){
  const line=names[o.pointer-1];if(typeof line!=='string')return {complete:false,reason:'Node-name pointer block missing'};
  for(const [node,slot,role,value] of [[o.from,1,'FROM',line.slice(2,28).trim()],[o.to,2,'TO',line.slice(28,53).trim()]])if(value)ref(node,{family:'NODENAME',pointer:o.pointer,slot,role,node,value});
 }
 return {complete:true,segs,nodes,ports,owners,component,refs,seeds,externalRefs:[...refs].filter(([n])=>!nodes.has(n)).map(([n,r])=>({node:n,references:[...r.values()]}))};
}
const spanFamilies=new Set(['RIGID','BEND','REDUCERS','EXPJT','OFFSETS','SIF&TEES','FLANGES','EQUIPMNT']);
const bbox=e=>({lo:e.a.map((x,i)=>Math.min(x,e.b[i])),hi:e.a.map((x,i)=>Math.max(x,e.b[i]))});
export function intervalOverlaps(inv,{lateral=1,minOverlap=1,angle=.5,budget=500000}={}){
 if(!inv.complete)return {complete:false,findings:[],checks:0};
 const segments=inv.segs.filter(e=>norm(sub(e.b,e.a))>1e-9).map(e=>({...e,...bbox(e)}));
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const e of segments)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],e.lo[i]);hi[i]=Math.max(hi[i],e.hi[i])}
 const ax=[0,1,2].reduce((a,b)=>hi[b]-lo[b]>hi[a]-lo[a]?b:a,0);
 segments.sort((a,b)=>a.lo[ax]-b.lo[ax]||a.index-b.index);
 let active=[],checks=0;const findings=[],cos=Math.cos(angle*Math.PI/180);
 const protectedOwners=e=>(inv.owners.get(e.index)||[]).filter(o=>spanFamilies.has(o.family));
 for(const a of segments){active=active.filter(b=>b.hi[ax]+lateral>=a.lo[ax]);for(const b of active){
  if(++checks>budget||findings.length>=10000)return {complete:false,checks,findings};
  if([0,1,2].some(i=>a.lo[i]>b.hi[i]+lateral||b.lo[i]>a.hi[i]+lateral))continue;
  const av=sub(a.b,a.a),bv=sub(b.b,b.a),al=norm(av),bl=norm(bv),u=unit(av),v=unit(bv),uv=dot(u,v);
  if(Math.abs(uv)<cos)continue;
  // Measure only the common projected interval, not the entire longer element.
  const t0=dot(sub(b.a,a.a),u),t1=dot(sub(b.b,a.a),u),lo=Math.max(0,Math.min(t0,t1)),hi=Math.min(al,Math.max(t0,t1));
  if(hi-lo<=minOverlap)continue;
  const point=t=>add(b.a,scale(v,(t-t0)/uv));
  const offset=t=>norm(sub(point(t),add(a.a,scale(u,t))));
  const maxOffset=Math.max(offset(lo),offset(hi));
  if(maxOffset>lateral)continue;
  const pa=protectedOwners(a),pb=protectedOwners(b),conflict=pa.length>0&&pb.length>0;
  const ids=[a.index,b.index].sort((x,y)=>x-y),nodes=[a.from,a.to,b.from,b.to].sort((x,y)=>x-y);
  const ownerRows=[{element:a.index,owners:pa},{element:b.index,owners:pb}].sort((x,y)=>x.element-y.element);
  findings.push({id:'M08:'+ids.join(':'),kind:conflict?'PROTECTED_SPAN_OVERLAP_CONFLICT':'INTERVAL_OVERLAP_REVIEW',disposition:'HOLD',nodes:[...new Set(nodes)],elements:ids,distance_mm:hi-lo,detail:`Common interval ${(hi-lo).toFixed(3)} mm; max cross-track ${maxOffset.toFixed(3)} mm. ${conflict?'Two independently pointer-owned spans; neither may be dropped.':'Reconstruct non-overlapping stations; preserve node and member data.'}`,max_offset_mm:maxOffset,protected_spans:ownerRows,interval_xyz:[add(a.a,scale(u,lo)),add(a.a,scale(u,hi))]});
 }active.push(a)}
 return {complete:true,checks,findings:findings.sort((a,b)=>a.elements[0]-b.elements[0]||a.elements[1]-b.elements[1])};
}
export function resolvePointers(inv,{tolerance=.01,budget=500000}={}){
 if(!inv.complete)return {complete:false,checks:0,findings:[],ledger:[]};
 // Only equivalent physical stations enter the ID ranking. No transitive snapping.
 const ns=[...inv.nodes.values()].sort((a,b)=>a.node-b.node),grid=new Map(),adj=new Map(ns.map(n=>[n.node,new Set()]));
 let checks=0;for(const n of ns){for(const k of grids(n.xyz,tolerance))for(const m of grid.get(k)||[]){if(++checks>budget)return {complete:false,checks,findings:[],ledger:[]};if(norm(sub(n.xyz,m.xyz))<=tolerance){adj.get(n.node).add(m.node);adj.get(m.node).add(n.node)}}const k=key(n.xyz,tolerance).join(',');if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n)}
 const ledger=ns.map(n=>({node:n.node,xyz:n.xyz,seed:inv.seeds.has(n.node),references:[...(inv.refs.get(n.node)?.values()||[])],incident_elements:n.incident,element_owner_slots:n.incident.flatMap(i=>inv.owners.get(i)||[]).filter(o=>spanFamilies.has(o.family))})),by=new Map(ledger.map(n=>[n.node,n]));
 function rank(a,b){return b.references.length-a.references.length||Number(b.seed)-Number(a.seed)||a.node-b.node}
 const visited=new Set(),findings=[];for(const n of ns){if(visited.has(n.node))continue;const ids=[],stack=[n.node];visited.add(n.node);while(stack.length){let i=stack.pop();ids.push(i);for(const j of adj.get(i))if(!visited.has(j)){visited.add(j);stack.push(j)}}if(ids.length<2)continue;
  ids.sort((a,b)=>a-b);const clique=ids.every(a=>ids.every(b=>a===b||adj.get(a).has(b)));
  const ranked=ids.map(i=>by.get(i)).sort(rank);const primary=clique?ranked[0].node:null;
  const aliases=clique?ranked.slice(1).map(x=>({from:x.node,to:primary,references:x.references,seed:x.seed,element_owner_slots:x.element_owner_slots})):[];
  const reasons=[];if(!clique)reasons.push('transitive non-equivalent cluster');if(ranked.filter(n=>n.seed).length>1)reasons.push('multiple authoritative seeds');if(ranked.some(n=>n.element_owner_slots.length))reasons.push('protected fitting endpoints');if(new Set(ids.map(i=>inv.component.get(i))).size>1)reasons.push('different components');if(ids.some(i=>by.get(i).incident_elements.some(e=>inv.segs.find(s=>s.index===e&&ids.includes(s.from)&&ids.includes(s.to)))))reasons.push('would collapse a physical member');
  const cnodes=ranked.flatMap(x=>x.references).filter(r=>r.role==='CNODE');if(cnodes.some(c=>ranked.some(x=>x.references.some(r=>r.family===c.family&&r.pointer===c.pointer&&r.slot===c.slot&&r.role==='PRIMARY'))))reasons.push('would create self-CNode');
  findings.push({id:'M09:'+ids.join(':'),kind:'NODE_POINTER_EQUIVALENCE_REVIEW',disposition:'HOLD',nodes:ids,elements:[...new Set(ranked.flatMap(n=>n.incident_elements))],detail:clique?`Canonical candidate N${primary}: highest distinct semantic pointer count; alias map is review-only. ${reasons.join('; ')}`:'Non-clique near-node cluster; do not merge transitively.',distance_mm:null,canonical_node:primary,ranked_nodes:ranked.map(n=>({node:n.node,pointer_count:n.references.length,seed:n.seed})),aliases,reasons});
 }
 return {complete:true,checks,findings,ledger,external_references:inv.externalRefs};
}

// Interval clusters are review plans, not new beam/rigid segmentation.
// Preserve exact station coordinates and protect the whole source fitting span.
export function intervalPlans(inv,overlap){
 if(!inv.complete||!overlap.complete)return [];
 const by=new Map(inv.segs.map(e=>[e.index,e])),adj=new Map();
 for(const f of overlap.findings){const [a,b]=f.elements;for(const [x,y] of [[a,b],[b,a]]){if(!adj.has(x))adj.set(x,new Set());adj.get(x).add(y)}}
 const seen=new Set(),plans=[];
 for(const i of [...adj.keys()].sort((a,b)=>a-b)){if(seen.has(i))continue;const group=[],q=[i];seen.add(i);while(q.length){const a=q.pop();group.push(a);for(const b of adj.get(a))if(!seen.has(b)){seen.add(b);q.push(b)}}
  if(group.length>1000){plans.push({elements:group,status:'HOLD_CLUSTER_LIMIT'});continue}
  const rows=group.map(i=>by.get(i)),carrier=rows.slice().sort((a,b)=>norm(sub(b.b,b.a))-norm(sub(a.b,a.a))||a.index-b.index)[0];
  const origin=carrier.a,axis=unit(sub(carrier.b,origin)),t=p=>dot(sub(p,origin),axis);
  const stationIds=[...new Set(rows.flatMap(e=>[e.from,e.to]))];
  const stations=stationIds.map(n=>({node:n,xyz:inv.nodes.get(n).xyz,station_mm:t(inv.nodes.get(n).xyz),references:[...(inv.refs.get(n)?.values()||[])],seed:inv.seeds.has(n)})).sort((a,b)=>a.station_mm-b.station_mm||a.node-b.node);
  const spans=rows.map(e=>({element:e.index,from:e.from,to:e.to,lo:Math.min(t(e.a),t(e.b)),hi:Math.max(t(e.a),t(e.b)),protected:(inv.owners.get(e.index)||[]).filter(o=>spanFamilies.has(o.family))}));
  const sections=[];for(let j=1;j<stations.length;j++){const a=stations[j-1],b=stations[j];if(b.station_mm-a.station_mm<1e-6)continue;const mid=(a.station_mm+b.station_mm)/2,covers=spans.filter(e=>e.lo<=mid&&e.hi>=mid),p=covers.filter(e=>e.protected.length);
   sections.push({from:a.node,to:b.node,projected_length_mm:b.station_mm-a.station_mm,covers:covers.map(e=>e.element),protected_covers:p.map(e=>e.element),disposition:p.length>1?'HOLD_CONFLICTING_PROTECTED_SPANS':p.length===1?'PRESERVE_FULL_PROTECTED_SPAN_REVIEW_OTHER_COVERAGE':covers.length>1?'REVIEW_DUPLICATE_PLAIN_COVERAGE':'RETAIN_OR_REVIEW_GAP'});
  }
  plans.push({elements:group.sort((a,b)=>a-b),status:'HOLD_REVIEW',axis,origin,stations,spans,sections,write_authority:'NONE',note:'Projected planning intervals do not split, shorten or move actual fittings. Reconcile source line identity and component authority before committing geometry.'});
 }
 return plans;
}

const gapKinds=new Set(['POSSIBLE_ENDPOINT_GAP','DIRECTIONAL_PORT_PROBE_HIT','AMBIGUOUS_ENDPOINT']);
export function topologyReview(report,text,options={}){
 const inv=inventory(report,text);
 const interval=intervalOverlaps(inv,{lateral:options.carrier_perp_mm??1,minOverlap:options.overlap_mm??1,angle:2,budget:options.max_pair_checks??500000});
 const pointer=resolvePointers(inv,{budget:options.max_pair_checks??500000});
 const blockers=report.issues.filter(i=>!gapKinds.has(i.kind)).map(i=>i.id);
 const complete=inv.complete&&interval.complete&&pointer.complete;
 const gate=complete&&blockers.length===0&&interval.findings.length===0&&pointer.findings.length===0&&!(report.external_cnodes||[]).length;
 return {source_sha256:report.input_sha256,options_sha256:report.options_sha256,complete,gate:gate?'TOPOFIX_CHECKS_PASS':'TOPOFIX_HOLD',reason:inv.reason??null,base_blocker_count:blockers.length,interval,pointer,interval_plans:intervalPlans(inv,interval),findings:[...interval.findings,...pointer.findings]};
}

// Additional diagnostics cannot invalidate already qualified exact deletion merely
// because they describe the very same zero leaf/duplicate; unrelated findings block.
export function permittedNativeActions(base,review){
 if(!review.complete)return [];
 return (base.eligible_actions||[]).filter(a=>review.findings.every(f=>{
  if(a.kind==='REMOVE_EXACT_DUPLICATE'&&f.kind==='INTERVAL_OVERLAP_REVIEW')
    return f.elements.includes(a.element_index)&&f.nodes.length===2&&f.nodes.includes(a.from)&&f.nodes.includes(a.to)&&f.protected_spans.every(x=>!x.owners.length);
  if(a.kind==='REMOVE_ZERO_LEAF'&&f.kind==='NODE_POINTER_EQUIVALENCE_REVIEW')
    return f.nodes.length===2&&f.nodes.includes(a.delete_node)&&f.nodes.includes(a.delete_node===a.from?a.to:a.from)&&f.ranked_nodes.find(n=>n.node===a.delete_node)?.pointer_count===0&&!f.ranked_nodes.find(n=>n.node===a.delete_node)?.seed;
  return false;
 }));
}
