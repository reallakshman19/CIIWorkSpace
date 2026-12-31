import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TransferPreviewView} from '../ui/transfer-preview-view.mjs';

// Deterministic view-state race test with a minimal DOM/event double. Actual
// browser file download is separately exercised by the hosted browser suite.
test('Clear and restore identical UI approvals during an async preview/copy cannot revive stale downloads',async()=>{
 const oldDocument=globalThis.document,elements=new Map();
 globalThis.document={getElementById:id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id)}};
 const el=id=>document.getElementById(id),host={innerHTML:''},view=new TransferPreviewView(),a={sha:'A',text:'a'},b={sha:'B',text:'b'},mapping={method:'C',write_authority:'NONE',pairs:[{nodeA:'1',nodeB:'2'}]},ticket={a,b,epoch:1,methodTokens:{C:1},generations:[1,1],authority:[]};
 const session={A:{},B:{},pair:()=>ticket,currentMethod:m=>m==='C'?mapping:null};
 // Construct exact native slot witnesses rather than a bare value-only
 // mock: the new UI requires the same typed admission as the real worker.
 const slot=(node,friction)=>{const rawFields=[Number(node),14,1751270000000,0,friction,0].map(x=>String(x).padStart(13,' '));return {node,type:14,stiffness:1751270000000,gap:0,friction,cnode:null,cos:[0,1,0],pointer:1,slot:1,ownerElements:[{element:0,from:'1',to:'2'}],physical:true,incidentOwner:true,rawFields,rawRows:['  '+rawFields.join(''),'  '+[0,1,0].map(x=>String(x).padStart(13,' ')).join(''),'           0 ','           0 ']};};
 const r={sourceProfile:'V14',targetProfile:'V14',nativeCopyScope:{eligible:true},properties:['nodeRestraints'],receiptSha256:'receipt',counts:{rows:1,byStatus:{}},rows:[{property:'nodeRestraints',source:{side:'A',node:'1'},target:{side:'B',node:'2'},before:{value:'0'},proposed:{value:'0.3',sameNative:true,nativeCopy:{eligible:true},actions:[{status:'CONDITIONAL_EXISTING_SLOT_CHANGE',changedFields:['friction'],source:slot('1',.3),target:slot('2',0)}]},warnings:[],status:'WARNING_REVIEW_ONLY'}],warnings:[]};
 const copy={postSha256:'new',undoSha256:'old',output_text:'native text',changes:[{}]},downloads=[];
 let deferred,delay='transfer_preview';
 const invoke=async kind=>kind===delay?new Promise(resolve=>{deferred=resolve}):kind==='transfer_preview'?r:copy;
 const ctx={session,native:()=>({elements:[]}),invoke,status:()=>{},download:(...x)=>downloads.push(x),rerender:()=>view.render(host,ctx),guard:fn=>fn()};
 const check=(id,v)=>el(id).onchange({target:{checked:v}}),click=id=>el(id).onclick();
 try{
  ctx.rerender();click('trSelectAll');check('trF-nodeRestraints',true);check('trAck',true);
  const pending=click('trGenerate');assert.equal(view.state.result,null);check('trAck',false);check('trAck',true);deferred(r);
  await assert.rejects(pending,/Stale transfer preview selection/);assert.equal(view.state.result,null);assert.match(host.innerHTML,/id="trJSON" disabled/);
  delay='';await click('trGenerate');assert.equal(view.state.result,r);
  check('trCopyP0',true);check('trCopyAxes',true);check('trCopyAck',true);delay='restraint_review_copy';
  const copying=click('trCopyBuild');check('trCopyP0',false);check('trCopyP0',true);check('trCopyAck',true);deferred(copy);
  await assert.rejects(copying,/Stale native copy selection/);assert.equal(view.state.copy,null);assert.match(host.innerHTML,/id="trCopyDownload" disabled/);assert.equal(downloads.length,0);
  delay='';await click('trCopyBuild');assert.equal(view.state.copy,copy);click('trCopyDownload');assert.equal(downloads.length,1);
  // Starting another preview immediately invalidates the prior copy, even
  // before the worker responds. No old download is enabled during the wait.
  delay='transfer_preview';const next=click('trGenerate');assert.equal(view.state.copy,null);assert.match(host.innerHTML,/id="trJSON" disabled/);deferred(r);await next;assert.equal(view.state.copy,null);
 }finally{globalThis.document=oldDocument}
});
test('Whole-member master selects every unique candidate across pages; clearing mappings revokes preview and reviewed CII',async()=>{
 const oldDocument=globalThis.document,els=new Map();globalThis.document={getElementById:id=>{if(!els.has(id))els.set(id,{});return els.get(id)}};
 const el=id=>document.getElementById(id),host={innerHTML:''},view=new TransferPreviewView(),a={sha:'A',text:'a'},b={sha:'B',text:'b'},pairs=Array.from({length:121},(_,i)=>({nodeA:String(i+1),nodeB:String(i+1001)})),mapping={method:'C',write_authority:'NONE',pairs},ticket={a,b,epoch:1,methodTokens:{C:1},generations:[1,1],authority:[]};
 const mk=offset=>({elements:Array.from({length:120},(_,i)=>({from:String(i+offset),to:String(i+offset+1),index:i,delta:[10,0,0]}))});
 const A=mk(1),B=mk(1001);B.elements.push({...B.elements[0],index:120}); // two parallel candidates => HOLD
 const session={A,B,pair:()=>ticket,currentMethod:m=>m==='C'?mapping:null};
 const r={receiptSha256:'receipt',properties:['nodeName'],counts:{rows:1,byStatus:{}},rows:[{property:'nodeName',source:{side:'A',node:'1'},target:{side:'B',node:'1001'},before:{value:'OLD'},proposed:{value:'NEW'},status:'PROPOSED_REVIEW_ONLY',nativeTransfer:{eligible:true,kind:'name'},warnings:[]}],warnings:[]};
 let delayed,delay=false;const copy={postSha256:'new',undoSha256:'old',output_text:'native text',nameChanges:[{}],memberChanges:[],frictionChanges:[]};
 const ctx={session,native:x=>x,invoke:async kind=>kind==='transfer_preview'?r:delay?new Promise(resolve=>{delayed=resolve}):copy,status:()=>{},download:()=>{},rerender:()=>view.render(host,ctx),guard:fn=>fn()};
 const check=(id,v)=>el(id).onchange({target:{checked:v}}),click=id=>el(id).onclick();
 try{
  ctx.rerender();click('trSelectAll');check('trMemberMaster',true);assert.equal(view.state.members.size,119);assert.ok(!view.state.members.has(JSON.stringify([0,0])));assert.match(host.innerHTML,/119 selected \/ 119 unique candidates/);
  click('trMemberNext');assert.match(host.innerHTML,/51–100 \/ 120/);
  click('trMemberClear');assert.equal(view.state.members.size,0);click('trMemberAll');assert.equal(view.state.members.size,119);assert.equal(view.state.ack,false);
  check('trF-nodeName',true);check('trAck',true);await click('trGenerate');click('trNativeAll');check('trNativeAck',true);
  delay=true;const pending=click('trNativeBuild');check('trNativeAck',false);check('trNativeAck',true);delayed(copy);await assert.rejects(pending,/Stale native transfer copy selection/);assert.equal(view.state.nativeResult,null);
  delay=false;await click('trNativeBuild');assert.equal(view.state.nativeResult,copy);
  click('trMemberClear');assert.equal(view.state.nativeResult,null);assert.equal(view.state.result,null);assert.match(host.innerHTML,/id="trNativeDownload" disabled/);
 }finally{globalThis.document=oldDocument}
});
test('Engineering override bulk selection excludes deletion and high confidence excludes review-only mapping',async()=>{
 const {bulkOverrideSelections,rawCell,conciseStatus}=await import('../ui/transfer-preview-view.mjs');
 const candidates=Array.from({length:121},(_,i)=>({id:String(i),actions:i%3===0?['delete']:i%3===1?['source','custom']:['add'],confidence:i%3===1?'HIGH':'REVIEW'}));
 const all=bulkOverrideSelections(candidates),high=bulkOverrideSelections(candidates,true);
 assert.equal(all.size,80);assert.equal(high.size,40);assert.ok([...all.values()].every(v=>v.action!=='delete'));assert.ok([...high.values()].every(v=>v.action==='source'));
 const cell=rawCell({value:18.3,unit:'mm',fieldWitness:{raw:'native evidence'}});assert.match(cell,/18.3 mm<details/);assert.match(cell,/native evidence/);assert.doesNotMatch(cell,/<details[^>]* open/);
 const status=conciseStatus({status:'WARNING_REVIEW_ONLY',warnings:['Long authority warning'],nativeTransfer:{eligible:false,reason:'Full native evidence'}});assert.match(status,/2 warnings/);assert.match(status,/Long authority warning/);assert.doesNotMatch(status,/<details[^>]* open/);
});
test('Engineering override UI invalidates delayed preview and never enables download before exact approval',async()=>{
 const old=globalThis.document,els=new Map();globalThis.document={getElementById:id=>{if(!els.has(id))els.set(id,{});return els.get(id)}};
 const el=id=>document.getElementById(id),host={innerHTML:''},view=new TransferPreviewView(),a={sha:'A',text:'a'},b={sha:'B',text:'b'},mapping={method:'C',write_authority:'NONE',pairs:[{nodeA:'1',nodeB:'2'},{nodeA:'3',nodeB:'4'}]},ticket={a,b,epoch:1,methodTokens:{C:1},generations:[1,1],authority:[]};
 const model={elements:[]},session={A:model,B:model,pair:()=>ticket,currentMethod:m=>m==='C'?mapping:null};
 const c={id:'wall',kind:'wall',source:{element:0},target:{element:0},before:25.4,proposed:18.3,actions:['source','custom'],confidence:'HIGH',warning:'engineering review'};
 const d={id:'delete',kind:'restraint',source:{node:'1'},target:{node:'2'},before:'type14',proposed:'delete',actions:['delete'],confidence:'REVIEW',warning:'explicit only'};
 const r={engineeringOverrides:[c,d],rows:[],properties:['nodeAttachments'],counts:{rows:0,byStatus:{}},warnings:[],receiptSha256:'preview'};
 const plan={overridePlanId:'issued',wallChanges:[{}],slotChanges:[]},copy={wallChanges:[{}],slotChanges:[],postSha256:'new',undoSha256:'old',output_text:'new'},
 downloads=[];let resolve,delayed=false;
 const ctx={session,native:x=>x,invoke:async(kind,m)=>kind==='transfer_preview'?r:m.reviewCopy.overridePhase==='preview'?(delayed?new Promise(res=>{resolve=res}):plan):copy,status:()=>{},download:(...x)=>downloads.push(x),rerender:()=>view.render(host,ctx),guard:fn=>fn()};
 const click=id=>el(id).onclick(),check=(id,v)=>el(id).onchange({target:{checked:v}});
 try{ctx.rerender();click('trSelectAll');check('trF-nodeAttachments',true);check('trAck',true);await click('trGenerate');click('trOverrideAll');
  assert.equal(view.state.overrideSelection.size,1);assert.ok(!view.state.overrideSelection.has('delete'));assert.match(host.innerHTML,/trOverrideDownload" disabled/);
  delayed=true;const pending=click('trOverridePreview');click('trOverrideClear');click('trOverrideAll');resolve(plan);await assert.rejects(pending,/Stale engineering override plan/);
  delayed=false;await click('trOverridePreview');assert.ok(view.state.overridePrepared);assert.match(host.innerHTML,/trOverrideBuild" disabled/);check('trOverrideAck',true);await click('trOverrideBuild');assert.equal(view.state.overrideResult,copy);click('trOverrideDownload');assert.equal(downloads.length,1);
  click('trOverrideHigh');assert.equal(view.state.overrideResult,null);assert.equal(view.state.overridePrepared,false);assert.match(host.innerHTML,/trOverrideDownload" disabled/);
 }finally{globalThis.document=old}
});

test('Decisive active and unresolved opaque CNODE warnings remain visible ahead of generic override HOLD',async()=>{
 const {conciseStatus}=await import('../ui/transfer-preview-view.mjs');
 for(const decisive of ['Incoming CNODE','Unresolved opaque node-zero CNODE association']){
  const html=conciseStatus({status:'RESTRAINT_HOLD',warnings:[decisive+' at target node 90','Override HOLD: coupling review required']});
  assert.ok(html.includes('2 warnings · '+decisive));assert.ok(html.includes('Override HOLD: coupling review required'));
 }
});
