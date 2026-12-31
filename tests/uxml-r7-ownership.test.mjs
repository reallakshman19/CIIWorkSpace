import fs from 'node:fs';
import {runR7Intervals} from './uxml-r7-interval-cases.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../ports/uxml-review/core.mjs';
import {runPipelineCases,r7OwnershipCases} from './uxml-r6-pipeline-cases.mjs';
let reply,seq=0;globalThis.self={postMessage:x=>reply=x};await import('../ports/uxml-review/worker.mjs');
async function call(kind,args){reply=null;await self.onmessage({data:{kind,args,id:++seq}});return reply}
test('R16/R17 typed declarations and complete independent reverse sets through actual worker',async()=>{
 const rows=await runPipelineCases(core,call,18,r7OwnershipCases);
 for(const r of rows)assert.equal(r.pass,true,JSON.stringify(r));
 assert.equal(rows.length,204);
 console.log(JSON.stringify({r7OwnershipCases:rows.length,isolatedDenials:rows.filter(r=>r.isolated).length,mixedDenials:rows.filter(r=>r.mixed).length,cleanExactCopies:rows.filter(r=>r.exact).length}));
});

test('R16/R17 shared structural interval qualification',async()=>{const rows=await runR7Intervals(call,fs.readFileSync(new URL('./frozen-uxml-r4/split-A.uxml',import.meta.url),'utf8'));assert.equal(rows.length,40);for(const r of rows)assert.equal(r.pass,true,JSON.stringify(r));console.log(JSON.stringify({r7Intervals:rows.length,held:rows.filter(r=>!r.allow).length,qualified:rows.filter(r=>r.allow).length}));});

test('Malformed pipeline itself and every related complete-membership assertion held without affecting a disjoint pipeline',async()=>{const {graphOwnerReview,authoredObject}=await import('../ports/uxml-review/identity.mjs');const objects=new Map(),add=(collection,id,value)=>{const o={key:collection+id,collection,canonical:true,canonicalId:id,id,value:{id,...value}};objects.set(o.key,o);return o};const p=add('Pipelines','P',{pipelineRef:'L',componentIds:['C1']}),a=add('Components','C1',{pipelineId:'P'}),b=add('Components','C2',{rawAttributes:[{pipelineId:'P'}]}),q=add('Pipelines','Q',{pipelineRef:'M',componentIds:['C3']}),c=add('Components','C3',{pipelineId:'Q'}),doc={objects,pristine:true,duplicateObjectIds:new Set()};assert.equal(graphOwnerReview(doc,p),false);assert.equal(authoredObject(doc,a),false);assert.equal(authoredObject(doc,b),false);assert.equal(graphOwnerReview(doc,q),true);assert.equal(authoredObject(doc,c),true)});
