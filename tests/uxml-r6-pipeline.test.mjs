import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../ports/uxml-review/core.mjs';
import {runPipelineCases} from './uxml-r6-pipeline-cases.mjs';
let reply,seq=0;globalThis.self={postMessage:x=>reply=x};await import('../ports/uxml-review/worker.mjs');
async function call(kind,args){reply=null;await self.onmessage({data:{kind,args,id:++seq}});return reply}
test('R15 shared typed pipeline identity, provenance, reverse links and actual mixed worker transactions',async()=>{
 const rows=await runPipelineCases(core,call,17);
 for(const r of rows)assert.equal(r.pass,true,JSON.stringify(r));
 assert.equal(rows.length,17===18?200:100);
 console.log(JSON.stringify({r6PipelineCases:rows.length,isolatedDenials:rows.filter(r=>r.isolated).length,mixedDenials:rows.filter(r=>r.mixed).length,cleanExactCopies:rows.filter(r=>r.exact).length}));
});
