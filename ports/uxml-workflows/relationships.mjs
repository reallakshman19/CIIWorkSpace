// Typed, report-only relationship graph. Reuses the existing complete indexed
// AND join kernel, exact decimal metric and pair inspector; no model writer.
import {readEvidenceGraph} from './graph.mjs';
import {exactKeys,identifier,immutable,jsonCopy,stableJson,hashBytes} from '../../core/workflow/contracts.mjs';
import {dimension} from '../workflow-templates/typed-report.mjs';
import {multiJoinCandidates,inspectJoinPair} from '../uxml-review/dynamic-connectors.mjs';
export const RELATIONSHIP_SCHEMA='CIIWorkSpace.EvidenceRelationship/1';
const BASE={length:'mm',force:'N',moment:'Nm',unitless:'unitless'};
const lengths={mm:[1n,0],m:[1n,3],in:[254n,-1],ft:[3048n,-1]};
const rolesOf=g=>new Map(g.header.profile.roles.map(r=>[r.id,r]));
const pairKey=(a,b)=>stableJson([a,b]);
function mmToken(token,unit){
 const raw=token.trim().replace(/^([+-]?)\./,(_,s)=>s+'0.').replace(/\.(?=[eE]|$)/,'.0');
 const m=raw.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);if(!m||!Object.hasOwn(lengths,unit))return null;
 const [factor,p]=lengths[unit],n=BigInt((m[1]==='-'?'-':'')+m[2]+(m[3]??''))*factor;
 return n.toString()+'e'+(Number(m[4]??0)-(m[3]?.length??0)+p);
}
function model(graph,role){
 const objects=new Map(),fields=new Map(role.fields.map(f=>[f.id,f])),ragged=new Set(graph.diagnostics.filter(d=>d.code==='ROW_WIDTH_MISMATCH').map(d=>d.id));
 for(const a of ['x','y','z'])fields.set('coord:'+a,{id:'coord:'+a,kind:'numeric',unit:'mm'});
 for(const o of graph.objects){if(o.role!==role.id||o.type!==role.type||!o.raw)continue;
  const fs=new Map();
  for(const f of role.fields){const v=o.fields[f.id];if(!ragged.has(o.id)&&v?.state==='PRESENT')fs.set(f.id,{type:'string',lexeme:v.raw.trim(),value:v.raw,arrayPath:false})}
  if(o.geometry&&o.geometry.frame===role.frame)for(const a of ['x','y','z']){const f=role.fields.find(f=>f.axis===a),v=f&&o.fields[f.id],text=v&&mmToken(v.raw,f.unit);if(text!==null&&text!==undefined)fs.set('coord:'+a,{type:'number',lexeme:text,value:text,arrayPath:false})}
  objects.set(o.id,{id:o.id,fields:fs,record:o});
 }
 return {sha:graph.sha,types:new Map([[role.id,{objects:[...objects.keys()],fields}]]),objects};
}
function checkedRecipe(g,input){
 const r=jsonCopy(input);exactKeys(r,['schema','sourceRole','targetRole','kind','cardinality','joins'],'relationship recipe');
 if(r.schema!==RELATIONSHIP_SCHEMA||r.sourceRole===r.targetRole||!['1:1','1:N','N:1','N:N'].includes(r.cardinality)||!Array.isArray(r.joins)||!r.joins.length||r.joins.length>6)throw Error('Choose two distinct declared object roles, cardinality and 1–6 predicates');
 identifier(r.kind,'relation kind');
 const all=rolesOf(g),a=all.get(r.sourceRole),b=all.get(r.targetRole);if(!a||!b)throw Error('Unknown source/target role');
 const effective=r.joins.map(j=>{
  exactKeys(j,['mode','A','B','tolerance'],'relationship predicate');
  if(j.mode==='srss'){
   if(j.A!==undefined||j.B!==undefined||!a.frame||a.frame!==b.frame||![a,b].every(role=>['x','y','z'].every(x=>role.fields.some(f=>f.axis===x))))throw Error('XYZ requires three declared length fields on both roles in the same explicit frame; register differing frames first');
   return {mode:'srss',A:{paths:['coord:x','coord:y','coord:z'],unit:'mm'},B:{paths:['coord:x','coord:y','coord:z'],unit:'mm'},tolerance:j.tolerance};
  }
  if(!['string','numeric'].includes(j.mode))throw Error('Unsupported connector predicate');
  const sides=[['A',a],['B',b]].map(([side,role])=>{
   const s=j[side],fields=new Map(role.fields.map(f=>[f.id,f]));
   if(j.mode==='string'){
    exactKeys(s,['paths','separator','pattern','group','trim','ignoreCase'],'text join');
    if(!Array.isArray(s.paths)||!s.paths.length||s.paths.length>4||s.paths.some(k=>!fields.has(k))||typeof s.trim!=='boolean'||typeof s.ignoreCase!=='boolean')throw Error('Select 1–4 declared text join constituents; joined result is TEXT');
    return {...s};
   }
   exactKeys(s,['paths'],'numeric join');if(!Array.isArray(s.paths)||s.paths.length!==1)throw Error('Numeric joins need one declared numeric field per role');const f=fields.get(s.paths[0]);if(f?.kind!=='numeric'||!dimension(f.unit))throw Error('Numeric tolerance requires declared numeric values and units');
   return {...s,unit:f.unit};
  });
  if(j.mode==='numeric'&&dimension(sides[0].unit)!==dimension(sides[1].unit))throw Error('Incompatible numeric dimensions');
  if(j.mode==='string'&&j.tolerance!==undefined)throw Error('TEXT joins have no numeric tolerance');
  return {mode:j.mode,A:sides[0],B:sides[1],...(j.mode==='numeric'?{tolerance:j.tolerance}:{})};
 });
 return {recipe:immutable(r),effective,source:a,target:b};
}
export async function openRelationshipSession(graphText,inputRecipe){
 const g=await readEvidenceGraph(graphText),{recipe,effective,source,target}=checkedRecipe(g,inputRecipe);
 const A=model(g,source),B=model(g,target),rule={id:'evidence-roles',source:source.id,target:target.id,cardinality:'1:1'};
 const found=multiJoinCandidates(A,B,rule,effective,{graph:true}),runSha=await hashBytes(stableJson([g.sha,recipe])),edges=found.graph.edges,countsA=new Map(),countsB=new Map(),pairs=new Set(),rowMap=new Map(found.rows.map(r=>[r.source,r])),uncertainTargets=new Set(found.uncertainTargetIds),invalidSources=new Set(found.rows.filter(r=>r.status==='INVALID_JOIN_KEY').map(r=>r.source));
 // Derived relation candidates are not source containment and never physical.
 for(const [a,b] of edges){countsA.set(a,(countsA.get(a)??0)+1);countsB.set(b,(countsB.get(b)??0)+1);pairs.add(pairKey(a,b))}
 const invalidCount=found.invalidTarget.length+invalidSources.size,complete=found.graph.complete&&!found.limited;
 function classify(a,b){
  if(!complete)return 'CANDIDATE_DENSITY_REVIEW';
  const row=rowMap.get(a);
  if(row?.status==='INCOMPLETE_JOIN_EVIDENCE'||uncertainTargets.has(b)||invalidSources.has(a)||(recipe.cardinality!=='1:1'&&invalidCount))return 'INCOMPLETE_JOIN_EVIDENCE';
  if(!pairs.has(pairKey(a,b)))return 'NOT_CANDIDATE';
  const [m,n]=recipe.cardinality.split(':');
  if(n==='1'&&(countsA.get(a)??0)>1||m==='1'&&(countsB.get(b)??0)>1)return 'CARDINALITY_REVIEW';
  return recipe.cardinality==='N:N'?'MANY_TO_MANY_REVIEW':'ELIGIBLE_CANDIDATE_REVIEW';
 }
 const decisions=new Map();let deciding=false,rev=0,receiptSha=await hashBytes(stableJson([runSha,0,[]]));
 function receipt(){return immutable({schema:'CIIWorkSpace.EvidenceRelationshipReceipt/1',graphSha:g.sha,runSha,revision:rev,receiptSha,recipe,authority:'REPORT_REVIEW_ONLY',decisions:[...decisions.values()]})}
 function inspect(a,b){
  const x=A.objects.get(a)?.record,y=B.objects.get(b)?.record;if(!x||!y)throw Error('Object not in declared source/target role');
  return {source:x,target:y,classification:classify(a,b),candidate:pairs.has(pairKey(a,b)),sourceDegree:countsA.get(a)??0,targetDegree:countsB.get(b)??0,predicates:inspectJoinPair(A,B,rule,effective,a,b).map((p,i)=>({...p,toleranceUnit:effective[i].mode==='srss'?'mm':effective[i].mode==='numeric'?BASE[dimension(effective[i].A.unit)]:null})),decision:decisions.get(pairKey(a,b))??null,authority:'REPORT_ONLY'};
 }
 async function decide({a,b,disposition,reason,expectedRunSha,expectedReceiptSha}){
  if(deciding||expectedRunSha!==runSha||expectedReceiptSha!==receiptSha)throw Error('Stale relationship review receipt; reload current graph');
  deciding=true;try{
  if(!['REVIEWED_CANDIDATE','MANUAL_REPORT_ONLY','REJECTED','REVOKE'].includes(disposition)||typeof reason!=='string'||!reason.trim()||reason.length>1000)throw Error('Explicit disposition and reason required');
  const e=inspect(a,b),k=pairKey(a,b);
  if(disposition==='REVIEWED_CANDIDATE'&&e.classification!=='ELIGIBLE_CANDIDATE_REVIEW')throw Error('Candidate is ambiguous, incomplete or outside cardinality; manual report-only review available');
  if(disposition==='REVIEWED_CANDIDATE'||disposition==='MANUAL_REPORT_ONLY'){
   const [m,n]=recipe.cardinality.split(':');
   for(const d of decisions.values())if(d.disposition!=='REJECTED'&&(d.a!==a||d.b!==b)&&((n==='1'&&d.a===a)||(m==='1'&&d.b===b)))throw Error('Existing reviewed relationship exceeds declared cardinality; revoke it first');
  }
  if(disposition==='REVOKE'){if(!decisions.delete(k))throw Error('No current decision to revoke')}
  else decisions.set(k,immutable({a,b,kind:recipe.kind,disposition,reason:reason.trim(),classification:e.classification,predicates:e.predicates,sourceWitness:e.source.witness,targetWitness:e.target.witness,authority:'REPORT_REVIEW_ONLY'}));
  rev++;receiptSha=await hashBytes(stableJson([runSha,rev,[...decisions.values()]]));return receipt();
  }finally{deciding=false}
 }
 function page({offsetA=0,offsetB=0,query='',limit=40}={}){
  const n=Math.min(80,Math.max(1,Number.isInteger(limit)?limit:40)),q=String(query).toLowerCase().trim();
  const items=(doc,counts,offset)=>{const rows=[...doc.objects.values()].filter(o=>!q||[o.record.type,o.record.label,...Object.values(o.record.fields).map(f=>f.raw??'')].join(' ').toLowerCase().includes(q));const start=Math.min(Math.max(0,Number.isInteger(offset)?offset:0),Math.max(0,rows.length-1));return {total:rows.length,start,items:rows.slice(start,start+n).map(o=>({id:o.id,label:Object.values(o.record.fields).find(f=>f.kind==='text'&&f.state==='PRESENT')?.raw??o.record.label,type:o.record.type,role:o.record.role,scope:o.record.witness.source,geometry:o.record.geometry,degree:counts.get(o.id)??0}))}};
  const a=items(A,countsA,offsetA),b=items(B,countsB,offsetB),visibleA=new Set(a.items.map(x=>x.id)),visibleB=new Set(b.items.map(x=>x.id));
  const visible=edges.filter(([x,y])=>visibleA.has(x)&&visibleB.has(y)).map(([x,y])=>({a:x,b:y,classification:classify(x,y),decision:decisions.get(pairKey(x,y))?.disposition??null}));
  for(const d of decisions.values())if(visibleA.has(d.a)&&visibleB.has(d.b)&&!pairs.has(pairKey(d.a,d.b)))visible.push({a:d.a,b:d.b,classification:'MANUAL_REPORT_ONLY',decision:d.disposition});
  return {a,b,edges:visible,runSha,receiptSha,complete,inventory:{source:A.objects.size,target:B.objects.size,candidates:edges.length,invalidKeys:invalidCount,decisions:decisions.size},roles:{source:source.id,target:target.id,frameA:source.frame??null,frameB:target.frame??null},authority:'REPORT_ONLY'};
 }
 function candidateSnapshot(){return immutable({graphSha:g.sha,runSha,recipe,complete,sourceIds:[...A.objects.keys()],targetIds:[...B.objects.keys()],sourceStatus:found.rows.map(r=>[r.source,r.status]),invalidTargets:found.invalidTarget.map(r=>r.target),uncertainTargets:[...uncertainTargets],edges:edges.map(([a,b])=>({a,b,kind:recipe.kind,classification:classify(a,b),authority:'CANDIDATE_EVIDENCE_ONLY'}))})}
 return {page,inspect,decide,receipt,candidateSnapshot};
}
