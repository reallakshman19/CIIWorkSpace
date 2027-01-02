import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {readEvidenceGraph} from '../ports/uxml-workflows/graph.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn(process.env.PYTHON??'python',['launch_preview.py','--no-open','--port','8138'],{cwd:root,stdio:['ignore','pipe','pipe']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
 await page.locator('[data-tab="uxml-workflows"]').click();
 const panel=page.locator('.native-port[data-port="uxml-workflows"]'),g=k=>panel.locator('[data-gw="'+k+'"]');
 await g('sample').click();await g('build').click();
 await g('result').waitFor({state:'visible'});assert.match(await g('counts').innerText(),/1 source\(s\).*1 role\(s\).*3 declared XYZ points/);
 const dl=page.waitForEvent('download');await g('save').click();const file=await (await dl).path();const text=await fs.readFile(file,'utf8'),result=await readEvidenceGraph(text);assert.equal(result.objects.filter(o=>o.geometry).length,3);
 assert.ok(await g('nodes').locator('button').count()>0);await g('nodes').locator('button').last().click();assert.match(await g('detail').innerText(),/"geometry"/);
 // Reopening reproduces exact bytes, then a fresh edit must invalidate output.
 await g('reopen').setInputFiles({name:'graph.uxml',mimeType:'application/xml',buffer:Buffer.from(text)});
 await page.waitForFunction(()=>document.querySelector('[data-gw="status"]')?.textContent.includes('Reproduced exact evidence'));
 await g('add').click();assert.equal(await g('save').isDisabled(),true);
 const source=panel.locator('[data-source]').first();
 await source.locator('[data-action="file"]').setInputFiles({name:'single.csv',mimeType:'text/csv',buffer:Buffer.from('Tag,Type\n001,"Pipe\ncontinued"\n002,Steel')});
 await source.locator('[data-action="role"]').waitFor();await page.waitForFunction(()=>document.querySelector('[data-action="role"]')&&!document.querySelector('[data-action="role"]').disabled);
 await source.locator('[data-action="role"]').click();await g('build').click();await g('result').waitFor({state:'visible'});assert.match(await g('counts').innerText(),/1 source\(s\).*2 role\(s\).*0 declared XYZ points/);
 await g('search').fill('3');await g('nodes').locator('button').last().click();
 const physical=JSON.parse(await g('detail').innerText());assert.equal(physical.witness.record,3);assert.equal(physical.sourceLocation.physicalLine,4);assert.equal(physical.sourceLocation.physicalEndLine,4);
 await g('search').fill('');

 // Add another physical input, but keep existing same-source roles.
 await g('add').click();const second=panel.locator('[data-source]').last();
 await second.locator('[data-action="file"]').setInputFiles({name:'tags.xml',mimeType:'application/xml',buffer:Buffer.from('<TagSet><Tag id="T1"><Note>REST</Note></Tag></TagSet>')});
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-action="role"]')).every(b=>!b.disabled));await g('build').click();await g('result').waitFor({state:'visible'});assert.match(await g('counts').innerText(),/2 source\(s\).*3 role\(s\)/);
 await page.locator('[data-tab="uxml-compare"]').click();await page.locator('.native-port[data-port="uxml-compare"]').waitFor({state:'visible'});
 await page.locator('[data-tab="uxml-transfer"]').click();await page.locator('.native-port[data-port="uxml-transfer"]').waitFor({state:'visible'});
 await page.locator('[data-tab="uxml-workflows"]').click();assert.equal(await g('save').isDisabled(),false);
 // Actual-format engineering TSV: strict auto parse refuses unquoted inch
 // quotes; the raw bytes remain attached while the user selects literal TSV.
 await g('add').click();const third=panel.locator('[data-source]').last();
 await third.locator('[data-action="file"]').setInputFiles({name:'engineering.tsv',mimeType:'text/tab-separated-values',buffer:Buffer.from('Tag\tLine\n001\t8" LINE\n002\t6" LINE')});
 await page.waitForFunction(()=>document.querySelector('[data-gw="status"]')?.textContent.includes('Unexpected quote'));
 assert.equal(await g('save').isDisabled(),true);
 await third.locator('[data-action="delimiter"]').selectOption('tsv-literal');
 await page.waitForFunction(()=>document.querySelector('[data-gw="status"]')?.textContent.includes('2 records'));
 await g('build').click();await g('result').waitFor({state:'visible'});
 const literalDl=page.waitForEvent('download');await g('save').click();const literal=await readEvidenceGraph(await fs.readFile(await(await literalDl).path(),'utf8'));
 const literalSource=literal.sources.find(s=>s.name==='engineering.tsv');assert.equal(literalSource.delimiter,'tsv-literal');assert.ok(literal.objects.some(o=>o.witness.source===literalSource.id&&o.raw?.cells?.[1]==='8" LINE'));
 await third.locator('[data-action="delimiter"]').selectOption('auto');await page.waitForFunction(()=>document.querySelector('[data-gw="status"]')?.textContent.includes('Unexpected quote'));
 assert.equal(await g('save').isDisabled(),true);assert.equal(await g('result').isHidden(),true);
 // Compact XML is opt-in for small clash files and automatic above the
 // existing 16 MiB limit. All raw elements remain navigable by source ranges.
 await g('sample').click();
 await g('add').click();const compact=panel.locator('[data-source]').last();
 const clash='<exchange units="m"><batchtest><clashtests><clashtest name="T"><clashresults><clashresult guid="G1" name="C1" status="active" distance="0"><clashpoint><pos3f x="1" y="2" z="3"/></clashpoint><clashobjects><clashobject><pathlink><node>PS-1</node></pathlink></clashobject><clashobject><pathlink><node>PS-2</node></pathlink></clashobject></clashobjects></clashresult></clashresults></clashtest></clashtests></batchtest></exchange>';
 await compact.locator('[data-action="file"]').setInputFiles({name:'clash.xml',mimeType:'application/xml',buffer:Buffer.from(clash)});
 await page.waitForFunction(()=>document.querySelector('[data-gw="status"]')?.textContent.includes('XML hierarchy ready'));
 await compact.locator('[data-action="storage"]').selectOption('compact-clash-v1');
 await page.waitForFunction(()=>document.querySelector('[data-gw="status"]')?.textContent.includes('Compact clash XML ready'));
 await g('build').click();await g('result').waitFor({state:'visible'});assert.match(await g('counts').innerText(),/indexed raw XML elements/);
 await g('rawHierarchy').locator('summary').click();await g('rawNodes').locator('button').first().click();assert.match(await g('rawDetail').innerText(),/UTF-16 code units/);assert.match(await g('rawDetail').innerText(),/<exchange units="m">/);
 const cdl=page.waitForEvent('download');await g('save').click();const ctext=await fs.readFile(await(await cdl).path(),'utf8');const cg=await readEvidenceGraph(ctext);assert.equal(cg.schema,'uxml-evidence-graph-v2');assert.equal(cg.objects.filter(o=>o.type==='ClashObservation').length,1);
 await g('reopen').setInputFiles({name:'compact.uxml',mimeType:'application/xml',buffer:Buffer.from(ctext)});await page.waitForFunction(()=>document.querySelector('[data-gw="status"]')?.textContent.includes('Reproduced exact evidence'));
 assert.match(await g('counts').innerText(),/indexed raw XML elements/);
 // A 17 MiB synthetic XML file exercises the actual file-size admission, not
 // a protected plant input. The larger actual sources run in private CLI.
 await g('sample').click();await g('add').click();const large=panel.locator('[data-source]').last();
 const largeXml=clash.replace('<batchtest>','<padding>'+'x'.repeat(17*1024*1024)+'</padding><batchtest>');
 await large.locator('[data-action="file"]').setInputFiles({name:'large-clash.xml',mimeType:'application/xml',buffer:Buffer.from(largeXml)});
 await page.waitForFunction(()=>document.querySelector('[data-gw="status"]')?.textContent.includes('Compact clash XML ready'),null,{timeout:120000});
 assert.equal(await large.locator('[data-action="storage"]').inputValue(),'compact-clash-v1');
 await g('build').click();await g('result').waitFor({state:'visible',timeout:120000});assert.match(await g('counts').innerText(),/indexed raw XML elements/);
 await g('rawHierarchy').locator('summary').click();await g('rawNodes').locator('button').nth(1).click();assert.match(await g('rawDetail').innerText(),/"truncated": true/);
 await large.locator('[data-action="storage"]').selectOption('');await page.waitForFunction(()=>document.querySelector('[data-gw="status"]')?.textContent.includes('Graph source size limit'));assert.equal(await g('save').isDisabled(),true);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',checks:['single file sample','3 declared XYZ','artifact exact round trip','stale output invalidation','same-source multiple roles','multi-source XML and CSV','tab state retention','explicit literal TSV recovery without reupload; proof invalidated on dialect change','compact source storage, raw-index inspection, exact reopen and 17 MiB input admission; prior outputs invalidated on storage change','multiline CSV logical record 3 resolves physical line 4','no page errors']}));
}finally{if(browser)await browser.close();server.kill()}
