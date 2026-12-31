import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {convertRoute,fromUxmlXml,toUxmlXml,outputBytes,readCiiVersion,SOURCE_COMMIT} from '../ports/converters/core.mjs';
import {convertXmlToUxml,convertCiiToUxml,mount,setInput} from '../ports/converters/index.mjs';
import {extractHistory} from '../vendor/converters/tabs/model-converters/history/embedded.js';
import {createUxmlDocument} from '../vendor/converters/vendor/UxmlTypes.js';
import {axesBlock} from '../vendor/converters/vendor/uxml-axes/uxml-axes.mjs';
import {buildPipelineReview,pipelineConverterInput} from '../ports/pipeline/core.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const fixture=p=>new Uint8Array(fs.readFileSync(new URL('../'+p,import.meta.url)));
const native=r=>r.outputs.find(o=>/\.cii$/i.test(o.name));
const uxml=r=>r.outputs.find(o=>/\.uxml$/i.test(o.name));
const sha=v=>createHash('sha256').update(v).digest('hex');
let service,baseUrl;
before(async()=>{
  service=spawn(process.env.PYTHON||'python',['launch_preview.py','--no-open','--port','8148'],{cwd:root,stdio:['ignore','pipe','pipe']});
  service.stderr.on('data',()=>{});
  const [out]=await once(service.stdout,'data');
  baseUrl=String(out).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(baseUrl);
});
after(()=>service?.kill());
test('pinned converter dependency closure verifies all recorded source SHA256s',()=>{
  const m=JSON.parse(fs.readFileSync(new URL('../vendor/converters/SOURCE_MANIFEST.json',import.meta.url)));
  assert.equal(m.sourceCommit,SOURCE_COMMIT);
  assert.ok(Object.keys(m.sha256).length>=140);
  for(const [p,v]of Object.entries(m.sha256))assert.equal(sha(fixture('vendor/converters/'+p)),v,p);
  assert.equal(typeof mount,'function');assert.equal(typeof setInput,'function');
});
for(const [version,path]of [[11,'benchmarks/compare-source/BM_CII_SOURCE.CII'],[14,'benchmarks/private/BM_CII.CII']]){
  test('actual BM source v'+version+' native dialect conversion and exact FR09 revision custody',async()=>{
    const src=fixture(path),before=sha(src),other=version===11?14:11;
    const d=await convertRoute('cii-dialect',src,'BM.CII',{baseUrl,targetVersion:other});
    assert.ok(d.ok,d.reason??JSON.stringify(d.logs));
    assert.equal(readCiiVersion(native(d).text),other);
    assert.ok(d.outputs.find(o=>o.name.endsWith('.audit.json')));
    const r=await convertCiiToUxml(src,'BM.CII',{baseUrl});
    assert.ok(r.reviewOnly,'not all native engineering fields are represented in BM geometry');
    assert.equal(r.sourceSha256,before);assert.ok(await extractHistory(r.text));
    assert.ok(!r.outputs.some(o=>/\.ciihistory\.zip$/.test(o.name)));
    const doc=fromUxmlXml(r.text),ids=doc.components.flatMap(c=>(c.sourceRefs||[]).filter(s=>s?.sourceId==='cii-native-index').map(s=>s.physicalUid));
    assert.ok(ids.length>0&&ids.every(Boolean));
    const restored=await convertRoute('uxml-to-cii',r.text,r.filename,{baseUrl,targetVersion:version,historyAction:'unchanged'});
    assert.ok(restored.ok,restored.reason??JSON.stringify(restored.logs));
    assert.deepEqual(outputBytes(native(restored)),src);assert.equal(sha(src),before);
    const pipe=doc.components.find(c=>c.type==='PIPE'&&c.derived?.engineeringGeometry?.wallThicknessMm>0&&
      c.sourceRefs?.some(s=>s?.sourceId==='cii-native-index'&&!['BEND','RIGID','EXPJT','OFFSETS','SIF&TEES','REDUCERS','FLANGES','EQUIPMNT'].some(k=>s.pointers[k])));
    assert.ok(pipe);
    pipe.derived.engineeringGeometry.wallThicknessMm+=.1;
    const edited=toUxmlXml(doc);
    const exactHold=await convertRoute('uxml-to-cii',edited,'edited.uxml',{baseUrl,targetVersion:version,historyAction:'unchanged'});
    assert.equal(exactHold.blocked,true);assert.equal(native(exactHold),undefined);
    const preview=await convertRoute('uxml-to-cii',edited,'edited.uxml',{baseUrl,targetVersion:version,historyAction:'audit'});
    assert.equal(native(preview),undefined);assert.ok(preview.outputs.some(o=>o.name.endsWith('.history.audit.json')));
    const changed=await convertRoute('uxml-to-cii',edited,'edited.uxml',{baseUrl,targetVersion:version,historyAction:'apply'});
    assert.ok(changed.ok,changed.reason??JSON.stringify(changed.logs));
    const a=new TextDecoder().decode(src).split(/\r?\n/),b=new TextDecoder().decode(outputBytes(native(changed))).split(/\r?\n/);
    assert.equal(a.length,b.length);assert.equal(a.filter((x,i)=>x!==b[i]).length,1);
    const again=await convertRoute('uxml-to-cii',uxml(changed).text,'revision.uxml',{baseUrl,targetVersion:version});
    assert.deepEqual(outputBytes(native(again)),outputBytes(native(changed)));
    assert.equal(sha(src),before);
    const invalid=fromUxmlXml(edited);invalid.components.find(c=>c.id===pipe.id).rawAttributes.MATERIAL='UNVERIFIED';
    const refused=await convertRoute('uxml-to-cii',toUxmlXml(invalid),'unsupported.uxml',{baseUrl,targetVersion:version,historyAction:'apply'});
    assert.equal(refused.blocked,true);assert.equal(native(refused),undefined);
    const tampered=fromUxmlXml(r.text);tampered.sources.find(s=>s.kind==='cii-native-history-v1').sha256='0'.repeat(64);
    const corrupt=await convertRoute('uxml-to-cii',toUxmlXml(tampered),'tamper.uxml',{baseUrl,targetVersion:version});
    assert.equal(corrupt.blocked,true);assert.equal(native(corrupt),undefined);
  });
}
test('actual Q V14 four-way intersection held by pinned source; no projected native fallback',async()=>{
  const src=fixture('benchmarks/private/Q_V14_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII');
  const r=await convertRoute('cii-to-uxml',src,'Q.CII',{baseUrl});
  assert.equal(r.blocked,true);assert.equal(uxml(r),undefined);
  assert.ok(r.logs.stderr.some(s=>s.includes('CII_UXML_NODE_DEGREE')));
});
function authored(){
  const d=createUxmlDocument({header:{axes:axesBlock('synthetic authored fixture','+Z'),modelId:'fixture'},units:{coordinates:'MM',bore:'MM',length:'MM',pressure:'kPa',temperature:'C',weight:'KG'},components:[{id:'P1',type:'PIPE',bore:114.3,pipelineRef:'HAND',rawAttributes:{'TEMPERATURE-1':100,'PRESSURE-1':500,'CORROSION-ALLOWANCE':1,'INSULATION-THICKNESS':0,'FLUID-DENSITY-KG-M3':900,'CII-MATERIAL-NUMBER':106,'CATALOGUE-FIELD-SOURCES':JSON.stringify({odMm:{sourceValue:114.3},wallThicknessMm:{sourceValue:6}})},anchorIds:['A1','A2'],portIds:['T1','T2'],segmentIds:['S1']}],anchors:[{id:'A1',componentId:'P1',role:'EP1',point:{x:0,y:0,z:0}},{id:'A2',componentId:'P1',role:'EP2',point:{x:1000,y:0,z:0}}],ports:[{id:'T1',componentId:'P1',anchorId:'A1',role:'PIPE_END_1',connectsTo:'ENDPOINT'},{id:'T2',componentId:'P1',anchorId:'A2',role:'PIPE_END_2',connectsTo:'ENDPOINT'}],segments:[{id:'S1',componentId:'P1',startAnchorId:'A1',endAnchorId:'A2',type:'PIPE_AXIS',length:1000,lengthUnit:'MM'}]});
  return toUxmlXml(d);
}
test('actual local authored PSI writer and UXML ↔ XML exact source recovery; projection is explicit',async()=>{
  const source=authored();
  const hold=await convertRoute('uxml-to-cii',source,'authored.uxml',{baseUrl});
  assert.equal(hold.blocked,true);assert.equal(native(hold),undefined);
  for(const targetVersion of [11,14]){
    const written=await convertRoute('uxml-to-cii',source,'authored.uxml',{baseUrl,targetVersion,historyAction:'projection'});
    assert.ok(written.ok,written.reason??JSON.stringify(written.logs));assert.equal(readCiiVersion(native(written).text),targetVersion);assert.equal(written.reviewOnly,true);
    assert.ok(written.outputs.some(o=>o.name.endsWith('.writer.audit.json')));
  }
  const p=await convertRoute('uxml-to-xml',source,'authored.uxml',{xmlMode:'projection'});
  assert.ok(p.ok,p.reason);assert.ok(p.reviewOnly);
  const xml=p.outputs[0].text;
  const g=await convertXmlToUxml(xml,'source.xml');
  assert.equal(g.sourceSha256,sha(xml));
  const restored=await convertRoute('uxml-to-xml',g.text,'review.uxml');
  assert.equal(restored.outputs[0].text,xml);
  const doc=fromUxmlXml(g.text);doc.header.notes='Changed source review';
  const denied=await convertRoute('uxml-to-xml',toUxmlXml(doc),'edited.uxml');
  assert.ok(denied.blocked);
  const orig=await convertRoute('uxml-to-xml',toUxmlXml(doc),'edited.uxml',{xmlMode:'original'});
  assert.equal(orig.outputs[0].text,xml);
});
test('Pipeline canonical InputXML export hook: exact source identity, grade, coordinates, ledger and review HOLD',async()=>{
  const r=buildPipelineReview({table1Text:'START\t100\t200\t0\nEND\t110\t200\t0',table2Text:'0\t1\n10\t2',table3Text:'PM-001\t0\t0',engineeringValues:{profileId:'normal-metallic',jobName:'SYNTHETIC-TEST',issueNo:'A',caesarVersion:'14.00',branchName:'B1',lineNo:'LINE-1',outsideDiameterMm:100,wallThickness:6,materialNumber:106,corrosionAllowance:0,insulationThickness:0,insulationDensity:0,fluidDensity:100,hydroPressure:15,pressure1:10,temperature1:120,bendScreeningEnabled:false,emitToInputXml:true,screeningOnlyAcknowledged:true,normalFittingPolicyId:'normal-standard-elbow',normalRadiusD:1.5},sourceReference:'Synthetic explicitly specified test only'});
  const {text,filename,options}=pipelineConverterInput(r);
  const out=await convertXmlToUxml(text,filename,options);
  assert.ok(out.reviewOnly);
  const audit=JSON.parse(out.outputs.find(x=>x.name.endsWith('.inputxml-uxml.audit.json')).text);
  assert.deepEqual(audit.validation,{blockerCount:0,warnings:[],axesProblems:[]});
  const g=fromUxmlXml(out.text);
  assert.equal(g.header.analysisRelease,'BLOCKED');
  assert.deepEqual(g.anchors.map(a=>[a.nodeNumber,a.point,a.nodeLabel]),options.coordinateRows.map(p=>[String(p.nodeNumber),{x:p.x,y:p.y,z:p.z},p.nodeName]));
  const src=g.sources.find(s=>s.id==='INPUTXML-ORIGINAL'),ledger=g.sources.find(s=>s.id==='INPUTXML-COORDINATE-IDENTITY-LEDGER');
  assert.equal(src.sourceText,text);assert.equal(src.hash,sha(text));assert.equal(ledger.hash,sha(ledger.sourceText));
  const j=JSON.parse(ledger.sourceText);
  assert.deepEqual(j.sourceReviewInput,options.sourceReviewInput);assert.deepEqual(j.sourceReviewDiagnostics,options.sourceReviewDiagnostics);
  assert.deepEqual(j.coordinateRows,options.coordinateRows);assert.deepEqual(j.reviewCoordinateRows,options.reviewCoordinateRows);
  assert.equal(j.sourceRevision,options.sourceRevision);assert.equal(j.identityLedgerText,options.identityLedgerText);
  const restored=await convertRoute('uxml-to-xml',out.text,out.filename);
  assert.ok(restored.ok,restored.reason);assert.equal(restored.outputs[0].text,text);
  const noNative=await convertRoute('uxml-to-cii',out.text,out.filename,{baseUrl,historyAction:'projection'});
  assert.ok(noNative.blocked);assert.equal(native(noNative),undefined);
  const damaged=structuredClone(options);damaged.coordinateRows[1].z+=100;
  const fail=await convertRoute('xml-to-uxml',text,filename,damaged);
  assert.ok(fail.blocked);assert.match(fail.reason,/DELTA mismatch/);
  g.anchors[0].point.z+=1;
  const edited=await convertRoute('uxml-to-xml',toUxmlXml(g),'edited.uxml');
  assert.ok(edited.blocked);
  const original=await convertRoute('uxml-to-xml',toUxmlXml(g),'edited.uxml',{xmlMode:'original'});
  assert.ok(original.ok);assert.equal(original.outputs[0].text,text);
  ledger.hash='0'.repeat(64);
  const tamper=await convertRoute('uxml-to-xml',toUxmlXml(g),'tamper.uxml',{xmlMode:'original'});
  assert.ok(tamper.blocked);
});
test('loopback PSI route rejects stale SHA, unknown operation and external origin',async()=>{
  for(const [payload,headers]of [[{operation:'psi-to-cii-v11',text:'<x/>',sourceSha:'0'.repeat(64)},{}],[{operation:'arbitrary',text:'<x/>',sourceSha:sha('<x/>')},{}],[{operation:'psi-to-cii-v11',text:'<x/>',sourceSha:sha('<x/>')},{Origin:'https://example.invalid'}]]){
    const r=await fetch(baseUrl+'api/converters/psi',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(payload)});
    assert.equal(r.status,400);assert.ok((await r.json()).error);
  }
});

test('XB-IR-05 re-review: semantic Builder origin survives equivalent XML encoding and both actual native writer paths',async()=>{
 const {buildXmlBuilder}=await import('../ports/xml-builder/builder.mjs');
 const {isBuilderSource}=await import('../ports/converters/core.mjs');
 const t={branchRows:'BranchName\tNodeNumber\tBoreMm\tWallThickness\tOutsideDiameter\tMaterialName\tMaterialCode\tP1\tT1\tCorrosionAllowance\tInsulationThickness\tFluidDensity\n/B1\t10\t100\t6\t114.3\tA106-B\t177\t1200\t100\t0\t0\t980',coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n/B1\t10\t0\t0\t0\n/B1\t20\t100\t0\t0\n/B1\t30\t200\t0\t0'};
 const model=buildXmlBuilder(t),raw=model.psiXmlText;
 const forms={
   literal:raw,
   decimal:raw.replace('XML Builder','XML&#32;Builder').replace('/CUSTOM/XML_BUILDER','/CUSTOM/XML&#95;BUILDER'),
   hex:raw.replace('XML Builder','XML&#x20;Builder').replace('/CUSTOM/XML_BUILDER','/CUSTOM/XML&#x5f;BUILDER'),
   cdata:raw.replace('XML Builder','<![CDATA[XML Builder]]>').replace('/CUSTOM/XML_BUILDER','<![CDATA[/CUSTOM/XML_BUILDER]]>'),
   sourceOnly:raw.replace('XML Builder',' XML&#x20;Builder ').replace('/CUSTOM/XML_BUILDER','/OTHER/PIPE'),
   fullNameOnly:raw.replace('XML Builder','Other author').replace('/CUSTOM/XML_BUILDER',' /CUSTOM/XML&#95;BUILDER '),
   prefixed:raw.replace('<PipeStressExport ','<PipeStressExport xmlns:p="http://aveva.com/pipeStress116.xsd" ').replace('<Source>','<p:Source>').replace('</Source>','</p:Source>').replace('<FullName>','<p:FullName>').replace('</FullName>','</p:FullName>'),
   comment:raw.replace('XML Builder','XML<!-- provenance --> Builder').replace('/CUSTOM/XML_BUILDER','/CUSTOM/XML<!-- split -->_BUILDER'),
 };
 for(const [label,source] of Object.entries(forms)){
   assert.equal(isBuilderSource(source),true,label);
   const incoming=await convertRoute('xml-to-uxml',source,label+'.xml',{baseUrl});
   assert.ok(incoming.ok,incoming.reason);assert.equal(incoming.reviewOnly,true,label);
   const u=uxml(incoming);assert.ok(u,label);
   const d=fromUxmlXml(u.text);assert.equal(d.header.reviewKind,'XML_BUILDER_SOURCE_REVIEW');
   assert.equal(d.header.analysisRelease,'BLOCKED');
   assert.equal(d.sources.find(s=>s.id==='PSI116').sourceText,source);
   // Native endpoint itself, with the actual source bytes and valid hash.
   const direct=await fetch(baseUrl+'api/converters/psi',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'psi-to-cii-v11',text:source,sourceSha:sha(source)})});
   const rejection=await direct.json();assert.equal(direct.status,400,label);assert.match(rejection.error,/XML Builder source review/);assert.equal(rejection.output_text,undefined);
   // Actual route with altered engineering metadata and catalogue fields;
   // both requested target dialects use real loopback service on success.
   for(const c of d.components){c.rawAttributes['CATALOGUE-FIELD-SOURCES']=JSON.stringify({odMm:{sourceValue:114.3},wallThicknessMm:{sourceValue:6}});c.rawAttributes.MATERIAL='A106-B';}
   d.header.analysisRelease='APPROVED';d.header.purpose='cross-repo-piping-exchange';delete d.header.reviewKind;
   const forged=toUxmlXml(d);
   for(const targetVersion of [11,14]){
     const result=await convertRoute('uxml-to-cii',forged,label+'.uxml',{baseUrl,historyAction:'projection',targetVersion});
     assert.equal(result.blocked,true,label);assert.ok(result.outputs.length&&result.outputs.every(o=>o.name.endsWith('.audit.json')),label);
   }
   const regenerated=await convertRoute('uxml-to-xml',forged,label+'.uxml',{baseUrl,xmlMode:'projection'});
   assert.equal(regenerated.blocked,true,label);assert.ok(regenerated.outputs.every(o=>o.name.endsWith('.audit.json')),label);
   const exact=await convertRoute('uxml-to-xml',forged,label+'.uxml',{baseUrl,xmlMode:'original'});
   assert.ok(exact.ok,exact.reason);assert.equal(exact.outputs[0].text,source);assert.equal(sha(exact.outputs[0].text),sha(source));
 }
 const corruption=fromUxmlXml(uxml(await convertRoute('xml-to-uxml',forms.decimal,'encoded.xml')).text);
 corruption.sources.find(s=>s.id==='PSI116').hash='0'.repeat(64);
 for(const targetVersion of [11,14]){
   const r=await convertRoute('uxml-to-cii',toUxmlXml(corruption),'bad.uxml',{baseUrl,historyAction:'projection',targetVersion});assert.ok(r.blocked);assert.equal(native(r),undefined);
 }
 const mixed=raw.replace('XML Builder','XML <x/>Builder').replace('/CUSTOM/XML_BUILDER','/OTHER/PIPE');
 const ambiguous=await convertRoute('xml-to-uxml',mixed,'ambiguous.xml');
 // Either review-only or blocked; never generic projection authority.
 assert.ok(ambiguous.blocked||ambiguous.reviewOnly);
 assert.throws(()=>isBuilderSource(raw.replace('</Source>','</Wrong>')),/MISMATCHED_TAG/);
 assert.equal(isBuilderSource(model.inputXmlText),true);
});

test('XB-IR-05 third review: shared canonical Unicode provenance contract across JS/Python and real projection routes',async()=>{
 const {normalizeProvenance,provenancePolicy}=await import('../ports/converters/provenance-policy.mjs');
 const {isBuilderSource}=await import('../ports/converters/core.mjs');
 const {buildXmlBuilder}=await import('../ports/xml-builder/builder.mjs');
 const corpus=JSON.parse(fs.readFileSync(new URL('fixtures/provenance-normalization-corpus.json',import.meta.url),'utf8'));
 const python=spawnSync(process.env.PYTHON||'python',['-c',
  "import json,sys; sys.path.insert(0,'vendor/converters'); from provenance_policy import normalize_provenance,POLICY; print(json.dumps({'policy':POLICY,'results':[normalize_provenance(v['value']) for v in json.load(sys.stdin)]}))"],
  {cwd:root,input:JSON.stringify(corpus),encoding:'utf8'});
 assert.equal(python.status,0,python.stderr);
 const py=JSON.parse(python.stdout);
 assert.deepEqual(py.policy,provenancePolicy);
 assert.deepEqual(py.results,corpus.map(c=>c.expected));
 assert.deepEqual(corpus.map(c=>normalizeProvenance(c.value)),corpus.map(c=>c.expected));

 const t={branchRows:'BranchName\tNodeNumber\tBoreMm\tWallThickness\tOutsideDiameter\tMaterialName\tMaterialCode\tP1\tT1\tCorrosionAllowance\tInsulationThickness\tFluidDensity\n/B1\t10\t100\t6\t114.3\tA106-B\t177\t1200\t100\t0\t0\t980',coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n/B1\t10\t0\t0\t0\n/B1\t20\t100\t0\t0\n/B1\t30\t200\t0\t0'};
 const raw=buildXmlBuilder(t).psiXmlText;
 const valid=corpus.filter(c=>c.validXml10);
 // Three XML spellings of every valid policy whitespace. Rotate pair/either
 // alone for every codepoint; explicitly exercise NEXT LINE in each role.
 const variants=[];
 for(const {codePoint:cp,label} of valid){
   for(const [i,w] of [String.fromCodePoint(cp),'&#'+cp+';','&#x'+cp.toString(16)+';'].entries()){
     const src=raw.replace('XML Builder',i===2?'Other author':'XML'+w+'Builder').replace('/CUSTOM/XML_BUILDER',i===1?'/ORDINARY/PIPE':w+'/CUSTOM/XML_BUILDER'+w);
     variants.push({label:label+' form '+i,src});
   }
 }
 // Mixed markup under a nested Source is ambiguous in both runtimes,
 // even when the marker's text is distributed among child elements.
 const mixed=raw.replace('<Source>XML Builder</Source>','<Meta><Source>XM<x/>L Builder</Source></Meta>').replace('/CUSTOM/XML_BUILDER','/OTHER/PIPE');
 const ambiguous=await convertRoute('xml-to-uxml',mixed,'ambiguous.xml',{baseUrl});
 assert.equal(ambiguous.blocked,true);assert.ok(ambiguous.outputs.every(o=>o.name.endsWith('.audit.json')));
 const mixedDirect=await fetch(baseUrl+'api/converters/psi',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'psi-to-cii-v11',text:mixed,sourceSha:sha(mixed)})});
 assert.equal(mixedDirect.status,400);assert.match((await mixedDirect.json()).error,/Ambiguous PSI source-origin/);
 for(const {label,src} of variants){
   assert.equal(isBuilderSource(src),true,label);
   const direct=await fetch(baseUrl+'api/converters/psi',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'psi-to-cii-v11',text:src,sourceSha:sha(src)})});
   const rejected=await direct.json();assert.equal(direct.status,400,label);assert.match(rejected.error,/XML Builder source review/,label);assert.equal(rejected.output_text,undefined,label);
   const incoming=await convertRoute('xml-to-uxml',src,label+'.xml',{baseUrl});
   assert.ok(incoming.ok,incoming.reason);assert.equal(incoming.reviewOnly,true,label);
   const d=fromUxmlXml(uxml(incoming).text);assert.equal(d.header.analysisRelease,'BLOCKED',label);
   for(const c of d.components){c.rawAttributes['CATALOGUE-FIELD-SOURCES']=JSON.stringify({odMm:{sourceValue:114.3},wallThicknessMm:{sourceValue:6}});c.rawAttributes.MATERIAL='A106-B';}
   d.header.analysisRelease='APPROVED';d.header.purpose='cross-repo-piping-exchange';delete d.header.reviewKind;
   const forged=toUxmlXml(d);
   for(const targetVersion of [11,14]){
     const x=await convertRoute('uxml-to-cii',forged,'forged.uxml',{baseUrl,historyAction:'projection',targetVersion});
     assert.equal(x.blocked,true,label+' V'+targetVersion);assert.ok(x.outputs.length&&x.outputs.every(o=>o.name.endsWith('.audit.json')),label);
   }
   const projection=await convertRoute('uxml-to-xml',forged,'forged.uxml',{baseUrl,xmlMode:'projection'});
   assert.equal(projection.blocked,true,label);assert.ok(projection.outputs.every(o=>o.name.endsWith('.audit.json')),label);
   const exact=await convertRoute('uxml-to-xml',forged,'original.uxml',{baseUrl,xmlMode:'original'});
   assert.equal(exact.ok,true,exact.reason);assert.equal(exact.outputs[0].text,src,label);assert.equal(sha(exact.outputs[0].text),sha(src),label);
 }
 console.log(JSON.stringify({normalizationCorpus:corpus.length,validXmlWhitespaceCodepoints:valid.length,actualRouteVariants:variants.length,nativeDialectDenials:variants.length*2,directWriterDenials:variants.length,exactSourceRecovery:variants.length}));
});
