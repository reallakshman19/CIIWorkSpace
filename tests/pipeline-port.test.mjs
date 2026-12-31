import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {
  SOURCE_REVISION,SAMPLE_TABLE_1,SAMPLE_TABLE_2,SAMPLE_TABLE_3,SAMPLE_TABLE_1_MULTISHEET,
  SAMPLE_TABLE_2_PASTE_MULTISHEET,SAMPLE_TABLE_3_PASTE_MULTISHEET,parseListPastes,
  buildPipelineReview,getReviewedXml,buildReviewCanvasModel,reviewEvidence,pipelineConverterInput,
  sendPipelineToConverter,createConfiguration
} from '../ports/pipeline/core.mjs';
import {mount} from '../ports/pipeline/index.mjs';
const sourceDir=new URL('../ports/pipeline/',import.meta.url);
const source=(s)=>new URL('source/tabs/pipeline-3d-model/pipeline-3d-model-'+s+'.js',sourceDir).href;
const gradeRaw=()=>parseListPastes({table1Text:SAMPLE_TABLE_1_MULTISHEET,table2Paste:SAMPLE_TABLE_2_PASTE_MULTISHEET,table3Paste:SAMPLE_TABLE_3_PASTE_MULTISHEET});
const positiveValues={profileId:'normal-metallic',jobName:'SYNTHETIC-TEST',issueNo:'A',caesarVersion:'14.00',branchName:'B1',lineNo:'LINE-1',
  outsideDiameterMm:100,wallThickness:6,materialNumber:106,corrosionAllowance:0,insulationThickness:0,insulationDensity:0,
  fluidDensity:100,hydroPressure:15,pressure1:10,temperature1:120,bendScreeningEnabled:false,
  emitToInputXml:true,screeningOnlyAcknowledged:true,normalFittingPolicyId:'normal-standard-elbow',normalRadiusD:1.5};
const positiveInput={table1Text:'START\t100\t200\t0\nEND\t110\t200\t0',table2Text:'0\t1\n10\t2',
  table3Text:'PM-001\t0\t0',engineeringValues:positiveValues,sourceReference:'Synthetic explicitly specified test only'};
test('pinned upstream source dependency files are byte-identical or documented adaptations',()=>{
  const manifest=JSON.parse(fs.readFileSync(new URL('source-provenance.json',sourceDir),'utf8'));
  assert.equal(manifest.revision,SOURCE_REVISION);
  for(const [path,v] of Object.entries(manifest.paths)){
    const sha=createHash('sha256').update(fs.readFileSync(new URL('source/'+path,sourceDir))).digest('hex');
    assert.equal(sha,typeof v==='string'?v:v.adoptedSha256,path);
  }
  assert.equal(Object.keys(manifest.paths).length,102);
  assert.equal(typeof mount,'function');
});
test('actual upstream three-table sample generates 63 review coordinates and gates unqualified engineering export',()=>{
  const input={table1Text:SAMPLE_TABLE_1,table2Text:SAMPLE_TABLE_2,table3Text:SAMPLE_TABLE_3};
  const before=JSON.stringify(input),r=buildPipelineReview(input);
  assert.equal(JSON.stringify(input),before);
  assert.equal(r.output.coordinateRows.length,63);
  assert.deepEqual([r.output.coordinateRows[0].x,r.output.coordinateRows[0].y,r.output.coordinateRows[0].z],[301614820,2038115000,231320]);
  assert.equal(r.exportAllowed,false);
  assert.equal(r.output.xmlText,'');
  assert.throws(()=>getReviewedXml(r),/HOLD/);
  assert.throws(()=>pipelineConverterInput(r),/HOLD/);
  assert.equal(reviewEvidence(r).authority,'REVIEW_ONLY');
});
test('actual source multisheet _LIST profile: 10 grade rows, 30 review nodes, source TABLE_2 grade Z authority',()=>{
  const raw=gradeRaw(),before=JSON.stringify(raw);const r=buildPipelineReview({mode:'profile',table1Text:SAMPLE_TABLE_1_MULTISHEET,profileRaw:raw});
  assert.equal(JSON.stringify(raw),before);
  const d=r.output.diagnostics;
  assert.equal(r.output.coordinateRows.length,30);
  assert.equal(d.elevationAuthority,'TABLE_2');
  assert.equal(d.table2Rows,10);assert.equal(d.table3LengthRows,4);assert.equal(d.table3DepthRows,2);assert.equal(d.table3MarkerRows,4);
  assert.ok(Math.abs(d.stationSlope-1)<.001);assert.ok(d.stationResidual<.05);
  assert.ok(r.output.combined.every(x=>x.z===x.grade));
  assert.ok(r.warnings.some(x=>x.code==='grade_profile_extrapolated'));
  assert.ok(r.output.coordinateText.includes('PMS-001'));assert.ok(r.output.coordinateText.includes('PMS-004'));
  assert.ok(r.output.table2XText.includes('13+621.6'));assert.ok(r.output.table3XText.includes('1.5M'));
  assert.equal(r.exportAllowed,false);
  const canvas=buildReviewCanvasModel(r.output);assert.equal(canvas.izup,1);assert.equal(canvas.nodes.length,30);
  assert.deepEqual(canvas.nodes[0].xyz,[r.output.coordinateRows[0].x,r.output.coordinateRows[0].y,r.output.coordinateRows[0].z]);
});
test('source Table3 depth text changes names without changing any global XYZ, Table2 grade edits change Z',()=>{
  const raw=gradeRaw();const build=profileRaw=>buildPipelineReview({mode:'profile',table1Text:SAMPLE_TABLE_1_MULTISHEET,profileRaw});
  const original=build(raw),marker=build({...raw,table3b:raw.table3b.replace('1.5M','2.0M')}),grade=build({...raw,table2a:raw.table2a.replace('240.17','241.17')});
  const xyz=r=>r.output.coordinateRows.map(p=>[p.x,p.y,p.z]);
  assert.deepEqual(xyz(marker),xyz(original));
  assert.ok(marker.output.coordinateText.includes('2.0M START'));
  assert.notDeepEqual(xyz(grade),xyz(original));
});
test('explicit synthetic straight pipeline source gate READY, no missing properties invented; shared converter receives absolute coordinates, names and full ledger',async()=>{
  const r=buildPipelineReview(positiveInput);
  assert.equal(r.output.configurationPlan.ready,true);
  assert.equal(r.output.orchestration.ready,true);
  assert.equal(r.exportAllowed,true,JSON.stringify(r.blockers));
  const xml=getReviewedXml(r);
  assert.match(xml,/<CAESARII[^>]+VERSION="14.00"/);
  assert.match(xml,/DIAMETER="100.000000"/);
  assert.match(xml,/WALL_THICK="6.000000"/);
  assert.match(xml,/TEMP_EXP_C1="120.000000"/);
  assert.ok(r.output.coordinateRows.some(x=>x.nodeName.includes('PM-001')));
  assert.deepEqual(r.output.coordinateRows.map(p=>p.z),[1000,2000]);
  let actual;
  await sendPipelineToConverter((text,filename,options)=>{actual={text,filename,options};},r,{exportUxml:true});
  assert.equal(actual.text,xml);
  assert.equal(actual.filename,'pipeline-3d-model.xml');
  assert.equal(actual.options.verticalAxis,'+Z');
  assert.equal(actual.options.analysisRelease,'BLOCKED');
  assert.deepEqual(actual.options.coordinateRows,r.output.inputXmlCoordinateRows);
  assert.deepEqual(actual.options.reviewCoordinateRows,r.output.coordinateRows);
  assert.equal(actual.options.identityLedgerText,r.output.identityText);
  assert.equal(actual.options.coordinateLedgerText,r.output.coordinateText);
  assert.ok(actual.options.coordinateLedgerText.includes('PM-001'));
});
test('negative controls: empty/conflicting grade, invalid route, missing source authority, overshoot gate',()=>{
  assert.throws(()=>buildPipelineReview({...positiveInput,table2Text:''}),/grade elevations required/i);
  assert.throws(()=>buildPipelineReview({...positiveInput,table2Text:'0\t1\n0\t2\n10\t2'}),/Conflicting Table 2/);
  assert.throws(()=>buildPipelineReview({...positiveInput,table1Text:'A\t1\t2\t3'}),/at least two/);
  const interior=buildPipelineReview({...positiveInput,table3Text:'PM-001\t5\t5'});
  assert.equal(interior.exportAllowed,false,'source multi-element section authority defect must remain HOLD');
  assert.ok(interior.output.coordinateRows.some(x=>x.nodeName==='PM-001'&&x.z===1500));
  const missing=buildPipelineReview({...positiveInput,sourceReference:''});
  assert.equal(missing.exportAllowed,false);
  const outside=buildPipelineReview({...positiveInput,table3Text:'PM-OUTSIDE\t15\t15'});
  assert.equal(outside.exportAllowed,false);
  assert.ok(outside.localBlockers.some(x=>x.code==='PORT_STATION_OUTSIDE_ROUTE_HOLD'));
  assert.throws(()=>buildPipelineReview({...positiveInput,mode:'profile',profileRaw:{table2a:'H(coor)\tV(coor)\t[H vs V] Length\tStation Text\tElevation Text'}}),/explicit finite/);
  assert.throws(()=>createConfiguration({foo:'bar'}),/Unknown engineering field/);
});

test('local OCR adapter binds exact selected PNG bytes and retains raw review-only proposals; no remote endpoint',async()=>{
  const {requestPipelineOcr,proposePipelineOcrTable2}=await import('../ports/pipeline/core.mjs');
  const file=new Blob([new Uint8Array([137,80,78,71,13,10,26,10])],{type:'image/png'}); 
  const sha=createHash('sha256').update(new Uint8Array(await file.arrayBuffer())).digest('hex');
  const text='Horizontal Grade Elevation\n0.00 100.00\n25.00 101.50\n50.00 103.00\n';
  const response=await requestPipelineOcr(file,{fetchRef:async(url,options)=>{
    assert.equal(url,'/api/pipeline/ocr');assert.equal(options.method,'POST');const body=JSON.parse(options.body);
    assert.equal(body.sourceSha,sha);assert.equal(body.mime,'image/png');
    assert.deepEqual(Buffer.from(body.imageBase64,'base64'),Buffer.from(await file.arrayBuffer()));
    return {ok:true,json:async()=>({text,source_sha256:sha,authority:'OCR_REVIEW_ONLY'})};
  }});
  assert.equal(response.text,text);assert.equal(response.authority,'OCR_REVIEW_ONLY');
  const proposal=proposePipelineOcrTable2(response.text);
  assert.deepEqual(proposal.rows.map(x=>[x.horizontal,x.elevation]),[[0,100],[25,101.5],[50,103]]);
  assert.equal(proposal.authority,'OCR_REVIEW_ONLY');
  const source=proposePipelineOcrTable2('0+019.0 [230.82\n0+1051 [23168');
  assert.deepEqual(source.rows.map(x=>[x.horizontal,x.elevation]),[[19,230.82],[105.1,231.68]]);
  assert.throws(()=>proposePipelineOcrTable2('bad text\n0 100 100'),/station\/elevation/);
  await assert.rejects(requestPipelineOcr(file,{fetchRef:async()=>({ok:true,json:async()=>({text,source_sha256:'bad',authority:'OCR_REVIEW_ONLY'})})}),/digest\/authority mismatch/);
});

test('shared native InputXML↔UXML converter preserves actual positive source ledger, +Z coordinates, endpoint names and raw XML exactly',async()=>{
  const {convertRoute,fromUxmlXml,toUxmlXml}=await import('../ports/converters/core.mjs');
  const review=buildPipelineReview(positiveInput),p=pipelineConverterInput(review);
  const result=await convertRoute('xml-to-uxml',p.text,p.filename,p.options);
  assert.equal(result.ok,true,result.reason);
  const uxml=result.outputs.find(o=>o.name.endsWith('.uxml')).text,doc=fromUxmlXml(uxml);
  assert.equal(doc.header.coordinateBasis,'ABSOLUTE_SOURCE_COORDINATES');
  assert.equal(doc.header.analysisRelease,'BLOCKED');
  assert.equal(doc.header.axes.stored.up,'+Z');
  assert.deepEqual(doc.anchors.map(a=>[a.nodeNumber,a.nodeLabel,...[a.point.x,a.point.y,a.point.z]]),
    review.output.inputXmlCoordinateRows.map(r=>[String(r.nodeNumber),r.nodeName,r.x,r.y,r.z]));
  const native=doc.sources.find(s=>s.id==='INPUTXML-ORIGINAL');
  const ledger=doc.sources.find(s=>s.id==='INPUTXML-COORDINATE-IDENTITY-LEDGER');
  assert.equal(native.sourceText,p.text);
  const witness=JSON.parse(ledger.sourceText);
  assert.deepEqual(witness.coordinateRows,p.options.coordinateRows);
  assert.deepEqual(witness.reviewCoordinateRows,p.options.reviewCoordinateRows);
  assert.equal(witness.identityLedgerText,p.options.identityLedgerText);
  assert.equal(witness.coordinateLedgerText,p.options.coordinateLedgerText);
  const recovery=await convertRoute('uxml-to-xml',uxml,'pipeline.uxml',{xmlMode:'original'});
  assert.equal(recovery.ok,true,recovery.reason);
  assert.equal(recovery.outputs.find(o=>o.name.endsWith('.input.xml')).text,p.text);
  const changed=structuredClone(p.options);changed.coordinateRows[1].z+=1;
  const refused=await convertRoute('xml-to-uxml',p.text,p.filename,changed);
  assert.equal(refused.ok,false);
  assert.match(refused.reason,/DELTA mismatch|coordinate/i);
});

test('native CAD source precision/batch preview, snapping, markup, exact review measurements and catalogue gate',async()=>{
 const c=await import('../ports/pipeline/cad.mjs'),raw=gradeRaw();
 const before=JSON.stringify(raw),profile=c.profileCadRows(raw);
 const first=profile.find(r=>r.sourceTable==='table2a'),second=profile.find(r=>r.sourceTable==='table2a'&&r.id!==first.id);
 const edit=c.proposeProfileCadEdit(raw,{action:'batch-elevation',ids:[first.id,second.id],y:'@0.25'});
 assert.equal(JSON.stringify(raw),before);
 assert.equal(edit.selectedAfter[0].elevationValue,first.elevationValue+.25);
 assert.equal(edit.selectedAfter[1].elevationValue,second.elevationValue+.25);
 assert.throws(()=>c.proposeProfileCadEdit(raw,{action:'batch-elevation',ids:[first.id,'table3c-0001'],y:'1'}),/only Table 2A/);
 assert.throws(()=>c.proposeProfileCadEdit(raw,{action:'delete',ids:profile.filter(r=>r.sourceTable==='table2a').map(r=>r.id)}),/station authority minimum/);
 const snap=c.snapReviewGrade(raw,{x:first.stationValue,y:first.elevationValue+.02,aperture:.1,modes:['endpoint']});
 assert.equal(snap.candidate.sourceIds[0],first.id);assert.equal(snap.acquiredWorldPoint.y,first.elevationValue);
 const markup=c.createReviewMarkup('synthetic-source-fingerprint');
 c.markupAddDimension(markup,{first:{x:1,y:2},second:{x:4,y:6}});
 c.markupAddNote(markup,{x:1,y:2,text:'Review only'});
 const saved=JSON.parse(c.exportReviewMarkup(markup));assert.equal(saved.dimensions[0].measurementAuthority,'PRESENTATION_ONLY');assert.equal(saved.annotations[0].text,'Review only');
 const r=buildPipelineReview(positiveInput),measurement=c.measureReviewNodes(r.output,100,110);
 assert.deepEqual(measurement.delta,[10000,0,1000]);assert.equal(measurement.length,Math.hypot(10000,1000));
 const bad=c.inspectCatalogueBundle({approvedCatalogRegistry:{source:{sha256:'x'}}});
 assert.equal(bad.ready,false);assert.throws(()=>buildPipelineReview({...positiveInput,catalogueBundle:{approvedCatalogRegistry:{source:{sha256:'a'.repeat(64)}}}}),/Catalogue source authority HOLD/);
});

test('PA01 positional source numbers and numeric labels retain physical XYZ and source rows',()=>{
  const r=buildPipelineReview({...positiveInput,table1Text:'100\t100\t200\t0\n110\t100\t210\t0',table2Text:'0\t+1e2\n1e1\t2E2',table3Text:'123\t0\t0'});
  assert.equal(r.exportAllowed,true);
  assert.deepEqual(r.output.coordinateRows.map(p=>[p.x,p.y,p.z]),[[100000,200000,100000],[100000,210000,200000]]);
  assert.deepEqual(r.output.table1Points.map(p=>p.label),['100','110']);
  assert.match(getReviewedXml(r),/DELTA_Y="10000\.000000"/);
  for(const bad of ['0x10','Infinity','1e309','1,000','12mm'])assert.throws(()=>buildPipelineReview({...positiveInput,table2Text:'0\t'+bad+'\n10\t2'}),/malformed explicit/);
  assert.throws(()=>buildPipelineReview({...positiveInput,table1Text:'A\t0\t0\t0\nB\t10\t0\t0\nC invalid row'}),/malformed explicit/);
  const {table1Points}=r.output;
  assert.equal(table1Points[0].rawLine,'100\t100\t200\t0');
  assert.equal(buildPipelineReview({...positiveInput,table3Text:'PM-001\t5\t0'}).exportAllowed,false);
});
test('PA02 provenance belongs only to matching mode and exact raw inputs',()=>{
  const raw=gradeRaw(),w={table1Text:SAMPLE_TABLE_1_MULTISHEET,profileRaw:Object.fromEntries(['table2a','table3a','table3b','table3c'].map(k=>[k,raw[k]])),warnings:['LIST witness']};
  const base={mode:'profile',table1Text:SAMPLE_TABLE_1_MULTISHEET,profileRaw:raw,listSourceEvidence:w};
  const good=buildPipelineReview(base);
  assert.deepEqual(good.sourceInput.listSourceEvidence,w);
  assert.ok(good.warnings.some(x=>x.code==='PORT_LIST_PARSE_REVIEW'));
  const stale=buildPipelineReview({...base,profileRaw:{...raw,table2a:raw.table2a.replace('240.17','241.17')}});
  assert.equal(stale.sourceInput.listSourceEvidence,null);
  assert.ok(!stale.warnings.some(x=>x.code==='PORT_LIST_PARSE_REVIEW'));
  const legacy=buildPipelineReview({...positiveInput,listSourceEvidence:w,ocrSourceEvidence:{table2Text:'wrong'}});
  assert.equal(legacy.sourceInput.listSourceEvidence,null);assert.equal(legacy.sourceInput.ocrSourceEvidence,null);
});
test('PA01 profile grade numeric field is exact or explicitly rejected, not truncated',()=>{
  const raw=gradeRaw(),build=table2a=>buildPipelineReview({mode:'profile',table1Text:SAMPLE_TABLE_1_MULTISHEET,profileRaw:{...raw,table2a}});
  const expected=build(raw.table2a),scientific=build(raw.table2a.replace('240.17','2.4017e2'));
  assert.deepEqual(scientific.output.coordinateRows.map(p=>[p.x,p.y,p.z]),expected.output.coordinateRows.map(p=>[p.x,p.y,p.z]));
  assert.throws(()=>build(raw.table2a.replace('240.17','0x10')),/Malformed profile numeric/);
});

test('PA01 CAD point format retains exponent coordinates and exact original physical source row',()=>{
  const raw='  Constant width 0.3\n\n  at point X= +1e2 Y= 2e2 Z= 0\n  at point X= 1e2 Y= 2.1e2 Z= 0';
  const r=buildPipelineReview({...positiveInput,table1Text:raw});
  assert.deepEqual(r.output.coordinateRows.map(x=>[x.x,x.y,x.z]),[[100000,200000,1000],[100000,210000,2000]]);
  assert.equal(r.output.table1Points[0].lineIndex,2);
  assert.equal(r.output.table1Points[0].rawLine,raw.split('\n')[2]);
  assert.throws(()=>buildPipelineReview({...positiveInput,table1Text:raw.replace('Z= 0','Z= 0x10')}),/Malformed AutoCAD/);
});

test('independent pipeline numeric boundary replay: raw underflow, fractional code, reserved unset and exact positive exponent controls',()=>{
 for(const [key,values] of Object.entries({materialNumber:['106.00000000000000000001','105.99999999999999999999','0x6A','9007199254740993'],wallThickness:['1e-1000','1e-10'],fluidDensity:['1e-1000','1e-10'],temperature1:['-1.010100','-1.0101001'],pressure1:['1e-1000']}))for(const v of values){
   const r=buildPipelineReview({...positiveInput,engineeringValues:{...positiveValues,[key]:v}});
   assert.equal(r.exportAllowed,false,`${key}=${v}`);assert.throws(()=>getReviewedXml(r),/HOLD/);
 }
 assert.throws(()=>buildPipelineReview({...positiveInput,table2Text:'0\t1e-1000\n10\t2'}),/malformed explicit/);
 assert.throws(()=>buildPipelineReview({...positiveInput,table1Text:'START\t1e-1000\t200\t0\nEND\t110\t200\t0'}),/malformed explicit/);
 const positive=buildPipelineReview({...positiveInput,engineeringValues:{...positiveValues,materialNumber:'1.06e2',fluidDensity:'1e2',pressure1:'0',temperature1:'0'}});
 assert.equal(positive.exportAllowed,true);assert.match(getReviewedXml(positive),/MATERIAL_NUM="106.000000"/);assert.match(getReviewedXml(positive),/PRESSURE1="0.000000"/);assert.match(getReviewedXml(positive),/TEMP_EXP_C1="0.000000"/);
});


test('PR12-IR-01 every admitted table syntax consumes positional rows and rejects malformed/mixed inputs',()=>{
 for(const src of ['0 1\n10 2','0 | 1\n10 | 2','0,1\n10,2']){const r=buildPipelineReview({...positiveInput,table2Text:src});assert.equal(r.exportAllowed,true);assert.deepEqual(r.output.coordinateRows.map(p=>p.z),[1000,2000]);}
 for(const src of ['0 0x10\n10 2','0 12mm\n10 2','0 1e-1000\n10 2','0 1\n5 NaN\n10 2','at point X=0 Y=1 Z=0\n5\t100\nat point X=10 Y=1 Z=0','0,1\n10 2','0 | 1 | 2\n10 | 2','0 1\n10 2 extra','at point X=0 Y=1 Z=0\nradius 0x10\nat point X=10 Y=1 Z=0'])assert.throws(()=>buildPipelineReview({...positiveInput,table2Text:src}),/malformed|mixed|Malformed|Incomplete/i);
 for(const src of ['100 | 100 | 200 | 0\n110 | 100 | 210 | 0','100,100,200,0\n110,100,210,0','100 100 200 0\n110 100 210 0']){const r=buildPipelineReview({...positiveInput,table1Text:src});assert.equal(r.exportAllowed,true);assert.deepEqual(r.output.coordinateRows.map(p=>[p.x,p.y,p.z]),[[100000,200000,1000],[100000,210000,2000]]);}
 for(const src of ['START 100 200 0\nBAD NaN 205 0\nEND 110 200 0','START | 100 | 200 | 0\nBAD | 101 | 205 | 12mm\nEND | 110 | 200 | 0','at point X=100 Y=200 Z=0\nBAD 105 200 0\nat point X=110 Y=200 Z=0'])assert.throws(()=>buildPipelineReview({...positiveInput,table1Text:src}),/malformed|mixed/i);
 for(const src of ['PM-001 0x0 0','PM-001 1e-1000 0','PM-001 0 0\nBAD NaN 0','PM-001 | 0 | 0 | 1'])assert.throws(()=>buildPipelineReview({...positiveInput,table3Text:src}),/malformed/);
});

test('PR12-IR-02 Engineering JSON lexical admission and duplicate keys before Number; actual raw source core route',async()=>{
 const {parseEngineeringJson}=await import('../ports/pipeline/source-json.mjs');
 const raw=idx=>`{"sections":[{"analysisSectionId":"AS1","startElementIndex":${idx},"profileId":"normal-metallic","outsideDiameterMm":100,"boundaryAuthority":"USER_SETTINGS_UI","boundarySourceReference":"Synthetic explicitly specified test only","sourceAuthority":"USER_SETTINGS_UI","sourceReference":"Synthetic explicitly specified test only"}]}`;
 for(const idx of ['0','0e-1000','-0','0.0']){const r=buildPipelineReview({...positiveInput,engineeringExtraJson:raw(idx)});assert.equal(r.exportAllowed,true);assert.equal(r.sourceInput.engineeringExtraJson,raw(idx));}
 for(const idx of ['1e-1000','-1e-1000','"1e-1000"','0.000000000000000000001','0.999999999999999999999','9007199254740993'])assert.throws(()=>buildPipelineReview({...positiveInput,engineeringExtraJson:raw(idx)}),/JSON|integer/);
 for(const src of ['{"sections":[{"startElementIndex":0,"startElementIndex":1}]}','{"startElementIndex":0,"startElement\\u0049ndex":1}','{"materialNumber":106.00000000000000000001}','{"bendTypeCode":1.00000000000000000001}','{"wallThickness":1e-1000}','{"fluidDensity":1e-10}','{"pressure1":-1.0101}','{"startElementIndex":0,"other":1e1000}','{"materialNumber":106,"materialCode":177}','{"pressure1":10,"p1":20}'])assert.throws(()=>parseEngineeringJson(src),/source JSON/);
 assert.deepEqual(parseEngineeringJson('{"materialNumber":1.06e2,"bendTypeCode":1e0,"wallThickness":6,"fluidDensity":0,"startElementIndex":1e0}'),{materialNumber:106,bendTypeCode:1,wallThickness:6,fluidDensity:0,startElementIndex:1});
 assert.deepEqual(parseEngineeringJson('{"sourceReference":"1e-1000 text","section":{"value":0e-1000}}'),{sourceReference:'1e-1000 text',section:{value:0}});
});


test('PR12-IR-01 LIST structured source rejects arbitrary mixed rows and malformed typed grade text',()=>{
 const base={table1Text:SAMPLE_TABLE_1_MULTISHEET,table2Paste:SAMPLE_TABLE_2_PASTE_MULTISHEET,table3Paste:SAMPLE_TABLE_3_PASTE_MULTISHEET};
 for(const text of [base.table2Paste.replace('240.17','1e-1000'),base.table2Paste.replace('240.17','12mm'),base.table2Paste.replace('240.17','0x10'),base.table2Paste+'\n5 100'])assert.throws(()=>parseListPastes({...base,table2Paste:text}),/Malformed LIST|mixed LIST/);
 assert.equal(parseListPastes(base).table2Rows.length,10);
});

test('PR12 residual IR-01 CAD segment evidence: strict rows, signed bulge, radius, sweep, center and export gate',async()=>{
 const {parseTable2}=await import(source('geometry'));
 const pts=(m='',tail='')=>'at point X=0 Y=1 Z=0\n'+(m?m+'\n':'')+'at point X=10 Y=1 Z=0'+(tail?'\n'+tail:'');
 const hold=[
  pts('bulge 1'),pts('bulge -1'),'at point X=0 Y=1 Z=0\nbulge 1\nat point X=8 Y=7 Z=0',
  pts('bulge 1\nbulge 0'),pts('','bulge 1'),pts('bulge 1\nradius 10\nstart angle 0\nend angle 57.29577951308232'),
  pts().replace('at point X=0','BAD 37 at point X=0'),
  pts('bulge 0\nradius 5\nstart angle 0\nend angle 180'),pts('radius 5'),
  pts('bulge 1\nradius 5\nradius 5\nstart angle 0\nend angle 180'),
  pts('bulge 1\nradius 5\nstart angle 180\nend angle 0\ncenter point, X=5 Y=2 Z=0'),
  pts('bulge 1\nradius 5\nstart angle 180\nend angle 0\ncenter point, X=5 Y=1 Z=0\ncenter point, X=5 Y=1 Z=0'),
  pts('bulge 1\nradius 5\nstart angle 180\nend angle 0\ncenter point, X=5 Y=1 Z=0').replace('X=10 Y=1 Z=0','X=10 Y=1 Z=1'),
  'bulge 0\n'+pts(),pts('','bulge 0'), 'Closed\n'+pts(),pts('','center point, X=5 Y=1 Z=0'),
  pts('bulge 1\nradius 5\nstart angle 180\nend angle 0\ncenter point, X=5 Y=1 Z=0').replace('start angle 180','start angle 0'),
  'length 15.708\n'+pts('bulge 0'),'length 10\nlength 10\n'+pts(),pts('bulge 1\nradius 5\nstart angle 0\nend angle 540'),pts('bulge 1\nradius 6\nstart angle 0\nend angle 180')];
 for(const src of hold)assert.throws(()=>buildPipelineReview({...positiveInput,table2Text:src}),/Malformed/i,src);
 assert.throws(()=>buildPipelineReview({...positiveInput,table1Text:'BAD 37 at point X=0 Y=0 Z=0\nat point X=10 Y=0 Z=0'}),/Malformed/);
 const straight=buildPipelineReview({...positiveInput,table2Text:pts('bulge 0')});
 assert.equal(straight.exportAllowed,true);
 for(const middle of [
  'bulge 1\nradius 5\nstart angle 180\nend angle 0',
  'bulge 1\nradius 5\nstart angle 180\nend angle 0\ncenter point, X=5 Y=1 Z=0',
  'bulge -1\nradius 5\nstart angle 180\nend angle 0\ncenter point, X=5 Y=1 Z=0'
 ]){
  const raw=pts(middle),rows=parseTable2(raw);
  assert.equal(rows[1].horizontal,15.708);
  assert.equal(rows[1].segmentSource.arc.radius.rawLine,'radius 5');
  assert.equal(rows[1].segmentSource.arc.bulge.value,Number(middle.split('\n')[0].split(' ')[1]));
  const r=buildPipelineReview({...positiveInput,table2Text:raw});
  assert.equal(r.exportAllowed,false);assert.throws(()=>getReviewedXml(r),/HOLD/);
 }
 const exact='length 15.708\n'+pts('bulge 1\nradius 5\nstart angle 180\nend angle 0');
 const fit=buildPipelineReview({...positiveInput,table1Text:'START\t100\t200\t0\nEND\t115.708\t200\t0',table2Text:exact});
 assert.equal(fit.exportAllowed,true);assert.equal(fit.sourceInput.table2Text,exact);
 const major=pts('bulge 2\nradius 6.25\nstart angle 0\nend angle 253.73979529168804');
 assert.equal(parseTable2(major)[1].horizontal,27.679);
 const varying='at point X=0 Y=1 Z=0\nbulge 1\nradius 5\nstart angle 0\nend angle 180\nat point X=8 Y=7 Z=0';
 const rr=buildPipelineReview({...positiveInput,table2Text:varying});
 assert.equal(rr.exportAllowed,false);assert.equal(rr.output.coordinateRows.find(p=>p.x===110000).z,4820);
});

test('PR12 IR-01-R2 CAD route source transaction, metadata custody and legacy/profile export gate',async()=>{
 const {parseTable1,groupPointsIntoSheets}=await import(source('geometry'));
 const points='at point X=100 Y=200 Z=0\nat point X=110 Y=200 Z=0';
 const raw='LWPOLYLINE Layer: "Route"\nSpace: Model space\nHandle = abc\nOpen\nlength 10\n\n'+points;
 const r=buildPipelineReview({...positiveInput,table1Text:raw});
 assert.equal(r.exportAllowed,true);
 assert.deepEqual(r.output.coordinateRows.map(p=>[p.x,p.y,p.z]),[[100000,200000,1000],[110000,200000,2000]]);
 const sheets=reviewEvidence(r).table1RouteSheets;
 assert.equal(sheets.length,1);assert.equal(sheets[0].meta.sourceFields.entity.rawLine,'LWPOLYLINE Layer: "Route"');
 assert.equal(sheets[0].meta.sourceFields.status.value,'OPEN');
 assert.equal(sheets[0].meta.sourceFields.length.rawLine,'length 10');
 assert.equal(sheets[0].meta.measuredHorizontalLength,10);
 assert.equal(sheets[0].coordinateSourceRows[0].lineIndex,6);
 assert.equal(sheets[0].coordinateSourceRows[0].rawLine,points.split('\n')[0]);
 const invalid=['Closed\nlength 20\n'+points,'Closed\nlength 20\n\n'+points,
  'Open\nlength 10\nlength 20\n'+points,
  'LWPOLYLINE Layer: "A"\nOpen\nat point X=100 Y=200 Z=0\nLWPOLYLINE Layer: "B"\nOpen\nat point X=110 Y=200 Z=0',
  'LWPOLYLINE Layer: "A"\nat point X=100 Y=200 Z=0\n\nLWPOLYLINE Layer: "B"\nat point X=110 Y=200 Z=0',
  'Open\nOpen\n'+points,'Open\nlength 0\n'+points,points+'\nlength 10',points+'\n\nlength 10','BAD 37 '+points,
  'Open\nlength 10\narea 1\narea 1\n'+points,'Open\n'+points.replace('X=110','X=100'),
  'Open\nlength 10\n'+points.replace('at point X=110','bulge 1\nat point X=110')];
 for(const sourceText of invalid)assert.throws(()=>buildPipelineReview({...positiveInput,table1Text:sourceText}),/Malformed AutoCAD/,sourceText);
 for(const sourceText of ['Open\nlength 100\n'+points,'Open\nlength 10.0001\n'+points,points.replace('X=110 Y=200 Z=0','X=110 Y=200 Z=1')]){
  const held=buildPipelineReview({...positiveInput,table1Text:sourceText});
  assert.equal(held.exportAllowed,false);assert.ok(held.localBlockers.some(x=>/PORT_ROUTE_(LENGTH|PLANE)_REVIEW_HOLD/.test(x.code)));assert.throws(()=>getReviewedXml(held),/HOLD/);assert.throws(()=>pipelineConverterInput(held),/HOLD/);
 }
 const blocks='Open\nlength 5\nat point X=100 Y=200 Z=0\nat point X=105 Y=200 Z=0\n\nOpen\nlength 5\nat point X=0 Y=0 Z=0\nat point X=5 Y=0 Z=0';
 const held=buildPipelineReview({...positiveInput,table1Text:blocks});
 assert.equal(held.exportAllowed,false);assert.ok(held.localBlockers.some(x=>x.code==='PORT_ROUTE_SHEET_REVIEW_HOLD'));assert.equal(groupPointsIntoSheets(parseTable1(blocks)).length,2);
 assert.throws(()=>getReviewedXml(held),/HOLD/);
 const multi=buildPipelineReview({...positiveInput,mode:'profile',table1Text:SAMPLE_TABLE_1_MULTISHEET,profileRaw:gradeRaw()});
 assert.equal(multi.output.coordinateRows.length,30);assert.equal(multi.exportAllowed,false);
 assert.ok(multi.localBlockers.some(x=>x.code==='PORT_ROUTE_LENGTH_REVIEW_HOLD'));
 assert.ok(multi.localBlockers.some(x=>x.code==='PORT_ROUTE_SHEET_REVIEW_HOLD'));
 assert.equal(reviewEvidence(multi).table1RouteSheets.length,2);
 assert.ok(Math.abs(reviewEvidence(multi).table1RouteSheets[0].meta.measuredHorizontalLength-511.101439)<1e-6);
});
