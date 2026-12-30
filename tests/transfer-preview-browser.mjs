import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn('python3',['launch_preview.py','--no-open','--port','8139'],{cwd:root,stdio:['ignore','pipe','ignore']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CII_CHROMIUM_PATH?{executablePath:process.env.CII_CHROMIUM_PATH}:{})});const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
 const files={A:'BM_CII_SOURCE.CII',B:'BM_CII_TARGET1.CII'};
 const waitStatus=async text=>{await page.waitForFunction(text=>{const s=document.querySelector('#status');return s?.textContent.includes(text)||s?.classList.contains('error')},text,{timeout:60000});assert.match(await page.locator('#status').innerText(),new RegExp(text))};
 for(const [side,file]of Object.entries(files)){await page.locator('#file'+side).setInputFiles(root+'/benchmarks/compare-source/'+file);await page.locator('[data-review-scope="prepare:'+side+'"]').waitFor({timeout:60000});await waitStatus('Validation complete');await page.locator('#promote').click();await page.locator('#ack').check();await page.locator('#confirmPromote').click();await page.locator('#dialog').waitFor({state:'hidden'});}
 await page.locator('[data-tab="compare"]').click();await page.locator('#aAnchors').fill('10:20010');await page.locator('#aTranslationOnly').check();await page.locator('#runA').click();await waitStatus('Method A complete');
 await page.locator('[data-tab="transfer"]').click();assert.match(await page.locator('#main').innerText(),/Transfer locked/);assert.equal(await page.locator('#trGenerate').isDisabled(),true);
 for(const id of ['35','70','130','250'])await page.locator('input[data-node-a="'+id+'"]').check();
 await page.locator('input[data-member-a="28"]').check();
 for(const p of ['nodeName','nodeAttachments','diameter','wall_thickness','memberAttachments'])await page.locator('#trF-'+p).check();
 await page.locator('#trAck').check();await page.locator('#trGenerate').click();await waitStatus('Read-only transfer preview');
 const download=async id=>{const d=page.waitForEvent('download');await page.locator(id).click();return fs.readFile(await(await d).path())};
 const r=JSON.parse(await download('#trJSON'));assert.equal(r.counts.rows,11);assert.equal(r.write_authority,'NONE');assert.equal(r.output_text,undefined);assert.equal(r.rows.find(q=>q.property==='diameter').before.value,114.3);assert.equal(r.rows.find(q=>q.property==='diameter').proposed.value,60.3);const csvA=(await download('#trCSV')).toString();assert.match(csvA,/WARNING_REVIEW_ONLY/);assert.match(csvA,/"a_sha","b_sha","from_sha","to_sha","receipt_sha256","mapping_receipt_sha256"/);assert.ok(csvA.includes(r.receiptSha256)&&csvA.includes(r.mappingReceiptSha));
 await page.locator('#trDirection').selectOption('B_TO_A');assert.equal(await page.locator('#trJSON').isDisabled(),true);await page.locator('#trAck').check();await page.locator('#trGenerate').click();await waitStatus('Read-only transfer preview');const rev=JSON.parse(await download('#trJSON'));assert.equal(rev.rows.find(q=>q.property==='diameter').before.value,60.3);const reverseCsv=(await download('#trCSV')).toString();assert.ok(reverseCsv.split('\r\n')[1].startsWith([rev.sourceSha,rev.targetSha,rev.fromSha,rev.toSha,rev.receiptSha256,rev.mappingReceiptSha].map(x=>'"'+x+'"').join(',')));
 // Edited Compare options invalidate the prospective proposal and download controls.
 await page.locator('[data-tab="compare"]').click();await page.locator('#aTol').fill('2');await page.locator('#aTol').blur();await page.locator('[data-tab="transfer"]').click();assert.equal(await page.locator('#trJSON').count(),0);
 // Original and working CII copies remain identical for both sides.
 await page.locator('[data-tab="prepare"]').click();for(const [side,file]of Object.entries(files)){await page.locator('#side'+side).click();const original=await fs.readFile(root+'/benchmarks/compare-source/'+file);assert.deepEqual(await download('#exportOriginal'),original);assert.deepEqual(await download('#export'),original);}
 assert.deepEqual(errors,[]);console.log('Reviewed transfer browser: explicit node and member selection, 11 proposal rows, reverse preview, stale options guard, both original and working CII byte-exact; no writer.');
}finally{if(browser)await browser.close();server.kill()}
