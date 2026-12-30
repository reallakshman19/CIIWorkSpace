import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {run} from './worker-smoke.mjs';
import {shaText,parseSections,inspectNativeProfile} from '../core/native-profile.mjs';
import * as api from '../core/transfer-preview.mjs';
const read=f=>fs.readFileSync(new URL('../benchmarks/compare-source/'+f+'.CII',import.meta.url),'utf8'),a=read('BM_CII_SOURCE'),b=read('BM_CII_TARGET1');
const sourceSha=await shaText(a),targetSha=await shaText(b),anchor={source:'10',target:'20010',sourceSha,targetSha},options={translationOnly:true,anchors:[anchor],tolerance:1};
const pair=(nodeA,nodeB)=>({nodeA,nodeB,confirmed:true}),member={elementA:28,elementB:28,confirmed:true};
const opts=(mappingReceipt,props=['nodeName'],confirmedPairs=[pair('35','20035')],confirmedMembers=[])=>({sourceSha,targetSha,mappingReceipt,confirmedPairs,confirmedMembers,properties:props,direction:'A_TO_B',acknowledged:true});
const call=async(kind,args)=>{const r=await run(kind,args);assert.ok(r.receipt,r.error);return r.receipt};
test('Incomplete authentic A with 39 early node pairs, and reconciliation containing it, cannot issue transfer proposals',async()=>{
 const held=await call('compareA',{a,b,options:{...options,budget:39}});assert.equal(held.geometry.complete,false);assert.equal(held.status,'HOLD');assert.equal(held.geometry.pairs.length,39);
 for(const p of [opts(held),opts(held,['diameter','wall_thickness'],[pair('70','20070'),pair('250','20250')],[member])]){const r=await run('transfer_preview',{a,b,options:p});assert.match(r.error,/Incomplete Method A/);assert.equal(r.receipt,undefined);}
 const c=await call('compareC',{a,b,options:{pairs:[{nodeA:'35',nodeB:'20035',sourceSha,targetSha}]}}),rec=await call('reconcile',{a,b,methodA:held,methodC:c});
 assert.match((await run('transfer_preview',{a,b,options:opts(rec)})).error,/Incomplete Method A/);
 const positive=await call('transfer_preview',{a,b,options:opts(c)});assert.equal(positive.rows[0].target.node,'20035');assert.equal(positive.write_authority,'NONE');
});
test('Real worker mapping invalidation during its final async digest fails closed, including same-digest replacement',async()=>{
 const actual=await call('compareA',{a,b,options}),serialized=JSON.stringify(actual),digest=crypto.subtle.digest.bind(crypto.subtle),messages=[],oldPost=self.postMessage;
 for(const replace of [false,true]){
  if(replace)await call('compareA',{a,b,options});
  let count=0,enter,release;const reached=new Promise(r=>enter=r),gate=new Promise(r=>release=r);
  crypto.subtle.digest=async(alg,bytes)=>{if(new TextDecoder().decode(bytes)===serialized&&++count===3){enter();await gate;}return digest(alg,bytes)};
  self.postMessage=m=>messages.push(m);const req=replace?102:100,pending=self.onmessage({data:{request:req,kind:'transfer_preview',a,b,options:opts(actual)}});
  let timer;try{assert.equal(await Promise.race([reached.then(()=>true),new Promise(r=>timer=setTimeout(()=>r(false),5000))]),true);
   await self.onmessage({data:{kind:'invalidate_mapping',method:'A'}});
   if(replace)await self.onmessage({data:{request:103,kind:'compareA',a,b,options}});
  }finally{clearTimeout(timer);release();await pending;crypto.subtle.digest=digest;self.postMessage=oldPost;}
  const result=messages.find(x=>x.request===req);assert.match(result?.error,/Untrusted or stale/);assert.equal(result.receipt,undefined);
 }
 const fresh=await call('compareA',{a,b,options});assert.ok((await call('transfer_preview',{a,b,options:opts(fresh)})).receiptSha256);
});
test('No public registrar can issue production authority; an isolated authority cannot bless actual worker fake receipt',async()=>{
 const fake={method:'A',sourceSha,targetSha,write_authority:'NONE',status:'READ_ONLY_GEOMETRY_REVIEW',geometry:{complete:true,pairs:[pair('35','20010')]}},bad=opts(fake,['nodeName'],[pair('35','20010')]);
 assert.equal(api.rememberComparisonReceipt,undefined);assert.equal(api.requireCurrentMapping,undefined);
 const isolated=api.createWorkerTransferAuthority();await isolated.remember(fake,isolated.epoch('A'));
 await assert.rejects(api.buildTransferPreview(a,b,bad),/Untrusted or stale/);
 const r=await run('transfer_preview',{a,b,options:bad});assert.match(r.error,/Untrusted or stale/);assert.equal(r.receipt,undefined);
});
test('Carry-forward pressure provenance binds last explicit native origin, sentinel range and direction',async()=>{
 const p=parseSections(a),st=p.headers.get('ELEMENTS')+1,patch=(r,k,v)=>r.slice(0,2+13*k)+String(v).padStart(13,' ')+r.slice(15+13*k);
 p.lines[st+27*15+3]=patch(p.lines[st+27*15+3],0,'2.5');p.lines[st+28*15+3]=patch(p.lines[st+28*15+3],0,'-1.0101');
 const aa=p.lines.join(p.eol),sourceSha=await shaText(aa),mapping=await call('compareA',{a:aa,b,options:{...options,anchors:[{...anchor,sourceSha}]}});
 assert.ok(inspectNativeProfile(aa).geometryOk);
 const o={...opts(mapping,['pressure1'],[pair('70','20070'),pair('250','20250')],[member]),sourceSha};
 for(const direction of ['A_TO_B','B_TO_A']){
  const r=await call('transfer_preview',{a:aa,b,options:{...o,direction}}),w=r.rows[0][direction==='A_TO_B'?'proposed':'before'],cf=w.fieldWitness.carryForward;
  assert.equal(w.value,250);assert.equal(w.raw,-1.0101);assert.equal(w.status,'CARRY_FORWARD');assert.equal(cf.origin.element,27);assert.equal(cf.origin.row,477);assert.equal(cf.origin.rawNumeric,2.5);assert.equal(cf.origin.record,p.lines[476]);assert.equal(cf.origin.recordSha256,await shaText(p.lines[476]));assert.equal(cf.sentinelRange.count,1);assert.equal(cf.conversion.scale,100);assert.equal(cf.conversion.unitVerified,true);assert.equal(cf.conversion.canonicalValue,250);
  const {receiptSha256,...data}=r;assert.equal(receiptSha256,await shaText(JSON.stringify(data)));assert.equal(r.fromSha,direction==='A_TO_B'?sourceSha:targetSha);
 }
});
