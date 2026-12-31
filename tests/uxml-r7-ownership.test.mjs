import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../ports/uxml-review/core.mjs';
import {runPipelineCases,r7OwnershipCases} from './uxml-r6-pipeline-cases.mjs';
let reply,seq=0;globalThis.self={postMessage:x=>reply=x};await import('../ports/uxml-review/worker.mjs');
async function call(kind,args){reply=null;await self.onmessage({data:{kind,args,id:++seq}});return reply}
test('R16/R17 typed declarations and complete independent reverse sets through actual worker',async()=>{
 const rows=await runPipelineCases(core,call,16,r7OwnershipCases);
 for(const r of rows)assert.equal(r.pass,true,JSON.stringify(r));
 assert.equal(rows.length,96);
 console.log(JSON.stringify({r7OwnershipCases:rows.length,isolatedDenials:rows.filter(r=>r.isolated).length,mixedDenials:rows.filter(r=>r.mixed).length,cleanExactCopies:rows.filter(r=>r.exact).length}));
});
