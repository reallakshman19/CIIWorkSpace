import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {shaText,inspectNativeProfile,parseSections} from '../core/native-profile.mjs';
import {run} from './worker-smoke.mjs';
const T=fs.readFileSync(new URL('../benchmarks/method-c/T.CII',import.meta.url),'utf8'),M=inspectNativeProfile(T);
const fixed=(text,i,k,token)=>{const p=parseSections(text),at=p.headers.get('ELEMENTS')+1+15*i+Math.floor(k/6),s=2+(k%6)*13;assert.ok(String(token).length<=13);p.lines[at]=p.lines[at].slice(0,s)+String(token).padStart(13,' ')+p.lines[at].slice(s+13);return p.lines.join(p.eol)};
const F=(()=>{const p=parseSections(T),u=p.headers.get('UNITS')+1;const f=(r,k,t)=>r.slice(0,2+13*k)+String(t).padStart(13,' ')+r.slice(15+13*k);p.lines[u+1]=f(f(p.lines[u+1],0,'1'),1,'0');p.lines[u+12]='  F';p.lines[u+13]='  F';return p.lines.join(p.eol)})();
async function scenario(a,b,indices,properties,direction='A_TO_B'){
 const h={sourceSha:await shaText(a),targetSha:await shaText(b)},pairs=[...new Set(indices.flatMap(i=>[M.elements[i].from,M.elements[i].to]))].map(n=>({nodeA:n,nodeB:n,...h,confirmed:true}));
 const m=await run('compareC',{a,b,options:{pairs}});assert.ok(m.receipt,m.error);
 const options={...h,mappingReceipt:m.receipt,confirmedPairs:pairs,confirmedMembers:indices.map(i=>({elementA:i,elementB:i,confirmed:true})),properties,acknowledged:true,direction};
 const p=await run('transfer_preview',{a,b,options});assert.ok(p.receipt,p.error);
 const rows=p.receipt.rows;
 const submit=async(selectedRows,patch={})=>run('reviewed_transfer_copy',{a,b,options,reviewCopy:{previewSha:p.receipt.receiptSha256,selectedRows,acknowledged:true,...patch}});
 return {rows,submit,receipt:p.receipt};
}
const noCopy=q=>{assert.ok(q.error);assert.equal(q.receipt,undefined)};
test('TR-IR-01 source and target native C/F bounds, T1–3 and reverse direction, including exact boundary and zero policies',async()=>{
 const i=11,props=['temperature1','temperature2','temperature3'];
 for(const [base,invalid,bound,above] of [[T,['-274','-273.151','-273151D-3'],['-273.15','-27315e-2','-27315D-2'],['-273.149','-40','1E+300']],[F,['-460','-459.671','-459671e-3'],['-459.67','-45967e-2','-45967D-2'],['-459.66','32','-40']]]){
  const make=values=>values.reduce((t,v,j)=>fixed(t,i,9+j,v),base);
  const bad=make(invalid),exact=make(bound),good=make(above);
  for(const direction of ['A_TO_B','B_TO_A']){
   const x=await scenario(bad,base,[i],props,direction);
   assert.equal(x.rows.length,3);for(const row of x.rows){assert.equal(row.nativeTransfer.eligible,false);assert.match(row.nativeTransfer.reason,/Absolute temperature below/);assert.match(row.nativeTransfer.reason,direction==='A_TO_B'?/Source:/:/Target:/)}
   noCopy(await x.submit([0,1,2]));
  }
  for(const src of [exact,good]){
   const x=await scenario(src,base,[i],props);
   assert.equal(x.rows.length,3);for(const row of x.rows){assert.ok(row.nativeTransfer.eligible,row.nativeTransfer.reason);assert.match(row.warnings.join(' '),/range UNASSESSED/)}
   const out=await x.submit([0,1,2]);assert.ok(out.receipt,out.error);assert.equal(out.receipt.output_text,src);assert.equal(out.receipt.undoSha256,await shaText(base));
  }
 }
 const x=await scenario(fixed(T,i,10,'0'),T,[i],['temperature2']);assert.equal(x.rows[0].nativeTransfer.eligible,false);noCopy(await x.submit([0]));
});
test('TR-IR-02 actual SIF/tee, bend, rigid, flange and reducer ownership is excluded independently for both files, mixed selection is atomic',async()=>{
 const ids=[0,1,11,62,113,123,124,125],src=ids.reduce((t,i)=>fixed(t,i,10,'309'),T);
 for(const direction of ['A_TO_B','B_TO_A']){
  const x=await scenario(src,T,ids,['temperature2'],direction),rows=x.rows;
  const good=rows.findIndex(r=>r.source.element===11);assert.ok(rows[good].nativeTransfer.eligible);
  for(const i of ids.filter(i=>i!==11)){const row=rows.find(r=>r.source.element===i);assert.ok(row,'missing '+i);assert.equal(row.nativeTransfer.eligible,false,'owner '+i);}
  const held=rows.findIndex(r=>r.source.element===124);noCopy(await x.submit([good,held]));noCopy(await x.submit([held]));noCopy(await x.submit([good],{previewSha:'forged'}));
  const out=await x.submit([good]);assert.ok(out.receipt,out.error);assert.equal(out.receipt.memberChanges.length,1);
 }
 // A second element shares a genuine SIF&TEES record only on source;
 // the original record stays owned, and no native geometry is changed.
 const p=parseSections(T),i=11,base=p.headers.get('ELEMENTS')+1+15*i;
 const rows=p.lines.slice(base,base+15),ptr=M.elements[i].pointers,at=[9,12].find(k=>rows[k].slice(2,15).trim()===String(ptr[0])&&rows[k+1].slice(2+5*13,15+5*13).trim()===String(ptr[11]));
 assert.ok(at!==undefined);const line=base+at+1,start=2+4*13;p.lines[line]=p.lines[line].slice(0,start)+'7'.padStart(13,' ')+p.lines[line].slice(start+13);
 const shared=fixed(p.lines.join(p.eol),i,10,'309');assert.equal(inspectNativeProfile(shared).elements[i].pointers[10],7);assert.ok(inspectNativeProfile(shared).geometryOk);
 for(const direction of ['A_TO_B','B_TO_A']){const x=await scenario(shared,T,[i],['temperature2'],direction);assert.equal(x.rows[0].nativeTransfer.eligible,false);noCopy(await x.submit([0]));}
});
