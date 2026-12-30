import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {run} from './worker-smoke.mjs';
import {shaText,inspectNativeProfile} from '../core/native-profile.mjs';
import {compareGeometry} from '../core/compare-geometry.mjs';
import {compareSemantic} from '../core/compare-semantic.mjs';
const root=fileURLToPath(new URL('../benchmarks/compare-source/',import.meta.url)),a=fs.readFileSync(root+'SOURCE 3.CII','utf8'),b=fs.readFileSync(root+'TARGET 3-1.CII','utf8'),sourceSha=await shaText(a),targetSha=await shaText(b);
const anchor=(source,target)=>({source,target,sourceSha,targetSha});
const groups=[{translationOnly:true,anchors:[anchor('20030','7030')]},{translationOnly:true,anchors:[anchor('5010','7430')]}];
const call=async(kind,options)=>{const r=await run(kind,{a,b,options});assert.equal(r.error,undefined,r.error);return r.receipt};
test('Actual larger owner pair: disjoint component registrations, no global forced transform, all nodes accounted',async()=>{
 const r=await call('compareA',{componentGroups:groups,tolerance:1});
 assert.equal(r.registration.fullRegistration,true);assert.deepEqual(r.registration.coverage.map(x=>x.matched),[43,83]);assert.equal(r.geometry.pairs.length,126);assert.equal(r.geometry.sourceNodeCount,221);assert.equal(r.geometry.targetNodeCount,225);
 assert.equal(r.geometry.pairs.length*2+r.geometry.unresolved.length,446);assert.equal(new Set(r.geometry.pairs.map(p=>p.nodeB)).size,126);assert.equal(r.write_authority,'NONE');
 assert.deepEqual(r.registration.registrations.map(x=>x.translation),[[1000000.1880000001,0,0],[1000000,0,0]]);
 assert.equal(r.registration.physicalIdentityQualified,false);assert.ok(r.semantic.unassessed.some(q=>q.kind==='MEMBER_CORRESPONDENCE_UNASSESSED'));
 console.log(JSON.stringify({real:'Source3/Target3-1',matched:126,unresolved:r.geometry.unresolved.length,changes:r.semantic.changes.length,unassessed:r.semantic.unassessed.length,groupCoverage:r.registration.coverage,writeAuthority:r.write_authority}));
});
test('Registration conflict, stale hashes and total budget cannot create unreviewed target reuse',async()=>{
 const conflicting={translationOnly:true,anchors:[anchor('20040','7040')]};let r=await call('compareA',{componentGroups:[...groups,conflicting]});assert.equal(r.registration.status,'PARTIAL_COMPONENT_REGISTRATION_REVIEW');assert.deepEqual(r.registration.registrations.map(x=>x.accepted),[false,true,false]);assert.equal(r.geometry.pairs.length,83);assert.equal(r.geometry.unresolved.filter(x=>x.status==='UNREGISTERED_COMPONENT').length,86);
 r=await call('compareA',{componentGroups:[groups[0],{...groups[1],anchors:[{...groups[1].anchors[0],sourceSha:'stale'}]}]});assert.equal(r.registration.accepted,false);assert.equal(r.geometry.pairs.length,0);
 r=await call('compareA',{componentGroups:groups,budget:1});assert.equal(r.geometry.complete,false);assert.ok(r.geometry.coverage.components.every(c=>!c.complete));assert.equal(r.geometry.pairs.length,0);
});
test('Method C multi-group ledger: explicitly selected scope and no out-of-scope residual or implicit mapping',async()=>{
 const anchors=groups.flatMap(g=>g.anchors),pairs=anchors.map(x=>({nodeA:x.source,nodeB:x.target,sourceSha,targetSha}));let r=await call('compareC',{anchors,pairs});assert.match(r.error,/Select one explicit component/);assert.equal(r.transform,null);assert.ok(r.pairs.every(p=>p.residual===null));
 r=await call('compareC',{anchors,pairs,componentSelection:'0:0'});assert.equal(r.activeComponent,'0:0');assert.equal(r.error,null);assert.ok(r.transform);assert.equal(r.pairs[0].registrationScope,'ACTIVE_COMPONENT_REVIEW');assert.equal(r.pairs[1].registrationScope,'UNREGISTERED_COMPONENT_REVIEW');assert.equal(r.pairs[1].residual,null);assert.equal(r.write_authority,'NONE');
 const next=await call('compareC',{anchors,pairs,componentSelection:'1:1'});assert.equal(next.activeComponent,'1:1');assert.equal(next.pairs[0].residual,null);assert.ok(next.pairs[1].residual);
 const bad=await call('compareC',{anchors:[anchors[0],anchor('20040','7430')],componentSelection:'0:0'});assert.match(bad.error,/conflicts/);assert.equal(bad.candidates,null);
});
const N=(id,x,component=0)=>({id,xyz:[x,0,0],component,coordinateFrame:'ORIGINAL_CII_COORDS_SEED',degree:1});
const E=(index,from,to,delta)=>({index,from,to,delta:[delta,0,0],od:100,wall:5,pointers:Array(15).fill(0),resolvedProperties:{}});
const G=(nodes,elements,owners=[],profile='V14')=>({nodes,elements,owners,geometryOk:true,izup:0,profile});
test('Target reverse coverage and competing source carriers are not complete target engineering comparisons',()=>{
 let A=G([N('1',0),N('2',50)],[E(0,'1','2',50)]),B=G([N('3',0),N('4',100)],[E(0,'3','4',100)]),r=compareGeometry(A,B);
 assert.equal(r.targetCoverage[0].status,'PARTIAL_TARGET_COVERAGE');assert.equal(r.targetCoverage[0].coveredMm,50);assert.ok(compareSemantic(A,B,r).unassessed.some(z=>z.elementB===0&&z.kind==='MEMBER_CORRESPONDENCE_UNASSESSED'));
 A=G([N('1',0),N('2',100),N('5',10),N('6',90)],[E(0,'1','2',100),E(1,'5','6',80)]);r=compareGeometry(A,B);assert.equal(r.targetCoverage[0].status,'AMBIGUOUS_TARGET_OVERLAP');assert.ok(compareSemantic(A,B,r).unassessed.some(z=>z.elementB===0&&z.kind==='MEMBER_CORRESPONDENCE_UNASSESSED'));
});
const row=values=>'  '+values.map(x=>String(x).padStart(13,' ')).join('');
const tee=(profile,ptr,node,values)=>({family:'SIF&TEES',pointer:ptr,element:0,from:String(node),to:'2',rawRows:Array.from({length:profile==='V14'?14:10},(_,i)=>row((i<(profile==='V14'?7:5)?values.slice(i*6,i*6+6):Array(6).fill(0))))});
test('Cross dialect axial/torsional slot order, unknown version fields, raw flange and ambiguous same-family attachment',()=>{
 const va=Array(30).fill(0);va[0]=1;va[1]=3;va[14]=1.25;va[15]=2.75;const vb=Array(42).fill(0);vb[0]=1;vb[1]=3;vb[14]=2.75;vb[15]=1.25;
 const nodes=[N('1',0),N('2',100)],els=[E(0,'1','2',100)],geo={pairs:[{nodeA:'1',nodeB:'1'}],intervals:[]};
 let A=G(nodes,els,[tee('V11',1,1,va)],'V11'),B=G(nodes,els,[tee('V14',1,1,vb)],'V14'),r=compareSemantic(A,B,geo);assert.equal(r.changes.filter(q=>q.kind==='NODE_ATTACHMENT').length,0);assert.ok(r.dialectReconciliations.some(q=>q.family==='SIF&TEES'));
 vb[41]=4;B=G(nodes,els,[tee('V14',1,1,vb)],'V14');r=compareSemantic(A,B,geo);assert.ok(r.unassessed.some(q=>q.kind==='SIF_VERSION_FIELDS_UNASSESSED'));assert.equal(r.changes.filter(q=>q.kind==='NODE_ATTACHMENT').length,0);
 B.owners.push({family:'FLANGES',pointer:1,element:0,from:'1',to:'2',rawRows:[row([1,2,3,4])]});r=compareSemantic(A,B,geo);assert.ok(r.unassessed.some(q=>q.kind==='V14_FLANGE_NODE_LAYOUT_UNQUALIFIED'));
 const base=[...vb];base[41]=0;const withType=type=>{const q=[...base];q[1]=type;return q};A=G(nodes,els,[tee('V14',1,1,withType(3)),tee('V14',2,1,withType(4))]);B=G(nodes,els,[tee('V14',1,1,withType(5)),tee('V14',2,1,withType(6))]);r=compareSemantic(A,B,geo);assert.ok(r.unassessed.some(q=>q.kind==='AMBIGUOUS_ATTACHMENT_CORRESPONDENCE'));assert.equal(r.changes.filter(q=>q.kind==='NODE_ATTACHMENT').length,0);
 // exact first: one unchanged amid conflicting unmatched records.
 B.owners[0]=tee('V14',1,1,withType(3));r=compareSemantic(A,B,geo);assert.equal(r.changes.filter(q=>q.kind==='NODE_ATTACHMENT').length,1);
});
