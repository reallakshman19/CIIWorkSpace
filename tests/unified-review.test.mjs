import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createScopedProfile,validateScopedProfile,radiusProposal,pipelineRadiusSettings,nativeBendProposals} from '../core/scoped-review-profile.mjs';
import {CAPABILITIES,SCOPES,hasCapability,issueLedger,revisionRef} from '../core/review-contract.mjs';
import {adaptReview} from '../core/review-adapters.mjs';
import {DocumentSession,DEFAULT_OPTIONS} from '../core/session.mjs';
import {buildPipelineReview,reviewEvidence} from '../ports/pipeline/core.mjs';
import {buildXmlBuilder,SAMPLE} from '../ports/xml-builder/builder.mjs';
import {handoffReceipt} from '../core/port-host.mjs';
import {setInput} from '../ports/converters/index.mjs';
import {diagnosticCompare} from '../core/diagnostic-compare.mjs';
import {shaText,inspectNativeProfile} from '../core/native-profile.mjs';
import {run} from './worker-smoke.mjs';
const file=n=>fs.readFileSync(new URL('../benchmarks/private/'+n,import.meta.url),'utf8');
test('only actual scopes have capabilities; no soil/piping tab, general transfer locked',()=>{
 assert.equal(SCOPES.length,9);assert.equal(Object.keys(CAPABILITIES).length,9);
 assert.equal(hasCapability('transfer','inspect-lock'),true);assert.equal(hasCapability('transfer','write'),false);
 assert.throws(()=>createScopedProfile('soil'),/Unknown/);assert.throws(()=>createScopedProfile('compare',{bendRadiusD:5}),/not applicable/);
 assert.throws(()=>validateScopedProfile('pipeline',createScopedProfile('xml-builder')),/another tab/);
});
test('profile defaults 5D, 1.5D and independent Prepare A/B; existing positive radius and explicit invalid source kept',async()=>{
 const pipe=createScopedProfile('pipeline'),xml=createScopedProfile('xml-builder');assert.equal(pipe.bendRadiusD,5);assert.equal(xml.bendRadiusD,1.5);
 assert.equal(radiusProposal(pipe,{odMm:100}).radiusMm,500);assert.equal(radiusProposal(xml,{odMm:100}).radiusMm,150);
 assert.equal(radiusProposal(pipe,{sourceRadiusMm:42,odMm:100}).status,'SOURCE_RETAINED');
 assert.equal(radiusProposal(xml,{sourceRadiusMm:0,odMm:100}).status,'INVALID_SOURCE_REVIEW');
 assert.equal(radiusProposal(xml,{odMm:null}).status,'UNKNOWN_OD');
 const A=new DocumentSession('A'),B=new DocumentSession('B'),raw=file('F.CII');await A.load('F.CII',new TextEncoder().encode(raw));await B.load('F.CII',new TextEncoder().encode(raw));
 const t=await A.ticket();A.setReviewProfile({bendRadiusD:2});assert.equal(await A.currentTicket(t),false);assert.equal(B.reviewProfile.bendRadiusD,1.5);assert.equal(A.getExport(),raw);assert.equal(createScopedProfile('pipeline').bendRadiusD,5);
 const n={ok:true,engineeringUnits:{diameter:{verified:true},length:{verified:true}},elements:[{index:0,to:'20',od:100},{index:1,to:'30',od:100}],owners:[{family:'BEND',pointer:1,element:0,rawRows:['-1.010100']},{family:'BEND',pointer:2,element:1,rawRows:['200.0']}]};const before=JSON.stringify(n);
 const p=nativeBendProposals(n,A.reviewProfile);assert.equal(p.length,1);assert.equal(p[0].radiusMm,200);assert.equal(p[0].status,'PROPOSAL_ONLY');assert.equal(JSON.stringify(n),before);
});
test('pipeline default used only applicable normal profile with known OD; explicit mm/D and GRE/B31.4 unchanged',()=>{
 const v={profileId:'normal-metallic',normalFittingPolicyId:'normal-standard-elbow',outsideDiameterMm:100};const orig=JSON.stringify(v);
 assert.equal(pipelineRadiusSettings(v).values.normalRadiusD,5);assert.equal(JSON.stringify(v),orig);
 assert.equal(pipelineRadiusSettings(v,createScopedProfile('pipeline',{bendRadiusD:6})).values.normalRadiusD,6);
 for(const fields of [{normalRadiusD:2},{normalRadiusMm:250}, {normalRadiusD:0},{profileId:'gre'},{profileId:'asme-b31.4'},{outsideDiameterMm:''},{normalFittingPolicyId:''}]){
  const v2={...v,...fields},r=pipelineRadiusSettings(v2);assert.deepEqual(r.values,v2);assert.equal(r.issues.length,0);
 }
 assert.deepEqual(pipelineRadiusSettings(v,undefined,{normalPolicies:[]}).values,v);
 const r=buildPipelineReview({table1Text:'A\t0\t0\t0\nB\t10\t0\t0',table2Text:'0\t1\n10\t2',table3Text:'',engineeringValues:v});
 assert.equal(r.profileIssues[0].value,5);assert.ok(r.warnings.some(w=>w.code==='PIPELINE_PROFILE_RADIUS_DEFAULT'));assert.equal(r.exportAllowed,false);
 assert.ok(reviewEvidence(r).reviewEnvelope.issues.some(i=>i.code==='PIPELINE_PROFILE_RADIUS_DEFAULT'));
});
test('XML Builder proposal is review only; raw source and independently set radius remain stable',()=>{
 const source={...SAMPLE,weightRows:SAMPLE.weightRows.replace('\t110\tPIPE\t','\t110\tBEND\t')};const before=JSON.stringify(source);
 const r=buildXmlBuilder(source);assert.equal(JSON.stringify(source),before);assert.equal(r.bendProposals.length,1);assert.equal(r.bendProposals[0].radiusMm,114.3*1.5);assert.equal(r.inputXmlText,'');assert.ok(r.xmlText.includes('<ComponentType>BEND</ComponentType>'));
 const different=buildXmlBuilder(source,{scopedProfile:createScopedProfile('xml-builder',{bendRadiusD:2})});assert.equal(different.bendProposals[0].radiusMm,228.6);assert.equal(different.xmlText,r.xmlText);
 const explicit={...source,weightRows:source.weightRows.split('\n').map((l,i)=>{const cells=l.split('\t');while(cells.length<7)cells.push('');cells.push(i===0?'BendRadius':l.includes('\tBEND\t')?'200':'');return cells.join('\t')}).join('\n')};
 const supplied=buildXmlBuilder(explicit,{buildInputXml:false});assert.equal(supplied.bendProposals.length,0);assert.match(supplied.xmlText,/<BendRadius>200<\/BendRadius>/);
});
test('normalized warnings preserve source status, and available raw / unavailable target artifact never confused',()=>{
 const rev=revisionRef('prepare:A',{sha:'0'.repeat(64),revision:1}),raw={id:'X',kind:'UNRESOLVED',severity:'HOLD',nodes:['1330'],detail:'Pointer must remain'};
 const p=issueLedger('prepare:A',{native:[raw,raw]},rev);assert.equal(p.length,1);assert.equal(p[0].severity,'WARNING');assert.equal(p[0].sourceStatus,'HOLD');assert.equal(p[0].refs[0].id,'1330');assert.equal(p[0].refs[0].side,'A');assert.equal(p[0].raw,raw);
 const a=adaptReview('xml-builder',{xmlText:'raw',hold:['missing radius'],uxmlHold:['unknown fitting'],inputXmlText:''});assert.equal(a.artifacts.find(x=>x.format==='XML').availability,'AVAILABLE');assert.equal(a.artifacts.find(x=>x.format==='InputXML').availability,'UNAVAILABLE');
});
test('typed handoff binds actual bytes, not guessed model or tab settings',async()=>{
 const data=new Uint8Array([10,0,255]);const r=await handoffReceipt('names','cii','test.CII',data,{profileKey:'not-global'});
 assert.equal(r.byteLength,3);assert.equal(r.sourceScope,'names');assert.equal(r.authority,'REVIEW_ONLY');
 await assert.rejects(setInput(new Uint8Array([10,0,254]),'test.CII',{handoffReceipt:r}),/hash mismatch/);
 assert.equal((await setInput(data,'test.CII',{handoffReceipt:r})).staged,true);
});
test('actual F source batch preview: sequential native custody, stale/conflicting skips, one apply and undo',async()=>{
 const text=file('F.CII'),hash=await shaText(text),ids=['M11:460:465:466','M12:499:520:521','M14:460:465:466','M15:OUTLIER:308','not-present'];
 const r=await run('batch_topology_preview',{text,sourceSha:hash,candidateIds:ids,options:DEFAULT_OPTIONS,explicit:true});assert.equal(r.error,undefined);const q=r.receipt;
 assert.ok(q.applied.length>=2,JSON.stringify(q.skipped));assert.ok(q.skipped.some(s=>s.id==='not-present'));assert.ok(q.skipped.some(s=>s.id==='M14:460:465:466'));assert.equal(q.source_sha256,hash);assert.equal(await shaText(q.output_text),q.post_sha256);assert.equal(inspectNativeProfile(q.output_text).geometryOk,true);
 for(let i=1;i<q.applied.length;i++)assert.equal(q.applied[i-1].post_sha256,q.applied[i].source_sha256);
 const d=new DocumentSession('A');await d.load('F.CII',new TextEncoder().encode(text));await d.commit(await d.ticket(),q,{confirmed:true});assert.equal(d.cursor,1);d.undo();assert.equal(d.getExport(),text);
 const denied=await run('batch_topology_preview',{text,sourceSha:hash,candidateIds:ids,options:DEFAULT_OPTIONS,explicit:false});assert.match(denied.error,/Explicit/);
});
test('source diagnostics available for malformed raw input without physical mapping or transfer',async()=>{
 const raw=file('F.CII'),bad='not a native CII',r=await diagnosticCompare(bad,raw);
 assert.equal(r.source.geometryStatus,'NOT_EVALUATED');assert.equal(r.source.sha,await shaText(bad));assert.equal(r.write_authority,'NONE');assert.equal(r.geometry,undefined);assert.ok(r.source.problems.length);
});
