import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn('python3',['launch_preview.py','--no-open','--port','8137'],{cwd:root,stdio:['ignore','pipe','ignore']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 const original=execFileSync('python3',['-c','import sys;sys.path.insert(0,"vendor/dialect");from cii_v11_v14 import convert_bytes;sys.stdout.buffer.write(convert_bytes(open("benchmarks/private/F.CII","rb").read(),14,allow_lossy=False).data)'],{cwd:root,maxBuffer:5e6});
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const errors=[],conversions=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/api/convert'))conversions.push(r.url());});
 await page.goto(url);
 const wait=()=>page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Validation complete'),{},{timeout:60000});
 await page.locator('#fileA').setInputFiles({name:'F_native14.CII',mimeType:'text/plain',buffer:original});await wait();
 await page.locator('#step1').click();await page.locator('#batchPreviewOpen').click();
 for(const id of ['M11:460:465:466','M12:499:520:521','M14:460:465:466'])await page.locator('[data-batch-id="'+id+'"]').check();
 await page.locator('#batchGenerate').click();await page.locator('#reviewed').waitFor({timeout:60000});assert.match(await page.locator('#dialogBody').innerText(),/2 compatible \/ 1 warnings/);
 await page.locator('#reviewed').check();await page.locator('#apply').click();await wait();
 let d=page.waitForEvent('download');await page.locator('#export').click();const post=await fs.readFile(await(await d).path());assert.notDeepEqual(post,original);assert.match(post.toString('utf8').split(/\r?\n/)[1],/14\.000/);
 await page.locator('#undo').click();await wait();
 d=page.waitForEvent('download');await page.locator('#export').click();assert.deepEqual(await fs.readFile(await(await d).path()),original);
 assert.deepEqual(conversions,[]);assert.deepEqual(errors,[]);console.log('Native V14 browser: batch 2 applied, 1 warning, exported V14, byte-exact undo, zero conversion requests.');
}finally{if(browser)await browser.close();server.kill();}
