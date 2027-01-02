// Source-evidence relationship candidates, not a calculation of support capacity,
// physical load path/contact, or native restraint assignment.
import {typedDecimal} from '../workflow-templates/typed-report.mjs';
import {exactLength,exactOverlap} from './exact-length.mjs';
import {freshScoped,logicalObjects,sourceField as value} from './membership.mjs';
import {immutable,stableJson} from '../../core/workflow/contracts.mjs';
const eligibleShape=o=>freshScoped(o)&&o.shape?.consistent&&o.shape.bounds;
const compatible=(a,b)=>a.shape.frame===b.shape.frame;
const boundDistance=(a,b)=>Math.hypot(...[0,1,2].map(i=>Math.max(0,a.min[i]-b.max[i],b.min[i]-a.max[i])));
const key=(...a)=>stableJson(a);
const srcPath=(o)=>({id:o.id,kind:null,authority:'SOURCE_OCCURRENCE'});
const edgePath=(o,kind,authority)=>({id:o.id,kind,authority});
// Bounded interval tree on source world AABB extents, no quadratic spatial
// scan for ordinary sparse models. Dense candidate evidence is explicit REVIEW.
function tree(items){if(!items.length)return null;const ordered=items.map(o=>(o.shape.bounds.min[0]+o.shape.bounds.max[0])/2).sort((a,b)=>a-b),mid=ordered[ordered.length>>1],left=[],right=[],cross=[];for(const o of items){const b=o.shape.bounds;if(b.max[0]<mid)left.push(o);else if(b.min[0]>mid)right.push(o);else cross.push(o)}return {mid,cross,left:tree(left),right:tree(right)}}
function query(t,lo,hi,fn){if(!t)return true;for(const o of t.cross){if(!fn(o))return false}return (lo>t.mid||query(t.left,lo,hi,fn))&&(hi<t.mid||query(t.right,lo,hi,fn))}
export function analyzeSupportSteel(g,{toleranceMm='25',normalizeIds=false}={}){
 if(!typedDecimal(toleranceMm)||!Number.isFinite(Number(toleranceMm))||exactLength(toleranceMm,'mm').n<0n||Number(toleranceMm)===0&&exactLength(toleranceMm,'mm').n!==0n||typeof normalizeIds!=='boolean')throw Error('Explicit nonnegative mm tolerance and identity normalization required');
 const t=Number(toleranceMm),objects=logicalObjects(g),by=new Map(objects.map(o=>[o.id,o])),support=objects.filter(o=>o.type==='SupportMember'),steel=objects.filter(o=>['SteelGroup','SteelMember'].includes(o.type)),legacy=objects.filter(o=>o.type==='LegacyObservation'),containers=new Map(),unresolved=[],rows=[],diagnostics=[],chains=new Map(),terminals=new Map();let budget=1000000,complete=true,searchPad=1e-9;
 for(const o of objects)if(o.shape?.bounds)for(const v of [...o.shape.bounds.min,...o.shape.bounds.max])searchPad=Math.max(searchPad,Math.abs(v)*Number.EPSILON*64);
 const norm=v=>v===null?null:normalizeIds?v.trim().replace(/^\//,'').toUpperCase():v.trim();
 for(const e of g.edges)if(e.kind==='CONTAINS'&&by.get(e.from)?.type==='Carrier'&&by.get(e.to)?.type==='SupportMember'){if(!containers.has(e.to))containers.set(e.to,[]);containers.get(e.to).push(by.get(e.from))}
 const identity=new Map();for(const s of steel){const k=norm(value(s,'identity'));if(k){if(!identity.has(k))identity.set(k,[]);identity.get(k).push(s)}}
 const frameTrees=new Map(),shapeSteel=steel.filter(o=>o.type==='SteelMember'&&eligibleShape(o)&&o.shape.segment);
 for(const frame of new Set(shapeSteel.map(s=>s.shape.frame)))frameTrees.set(frame,tree(shapeSteel.filter(s=>s.shape.frame===frame)));
 const pathTo=o=>{const parents=containers.get(o.id)??[];return parents.length===1&&value(o,'scopeState')==='SOURCE_HIERARCHY_SCOPE'?[srcPath(parents[0]),edgePath(o,'CONTAINS','SOURCE_HIERARCHY')]:[srcPath(o)]};
 function emit(a,b,kind,status,basis,path,distance=null,alternates=[]){if(rows.length>=100000){complete=false;return false}rows.push({source:a?.id??null,target:b?.id??null,kind,status,basis,path,distanceMm:distance,alternates,authority:'REPORT_CANDIDATE_ONLY'});return true}
 function add(map,id,v){if(!map.has(id))map.set(id,[]);map.get(id).push(v)}
 function distance(a,b){const d=boundDistance(a.shape.bounds,b.shape.bounds),m=Math.max(1e-9,...[...a.shape.bounds.min,...a.shape.bounds.max,...b.shape.bounds.min,...b.shape.bounds.max].map(x=>Math.abs(x)*Number.EPSILON*64));if(t===0&&exactOverlap(a.shape.bounds,b.shape.bounds))return {d:0,boundary:false};return d<=t+m?{d,boundary:t===0||Math.abs(d-t)<=m}:null}
 for(const o of support){
  let boundsCandidate=false;
  const refs=[value(o,'steelRef'),value(o,'structureRef')].map(norm).filter(Boolean),keys=[...new Set(refs)],candidates=[...new Map(keys.flatMap(k=>identity.get(k)??[]).map(s=>[s.id,s])).values()];
  const scopeConflict=value(o,'scopeState')==='SCOPE_CONFLICT';
  if(keys.length){
   if(candidates.length===1&&keys.length===1&&freshScoped(o)&&freshScoped(candidates[0])){const b=candidates[0];emit(o,b,'EXPLICIT_REFERENCE','DECLARED_REFERENCE_CANDIDATE','Exact source reference; not contact or a verified physical load path',[...pathTo(o),edgePath(b,'EXPLICIT_REFERENCE','DECLARED_REFERENCE_CANDIDATE')]);add(terminals,o.id,{target:b,kind:'EXPLICIT_REFERENCE',authority:'DECLARED_REFERENCE_CANDIDATE'})}
   else{emit(o,null,'EXPLICIT_REFERENCE',scopeConflict||candidates.some(s=>value(s,'scopeState')==='SCOPE_CONFLICT')?'SCOPE_CONFLICT_REVIEW':!freshScoped(o)||candidates.some(s=>!freshScoped(s))?'REFERENCE_SCOPE_OR_SOURCE_REVIEW':candidates.length?'AMBIGUOUS_REFERENCE_REVIEW':'UNRESOLVED_REFERENCE','No unique source reference association, review retained',pathTo(o),null,candidates.map(s=>s.id));unresolved.push(o.id)}
  }
  if(eligibleShape(o)&&!scopeConflict){const b=o.shape.bounds,hits=[];const ok=query(frameTrees.get(o.shape.frame),b.min[0]-t-searchPad,b.max[0]+t+searchPad,s=>{if(--budget<0)return false;if(!compatible(o,s)||s.shape.bounds.max[0]<b.min[0]-t-searchPad||s.shape.bounds.min[0]>b.max[0]+t+searchPad)return true;const d=distance(o,s);if(d)hits.push({s,...d});return true});if(!ok)complete=false;
   for(const {s,d,boundary} of hits){boundsCandidate=true;const kind='STRUCTURAL_TERMINAL_CANDIDATE',status=boundary?'TOLERANCE_BOUNDARY_REVIEW':hits.length>1?'MULTIPLE_TERMINAL_CANDIDATES':'WORLD_BOUNDS_PROXIMITY_CANDIDATE';emit(o,s,kind,status,'Declared world boxes; steel has true axis endpoints. Bounding boxes are not contact surfaces.',[...pathTo(o),edgePath(s,kind,'CANDIDATE_EVIDENCE_ONLY')],d,hits.map(h=>h.s.id));if(!boundary)add(terminals,o.id,{target:s,kind,authority:'CANDIDATE_EVIDENCE_ONLY'})}
  }
  if(!keys.length&&!terminals.has(o.id)){emit(o,null,'STRUCTURAL_TERMINAL_CANDIDATE',boundsCandidate?'TERMINAL_CANDIDATE_REVIEW':!eligibleShape(o)?'INSUFFICIENT_SHAPE_EVIDENCE':!complete?'INCOMPLETE_SEARCH':'NO_TERMINAL_WITHIN_DECLARED_EVIDENCE','Point proximity alone cannot establish contact',pathTo(o));unresolved.push(o.id)}
 }
 // Chain candidates never join merely by shared owner or global family text.
 const groups=new Map();for(const o of support){const family=value(o,'familyRoot'),scope=value(o,'scope');if(family&&scope&&value(o,'scopeState')==='SOURCE_HIERARCHY_SCOPE'&&eligibleShape(o))add(groups,key(o.witness.source,scope,family,o.shape.frame),o)}
 outer:for(const members of groups.values()){
  const index=tree(members),seen=new Set();
  for(const a of members){const b=a.shape.bounds,ok=query(index,b.min[0]-t-searchPad,b.max[0]+t+searchPad,o=>{if(--budget<0)return false;if(a.id===o.id)return true;const k=key(...[a.id,o.id].sort());if(seen.has(k))return true;seen.add(k);if(o.shape.bounds.max[0]<b.min[0]-t-searchPad||o.shape.bounds.min[0]>b.max[0]+t+searchPad)return true;const d=distance(a,o);if(!d)return true;const kind='MEMBER_CHAIN_CANDIDATE';if(!d.boundary){add(chains,a.id,o);add(chains,o.id,a)}emit(a,o,kind,d.boundary?'TOLERANCE_BOUNDARY_REVIEW':'SCOPED_MEMBER_BOUNDS_CANDIDATE','Same source, exact branch scope/family/frame; AABB adjacency only',[...pathTo(a),edgePath(o,kind,'CANDIDATE_EVIDENCE_ONLY')],d.d);return complete});if(!ok){complete=false;break outer}}
 }
 // One witnessed route per actual start/terminal pair. No inferred propagation
 // over unscoped families, and no capacity/contact/load-path certification.
 for(const a of support){if(!chains.has(a.id))continue;const seen=new Set([a.id]),queue=[{node:a,path:pathTo(a),depth:0}],targets=new Set();for(let i=0;i<queue.length;i++){const x=queue[i];if(x.depth>0)for(const e of terminals.get(x.node.id)??[]){if(targets.has(e.target.id))continue;targets.add(e.target.id);emit(a,e.target,'MULTI_HOP_PATH_CANDIDATE','WITNESSED_ANALYTICAL_CANDIDATE_PATH','Source containment plus scoped chain and independently evidenced terminal; no physical proof',[...x.path,edgePath(e.target,e.kind,e.authority)])}if(x.depth>=6)continue;for(const b of chains.get(x.node.id)??[]){if(--budget<0){complete=false;break}if(seen.has(b.id))continue;seen.add(b.id);queue.push({node:b,path:[...x.path,edgePath(b,'MEMBER_CHAIN_CANDIDATE','CANDIDATE_EVIDENCE_ONLY')],depth:x.depth+1})}if(budget<0)break}}
 for(const o of legacy)emit(o,null,'LEGACY_OBSERVATION','IMPORTED_REPORT_OBSERVATION',`Imported ${value(o,'legacyStatus')??'unknown'} / ${value(o,'legacyEvidenceClass')??'unknown'}; not recomputed or physical authority`,[srcPath(o)]);
 if(!complete)diagnostics.push({code:'SUPPORT_STEEL_SEARCH_BUDGET_REVIEW'});
 return immutable({schema:'CIIWorkSpace.SupportSteelEvidence/1',graphSha:g.sha,authority:'REPORT_ONLY',complete,toleranceMm:t,rows,diagnostics,unresolved:unique(unresolved),counts:{supportOccurrences:support.length,steelOccurrences:steel.length,legacyObservations:legacy.length}});
}
const unique=a=>[...new Set(a)];
