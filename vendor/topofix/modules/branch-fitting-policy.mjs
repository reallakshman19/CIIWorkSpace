// M19 owner policy: use exact B16.9 project-catalogue run/branch pair.
// Do not treat B16.9 as a numeric ratio threshold or substitute a global
// branch/header ratio. Model classification is not pressure-code approval.
import {branchFittingReference as ref} from './branch-fitting-reference.mjs';
export function resolveNps(od,{odTolerance=.25}={}){
 if(!Number.isFinite(od)||od<=0||!Number.isFinite(odTolerance)||odTolerance<0||odTolerance>.5)return null;
 const matches=ref.od_to_nps.filter(([d])=>Math.abs(d-od)<=odTolerance);
 return matches.length===1?{nps:matches[0][1],reference_od_mm:matches[0][0],difference_mm:od-matches[0][0]}:null;
}
export function classifyBranchFitting(j,{odTolerance=.25,angleTolerance=2}={}){
 const base={node:j.nodes?.[0]??null,run_od_mm:j.run_od_mm??null,branch_od_mm:j.branch_od_mm??null,source:ref.source,write_authority:'NONE'};
 const hold=reason=>({...base,status:'HOLD',reason,fitting_kind:null,type_code:null});
 if(!Number.isFinite(angleTolerance)||angleTolerance<0||angleTolerance>5)return hold('Invalid branch angle tolerance');
 if(!j.run_pair||j.geometry_class==='MULTIPORT'||j.geometry_class==='REDUCER_PORT_AUTHORITY_REQUIRED')return hold('No unique three-port run/branch authority');
 if(!Number.isFinite(j.branch_angle_deg)||Math.abs(j.branch_angle_deg-90)>angleTolerance)return hold('Lateral/non-perpendicular junction requires independent fitting review');
 const run=resolveNps(j.run_od_mm,{odTolerance}),branch=resolveNps(j.branch_od_mm,{odTolerance});
 if(!run||!branch||branch.nps>run.nps)return hold('Unresolved or invalid exact nominal size pair');
 const pair=run.nps+'x'+branch.nps,common={...base,run_nps:run.nps,branch_nps:branch.nps,branch_run_nps_ratio:branch.nps/run.nps,run_branch_nps_ratio:run.nps/branch.nps,od_evidence:[run,branch],pair};
 if(run.nps===branch.nps){
  if(!ref.equal[String(run.nps)])return hold('Equal tee is not in known project catalogue coverage');
  return {...common,status:'OWNER_POLICY_REVIEW',fitting_kind:'WELDING_TEE',type_code:3,catalogue_match:'EQUAL_TEE_LISTED',reason:'Exact equal tee catalogue row'};
 }
 const source=ref.reducing_pairs[pair];if(!source)return hold('Unknown or blank B16.9 project matrix cell; do not infer absence');
 if(source.available)return {...common,status:'OWNER_POLICY_REVIEW',fitting_kind:'WELDING_TEE',type_code:3,catalogue_match:'REDUCING_TEE_LISTED',cell:source,reason:'Exact positive B16.9 reducing tee catalogue cell'};
 return {...common,status:'OWNER_POLICY_REVIEW',fitting_kind:'WELDOLET',type_code:5,catalogue_match:'REDUCING_TEE_NOT_LISTED',cell:source,reason:'Owner rule: exact zero project matrix cell; Weldolet candidate. Confirm SP-97/vendor availability and piping class.'};
}
export function branchFittingReview(junctions,options={}){
 const results=junctions.map(j=>{
  const r=classifyBranchFitting(j,options);
  return {...r,id:'M19:'+r.node,kind:'TEE_WELDOLET_CATALOGUE_REVIEW',disposition:r.status==='HOLD'?'HOLD':'REVIEW_NOT_AUTHORIZED',nodes:[r.node],elements:j.elements,distance_mm:null,detail:r.reason,raw_sif_slots:j.raw_sif_slots??[]};
 });
 return {complete:true,results,findings:results,write_authority:'NONE',source:ref.source};
}
