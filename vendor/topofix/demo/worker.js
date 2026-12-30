import {branchFittingReview} from '../modules/branch-fitting-policy.mjs';
import {previewNativeFittings} from '../modules/native-fitting-pointer-writer.mjs';
import {reducerResolution} from '../modules/reducer-resolution.mjs';
import {teeSifReview} from '../modules/tee-sif-review.mjs';
import {protectedBranchReview} from '../modules/protected-branch-review.mjs';
import {componentSuperposition} from '../modules/component-superposition.mjs';
import {carrierPriorityReview} from '../modules/carrier-priority-review.mjs';
import {mixedClassSpatialOrder} from '../modules/mixed-class-spatial-order.mjs';
import {sameClassSpatialOrder} from '../modules/same-class-spatial-order.mjs';
import {topologyReview,permittedNativeActions,inventory} from '../modules/topology-resolver.mjs';
import {previewLoopClosure} from '../modules/loop-closure.mjs';
import init,{diagnose_cii_topology,preview_cii_action,apply_cii_action,undo_cii_action} from '../pkg/cii_topology_fixer.js';
const ready=init();
self.onmessage=async({data:m})=>{
 try{await ready;const options=JSON.stringify(m.options);let receipt;
 if(m.kind==='inspect'){
   receipt=diagnose_cii_topology(m.text,options);
   receipt.topology_review=topologyReview(receipt,m.text,m.options);
   receipt.same_class_review=sameClassSpatialOrder(inventory(receipt,m.text),{lateral:m.options.carrier_perp_mm??1,budget:m.options.max_pair_checks??500000});
   receipt.mixed_class_review=mixedClassSpatialOrder(inventory(receipt,m.text),{lateral:m.options.carrier_perp_mm??1,budget:m.options.max_pair_checks??500000});
   receipt.carrier_priority_review=carrierPriorityReview(inventory(receipt,m.text),{lateral:m.options.carrier_perp_mm??1,reviewLateral:Math.max(25,m.options.carrier_perp_mm??1),budget:m.options.max_pair_checks??500000});
   receipt.component_superposition_review=componentSuperposition(inventory(receipt,m.text),m.text,{lateral:m.options.carrier_perp_mm??1,reviewLateral:Math.max(25,m.options.carrier_perp_mm??1),budget:m.options.max_pair_checks??500000});
   const fittingInv=inventory(receipt,m.text),moduleBudget=m.options.max_pair_checks??500000;
   receipt.reducer_resolution_review=reducerResolution(fittingInv,receipt,m.text,{budget:moduleBudget});
   receipt.tee_sif_review=teeSifReview(fittingInv,receipt,{budget:moduleBudget});
   receipt.protected_branch_review=protectedBranchReview(fittingInv,receipt,m.text,{budget:moduleBudget});
   receipt.branch_fitting_policy_review=receipt.tee_sif_review.complete?branchFittingReview(receipt.tee_sif_review.junctions):{complete:false,results:[],findings:[],write_authority:'NONE'};
   receipt.issues=[...receipt.issues,...receipt.topology_review.findings,...receipt.same_class_review.candidates,...receipt.mixed_class_review.candidates,...receipt.carrier_priority_review.findings,...receipt.component_superposition_review.findings,...receipt.reducer_resolution_review.findings,...receipt.tee_sif_review.findings,...receipt.protected_branch_review.findings,...receipt.branch_fitting_policy_review.findings];
   // New conflicts are fail-closed, including existing native deletion paths.
   receipt.eligible_actions=permittedNativeActions(receipt,receipt.topology_review);if((receipt.topology_review.findings.length||!receipt.topology_review.complete)&&!receipt.eligible_actions.length)receipt.status='HOLD';
 }
 else if(m.kind==='fitting_preview'){
   const base=diagnose_cii_topology(m.text,options);
   if(m.explicit!==true)throw Error('Explicit reviewed fitting selection is required.');
   receipt=await previewNativeFittings(m.text,base,m.fittingActions,{sourceSha256:m.sourceSha,diagnose:t=>diagnose_cii_topology(t,options)});
 }
 else if(m.kind==='closure'){
   const base=diagnose_cii_topology(m.text,options);
   receipt=previewLoopClosure(base,m.text,m.options,m.closureOptions,m.explicit===true);
 }
 else if(m.kind==='preview'){
   const base=diagnose_cii_topology(m.text,options),t=topologyReview(base,m.text,m.options);
   if(!permittedNativeActions(base,t).some(a=>a.id===m.actionId))throw Error('New topology/pointer review conflicts; no write.');
   receipt=preview_cii_action(m.text,options,m.actionId);
 }
 else if(m.kind==='apply'){
   const base=diagnose_cii_topology(m.text,options),t=topologyReview(base,m.text,m.options);
   if(!permittedNativeActions(base,t).some(a=>a.id===m.actionId))throw Error('New topology/pointer review conflicts; no write.');
   receipt=apply_cii_action(m.text,options,m.actionId,m.previewSha,m.confirmed===true);
 }
 else if(m.kind==='undo')receipt=undo_cii_action(m.text,m.current,m.sourceSha,m.postSha);
 else throw Error('Unknown worker operation');
 self.postMessage({revision:m.revision,request:m.request,kind:m.kind,receipt});
 }catch(e){self.postMessage({revision:m.revision,request:m.request,kind:m.kind,error:String(e)});}
};
