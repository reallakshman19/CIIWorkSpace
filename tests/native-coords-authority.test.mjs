import {test} from 'node:test';
import assert from 'node:assert/strict';
import {run} from './worker-smoke.mjs';
import {coordsCases,expectedCoordsCase} from './native-coords-cases.mjs';
import {coordsWorkerExercise} from './native-coords-worker.mjs';
test('Synthetic V11/V14 full native COORDS authority, scoped holds, mixed atomic denial and actual exact copies',async()=>{
 const cases=coordsCases();
 for(const c of cases){const r=await coordsWorkerExercise(run,c.a,c.b,c.direction,c.hold,c.globalHold);assert.deepEqual({...r,reason:!!r.reason},expectedCoordsCase(c),c.id);}
 assert.equal(cases.length,72);
});

test('Downstream member frame authority and malformed global inventory are tested through real worker',async()=>{
 const {default:fs}=await import('node:fs'),{shaText,parseSections}=await import('../core/native-profile.mjs');
 const target=fs.readFileSync(new URL('../benchmarks/synthetic/P04_RRMAT_boundary.CII',import.meta.url),'utf8'),p=parseSections(target),at=p.headers.get('ELEMENTS')+17;
 p.lines[at]=p.lines[at].slice(0,2)+'8'.padStart(13)+p.lines[at].slice(15);const source=p.lines.join(p.eol);
 const change=(t,fn)=>{const q=parseSections(t),i=q.headers.get('COORDS')+1;fn(q.lines,i);return q.lines.join(q.eol)};
 const map=async(a,b)=>{const h={sourceSha:await shaText(a),targetSha:await shaText(b)},pairs=['20','30'].map(n=>({nodeA:n,nodeB:n,...h,confirmed:true}));const m=await run('compareC',{a,b,options:{pairs,tolerance:{x:100,y:100,z:100}}});if(!m.receipt)return m;const options={...h,mappingReceipt:m.receipt,confirmedPairs:pairs,confirmedMembers:[{elementA:1,elementB:1,confirmed:true}],properties:['wall_thickness'],acknowledged:true,direction:'A_TO_B'};const r=await run('transfer_preview',{a,b,options});return {...r,options}};
 const clean=await map(source,target);assert.ok(clean.receipt?.engineeringOverrides?.some(c=>c.target.element===1),clean.error);
 for(const bad of [change(target,(l,i)=>l[i+1]+='XYZ'),change(target,(l,i)=>l[i]+='X'),change(target,(l,i)=>l.splice(i,2)),change(target,(l,i)=>l.splice(i+1,0,''))]){
  const z=await map(source,bad);
  assert.ok(z.receipt,z.error);assert.equal(z.receipt.engineeringOverrides.length,0);assert.match(z.receipt.rows[0].warnings.join(' '),/COORDS/);
  const deny=await run('reviewed_transfer_copy',{a:source,b:bad,options:z.options,reviewCopy:{previewSha:z.receipt.receiptSha256,overrideSelections:[{id:JSON.stringify(['wall',1]),action:'source'}],overrideAcknowledged:true,commonGlobalAxesReviewed:true,overridePhase:'preview'}});
  assert.ok(deny.error);assert.equal(deny.receipt,undefined);
 }
 for(const bad of [change(target,(l,i)=>l.splice(i+1,1)),change(target,(l,i)=>{l[i]='2'.padStart(15);l.splice(i+1,0,l[i+1])})]){
  const z=await map(source,bad);assert.ok(z.error);assert.equal(z.receipt,undefined);
 }
});
