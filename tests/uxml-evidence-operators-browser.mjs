import {createRequire} from 'node:module';import {spawn} from 'node:child_process';import {once} from 'node:events';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {fileURLToPath} from 'node:url';
import {inspectGraphInput} from '../ports/uxml-workflows/graph.mjs';import {hashBytes} from '../core/workflow/contracts.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('..',import.meta.url)),server=spawn(process.env.PYTHON??'python',['launch_preview.py','--no-open','--port','8140'],{cwd:root,stdio:['ignore','pipe','pipe']});let browser;
try{const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1440,height:950},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
 await page.locator('[data-tab="uxml-workflows"]').click();const p=page.locator('.native-port[data-port="uxml-workflows"]'),w=k=>p.locator('[data-gw="'+k+'"]'),r=k=>p.locator('[data-gr="'+k+'"]');
 await w('sample').click();await w('build').click();await w('result').waitFor({state:'visible'});
 await r('run').click();await page.waitForFunction(()=>document.querySelector('[data-gr="status"]')?.textContent.includes('3 report rows'));
 const download=async k=>{const dl=page.waitForEvent('download');await r(k).click();return fs.readFile(await(await dl).path())};
 const csv=await download('csv'),xlsx=await download('xlsx'),uxml=await download('uxml'),receipt=JSON.parse((await download('receipt')).toString('utf8'));
 assert.equal(await hashBytes(csv),receipt.outputSha.csv);assert.equal(await hashBytes(xlsx),receipt.outputSha.xlsx);assert.equal(await hashBytes(uxml),receipt.outputSha.uxml);const table=await inspectGraphInput(xlsx,'xlsx','Report');assert.equal(table.rows.length,3);assert.ok(table.rows[0].cells.includes('PS-1.1'));
 await r('kind').selectOption('pivot');await p.locator('[data-gr-field="group"]').selectOption('field1');await p.locator('[data-gr-field="category"]').selectOption('field3');await p.locator('[data-gr-field="categories"]').fill('GUIDE\nREST\nSTOP');await r('preset').click();await r('run').click();await page.waitForFunction(()=>document.querySelector('[data-gr="status"]')?.textContent.includes('2 report rows'));assert.match(await r('preview').innerText(),/totalDistinct/);
 // Cancel and immediately start a different recipe. Only the current
 // worker may enable downloads or replace the preview.
 await r('run').click();await r('cancel').click();assert.equal(await r('csv').isDisabled(),true);
 await r('kind').selectOption('extract');await r('run').click();await page.waitForFunction(()=>document.querySelector('[data-gr="status"]')?.textContent.includes('3 report rows'));
 const current=JSON.parse((await download('receipt')).toString('utf8'));assert.equal(await hashBytes(await download('uxml')),current.outputSha.uxml);assert.equal(current.runSha,receipt.runSha);
 await r('recipe').fill('{}');assert.equal(await r('csv').isDisabled(),true);assert.equal(await r('xlsx').isDisabled(),true);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',checks:['unary workflow via one source','CSV/XLSX/evidence UXML output exact hash','reopened XLSX three rows','distinct pivot two families','cancel/restart exact receipt and stale report invalidation']}));
}finally{if(browser)await browser.close();server.kill()}
