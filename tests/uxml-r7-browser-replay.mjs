import assert from 'node:assert/strict';
export async function replayR7(page,pr){
 const rows=await page.evaluate(async pr=>{
  const core=await import('/ports/uxml-review/core.mjs'),{runPipelineCases,r7OwnershipCases}=await import('/tests/uxml-r6-pipeline-cases.mjs'),worker=new Worker('/ports/uxml-review/worker.mjs',{type:'module'});let seq=0;
  const call=(kind,args)=>new Promise((resolve,reject)=>{const id=++seq;worker.onmessage=({data})=>{if(data.id===id)resolve(data)};worker.onerror=e=>reject(Error(e.message));worker.postMessage({id,kind,args})});
  try{return await runPipelineCases(core,call,pr,r7OwnershipCases)}finally{worker.terminate()}
 },pr);
 for(const row of rows)assert.equal(row.pass,true,JSON.stringify(row));assert.equal(rows.length,pr===18?204:108);
 console.log(JSON.stringify({r7OwnershipBrowserCases:rows.length,isolatedDenials:rows.filter(r=>r.isolated).length,mixedDenials:rows.filter(r=>r.mixed).length,cleanExactCopies:rows.filter(r=>r.exact).length}));
}
