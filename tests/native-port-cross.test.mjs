import {test,before,after} from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as names from '../ports/names/core.mjs';
import {convertRoute,outputBytes} from '../ports/converters/core.mjs';
import {inspectNativeProfile} from '../core/native-profile.mjs';
import {extractHistory} from '../vendor/converters/tabs/model-converters/history/embedded.js';
const fixture=path=>new Uint8Array(fs.readFileSync(new URL('../'+path,import.meta.url)));
const text=b=>new TextDecoder().decode(b);
let server,baseUrl;
before(async()=>{
 const root=fileURLToPath(new URL('..',import.meta.url));
 server=spawn(process.env.PYTHON??'python',['launch_preview.py','--port','8129','--no-open'],{cwd:root,stdio:['ignore','pipe','pipe']});
 const [line]=await once(server.stdout,'data');baseUrl=String(line).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(baseUrl);
});
after(()=>server?.kill());

for(const [path,old,version] of [['benchmarks/compare-source/BM_CII_SOURCE.CII','PS-OLD1',11],['benchmarks/private/BM_CII.CII','PS-123',14]]){
 test('Cross-tab name editing → embedded UXML → exact new native CII v'+version,async()=>{
  const bytes=fixture(path),t=await names.loadNameSource(bytes,'BM.CII');
  const rules=[{...names.newRule(),find:old,replace:'NATIVE_PORT_REVIEW'}];
  const plan=await names.generateNormal(t,rules);
  const n=await names.validateNormal(t,rules,plan,plan.claims.map(c=>c.id));
  const u=await convertRoute('cii-to-uxml',n.bytes,'BM-renamed.CII',{baseUrl});
  assert.ok(u.ok,u.reason??JSON.stringify(u.logs));const primary=u.outputs.find(x=>/\.uxml$/i.test(x.name));
  assert.ok(primary);assert.ok(await extractHistory(primary.text));
  const c=await convertRoute('uxml-to-cii',outputBytes(primary),primary.name,{targetVersion:version,historyAction:'unchanged',baseUrl});
  assert.ok(c.ok,c.reason??JSON.stringify(c.logs));const restored=c.outputs.find(x=>/\.cii$/i.test(x.name));assert.ok(restored);
  assert.deepEqual(outputBytes(restored),n.bytes);
  const pre=inspectNativeProfile(text(bytes)),post=inspectNativeProfile(text(n.bytes));
  assert.deepEqual(pre.elements.map(e=>[e.from,e.to,e.delta]),post.elements.map(e=>[e.from,e.to,e.delta]));
  assert.deepEqual(t.bytes,bytes);assert.equal(await names.sha256(t.bytes),t.hash);
  console.log('Cross-port',version,primary.name,'original input',t.hash,'edited CII',await names.sha256(n.bytes));
 });
}

test('XML Builder source pipe/rigid demo → source-backed UXML → exact PSI source recovery',async()=>{
 const {buildXmlBuilder,SAMPLE}=await import('../ports/xml-builder/builder.mjs');
 const built=buildXmlBuilder(SAMPLE,{buildInputXml:false});
 const x=await convertRoute('xml-to-uxml',built.psiXmlText,'builder.xml',{baseUrl});
 assert.ok(x.ok,x.reason??JSON.stringify(x.logs));const u=x.outputs.find(o=>o.name.endsWith('.uxml'));assert.ok(u);
 const {fromUxmlXml}=await import('../ports/converters/core.mjs');const d=fromUxmlXml(u.text);
 assert.equal(d.segments.length,2);assert.equal(d.supports.length,1);assert.ok(d.components.some(c=>c.type==='RIGID'));
 assert.deepEqual(d.anchors.find(a=>a.nodeNumber==='100').point,{x:200000,y:-1098000,z:101000});
 assert.deepEqual(d.anchors.find(a=>a.nodeNumber==='110').point,{x:200500,y:-1098000,z:101000});
 assert.deepEqual(d.anchors.find(a=>a.nodeNumber==='120').point,{x:200750,y:-1098000,z:101000});
 assert.equal(d.supports[0].restraint.frictionCoefficient,.3);
 const recovered=await convertRoute('uxml-to-xml',outputBytes(u),u.name,{baseUrl});
 assert.ok(recovered.ok,recovered.reason??JSON.stringify(recovered.logs));
 const psi=recovered.outputs.find(o=>/\.xml$/i.test(o.name)&&!/uxml/i.test(o.name))??recovered.outputs.find(o=>/\.xml$/i.test(o.name));
 assert.ok(psi);assert.equal(psi.text,built.psiXmlText);
});

test('Pipeline absolute coordinate and marker ledger → InputXML → UXML → exact original InputXML',async()=>{
 const {buildPipelineReview,pipelineConverterInput}=await import('../ports/pipeline/core.mjs');
 const values={profileId:'normal-metallic',jobName:'SYNTHETIC-TEST',issueNo:'A',caesarVersion:'14.00',branchName:'B1',lineNo:'LINE-1',outsideDiameterMm:100,wallThickness:6,materialNumber:106,corrosionAllowance:0,insulationThickness:0,insulationDensity:0,fluidDensity:100,hydroPressure:15,pressure1:10,temperature1:120,bendScreeningEnabled:false,emitToInputXml:true,screeningOnlyAcknowledged:true,normalFittingPolicyId:'normal-standard-elbow',normalRadiusD:1.5};
 const r=buildPipelineReview({table1Text:'START\t100\t200\t0\nEND\t110\t200\t0',table2Text:'0\t1\n10\t2',table3Text:'PM-001\t0\t0',engineeringValues:values,sourceReference:'Synthetic explicitly specified test only'});
 assert.equal(r.exportAllowed,true);
 const p=pipelineConverterInput(r,{exportUxml:true});
 const u=await convertRoute('xml-to-uxml',p.text,p.filename,{...p.options,baseUrl});
 assert.ok(u.ok,u.reason??JSON.stringify(u.logs));assert.equal(u.reviewOnly,true);
 const a=u.outputs.find(x=>x.name.endsWith('.uxml'));assert.ok(a);
 const {fromUxmlXml}=await import('../ports/converters/core.mjs');const d=fromUxmlXml(a.text);
 assert.equal(d.header.analysisRelease,'BLOCKED');assert.equal(d.segments.length,1);
 assert.deepEqual(d.anchors.find(x=>x.nodeNumber==='100').point,{x:100000,y:200000,z:1000});
 assert.deepEqual(d.anchors.find(x=>x.nodeNumber==='110').point,{x:110000,y:200000,z:2000});
 assert.equal(d.anchors.find(x=>x.nodeNumber==='100').nodeLabel,'START / PM-001');
 const ledger=JSON.parse(d.sources.find(x=>x.id==='INPUTXML-COORDINATE-IDENTITY-LEDGER').sourceText);
 assert.deepEqual(ledger.coordinateRows,p.options.coordinateRows);assert.deepEqual(ledger.reviewCoordinateRows,p.options.reviewCoordinateRows);
 assert.equal(ledger.identityLedgerText,p.options.identityLedgerText);assert.equal(ledger.coordinateLedgerText,p.options.coordinateLedgerText);
 const restored=await convertRoute('uxml-to-xml',outputBytes(a),a.name,{baseUrl});
 assert.ok(restored.ok,restored.reason??JSON.stringify(restored.logs));assert.equal(restored.outputs.find(x=>x.name.endsWith('.input.xml')).text,p.text);
 const bad=await convertRoute('xml-to-uxml',p.text,p.filename,{...p.options,coordinateRows:p.options.coordinateRows.map((x,i)=>i===0?{...x,z:x.z+1}:x),baseUrl});assert.equal(bad.ok,false);assert.ok(!bad.outputs.some(x=>x.name.endsWith('.uxml')));
 const c=await convertRoute('uxml-to-cii',outputBytes(a),a.name,{historyAction:'projection',targetVersion:14,baseUrl});assert.equal(c.ok,false);assert.ok(!c.outputs.some(x=>/\.cii$/i.test(x.name)));
});
