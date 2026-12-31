import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../ports/uxml-review/core.mjs';
import {runPipelineCases,r8DiagnosticCases} from './uxml-r6-pipeline-cases.mjs';
import fs from 'node:fs';
import {runR8Intervals} from './uxml-r8-interval-cases.mjs';
let reply,seq=0;globalThis.self={postMessage:x=>reply=x};await import('../ports/uxml-review/worker.mjs');
async function call(kind,args){reply=null;await self.onmessage({data:{kind,args,id:++seq}});return reply}
test('R18 typed scalar authority distinct from attributable malformed value, through actual worker',async()=>{const rows=await runPipelineCases(core,call,18,r8DiagnosticCases);assert.equal(rows.length,1280);for(const r of rows)assert.equal(r.pass,true,JSON.stringify(r));console.log(JSON.stringify({r8DiagnosticWorkerCases:rows.length,isolatedDenials:rows.filter(r=>r.isolated).length,mixedDenials:rows.filter(r=>r.mixed).length,cleanExactCopies:rows.filter(r=>r.exact).length}));});
test('R18 interval structural authority reconciles diagnostic-only omitted members',async()=>{const rows=await runR8Intervals(call,fs.readFileSync(new URL('./frozen-uxml-r4/split-A.uxml',import.meta.url),'utf8'));assert.equal(rows.length,640);for(const r of rows)assert.equal(r.pass,true,JSON.stringify(r));console.log(JSON.stringify({r8IntervalCases:rows.length,held:rows.filter(r=>!r.allow).length,qualified:rows.filter(r=>r.allow).length}));});
