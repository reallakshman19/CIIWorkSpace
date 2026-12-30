// Optional real desktop Chromium journey; run with playwright and a real browser installed.
// Starts the actual loopback launcher, loads each native module, verifies no iframe,
// independent tab state, exact original export, and review-only transfer gate.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn(process.env.PYTHON??'python',['launch_preview.py','--no-open','--port','8127'],{cwd:root,stdio:['ignore','pipe','pipe']});
let browser;
const results=[];
try{
 const [chunk]=await once(server.stdout,'data');const url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(url)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url())});
 await page.goto(url);await page.locator('#fileA').setInputFiles(root+'/benchmarks/compare-source/BM_CII_SOURCE.CII');
 await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Validation complete'),{},{timeout:40000});
 const sha=await fs.readFile(root+'/benchmarks/compare-source/BM_CII_SOURCE.CII');
 const original=async()=>{const download=page.waitForEvent('download');await page.locator('#exportOriginal').click();const file=await (await download).path();assert.deepEqual(await fs.readFile(file),sha)};
 await original();results.push('Prepare original exact');
 for(const tab of ['names','xml-builder','pipeline','converters']){
  await page.locator('[data-tab="'+tab+'"]').click();
  const panel=page.locator('.native-port[data-port="'+tab+'"]');await panel.waitFor({state:'visible'});
  await page.waitForFunction(t=>{const p=document.querySelector('.native-port[data-port="'+t+'"]');return p&&!p.textContent.includes('Loading native')&&(p.querySelector('button,input,textarea,select')||p.textContent.includes('Could not mount'))},tab,{timeout:40000});
  assert.doesNotMatch(await panel.innerText(),/Could not mount this native module/);
  assert.equal(await panel.locator('iframe').count(),0);
  assert.ok(await panel.locator('button,input,textarea,select').count()>0);
  results.push(tab+' mounted natively');
 }
 await page.locator('[data-tab="prepare"]').click();await original();results.push('Original unchanged after utility switches');
 await page.locator('[data-tab="transfer"]').click();assert.match(await page.locator('#main').innerText(),/locked/i);results.push('Transfer remains locked');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({status:'PASS',results,externalRequests:external,pageErrors:errors},null,2));
}finally{if(browser)await browser.close();server.kill()}
