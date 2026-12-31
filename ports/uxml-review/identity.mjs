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
   const name=k.replace(/[-_]/g,'').toLowerCase();
   const nonempty=x!==undefined&&x!==null&&x!==''&&!(Array.isArray(x)&&x.length===0);
   if(nonempty&&(/^(?:sourceref(?:s)?|sourceid|sourcerecord(?:id)?|recordid|native(?:source|record|reference|ref|revision|index|pointer|custody|archive|origin).*|cii(?:native|record|source|revision|pointer|element|node|fromnode|tonode)).*$/.test(name)))return true;
   if((name==='source'||name==='sourceformat')&&typeof x==='string'&&/(?:\bcii\b|caesar|native|psi116)/i.test(x))return true;
   if(x&&typeof x==='object')todo.push(x);
  }
 }return false;
}
const provenanceIndex=new WeakMap();
function provenanceContext(doc){
 if(!provenanceIndex.has(doc)){const by=new Map(),global=[];
  for(const o of doc.objects.values()){if(o.collection==='Header'||o.collection==='Adapter')global.push(o.value);
   if(uniqueCanonicalObject(doc,o))by.set(JSON.stringify([o.collection,o.canonicalId]),o);}
  provenanceIndex.set(doc,{by,global:global.some(hasProvenance)});
 }
 return provenanceIndex.get(doc);
}
export function authoredObject(doc,o){
 if(!doc.pristine||!uniqueCanonicalObject(doc,o))return false;
 const {by,global}=provenanceContext(doc);if(global)return false;
 const seen=new Set(),todo=[o];
 while(todo.length){const x=todo.pop();if(seen.has(x.key))continue;seen.add(x.key);if(hasProvenance(x.value))return false;
  const v=x.value;
  const refs=x.collection==='Components'?[['Anchors',v.anchorIds],['Ports',v.portIds],['Segments',v.segmentIds],['Supports',v.supportId?[v.supportId]:[]]]:[];
  for(const [collection,ids] of refs){if(ids===null||ids===undefined)continue;if(!Array.isArray(ids))return false;
   for(const id of ids){if(typeof id!=='string'||!id.trim())return false;const neighbor=by.get(JSON.stringify([collection,id]));if(!neighbor)return false;todo.push(neighbor);}
  }
 }
 return true;
}
