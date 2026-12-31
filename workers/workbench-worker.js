import {guardNewReducerPostimage} from '../core/reducer-write-guard.mjs';
import {frictionRegistrationEvidence} from '../core/restraint-transfer-postimage.mjs';
import {createWorkerTransferAuthority} from '../core/transfer-preview.mjs';
const mappingAuthority=createWorkerTransferAuthority();
import {batchTopologyPreview} from '../core/batch-topology-preview.mjs';
import {routeUniqueness} from '../core/route-review.mjs';
import {snapshotMethodCAutoEvidence,methodCAutoEvidence} from '../vendor/method-c/cii-workspace-method-c-auto-registration.js';
import {geometryFromConfirmedPairs} from '../core/confirmed-pair-geometry.mjs';
import {protectedRigidPreview} from '../core/protected-rigid-preview.mjs';
import {registerA} from '../core/registration-a.mjs';
import {compareRegisteredComponents} from '../core/component-registration-a.mjs';
import {reconcileMethods} from '../core/reconcile.mjs';
import topoInit,{diagnose_cii_topology,preview_cii_action,apply_cii_action} from '../vendor/topofix/pkg/cii_topology_fixer.js';
import diffInit,{validate_cii_auto,compare_cii_receipt} from '../vendor/diff/pkg/cii_wasm_diff.js';
import {topologyReview,permittedNativeActions,inventory} from '../vendor/topofix/modules/topology-resolver.mjs';
import {rigidSignCandidates} from '../vendor/topofix/modules/rigid-sign-reconstruction.mjs';
import {sameClassSpatialOrder} from '../vendor/topofix/modules/same-class-spatial-order.mjs';
import {mixedClassSpatialOrder} from '../vendor/topofix/modules/mixed-class-spatial-order.mjs';
import {carrierPriorityReview} from '../vendor/topofix/modules/carrier-priority-review.mjs';
import {componentSuperposition} from '../vendor/topofix/modules/component-superposition.mjs';
import {reducerResolution} from '../vendor/topofix/modules/reducer-resolution.mjs';
import {teeSifReview} from '../vendor/topofix/modules/tee-sif-review.mjs';
import {protectedBranchReview} from '../vendor/topofix/modules/protected-branch-review.mjs';
import {branchFittingReview} from '../vendor/topofix/modules/branch-fitting-policy.mjs';
import {previewNativeFittings} from '../vendor/topofix/modules/native-fitting-pointer-writer.mjs';
import {previewLoopClosure} from '../vendor/topofix/modules/loop-closure.mjs';
import {inspectNativeProfile,legacyDiffView,shaText,methodCGraph} from '../core/native-profile.mjs';
import {topologyPreview} from '../core/topology-preview.mjs';
import {compareGeometry} from '../core/compare-geometry.mjs';
import {compareSemantic} from '../core/compare-semantic.mjs';
import {registerMethodC,registeredMethodCPoint} from '../vendor/method-c/cii-workspace-method-c-registration.js';
import {findMethodCCandidates} from '../vendor/method-c/cii-workspace-method-c-candidates.js';
import {methodCSvgScene} from '../vendor/method-c/cii-workspace-method-c-svg.js';
import {methodCEvidence,methodCCsvExport,methodCJsonExport,methodCSvgExport} from '../vendor/method-c/cii-workspace-method-c-exports.js';
import {graphRoute,buildOriginalGraphFromBytes} from '../vendor/method-c/cii-workspace-method-c-original-geometry.js';
let topoReady,diffReady;
const needTopo=()=>topoReady??=topoInit();
const needDiff=()=>diffReady??=diffInit();

function diagnose(t,o){return diagnose_cii_topology(t,JSON.stringify(o??{}))}
function topoInspection(text,options){
 const r=diagnose(text,options),inv=inventory(r,text),o={lateral:options.carrier_perp_mm??1,budget:options.max_pair_checks??500000},o2={...o,reviewLateral:Math.max(25,o.lateral)};
 r.topology_review=topologyReview(r,text,options);r.rigid_sign_review=rigidSignCandidates(inv,{maxMotion:options.probe_length_mm??25,lateral:o.lateral,budget:o.budget});r.same_class_review=sameClassSpatialOrder(inv,o);r.mixed_class_review=mixedClassSpatialOrder(inv,o);
 r.carrier_priority_review=carrierPriorityReview(inv,o2);r.component_superposition_review=componentSuperposition(inv,text,o2);
 r.reducer_resolution_review=reducerResolution(inv,r,text,{budget:o.budget});r.tee_sif_review=teeSifReview(inv,r,{budget:o.budget});r.protected_branch_review=protectedBranchReview(inv,r,text,{budget:o.budget});
 r.branch_fitting_policy_review=r.tee_sif_review.complete?branchFittingReview(r.tee_sif_review.junctions):{complete:false,findings:[],results:[]};
 r.issues=[...r.issues,...r.topology_review.findings,...r.rigid_sign_review.candidates,...r.same_class_review.candidates,...r.mixed_class_review.candidates,...r.carrier_priority_review.findings,...r.component_superposition_review.findings,...r.reducer_resolution_review.findings,...r.tee_sif_review.findings,...r.protected_branch_review.findings,...r.branch_fitting_policy_review.findings];
 r.eligible_actions=permittedNativeActions(r,r.topology_review);return r;
}
async function validate(text,options){
 const sourceSha=await shaText(text),native=inspectNativeProfile(text,{frameTol:options.frame_tolerance_mm??.1});let topo=null,legacy=null,internalAdapter=null;
 if(native.ok&&(native.profile==='V14'||native.profile==='V11'&&native.geometryOk)){await needTopo();topo=topoInspection(text,options);}
 if(native.ok&&native.geometryOk){try{await needDiff();const v=legacyDiffView(text,native);legacy=validate_cii_auto(v.text);internalAdapter={originalSha:sourceSha,viewSha:await shaText(v.text),changed:v.changed,originalControl:v.originalControl,nativeOrientation:v.nativeOrientation,reason:v.reason}}catch(e){legacy={ok:false,issues:[{message:String(e)}]}}}
 const topoGate=topo?.topology_review?.gate??'NOT_EVALUATED_NATIVE_SOURCE_GEOMETRY';
 return {sourceSha,native,topo,legacyValidation:legacy,internalAdapter,topologyGate:topoGate,engineeringHold:!native.ok||!native.geometryOk||topoGate!=='TOPOFIX_CHECKS_PASS'||legacy?.ok!==true,scope:native.profile==='V14'?'Native V14 TopoFix + independent native admission; unchanged source dialect':'Native V11 TopoFix + independent native admission'};
}
async function compareA(textA,textB,options){
 const a=inspectNativeProfile(textA,{frameTol:options.frameTol??.1}),b=inspectNativeProfile(textB,{frameTol:options.frameTol??.1}),sourceSha=await shaText(textA),targetSha=await shaText(textB);
 if(options.componentGroups!==undefined){const {registration,geometry,rotationIdentity}=compareRegisteredComponents(a,b,options.componentGroups,{sourceSha,targetSha,tolerance:options.tolerance??1,registrationTolerance:options.registrationTolerance??1,angle:options.angle??2,budget:options.budget??500000});const semantic=compareSemantic(a,b,geometry,{rotationIdentity});return {method:'A',sourceSha,targetSha,geometry,semantic,legacy:null,registration,options,status:registration.accepted&&geometry.complete?'READ_ONLY_COMPONENT_REVIEW':'HOLD',write_authority:'NONE'}}
 const registration=options.anchors?.length?registerA(a,b,options.anchors,{sourceSha,targetSha,tolerance:options.registrationTolerance??1,translationOnly:options.translationOnly===true}):null;
 const geom=registration&&!registration.accepted?{complete:false,reason:registration.status,pairs:[],intervals:[],unresolved:[]}:compareGeometry(a,b,{tolerance:options.tolerance??1,angle:options.angle??2,budget:options.budget??500000,offset:registration?.translation??options.offset??[0,0,0],rotation:registration?.rotation??null,sourceComponent:registration?.sourceComponent??null,targetComponent:registration?.targetComponent??null});
 const semantic=geom.complete?compareSemantic(a,b,geom,{rotationIdentity:!registration||registration.rotation.flat().every((q,i)=>Math.abs(q-(i%4===0?1:0))<1e-10)}):{changes:[],unassessed:[{detail:'Incomplete geometry mapping'}]};
 let legacy=null;
 if(!registration&&a.geometryOk&&b.geometryOk&&a.profile===b.profile&&a.izup===b.izup&&Math.max(a.elements.length,b.elements.length)<=10000){
 try{await needDiff();const va=legacyDiffView(textA,a),vb=legacyDiffView(textB,b),r=compare_cii_receipt(va.text,vb.text,JSON.stringify({mapping:{mode:'MethodA',enable_topological_walk:false,enable_cnode_partner_matching:false,allow_exact_id_fallback:false,coord_offset_b_minus_a:options.offset??[0,0,0]},location_change_tol_mm:options.tolerance??1}));legacy={authority:'FROZEN_ENGINE_DIAGNOSTIC_ONLY',adapter:{sourceOriginalSha:sourceSha,targetOriginalSha:targetSha,sourceViewSha:await shaText(va.text),targetViewSha:await shaText(vb.text),reason:va.reason},report:r.report}}catch(e){legacy={error:String(e),authority:'HOLD'}}
 }
 if(!legacy&&Math.max(a.elements.length,b.elements.length)>10000)legacy={authority:'NOT_EVALUATED_SCALE_BUDGET',detail:'Primary Method A remains independently evaluated; frozen optional diagnostic skipped above 10,000 elements per file to bound peak memory.'};
 return {method:'A',sourceSha,targetSha,geometry:geom,semantic,legacy,registration,options,status:geom.complete?'READ_ONLY_GEOMETRY_REVIEW':'HOLD',write_authority:'NONE'};
}
function prepareMethodC(a,b,sourceSha,targetSha){return [methodCGraph(a,'SOURCE',sourceSha),methodCGraph(b,'TARGET',targetSha)]}
async function compareC(textA,textB,parameters){
 const sourceSha=await shaText(textA),targetSha=await shaText(textB),a=inspectNativeProfile(textA),b=inspectNativeProfile(textB),anchors=parameters.anchors??[],manualPairs=parameters.pairs??[];
 if(!Array.isArray(anchors)||anchors.length>64||anchors.some(z=>z.sourceSha!==sourceSha||z.targetSha!==targetSha))throw Error('Anchor custody requires exact current source and target SHA');
 let [s,t]=prepareMethodC(a,b,sourceSha,targetSha);if(parameters.orientationMode==='AUTO_GEOMETRIC_PREVIEW'){const originals=await Promise.all([[textA,'SOURCE',sourceSha,a],[textB,'TARGET',targetSha,b]].map(async([text,member,hash,native])=>{const g=await buildOriginalGraphFromBytes({bytes:new TextEncoder().encode(text),member,expectedSha256:hash});const by=new Map(g.nodes.map(z=>[String(z.id),z.xyz]));if(g.nodes.length!==native.nodes.length||g.edges.length!==native.elements.length||native.nodes.some(z=>!by.has(z.id)||Math.hypot(...z.xyz.map((v,i)=>v-by.get(z.id)[i]))>1e-6)||native.elements.some((e,i)=>String(g.edges[i].from)!==e.from||String(g.edges[i].to)!==e.to||JSON.stringify(g.edges[i].delta)!==JSON.stringify(e.delta)))throw Error('Independent original/canonical graph discrepancy');return g}));[s,t]=originals}
 const usedA=new Set(),usedB=new Set();for(const p of manualPairs){if(p.sourceSha!==sourceSha||p.targetSha!==targetSha||!s.nodeIndex.has(String(p.nodeA))||!t.nodeIndex.has(String(p.nodeB))||usedA.has(String(p.nodeA))||usedB.has(String(p.nodeB)))throw Error('Manual pair stale, duplicated, or not physical');usedA.add(String(p.nodeA));usedB.add(String(p.nodeB))}
 // Explicit active overlay scope. Other component anchors remain in the session;
 // never apply a transform to an unrelated component or silently choose one.
 const groups=new Map(),usedSource=new Set(),usedTarget=new Set();let invalidAnchor=null;
 for(const q of anchors){const x=s.nodeIndex.get(String(q.source)),y=t.nodeIndex.get(String(q.target));if(!x||!y){invalidAnchor='ANCHOR_NOT_PHYSICAL';break}if(usedSource.has(x.id)||usedTarget.has(y.id)){invalidAnchor='DUPLICATE_ANCHOR';break}usedSource.add(x.id);usedTarget.add(y.id);const key=x.component+':'+y.component;if(!groups.has(key))groups.set(key,{key,sourceComponent:x.component,targetComponent:y.component,anchors:[]});groups.get(key).anchors.push(q)}
 const groupList=[...groups.values()],active=parameters.componentSelection?groups.get(String(parameters.componentSelection)):groupList.length===1?groupList[0]:null,activeAnchors=active?.anchors??[];
 const conflict=active&&groupList.some(g=>g!==active&&(g.sourceComponent===active.sourceComponent||g.targetComponent===active.targetComponent));
 let transform=null,candidates=null,scene=null,exports=null,error=null,routeReview=null,autoEvidence=null;const orientationMode=parameters.orientationMode??'MANUAL_PREVIEW';if(!['MANUAL_PREVIEW','AUTO_GEOMETRIC_PREVIEW'].includes(orientationMode))throw Error('Owner-authenticated AUTO is unavailable; permitted modes are review only');
 if(invalidAnchor)error=invalidAnchor;else if(groupList.length&&!active)error='Select one explicit component pair for overlay; all anchor groups remain in the ledger.';
 else if(conflict)error='Active component pairing conflicts with another anchor group. Resolve the competing anchors before registration.';
 if(!error&&orientationMode==='AUTO_GEOMETRIC_PREVIEW'&&activeAnchors.length!==1)throw Error('Auto orientation preview requires exactly one experimental anchor');
 if(activeAnchors.length&&!error){try{transform=registerMethodC(s,t,activeAnchors,{orientationMode,previewEulerDeg:parameters.euler??[0,0,0],previewTwistDeg:parameters.twist??0,registrationToleranceMm:parameters.registrationTolerance??1});
   if(orientationMode==='AUTO_GEOMETRIC_PREVIEW')autoEvidence=methodCAutoEvidence(s,t,transform,snapshotMethodCAutoEvidence(s,t,transform));
   if(transform.rotation&&transform.sourceComponent!=null&&transform.targetComponent!=null){const count=s.components[transform.sourceComponent].length*t.components[transform.targetComponent].length;
    if(count<=1000000){candidates=findMethodCCandidates(s,t,transform,parameters.tolerance??{x:100,y:100,z:100});const routeS=parameters.routeA?.every(Boolean)?graphRoute(s,...parameters.routeA):null,routeT=parameters.routeB?.every(Boolean)?graphRoute(t,...parameters.routeB):null;
     if(routeS||routeT){const inS=new Set(s.components[transform.sourceComponent]),inT=new Set(t.components[transform.targetComponent]);if(routeS&&!routeS.ids.every(id=>inS.has(id))||routeT&&!routeT.ids.every(id=>inT.has(id)))throw Error('Route outside registered component');const ids=new Set(routeS?.ids??inS),rr=candidates.rows.filter(row=>ids.has(row.source));routeReview={source:routeS,target:routeT,sourceUniqueness:routeS?routeUniqueness(s,routeS):null,targetUniqueness:routeT?routeUniqueness(t,routeT):null,sourceNodeCount:rr.length,nearSourceCount:rr.filter(row=>row.alternatives.length>0).length,collisionTargets:[...new Set(rr.flatMap(row=>row.contestedTargets??[]))],developedDifferenceMm:routeS&&routeT?routeT.developedLength-routeS.developedLength:null,authority:'GEOMETRY_REVIEW_ONLY'};}
     if(s.components[transform.sourceComponent].length+t.components[transform.targetComponent].length<=3000){scene=methodCSvgScene({source:s,target:t,transform,candidates,projection:parameters.projection??'XZ',selectedSource:parameters.selectedSource,scope:routeS||routeT?'route':'component',routeSource:routeS,routeTarget:routeT,labels:parameters.labels===true});
       const ctx={source:s,target:t,transform,candidates,scene,projection:parameters.projection??'XZ'};exports={csv:methodCCsvExport(ctx),json:methodCJsonExport(ctx),svg:methodCSvgExport(ctx)}}
    }else error='Reference proximity/nearest-segment scan exceeds 1M pair budget. Manual confirmed mapping remains available; candidate scan held.';
   }}catch(e){error=String(e)}}
 const reviewed=manualPairs.map(p=>{const aa=s.nodeIndex.get(String(p.nodeA)),bb=t.nodeIndex.get(String(p.nodeB)),inScope=transform?.rotation&&aa.component===transform.sourceComponent&&bb.component===transform.targetComponent,xyz=inScope?registeredMethodCPoint(transform,aa.xyz):null;return {...p,nodeA:String(p.nodeA),nodeB:String(p.nodeB),aXYZ:aa.xyz,bXYZ:bb.xyz,residual:xyz?bb.xyz.map((z,i)=>z-xyz[i]):null,registrationScope:xyz?'ACTIVE_COMPONENT_REVIEW':'UNREGISTERED_COMPONENT_REVIEW',status:'USER_CONFIRMED_MAPPING_REVIEW'}});
 const manualGeometry=geometryFromConfirmedPairs(a,b,reviewed);const sem=compareSemantic(a,b,manualGeometry,{manualPairs:reviewed,rotationIdentity:!!transform?.rotation&&reviewed.every(p=>p.registrationScope==='ACTIVE_COMPONENT_REVIEW')&&JSON.stringify(transform.rotation)===JSON.stringify([[1,0,0],[0,1,0],[0,0,1]])});
 return {method:'C',sourceSha,targetSha,pairs:reviewed,anchors,componentGroups:groupList.map(g=>({key:g.key,sourceComponent:g.sourceComponent,targetComponent:g.targetComponent,anchorCount:g.anchors.length,active:g===active})),activeComponent:active?.key??null,transform,candidates,scene,exports,routeReview,autoEvidence,manualGeometry,semantic:sem,error,parameters,status:'MANUAL_MAPPING_REVIEW_ONLY',write_authority:'NONE'};
}
self.onmessage=async({data:m})=>{try{if(m.kind==='invalidate_mapping'){mappingAuthority.invalidate(m.method??'ALL');return;}if(['batch_topology_preview','topology_preview','protected_rigid_preview','fitting_preview','delete_preview','delete_apply','closure'].includes(m.kind))await needTopo();let receipt,deliveryToken,deliveryApproval,dependencies=[];const options=m.options??{};
 switch(m.kind){
 case 'validate':receipt=await validate(m.text,options);break;
 case 'batch_topology_preview':receipt=await batchTopologyPreview(m.text,{sourceSha:m.sourceSha,candidateIds:m.candidateIds,explicit:m.explicit===true,inspect:t=>topoInspection(t,options),preview:(t,base,candidate,sha)=>topologyPreview(t,base,candidate,{sourceSha:sha,diagnose:x=>diagnose(x,options),reviewed:true,options})});break;
 case 'topology_preview':{const base=topoInspection(m.text,options),candidate=base.issues.find(x=>x.id===m.candidateId);if(!candidate)throw Error('Proposal missing/stale');receipt=await topologyPreview(m.text,base,candidate,{sourceSha:m.sourceSha,diagnose:t=>diagnose(t,options),reviewed:m.explicit===true,options});break}
 case 'protected_rigid_preview':{const base=topoInspection(m.text,options),candidate=base.issues.find(x=>x.id===m.candidateId);if(!candidate)throw Error('Proposal missing/stale');receipt=await protectedRigidPreview(m.text,base,candidate,{sourceSha:m.sourceSha,diagnose:t=>diagnose(t,options),reviewed:m.explicit===true,options,massPolicy:m.massPolicy});break}
 case 'fitting_preview':if(m.explicit!==true)throw Error('Explicit reviewed fitting selection required');receipt=await previewNativeFittings(m.text,diagnose(m.text,options),m.actions,{sourceSha256:m.sourceSha,diagnose:t=>diagnose(t,options)});guardNewReducerPostimage(m.text,receipt.output_text,receipt);break;
 case 'delete_preview':{const base=diagnose(m.text,options),t=topologyReview(base,m.text,options);if(!permittedNativeActions(base,t).some(a=>a.id===m.actionId))throw Error('Deletion gated');const p=preview_cii_action(m.text,JSON.stringify(options),m.actionId);receipt=p;break}
 case 'delete_apply':{const base=diagnose(m.text,options),t=topologyReview(base,m.text,options);if(!permittedNativeActions(base,t).some(a=>a.id===m.actionId))throw Error('Deletion gated');receipt=apply_cii_action(m.text,JSON.stringify(options),m.actionId,m.previewSha,m.explicit===true);break};
 case 'closure':receipt=previewLoopClosure(diagnose(m.text,options),m.text,options,m.closureOptions,m.explicit===true);break;
 case 'reviewed_transfer_copy':{const result=await mappingAuthority.combinedCopy(m.a,m.b,options,m.reviewCopy);receipt=result.receipt;deliveryToken=result.token;deliveryApproval=result.approval;break;}
 case 'restraint_review_copy':{const result=await mappingAuthority.copy(m.a,m.b,options,m.reviewCopy);receipt=result.receipt;deliveryToken=result.token;deliveryApproval=result.approval;break;}
 case 'transfer_preview':{const result=await mappingAuthority.build(m.a,m.b,options);receipt=result.receipt;deliveryToken=result.token;deliveryApproval=result.approval;break;}
 case 'compareA':{mappingAuthority.invalidate('A');const epoch=mappingAuthority.epoch('A');receipt=await compareA(m.a,m.b,options);deliveryToken=await mappingAuthority.remember(receipt,epoch);break;}
 case 'compareC':{mappingAuthority.invalidate('C');const epoch=mappingAuthority.epoch('C');receipt=await compareC(m.a,m.b,options);deliveryToken=await mappingAuthority.remember(receipt,epoch);break;}
 case 'reconcile':{mappingAuthority.invalidate('RECONCILE');const epoch=mappingAuthority.epoch('RECONCILE');const aToken=await mappingAuthority.require(m.methodA),cToken=await mappingAuthority.require(m.methodC);dependencies=[aToken,cToken];const sourceSha=await shaText(m.a),targetSha=await shaText(m.b);if(m.methodA.sourceSha!==sourceSha||m.methodC.sourceSha!==sourceSha||m.methodA.targetSha!==targetSha||m.methodC.targetSha!==targetSha)throw Error('Stale method receipt');receipt=reconcileMethods(m.methodA,m.methodC,m.decisions??{});receipt.frictionRegistrationEvidence=frictionRegistrationEvidence(m.methodA,m.methodC);const a=inspectNativeProfile(m.a),b=inspectNativeProfile(m.b);receipt.geometry=geometryFromConfirmedPairs(a,b,receipt.selected);receipt.semantic=compareSemantic(a,b,receipt.geometry,{manualPairs:receipt.selected,rotationIdentity:false});await mappingAuthority.require(m.methodA,aToken);await mappingAuthority.require(m.methodC,cToken);deliveryToken=await mappingAuthority.remember(receipt,epoch);break}
 
 default:throw Error('Unknown workbench operation')
 }for(const token of dependencies)mappingAuthority.assertCurrent(token);if(deliveryToken)mappingAuthority.assertCurrent(deliveryToken);if(deliveryApproval)mappingAuthority.assertPreviewCurrent(deliveryApproval);self.postMessage({request:m.request,kind:m.kind,receipt})}catch(e){self.postMessage({request:m.request,kind:m.kind,error:String(e)})}};
