import {replayR4} from './uxml-r4-browser-replay.mjs';
import {replayR5} from './uxml-r5-browser-replay.mjs';
import {replayR6} from './uxml-r6-browser-replay.mjs';
import {replayR7} from './uxml-r7-browser-replay.mjs';
import {replayR8} from './uxml-r8-browser-replay.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {sampleUxml} from '../ports/uxml-review/sample.mjs';
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {fromUxmlXml} from '../vendor/converters/vendor/from-uxml-xml.js';
const root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn(process.env.PYTHON??'python',['launch_preview.py','--port','8165','--no-open'],{cwd:root,stdio:['ignore','pipe','pipe']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(url)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url())});
 await page.goto(url);await page.locator('[data-tab="uxml-compare"]').click();let panel=page.locator('[data-port="uxml-compare"]');const id=(p,s)=>p.locator('[data-id="'+s+'"]');
 await id(panel,'sample').click();await panel.getByText('Sample-B.uxml',{exact:false}).waitFor();
 const endpoint=(side,text)=>panel.locator('.ux-endpoint[data-side="'+side+'"]').filter({hasText:text});
 await endpoint('A','· PIPE (3)').click();await endpoint('B','· PIPE (3)').click();
 await panel.getByText('PIPE → PIPE · 1:1',{exact:false}).waitFor();assert.equal(await panel.locator('.ux-line').count(),1);
 await panel.locator('[data-stage="geometry"]').click();
 await id(panel,'objA').selectOption({label:'A-C1'});await id(panel,'objB').selectOption({label:'B-C1'});await id(panel,'pair').click();
 await panel.getByText('1 object pairs',{exact:false}).waitFor();assert.equal(await panel.locator('svg line[aria-label="Remove confirmed pair"]').count(),1);
 await panel.locator('.ux-geometry svg').hover();await page.mouse.wheel(0,-1000);assert.equal(await panel.locator('svg line[aria-label="Remove confirmed pair"]').count(),1);
 await panel.locator('[data-stage="fields"]').click();await endpoint('A','/name [object').click();await endpoint('B','/name [object').click();
 await panel.getByText('/name → /name',{exact:false}).waitFor();
 await page.locator('[data-tab="uxml-transfer"]').click();panel=page.locator('[data-port="uxml-transfer"]');
 await id(panel,'generate').click();await panel.getByRole('cell',{name:'METADATA_COPY_REVIEW',exact:true}).waitFor();await id(panel,'all').click();assert.ok(await id(panel,'copy').isDisabled());await id(panel,'ack').check();await id(panel,'copy').click();await id(panel,'download').waitFor();
 const download=async btn=>{const p=page.waitForEvent('download');await id(panel,btn).click();return fs.readFile(await (await p).path(),'utf8')};
 const out=await download('download'),undo=await download('undo');assert.equal(undo,sampleUxml('B'));const post=fromUxmlXml(out,{now:'2026-01-01T00:00:00Z'}),pre=fromUxmlXml(undo,{now:'2026-01-01T00:00:00Z'});pre.components[0].name='Source route item 1';assert.deepEqual(post,pre);
 await page.locator('[data-tab="uxml-compare"]').click();panel=page.locator('[data-port="uxml-compare"]');assert.equal(await panel.locator('.ux-line').count(),1);
 await endpoint('A','/derived/engineeringAttributes/TEMPERATURE-1').click();await endpoint('B','/derived/engineeringAttributes/TEMPERATURE-1').click();
 await panel.locator('[data-stage="types"]').click();await endpoint('A','/UXML/Supports/Item').click();await endpoint('B','/UXML/Supports/Item').click();await panel.getByText('Supports → Supports · 1:1',{exact:false}).waitFor();
 await panel.locator('[data-stage="geometry"]').click();await id(panel,'objA').selectOption({label:'A-REST'});await id(panel,'objB').selectOption({label:'B-REST'});await id(panel,'pair').click();
 await panel.locator('[data-stage="fields"]').click();await endpoint('A','/restraint/frictionCoefficient [object').click();await endpoint('B','/restraint/frictionCoefficient [object').click();
 await page.locator('[data-tab="uxml-transfer"]').click();panel=page.locator('[data-port="uxml-transfer"]');await id(panel,'generate').click();await panel.getByRole('cell',{name:/^SUPPORT_LAW_COPY_REVIEW/}).waitFor();await id(panel,'all').click();assert.ok(await id(panel,'copy').isDisabled());await id(panel,'ack').check();await id(panel,'copy').click();await id(panel,'download').waitFor();const combined=fromUxmlXml(await download('download'));assert.equal(combined.supports[0].restraint.frictionCoefficient,.3);assert.equal(combined.components[0].derived.engineeringAttributes['TEMPERATURE-1'],100);assert.equal(combined.header.uxmlTransferReview.authority,'ORIGINAL_RECOVERY_ONLY');
 await page.locator('[data-tab="uxml-compare"]').click();panel=page.locator('[data-port="uxml-compare"]');

 // Independent XML-IR witness: invalid untouched attribute fails intake,
 // invalidates prior successful output and cannot create a new download.
 const malformed=sampleUxml('A').replace('Source route item 2','Source & route item 2');assert.ok(malformed.includes('Source & route item 2'));
 await id(panel,'fileA').setInputFiles({name:'invalid.uxml',mimeType:'application/xml',buffer:Buffer.from(malformed)});await panel.getByText(/XML_INVALID/).waitFor();
 await page.locator('[data-tab="uxml-transfer"]').click();panel=page.locator('[data-port="uxml-transfer"]');assert.ok(await id(panel,'generate').isDisabled());assert.equal(await id(panel,'download').count(),0);
 await page.locator('[data-tab="uxml-compare"]').click();panel=page.locator('[data-port="uxml-compare"]');
 // An inspectable authored-looking source with a dangling native reference
 // remains mappable for review, but no selection or copy is authorized.
 const linked=fromUxmlXml(sampleUxml('A'));linked.components[0].sourceRefs=[{sourceId:'cii-native-index',recordId:'E11'}];
 await id(panel,'fileA').setInputFiles({name:'dangling.uxml',mimeType:'application/xml',buffer:Buffer.from(toUxmlXml(linked))});await panel.getByText('dangling.uxml',{exact:false}).waitFor();
 await panel.locator('[data-stage="types"]').click();await endpoint('A','· PIPE (3)').click();await endpoint('B','· PIPE (3)').click();
 await panel.locator('[data-stage="geometry"]').click();await id(panel,'objA').selectOption({label:'A-C1'});await id(panel,'objB').selectOption({label:'B-C1'});await id(panel,'pair').click();
 await panel.locator('[data-stage="fields"]').click();await endpoint('A','/derived/engineeringAttributes/TEMPERATURE-1').click();await endpoint('B','/derived/engineeringAttributes/TEMPERATURE-1').click();
 await page.locator('[data-tab="uxml-transfer"]').click();panel=page.locator('[data-port="uxml-transfer"]');await id(panel,'generate').click();await panel.getByRole('cell',{name:/^ENGINEERING_AUTHORITY_REVIEW/}).waitFor();
 await id(panel,'all').click();await id(panel,'ack').check();assert.ok(await id(panel,'copy').isDisabled());assert.equal(await id(panel,'download').count(),0);
 await page.locator('[data-tab="uxml-compare"]').click();panel=page.locator('[data-port="uxml-compare"]');
 await id(panel,'fileA').setInputFiles({name:'new.uxml',mimeType:'application/xml',buffer:Buffer.from(sampleUxml('A'))});await panel.getByText('new.uxml',{exact:false}).waitFor();
 await page.locator('[data-tab="uxml-transfer"]').click();panel=page.locator('[data-port="uxml-transfer"]');assert.ok(await id(panel,'generate').isDisabled());assert.equal(await id(panel,'download').count(),0);
 // Fresh residual authority denial through actual UI: foreign metadata and
 // unlisted incoming native-source segment both remain inspectable but held.
 const incoming=fromUxmlXml(sampleUxml('A'));incoming.segments.push({...structuredClone(incoming.segments[0]),id:'A-orphan-native',sourceRefs:[{sourceId:'cii-native-index',recordId:'E1'}]});
 const withMutation=change=>{const g=fromUxmlXml(sampleUxml('A'));change(g);return toUxmlXml(g)};
 const fresh=[
  ['R13-support-coordinate-conflict',withMutation(g=>{const a=g.anchors.at(-1);a.position={...a.point,x:a.point.x+1}})],
  ['R13-host-coordinate-conflict',withMutation(g=>{const a=g.anchors[1];a.position={...a.point,y:a.point.y+1}})],
  ['R14-secondary-law-map',withMutation(g=>g.supports[0].restraints={secondary:{kind:'ANCHOR'}})],
  ['R14-host-array-impostor',withMutation(g=>{const v=g.supports[0];v.hostCandidates={0:v.hostCandidates[0],length:1}})],
  ['inventory-nbsp',sampleUxml('A').replace('<Sources>','<Sources>&#160;')],
  ['structured-provenance',withMutation(g=>g.segments[0].provenance={format:'CAESAR II native CII',record:7})],
  ['header-coupling',withMutation(g=>g.header.additionalRestraints=[{supportAnchorId:'A-NR',cnode:'REMOTE',type:14}])],
  ['adapter-coupling',withMutation(g=>g.adapter.cnode='A-NR')],
  ['station-precision',sampleUxml('A').split('\n').map(l=>l.includes('&quot;id&quot;:&quot;A-NR&quot;')?l.replace('&quot;x&quot;:500','&quot;x&quot;:500.0000010000000000001'):l).join('\n')],

  ['pipeline-native-owner',withMutation(g=>{const p={id:'A-SYNTHETIC-PL',pipelineRef:'AUTHORED-LINE',rawAttributes:{nativeRecord:{section:'SYNTHETIC',record:1}}};g.pipelines.push(p);g.components[0].pipelineId=p.id;g.components[0].pipelineRef=p.pipelineRef})],
  ['root-mixed',sampleUxml('A').replace(/(<UXML[^>]*>)/,'$1\nUNQUALIFIED CUSTODY\n')],
  ['root-native',sampleUxml('A').replace('<UXML ','<UXML sourceFormat="CAESAR II native CII" ')],
  ['segment-cnode',withMutation(g=>g.segments[0].cnode='REMOTE')],
  ['segment-coupling',withMutation(g=>g.segments[0].additionalRestraints=[{type:14,cnode:'REMOTE'}])],
  ['port-noncoincident',withMutation(g=>{g.components[0].portIds=['A-X1'];g.components[2].portIds=['A-X2'];g.ports.push({id:'A-X1',componentId:'A-C1',anchorId:'A-N1',connectsTo:'A-X2'},{id:'A-X2',componentId:'A-C3',anchorId:'A-N4',connectsTo:'A-X1'})})]
 ];
 for(const [label,xml] of [['foreign-units',sampleUxml('A').replace('<Units data=','<Units xmlns="urn:foreign-authority" data=')],['incoming-native',toUxmlXml(incoming)],...fresh]){
  await page.locator('[data-tab="uxml-compare"]').click();panel=page.locator('[data-port="uxml-compare"]');
  await id(panel,'sample').click();await panel.getByText('Sample-A.uxml',{exact:false}).waitFor();await panel.getByText('Sample-B.uxml',{exact:false}).waitFor();
  await id(panel,'fileA').setInputFiles({name:label+'.uxml',mimeType:'application/xml',buffer:Buffer.from(xml)});await panel.getByText(label+'.uxml',{exact:false}).waitFor();
  await panel.locator('[data-stage="types"]').click();await endpoint('A','/UXML/Supports/Item').click();await endpoint('B','/UXML/Supports/Item').click();
  await panel.locator('[data-stage="geometry"]').click();await id(panel,'objA').selectOption({label:'A-REST'});await id(panel,'objB').selectOption({label:'B-REST'});await id(panel,'pair').click();
  await panel.locator('[data-stage="fields"]').click();await endpoint('A','/restraint/frictionCoefficient [object').click();await endpoint('B','/restraint/frictionCoefficient [object').click();
  await page.locator('[data-tab="uxml-transfer"]').click();panel=page.locator('[data-port="uxml-transfer"]');await id(panel,'generate').click();
  await panel.locator('tbody tr').filter({hasText:'REVIEW_ONLY'}).waitFor();assert.ok(await panel.locator('.ux-row').isDisabled());await id(panel,'all').click();await id(panel,'ack').check();assert.ok(await id(panel,'copy').isDisabled());assert.equal(await id(panel,'download').count(),0);
 }
 // Actual process-field UI denial for both numeric catalogue lexical forms.
 for(const token of ['1.'+'0'.repeat(128)+'1','0e999999','ARRAY-CONTAINER','STRING-CONTAINER']){
  await page.locator('[data-tab="uxml-compare"]').click();panel=page.locator('[data-port="uxml-compare"]');await id(panel,'sample').click();await panel.getByText('Sample-A.uxml',{exact:false}).waitFor();await panel.getByText('Sample-B.uxml',{exact:false}).waitFor();
  const xml=withMutation(g=>{const marker={'CATALOGUE-FIELD-SOURCES':{'TEMPERATURE-1':{sourceValue:100}}};if(token==='ARRAY-CONTAINER')g.components[0].rawAttributes=[marker];else if(token==='STRING-CONTAINER')g.components[0].rawAttributes=JSON.stringify(marker);else g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']='{"wallThicknessMm":{"sourceValue":'+token+'}}'});
  await id(panel,'fileA').setInputFiles({name:'catalogue-bad.uxml',mimeType:'application/xml',buffer:Buffer.from(xml)});await panel.getByText('catalogue-bad.uxml',{exact:false}).waitFor();
  await panel.locator('[data-stage="types"]').click();await endpoint('A','· PIPE (3)').click();await endpoint('B','· PIPE (3)').click();
  await panel.locator('[data-stage="geometry"]').click();await id(panel,'objA').selectOption({label:'A-C1'});await id(panel,'objB').selectOption({label:'B-C1'});await id(panel,'pair').click();
  await panel.locator('[data-stage="fields"]').click();await endpoint('A','/derived/engineeringAttributes/TEMPERATURE-1').click();await endpoint('B','/derived/engineeringAttributes/TEMPERATURE-1').click();
  await page.locator('[data-tab="uxml-transfer"]').click();panel=page.locator('[data-port="uxml-transfer"]');await id(panel,'generate').click();await panel.getByRole('cell',{name:/^ENGINEERING_AUTHORITY_REVIEW/}).waitFor();await id(panel,'all').click();await id(panel,'ack').check();assert.ok(await id(panel,'copy').isDisabled());assert.equal(await id(panel,'download').count(),0);
 }
 await replayR4(page,18);
 await replayR5(page,18);
 await replayR6(page,18);
 await replayR7(page,18);
 await replayR8(page,18);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log(JSON.stringify({status:'PASS',typeConnector:true,geometryConnectorZoom:true,fieldConnector:true,actualDownload:true,actualSupportLawCopy:true,exactUndo:true,staleInvalidation:true,malformedXmlIntakeDenied:true,heldProvenanceCopyDenied:true,residualAuthorityCopyDenied:true,external,errors}));

}finally{await browser?.close();server.kill()}
