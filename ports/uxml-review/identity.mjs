// A UI serial or generic alias is never a canonical engineering identity.
export function declaredId(value){
 const v=value?.id;return typeof v==='string'&&v.length>0&&v.trim()===v&&!/[\u0000-\u001f\u007f]/.test(v)?v:null;
}
export function uniqueCanonicalObject(doc,o){
 return !!(o?.canonical&&o.canonicalId!==null&&o.canonicalId!==undefined&&!doc.duplicateObjectIds.has(JSON.stringify([o.collection,o.canonicalId])));
}

// A source-independent engineering write has no unresolved/native reference
// authority.  References may still be inspected; mere presence never proves
// authored provenance.  Keep this local to the affected object and its owned
// graph so a separate clean object is not disqualified by a dangling reference.
// Unqualified provenance declarations cannot establish authored authority.
// The sole structured source exception is the documented positional axes
// declaration on the Header; other nested sources/provenance/record claims
// remain unresolved, regardless of whether their textual format is known.
function authoredAxesSource(x){
 return !!(x&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).every(k=>['format','up','map','plantNorth'].includes(k))&&
 typeof x.format==='string'&&/^(?:authored|synthetic)(?:$|[ _-])/i.test(x.format)&&
 !/(?:\bcii\b|caesar|native|psi116|inputxml)/i.test(x.format)&&
 (x.up==='+Y'&&x.map==='X,-Z,Y'||x.up==='+Z'&&x.map==='X,Y,Z')&&
 (x.plantNorth==null||typeof x.plantNorth==='string'&&/^[+-][XYZ]$/.test(x.plantNorth)&&x.plantNorth[1]!==x.up[1]));
}
function hasProvenance(value,header=false){
 const todo=[{v:value,path:[]}];while(todo.length){const {v,path}=todo.pop();if(!v||typeof v!=='object')continue;
  for(const [k,x] of Object.entries(v)){
   const name=k.replace(/[-_\s]/g,'').toLowerCase();
   const nonempty=x!==undefined&&x!==null&&x!==''&&!(Array.isArray(x)&&x.length===0);
   if(nonempty&&(/^(?:sourceref(?:s)?|sourceid|sourcerecord(?:id)?|recordid|native(?:source|record|reference|ref|revision|index|pointer|custody|archive|origin).*|cii(?:native|record|source|revision|pointer|element|node|fromnode|tonode)).*$/.test(name)))return true;
   if(['source','sourceformat','provenance','origin','custody'].includes(name)&&nonempty){
    if(header&&path.length===1&&path[0]==='axes'&&k==='source'&&authoredAxesSource(x))continue;
    return true;
   }
   if(x&&typeof x==='object')todo.push({v:x,path:[...path,k]});
  }
 }return false;
}

// Build bidirectional ownership once per immutable discovery, not once per row.
// Shared anchors are legitimate endpoint references (the declared anchor owner
// must list the anchor); segments, ports and supports have exactly one owner.
const provenanceIndex=new WeakMap(),ownerFields={Anchors:'anchorIds',Ports:'portIds',Segments:'segmentIds',Supports:'supportId'};
const key=(collection,id)=>JSON.stringify([collection,id]);
// Shared physical reciprocal-port evidence; no geometry Snapping or inferred
// connection. Canonical object lookup is injected by the caller's index.
const PORT_COINCIDENCE_POWER=-6;
export const PORT_COINCIDENCE_MM=10**PORT_COINCIDENCE_POWER;
const isMap=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
// Use the original JSON number witnesses at the established 1e-6 mm bound.
// Binary rounding can collapse two distinct large coordinates into one point.
// Keep the exact coefficient/exponent bounded before any BigInt powers.
export function decimalNumberWitness(f){
 const m=typeof f?.lexeme==='string'&&f.type==='number'?f.lexeme.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/):null;
 if(!m||m[2].length+(m[3]?.length??0)>128)return null;
 const exp=Number(m[4]??0),power=exp-(m[3]?.length??0);
 if(!Number.isInteger(exp)||Math.abs(exp)>512||Math.abs(power)>512||!Number.isFinite(Number(f.lexeme))||Number(f.lexeme)!==f.value)return null;
 let coefficient=BigInt(m[2]+(m[3]??''));if(m[1]==='-')coefficient=-coefficient;
 if(coefficient!==0n&&f.value===0)return null;
 return {coefficient,power};
}
// A point and position are two spellings of the same coordinate declaration,
// not alternative physical hypotheses. Do not resolve disagreement by choosing
// the first truthy lane or by applying the inter-anchor coincidence tolerance.
// Validate all explicitly declared aliases on original numerical tokens;
// exact decimal-equivalent aliases are valid regardless of lexical form.
const pointCache=new WeakMap();
const scaled=(x,p)=>x.coefficient*10n**BigInt(x.power-p);
function exactDecimalEqual(a,b){
 const power=Math.min(a.power,b.power);
 return scaled(a,power)===scaled(b,power);
}
export function coordinateClaims(o){
 if(!o||!isMap(o.value))return {complete:false,consistent:false,points:[]};
 if(pointCache.has(o))return pointCache.get(o);
 const keys=Object.keys(o.value),lanes=['point','position'].filter(k=>Object.hasOwn(o.value,k));
 const ambiguous=keys.some(k=>/^(?:point|position)$/i.test(k.replace(/[-_\s]/g,''))&&!lanes.includes(k));
 const points=[];let complete=!ambiguous&&lanes.length>0;
 for(const lane of lanes){
  const v=o.value[lane];
  if(!isMap(v)||Object.keys(v).length!==3||!['x','y','z'].every(k=>Object.hasOwn(v,k))){complete=false;continue;}
  const p=['x','y','z'].map(k=>{const f=o.fields?.get('/'+lane+'/'+k);return typeof v[k]==='number'&&Number.isFinite(v[k])&&f?.value===v[k]?decimalNumberWitness(f):null;});
  if(p.every(Boolean))points.push(p);else complete=false;
 }
 const consistent=complete&&points.length===lanes.length&&points.every(p=>p.every((x,i)=>exactDecimalEqual(x,points[0][i])));
 const result={complete,consistent,points};pointCache.set(o,result);return result;
}
export function pointWitness(o){
 const claims=coordinateClaims(o);return claims.consistent?claims.points[0]:null;
}
export function exactWitnessCoincident(p,q){
 if(!p||!q)return false;
 const power=Math.min(PORT_COINCIDENCE_POWER,...p.map(x=>x.power),...q.map(x=>x.power));
 const squared=p.reduce((sum,x,i)=>{const delta=scaled(x,power)-scaled(q[i],power);return sum+delta*delta;},0n);
 const bound=10n**BigInt(PORT_COINCIDENCE_POWER-power);
 return squared<=bound*bound;
}
export function exactCoincident(a,b){return exactWitnessCoincident(pointWitness(a),pointWitness(b));}
// Exact floor of each coordinate divided by the tolerance. Avoid loss at
// large coordinate origins, including negative cells. Lookup remains indexed.
export function exactWitnessCell(p){
 if(!p)return null;
 return p.map(x=>{const d=x.power-PORT_COINCIDENCE_POWER;if(d>=0)return x.coefficient*10n**BigInt(d);
 const denom=10n**BigInt(-d),q=x.coefficient/denom;return x.coefficient<0n&&x.coefficient%denom!==0n?q-1n:q;});
}
export function exactPointCell(o){return exactWitnessCell(pointWitness(o));}
// Array-like maps, null and alternate spellings cannot establish a unique
// physical law or host. The secondary law inventory, if declared, must be
// a real empty array. Unknown secondary laws stay available as evidence.
export function typedSupportInventory(v){
 if(!isMap(v))return {ok:false,reason:'Unresolved support inventory'};
 if(Object.keys(v).some(k=>/^(?:restraint|restraints|hostcandidates)$/i.test(k.replace(/[-_\s]/g,''))&&!['restraint','restraints','hostCandidates'].includes(k)))return {ok:false,reason:'Ambiguous support inventory aliases'};
 if(!isMap(v.restraint)||Object.hasOwn(v,'restraints')&&(!Array.isArray(v.restraints)||v.restraints.length!==0))return {ok:false,reason:'Require typed single restraint inventory; no additional laws'};
 if(!Array.isArray(v.hostCandidates)||v.hostCandidates.length!==1||!isMap(v.hostCandidates[0]))return {ok:false,reason:'Require one explicit typed host candidate'};
 const h=v.hostCandidates[0];
 if(Object.keys(h).some(k=>!['componentId','segmentId','confidence','stationMm','distanceMm'].includes(k)))return {ok:false,reason:'Unresolved additional host candidate declaration'};
 return {ok:true,law:v.restraint,host:h};
}
// For straight host D=B-A, s is the exact arc station in mm. All inputs
// are scaled to integers. Compare |W-sD/|D||² <= tol² without approximating
// sqrt: compare signs before squaring LHS*sqrt(D·D) <= 2s(W·D).
export function exactStationReview(a,b,p,station){
 const A=pointWitness(a),B=pointWitness(b),P=pointWitness(p),S=decimalNumberWitness(station);
 if(!A||!B||!P||!S)return {ok:false,reason:'Unresolved exact station geometry'};
 const power=Math.min(PORT_COINCIDENCE_POWER,S.power,...[...A,...B,...P].map(x=>x.power));
 const D=B.map((x,i)=>scaled(x,power)-scaled(A[i],power)),W=P.map((x,i)=>scaled(x,power)-scaled(A[i],power)),s=scaled(S,power),tol=10n**BigInt(PORT_COINCIDENCE_POWER-power);
 const dot=(x,y)=>x.reduce((n,v,i)=>n+v*y[i],0n),l2=dot(D,D);
 if(l2===0n||s<0n||s*s>l2)return {ok:false,reason:'Station outside host geometry'};
 const lhs=dot(W,W)+s*s-tol*tol,rhs=2n*s*dot(W,D);
 const ok=lhs<=0n&&rhs>=0n?true:lhs>=0n&&rhs<0n?false:lhs>=0n?lhs*lhs*l2<=rhs*rhs:lhs*lhs*l2>=rhs*rhs;
 return {ok,reason:ok?null:'Support point differs from station'};
}
const hasId=(v,id)=>Array.isArray(v)&&v.includes(id);
export function reciprocalPortReview(p,get,unit,member=(owner,collection,id)=>hasId(owner.value[ownerFields[collection]],id)){
 const v=p.value,ref=v.connectsTo,c=get('Components',v.componentId),a=get('Anchors',v.anchorId);
 if(ref===undefined||ref===null||ref===''||ref==='ENDPOINT')return {connected:false,ok:true,p,c,a};
 const q=get('Ports',ref),b=get('Anchors',q?.value.anchorId),d=get('Components',q?.value.componentId);
 const listed=(owner,port,anchor)=>!!(owner&&port&&anchor&&member(owner,'Ports',port.canonicalId)&&member(owner,'Anchors',anchor.canonicalId)&&anchor.value.componentId===owner.canonicalId);
 const ok=unit==='MM'&&!!(q&&q!==p&&q.value.connectsTo===p.canonicalId&&listed(c,p,a)&&listed(d,q,b)&&exactCoincident(a,b));
 return {connected:true,ok,p,q,a,b,c,d};
}

// Pipeline links are a separate ownership lane, not line-label inference.
// Index every declared identity/reference once, including malformed/duplicate
// records so a "clean" alias cannot mask an ambiguous sibling. Optional
// empty-string schema defaults carry no claim. Other explicit malformed
// declarations are held. Inspect raw/normalized/derived declarations as well
// as the canonical object; no precedence is assigned to one lane.
const pipelineKey=k=>k.replace(/[-_\s]/g,'').toLowerCase();
const validRelationship=v=>typeof v==='string'&&v.length>0&&v.trim()===v&&!/[\u0000-\u001f\u007f]/.test(v);
function pipelineClaims(o){
 const ids=new Set(),refs=new Set(),diagnosticIds=new Set(),diagnosticRefs=new Set(),members=new Set(),inventories=[];let invalid=false,reverseInvalid=false;
 // Keep diagnostic names from malformed declarations for affected-owner attribution,
 // but never derive authority from them. A reverse list is a complete assertion,
 // not a fragment which may be combined with another declaration.
 // Retain exact string values of a recognized malformed assertion only in a
 // diagnostic set. Never inspect arbitrary metadata or coerce values/keys.
 const collectDiagnostic=(x,out)=>{const todo=[x];while(todo.length){const v=todo.pop();if(validRelationship(v))out.add(v);else if(v&&typeof v==='object')for(const child of Object.values(v))todo.push(child);}};
 const collectMembers=x=>collectDiagnostic(x,members);
 const lanes=new Set(['rawAttributes','normalized','derived']);
 const todo=[{v:o.value,depth:0,validLane:isMap(o.value)}];
 while(todo.length){const {v,depth,validLane}=todo.pop();if(!v||typeof v!=='object')continue;
  for(const [k,x] of Object.entries(v)){
   const n=pipelineKey(k);
   if(n==='pipelineid'||n==='pipelineref'||n==='pipelinereference'){
    // Empty string is a documented schema default only at a typed location.
    const isId=n==='pipelineid',authoritative=isId?ids:refs,diagnostic=isId?diagnosticIds:diagnosticRefs;
    if(x===''&&validLane)continue;
    if(!validLane||!validRelationship(x)){invalid=true;collectDiagnostic(x,diagnostic);}
    else authoritative.add(x);
   }else if(o.collection==='Pipelines'&&(n==='componentids'||n==='componentid'||n==='components')){
    const inventory=new Set();inventories.push(inventory);
    if(!validLane||!Array.isArray(x)||n==='componentid'){
     reverseInvalid=true;
     collectMembers(x);
    }else for(const item of x){
     if(!validRelationship(item)||inventory.has(item)){
      reverseInvalid=true;
      collectMembers(item);
     }else {inventory.add(item);members.add(item);}
    }
   }
   if(x&&typeof x==='object')todo.push({v:x,depth:depth+1,validLane:depth===0&&validLane&&lanes.has(k)&&isMap(x)});
  }
 }
 // Identical complete repeated assertions are legitimate; duplicate members
 // *within* an assertion are not. Keep the union only for diagnostic marking.
 const first=inventories[0];
 if(first&&inventories.some(set=>set.size!==first.size||[...set].some(id=>!first.has(id))))reverseInvalid=true;
 return {ids,refs,diagnosticIds,diagnosticRefs,members,invalid:invalid||ids.size>1||refs.size>1,reverseInvalid,reverse:inventories.length>0};
}
function pipelineAuthority(doc,get,mark){
 const byRef=new Map(),refClaims=new Map(),claims=new Map(),records=[],resolved=new Map(),pipelineBad=new Set();
 const addRef=(index,ref,p)=>{if(!index.has(ref))index.set(ref,new Set());index.get(ref).add(p);};
 const pclaims=o=>{if(!claims.has(o.key))claims.set(o.key,pipelineClaims(o));return claims.get(o.key)};
 for(const o of doc.objects.values())if(o.collection==='Pipelines'){
  records.push(o);const c=pclaims(o);
  // Only typed scalar references can resolve an owner. Diagnostic references
  // do participate in ambiguity/attribution, but cannot resolve ownership.
  for(const ref of c.refs){addRef(byRef,ref,o);addRef(refClaims,ref,o);}
  for(const ref of c.diagnosticRefs)addRef(refClaims,ref,o);
  if(!uniqueCanonicalObject(doc,o)||c.invalid||c.reverseInvalid||[...c.ids].some(x=>x!==o.canonicalId))pipelineBad.add(o.key);
 }
 for(const list of refClaims.values())if(list.size!==1)for(const p of list)pipelineBad.add(p.key);
 const resolve=(o,c)=>{
  if(c.invalid)return {ok:false,p:null};
  const id=[...c.ids][0],ref=[...c.refs][0];
  if(id===undefined&&ref===undefined)return {ok:true,p:null};
  const i=id===undefined?null:get('Pipelines',id),r=ref===undefined?null:byRef.get(ref);
  const p=i??(r?.size===1?[...r][0]:null);
  return {ok:!!(p&&uniqueCanonicalObject(doc,p)&&!pipelineBad.has(p.key)&&(id===undefined||i===p)&&(ref===undefined||r?.size===1&&r.has(p))),p};
 };
 // Components explicitly declare their own pipeline. A failed or conflicting
 // link holds just that component. The pipeline's provenance itself is not
 // structural geometry failure: it is separately applied to authored writes.
 for(const o of doc.objects.values())if(o.collection==='Components'){
  const r=resolve(o,pclaims(o));resolved.set(o.key,r);if(!r.ok)mark(o);
 }
 // Reverse membership is not necessary for ordinary schema, but where
 // explicitly supplied it cannot contradict or silently overwrite a
 // component's forward claim. Unresolved member declarations hold only the
 // pipeline and its explicitly linked components.
 for(const p of records){
  const c=pclaims(p);if(!c.reverse)continue;
  for(const id of c.members){
   const o=get('Components',id);
   if(!o||!resolved.get(o.key)?.ok||resolved.get(o.key)?.p!==p){pipelineBad.add(p.key);mark(o);}
  }
 }
 // A missing forward-resolved member invalidates the complete reverse
 // assertion for every affected member of that pipeline, not merely the
 // omitted component. A separate pipeline remains independently eligible.
 for(const o of doc.objects.values())if(o.collection==='Components'){
  const r=resolved.get(o.key),p=r?.p;
  if(p&&pclaims(p).reverse&&!pclaims(p).members.has(o.canonicalId))pipelineBad.add(p.key);
  // An explicitly complete reverse list must also reconcile every attributable
  // unresolved forward assertion. It cannot certify that an omitted eligible
  // member is harmless merely because that member's claim is malformed.
  // Diagnostic attribution does not confer actual ownership.
  if(!r?.ok){const c=pclaims(o),implicated=new Set();
   for(const id of new Set([...c.ids,...c.diagnosticIds])){const q=get('Pipelines',id);if(q)implicated.add(q);}
   for(const ref of new Set([...c.refs,...c.diagnosticRefs]))for(const q of refClaims.get(ref)??[])implicated.add(q);
   for(const q of implicated)if(pclaims(q).reverse)pipelineBad.add(q.key);
  }
 }
 for(const o of doc.objects.values())if(o.collection==='Components'){
  const p=resolved.get(o.key)?.p;
  if(p&&pipelineBad.has(p.key))mark(o);
 }
 // Any explicit pipeline claim in an owned anchor/port/segment/support must
 // resolve to precisely the declared component's pipeline. It is not an
 // alternative way to confer engineering ownership.
 for(const o of doc.objects.values())if(Object.hasOwn(ownerFields,o.collection)){
  const c=pclaims(o);if(!c.invalid&&!c.ids.size&&!c.refs.size)continue;
  const owner=get('Components',o.value.componentId),r=resolve(o,c),own=owner&&resolved.get(owner.key);
  if(!r.ok||!r.p||!own?.ok||r.p!==own.p||pipelineBad.has(r.p.key))mark(o,owner);
 }
 for(const p of records)if(pipelineBad.has(p.key))mark(p);
 const sourced=new Set();for(const p of records)if(hasProvenance(p.value))sourced.add(p.key);
 const owners=new Set();for(const [k,r] of resolved)if(r.p&&sourced.has(r.p.key))owners.add(k);
 // Follow only the declared owner, never adjacent-owner or whole pipeline
 // member ancestry. Native siblings cannot disqualify a clean separate pipe.
 return owners;
}

function provenanceContext(doc){
 if(provenanceIndex.has(doc))return provenanceIndex.get(doc);
 const by=new Map(),global=[],bad=new Set(),children=new Map(),declared=new Map(),carriers=new Map();
 for(const o of doc.objects.values()){
  if(['Header','Adapter'].includes(o.collection))global.push(o);
  if(uniqueCanonicalObject(doc,o))by.set(key(o.collection,o.canonicalId),o);
 }
 const get=(c,id)=>typeof id==='string'&&id.length&&id.trim()===id?by.get(key(c,id)):null;
 const mark=(...objects)=>{for(const o of objects)if(o)bad.add(o.key)};
 const refs=(o,c)=>declared.get(o?.key)?.get(c)??new Set();
 // Preindex owner's declared membership and verify its exact list syntax.
 for(const o of doc.objects.values())if(o.collection==='Components'){
  const sets=new Map();declared.set(o.key,sets);children.set(o.key,[]);
  for(const [collection,field] of Object.entries(ownerFields)){
   const value=o.value[field],ids=collection==='Supports'?(value==null?[]:[value]):value==null?[]:value;
   const set=new Set();sets.set(collection,set);
   if(!Array.isArray(ids)){mark(o);continue;}
   for(const id of ids){const x=get(collection,id);if(!x||set.has(id)){mark(o,x);continue;}set.add(id);children.get(o.key).push(x);}
  }
 }
 // Reconcile every incoming owner claim, including records omitted from the
 // forward list and duplicate/noncanonical IDs. Mark only the affected owner
 // and any anchor/port named in a contradictory carrier, not the whole model.
 const endpoint=(o,id)=>{const a=get('Anchors',id);if(!a)mark(o);return a};
 const pointKey=a=>a?.xyz?.every(Number.isFinite)?JSON.stringify(a.xyz):null;
 for(const o of doc.objects.values()){
  if(!Object.hasOwn(ownerFields,o.collection))continue;
  const v=o.value,c=get('Components',v.componentId),listed=c&&refs(c,o.collection).has(o.canonicalId);
  if(!uniqueCanonicalObject(doc,o)||!c||!listed){
   mark(o,c);
   // An orphan or unapplied claimant may still use a live endpoint or port.
   for(const id of [v.anchorId,v.startAnchorId,v.endAnchorId,v.supportAnchorId])mark(get('Anchors',id));
   mark(get('Ports',v.connectsTo));
  }
  if(c&&listed)children.get(c.key).push(o);
  if(o.collection==='Anchors'&&(Object.hasOwn(v,'point')||Object.hasOwn(v,'position'))&&!pointWitness(o))mark(o,c);
  if(o.collection==='Segments'){
   const a=endpoint(o,v.startAnchorId),b=endpoint(o,v.endAnchorId);
   if(!a||!b||a===b||!c||!refs(c,'Anchors').has(a.id)||!refs(c,'Anchors').has(b.id))mark(o,c,a,b);
   // Same two physical endpoints are not two independent authored carriers.
   // Use exact geometry where available, otherwise explicit anchor identity.
   if(a&&b){const k=JSON.stringify([pointKey(a)??a.id,pointKey(b)??b.id].sort());const old=carriers.get(k);
    if(old){mark(o,c,a,b,old.o,old.c,old.a,old.b)}else carriers.set(k,{o,c,a,b});
   }
  }else if(o.collection==='Ports'){
   const a=endpoint(o,v.anchorId);
   if(!a||!c||!refs(c,'Anchors').has(a.id))mark(o,c,a);
   const pair=reciprocalPortReview(o,get,doc.unit,(owner,collection,id)=>refs(owner,collection).has(id));
   if(pair.connected&&!pair.ok)mark(pair.p,pair.q,pair.a,pair.b,pair.c,pair.d);
  }else if(o.collection==='Supports'){
   const a=endpoint(o,v.supportAnchorId);
   if(!a||!c||!refs(c,'Anchors').has(a.id))mark(o,c,a);
   if(Array.isArray(v.hostCandidates))for(const host of v.hostCandidates){const h=get('Components',host?.componentId),seg=get('Segments',host?.segmentId);if(!h||!seg||seg.value.componentId!==h.canonicalId||!refs(h,'Segments').has(seg.canonicalId))mark(o,c,h,seg);}
  }
 }
 // Check each forward reference against its real owner. Adjacent elements
 // may share an anchor without being its declared owner; it must nevertheless
 // be listed by its own declared owner. Never follow that adjacent component
 // to unrelated provenance.
 for(const o of doc.objects.values())if(o.collection==='Components')for(const x of children.get(o.key)){
  const own=get('Components',x.value.componentId);
  if(!own||!refs(own,x.collection).has(x.canonicalId)||(x.collection!=='Anchors'&&own!==o))mark(o,x,own);
 }
 // Flatten local authority once. Even one 50k-member owner is not rescanned
 // for each selected interval/field. The graph contains component → owned
 // record edges only; shared-anchor references do not recursively absorb
 // adjacent owners or their native ancestry.
 const pipelineOwners=pipelineAuthority(doc,get,mark);
 const provenanceBad=new Set();for(const o of doc.objects.values())if(hasProvenance(o.value,o.collection==='Header'))provenanceBad.add(o.key);
 const badOwners=new Set(),provenanceOwners=new Set(pipelineOwners);
 for(const [owner,list] of children){if(list.some(x=>bad.has(x.key)))badOwners.add(owner);if(list.some(x=>provenanceBad.has(x.key)))provenanceOwners.add(owner);}
 const result={bad,badOwners,provenanceBad,provenanceOwners,global:global.some(o=>hasProvenance(o.value,o.collection==='Header'))};provenanceIndex.set(doc,result);return result;
}
// Structural graph custody is distinct from authored/source eligibility.
// Existing valid native topology can still be compared without a write claim.
export function graphOwnerReview(doc,o){
 if(!uniqueCanonicalObject(doc,o))return false;
 const {bad,badOwners}=provenanceContext(doc);
 return !bad.has(o.key)&&!badOwners.has(o.key);
}
export function authoredObject(doc,o){
 if(!doc.pristine||!graphOwnerReview(doc,o))return false;
 const {global,provenanceBad,provenanceOwners}=provenanceContext(doc);
 return !global&&!provenanceBad.has(o.key)&&!provenanceOwners.has(o.key);
}
