// Independently reconstruct the exact source-bound fitting transaction at commit.
// A SHA supplied with a modified postimage is not repair authority.
import {inspectNativeProfile,parseSections} from './native-profile.mjs';
import {previewNativeFittings} from '../vendor/topofix/modules/native-fitting-pointer-writer.mjs';
const must=(ok,msg)=>{if(!ok)throw Error('WARNING_REDUCER_AUTHORITY: '+msg)};
const canon=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const fittingStatus='EXPLICIT_FITTING_POINTER_PREVIEW_ONLY';
// For non-fitting repair receipts, preserve every native reducer/SIF record and
// owner. Row index may shift on permitted deletion; endpoint/pointer identity may not.
function fittingInventory(text,n){
 const p=parseSections(text),items=[];
 for(const o of n.owners.filter(o=>o.family==='REDUCERS'||o.family==='SIF&TEES')){
  const e=n.elements[o.element];
  items.push(canon({family:o.family,pointer:o.pointer,from:o.from,to:o.to,rawRows:o.rawRows,
    ...(o.family==='REDUCERS'?{rawElement:p.sections.get('ELEMENTS').slice(15*e.index,15*e.index+15),od:e.od,wall:e.wall}: {})}));
 }
 return canon({profile:n.profile,reducers:p.sections.get('REDUCERS')??[],sif:p.sections.get('SIF&TEES')??[],items:items.sort()});
}
let topoReady;
async function nativeDiagnose(){
 const module=await import('../vendor/topofix/pkg/cii_topology_fixer.js');
 await (topoReady??=module.default());
 return module.diagnose_cii_topology;
}
export async function guardFittingTransaction(before,preview,options){
 const after=preview.output_text,a=inspectNativeProfile(before),b=inspectNativeProfile(after);
 must(a.ok&&b.ok&&a.profile===b.profile,'native fitting custody requires admitted same-dialect documents');
 if(preview.status!==fittingStatus){
  must(fittingInventory(before,a)===fittingInventory(after,b),'non-fitting transaction modified native reducer/SIF records or owners');
  return;
 }
 must(Array.isArray(preview.actions)&&preview.actions.length>0&&preview.actions.length<=100,'explicit bounded fitting action list required');
 const actions=preview.actions.map(q=>{
  const e=a.elements[q.element];must(e&&typeof q.authority==='string'&&q.authority.trim(),'exact fitting owner and rationale required');
  if(q.kind==='set_reducer')return {kind:q.kind,element:q.element,candidateId:q.candidate_id,expected_old:[e.rawOd,e.rawWt],inlet:q.inlet,outlet:q.outlet,profile:q.profile,authority:q.authority};
  if(q.kind==='set_tee')return {kind:q.kind,element:q.element,node:q.node,type_code:q.type_code,expected_old_type:q.old_type,authority:q.authority};
  throw Error('WARNING_REDUCER_AUTHORITY: unknown fitting action');
 });
 // Fresh independently diagnosed source; canonical replay owns the allowed
 // fixed-width field edits, counts, record allocations and all untouched bytes.
 const diagnose=await nativeDiagnose(),check=t=>diagnose(t,JSON.stringify(options??{}));
 const canonical=await previewNativeFittings(before,check(before),actions,{sourceSha256:preview.source_sha256,diagnose:check});
 must(canonical.output_text===after&&canonical.post_sha256===preview.post_sha256,'postimage differs from exact authorized fitting mutation set');
 must(canon(canonical)===canon(preview),'fitting receipt differs from current canonical diagnosis/action evidence');
}
