// M16 independent topology-only tee/SIF reviewer. Geometry can identify
// run/branch ports, not a physical fitting type or code SIF value.
import {dot} from './topology-resolver.mjs';
export function teeSifReview(inv,report,{angle=2,budget=500000}={}){
 if(!inv.complete||!report.scan_complete||!Number.isFinite(budget)||budget<1)return {complete:false,findings:[],junctions:[],unattached_slots:[]};
 const junctions=[],findings=[],junctionIds=new Set();let checks=0;
 for(const j of report.port_graph.junction_candidates){
  if(++checks>budget)return {complete:false,findings:[],junctions:[],unattached_slots:[]};
  const n=j.node;junctionIds.add(n);const ports=j.members.map(i=>(inv.ports.get(i)||[]).find(p=>p.node===n));
  if(ports.some(p=>!p))return {complete:false,findings:[],junctions:[],unattached_slots:[]};
  const dirs=ports.map(p=>p.axis_into_member),pairs=[];
  for(let a=0;a<ports.length;a++)for(let b=a+1;b<ports.length;b++){
   if(++checks>budget)return {complete:false,findings:[],junctions:[],unattached_slots:[]};
   if(dirs[a]&&dirs[b]&&dot(dirs[a],dirs[b])<=-Math.cos(angle*Math.PI/180))pairs.push([ports[a].element_index,ports[b].element_index]);
  }
  const uniqueRun=ports.length===3&&pairs.length===1?pairs[0]:null,branches=uniqueRun?ports.filter(p=>!uniqueRun.includes(p.element_index)):[];
  const run=uniqueRun?ports.filter(p=>uniqueRun.includes(p.element_index)):[],same=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<.01;
  const runOD=run.length===2&&same(run[0].properties?.od_mm,run[1].properties?.od_mm)?run[0].properties.od_mm:null,branchOD=branches[0]?.properties?.od_mm??null;
  const unresolvedReducerPort=ports.some(p=>p.end==='TO'&&(inv.owners.get(p.element_index)||[]).some(o=>o.family==='REDUCERS'));
  const type=ports.length>3?'MULTIPORT':unresolvedReducerPort?'REDUCER_PORT_AUTHORITY_REQUIRED':!uniqueRun?'AMBIGUOUS_THREE_PORT':runOD==null?'RUN_DIAMETER_MISMATCH':same(runOD,branchOD)?'EQUAL_SIZE_BRANCH':branchOD<runOD?'REDUCING_BRANCH':'BRANCH_LARGER_THAN_RUN';
  const slotRefs=[...(inv.refs.get(n)?.values()||[])].filter(x=>x.family==='SIF&TEES'),explicit=slotRefs.some(x=>Number.isFinite(x.raw_type)&&x.raw_type!==0);
  const r={id:'M16:'+n,kind:'TEE_SIF_INTERSECTION_REVIEW',disposition:explicit?'REVIEW_NOT_AUTHORIZED':'HOLD',nodes:[n],elements:j.members,distance_mm:null,
    detail:explicit?'Raw nonzero type exists; preserve it and verify engineering interpretation.':'Geometry classifies port arrangement only. No source-defined fitting type or code SIF authority; do not default.',
    geometry_class:type,run_pair:uniqueRun,branch_elements:branches.map(p=>p.element_index),opposing_pairs:pairs,run_od_mm:unresolvedReducerPort?null:runOD,branch_od_mm:unresolvedReducerPort?null:branchOD,
    branch_angle_deg:uniqueRun&&branches[0]?.axis_into_member&&run[0]?.axis_into_member?Math.acos(Math.max(-1,Math.min(1,dot(branches[0].axis_into_member,run[0].axis_into_member))))*180/Math.PI:null,
    raw_sif_slots:slotRefs,explicit_type_present:explicit,ports:ports.map(p=>({element:p.element_index,other:p.other,axis:p.axis_into_member,properties:p.properties,owners:inv.owners.get(p.element_index)||[]})),write_authority:'NONE'};
  junctions.push(r);findings.push(r);
 }
 const unattached_slots=[...inv.refs].filter(([n])=>!junctionIds.has(n)).flatMap(([n,rs])=>[...rs.values()].filter(x=>x.family==='SIF&TEES').map(x=>({node:n,reference:x,disposition:'PRESERVE_NON_JUNCTION_RECORD_REVIEW'})));
 return {complete:true,checks,junctions,unattached_slots,findings,write_authority:'NONE'};
}
