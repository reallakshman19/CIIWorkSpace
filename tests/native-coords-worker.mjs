// Shared test-only runner for Node worker harness and actual Chromium module
// worker. All witnesses below come from authored synthetic repository fixtures.
export async function coordsWorkerExercise(call,a,b,direction,hold,globalHold=false){
 const hash=async t=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].map(x=>x.toString(16).padStart(2,'0')).join('');
 const h={sourceSha:await hash(a),targetSha:await hash(b)},pairs=['10','20','30','40'].map(n=>({nodeA:n,nodeB:n,...h,confirmed:true}));
 const m=await call('compareC',{a,b,options:{pairs,tolerance:{x:100,y:100,z:100}}});
 if(!m.receipt)throw Error(m.error);
 const options={...h,mappingReceipt:m.receipt,confirmedPairs:pairs,confirmedMembers:[0,1].map(i=>({elementA:i,elementB:i,confirmed:true})),properties:['wall_thickness'],acknowledged:true,direction};
 const r=await call('transfer_preview',{a,b,options});
 if(!r.receipt)throw Error(r.error);
 const cs=r.receipt.engineeringOverrides,c=cs.find(x=>x.target.element===0),independent=cs.find(x=>x.target.element===1);
 const req={previewSha:r.receipt.receiptSha256,overrideAcknowledged:true,commonGlobalAxesReviewed:true};
 const plan=s=>call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...req,overrideSelections:s,overridePhase:'preview'}});
 const selected=i=>({id:JSON.stringify(['wall',i]),action:'source'});
 const result={offered:!!c,independent:!!independent,reason:r.receipt.rows[0].warnings.find(w=>w.includes('COORDS')||w.includes('ELEMENTS'))??null};
 if(hold){
  const p=await plan([selected(0)]);result.isolated=!!p.error&&!p.receipt;
  const q=await plan([selected(1),selected(0)]);result.mixed=!!q.error&&!q.receipt;
 }
 if(!globalHold){
  const selection=[selected(hold?1:0)],p=await plan(selection);
  if(!p.receipt||p.receipt.output_text)throw Error(p.error??'Preview leaked output');
  const copy=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...req,overrideSelections:selection,overridePlanId:p.receipt.overridePlanId}});
  if(!copy.receipt?.output_text)throw Error(copy.error??'No output');
  const target=direction==='A_TO_B'?b:a,eol=target.includes('\r\n')?'\r\n':'\n',lines=target.split(eol);
  const at=lines.findIndex(x=>x.trim()==='#$ ELEMENTS')+2+(hold?15:0);
  lines[at]=lines[at].slice(0,2)+'8'.padStart(13,' ')+lines[at].slice(15);
  // Independent synthetic expected native bytes: only the selected wall token.
  result.exact=copy.receipt.output_text===lines.join(eol);
  result.undo=copy.receipt.undoSha256===await hash(target);
 }
 return result;
}
