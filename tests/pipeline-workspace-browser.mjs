// Actual browser acceptance: source revision, CAD edit transaction and worker gates.
// Uses repository launcher; no public deployment or external service.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {SAMPLE_TABLE_1,SAMPLE_TABLE_2,SAMPLE_TABLE_3,buildPipelineReview,reviewEvidence} from '../ports/pipeline/core.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn('python3',['launch_preview.py','--no-open','--port','8128'],{cwd:root,stdio:['ignore','pipe','ignore']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const errors=[],external=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{requests.push(r.url());if(!r.url().startsWith(url)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url())});
 await page.goto(url);
 await page.locator('[data-tab="pipeline"]').click();
 const p=key=>page.locator('[data-p="'+key+'"]'),c=key=>page.locator('[data-c="'+key+'"]'),tab=key=>page.locator('[data-p-tab="'+key+'"]');
 await p('sample').waitFor();
 assert.equal(await page.locator('[data-p-tab]').count(),5);
 assert.ok(!requests.some(x=>x.endsWith('/ports/pipeline/core.mjs')),'Initial shell must not load generator');
 await p('sample').click();
 const before=await p('table1').inputValue();assert.equal(before,SAMPLE_TABLE_1);
 await tab('engineering').click();await c('catalogue-panel').waitFor();
 await tab('input').click();assert.equal(await p('table1').inputValue(),before);
 await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('63 review vertices'),{},{timeout:60000});
 await tab('model').click();await p('model-nodes').locator('button').first().waitFor();
 await p('model-nodes').locator('button').first().click();assert.match(await p('picked').innerText(),/nodeNumber/);
 await p('projection').selectOption('XY');
 await tab('export').click();await page.waitForFunction(()=>document.querySelector('[data-p="gate"]').textContent.startsWith('HOLD:'));
 assert.equal(await p('download-xml').isDisabled(),true);
 const pending=page.waitForEvent('download');await p('download-coordinate').click();
 const actual=await fs.readFile(await (await pending).path(),'utf8');
 const r=buildPipelineReview({table1Text:SAMPLE_TABLE_1,table2Text:SAMPLE_TABLE_2,table3Text:SAMPLE_TABLE_3});
 assert.equal(actual,r.output.coordinateText,'Actual worker output must be exact direct-core TSV');
 await p('multi').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('multi-sheet source LIST sample'));
 await tab('cad').click();await c('rows').locator('[data-row]').first().waitFor();
 const baseline=await p('table2a').inputValue();
 const pick=c('rows').locator('[data-row^="table2a"]').first();await pick.check();
 await c('action').selectOption('precision');await c('y').fill('@1');await c('preview').click();
 assert.equal(await p('table2a').inputValue(),baseline,'Preview does not mutate source');
 await c('apply').click();assert.notEqual(await p('table2a').inputValue(),baseline);
 const changed=await p('table2a').inputValue();
 await c('undo').click();assert.equal(await p('table2a').inputValue(),baseline);
 await c('redo').click();assert.equal(await p('table2a').inputValue(),changed);
 await c('undo').click();assert.equal(await p('table2a').inputValue(),baseline);
 await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('30 review vertices'),{},{timeout:60000});
 await page.locator('[data-tab="converters"]').click();await page.locator('.native-port[data-port="converters"] select').first().waitFor();
 assert.ok(!requests.some(x=>x.endsWith('/ports/converters/core.mjs')),'Converters shell must not load heavy converter core');
 await page.locator('[data-tab="pipeline"]').click();assert.equal(await p('table2a').inputValue(),baseline);
 await tab('input').click();await p('table1').fill('A\t0\t0\t0\nB\t10\t0\t0');assert.equal(await p('download-evidence').isDisabled(),true);
 await tab('export').click();assert.match(await p('gate').innerText(),/HOLD/);
 // Explicit worker cancellation (on the same browser event loop turn).
 await p('sample').click();await page.evaluate(()=>{document.querySelector('[data-p="run"]').click();document.querySelector('[data-p="cancel-run"]').click()});
 assert.match(await p('status').innerText(),/Cancelled/);assert.equal(await p('download-coordinate').isDisabled(),true);
 // Positive reviewed straight-pipe input: exact InputXML and UXML physical/source ledger.
 const positiveValues={profileId:'normal-metallic',jobName:'SYNTHETIC-TEST',issueNo:'A',caesarVersion:'14.00',branchName:'B1',lineNo:'LINE-1',outsideDiameterMm:100,wallThickness:6,materialNumber:106,corrosionAllowance:0,insulationThickness:0,insulationDensity:0,fluidDensity:100,hydroPressure:15,pressure1:10,temperature1:120,bendScreeningEnabled:false,emitToInputXml:true,screeningOnlyAcknowledged:true,normalFittingPolicyId:'normal-standard-elbow',normalRadiusD:1.5};
 const positiveInput={table1Text:'START\t100\t200\t0\nEND\t110\t200\t0',table2Text:'0\t1\n10\t2',table3Text:'PM-001\t0\t0',engineeringValues:positiveValues,sourceReference:'Synthetic explicitly specified test only'};
 await page.evaluate(input=>{
  const set=(selector,value)=>{const e=document.querySelector(selector);if(!e)throw Error('Missing '+selector);e.value=String(value);e.dispatchEvent(new Event('input',{bubbles:true}));};
  set('[data-p="mode"]','legacy');set('[data-p="table1"]',input.table1Text);set('[data-p="table2"]',input.table2Text);set('[data-p="table3"]',input.table3Text);set('[data-p="authority"]',input.sourceReference);
  for(const [k,v] of Object.entries(input.engineeringValues))set('[data-eng="'+k+'"]',v);
 },positiveInput);
 await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('Source XML ready.'),{},{timeout:60000});
 await tab('export').click();await page.waitForFunction(()=>document.querySelector('[data-p="gate"]').textContent.startsWith('Source InputXML gate READY'));
 const xdl=page.waitForEvent('download');await p('download-xml').click();const xml=await fs.readFile(await(await xdl).path(),'utf8');assert.equal(xml,buildPipelineReview(positiveInput).output.xmlText);
 const udl=page.waitForEvent('download');await p('download-uxml').click();const uxml=await fs.readFile(await(await udl).path(),'utf8');
 const {fromUxmlXml}=await import('../ports/converters/core.mjs');const doc=fromUxmlXml(uxml);assert.equal(doc.sources.find(s=>s.id==='INPUTXML-ORIGINAL').sourceText,xml);assert.equal(doc.header.analysisRelease,'BLOCKED');
 // Large synthetic grade input, bounded DOM, no omitted output rows.
 await page.evaluate(()=>{for(const [key,value] of [['table1','A\t0\t0\t0\nB\t9999\t0\t0'],['table2',Array.from({length:10000},(_,i)=>i+'\t'+(10+i*.001)).join('\n')],['table3',''],['authority','']]){const e=document.querySelector('[data-p="'+key+'"]');e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}});
 await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('10000 review vertices'),{},{timeout:60000});
 await tab('model').click();await page.waitForFunction(()=>document.querySelector('[data-p="model-summary"]').textContent.includes('10000'));assert.equal(await p('model-nodes').locator('button').count(),100);
 await tab('export').click();await page.waitForFunction(()=>document.querySelector('[data-p="coordinate-out"] tbody tr'));assert.equal(await p('coordinate-out').locator('tbody tr').count(),100);
 const scale=page.waitForEvent('download');await p('download-coordinate').click();const scaleText=await fs.readFile(await(await scale).path(),'utf8');assert.equal(scaleText.trim().split(/\r?\n/).length,10001);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({status:'PASS',checks:['five tabs and persistent draft','lazy generator/converter','63-vertex worker TSV byte equality','30-vertex LIST source','CAD preview/apply/undo/redo','stale review export gate','cancelled worker','positive InputXML byte-exact / UXML embedded source','10,000-vertex bounded DOM and full TSV','no external requests or page errors']},null,2));
}finally{if(browser)await browser.close();server.kill()}
