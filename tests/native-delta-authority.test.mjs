import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {run} from './worker-smoke.mjs';
import {coordsWorkerExercise} from './native-coords-worker.mjs';
import {expectedCoordsCase} from './native-coords-cases.mjs';
import {deltaCases} from './native-delta-cases.mjs';
import {exactElementDeltaRow,nativeIdentityIndex,mappedIdentityReason} from '../core/native-identity.mjs';
import {parseSections,inspectNativeProfile,shaText} from '../core/native-profile.mjs';
const f=x=>String(x).padStart(13,' '),set=(r,i,v)=>r.slice(0,2+13*i)+f(v)+r.slice(15+13*i);
test('Exact original ELEMENTS displacement and frame authority through actual review worker, opposite directions and both dialects',async()=>{
 const cases=deltaCases();
 for(const c of cases){const r=await coordsWorkerExercise(run,c.a,c.b,c.direction,c.hold,c.globalHold);assert.deepEqual({...r,reason:!!r.reason},expectedCoordsCase(c),c.id);}
 assert.equal(cases.length,72);
});
test('Exact displacement row validates entire fixed width, signed decimal and finite representability',()=>{
 const row='  '+[10,20,'1.0D+3','0E+20','-0',114.3].map(f).join(''),model={from:'10',to:'20',delta:[1000,0,0]};
 assert.ok(exactElementDeltaRow(row,model));assert.ok(exactElementDeltaRow(row+'   ',model));
 for(const r of [row+'XYZ',row+'\t','\t '+row.slice(2),row.slice(1),row.slice(0,-1),set(row,2,'0x3e8'),set(row,3,'1E-400'),set(row,4,'0b0'),set(row,3,'2')])assert.equal(exactElementDeltaRow(r,model),false,r);
});
test('All downstream members depend on original geometry, including redundant/cyclic witnesses; unaffected independent frame not held',async()=>{
 const target=fs.readFileSync(new URL('../benchmarks/synthetic/P04_RRMAT_boundary.CII',import.meta.url),'utf8'),p=parseSections(target),at=p.headers.get('ELEMENTS')+17;
 p.lines[at]=set(p.lines[at],0,8);const source=p.lines.join(p.eol);
 const mutate=(t,fn)=>{const q=parseSections(t),i=q.headers.get('ELEMENTS')+1;fn(q.lines,i,q);return q.lines.join(q.eol)};
 const map=async(a,b,direction)=>{const h={sourceSha:await shaText(a),targetSha:await shaText(b)},pairs=['20','30'].map(n=>({nodeA:n,nodeB:n,...h,confirmed:true}));const m=await run('compareC',{a,b,options:{pairs,tolerance:{x:100,y:100,z:100}}});if(!m.receipt)return m;const options={...h,mappingReceipt:m.receipt,confirmedPairs:pairs,confirmedMembers:[{elementA:1,elementB:1,confirmed:true}],properties:['wall_thickness'],acknowledged:true,direction};const r=await run('transfer_preview',{a,b,options});return {...r,options}};
 const clean=await map(source,target,'A_TO_B');assert.ok(clean.receipt?.engineeringOverrides?.some(c=>c.target.element===1),clean.error);
 // Derive mutations from existing zero-valued fields rather than guessing
 // their physical direction. Both sides/directions must hold downstream.
 const q=parseSections(target),rows=q.sections.get('ELEMENTS'),xyz=inspectNativeProfile(target).elements[0].delta,zero=xyz.map((v,i)=>v===0?i:-1).filter(i=>i>=0);assert.ok(zero.length>=2);
 for(const side of ['source','target'])for(const direction of ['A_TO_B','B_TO_A']){
  const bad=t=>mutate(t,(l,i)=>{l[i]=set(set(l[i],2+zero[0],'0x0'),2+zero[1],'0b0')});
  const s=side==='source'?bad(source):source,t=side==='target'?bad(target):target,a=direction==='A_TO_B'?s:t,b=direction==='A_TO_B'?t:s;
  const v=await map(a,b,direction);assert.ok(v.receipt,v.error);assert.equal(v.receipt.engineeringOverrides.length,0);assert.match(v.receipt.rows[0].warnings.join(' '),/ELEMENTS/);
  const deny=await run('reviewed_transfer_copy',{a,b,options:v.options,reviewCopy:{previewSha:v.receipt.receiptSha256,overrideSelections:[{id:JSON.stringify(['wall',1]),action:'source'}],overrideAcknowledged:true,commonGlobalAxesReviewed:true,overridePhase:'preview'}});assert.ok(deny.error);assert.equal(deny.receipt,undefined);
 }
 // Pure authority index on a cyclic/redundant physical graph, not only a BFS
 // spanning tree. Poison the redundant edge's lexical zero; every connected
 // node must be held while the other independent component remains usable.
 const el=(index,from,to,delta)=>({index,from,to,delta}),elements=[el(0,'10','20',[1000,0,0]),el(1,'20','30',[1000,0,0]),el(2,'10','30',[2000,0,0]),el(3,'40','50',[1000,0,0])],frames=[{nodes:['10','20','30'],witnesses:[]},{nodes:['40','50'],witnesses:[]}],nodes=[['10',0],['20',1000],['30',2000],['40',0],['50',1000]].map(([id,x])=>({id,xyz:[x,0,0]}));
 const all=Array(60).fill('');for(const e of elements)all[e.index*15]='  '+[e.from,e.to,...e.delta,114.3].map(f).join('');
 const model={elements,frames,nodes,seeds:[],engineeringUnits:{length:{verified:true}}};
 const index=()=>nativeIdentityIndex(model,{sections:new Map([['ELEMENTS',all]])});assert.equal(index().size,0);
 all[30]=set(all[30],3,'0x0');const holds=index();assert.deepEqual([...holds.deltaHolds],['10','20','30']);assert.equal(holds.has('40'),false);assert.match(mappedIdentityReason(holds,new Set(),{node:'30'},{node:'50'}),/ELEMENTS/);
 all[30]=set(set(all[30],3,0),0,'0xA');assert.deepEqual([...index().deltaHolds],['10','20','30']);
});
