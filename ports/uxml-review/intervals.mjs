// Physical interval corroboration only. No map promotion, geometry edits, or load duplication.
// Topology is explicit: shared anchor identity or reciprocal port references, never proximity alone.
import {register} from './core.mjs';
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),len=v=>Math.hypot(...v),scale=(a,k)=>a.map(x=>x*k),distance=(a,b)=>len(sub(a,b));
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
function index(doc){
 const maps=new Map(),dupes=new Set(),warnings=[];
 for(const o of doc.objects.values()){const k=JSON.stringify([o.collection,o.id]);if(maps.has(k))dupes.add(k);else maps.set(k,o)}
 const by=(c,id)=>{const k=JSON.stringify([c,String(id??'')]);return dupes.has(k)?null:maps.get(k)};
 const anchors=[...doc.objects.values()].filter(x=>x.collection==='Anchors'&&valid(x.xyz)&&by('Anchors',x.id)===x);
 const parent=new Map(anchors.map(x=>[x.id,x.id]));
 function root(id){if(!parent.has(id))return null;let r=id;while(parent.get(r)!==r)r=parent.get(r);while(id!==r){const p=parent.get(id);parent.set(id,r);id=p}return r}
 function union(a,b){const A=root(a),B=root(b);if(A&&B&&A!==B)parent.set(B,A)}
 // Port pairs must be explicit, reciprocal, own their anchors and coincide.
 const ports=[...doc.objects.values()].filter(o=>o.collection==='Ports');
 for(const p of ports){const v=p.value;if(typeof v.connectsTo!=='string'||v.connectsTo==='ENDPOINT'||v.connectsTo==='')continue;
  const q=by('Ports',v.connectsTo),a=by('Anchors',v.anchorId),b=by('Anchors',q?.value.anchorId),c=by('Components',v.componentId),d=by('Components',q?.value.componentId);
  if(!q||q===p||q.value.connectsTo!==p.id||!a||!b||!valid(a.xyz)||!valid(b.xyz)||!c||!d||a.value.componentId!==c.id||b.value.componentId!==d.id||!c.value.portIds?.includes(p.id)||!d.value.portIds?.includes(q.id)||distance(a.xyz,b.xyz)>1e-6){warnings.push({kind:'PORT_CONNECTION_UNASSESSED',port:p.id});continue}
  union(a.id,b.id);
 }
 const segments=[],adj=new Map();
 for(const s of doc.objects.values())if(s.collection==='Segments'){
  const v=s.value,a=by('Anchors',v.startAnchorId),b=by('Anchors',v.endAnchorId),c=by('Components',v.componentId);
  const A=root(a?.id),B=root(b?.id);
  const validOwner=c?.semantic==='PIPE'&&c.value.segmentIds?.includes(s.id)&&c.value.anchorIds?.includes(a?.id)&&c.value.anchorIds?.includes(b?.id)&&a?.value.componentId===c.id&&b?.value.componentId===c.id;
  if(v.type!=='PIPE_AXIS'||!validOwner||!valid(a?.xyz)||!valid(b?.xyz)||!A||!B||A===B||distance(a.xyz,b.xyz)<=1e-8){warnings.push({kind:'NONPIPE_OR_UNQUALIFIED_MEMBER',member:s.id});continue}
  const e={id:s.id,key:s.key,owner:c.id,a:a.id,b:b.id,from:A,to:B,p:a.xyz,q:b.xyz,length:distance(a.xyz,b.xyz),od:c.value.derived?.engineeringGeometry?.odMm??null,wt:c.value.derived?.engineeringGeometry?.wallThicknessMm??null};
  segments.push(e);for(const n of [A,B]){if(!adj.has(n))adj.set(n,[]);adj.get(n).push(e)}
 }
 return {by,root,segments,adj,warnings};
}
function pairMap(a,b,confirmed,registrationAnchors,tolerance){
 // Refit from current reviewed inputs; no caller-supplied transform accepted.
 const approved=new Set(confirmed.map(p=>JSON.stringify([p.source,p.target])));
 if(registrationAnchors.some(p=>!approved.has(JSON.stringify([p.source,p.target]))))throw Error('Registration anchor not in reviewed pair ledger');
 const fit=register(a,b,registrationAnchors,tolerance);if(!fit.accepted)throw Error('Current noncollinear registration required');
 const A=index(a),B=index(b),map=new Map(),reverse=new Map(),ambiguous=new Set();
 for(const p of confirmed){const x=a.objects.get(p.source),y=b.objects.get(p.target);if(x?.collection!=='Anchors'||y?.collection!=='Anchors')continue;const u=A.root(x.id),v=B.root(y.id);if(!u||!v)continue;
  if((map.has(u)&&map.get(u)!==v)||(reverse.has(v)&&reverse.get(v)!==u)){ambiguous.add(u);if(reverse.has(v))ambiguous.add(reverse.get(v));}
  map.set(u,v);reverse.set(v,u);
 }
 for(const u of ambiguous)map.delete(u);
 return {fit,A,B,map,ambiguous};
}
export function intervalReview(a,b,confirmed,anchors,tolerance=1,direction='A→B'){
 if(!['A→B','B→A'].includes(direction)||!Number.isFinite(tolerance)||tolerance<=0||tolerance>1000)throw Error('Explicit direction and positive bounded tolerance required');
 if(direction==='B→A'){const swap=p=>({source:p.target,target:p.source});[a,b]=[b,a];confirmed=confirmed.map(swap);anchors=anchors.map(swap)}
 const {fit,A,B,map,ambiguous}=pairMap(a,b,confirmed,anchors,tolerance);
 const transform=p=>fit.rotation.map((r,i)=>dot(r,p)+fit.translation[i]),rows=[],reverse=new Map();let budget=1000000;
 for(const e of A.segments){const base={source:e.id,sourceOwner:e.owner,lengthMm:e.length,covers:[],authority:'READ_ONLY_INTERVAL_EVIDENCE'};
  const from=map.get(e.from),to=map.get(e.to);
  if(!from||!to||from===to){rows.push({...base,status:ambiguous.has(e.from)||ambiguous.has(e.to)?'AMBIGUOUS_ENDPOINT_MAPPING':'ENDPOINTS_UNREVIEWED'});continue}
  const p=transform(e.p),q=transform(e.q),v=sub(q,p),L=len(v),u=scale(v,1/L),projection=x=>dot(sub(x,p),u),off=x=>len(sub(sub(x,p),scale(u,projection(x))));
  let node=from,at=0,visited=new Set(),covers=[],status='INTERVAL_REVIEW';const eps=Math.min(tolerance,1e-6);
  while(node!==to){
   if(--budget<0)throw Error('Interval traversal budget exceeded');
   if(visited.has(node)){status='CYCLE_REVIEW';break}visited.add(node);
   const next=[];for(const z of B.adj.get(node)??[]){if(--budget<0)throw Error('Interval traversal budget exceeded');const forward=z.from===node,front=forward?z.p:z.q,back=forward?z.q:z.p,start=projection(front),end=projection(back);
    if(off(front)>eps||off(back)>eps||Math.abs(start-at)>eps||end-start<=1e-8||start < -eps||end>L+eps)continue;
    next.push({edge:z,node:forward?z.to:z.from,start,end,orientation:forward?'FORWARD':'REVERSED'});
   }
   if(next.length!==1){status=next.length?'AMBIGUOUS_PATH':'INCOMPLETE_OR_DISCONNECTED';break}
   const n=next[0],z=n.edge;covers.push({target:z.id,targetOwner:z.owner,fromMm:n.start,toMm:n.end,targetLengthMm:z.length,orientation:n.orientation,sectionA:{odMm:e.od,wtMm:e.wt},sectionB:{odMm:z.od,wtMm:z.wt}});node=n.node;at=n.end;
  }
  if(status==='INTERVAL_REVIEW'&&Math.abs(at-L)>eps)status='PARTIAL_COVERAGE';
  if(status==='INTERVAL_REVIEW'){
   if(covers.some(c=>![c.sectionA.odMm,c.sectionA.wtMm,c.sectionB.odMm,c.sectionB.wtMm].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)))status='SECTION_UNASSESSED';
   else if(covers.some(c=>c.sectionA.odMm!==c.sectionB.odMm||c.sectionA.wtMm!==c.sectionB.wtMm))status='SECTION_CHANGED_REVIEW';
   else status=covers.length===1?'ONE_MEMBER_REVIEW':'SPLIT_COVERAGE_REVIEW';
   for(const c of covers){if(!reverse.has(c.target))reverse.set(c.target,[]);reverse.get(c.target).push(e.id)}
  }
  rows.push({...base,status,covers,coveredMm:at,targetEndpoints:[from,to]});
 }
 for(const row of rows)if(row.covers.some(c=>(reverse.get(c.target)?.length??0)>1))row.status='TARGET_REUSE_REVIEW';
 return {schema:'CIIWorkSpace.UxmlIntervalReview/1',aSha:a.sha,bSha:b.sha,direction,toleranceMm:tolerance,fit,rows,warnings:{source:A.warnings,target:B.warnings},authority:'READ_ONLY_NO_TRANSFER'};
}
