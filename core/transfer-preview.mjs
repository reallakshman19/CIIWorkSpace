// Read-only reviewed property proposals and a private, bounded new-copy
// transaction. No general writer, IEL allocation, or engineering authority.
import {inspectNativeProfile,shaText,parseSections} from './native-profile.mjs';
import {FIELD_INDEX,NATIVE_FIELD_BASIS} from './engineering-fields.mjs';
import {hangerInventory} from './hanger-inventory.mjs';
import {restraintIndex,reviewRestraints} from './restraint-transfer-review.mjs';
import {frictionCandidates,frictionNativeScope,frictionAxisReview} from './restraint-transfer-postimage.mjs';
export const TRANSFER_PROPERTIES=Object.freeze([
 {id:'nodeName',scope:'node',label:'Node name'},
 {id:'nodeAttachments',scope:'node',label:'Raw incident restraint / fitting / hanger evidence'},
 {id:'nodeRestraints',scope:'node',label:'Native restraint fields (review only)'},
 ...Object.keys(FIELD_INDEX).map(id=>({id,scope:'member',label:id.replaceAll('_',' ')})),
 {id:'materialId',scope:'member',label:'Material number (catalogue review)'},
 {id:'lineName',scope:'member',label:'Line label'},
 {id:'memberAttachments',scope:'member',label:'Raw element pointer evidence'}
]);
const keyed=new Map(TRANSFER_PROPERTIES.map(x=>[x.id,x])),key=(a,b)=>JSON.stringify([String(a),String(b)]),edgeKey=(a,b)=>key(...[String(a),String(b)].sort()),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const physicalFields=new Set(['diameter','wall_thickness','corrosion_allowance']);
const protectedIndices=[0,1,2,8,12,13,14];
const rawEqual=(a,b)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<=1e-4:a===b;
// Authority lives in a per-worker closure. Creating a second instance cannot
// register or invalidate anything in the real worker's store. No public registrar
// or caller-supplied digest grants the direct preview API production authority.
const stale='Untrusted or stale mapping receipt; regenerate current comparison';
export function createWorkerTransferAuthority(){
 const trusted=new Map(),epochs=new Map([['A',0],['C',0],['RECONCILE',0]]),issued=new Map(),pending=new Map();
 const epoch=method=>epochs.get(method);
 const invalidate=(method='ALL')=>{need(method==='ALL'||epochs.has(method),'Invalid mapping method');for(const k of method==='ALL'?['A','C','RECONCILE']:method==='RECONCILE'?['RECONCILE']:[method,'RECONCILE']){trusted.delete(k);issued.delete(k);pending.delete(k);epochs.set(k,epoch(k)+1)}};
 const assertCurrent=x=>{need(x&&trusted.get(x.method)===x&&epoch(x.method)===x.epoch,stale);return x};
 const assertPreviewCurrent=x=>{need(x&&issued.get(x.token.method)===x,'Untrusted or stale issued transfer preview; generate a fresh preview');assertCurrent(x.token);return x};
 const capture=r=>{const x=assertCurrent(trusted.get(r?.method));need(x.sourceSha===r.sourceSha&&x.targetSha===r.targetSha,stale);return x};
 async function require(r,x=capture(r)){
  assertCurrent(x);const digest=await shaText(JSON.stringify(r));
  // Read authoritative state again AFTER every asynchronous digest.
  assertCurrent(x);need(x.method===r.method&&x.sourceSha===r.sourceSha&&x.targetSha===r.targetSha&&x.digest===digest,stale);return x;
 }
 async function remember(r,generation){
  const method=r.method;need(epochs.has(method)&&epoch(method)===generation,'Stale mapping generation');
  const digest=await shaText(JSON.stringify(r));need(epoch(method)===generation,'Stale mapping generation');
  const x=Object.freeze({method,digest,sourceSha:r.sourceSha,targetSha:r.targetSha,epoch:generation});trusted.set(method,x);issued.delete(method);pending.delete(method);return x;
 }
 // Every actual preview issuance has a new, worker-generated identity, even
 // when its inputs and mapping digest are byte-identical. Only the newest
 // issuance for that method is live. The ID is a receipt witness, not a bearer
 // capability: the private issued map is the authority.
 async function build(textA,textB,options){
  const snapshot=structuredClone(options),token=capture(snapshot.mappingReceipt),previewIssueId=crypto.randomUUID();
  issued.delete(token.method);pending.set(token.method,previewIssueId);
  const receipt=await buildPreview(textA,textB,snapshot,()=>require(snapshot.mappingReceipt,token),previewIssueId);
  assertCurrent(token);need(pending.get(token.method)===previewIssueId,'Untrusted or stale issued transfer preview; generate a fresh preview');
  const approval=Object.freeze({token,previewIssueId,digest:receipt.receiptSha256});
  issued.set(token.method,approval);pending.delete(token.method);
  return {receipt,token,approval};
 }
 async function copy(textA,textB,options,request){
  const snapshot=structuredClone(options),selection=structuredClone(request),token=capture(snapshot.mappingReceipt);
  const approval=assertPreviewCurrent(issued.get(token.method));
  need(approval.token===token&&selection?.previewSha===approval.digest,'Exact current issued transfer preview required');
  const receipt=await buildPreview(textA,textB,snapshot,()=>require(snapshot.mappingReceipt,token),approval.previewIssueId);
  assertPreviewCurrent(approval);
  need(receipt.receiptSha256===approval.digest,'Exact current issued transfer preview required');
  // The only native postimage entry point is this closure after a current
  // issuance and exact rebuilt digest have been checked, never a client receipt.
  const output=await buildFrictionPostimage(textA,textB,receipt,selection);
  assertPreviewCurrent(approval);
  return {receipt:output,token,approval};
 }
 return Object.freeze({invalidate,epoch,remember,require,assertCurrent,assertPreviewCurrent,build,copy});
}
// An incomplete Method A carrier scan is not transfer evidence even when it
// contains early node matches. Manual C remains a distinct explicit pair scope.
export function transferMappingHold(r){
 if(!r||r.write_authority!=='NONE')return 'Current source-bound read-only mapping required';
 if(r.method==='A'&&(r.geometry?.complete!==true||r.status==='HOLD'))return 'Incomplete Method A comparison: '+(r.geometry?.reason??'carrier/component review not complete')+'. Regenerate a complete comparison or use separately confirmed Method C.';
 if(r.method==='RECONCILE'&&r.methodStatus?.A!=='COMPLETE_GEOMETRIC_REVIEW')return 'Incomplete Method A evidence in reconciliation. Regenerate complete A or use separately confirmed Method C.';
 if(!['A','C','RECONCILE'].includes(r.method))return 'Unsupported mapping method';
 return null;
}
export function transferMappingCandidates(receipt){
 if(!receipt||receipt.write_authority!=='NONE')return [];
 const p=receipt.method==='A'?receipt.geometry?.pairs:receipt.method==='C'?receipt.pairs:receipt.method==='RECONCILE'?receipt.selected:null;
 if(!Array.isArray(p))return [];
 return p.map(q=>({nodeA:String(q.nodeA),nodeB:String(q.nodeB),origin:receipt.method,reviewStatus:(q.status??'REVIEW_ONLY')+(receipt.method==='C'&&q.origin?' · '+q.origin:''),...(receipt.method==='RECONCILE'?{origins:q.origins??[]}:{} )}));
}
function byEdges(model){const m=new Map();for(const e of model.elements){const k=edgeKey(e.from,e.to);if(!m.has(k))m.set(k,[]);m.get(k).push(e)}return m}
export function transferMemberCandidates(a,b,pairs){
 const map=new Map(pairs.map(p=>[String(p.nodeA),String(p.nodeB)])),ai=byEdges(a),bi=byEdges(b),out=[];
 for(const e of a.elements){const x=map.get(e.from),y=map.get(e.to);if(x==null||y==null)continue;const hit=bi.get(edgeKey(x,y))??[],src=ai.get(edgeKey(e.from,e.to))??[];const q=hit.length===1&&src.length===1?hit[0]:null;
  out.push({elementA:e.index,elementB:q?.index??null,fromA:e.from,toA:e.to,fromB:q?.from??x,toB:q?.to??y,status:q?'UNIQUE_ENDPOINT_MEMBER_REVIEW':src.length>1||hit.length>1?'AMBIGUOUS_MEMBER_HOLD':'NO_WHOLE_MEMBER_HOLD',targetAlternatives:hit.map(z=>z.index),lengthA:Math.hypot(...e.delta),lengthB:q?Math.hypot(...q.delta):null});
 }
 const targetCounts=new Map();for(const q of out)if(q.elementB!=null)targetCounts.set(q.elementB,(targetCounts.get(q.elementB)??0)+1);
 for(const q of out)if(q.elementB!=null&&targetCounts.get(q.elementB)>1)q.status='TARGET_MEMBER_REUSE_HOLD';
 return out;
}
function ownersBy(model){const element=new Map(),node=new Map();for(const o of model.owners){const witness={family:o.family,pointer:o.pointer,element:o.element,from:o.from,to:o.to,rawRows:o.rawRows};if(!element.has(o.element))element.set(o.element,[]);element.get(o.element).push(witness);for(const id of new Set([o.from,o.to])){if(!node.has(id))node.set(id,[]);node.get(id).push(witness)}}const h=hangerInventory(model);for(const r of h.records){if(!node.has(r.node))node.set(r.node,[]);node.get(r.node).push({family:'HANGER',rawOnly:true,record:r})}return {element,node,hangerAuthority:h.authority}}
function nativeWitnessIndex(model,text,selectedFields){
 const parsed=parseSections(text),names=new Map(),byPointer=new Map();
 for(const o of model.owners.filter(x=>x.family==='NODENAME')){if(!byPointer.has(o.pointer))byPointer.set(o.pointer,[]);byPointer.get(o.pointer).push({element:o.element,from:o.from,to:o.to});}
 for(const o of model.owners.filter(x=>x.family==='NODENAME'))for(const [node,slot,role,start,end]of [[o.from,1,'FROM',2,28],[o.to,2,'TO',28,53]]){if(!names.has(node))names.set(node,[]);names.get(node).push({element:o.element,pointer:o.pointer,slot,role,raw:(o.rawRows[0]??'').slice(start,end),start,end,record:o.rawRows[0],sharedOwners:byPointer.get(o.pointer)})}
 // Precompute nearest explicit antecedent for selected fields in native row
 // order. Compact contiguous sentinel ranges avoid quadratic carry-chain output.
 const isSentinel=v=>Number.isFinite(v)&&Math.abs(v+1.0101)<1e-4,origins=new Map();
 for(const id of selectedFields){const idx=FIELD_INDEX[id];if(idx==null||!(idx<=11||idx===18))continue;let last=-1;const chain=new Int32Array(model.elements.length);chain.fill(-1);for(const e of model.elements){const raw=e.rawFields[idx];if(!isSentinel(raw))last=Number.isFinite(raw)?e.index:-1;chain[e.index]=last;}origins.set(id,chain);}
 const fixedWitness=(e,idx)=>{const rowIndex=parsed.headers.get('ELEMENTS')+1+15*e.index+Math.floor(idx/6),r=parsed.lines[rowIndex],start=2+(idx%6)*13;return {section:'ELEMENTS',element:e.index,index:idx,row:rowIndex+1,start,end:start+13,raw:r.slice(start,start+13),record:r};};
 const field=(e,id)=>{const idx=FIELD_INDEX[id];if(idx!=null){const w=fixedWitness(e,idx),raw=e.rawFields[idx];if(isSentinel(raw)){
   const originIndex=origins.get(id)?.[e.index]??-1,origin=originIndex>=0&&originIndex<e.index?model.elements[originIndex]:null;
   const group=id.startsWith('pressure')?'pressure':id.startsWith('temperature')?'temperature':id.endsWith('Density')?id:id==='diameter'?'diameter':'wall',u=model.engineeringUnits?.[group],f=e.engineeringProperties?.[id];
   w.carryForward={policy:'NATIVE_ROW_ORDER_LAST_EXPLICIT; -1.0101 tolerance 1e-4',status:origin?'ORIGIN_WITNESSED':origins.has(id)?'ORIGIN_UNAVAILABLE':'FIELD_CARRY_UNQUALIFIED',origin:origin?{...fixedWitness(origin,idx),nodes:[origin.from,origin.to],rawNumeric:origin.rawFields[idx]}:null,sentinelRange:origin?{firstElement:origin.index+1,lastElement:e.index,count:e.index-origin.index,fieldIndex:idx,rawSentinel:-1.0101}:null,conversion:{sourceUnit:u?.label??null,canonicalUnit:u?.canonical??null,scale:Number.isFinite(u?.scale)?u.scale:null,offset:u?.offset??0,unitVerified:u?.verified===true,canonicalValue:f?.value??null,valueStatus:f?.status??'MISSING'}};
  }return w;}
 if(id==='materialId'){const rowIndex=parsed.headers.get('MISCEL_1')+1+Math.floor(e.index/6),r=parsed.lines[rowIndex];return {section:'MISCEL_1',element:e.index,row:rowIndex+1,slot:e.index%6+1,record:r};}
 if(id==='lineName')return {section:'ELEMENTS_METADATA',element:e.index,record:e.metadata?.[1]??'',status:'RAW_LABEL_RECORD_REVIEW'};
 return null;};
 return {names,field};
}
const rawWitness=(n)=>({value:n?.value??null,status:n?.status??'MISSING',raw:n?.raw??null,unit:n?.unit??null,sourceUnit:n?.sourceUnit??null,index:n?.index??null});
function scalarRow(id,src,tgt,from,to,sourceOwner,targetOwner,geometryWarnings){
 const f=from.engineeringProperties?.[id],g=to.engineeringProperties?.[id],after=rawWitness(f),before=rawWitness(g),warnings=[...geometryWarnings];let status='PROPOSED_REVIEW_ONLY';
 if(!f||!g||f.value==null||g.value==null||['UNSET_UNRESOLVED','UNIT_UNASSESSED','NATIVE_ZERO_UNSET'].includes(f.status)||['UNSET_UNRESOLVED','UNIT_UNASSESSED','NATIVE_ZERO_UNSET'].includes(g.status)){status='UNASSESSED';warnings.push('Source or target value is unset, missing, or unit authority unresolved. Do not substitute zero.');}
 else if(f.unit!==g.unit){status='UNASSESSED';warnings.push('Canonical unit mismatch.');}
 else if(rawEqual(f.value,g.value)){status='UNCHANGED';}
 if(physicalFields.has(id)){warnings.push('Physical section change requires independent geometry, catalogue and engineering validation.');}
 if(id==='materialId')warnings.push('Material number only; catalogue and allowable-stress equivalence unverified.');
 if(id==='lineName')warnings.push('Native source label only; review line naming authority.');
 if(f?.status==='CARRY_FORWARD'||g?.status==='CARRY_FORWARD')warnings.push('Resolved inherited field; raw carry-forward sentinel is never a proposed value.');
 if(warnings.length&&status==='PROPOSED_REVIEW_ONLY')status='WARNING_REVIEW_ONLY';
 return {kind:'MEMBER_PROPERTY',property:id,source:src,target:tgt,before,proposed:after,sourceOwner:sourceOwner??[],targetOwner:targetOwner??[],status,warnings,basis:NATIVE_FIELD_BASIS,writeAuthority:'NONE'};
}
export async function buildTransferPreview(textA,textB,options){return buildPreview(textA,textB,options,async()=>{throw Error(stale)});}
async function buildPreview(textA,textB,{sourceSha,targetSha,mappingReceipt,confirmedPairs=[],confirmedMembers=[],properties=[],direction='A_TO_B',acknowledged=false,reviewAuthority=[]}={},authorize,previewIssueId=null){
 const aHash=await shaText(textA),bHash=await shaText(textB);need(aHash===sourceSha&&bHash===targetSha,'Stale source or target revision');
 need(mappingReceipt?.sourceSha===aHash&&mappingReceipt?.targetSha===bHash&&mappingReceipt.write_authority==='NONE','Current source-bound read-only mapping receipt required');
 need(acknowledged===true,'Explicit physical correspondence review acknowledgement required');need(['A_TO_B','B_TO_A'].includes(direction),'Invalid transfer preview direction');
 need(Array.isArray(confirmedPairs)&&confirmedPairs.length>0&&confirmedPairs.length<=60000,'Explicit node mapping selection required (maximum 60,000)');
 need(Array.isArray(confirmedMembers)&&confirmedMembers.length<=60000,'Invalid member selection');
 need(Array.isArray(properties)&&properties.length&&properties.every(id=>keyed.has(id))&&new Set(properties).size===properties.length,'Explicit unique supported property selection required');
 const a=inspectNativeProfile(textA),b=inspectNativeProfile(textB);need(a.ok&&b.ok&&a.geometryOk&&b.geometryOk,'Native source geometry not admitted');
 const nodeA=new Map(a.nodes.map(n=>[n.id,n])),nodeB=new Map(b.nodes.map(n=>[n.id,n])),available=new Map(transferMappingCandidates(mappingReceipt).map(q=>[key(q.nodeA,q.nodeB),q])),usedA=new Set(),usedB=new Set();
 const pairs=confirmedPairs.map(q=>{const x=String(q.nodeA),y=String(q.nodeB),candidate=available.get(key(x,y));need(q.confirmed===true&&candidate&&nodeA.has(x)&&nodeB.has(y)&&!usedA.has(x)&&!usedB.has(y),'Unconfirmed, stale, nonphysical, competing or reused node mapping');usedA.add(x);usedB.add(y);return {...candidate,confirmed:true}});
 const possible=transferMemberCandidates(a,b,pairs),candidates=new Map(possible.filter(q=>q.status==='UNIQUE_ENDPOINT_MEMBER_REVIEW').map(q=>[key(q.elementA,q.elementB),q])),ma=new Set(),mb=new Set(),members=confirmedMembers.map(q=>{const c=candidates.get(key(q.elementA,q.elementB));need(q.confirmed===true&&c&&!ma.has(c.elementA)&&!mb.has(c.elementB),'Unconfirmed, ambiguous or reused whole-member mapping');ma.add(c.elementA);mb.add(c.elementB);return {...c,confirmed:true}});
 const nodesSelected=properties.filter(id=>keyed.get(id).scope==='node'),memberSelected=properties.filter(id=>keyed.get(id).scope==='member');need(nodesSelected.length||members.length,'Select confirmed whole-member mappings for member properties');
 need(pairs.length*nodesSelected.length+members.length*memberSelected.length<=100000,'Proposal row budget exceeded; select fewer properties or mappings');
 await authorize();const mappingHold=transferMappingHold(mappingReceipt);need(!mappingHold,mappingHold);
 const ea=new Map(a.elements.map(x=>[x.index,x])),eb=new Map(b.elements.map(x=>[x.index,x])),oa=ownersBy(a),ob=ownersBy(b),forward=direction==='A_TO_B',rows=[],warnings=[],wa=nativeWitnessIndex(a,textA,memberSelected),wb=nativeWitnessIndex(b,textB,memberSelected);
 const nativeCopyScope=nodesSelected.includes('nodeRestraints')?frictionNativeScope(a,b,textA,textB):null;
 let restraints=null,restraintWarning=null;if(nodesSelected.includes('nodeRestraints'))try{restraints={a:restraintIndex(a),b:restraintIndex(b)}}catch(e){restraintWarning=e.message;}
 // Project the whole selected batch; a genuine swap is not a new collision.
 const projected=new Map((forward?b:a).nodes.map(n=>[n.id,n.nodeName||null]));
 if(nodesSelected.includes('nodeName'))for(const p of pairs){const src=(forward?nodeA:nodeB).get(forward?p.nodeA:p.nodeB),tgt=(forward?nodeB:nodeA).get(forward?p.nodeB:p.nodeA);if(src.nodeName&&!src.nameConflicts?.length&&!tgt.nameConflicts?.length)projected.set(tgt.id,src.nodeName);}
 const projectedNames=new Map();for(const [id,name]of projected)if(name){if(!projectedNames.has(name))projectedNames.set(name,[]);projectedNames.get(name).push(id)};
 if(reviewAuthority.length!==2||reviewAuthority.some(x=>x!=='VALIDATED_GEOMETRY_REVIEW_ONLY'))warnings.push('One or both prepared revisions have diagnostic-only or unverified validation authority. Proposals remain review-only.');
 if(mappingReceipt.method==='A'&&mappingReceipt.registration?.fullRegistration===false)warnings.push('Only the completed registered component scopes are eligible; all unregistered components remain unassessed.');
 if(a.profile!==b.profile)warnings.push('Different CII dialects: semantic values only; raw pointer/record equivalence is unqualified.');
 for(const p of pairs){const x=nodeA.get(p.nodeA),y=nodeB.get(p.nodeB),src=forward?x:y,tgt=forward?y:x,source={side:forward?'A':'B',node:src.id},target={side:forward?'B':'A',node:tgt.id};
  for(const id of nodesSelected)if(id==='nodeName'){const nameSource=src.nodeName||null,nameTarget=tgt.nodeName||null,conflicts=[...(src.nameConflicts??[]),...(tgt.nameConflicts??[])],otherNames=(projectedNames.get(nameSource)??[]).filter(id=>id!==tgt.id);let status=conflicts.length||!nameSource?'UNASSESSED':nameSource===nameTarget?'UNCHANGED':otherNames.length?'WARNING_REVIEW_ONLY':'PROPOSED_REVIEW_ONLY';rows.push({kind:'NODE_PROPERTY',property:id,source,target,before:{value:nameTarget,aliases:(forward?wb:wa).names.get(tgt.id)??[]},proposed:{value:nameSource,aliases:(forward?wa:wb).names.get(src.id)??[]},status,warnings:[...(conflicts.length?['Conflicting native name witnesses.']:[]),...(!nameSource?['Source name absent; no inferred deletion.']:[]),...(otherNames.length?['Projected name also used by target nodes '+otherNames.join(', ')+'. Review intentional duplicates and shared owner slots.']:[])],basis:'Native NODENAME ownership, exact reviewed physical pair.',writeAuthority:'NONE'});}
  else if(id==='nodeRestraints'&&!restraints){rows.push({kind:'NODE_RESTRAINT_REVIEW',property:id,source,target,before:{value:null},proposed:{value:null},status:'UNASSESSED',warnings:['Native restraint decode unavailable: '+restraintWarning],writeAuthority:'NONE'});}
  else if(id==='nodeRestraints'){
   const r=reviewRestraints({sourceModel:forward?a:b,targetModel:forward?b:a,sourceIndex:forward?restraints.a:restraints.b,targetIndex:forward?restraints.b:restraints.a,sourceNode:src.id,targetNode:tgt.id,frameStatus:mappingReceipt.transform?.status??'UNQUALIFIED'});
   const axis=frictionAxisReview(mappingReceipt,p,x,y);
   r.proposed.nativeCopy={eligible:nativeCopyScope.eligible&&axis.eligible,scope:nativeCopyScope,axis};
   if(!nativeCopyScope.eligible)r.warnings.push('Native friction review copy HOLD: '+nativeCopyScope.reason);
   if(!axis.eligible)r.warnings.push('Native friction review copy HOLD: '+axis.reason);
   rows.push({kind:'NODE_RESTRAINT_REVIEW',property:id,source,target,...r});
  }
  else {const so=forward?oa:ob,to=forward?ob:oa;rows.push({kind:'NODE_RAW_EVIDENCE',property:id,source,target,before:{owners:to.node.get(tgt.id)??[],hangerAuthority:to.hangerAuthority},proposed:{owners:so.node.get(src.id)??[],hangerAuthority:so.hangerAuthority},status:'UNASSESSED',warnings:['Incident owner witnesses only, not guaranteed node attachment identity. Native pointer rebinding, directions, CNODE and hanger laws require independent qualification.'],basis:'Native raw owner records; no cross-file pointer meaning.',writeAuthority:'NONE'});}
 }
 for(const m of members){const x=ea.get(m.elementA),y=eb.get(m.elementB),src=forward?x:y,tgt=forward?y:x,source={side:forward?'A':'B',element:src.index,nodes:[src.from,src.to]},target={side:forward?'B':'A',element:tgt.index,nodes:[tgt.from,tgt.to]},so=forward?oa:ob,to=forward?ob:oa,sw=so.element.get(src.index)??[],tw=to.element.get(tgt.index)??[],geomWarnings=[];
  if(Math.abs(m.lengthA-m.lengthB)>1)geomWarnings.push('Mapped member centerline lengths differ by '+Math.abs(m.lengthA-m.lengthB).toFixed(3)+' mm.');
  if(protectedIndices.some(i=>src.pointers[i]||tgt.pointers[i]))geomWarnings.push('Fitting/rigid/offset or equipment owner present; whole-component engineering equivalence not qualified.');
  for(const id of memberSelected)if(id==='memberAttachments')rows.push({kind:'MEMBER_RAW_EVIDENCE',property:id,source,target,before:{owners:tw},proposed:{owners:sw},status:'UNASSESSED',warnings:['Raw element pointer blocks only. No cross-model pointer allocation, rebinding, orientation or property write.'],basis:'Native raw owner records preserved independently.',writeAuthority:'NONE'});else {const r=scalarRow(id,source,target,src,tgt,sw.map(({family,pointer})=>({family,pointer})),tw.map(({family,pointer})=>({family,pointer})),geomWarnings);r.before.fieldWitness=(forward?wb:wa).field(tgt,id);r.proposed.fieldWitness=(forward?wa:wb).field(src,id);rows.push(r);}
 }
 if(memberSelected.length&&!members.length)warnings.push('Member properties selected but no confirmed whole-member rows; no member proposals generated.');
 const recordHashes=new Map();for(const row of rows)for(const side of ['before','proposed']){const q=row[side],records=[...(q?.aliases??[]),...(q?.fieldWitness?[q.fieldWitness]:[]),...(q?.fieldWitness?.carryForward?.origin?[q.fieldWitness.carryForward.origin]:[])];for(const w of records){if(typeof w.record!=='string')continue;if(!recordHashes.has(w.record))recordHashes.set(w.record,await shaText(w.record));w.recordSha256=recordHashes.get(w.record);}}
 const receipt={schema:'cii-reviewed-transfer-preview-v1',status:'READ_ONLY_PROPOSAL_LEDGER',previewIssueId,sourceSha:aHash,targetSha:bHash,direction,fromSha:forward?aHash:bHash,toSha:forward?bHash:aHash,sourceProfile:forward?a.profile:b.profile,targetProfile:forward?b.profile:a.profile,mappingMethod:mappingReceipt.method,nativeCopyScope,mappingReceiptSha:await shaText(JSON.stringify(mappingReceipt)),confirmedPairs:pairs,confirmedMembers:members,memberCandidates:possible,properties,reviewAuthority,warnings,rows,counts:{pairs:pairs.length,members:members.length,rows:rows.length,byStatus:Object.fromEntries([...new Set(rows.map(q=>q.status))].map(s=>[s,rows.filter(q=>q.status===s).length]))},write_authority:'NONE',sourceUnchanged:true,targetUnchanged:true};
 const receiptSha256=await shaText(JSON.stringify(receipt));await authorize();return {...receipt,receiptSha256};
}

// Private byte postimage construction; reachable only via a live authority
// issuance and its exact regenerated receipt. This never grants engineering authority.
async function buildFrictionPostimage(a,b,preview,{previewSha,selectedPairs,commonGlobalAxesReviewed,acknowledged}={}){
 need(preview?.receiptSha256===previewSha&&preview?.write_authority==='NONE','Exact current reviewed preview required');
 need(commonGlobalAxesReviewed===true&&acknowledged===true,'Explicit physical mapping and common global +Y direction review required');
 need(Array.isArray(selectedPairs)&&selectedPairs.length>0&&selectedPairs.length<=60000,'Select at least one explicitly reviewed friction pair');
 const forward=preview.direction==='A_TO_B',source=forward?a:b,target=forward?b:a;
 need(await shaText(source)===preview.fromSha&&await shaText(target)===preview.toSha,'Stale source/target revision');
 const S=inspectNativeProfile(source),T=inspectNativeProfile(target);
 const scope=frictionNativeScope(S,T,source,target);need(scope.eligible,scope.reason);
 const section=parseSections(target);
 const si=restraintIndex(S),ti=restraintIndex(T),candidates=new Map(frictionCandidates(preview).map(x=>[key(x.sourceNode,x.targetNode),x]));
 const usedSource=new Set(),usedTarget=new Set(),changes=[],offsets=new Map();let cursor=0;
 const header=section.headers.get('RESTRANT');need(Number.isInteger(header),'Missing restraint section');
 for(let line=0;line<section.lines.length;line++){offsets.set(line,cursor);cursor+=section.lines[line].length+section.eol.length;}
 for(const p of selectedPairs){
  need(typeof p?.sourceNode==='string'&&typeof p?.targetNode==='string'&&p.confirmed===true&&!usedSource.has(p.sourceNode)&&!usedTarget.has(p.targetNode),'Duplicate or unreviewed selection');
  const c=candidates.get(key(p.sourceNode,p.targetNode));need(c,'Selection outside qualified friction-only scope (native profile, signed-axis or mapping HOLD)');
  const s=(si.get(c.sourceNode)??[]).filter(x=>x.type===14),t=(ti.get(c.targetNode)??[]).filter(x=>x.type===14);
  need(s.length===1&&t.length===1,'Ambiguous restraint slot');const x=s[0],y=t[0];
  need(x.cnode===null&&y.cnode===null&&same(x.cos,[0,1,0])&&same(y.cos,[0,1,0])&&x.incidentOwner&&y.incidentOwner&&x.ownerElements.length===1&&y.ownerElements.length===1&&x.physical&&y.physical&&x.stiffness===y.stiffness&&x.gap===y.gap&&x.friction===c.to&&y.friction===c.from&&x.friction>=0&&y.friction>=0&&x.friction!==y.friction&&y.pointer===c.pointer&&y.slot===c.slot,'Native slot no longer matches exact reviewed friction evidence');
  const line=header+1+(y.pointer-1)*24+(y.slot-1)*4,start=2+13*4,before=section.lines[line];
  need(before===y.rawRows[0]&&before.slice(start,start+13)===y.rawFields[4]&&x.rawFields[4].length===13,'Native fixed-field witness mismatch');
  const offset=offsets.get(line)+start;
  changes.push({sourceNode:c.sourceNode,targetNode:c.targetNode,pointer:y.pointer,slot:y.slot,line:line+1,byteOffset:offset,oldToken:y.rawFields[4],newToken:x.rawFields[4],from:y.friction,to:x.friction});
  usedSource.add(c.sourceNode);usedTarget.add(c.targetNode);
 }
 changes.sort((x,y)=>x.byteOffset-y.byteOffset);
 let output='',pos=0;for(const x of changes){need(x.byteOffset>=pos&&target.slice(x.byteOffset,x.byteOffset+13)===x.oldToken,'Overlapping/stale edit');output+=target.slice(pos,x.byteOffset)+x.newToken;pos=x.byteOffset+13;}output+=target.slice(pos);
 const Q=inspectNativeProfile(output);need(Q.ok&&Q.geometryOk&&same(Q.counts,T.counts)&&same(Q.elements,T.elements)&&same(Q.nodes,T.nodes)&&same(Q.frames,T.frames)&&same(Q.seeds,T.seeds)&&same(Q.units,T.units),'Postimage structural invariant failed');
 const qi=restraintIndex(Q),bySlot=new Map(changes.map(x=>[key(x.pointer,x.slot),x]));let matched=0;
 need(qi.size===ti.size,'Restraint inventory changed');
 for(const [node,records] of ti){const after=qi.get(node);need(after?.length===records.length,'Restraint count/identity changed');
  for(let i=0;i<records.length;i++){const r=records[i],q=after[i],c=bySlot.get(key(r.pointer,r.slot));if(!c){need(same(r,q),'Unrelated restraint changed');continue;}
   const intended=structuredClone(r);intended.friction=c.to;intended.rawFields[4]=c.newToken;const j=2+13*4;intended.rawRows[0]=r.rawRows[0].slice(0,j)+c.newToken+r.rawRows[0].slice(j+13);
   need(same(intended,q),'Restored restraint slot differs from exact intended postimage');matched++;
  }
 }
 need(matched===changes.length,'Missing native postimage witness');
 let restored='',prev=0;for(const x of changes){restored+=output.slice(prev,x.byteOffset)+x.oldToken;prev=x.byteOffset+13;}restored+=output.slice(prev);need(restored===target,'Undo not byte-exact');
 const receipt={schema:'cii-friction-transfer-review-copy-v1',status:'REVIEW_COPY_ONLY',write_authority:'NEW_COPY_ONLY_NOT_ENGINEERING_RELEASE',sourceSha:preview.fromSha,targetSha:preview.toSha,previewSha,mappingReceiptSha:preview.mappingReceiptSha,previewIssueId:preview.previewIssueId,direction:preview.direction,changes,suppressed:frictionCandidates(preview).length-changes.length,postSha256:await shaText(output),undoSha256:await shaText(restored),originalUnchanged:true,output_text:output};
 return {...receipt,receiptSha256:await shaText(JSON.stringify(receipt))};
}
