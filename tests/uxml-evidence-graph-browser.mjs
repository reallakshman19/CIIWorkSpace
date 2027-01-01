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
 await source.locator('[data-action="file"]').setInputFiles({name:'single.csv',mimeType:'text/csv',buffer:Buffer.from('Tag,Type\n001,Pipe\n002,Steel')});
 await source.locator('[data-action="role"]').waitFor();await page.waitForFunction(()=>document.querySelector('[data-action="role"]')&&!document.querySelector('[data-action="role"]').disabled);
 await source.locator('[data-action="role"]').click();await g('build').click();await g('result').waitFor({state:'visible'});assert.match(await g('counts').innerText(),/1 source\(s\).*2 role\(s\).*0 declared XYZ points/);
 // Add another physical input, but keep existing same-source roles.
 await g('add').click();const second=panel.locator('[data-source]').last();
 await second.locator('[data-action="file"]').setInputFiles({name:'tags.xml',mimeType:'application/xml',buffer:Buffer.from('<TagSet><Tag id="T1"><Note>REST</Note></Tag></TagSet>')});
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-action="role"]')).every(b=>!b.disabled));await g('build').click();await g('result').waitFor({state:'visible'});assert.match(await g('counts').innerText(),/2 source\(s\).*3 role\(s\)/);
 await page.locator('[data-tab="uxml-compare"]').click();await page.locator('.native-port[data-port="uxml-compare"]').waitFor({state:'visible'});
 await page.locator('[data-tab="uxml-transfer"]').click();await page.locator('.native-port[data-port="uxml-transfer"]').waitFor({state:'visible'});
 await page.locator('[data-tab="uxml-workflows"]').click();assert.equal(await g('save').isDisabled(),false);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',checks:['single file sample','3 declared XYZ','artifact exact round trip','stale output invalidation','same-source multiple roles','multi-source XML and CSV','tab state retention','no page errors']}));
}finally{if(browser)await browser.close();server.kill()}
