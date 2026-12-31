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
