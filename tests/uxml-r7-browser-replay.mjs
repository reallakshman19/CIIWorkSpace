import assert from 'node:assert/strict';
export async function replayR7(page,pr){
 const result=await page.evaluate(async pr=>{
  const core=await import('/ports/uxml-review/core.mjs'),{runPipelineCases,r7OwnershipCases}=await import('/tests/uxml-r6-pipeline-cases.mjs'),worker=new Worker('/ports/uxml-review/worker.mjs',{type:'module'});let seq=0;
  const call=(kind,args)=>new Promise((resolve,reject)=>{const id=++seq;worker.onmessage=({data})=>{if(data.id===id)resolve(data)};worker.onerror=e=>reject(Error(e.message));worker.postMessage({id,kind,args})});
  try{const engineering=await runPipelineCases(core,call,pr,r7OwnershipCases),{runR7Intervals}=await import('/tests/uxml-r7-interval-cases.mjs'),splitText=await (await fetch('/tests/frozen-uxml-r4/split-A.uxml')).text(),intervals=await runR7Intervals(call,splitText);return {engineering,intervals}}finally{worker.terminate()}
 },pr);
 const rows=result.engineering;assert.equal(result.intervals.length,40);for(const row of result.intervals)assert.equal(row.pass,true,JSON.stringify(row));
 console.log(JSON.stringify({r7IntervalBrowserCases:result.intervals.length}));
 for(const row of rows)assert.equal(row.pass,true,JSON.stringify(row));assert.equal(rows.length,pr===18?204:108);
 console.log(JSON.stringify({r7OwnershipBrowserCases:rows.length,isolatedDenials:rows.filter(r=>r.isolated).length,mixedDenials:rows.filter(r=>r.mixed).length,cleanExactCopies:rows.filter(r=>r.exact).length}));
}
