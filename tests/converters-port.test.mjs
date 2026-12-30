import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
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
