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
function hasProvenance(value){
 const todo=[value];while(todo.length){const v=todo.pop();if(!v||typeof v!=='object')continue;
  for(const [k,x] of Object.entries(v)){
   const name=k.replace(/[-_\s]/g,'').toLowerCase();
   const nonempty=x!==undefined&&x!==null&&x!==''&&!(Array.isArray(x)&&x.length===0);
   if(nonempty&&(/^(?:sourceref(?:s)?|sourceid|sourcerecord(?:id)?|recordid|native(?:source|record|reference|ref|revision|index|pointer|custody|archive|origin).*|cii(?:native|record|source|revision|pointer|element|node|fromnode|tonode)).*$/.test(name)))return true;
   if((name==='source'||name==='sourceformat')&&typeof x==='string'&&/(?:\bcii\b|caesar|native|psi116)/i.test(x))return true;
   if(x&&typeof x==='object')todo.push(x);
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
const physicalPoint=o=>Array.isArray(o?.xyz)&&o.xyz.length===3&&o.xyz.every(Number.isFinite);
// Use the original JSON number witnesses at the established 1e-6 mm bound.
// Binary rounding can collapse two distinct large coordinates into one point.
// Keep the exact coefficient/exponent bounded before any BigInt powers.
function pointWitness(o){
 if(!physicalPoint(o))return null;
 const lane=o.value.point!=null?'point':'position';
 const result=['x','y','z'].map((k,i)=>{
  const f=o.fields?.get('/'+lane+'/'+k),m=typeof f?.lexeme==='string'&&f.type==='number'&&f.value===o.xyz[i]?f.lexeme.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/):null;
  if(!m||m[2].length+(m[3]?.length??0)>128)return null;
  const exp=Number(m[4]??0),power=exp-(m[3]?.length??0);
  if(!Number.isInteger(exp)||Math.abs(exp)>512||Math.abs(power)>512||!Number.isFinite(Number(f.lexeme)))return null;
  let coefficient=BigInt(m[2]+(m[3]??''));if(m[1]==='-')coefficient=-coefficient;
  if(coefficient!==0n&&f.value===0)return null;
  return {coefficient,power};
 });
 return result.every(Boolean)?result:null;
}
function exactCoincident(a,b){
 const p=pointWitness(a),q=pointWitness(b);if(!p||!q)return false;
 const power=Math.min(PORT_COINCIDENCE_POWER,...p.map(x=>x.power),...q.map(x=>x.power));
 const scale=x=>x.coefficient*10n**BigInt(x.power-power);
 const squared=p.reduce((sum,x,i)=>{const delta=scale(x)-scale(q[i]);return sum+delta*delta;},0n);
 const bound=10n**BigInt(PORT_COINCIDENCE_POWER-power);
 return squared<=bound*bound;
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

function provenanceContext(doc){
 if(provenanceIndex.has(doc))return provenanceIndex.get(doc);
 const by=new Map(),global=[],bad=new Set(),children=new Map(),declared=new Map(),carriers=new Map();
 for(const o of doc.objects.values()){
  if(['Header','Adapter'].includes(o.collection))global.push(o.value);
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
 const provenanceBad=new Set();for(const o of doc.objects.values())if(hasProvenance(o.value))provenanceBad.add(o.key);
 const badOwners=new Set(),provenanceOwners=new Set();
 for(const [owner,list] of children){if(list.some(x=>bad.has(x.key)))badOwners.add(owner);if(list.some(x=>provenanceBad.has(x.key)))provenanceOwners.add(owner);}
 const result={bad,badOwners,provenanceBad,provenanceOwners,global:global.some(hasProvenance)};provenanceIndex.set(doc,result);return result;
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
