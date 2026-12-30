import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {run} from './worker-smoke.mjs';
import {shaText,parseSections,inspectNativeProfile} from '../core/native-profile.mjs';
import {buildTransferPreview} from '../core/transfer-preview.mjs';
import {compareGeometry} from '../core/compare-geometry.mjs';
import {compareSemantic} from '../core/compare-semantic.mjs';
import {compareEngineeringField} from '../core/engineering-fields.mjs';
const dir=fileURLToPath(new URL('../benchmarks/compare-source/',import.meta.url)),a=fs.readFileSync(dir+'BM_CII_SOURCE.CII','utf8'),b=fs.readFileSync(dir+'BM_CII_TARGET1.CII','utf8');
const sourceSha=await shaText(a),targetSha=await shaText(b),pair={nodeA:'35',nodeB:'20035',confirmed:true},base={sourceSha,targetSha,confirmedPairs:[pair],properties:['nodeName'],direction:'A_TO_B',acknowledged:true,reviewAuthority:['DIAGNOSTIC_REVIEW_ONLY','DIAGNOSTIC_REVIEW_ONLY']};
const methodA=async(a1=a,b1=b)=>{const h={sourceSha:await shaText(a1),targetSha:await shaText(b1)};return (await run('compareA',{a:a1,b:b1,options:{translationOnly:true,anchors:[{source:'10',target:'20010',...h}],tolerance:1}})).receipt};
test('Audit P1-01 forged or mutated Compare receipt denied by direct API and current worker generation',async()=>{
 const r=await methodA(),bad={nodeA:'35',nodeB:'20010',confirmed:true},fake={method:'A',sourceSha,targetSha,write_authority:'NONE',geometry:{pairs:[bad]}},changed={...r,geometry:{...r.geometry,pairs:[...r.geometry.pairs,bad]}};
 for(const mappingReceipt of [fake,changed]){const opts={...base,confirmedPairs:[bad],mappingReceipt};await assert.rejects(buildTransferPreview(a,b,opts),/Untrusted or stale/);assert.match((await run('transfer_preview',{a,b,options:opts})).error,/Untrusted or stale/);}
 const valid=await run('transfer_preview',{a,b,options:{...base,mappingReceipt:r}});assert.equal(valid.receipt.rows[0].target.node,'20035');
 await run('invalidate_mapping',{method:'A'});assert.match((await run('transfer_preview',{a,b,options:{...base,mappingReceipt:r}})).error,/Untrusted or stale/);
 const fresh=await methodA(),c=(await run('compareC',{a,b,options:{pairs:[{nodeA:'35',nodeB:'20035',sourceSha,targetSha}]}})).receipt;
 assert.equal((await run('transfer_preview',{a,b,options:{...base,mappingReceipt:c}})).receipt.rows[0].target.node,'20035');
 assert.match((await run('reconcile',{a,b,methodA:changed,methodC:c})).error,/Untrusted or stale/);
 const rec=(await run('reconcile',{a,b,methodA:fresh,methodC:c})).receipt;assert.ok(rec);assert.equal((await run('transfer_preview',{a,b,options:{...base,mappingReceipt:rec}})).receipt.rows[0].target.node,'20035');
 await run('invalidate_mapping',{method:'C'});assert.match((await run('transfer_preview',{a,b,options:{...base,mappingReceipt:rec}})).error,/Untrusted or stale/);
});
const N=(id,x)=>({id,xyz:[x,0,0],component:0,coordinateFrame:'ORIGINAL_CII_COORDS_SEED',degree:1}),E=(index,from,to,len,od,field)=>({index,from,to,delta:[len,0,0],od,wall:5,pointers:Array(15).fill(0),resolvedProperties:{diameter:od},engineeringProperties:{diameter:{value:od,raw:od,status:'VALUE',unit:'mm',sourceUnit:'mm',index:5},...(field?{pressure2:field}:{})},rawFields:Array(53).fill(0),metadata:[]}),G=(nodes,elements)=>({nodes,elements,owners:[],geometryOk:true,izup:0,profile:'V14'});
test('Audit P1-02 1% overlap retains signed raw scope, no whole member semantic modification',()=>{
 const x=G([N('1',0),N('2',100)],[E(0,'1','2',100,100)]),y=G([N('3',99),N('4',200)],[E(0,'3','4',101,200)]);
 for(const [A,B]of [[x,y],[y,x]]){const geo=compareGeometry(A,B,{tolerance:.1}),sem=compareSemantic(A,B,geo),un=sem.unassessed.find(q=>q.kind==='PARTIAL_OVERLAP_RAW_REVIEW');assert.ok(un);assert.equal(un.sourceCoverage.coveredMm,1);assert.equal(un.targetCoverage.coveredMm,1);assert.equal(sem.changes.filter(q=>q.kind==='ELEMENT_PROPERTY').length,0);}
 // Full segmented union is still genuine review evidence.
 const A=G([N('1',0),N('2',100)],[E(0,'1','2',100,100)]),B=G([N('3',0),N('4',50),N('5',100)],[E(0,'3','4',50,200),E(1,'4','5',50,200)]),geo=compareGeometry(A,B,{tolerance:.1}),sem=compareSemantic(A,B,geo);assert.ok(sem.changes.some(q=>q.kind==='ELEMENT_PROPERTY'));assert.ok(!sem.unassessed.some(q=>q.kind==='PARTIAL_OVERLAP_RAW_REVIEW'));
});
test('Audit P1-03 NATIVE_ZERO_UNSET versus measured and equal unset never assessed',()=>{
 const unset={value:null,raw:0,status:'NATIVE_ZERO_UNSET',unit:'kPa'},value={value:200,raw:2,status:'VALUE',unit:'kPa'};
 for(const [x,y]of [[unset,value],[value,unset],[unset,unset]]){assert.equal(compareEngineeringField(x,y).assessed,false);const A=G([N('1',0),N('2',100)],[E(0,'1','2',100,100,x)]),B=G([N('3',0),N('4',100)],[E(0,'3','4',100,100,y)]),s=compareSemantic(A,B,compareGeometry(A,B,{tolerance:.1}));assert.ok(s.unassessed.some(q=>q.kind==='ELEMENT_PROPERTY_UNASSESSED'&&q.field==='pressure2'));assert.ok(!s.changes.some(q=>q.field==='pressure2'));}
 const explicit={value:0,raw:32,status:'VALUE_ZERO_C_EXPLICIT',unit:'°C'};assert.equal(compareEngineeringField(explicit,explicit).assessed,true);
});
test('Audit P2 raw alias slots, source byte witness, directional SHA and new batch-name collisions',async()=>{
 const p=parseSections(a),start=p.headers.get('NODENAME')+1;
 // Alter both aliases of native node255 to the node35 name; target currently has no such label.
 p.lines[start+2]=p.lines[start+2].slice(0,28)+'PS-OLD1'.padEnd(25,' ');p.lines[start+3]='  '+'PS-OLD1'.padEnd(26,' ')+p.lines[start+3].slice(28);
 const aa=p.lines.join(p.eol),h=await shaText(aa),r=await methodA(aa,b),opts={...base,sourceSha:h,mappingReceipt:r,confirmedPairs:[pair,{nodeA:'255',nodeB:'20255',confirmed:true}]};
 const out=(await run('transfer_preview',{a:aa,b,options:opts})).receipt;assert.ok(out);assert.equal(out.rows.length,2);assert.ok(out.rows.every(q=>q.status==='WARNING_REVIEW_ONLY'&&q.warnings.some(w=>w.includes('Projected name'))));
 for(const q of out.rows)for(const w of q.proposed.aliases){assert.equal(w.recordSha256,await shaText(w.record));assert.ok(w.slot===1||w.slot===2);assert.ok(w.sharedOwners.length);}
 const rev=(await run('transfer_preview',{a:aa,b,options:{...opts,direction:'B_TO_A'}})).receipt;assert.equal(rev.fromSha,targetSha);assert.equal(rev.toSha,h);assert.equal(rev.rows[0].source.side,'B');
 assert.equal(inspectNativeProfile(aa).geometryOk,true);assert.equal(await shaText(aa),h);
});
