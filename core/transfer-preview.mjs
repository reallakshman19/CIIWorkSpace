// Read-only reviewed property proposals and a private, bounded new-copy
// transaction. No general writer, IEL allocation, or engineering authority.
import {inspectNativeProfile,shaText,parseSections,FAMILIES} from './native-profile.mjs';
import {nativeIdentityIndex,mappedIdentityHold,mappedIdentityReason} from './native-identity.mjs';
import {FIELD_INDEX,NATIVE_FIELD_BASIS} from './engineering-fields.mjs';
import {hangerInventory} from './hanger-inventory.mjs';
import {restraintIndex,reviewRestraints,restraintNodeCoexistenceAdmission,incomingRestraintReferences} from './restraint-transfer-review.mjs';
import {frictionCandidates,frictionNativeScope,frictionAxisReview,restraintLawCandidates,restraintLawAdmission,restraintStiffnessTransitionHold,exactNativeRestraintToken} from './restraint-transfer-postimage.mjs';
export const TRANSFER_PROPERTIES=Object.freeze([
 {id:'nodeName',scope:'node',label:'Node name'},
 {id:'nodeAttachments',scope:'node',label:'Node attachments · restraint transfer + raw fitting/hanger evidence'},
 {id:'nodeRestraints',scope:'node',label:'Native restraint fields · existing slot review'},
 ...Object.keys(FIELD_INDEX).map(id=>({id,scope:'member',label:id.replaceAll('_',' ')})),
 {id:'materialId',scope:'member',label:'Material number (catalogue review)'},
 {id:'lineName',scope:'member',label:'Line label'},
 {id:'memberAttachments',scope:'member',label:'Raw element pointer evidence'}
]);
const keyed=new Map(TRANSFER_PROPERTIES.map(x=>[x.id,x])),key=(a,b)=>JSON.stringify([String(a),String(b)]),edgeKey=(a,b)=>key(...[String(a),String(b)].sort()),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const physicalFields=new Set(['diameter','wall_thickness','corrosion_allowance']);
const protectedFamilies=new Set(['BEND','RIGID','EXPJT','OFFSETS','SIF&TEES','REDUCERS','FLANGES','EQUIPMNT']);
const protectedIndices=FAMILIES.flatMap((name,i)=>protectedFamilies.has(name)?[i]:[]);
const protectedOwner=e=>protectedIndices.some(i=>e?.pointers?.[i]);
const rawEqual=(a,b)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<=1e-4:a===b;
// Authority lives in a per-worker closure. Creating a second instance cannot
// register or invalidate anything in the real worker's store. No public registrar
// or caller-supplied digest grants the direct preview API production authority.
const stale='Untrusted or stale mapping receipt; regenerate current comparison';
// Only the source-confirmed simple scalar inputs are in the initial native
// member review-copy scope; physical section, catalogues and pointer data
// are not a generic token-copy operation.
const nativeScalarFields=new Set(['insulation_thickness','temperature1','temperature2','temperature3','pressure1','insulationDensity','fluidDensity']);
const scalarCarry=new Set(['insulation_thickness','temperature1','temperature2','temperature3','pressure1']);
export const asciiUniform=t=>/^[\x09\x0A\x0D\x20-\x7E]*$/.test(t)&&!(/\r(?!\n)/.test(t))&&parseSections(t).lines.join(parseSections(t).eol)===t;
const nativeScalarStatus=s=>s==='VALUE'||s==='VALUE_ZERO_C_EXPLICIT';
const sentinel=v=>Math.abs(v+1.0101)<1e-4;
// Fixed-width lexical decimal admission: Number alone can erase a
// nonzero exponent underflow. Compare normalized decimal coefficient/power
// before and after Number, reject subnormals and nonfinite conversion.
const decimalKey=token=>{
 const m=String(token).trim().match(/^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[EeDd]([+-]?\d+))?$/);if(!m)return null;
 const [whole,fraction='']=m[2].split('.'),digits=(whole+fraction).replace(/^0+/,'');if(!digits)return '0';
 const tail=digits.match(/0*$/)[0].length,exp=Number(m[3]??0)-fraction.length+tail;
 if(!Number.isSafeInteger(exp))return null;
 return (m[1]==='-'?'-':'')+(tail?digits.slice(0,-tail):digits)+'e'+exp;
};
const rawNumeric=t=>{
 const key=decimalKey(t),n=Number(t.trim().replace(/[dD]/g,'E'));
 return key!==null&&Number.isFinite(n)&&(!n||Math.abs(n)>=2.2250738585072014e-308)&&decimalKey(String(n))===key?n:NaN;
};
// Compare original negative decimal magnitude using coefficient and exponent,
// not rounded canonical Celsius. Equality with absolute zero is admitted as
// a physical lower bound only; no catalogue/material range is qualified.
function temperatureDomain(raw,model){
 const u=model.engineeringUnits?.temperature,unit=u?.label?.trim().toUpperCase().replaceAll('.','');
 const limit=unit==='C'?'-273.15':unit==='F'?'-459.67':null;
 if(!u?.verified||!limit)return 'Unverified absolute temperature source unit';
 const key=decimalKey(raw);
 if(key==null||!Number.isFinite(rawNumeric(raw)))return 'Unrepresentable native temperature';
 if(!key.startsWith('-'))return null;
 const magnitude=k=>{const [d,e]=k.slice(1).split('e');return {d,order:d.length+Number(e)}};
 const a=magnitude(key),b=magnitude(decimalKey(limit)),n=Math.max(a.d.length,b.d.length);
 if(a.order>b.order||(a.order===b.order&&a.d.padEnd(n,'0')>b.d.padEnd(n,'0')))return 'Absolute temperature below '+limit+' °'+unit;
 return null;
}
const temperatureProperty=p=>/^temperature[123]$/.test(p);
function scalarAdmission(property,x,y,source,target,sourceRaw,targetRaw){
 if(protectedOwner(x)||protectedOwner(y))return 'Fitting/rigid/offset/equipment owner (including SIF&TEES); native member copy HOLD';
 if(temperatureProperty(property)){
  const a=temperatureDomain(sourceRaw,source),b=temperatureDomain(targetRaw,target);
  if(a||b)return [a?'Source: '+a:null,b?'Target: '+b:null].filter(Boolean).join('; ');
 }
 if(property==='insulation_thickness'||property.endsWith('Density'))if(rawNumeric(sourceRaw)<0||rawNumeric(targetRaw)<0)return 'Negative thickness or density unqualified';
 return null;
}
const unavailable=reason=>({eligible:false,reason});
const eligible=kind=>({eligible:true,kind});
function candidateMeta(row,source,target,scope,oldNames){
 if(row.status==='UNCHANGED')return unavailable('Already equal; no write');
 if(row.property==='nodeName'){
  if(!scope.ascii)return unavailable('Non-ASCII or mixed line endings not qualified');
  if(row.status!=='PROPOSED_REVIEW_ONLY')return unavailable('Name absent or conflicting; review only');
  if(typeof row.proposed.value!=='string'||!row.proposed.value.trim()||row.proposed.value.length>25||/[^\x20-\x7e]/.test(row.proposed.value))return unavailable('Native name length or character range not qualified');
  if([...row.before.aliases,...row.proposed.aliases].some(a=>a.sharedOwners.length!==1))return unavailable('Shared name pointer requires separate resolution');
  if((oldNames.get(row.proposed.value)??[]).some(id=>id!==row.target.node))return unavailable('Name already exists on another target node; native name swap not qualified');
  return eligible('name');
 }
 if(row.property==='nodeAttachments')return unavailable('Raw attachment records are not copied. Review decoded restraint slots and choose qualified changes in section 5.');
 if(!nativeScalarFields.has(row.property))return unavailable('No qualified native writer for this property; proposal evidence only');
 if(!scope.scalar)return unavailable('Member copy requires matching admitted ASCII native V14 and identical unit records');
 if(row.status!=='PROPOSED_REVIEW_ONLY')return unavailable('Member comparison or engineering authority warning; review only');
 if(!nativeScalarStatus(row.before.status)||!nativeScalarStatus(row.proposed.status)||!Number.isFinite(row.before.value)||!Number.isFinite(row.proposed.value))return unavailable('Carry-forward, unset or unresolved source/target field');
 const si=row.source.element,ti=row.target.element,idx=FIELD_INDEX[row.property],x=source.elements[si],y=target.elements[ti],w=row.proposed.fieldWitness,z=row.before.fieldWitness;
 if(!x||!y||w?.index!==idx||z?.index!==idx||w?.raw?.length!==13||z?.raw?.length!==13||rawNumeric(w.raw)!==x.rawFields[idx]||rawNumeric(z.raw)!==y.rawFields[idx]||sentinel(x.rawFields[idx])||sentinel(y.rawFields[idx]))return unavailable('Exact explicit native fixed-field witness missing');
 const hold=scalarAdmission(row.property,x,y,source,target,w.raw,z.raw);if(hold)return unavailable(hold);
 // A scalar can also change subsequent native inherited values; refuse that
 // entire row rather than silently rewriting unrelated elements.
 if(target.elements[ti+1]&&sentinel(target.elements[ti+1].rawFields[idx]))return unavailable('Following native row inherits or leaves this field unset; dependency not writable');
 return eligible('member');
}
export function reviewedNativeCandidates(preview){
 return (preview?.rows??[]).flatMap((r,i)=>r.nativeTransfer?.eligible?[{row:i,kind:r.nativeTransfer.kind,property:r.property,source:r.source,target:r.target,before:r.before.value,proposed:r.proposed.value}]:[]);
}
export function createWorkerTransferAuthority(){
 const overrideIssued=new WeakMap(),trusted=new Map(),epochs=new Map([['A',0],['C',0],['RECONCILE',0]]),issued=new Map(),pending=new Map();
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
 async function copy(textA,textB,options,request,combined=false){
  const snapshot=structuredClone(options),selection=structuredClone(request),token=capture(snapshot.mappingReceipt);
  const approval=assertPreviewCurrent(issued.get(token.method));
  need(approval.token===token&&selection?.previewSha===approval.digest,'Exact current issued transfer preview required');
  const receipt=await buildPreview(textA,textB,snapshot,()=>require(snapshot.mappingReceipt,token),approval.previewIssueId);
  assertPreviewCurrent(approval);
  need(receipt.receiptSha256===approval.digest,'Exact current issued transfer preview required');
  // The only native postimage entry point is this closure after a current
  // issuance and exact rebuilt digest have been checked, never a client receipt.
  let output;
  if(combined&&selection?.overrideSelections!==undefined){
   const fingerprint=JSON.stringify([selection.overrideSelections,selection.commonGlobalAxesReviewed===true]);
   if(selection.overridePhase==='preview'){
    const id=crypto.randomUUID(),entry={id,fingerprint};overrideIssued.set(approval,entry);
    const computed=await buildEngineeringOverrideCopy(textA,textB,receipt,{...selection,overrideAcknowledged:true});
    assertPreviewCurrent(approval);need(overrideIssued.get(approval)===entry,'Stale engineering override plan');
    entry.postSha256=computed.postSha256;
    // No CII bytes nor fixed postimage records before explicit approval.
    output={schema:'cii-engineering-override-plan-v1',status:'PREVIEW_ONLY',overridePlanId:id,previewSha:receipt.receiptSha256,postSha256:computed.postSha256,wallChanges:computed.wallChanges.map(({kind,element,before,after})=>({kind,element,before,after})),slotChanges:computed.slotChanges.map(({id,action,node,ownerElement,slot})=>({id,action,node,ownerElement,slot})),restraintCustody:computed.restraintUndo?{control:{oldCount:computed.restraintUndo.control.oldCount,newCount:computed.restraintUndo.control.newCount},pointerEdits:computed.restraintUndo.pointerEdits.map(({element,oldPointer,newPointer})=>({element,oldPointer,newPointer})),opaquePreservation:computed.restraintUndo.opaquePreservation}:null,warning:'Engineering validation not performed. Explicit approval required before native copy.'};
   }else{
    const entry=overrideIssued.get(approval);need(entry?.postSha256&&selection.overridePlanId===entry.id&&entry.fingerprint===fingerprint,'Current exact engineering override plan required');
    output=await buildEngineeringOverrideCopy(textA,textB,receipt,selection);
    assertPreviewCurrent(approval);need(overrideIssued.get(approval)===entry&&output.postSha256===entry.postSha256,'Stale or changed engineering override plan');
   }
  }else output=combined?await buildCombinedPostimage(textA,textB,receipt,selection):await buildFrictionPostimage(textA,textB,receipt,selection);
  assertPreviewCurrent(approval);
  return {receipt:output,token,approval};
 }
 return Object.freeze({invalidate,epoch,remember,require,assertCurrent,assertPreviewCurrent,build,copy,combinedCopy:(a,b,o,r)=>copy(a,b,o,r,true)});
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
 const identitiesA=nativeIdentityIndex(a,parseSections(textA)),identitiesB=nativeIdentityIndex(b,parseSections(textB)),sourceIdentity=forward?identitiesA:identitiesB,targetIdentity=forward?identitiesB:identitiesA;
 const wantsRestraints=nodesSelected.some(id=>id==='nodeRestraints'||id==='nodeAttachments');
 const nativeCopyScope=wantsRestraints?frictionNativeScope(a,b,textA,textB):null;
 let restraints=null,restraintWarning=null;if(wantsRestraints)try{restraints={a:restraintIndex(a),b:restraintIndex(b)}}catch(e){restraintWarning=e.message;}
 // Project the whole selected batch; a genuine swap is not a new collision.
 const projected=new Map((forward?b:a).nodes.map(n=>[n.id,n.nodeName||null]));
 if(nodesSelected.includes('nodeName'))for(const p of pairs){const src=(forward?nodeA:nodeB).get(forward?p.nodeA:p.nodeB),tgt=(forward?nodeB:nodeA).get(forward?p.nodeB:p.nodeA);if(src.nodeName&&!src.nameConflicts?.length&&!tgt.nameConflicts?.length)projected.set(tgt.id,src.nodeName);}
 const projectedNames=new Map();for(const [id,name]of projected)if(name){if(!projectedNames.has(name))projectedNames.set(name,[]);projectedNames.get(name).push(id)};
 if(reviewAuthority.length!==2||reviewAuthority.some(x=>x!=='VALIDATED_GEOMETRY_REVIEW_ONLY'))warnings.push('One or both prepared revisions have diagnostic-only or unverified validation authority. Review and qualified new-copy operations remain available; no engineering release is implied.');
 if(mappingReceipt.method==='A'&&mappingReceipt.registration?.fullRegistration===false)warnings.push('Only the completed registered component scopes are eligible; all unregistered components remain unassessed.');
 if(a.profile!==b.profile)warnings.push('Different CII dialects: semantic values only; raw pointer/record equivalence is unqualified.');
 for(const p of pairs){const x=nodeA.get(p.nodeA),y=nodeB.get(p.nodeB),src=forward?x:y,tgt=forward?y:x,source={side:forward?'A':'B',node:src.id},target={side:forward?'B':'A',node:tgt.id};
  for(const id of nodesSelected)if(id==='nodeName'){const nameSource=src.nodeName||null,nameTarget=tgt.nodeName||null,conflicts=[...(src.nameConflicts??[]),...(tgt.nameConflicts??[])],otherNames=(projectedNames.get(nameSource)??[]).filter(id=>id!==tgt.id);let status=conflicts.length||!nameSource?'UNASSESSED':nameSource===nameTarget?'UNCHANGED':otherNames.length?'WARNING_REVIEW_ONLY':'PROPOSED_REVIEW_ONLY';rows.push({kind:'NODE_PROPERTY',property:id,source,target,before:{value:nameTarget,aliases:(forward?wb:wa).names.get(tgt.id)??[]},proposed:{value:nameSource,aliases:(forward?wa:wb).names.get(src.id)??[]},status,warnings:[...(conflicts.length?['Conflicting native name witnesses.']:[]),...(!nameSource?['Source name absent; no inferred deletion.']:[]),...(otherNames.length?['Projected name also used by target nodes '+otherNames.join(', ')+'. Review intentional duplicates and shared owner slots.']:[])],basis:'Native NODENAME ownership, exact reviewed physical pair.',writeAuthority:'NONE'});}
  else if(id==='nodeRestraints'&&!restraints){rows.push({kind:'NODE_RESTRAINT_REVIEW',property:id,source,target,before:{value:null},proposed:{value:null},status:'UNASSESSED',warnings:['Native restraint decode unavailable: '+restraintWarning],writeAuthority:'NONE'});}
  else if(id==='nodeRestraints'){
   const r=reviewRestraints({sourceModel:forward?a:b,targetModel:forward?b:a,sourceIndex:forward?restraints.a:restraints.b,targetIndex:forward?restraints.b:restraints.a,sourceNode:src.id,targetNode:tgt.id,frameStatus:mappingReceipt.transform?.status??'UNQUALIFIED'});
   const axis=mappedIdentityHold(sourceIdentity,targetIdentity,source,target)?{eligible:false,reason:mappedIdentityReason(sourceIdentity,targetIdentity,source,target)}:frictionAxisReview(mappingReceipt,p,x,y);
   r.proposed.nativeCopy={eligible:nativeCopyScope.eligible&&axis.eligible,scope:nativeCopyScope,axis};
   if(!nativeCopyScope.eligible)r.warnings.push('Native restraint review copy HOLD: '+nativeCopyScope.reason);
   if(!axis.eligible)r.warnings.push('Native restraint review copy HOLD: '+axis.reason);
   for(const a of r.proposed.actions.filter(a=>a.status==='CONDITIONAL_EXISTING_SLOT_CHANGE')){const reason=restraintLawAdmission(a.source,a.target,a.changedFields);if(reason)r.warnings.push('Native law admission HOLD: '+reason);}
   rows.push({kind:'NODE_RESTRAINT_REVIEW',property:id,source,target,...r});
  }
  else {
   const so=forward?oa:ob,to=forward?ob:oa,sourceOwners=so.node.get(src.id)??[],targetOwners=to.node.get(tgt.id)??[];
   const row={kind:'NODE_RAW_EVIDENCE',property:id,source,target,before:{owners:targetOwners,hangerAuthority:to.hangerAuthority},proposed:{owners:sourceOwners,hangerAuthority:so.hangerAuthority},status:'UNASSESSED',warnings:[],basis:'Native raw owner records; no cross-file pointer meaning.',writeAuthority:'NONE'};
   if(restraints){
    const r=reviewRestraints({sourceModel:forward?a:b,targetModel:forward?b:a,sourceIndex:forward?restraints.a:restraints.b,targetIndex:forward?restraints.b:restraints.a,sourceNode:src.id,targetNode:tgt.id,frameStatus:mappingReceipt.transform?.status??'UNQUALIFIED'});
    const axis=mappedIdentityHold(sourceIdentity,targetIdentity,source,target)?{eligible:false,reason:mappedIdentityReason(sourceIdentity,targetIdentity,source,target)}:frictionAxisReview(mappingReceipt,p,x,y);
    r.proposed.nativeCopy={eligible:nativeCopyScope.eligible&&axis.eligible,scope:nativeCopyScope,axis};
    const changes=r.proposed.actions.filter(a=>a.status==='CONDITIONAL_EXISTING_SLOT_CHANGE'),qualified=changes.filter(a=>!restraintLawAdmission(a.source,a.target,a.changedFields)&&r.proposed.nativeCopy.eligible&&(a.changedFields.every(f=>f==='friction')||nativeCopyScope.lawUnits)),held=r.proposed.actions.filter(a=>a.status.startsWith('HOLD')).length+changes.length-qualified.length;
    const other=sourceOwners.filter(o=>!['RESTRANT','NODENAME'].includes(o.family));
    row.before.restraintReview=r.before;row.proposed.restraintReview=r.proposed;
    row.before.value=r.before.value;row.proposed.value=r.proposed.value;
    if(qualified.length)row.status='RESTRAINT_CHANGE_REVIEW';
    else if(other.some(o=>o.family==='HANGER'))row.status='UNASSESSED';
    else if(held)row.status='RESTRAINT_HOLD';
    else if(r.proposed.actions.length)row.status='RESTRAINT_TERMS_EQUAL';
    else if(!other.length)row.status='NO_SOURCE_RESTRAINT';
    row.warnings.push(...r.warnings);
    if(changes.length>qualified.length)row.warnings.push(...changes.filter(a=>!qualified.includes(a)).map(a=>restraintLawAdmission(a.source,a.target,a.changedFields)??(!axis.eligible?axis.reason:!nativeCopyScope.eligible?nativeCopyScope.reason:'Gap/stiffness requires a qualified SI(mm) native units record.')));
    if(qualified.length)row.warnings.push('Existing slot change available below; select exact law fields and verify global +Y before generating a CII review copy.');
   }else row.warnings.push('Native restraint decode unavailable: '+restraintWarning);
   row.warnings.push('Other incident fitting, hanger, name, and pointer evidence remains separately review-only; no generic pointer rebinding or inferred deletion.');
   rows.push(row);
  }
 }
 for(const m of members){const x=ea.get(m.elementA),y=eb.get(m.elementB),src=forward?x:y,tgt=forward?y:x,source={side:forward?'A':'B',element:src.index,nodes:[src.from,src.to]},target={side:forward?'B':'A',element:tgt.index,nodes:[tgt.from,tgt.to]},so=forward?oa:ob,to=forward?ob:oa,sw=so.element.get(src.index)??[],tw=to.element.get(tgt.index)??[],geomWarnings=[];
  if(Math.abs(m.lengthA-m.lengthB)>1)geomWarnings.push('Mapped member centerline lengths differ by '+Math.abs(m.lengthA-m.lengthB).toFixed(3)+' mm.');
  if(protectedOwner(src)||protectedOwner(tgt))geomWarnings.push('Fitting/rigid/offset or equipment owner present; whole-component engineering equivalence not qualified.');
  for(const id of memberSelected)if(id==='memberAttachments')rows.push({kind:'MEMBER_RAW_EVIDENCE',property:id,source,target,before:{owners:tw},proposed:{owners:sw},status:'UNASSESSED',warnings:['Raw element pointer blocks only. No cross-model pointer allocation, rebinding, orientation or property write.'],basis:'Native raw owner records preserved independently.',writeAuthority:'NONE'});else {const r=scalarRow(id,source,target,src,tgt,sw.map(({family,pointer})=>({family,pointer})),tw.map(({family,pointer})=>({family,pointer})),geomWarnings);r.before.fieldWitness=(forward?wb:wa).field(tgt,id);r.proposed.fieldWitness=(forward?wa:wb).field(src,id);rows.push(r);}
 }
 if(memberSelected.length&&!members.length)warnings.push('Member properties selected but no confirmed whole-member rows; no member proposals generated.');
 // Row-level eligibility is separate from read-only engineering proposals.
 // Exact source/target records still get rebuilt and independently checked
 // by the private worker before a native review copy is issued.
 const source=forward?a:b,target=forward?b:a,ascii=asciiUniform(textA)&&asciiUniform(textB);
 const transferScope={ascii,scalar:ascii&&a.profile==='V14'&&b.profile==='V14'&&same(a.units,b.units)};
 const oldNames=new Map();for(const n of target.nodes)if(n.nodeName){if(!oldNames.has(n.nodeName))oldNames.set(n.nodeName,[]);oldNames.get(n.nodeName).push(n.id);}
 for(const r of rows)if(r.property!=='nodeRestraints'){
  r.nativeTransfer=mappedIdentityHold(sourceIdentity,targetIdentity,r.source,r.target)?unavailable(mappedIdentityReason(sourceIdentity,targetIdentity,r.source,r.target)):candidateMeta(r,source,target,transferScope,oldNames);
  if(temperatureProperty(r.property)&&r.nativeTransfer.eligible)r.warnings.push('Absolute lower bound checked in native units; material/catalogue and upper operating range UNASSESSED. Review copy only.');
 }
 const recordHashes=new Map();for(const row of rows)for(const side of ['before','proposed']){const q=row[side],records=[...(q?.aliases??[]),...(q?.fieldWitness?[q.fieldWitness]:[]),...(q?.fieldWitness?.carryForward?.origin?[q.fieldWitness.carryForward.origin]:[])];for(const w of records){if(typeof w.record!=='string')continue;if(!recordHashes.has(w.record))recordHashes.set(w.record,await shaText(w.record));w.recordSha256=recordHashes.get(w.record);}}
 const engineeringOverrides=engineeringOverrideCandidates(rows,source,target,textA,textB,mappingReceipt,forward,pairs,restraints,sourceIdentity,targetIdentity);
 const receipt={engineeringOverrides,schema:'cii-reviewed-transfer-preview-v1',status:'READ_ONLY_PROPOSAL_LEDGER',previewIssueId,sourceSha:aHash,targetSha:bHash,direction,fromSha:forward?aHash:bHash,toSha:forward?bHash:aHash,sourceProfile:forward?a.profile:b.profile,targetProfile:forward?b.profile:a.profile,mappingMethod:mappingReceipt.method,nativeCopyScope,mappingReceiptSha:await shaText(JSON.stringify(mappingReceipt)),confirmedPairs:pairs,confirmedMembers:members,memberCandidates:possible,properties,reviewAuthority,warnings,rows,counts:{pairs:pairs.length,members:members.length,rows:rows.length,byStatus:Object.fromEntries([...new Set(rows.map(q=>q.status))].map(s=>[s,rows.filter(q=>q.status===s).length]))},write_authority:'NONE',sourceUnchanged:true,targetUnchanged:true};
 const receiptSha256=await shaText(JSON.stringify(receipt));await authorize();return {...receipt,receiptSha256};
}

// Bounded new-copy transaction. No caller-supplied postimage, raw writes,
// or arbitrary pointer/field selection is accepted. Names use the existing
// reviewed Names writer; member values use exact native source tokens.
async function buildCombinedPostimage(a,b,preview,{previewSha,selectedRows=[],selectedPairs=[],commonGlobalAxesReviewed=false,acknowledged=false}={}){
 need(preview.receiptSha256===previewSha&&acknowledged===true,'Exact current preview and explicit new-copy acknowledgement required');
 need(Array.isArray(selectedRows)&&selectedRows.length<=100000&&new Set(selectedRows).size===selectedRows.length&&selectedRows.every(Number.isSafeInteger),'Unique reviewed ledger rows required');
 need(Array.isArray(selectedPairs)&&(selectedRows.length||selectedPairs.length),'Select at least one qualified native change');
 const source=preview.direction==='A_TO_B'?a:b,original=preview.direction==='A_TO_B'?b:a;
 need(await shaText(source)===preview.fromSha&&await shaText(original)===preview.toSha,'Stale native source/target');
 const candidates=new Map(reviewedNativeCandidates(preview).map(x=>[x.row,x]));
 const selected=selectedRows.map(i=>{need(candidates.has(i),'Selected property has no qualified native writer');return preview.rows[i]});
 const names=selected.filter(r=>r.property==='nodeName'),members=selected.filter(r=>r.kind==='MEMBER_PROPERTY');
 need(names.length<=5000,'Maximum 5,000 names per reviewed copy');
 let output=original,frictionChanges=[],restraintLawChanges=[],memberChanges=[],nameChanges=[],nameFields=0,nameUndo=null;
 if(selectedPairs.length){
  const friction=await buildFrictionPostimage(a,b,preview,{previewSha,selectedPairs,commonGlobalAxesReviewed,acknowledged});
  output=friction.output_text;frictionChanges=friction.changes.filter(x=>!x.property||x.property==='friction');restraintLawChanges=friction.changes.filter(x=>x.property&&x.property!=='friction');
 }
 if(members.length){
  const S=inspectNativeProfile(source),T=inspectNativeProfile(output),p=parseSections(output),q=parseSections(source),edits=[];
  const si=nativeIdentityIndex(S,q),ti=nativeIdentityIndex(T,p);
  need(S.ok&&T.ok&&S.geometryOk&&T.geometryOk&&S.profile==='V14'&&T.profile==='V14'&&same(S.units,T.units)&&asciiUniform(source)&&asciiUniform(output),'Native member dialect/units/encoding not qualified');
  for(const r of members){
   need(!mappedIdentityHold(si,ti,r.source,r.target),mappedIdentityReason(si,ti,r.source,r.target));
   const i=FIELD_INDEX[r.property],x=S.elements[r.source.element],y=T.elements[r.target.element],w=r.proposed.fieldWitness,z=r.before.fieldWitness;
   need(nativeScalarFields.has(r.property)&&nativeScalarStatus(x?.engineeringProperties[r.property]?.status)&&nativeScalarStatus(y?.engineeringProperties[r.property]?.status),'Explicit native operating property required');
   need(!T.elements[y.index+1]||!sentinel(T.elements[y.index+1].rawFields[i]),'Downstream native carry-forward dependency HOLD');
   need(q.lines[w.row-1]===w.record&&p.lines[z.row-1]===z.record&&w.raw===w.record.slice(w.start,w.end)&&z.raw===z.record.slice(z.start,z.end)&&w.raw.length===13&&z.raw.length===13,'Stale member source/raw record witness');
   need(rawNumeric(w.raw)===x.rawFields[i]&&rawNumeric(z.raw)===y.rawFields[i]&&!sentinel(x.rawFields[i])&&!sentinel(y.rawFields[i]),'Native token mismatch');
   const hold=scalarAdmission(r.property,x,y,S,T,w.raw,z.raw);need(!hold,hold);
   edits.push({row:z.row-1,start:z.start,end:z.end,oldToken:z.raw,newToken:w.raw,sourceElement:x.index,targetElement:y.index,property:r.property,before:r.before.value,after:r.proposed.value});
  }
  const byLine=new Map();for(const e of edits){const k=key(e.row,e.start);need(!byLine.has(k),'Duplicate member native token');byLine.set(k,e);const row=p.lines[e.row];need(row.slice(e.start,e.end)===e.oldToken,'Overlapping or stale member edit');p.lines[e.row]=row.slice(0,e.start)+e.newToken+row.slice(e.end);}
  const next=p.lines.join(p.eol),N=inspectNativeProfile(next);
  need(N.ok&&N.geometryOk&&same(T.counts,N.counts)&&same(T.nodes,N.nodes)&&same(T.frames,N.frames)&&same(T.seeds,N.seeds)&&same(T.units,N.units)&&same(T.owners,N.owners),'Member postimage topology/owner invariant failed');
  const expected=structuredClone(T.elements);for(const e of edits){const v=S.elements[e.sourceElement].engineeringProperties[e.property],n=expected[e.targetElement];n.rawFields[FIELD_INDEX[e.property]]=v.raw;n.engineeringProperties[e.property]=v;if(scalarCarry.has(e.property))n.resolvedProperties[e.property]=v.raw;}
  need(same(expected,N.elements),'Unselected or inherited member engineering field changed; transaction HOLD');
  for(const e of edits){const row=p.lines[e.row];p.lines[e.row]=row.slice(0,e.start)+e.oldToken+row.slice(e.end);}
  need(p.lines.join(p.eol)===output,'Member inverse not byte-exact');output=next;memberChanges=edits.map(e=>({...e,row:e.row+1}));
 }
 if(names.length){
  // The original qualified Names transaction validates native record insertion,
  // pointer ownership, duplicate names and complete nodal assignment.
  const {loadNameSource,generateNodal,validateNodal}=await import('../ports/names/core.mjs');
  need(asciiUniform(source)&&asciiUniform(output),'Name transfer native encoding/line ending HOLD');
  const before=inspectNativeProfile(output),target=await loadNameSource(new TextEncoder().encode(output));
  const si=nativeIdentityIndex(inspectNativeProfile(source),parseSections(source)),ti=nativeIdentityIndex(before,parseSections(output));
  for(const r of names)need(!mappedIdentityHold(si,ti,r.source,r.target),mappedIdentityReason(si,ti,r.source,r.target));
  const rows=names.map((r,i)=>({id:'transfer-name-'+i,findInfo:r.before.value??'',findNode:r.target.node,replaceName:r.proposed.value}));
  const plan=await generateNodal(target,rows);
  const held=plan.records.filter(r=>r.status!=='READY'||r.infoMismatch);need(!held.length,'Native name writer HOLD: '+held.slice(0,8).map(r=>r.node+' '+(r.infoMismatch?'old name mismatch':r.reason)).join('; '));
  const out=await validateNodal(target,rows,plan,rows.map(r=>r.id)),next=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(out.bytes),after=inspectNativeProfile(next);
  const chosen=new Map(rows.map(r=>[r.findNode,r.replaceName]));
  need(after.ok&&after.geometryOk&&same(before.frames,after.frames)&&same(before.seeds,after.seeds)&&same(before.units,after.units)&&same(before.owners.filter(r=>r.family!=='NODENAME'),after.owners.filter(r=>r.family!=='NODENAME')),'Name postimage changed non-name geometry or owner');
  const strip=e=>{const {fromName,toName,pointers,...rest}=e;return {...rest,pointers:pointers.map((v,i)=>i===11?0:v)}};
  need(same(before.elements.map(strip),after.elements.map(strip))&&before.counts.every((v,i)=>i===3||after.counts[i]===v),'Name postimage changed non-name member or native CONTROL');
  for(let i=0;i<before.elements.length;i++){const x=before.elements[i],y=after.elements[i];need(y.fromName===(chosen.get(x.from)??x.fromName)&&y.toName===(chosen.get(x.to)??x.toName),'Name postimage changed unselected node or lost selected name');}
  // The source writer is byte-preserving outside its declared native name
  // records, name pointer fields and NODENAME count, independently sanity
  // check each unaffected section and exact selected name occurrences.
  const p=parseSections(output),q=parseSections(next);for(const [k,v] of p.sections)if(!['ELEMENTS','CONTROL','NODENAME'].includes(k))need(same(v,q.sections.get(k)),'Unrelated native section changed: '+k);
  // Reconcile the actual byte stream as well as parsed invariants. Name
  // insertion happens only at the NODENAME end (or before BEND if absent).
  // Exact reverse witness removes those inserted lines and restores only
  // proven CONTROL/name-pointer/name-field lines.
  const aligned=q.lines.slice(),added=aligned.length-p.lines.length;
  need(added>=0,'Unexpected native name line removal');
  let insertion=0,inserted=[];
  if(added){
   const at=p.headers.get('NODENAME');
   insertion=at==null?p.headers.get('BEND'):[...p.headers.values()].find(n=>n>at)??(p.lines.at(-1)===''?p.lines.length-1:p.lines.length);
   need(Number.isInteger(insertion)&&insertion>=0,'Native name insertion anchor missing');
   inserted=aligned.splice(insertion,added);
   need(inserted.join(q.eol).length+q.eol.length===out.insertedBytes,'Native name insertion length mismatch');
  }
  const changedLines=[],cAt=p.headers.get('CONTROL')+1,eAt=p.headers.get('ELEMENTS')+1,nAt=p.headers.get('NODENAME');
  const owners=new Map(before.owners.filter(x=>x.family==='NODENAME').map(o=>[o.pointer,o]));
  for(let i=0;i<p.lines.length;i++){
   const old=p.lines[i],fresh=aligned[i];if(old===fresh)continue;
   let expected=old;
   if(i===cAt)expected=old.slice(0,41)+String(after.counts[3]).padStart(13,' ')+old.slice(54);
   else if(i>=eAt&&i<eAt+before.elements.length*15&&(i-eAt)%15===13){
    const e=after.elements[Math.floor((i-eAt)/15)];expected=old.slice(0,67)+String(e.pointers[11]).padStart(13,' ')+old.slice(80);
   }else if(nAt!=null&&i>nAt&&i<=nAt+before.counts[3]){
    const o=owners.get(i-nAt);need(o,'Name record missing exact owner');
    if(chosen.has(o.from))expected=expected.slice(0,2)+chosen.get(o.from).padEnd(26,' ')+expected.slice(28);
    if(chosen.has(o.to))expected=expected.slice(0,28)+chosen.get(o.to).padEnd(25,' ')+expected.slice(53);
   }else throw Error('Unrelated native line changed during name export');
   need(expected===fresh,'Name fixed-field byte authority mismatch');
   changedLines.push({line:i+1,oldLine:old,newLine:fresh});
   aligned[i]=old;
  }
  need(aligned.join(p.eol)===output,'Name inverse not byte-exact');
  nameUndo={insertionLine:added?insertion+1:null,insertedLines:inserted,changedLines};
  output=next;nameChanges=out.audit;nameFields=out.patchedFields;
 }
 // Actually execute the reverse of all three stages; the target original
 // is not merely claimed to be preserved by its preimage hash.
 let restored=output;
 if(nameUndo){const p=parseSections(restored);if(nameUndo.insertedLines.length){const removed=p.lines.splice(nameUndo.insertionLine-1,nameUndo.insertedLines.length);need(same(removed,nameUndo.insertedLines),'Name undo insertion witness mismatch');}for(const e of nameUndo.changedLines){need(p.lines[e.line-1]===e.newLine,'Name undo line mismatch');p.lines[e.line-1]=e.oldLine;}restored=p.lines.join(p.eol);}
 if(memberChanges.length){const p=parseSections(restored);for(const e of memberChanges){const row=p.lines[e.row-1];need(row.slice(e.start,e.end)===e.newToken,'Member undo token mismatch');p.lines[e.row-1]=row.slice(0,e.start)+e.oldToken+row.slice(e.end);}restored=p.lines.join(p.eol);}
 for(const e of [...frictionChanges,...restraintLawChanges]){need(restored.slice(e.byteOffset,e.byteOffset+13)===e.newToken,'Friction undo token mismatch');restored=restored.slice(0,e.byteOffset)+e.oldToken+restored.slice(e.byteOffset+13);}
 need(restored===original,'Combined review copy inverse not byte-exact');
 const receipt={schema:'cii-reviewed-transfer-copy-v1',status:'REVIEW_COPY_ONLY',write_authority:'NEW_COPY_ONLY_NOT_ENGINEERING_RELEASE',sourceSha:preview.fromSha,targetSha:preview.toSha,previewSha,mappingReceiptSha:preview.mappingReceiptSha,previewIssueId:preview.previewIssueId,direction:preview.direction,nameChanges,nameFields,memberChanges,frictionChanges,restraintLawChanges,nameUndo,selectedLedgerRows:selectedRows,remainingLedgerRows:preview.rows.length-selected.length-selectedPairs.length,postSha256:await shaText(output),undoSha256:await shaText(restored),originalSha256:await shaText(original),originalUnchanged:true,output_text:output};
 return {...receipt,receiptSha256:await shaText(JSON.stringify(receipt))};
}

// Private byte postimage construction; reachable only via a live authority
// issuance and its exact regenerated receipt. This never grants engineering authority.
async function buildFrictionPostimage(a,b,preview,{previewSha,selectedPairs,commonGlobalAxesReviewed,acknowledged}={}){
 need(preview?.receiptSha256===previewSha&&preview?.write_authority==='NONE','Exact current reviewed preview required');
 need(commonGlobalAxesReviewed===true&&acknowledged===true,'Explicit physical mapping and common global +Y direction review required');
 need(Array.isArray(selectedPairs)&&selectedPairs.length>0&&selectedPairs.length<=60000,'Select at least one explicitly reviewed restraint pair');
 const forward=preview.direction==='A_TO_B',source=forward?a:b,target=forward?b:a;
 need(await shaText(source)===preview.fromSha&&await shaText(target)===preview.toSha,'Stale source/target revision');
 const S=inspectNativeProfile(source),T=inspectNativeProfile(target);
 const scope=frictionNativeScope(S,T,source,target);need(scope.eligible,scope.reason);
 const section=parseSections(target);
 const sourceIdentity=nativeIdentityIndex(S,parseSections(source)),targetIdentity=nativeIdentityIndex(T,section);
 const si=restraintIndex(S),ti=restraintIndex(T),candidates=new Map(restraintLawCandidates(preview).map(x=>[key(x.sourceNode,x.targetNode),x]));
 const usedSource=new Set(),usedTarget=new Set(),changes=[],offsets=new Map();let cursor=0;
 const header=section.headers.get('RESTRANT');need(Number.isInteger(header),'Missing restraint section');
 for(let line=0;line<section.lines.length;line++){offsets.set(line,cursor);cursor+=section.lines[line].length+section.eol.length;}
 for(const p of selectedPairs){
  need(typeof p?.sourceNode==='string'&&typeof p?.targetNode==='string'&&p.confirmed===true&&!usedSource.has(p.sourceNode)&&!usedTarget.has(p.targetNode),'Duplicate or unreviewed selection');
  const c=candidates.get(key(p.sourceNode,p.targetNode));need(c,'Selection outside qualified existing restraint scope (native profile, signed-axis or mapping HOLD)');
  need(!mappedIdentityHold(sourceIdentity,targetIdentity,{node:p.sourceNode},{node:p.targetNode}),mappedIdentityReason(sourceIdentity,targetIdentity,{node:p.sourceNode},{node:p.targetNode}));
  const fields=p.fields??['friction'];need(Array.isArray(fields)&&same(fields,c.fields.map(f=>f.property)),'Explicit reviewed restraint law fields must exactly match the current candidate');
  const sourceSlots=si.get(c.sourceNode)??[],targetSlots=ti.get(c.targetNode)??[],coexistence=restraintNodeCoexistenceAdmission(si,ti,c.sourceNode,c.targetNode);need(!coexistence,coexistence);
  const s=sourceSlots.filter(x=>x.type===14),t=targetSlots.filter(x=>x.type===14);
  need(s.length===1&&t.length===1,'Ambiguous restraint slot');const x=s[0],y=t[0];
  const admission=restraintLawAdmission(x,y,fields);need(!admission,admission);need(fields.every(f=>f==='friction')||scope.lawUnits,'Gap/stiffness requires a qualified SI(mm) native units record');
  need(y.pointer===c.pointer&&y.slot===c.slot&&['stiffness','gap','friction'].every(f=>fields.includes(f)===(x[f]!==y[f])),'Native slot no longer matches exact reviewed law evidence');
  const line=header+1+(y.pointer-1)*24+(y.slot-1)*4,before=section.lines[line];need(before===y.rawRows[0],'Native fixed-field witness mismatch');
  for(const f of c.fields){
   const start=2+13*f.index;
   need(x[f.property]===f.to&&y[f.property]===f.from&&before.slice(start,start+13)===y.rawFields[f.index]&&x.rawFields[f.index].length===13,'Native fixed-field witness mismatch');
   changes.push({sourceNode:c.sourceNode,targetNode:c.targetNode,pointer:y.pointer,slot:y.slot,line:line+1,byteOffset:offsets.get(line)+start,oldToken:y.rawFields[f.index],newToken:x.rawFields[f.index],from:f.from,to:f.to,...(f.property==='friction'?{}:{property:f.property}),});
  }
  usedSource.add(c.sourceNode);usedTarget.add(c.targetNode);
 }
 changes.sort((x,y)=>x.byteOffset-y.byteOffset);
 let output='',pos=0;for(const x of changes){need(x.byteOffset>=pos&&target.slice(x.byteOffset,x.byteOffset+13)===x.oldToken,'Overlapping/stale edit');output+=target.slice(pos,x.byteOffset)+x.newToken;pos=x.byteOffset+13;}output+=target.slice(pos);
 const Q=inspectNativeProfile(output);need(Q.ok&&Q.geometryOk&&same(Q.counts,T.counts)&&same(Q.elements,T.elements)&&same(Q.nodes,T.nodes)&&same(Q.frames,T.frames)&&same(Q.seeds,T.seeds)&&same(Q.units,T.units),'Postimage structural invariant failed');
 const qi=restraintIndex(Q),bySlot=new Map();for(const x of changes){const k=key(x.pointer,x.slot);if(!bySlot.has(k))bySlot.set(k,[]);bySlot.get(k).push(x);}let matched=0;
 need(qi.size===ti.size,'Restraint inventory changed');
 for(const [node,records] of ti){const after=qi.get(node);need(after?.length===records.length,'Restraint count/identity changed');
  for(let i=0;i<records.length;i++){const r=records[i],q=after[i],c=bySlot.get(key(r.pointer,r.slot));if(!c){need(same(r,q),'Unrelated restraint changed');continue;}
   const intended=structuredClone(r);for(const edit of c){const f=edit.property??'friction',index={stiffness:2,gap:3,friction:4}[f],j=2+13*index;intended[f]=edit.to;intended.rawFields[index]=edit.newToken;intended.rawRows[0]=intended.rawRows[0].slice(0,j)+edit.newToken+intended.rawRows[0].slice(j+13);matched++;}
   need(same(intended,q),'Restored restraint slot differs from exact intended postimage');
  }
 }
 need(matched===changes.length,'Missing native postimage witness');
 let restored='',prev=0;for(const x of changes){restored+=output.slice(prev,x.byteOffset)+x.oldToken;prev=x.byteOffset+13;}restored+=output.slice(prev);need(restored===target,'Undo not byte-exact');
 const receipt={schema:'cii-friction-transfer-review-copy-v1',status:'REVIEW_COPY_ONLY',write_authority:'NEW_COPY_ONLY_NOT_ENGINEERING_RELEASE',sourceSha:preview.fromSha,targetSha:preview.toSha,previewSha,mappingReceiptSha:preview.mappingReceiptSha,previewIssueId:preview.previewIssueId,direction:preview.direction,changes,suppressed:restraintLawCandidates(preview).length-selectedPairs.length,postSha256:await shaText(output),undoSha256:await shaText(restored),originalUnchanged:true,output_text:output};
 return {...receipt,receiptSha256:await shaText(JSON.stringify(receipt))};
}

// Separate opt-in engineering review authority. Existing writers and their
// frozen admission predicates are unchanged. Candidate IDs are rebuilt from
// native bytes inside the same worker-issued preview transaction.
const ovId=(...v)=>JSON.stringify(v);
const copyToken=(s,i,t)=>s.slice(0,2+13*i)+t+s.slice(15+13*i);
// Preserve established ordinary decimal output; otherwise use an exact
// source spelling or shortest scientific decimal with the same decimal key.
const ovToken=(n,witness=String(n))=>{
 const key=decimalKey(witness);
 for(const form of [String(n),String(witness).trim(),n.toExponential().replace('e+','E').replace('e','E')]){
  const t=form.padStart(13,' ');
  if(t.length===13&&rawNumeric(t)===n&&decimalKey(t)===key&&!sentinel(n))return t;
 }
 throw Error('Value not exactly representable in a native 13-character field');
};
// Exact decimal section authority, independently resolved in native row
// order. An invalid origin or near-sentinel is propagated, never rounded
// into a new valid origin. These fields have already verified mm units.
function ovSectionIndex(model,parsed){
 const rows=parsed.sections.get('ELEMENTS')??[],carry=[null,null,null];
 return model.elements.map(e=>[5,6,8].map((idx,j)=>{
  const row=rows[e.index*15+Math.floor(idx/6)],start=2+13*(idx%6),raw=row?.slice(start,start+13)??'',n=rawNumeric(raw);
  if(sentinel(e.rawFields[idx])){
   if(raw.length!==13||decimalKey(raw)!==decimalKey('-1.0101'))carry[j]=null;
  }else carry[j]=raw.length===13&&Number.isFinite(n)&&n===e.rawFields[idx]?{raw,n,origin:e.index}:null;
  return carry[j];
 }));
}
function ovDecimalCompare(a,b,mult=1){
 const coeff=t=>{const [c,p]=decimalKey(t).split('e');return [BigInt(c),Number(p??0)]};
 const [x,p]=coeff(a),[y,q]=coeff(b),m=Math.min(p,q);
 // Native fixed-width tokens that pass rawNumeric are normal finite doubles.
 const l=BigInt(mult)*x*10n**BigInt(p-m),r=y*10n**BigInt(q-m);
 return l<r?-1:l>r?1:0;
}
function ovWallDomain(fields,raw){
 if(!fields?.every(Boolean)||!Number.isFinite(rawNumeric(raw)))return false;
 const [od,,cor]=fields;
 return ovDecimalCompare(raw,'0')>0&&ovDecimalCompare(cor.raw,'0')>=0&&ovDecimalCompare(cor.raw,raw)<0&&ovDecimalCompare(raw,od.raw,2)<0;
}
const ovSectionValid=(e,f)=>!!e&&f?.every(Boolean)&&f[0].n===e.od&&f[1].n===e.wall&&f[2].n===e.engineeringProperties.corrosion_allowance.value&&ovWallDomain(f,f[1].raw);
const ovScope=(s,t,a,b)=>s.profile===t.profile&&['V11','V14'].includes(s.profile)&&same(s.units,t.units)&&s.izup===t.izup&&asciiUniform(a)&&asciiUniform(b);
const ovNativeNumber=(t,n)=>exactNativeRestraintToken(t,n);
const ovEmptyText=t=>typeof t==='string'&&/^ {7} *0 *$/.test(t);
const ovLaw=r=>r&&r.physical&&r.incidentOwner&&r.ownerElements.length===1&&r.cnode===null&&r.rawRows.length===4&&r.rawRows[0].slice(0,2).trim()===''&&r.rawRows[0].slice(80).trim()===''&&r.rawRows[1].slice(0,2).trim()===''&&r.rawRows[1].slice(41).trim()===''&&r.rawRows.slice(2).every(ovEmptyText)&&r.rawFields.every((x,i)=>ovNativeNumber(x,[Number(r.node),r.type,r.stiffness,r.gap,r.friction,0][i]))&&r.cos.every((v,i)=>ovNativeNumber(r.rawRows[1].slice(2+13*i,15+13*i),v))&&r.stiffness>=0&&r.gap>=0&&r.friction>=0&&(r.type===14&&same(r.cos,[0,1,0])||r.type===8&&r.friction===0&&[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]].some(v=>same(v,r.cos)));
const ovSlotKey=r=>ovId(r.type,r.cos);
const ovTerms=r=>[r.stiffness,r.gap,r.friction];
const ovLawText=r=>r?'Type '+r.type+' ('+r.cos.join(',')+') · k '+r.stiffness+' · gap '+r.gap+' · μ '+r.friction:'—';
const ovValidBlock=(rows)=>rows.length===24;
// The only approved exact inactive templates are the byte patterns observed
// in the sealed native V11/V14 fixtures. A zero primary node is not evidence
// that the other numeric/text fields or direction rows are blank.
const ovTemplates={
 V11:[
 ['       0.000000     0.000000 1.751270E+12     0.000000     0.000000     0.000000','       0.000000     0.000000     0.000000',('           0'+' '.repeat(101)),('           0'+' '.repeat(101))],
 ['       0.000000     0.000000     0.000000     0.000000     0.000000     0.000000','       0.000000     0.000000     0.000000','           0 ','           0 ']
 ],
 V14:[['   0.000000E+00 0.000000E+00 0.000000E+00 0.000000E+00 0.000000E+00 0.000000E+00','   0.000000E+00 0.000000E+00 0.000000E+00','           0 ','           0 ']]
};
const ovSlotInactive=(rows,profile)=>rows?.length===4&&ovTemplates[profile]?.some(t=>t.every((r,i)=>r===rows[i]))===true;
const ovSlots=rows=>Array.from({length:6},(_,i)=>rows.slice(i*4,i*4+4));
const ovPrimary=rows=>rawNumeric(rows[0]?.slice(2,15)??'');
const ovOpaque=(rows,profile)=>!ovSlotInactive(rows,profile)&&!(Number.isSafeInteger(ovPrimary(rows))&&ovPrimary(rows)>0);
function ovBlockIndex(model,aux){
 const blocks=Array.from({length:model.counts[9]},(_,i)=>({old:i+1,rows:aux.slice(i*24,i*24+24),owners:[]}));
 for(const o of model.owners)if(o.family==='RESTRANT')blocks[o.pointer-1]?.owners.push(o.element);
 const byOwner=new Map(),byPointer=new Map();
 for(const x of blocks){byPointer.set(x.old,x);for(const e of x.owners)byOwner.set(e,x)}
 return {blocks,byOwner,byPointer};
}
function ovAdditionSite(incident,byOwner,dst,profile){
 const local=[...new Set(incident.map(e=>byOwner.get(e)).filter(Boolean))];
 const unique=local.filter(x=>x.owners.length===1&&ovValidBlock(x.rows));
 const active=unique.filter(x=>ovSlots(x.rows).some(r=>ovPrimary(r)===Number(dst)));
 const empty=unique.filter(x=>ovSlots(x.rows).every(r=>ovSlotInactive(r,profile)));
 // Prefer existing owner, then unique exact-empty block; never rebind an
 // ambiguous existing owner (including another endpoint on the incident IEL).
 if(active.length>1)return null;
 for(const candidates of [active,empty]){
  if(candidates.length>1)return null;
  if(candidates.length!==1)continue;
  const block=candidates[0],slot=ovSlots(block.rows).findIndex(r=>ovSlotInactive(r,profile));
  if(slot>=0)return {block,at:slot*4};
 }
 if(local.some(x=>x.owners.length!==1))return null;
 // New block only on a previously unowned IEL; stable native row ordering.
 const owner=incident.find(i=>!byOwner.has(i));
 return owner===undefined?null:{owner};
}
function ovFullFrame(mapping,pair,a,b){
 const y=frictionAxisReview(mapping,pair,a,b);if(!y.eligible)return false;
 const identity=r=>!r||Array.isArray(r.rotation)&&r.rotation.length===3&&r.rotation.every((v,i)=>Array.isArray(v)&&v.length===3&&v.every((x,j)=>Number.isFinite(x)&&Math.abs(x-(i===j?1:0))<=Math.sin(0.01*Math.PI/180)));
 const applies=r=>r?.sourceComponent===a.component&&r?.targetComponent===b.component;
 const ra=r=>(r?.registrations??(r?[r]:[])).filter(applies).every(identity);
 if(mapping.method==='C')return identity(mapping.transform);
 if(mapping.method==='A')return ra(mapping.registration);
 return ra(mapping.frictionRegistrationEvidence?.A)&&identity(mapping.frictionRegistrationEvidence?.C?.transform);
}
function engineeringOverrideCandidates(rows,source,target,a,b,mapping,forward,pairs,restraints,sourceIdentity,targetIdentity){
 if(!rows.some(r=>r.property==='wall_thickness'||r.property==='nodeAttachments'||r.property==='nodeRestraints')||!ovScope(source,target,a,b))return [];
 const result=[],seen=new Set(),sNodes=new Map(source.nodes.map(n=>[n.id,n])),tNodes=new Map(target.nodes.map(n=>[n.id,n]));
 const pairBy=new Map(pairs.map(p=>[forward?p.nodeA:p.nodeB,p]));
 const sIx=forward?restraints?.a:restraints?.b,tIx=forward?restraints?.b:restraints?.a;
 const sourceText=forward?a:b,targetText=forward?b:a;
 const sp=parseSections(sourceText),tp=parseSections(targetText),sourceAux=sIx?(sp.sections.get('RESTRANT')??[]):[],targetAux=tIx?(tp.sections.get('RESTRANT')??[]):[];
 const sourceSections=ovSectionIndex(source,sp),targetSections=ovSectionIndex(target,tp),targetBlocks=tIx?ovBlockIndex(target,targetAux):null;
 const canBlank=aux=>{for(let i=0;i+3<aux.length;i+=4)if(ovSlotInactive(aux.slice(i,i+4),target.profile))return true;return false};
 const blankAvailable=canBlank(targetAux)||canBlank(sourceAux);
 for(let i=0;i<rows.length;i++){
  const r=rows[i];
  if(mappedIdentityHold(sourceIdentity,targetIdentity,r.source,r.target)){const reason=mappedIdentityReason(sourceIdentity,targetIdentity,r.source,r.target);r.warnings.push((reason.includes('COORDS')||reason.includes('ELEMENTS'))?'Override HOLD: '+reason:'Override HOLD: exact native decimal endpoint or coordinate identity unavailable.');continue;}
  if(r.property==='wall_thickness'){
   const x=source.elements[r.source.element],y=target.elements[r.target.element],v=r.proposed.value,w=r.before.value;
   const xf=sourceSections[x?.index],yf=targetSections[y?.index];
   if(!ovSectionValid(x,xf)||!ovSectionValid(y,yf)||!['VALUE','CARRY_FORWARD'].includes(r.before.status)||!['VALUE','CARRY_FORWARD'].includes(r.proposed.status)||!ovWallDomain(yf,xf[1].raw)||x.pointers[12]||y.pointers[12]){r.warnings.push('Override HOLD: exact native OD/wall/corrosion or reducer authority unavailable. Retain original.');continue;}
   const sw=r.proposed.fieldWitness?.carryForward?.origin??r.proposed.fieldWitness;
   if(!sw||rawNumeric(sw.raw)!==v)continue;
   try{ovToken(v,xf[1].raw);}catch{r.warnings.push('Override HOLD: native wall token not exactly representable.');continue;}
   result.push({id:ovId('wall',r.target.element),row:i,kind:'wall',source:r.source,target:r.target,before:w,proposed:v,actions:v===w?['custom']:['source','custom'],confidence:!protectedOwner(x)&&!protectedOwner(y)&&x.od===y.od&&Number.isSafeInteger(x.resolvedProperties.materialId)&&x.resolvedProperties.materialId>0&&x.resolvedProperties.materialId===y.resolvedProperties.materialId&&Math.abs(Math.hypot(...x.delta)-Math.hypot(...y.delta))<=1&&r.before.status==='VALUE'&&r.proposed.status==='VALUE'&&!(target.elements[y.index+1]&&sentinel(target.elements[y.index+1].rawFields[6]))?'HIGH':'REVIEW',warning:'Section change; fitting/catalogue and stress validation not performed'});
  } else if(['nodeAttachments','nodeRestraints'].includes(r.property)&&sIx&&tIx&&source.izup===0){
   const src=r.source.node,dst=r.target.node,p=pairBy.get(src),sn=sNodes.get(src),tn=tNodes.get(dst);
   if(seen.has(dst)||!p||!sn||!tn||!ovFullFrame(mapping,p,forward?sn:tn,forward?tn:sn))continue;
   seen.add(dst);
   const ss=sIx.get(src)??[],tt=tIx.get(dst)??[];
   if(incomingRestraintReferences(sIx,src).length||incomingRestraintReferences(tIx,dst).length){r.warnings.push('Override HOLD: incoming or unresolved opaque CNODE association requires separate coupling review.');continue;}
   if([...ss,...tt].some(x=>!ovLaw(x))||new Set(ss.map(ovSlotKey)).size!==ss.length||new Set(tt.map(ovSlotKey)).size!==tt.length||ss.filter(x=>x.type===14).length>1||tt.filter(x=>x.type===14).length>1||ss.filter(x=>x.type===8).length>1||tt.filter(x=>x.type===8).length>1)continue;
   // Only the observed SI(mm) factor records are admitted for raw restraint laws. Dialect V11 is checked against the same exact unit factor evidence.
   const lawScope=frictionNativeScope({...source,profile:'V14'},{...target,profile:'V14'},sourceText,targetText);
   const v11LawUnits=source.profile==='V11'&&same(source.units.slice(0,4).map(x=>x.trim()),[
    '25.4000      4.44822     0.453592     0.112985     0.112985      6.89476',
    '0.555556     -17.7778      6.89476      6.89476 2.768000E-02 2.768000E-02',
    '2.768000E-02      1.75127     0.112985      1.75127      1.00000      6.89476',
    '2.540000E-02      25.4000      25.4000      25.4000'])&&source.units[4]?.trim()==='SI (mm)'&&source.units[19]?.trim()==='N./cm.'&&source.engineeringUnits.length.verified;
   if(!lawScope.eligible||!(lawScope.lawUnits||v11LawUnits))continue;
   for(const s of ss){
    const old=tt.find(t=>ovSlotKey(t)===ovSlotKey(s));
    if(old&&same(ovTerms(old),ovTerms(s)))continue;
    // No conflicting signed guide/rest duplicate; no rigid-to-finite implicit swap.
    if(!old&&tt.some(t=>t.type===s.type))continue;
    if(old&&restraintStiffnessTransitionHold(s,old)){r.warnings.push('Override HOLD: zero/rigid/default stiffness transition requires separate law authority.');continue;}
    if(!old&&(!tp.headers.has('RESTRANT')||!blankAvailable||!ovAdditionSite(tn.incident,targetBlocks.byOwner,dst,target.profile))){r.warnings.push('Override HOLD: no unambiguous incident restraint owner or exact blank slot capacity.');continue;}
    const action=old?'replace':'add';
    result.push({id:ovId('slot',dst,s.pointer,s.slot,action),row:i,kind:'restraint',source:r.source,target:r.target,sourceSlot:s,targetSlot:old??null,before:ovLawText(old),proposed:ovLawText(s),actions:[action],confidence:'REVIEW',warning:'Explicit restraint '+action+'; common signed axes and engineering effect require review'});
   }
   for(const t of tt.filter(t=>!ss.some(s=>ovSlotKey(s)===ovSlotKey(t)))){
    const block=targetBlocks.byPointer.get(t.pointer);
    if(!blankAvailable||!block||block.owners.length!==1||ovSlots(block.rows).some(r=>ovOpaque(r,target.profile))){r.warnings.push('Override HOLD: deletion could affect unselected opaque native slot or ambiguous ownership.');continue;}
    result.push({id:ovId('slot',dst,t.pointer,t.slot,'delete'),row:i,kind:'restraint',source:r.source,target:r.target,targetSlot:t,before:ovLawText(t),proposed:'Remove selected slot',actions:['delete'],confidence:'REVIEW',warning:'Explicit deletion only; never selected by bulk approval'});}
  }
 }
 return result;
}
// This postimage builder is private to the authenticated worker. All request
// IDs are checked against the exact current rebuilt receipt, not caller records.
async function buildEngineeringOverrideCopy(a,b,preview,request){
 const {previewSha,overrideSelections,overrideAcknowledged,commonGlobalAxesReviewed}=request;
 need(previewSha===preview.receiptSha256&&overrideAcknowledged===true,'Explicit current engineering override approval required');
 need(!(request.selectedRows?.length||request.selectedPairs?.length),'Engineering override review is a separate explicit transaction; do not combine legacy selections');
 need(Array.isArray(overrideSelections)&&overrideSelections.length>0&&overrideSelections.length<=60000,'Select explicit engineering overrides');
 const original=preview.direction==='A_TO_B'?b:a,source=preview.direction==='A_TO_B'?a:b;
 need(await shaText(original)===preview.toSha&&await shaText(source)===preview.fromSha,'Stale override revisions');
 const T=inspectNativeProfile(original),S=inspectNativeProfile(source),p=parseSections(original),sp=parseSections(source);
 need(ovScope(S,T,source,original)&&S.geometryOk&&T.geometryOk,'Engineering override native profile or unit custody HOLD');
 const sourceSections=ovSectionIndex(S,sp),targetSections=ovSectionIndex(T,p),sourceIdentity=nativeIdentityIndex(S,sp),targetIdentity=nativeIdentityIndex(T,p);
 const si=overrideSelections.some(v=>v?.action!=='source'&&v?.action!=='custom')?restraintIndex(S):null,ti=si?restraintIndex(T):null;
 const lookup=new Map((preview.engineeringOverrides??[]).map(c=>[c.id,c])),unique=new Set(),edits=[],slots=[],walls=new Map();
 for(const v of overrideSelections){
  const c=lookup.get(v?.id);need(c&&!unique.has(v.id)&&c.actions.includes(v.action),'Unqualified or duplicate engineering override selection');unique.add(v.id);
  need(!mappedIdentityHold(sourceIdentity,targetIdentity,c.source,c.target),mappedIdentityReason(sourceIdentity,targetIdentity,c.source,c.target));
  if(c.kind==='wall'){
   need(!walls.has(c.target.element),'Duplicate target wall selection');
   const n=v.action==='source'?c.proposed:Number(v.value);
   need(v.action==='source'||typeof v.value==='string'&&v.value.trim()!==''&&rawNumeric(v.value)===n,'Custom wall must be an exact finite native decimal');
   const e=T.elements[c.target.element],x=S.elements[c.source.element],xf=sourceSections[x.index],yf=targetSections[e.index],token=v.action==='source'?xf?.[1]?.raw:v.value;
   need(ovSectionValid(x,xf)&&ovSectionValid(e,yf)&&ovWallDomain(yf,token)&&rawNumeric(token)===n,'Exact OD/wall/corrosion authority HOLD: wall must exceed corrosion allowance and be less than half of OD');
   walls.set(e.index,{value:n,token:ovToken(n,token),id:c.id,action:v.action,original:e.wall});
  }else{need(commonGlobalAxesReviewed===true,'Explicit common signed global axes approval required');need(!incomingRestraintReferences(si,c.source.node).length&&!incomingRestraintReferences(ti,c.target.node).length,'Incoming or unresolved opaque CNODE association HOLD');slots.push({c,action:v.action});}
 }
 // Preserve every unselected effective wall value. Materialize a downstream
 // inherited token only when needed to restore the original effective value.
 let carried=null;const expectedWall=T.elements.map(e=>walls.get(e.index)?.value??e.wall),eAt=p.headers.get('ELEMENTS')+1;
 if(walls.size)for(const e of T.elements){
  const row=eAt+15*e.index+1,old=p.lines[row],raw=old.slice(2,15),desired=expectedWall[e.index],selected=walls.get(e.index),oldRaw=rawNumeric(raw);
  let token=raw;
  if(selected)token=selected.token;
  else if(sentinel(oldRaw)&&carried!==desired){need(targetSections[e.index]?.[1]?.n===desired&&Number.isFinite(desired)&&desired>0,'Unresolved inherited wall dependency');token=ovToken(desired,targetSections[e.index][1].raw);}
  if(token!==raw){p.lines[row]=copyToken(old,0,token);edits.push({kind:selected?'wall':'preserve-inherited-wall',element:e.index,before:e.wall,after:desired,line:row+1,oldLine:old,newLine:p.lines[row]});}
  carried=sentinel(rawNumeric(token))?carried:rawNumeric(token);
 }
 const aux=p.sections.get('RESTRANT')??[],sAux=sp.sections.get('RESTRANT')??[];
 const {blocks,byOwner:blockByOwner,byPointer:byOld}=ovBlockIndex(T,aux);
 const expectedSlots=new Map();
 if(ti)for(const [node,arr] of ti)expectedSlots.set(node,arr.map(r=>({rows:r.rawRows,owner:r.ownerElements.map(o=>o.element)})));
 let blank=null;for(const list of [aux,sAux])for(let i=0;i+3<list.length&&!blank;i+=4)if(ovSlotInactive(list.slice(i,i+4),T.profile))blank=list.slice(i,i+4);
 const nodeMap=new Map(T.nodes.map(n=>[n.id,n])),slotChanges=[];
 const touchedSlots=new Set(),touchedBlocks=new Set(),originalBlocks=new Map(blocks.map(x=>[x,x.rows.slice()]));
 for(const {c,action} of slots){
  const dst=c.target.node,old=c.targetSlot,s=c.sourceSlot,arr=expectedSlots.get(dst)??[];
  const owner=old?old.ownerElements[0].element:null;
  let block,at,newRows;
  if(old){
   const k=ovId(old.pointer,old.slot);need(!touchedSlots.has(k),'Conflicting selected restraint operation');touchedSlots.add(k);
   block=byOld.get(old.pointer);at=(old.slot-1)*4;need(block?.owners.length===1&&same(block.rows.slice(at,at+4),old.rawRows),'Stale target restraint slot');
   if(action==='delete'){need(blank&&!ovSlots(block.rows).some(r=>ovOpaque(r,T.profile)),'Unselected opaque inactive native slot; deletion HOLD');newRows=blank.slice();}
  }
  if(action!=='delete'){
   need(ovLaw(s)&&(!old||!restraintStiffnessTransitionHold(s,old)),'Unsupported source restraint law or zero/rigid/default stiffness transition');
   newRows=s.rawRows.slice();newRows[0]=copyToken(newRows[0],0,ovToken(Number(dst)));
   if(action==='add'){
    need(blank,'No exact inactive slot template');
    // Prefer a reviewed existing target-owned block and an actual inactive
    // slot; otherwise allocate a fresh block on an unoccupied incident IEL.
    const site=ovAdditionSite(nodeMap.get(dst).incident,blockByOwner,dst,T.profile);
    need(site,'No unambiguous incident IEL owner or exact inactive slot for restraint addition');
    if(site.block){block=site.block;at=site.at;}
    else {block={old:null,rows:Array.from({length:6},()=>blank.slice()).flat(),owners:[site.owner]};blocks.push(block);blockByOwner.set(site.owner,block);at=0;}
   }
  }
  need(block&&ovValidBlock(block.rows)&&newRows.length===4,'Invalid target restraint block');
  const prior=block.rows.slice(at,at+4);touchedBlocks.add(block);block.rows.splice(at,4,...newRows);
  if(old){const j=arr.findIndex(v=>same(v.rows,old.rawRows)&&same(v.owner,[owner]));need(j!==-1,'Target restraint ownership changed');arr.splice(j,1);}
  if(action!=='delete')arr.push({rows:newRows,owner:block.owners.slice()});
  expectedSlots.set(dst,arr);
  slotChanges.push({id:c.id,action,node:dst,ownerElement:block.owners[0],oldPointer:block.old,slot:at/4+1,oldRows:prior,newRows});
 }
 let restraintUndo=null,expectedRestraintOwners=null;
 if(slots.length){
  // Compact completely emptied blocks. Other native active slots and
  // reference identities remain byte-for-byte; remap IEL ordinals only.
  const kept=blocks.filter(x=>!touchedBlocks.has(x)||!ovSlots(x.rows).every(r=>ovSlotInactive(r,T.profile)));
  // Compare every unselected four-row record, including node-zero opaque
  // data, to original bytes before ordinal remapping. Only known empty
  // templates may disappear during compaction.
  const keptSet=new Set(kept),changedSlots=new Set(slotChanges.filter(c=>c.oldPointer!==null).map(c=>ovId(c.oldPointer,c.slot)));
  for(const [block,originalRows] of originalBlocks){
   for(let j=0;j<6;j++){
    if(changedSlots.has(ovId(block.old,j+1)))continue;
    const prior=originalRows.slice(j*4,j*4+4);
    need(same(prior,block.rows.slice(j*4,j*4+4)),'Unselected native slot bytes changed');
    need(keptSet.has(block)||ovSlotInactive(prior,T.profile),'Unselected opaque native slot discarded');
   }
  }
  const ownerToPointer=new Map();kept.forEach((x,i)=>x.owners.forEach(e=>{need(!ownerToPointer.has(e),'Ambiguous restraint owner');ownerToPointer.set(e,i+1)}));
  expectedRestraintOwners=[...ownerToPointer].sort((a,b)=>a[0]-b[0]);
  const ctl=p.headers.get('CONTROL')+2,oldCtl=p.lines[ctl],newCtl=copyToken(oldCtl,3,String(kept.length).padStart(13,' '));p.lines[ctl]=newCtl;
  const pointerEdits=[];
  for(const e of T.elements){
   const old=e.pointers[3],fresh=ownerToPointer.get(e.index)??0;if(old===fresh)continue;
   const rows=[9,12].map(i=>eAt+15*e.index+i),fits=rows.filter(i=>{try{return /^[\s\d]+$/.test(p.lines[i])&&Array.from({length:6},(_,k)=>Number(p.lines[i].slice(2+k*13,15+k*13))).every((x,k)=>x===e.pointers[k])}catch{return false}});
   need(fits.length===1,'Ambiguous exact IEL pointer row');const line=fits[0],oldLine=p.lines[line],newLine=copyToken(oldLine,3,String(fresh).padStart(13,' '));p.lines[line]=newLine;pointerEdits.push({line:line+1,element:e.index,oldPointer:old,newPointer:fresh,oldLine,newLine});
  }
  const header=p.headers.get('RESTRANT');need(Number.isInteger(header),'No native restraint section available for insertion');
  const oldRows=p.lines.slice(header+1,header+1+aux.length),newRows=kept.flatMap(x=>x.rows);
  need(same(oldRows,aux),'Native restraint block boundary mismatch');p.lines.splice(header+1,aux.length,...newRows);
  restraintUndo={line:header+2,oldRows,newRows,control:{line:ctl+1,oldCount:T.counts[9],newCount:kept.length,oldLine:oldCtl,newLine:newCtl},pointerEdits,opaquePreservation:{policy:'EXACT_UNSELECTED_SLOT_BYTES_OR_HOLD',preserved:blocks.reduce((n,b)=>n+ovSlots(b.rows).filter(r=>ovOpaque(r,T.profile)).length,0),compacted:blocks.filter(b=>!keptSet.has(b)).map(b=>b.old)}};
  need(same(parseSections(p.lines.join(p.eol)).sections.get('RESTRANT')??[],newRows),'Raw restraint inventory postimage differs');
 }
 const output=p.lines.join(p.eol),N=inspectNativeProfile(output);
 need(N.ok&&N.geometryOk&&same(N.frames,T.frames)&&same(N.seeds,T.seeds)&&same(N.units,T.units)&&same(N.miscState,T.miscState),'Override postimage native topology or metadata invariant HOLD');
 const strip=e=>{const v=structuredClone(e);delete v.wall;delete v.rawWt;delete v.rawFields[6];delete v.engineeringProperties.wall_thickness;delete v.resolvedProperties.wall_thickness;delete v.pointers[3];return v};
 need(N.elements.length===T.elements.length&&N.elements.every((e,i)=>same(strip(e),strip(T.elements[i]))&&e.wall===expectedWall[i]&&e.engineeringProperties.wall_thickness.value===expectedWall[i]),'Unselected native member property changed');
 need(same(N.owners.filter(o=>o.family!=='RESTRANT'),T.owners.filter(o=>o.family!=='RESTRANT')),'Unselected native auxiliary owner changed');
 const stripNode=n=>{const v={...n};delete v.wall;return v};need(same(N.nodes.map(stripNode),T.nodes.map(stripNode)),'Unselected node geometry changed');
 if(slots.length){need(N.counts[9]===restraintUndo.control.newCount&&same(N.owners.filter(o=>o.family==='RESTRANT').map(o=>[o.element,o.pointer]).sort((a,b)=>a[0]-b[0]),expectedRestraintOwners),'Native postimage logical restraint owner inventory changed');const ix=restraintIndex(N),actual=new Map([...ix].map(([n,arr])=>[n,arr.map(r=>({rows:r.rawRows,owner:r.ownerElements.map(o=>o.element)}))]));const norm=m=>[...m].filter(([,v])=>v.length).sort(([a],[b])=>a.localeCompare(b)).map(([n,v])=>[n,v.map(x=>JSON.stringify(x)).sort()]);need(same(norm(actual),norm(expectedSlots)),'Unselected restraint slot, law or logical IEL owner changed');}
 else need(same(N.owners,T.owners),'Unselected restraint owner changed');
 // Actually reverse exact structural insertion/removal and each modified
 // fixed field, not just compare hashes of a retained original.
 const inv=parseSections(output);if(restraintUndo){const u=restraintUndo;need(same(inv.lines.splice(u.line-1,u.newRows.length,...u.oldRows),u.newRows),'Restraint inverse mismatch');for(const e of [u.control,...u.pointerEdits]){need(inv.lines[e.line-1]===e.newLine,'IEL inverse mismatch');inv.lines[e.line-1]=e.oldLine}}
 for(const e of edits){need(inv.lines[e.line-1]===e.newLine,'Wall inverse mismatch');inv.lines[e.line-1]=e.oldLine}
 const restored=inv.lines.join(inv.eol);need(restored===original,'Engineering override inverse not byte-exact');
 const receipt={schema:'cii-engineering-override-copy-v1',status:'REVIEW_COPY_ONLY',write_authority:'NEW_COPY_ONLY_NOT_ENGINEERING_RELEASE',previewSha,previewIssueId:preview.previewIssueId,sourceSha:preview.fromSha,targetSha:preview.toSha,overrideSelections,wallChanges:edits,slotChanges,restraintUndo,postSha256:await shaText(output),undoSha256:await shaText(restored),originalUnchanged:true,output_text:output};
 return {...receipt,receiptSha256:await shaText(JSON.stringify(receipt))};
}
