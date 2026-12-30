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
 const r={sourceProfile:'V14',targetProfile:'V14',nativeCopyScope:{eligible:true},properties:['nodeRestraints'],receiptSha256:'receipt',counts:{rows:1,byStatus:{}},rows:[{property:'nodeRestraints',source:{side:'A',node:'1'},target:{side:'B',node:'2'},before:{value:'0'},proposed:{value:'0.3',sameNative:true,nativeCopy:{eligible:true},actions:[{status:'CONDITIONAL_EXISTING_SLOT_CHANGE',changedFields:['friction'],source:{friction:.3},target:{friction:0,pointer:1,slot:1}}]},warnings:[],status:'WARNING_REVIEW_ONLY'}],warnings:[]};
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
