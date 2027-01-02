// Semantic membership is derived from the immutable source-backed witness,
// never from the display type alone. Raw hierarchy remains in the graph.
import {stableJson} from '../../core/workflow/contracts.mjs';
export function roleMembership(o,role){
 if(!o?.raw||!role||o.role!==role.id||o.type!==role.type||o.witness.source!==role.source)return false;
 const w=o.witness;
 if(role.adapter==='navis-tags')return w.sourceKind==='NAVIS_TAG_OCCURRENCE';
 if(role.adapter==='clash-observations')return w.sourceKind==='LEGACY_CLASH_OBSERVATION';
 if(role.adapter==='staged-model')return ['STAGED_SOURCE_OCCURRENCE','IMPORTED_REPORT_OBSERVATION'].includes(w.sourceKind);
 if(Array.isArray(w.path))return !!role.xmlPath&&stableJson(w.path)===stableJson(role.xmlPath);
 return Number.isInteger(w.record);
}
export const sourceField=(o,k)=>o.fields[k]?.state==='PRESENT'?o.fields[k].raw:null;
export function freshScoped(o){
 return o?.witness.sourceKind==='STAGED_SOURCE_OCCURRENCE'&&!o.raw.importedReport&&
  sourceField(o,'scopeState')==='SOURCE_HIERARCHY_SCOPE'&&!!sourceField(o,'scope')&&!!sourceField(o,'identity');
}
export const identityToken=v=>typeof v==='string'&&v.trim().length>0&&v===v.trim()&&!/[\t\n\r]/.test(v);
export const identityKey=v=>typeof v==='string'&&v.trim()?v.trim():null;

export function logicalObjects(graph){const roles=new Map(graph.header.profile.roles.map(role=>[role.id,role]));return graph.objects.filter(o=>roleMembership(o,roles.get(o.role)))}
