import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn('python3',['launch_preview.py','--no-open','--port','8138'],{cwd:root,stdio:['ignore','pipe','ignore']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
 for(const [side,file] of [['A','SOURCE 3.CII'],['B','TARGET 3-1.CII']]){
  await page.locator('#file'+side).setInputFiles(root+'/benchmarks/compare-source/'+file);
  await page.locator('[data-review-scope="prepare:'+side+'"]').waitFor({timeout:60000});
  await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Validation complete'),{},{timeout:60000});
  await page.locator('#promote').click();await page.locator('#ack').check();await page.locator('#confirmPromote').click();await page.locator('#dialog').waitFor({state:'hidden'});
 }
 await page.locator('[data-tab="compare"]').click();
 await page.locator('#aAnchors').fill('20030:7030; 5010:7430');await page.locator('#aTranslationOnly').check();await page.locator('#runA').click();
 await page.waitForFunction(()=>{const s=document.querySelector('#status');return s?.textContent.includes('Method A complete')||s?.classList.contains('error')},{},{timeout:60000});assert.match(await page.locator('#status').innerText(),/Method A complete/);
 assert.match(await page.locator('#main').innerText(),/Independent component registrations/);
 const download=async id=>{const d=page.waitForEvent('download');await page.locator(id).click();return JSON.parse(await fs.readFile(await(await d).path(),'utf8'))};
 const a=await download('#exportA');assert.equal(a.geometry.pairs.length,126);assert.equal(a.registration.fullRegistration,true);assert.equal(a.write_authority,'NONE');assert.equal(a.registration.physicalIdentityQualified,false);
 const scope=await page.locator('#overlay').evaluate(c=>c._workbenchCanvas.models.map(m=>[m.side,m.component]));assert.deepEqual(scope,[['A',0],['B',0],['A',1],['B',1]]);
 await page.locator('#methodC').click();
 for(const [x,y]of [['20030','7030'],['5010','7430']]){
  await page.locator('#nodeA').fill(x);await page.locator('#selectA').click();await page.locator('#nodeB').fill(y);await page.locator('#selectB').click();
  await page.locator('#anchorAdd').click();await page.locator('#pairConfirm').click();
 }
 await page.locator('#cComponent').selectOption('0:0');await page.locator('#runC').click();await page.waitForFunction(()=>{const s=document.querySelector('#status');return s?.textContent.includes('Method C review complete')||s?.classList.contains('error')},{},{timeout:60000});assert.match(await page.locator('#status').innerText(),/Method C review complete/);let c=await download('#exportC');assert.equal(c.activeComponent,'0:0');assert.equal(c.pairs[1].residual,null);assert.equal(c.write_authority,'NONE');
 await page.locator('#cComponent').selectOption('1:1');assert.equal(await page.locator('#exportC').isDisabled(),true);await page.locator('#runC').click();await page.waitForFunction(()=>{const s=document.querySelector('#status');return s?.textContent.includes('Method C review complete')||s?.classList.contains('error')},{},{timeout:60000});assert.match(await page.locator('#status').innerText(),/Method C review complete/);c=await download('#exportC');assert.equal(c.activeComponent,'1:1');assert.equal(c.pairs[0].residual,null);assert.ok(c.pairs[1].residual);
 await page.locator('[data-tab="transfer"]').click();assert.match(await page.locator('#main').innerText(),/locked/i);assert.deepEqual(errors,[]);
 console.log('Actual Source3/Target3-1 browser: 126 Method A spatial review pairs, two explicit component scopes; independent Method C switch and stale-export guard, Transfer locked.');
}finally{if(browser)await browser.close();server.kill()}
