// Physical interval corroboration only. No map promotion, geometry edits, or load duplication.
// Topology is explicit: shared anchor identity or reciprocal port references, never proximity alone.
import {register} from './core.mjs';
import {uniqueCanonicalObject,graphOwnerReview,reciprocalPortReview,pointWitness} from './identity.mjs';
import {sectionAuthority} from './section-authority.mjs';
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),len=v=>Math.hypot(...v),scale=(a,k)=>a.map(x=>x*k),distance=(a,b)=>len(sub(a,b));
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
function index(doc){
 const maps=new Map(),dupes=new Set(),warnings=[],badAnchors=new Set(),badOwners=new Set(),rejected=[];
 for(const o of doc.objects.values()){const k=JSON.stringify([o.collection,o.id]);if(maps.has(k))dupes.add(k);else maps.set(k,o)}
 const by=(c,id)=>{if(typeof id!=='string'||!id.trim())return null;const k=JSON.stringify([c,id]),o=maps.get(k);return !dupes.has(k)&&uniqueCanonicalObject(doc,o)?o:null};
 const anchors=[...doc.objects.values()].filter(x=>x.collection==='Anchors'&&valid(x.xyz)&&pointWitness(x)&&by('Anchors',x.id)===x);
 const parent=new Map(anchors.map(x=>[x.id,x.id]));
 function root(id){if(!parent.has(id))return null;let r=id;while(parent.get(r)!==r)r=parent.get(r);while(id!==r){const p=parent.get(id);parent.set(id,r);id=p}return r}
 function union(a,b){const A=root(a),B=root(b);if(A&&B&&A!==B)parent.set(B,A)}
 const mark=(v,owner)=>{for(const id of [v.anchorId,v.startAnchorId,v.endAnchorId])if(typeof id==='string')badAnchors.add(id);if(owner&&v.componentId)badOwners.add(v.componentId)};
 // Port pairs must be explicit, reciprocal, own their anchors and coincide.
 const ports=[...doc.objects.values()].filter(o=>o.collection==='Ports');
 const memberCache=new WeakMap(),member=(owner,collection,id)=>{let sets=memberCache.get(owner);if(!sets){sets=new Map();memberCache.set(owner,sets)}if(!sets.has(collection)){const field={Ports:'portIds',Anchors:'anchorIds',Segments:'segmentIds'}[collection],arr=owner.value[field];sets.set(collection,new Set(Array.isArray(arr)?arr:[]))}return sets.get(collection).has(id)};
 for(const p of ports){const v=p.value;if(by('Ports',p.canonicalId)!==p){mark(v,false);warnings.push({kind:'PORT_IDENTITY_UNASSESSED',port:p.id});continue}const pair=reciprocalPortReview(p,by,doc.unit,member);if(!pair.connected)continue;
  const {q,a,b}=pair;
  if(!pair.ok){mark(v,false);if(q)mark(q.value,false);warnings.push({kind:'PORT_CONNECTION_UNASSESSED',port:p.id});continue}
  union(a.id,b.id);
 }
 const segments=[],adj=new Map();
 for(const s of doc.objects.values())if(s.collection==='Segments'){
  const v=s.value,a=by('Anchors',v.startAnchorId),b=by('Anchors',v.endAnchorId),c=by('Components',v.componentId);
  const A=root(a?.id),B=root(b?.id);
  const unique=by('Segments',s.canonicalId)===s;
  const validOwner=unique&&c?.semantic==='PIPE'&&member(c,'Segments',s.id)&&member(c,'Anchors',a?.id)&&member(c,'Anchors',b?.id)&&a?.value.componentId===c.id&&b?.value.componentId===c.id;
  if(v.type!=='PIPE_AXIS'||!validOwner||!valid(a?.xyz)||!valid(b?.xyz)||!A||!B||A===B||distance(a.xyz,b.xyz)<=1e-8){mark(v,!unique);const kind=unique?'NONPIPE_OR_UNQUALIFIED_MEMBER':'SEGMENT_IDENTITY_UNASSESSED';warnings.push({kind,member:s.id});rejected.push({source:s.id,sourceOwner:v.componentId,lengthMm:valid(a?.xyz)&&valid(b?.xyz)?distance(a.xyz,b.xyz):0,covers:[],status:kind,authority:'READ_ONLY_INTERVAL_EVIDENCE'});continue}
  const section=sectionAuthority(doc,c);
  const e={id:s.id,key:s.key,owner:c.id,a:a.id,b:b.id,from:A,to:B,p:a.xyz,q:b.xyz,length:distance(a.xyz,b.xyz),od:section.odMm,wt:section.wtMm,section};
  segments.push(e);for(const n of [A,B]){if(!adj.has(n))adj.set(n,[]);adj.get(n).push(e)}
 }
 const badRoots=new Set([...badAnchors].map(root).filter(Boolean));
 return {by,root,segments,adj,warnings,rejected,badRoots,badOwners};
}
function pairMap(a,b,confirmed,registrationAnchors,tolerance){
 // Refit from current reviewed inputs; no caller-supplied transform accepted.
 const approved=new Set(confirmed.map(p=>JSON.stringify([p.source,p.target])));
 if(registrationAnchors.some(p=>{const x=a.objects.get(p.source),y=b.objects.get(p.target);return x?.collection!=='Anchors'||y?.collection!=='Anchors'||!uniqueCanonicalObject(a,x)||!uniqueCanonicalObject(b,y)}))throw Error('Registration requires unique declared anchor identities');
 if(registrationAnchors.some(p=>!approved.has(JSON.stringify([p.source,p.target]))))throw Error('Registration anchor not in reviewed pair ledger');
 const fit=register(a,b,registrationAnchors,tolerance);if(!fit.accepted)throw Error('Current noncollinear registration required');
 const A=index(a),B=index(b),map=new Map(),reverse=new Map(),ambiguous=new Set();
 for(const p of confirmed){const x=a.objects.get(p.source),y=b.objects.get(p.target);if(x?.collection!=='Anchors'||y?.collection!=='Anchors'||!uniqueCanonicalObject(a,x)||!uniqueCanonicalObject(b,y))continue;const u=A.root(x.id),v=B.root(y.id);if(!u||!v)continue;
  if((map.has(u)&&map.get(u)!==v)||(reverse.has(v)&&reverse.get(v)!==u)){ambiguous.add(u);if(reverse.has(v))ambiguous.add(reverse.get(v));}
  map.set(u,v);reverse.set(v,u);
 }
 for(const u of ambiguous)map.delete(u);
 return {fit,A,B,map,ambiguous};
}
export function intervalReview(a,b,confirmed,anchors,tolerance=1,direction='A→B'){
 if(!['A→B','B→A'].includes(direction)||!Number.isFinite(tolerance)||tolerance<=0||tolerance>1000)throw Error('Explicit direction and positive bounded tolerance required');
 if(!a.authorityValid||!b.authorityValid)return {schema:'CIIWorkSpace.UxmlIntervalReview/1',aSha:a.sha,bSha:b.sha,direction,toleranceMm:tolerance,fit:{accepted:false,reason:'Noncanonical namespace or section authority; registration not evaluated'},rows:[...(direction==='A→B'?a:b).objects.values()].filter(o=>o.collection==='Segments').map(o=>({source:o.id,sourceOwner:o.value.componentId,lengthMm:null,covers:[],status:'SCHEMA_AUTHORITY_UNASSESSED',authority:'READ_ONLY_INTERVAL_EVIDENCE'})),warnings:{source:a.warnings,target:b.warnings},authority:'READ_ONLY_NO_TRANSFER'};
 if(direction==='B→A'){const swap=p=>({source:p.target,target:p.source});[a,b]=[b,a];confirmed=confirmed.map(swap);anchors=anchors.map(swap)}
 const {fit,A,B,map,ambiguous}=pairMap(a,b,confirmed,anchors,tolerance);
 const transform=p=>fit.rotation.map((r,i)=>dot(r,p)+fit.translation[i]),rows=[],reverse=new Map();let budget=1000000;
 for(const e of A.segments){const base={source:e.id,sourceOwner:e.owner,lengthMm:e.length,covers:[],authority:'READ_ONLY_INTERVAL_EVIDENCE'};
  const u0=scale(sub(e.q,e.p),1/e.length),off0=p=>len(sub(sub(p,e.p),scale(u0,dot(sub(p,e.p),u0))));
  const sourceBranch=[e.from,e.to].some(n=>{const all=A.adj.get(n)??[];return all.length>2||all.some(z=>z.key!==e.key&&(off0(z.p)>1e-6||off0(z.q)>1e-6))});
  if(sourceBranch||A.badOwners.has(e.owner)||A.badRoots.has(e.from)||A.badRoots.has(e.to)){rows.push({...base,status:'SOURCE_TOPOLOGY_UNASSESSED'});continue}
  const from=map.get(e.from),to=map.get(e.to);
  if(!from||!to||from===to){rows.push({...base,status:ambiguous.has(e.from)||ambiguous.has(e.to)?'AMBIGUOUS_ENDPOINT_MAPPING':'ENDPOINTS_UNREVIEWED'});continue}
  const p=transform(e.p),q=transform(e.q),v=sub(q,p),L=len(v),u=scale(v,1/L),projection=x=>dot(sub(x,p),u),off=x=>len(sub(sub(x,p),scale(u,projection(x))));
  let node=from,at=0,visited=new Set(),covers=[],status='INTERVAL_REVIEW',previous=null;const eps=Math.min(tolerance,1e-6);
  while(node!==to){
   if(--budget<0)throw Error('Interval traversal budget exceeded');
   if(visited.has(node)){status='CYCLE_REVIEW';break}visited.add(node);
   if(B.badRoots.has(node)){status='INCOMPLETE_OR_DISCONNECTED';break}
   const incident=B.adj.get(node)??[];
   if(previous&&incident.filter(z=>z.key!==previous).length>1){status='AMBIGUOUS_PATH';break}
   const next=[];for(const z of incident){if(--budget<0)throw Error('Interval traversal budget exceeded');const forward=z.from===node,front=forward?z.p:z.q,back=forward?z.q:z.p,start=projection(front),end=projection(back);
    if(off(front)>eps||off(back)>eps||Math.abs(start-at)>eps||end-start<=1e-8||start < -eps||end>L+eps)continue;
    next.push({edge:z,node:forward?z.to:z.from,start,end,orientation:forward?'FORWARD':'REVERSED'});
   }
   if(next.length!==1){status=next.length?'AMBIGUOUS_PATH':'INCOMPLETE_OR_DISCONNECTED';break}
   if(!previous&&(incident.length>2||incident.some(z=>z.key!==next[0].edge.key&&(off(z.p)>eps||off(z.q)>eps)))){status='AMBIGUOUS_PATH';break}
   if(B.badOwners.has(next[0].edge.owner)){status='INCOMPLETE_OR_DISCONNECTED';break}
   const n=next[0],z=n.edge;covers.push({target:z.id,targetOwner:z.owner,fromMm:n.start,toMm:n.end,targetLengthMm:z.length,orientation:n.orientation,sectionA:{odMm:e.od,wtMm:e.wt},sectionB:{odMm:z.od,wtMm:z.wt},sectionAuthorityA:e.section,sectionAuthorityB:z.section});previous=z.key;node=n.node;at=n.end;
  }
  if(status==='INTERVAL_REVIEW'&&(B.badRoots.has(node)||(B.adj.get(node)??[]).length>2||(B.adj.get(node)??[]).some(z=>z.key!==previous&&(off(z.p)>eps||off(z.q)>eps))))status='TARGET_ENDPOINT_TOPOLOGY_UNASSESSED';
  if(status==='INTERVAL_REVIEW'&&Math.abs(at-L)>eps)status='PARTIAL_COVERAGE';
  if(status==='INTERVAL_REVIEW'){
   if(covers.some(c=>!c.sectionAuthorityA.ok||!c.sectionAuthorityB.ok))status='SECTION_UNASSESSED';
   else if(covers.some(c=>c.sectionAuthorityA.fields.odMm.exact!==c.sectionAuthorityB.fields.odMm.exact||c.sectionAuthorityA.fields.wallThicknessMm.exact!==c.sectionAuthorityB.fields.wallThicknessMm.exact))status='SECTION_CHANGED_REVIEW';
   else status=covers.length===1?'ONE_MEMBER_REVIEW':'SPLIT_COVERAGE_REVIEW';
   for(const c of covers){if(!reverse.has(c.target))reverse.set(c.target,[]);reverse.get(c.target).push(e.id)}
  }
  rows.push({...base,status,covers,coveredMm:at,targetEndpoints:[from,to]});
 }
 rows.push(...A.rejected);
 for(const row of rows)if(row.covers.some(c=>(reverse.get(c.target)?.length??0)>1))row.status='TARGET_REUSE_REVIEW';
 // Keep the measured overlap and original ambiguity/reuse diagnostics;
 // only a would-be qualified correspondence must also have reciprocal ownership.
 for(const row of rows)if(['ONE_MEMBER_REVIEW','SPLIT_COVERAGE_REVIEW'].includes(row.status)&&(!graphOwnerReview(a,A.by('Components',row.sourceOwner))||row.covers.some(c=>!graphOwnerReview(b,B.by('Components',c.targetOwner)))))row.status='OWNER_GRAPH_UNASSESSED';
 return {schema:'CIIWorkSpace.UxmlIntervalReview/1',aSha:a.sha,bSha:b.sha,direction,toleranceMm:tolerance,fit,rows,warnings:{source:A.warnings,target:B.warnings},authority:'READ_ONLY_NO_TRANSFER'};
}
