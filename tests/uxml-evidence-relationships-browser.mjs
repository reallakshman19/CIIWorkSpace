import {createRequire} from 'node:module';import {spawn} from 'node:child_process';import {once} from 'node:events';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('..',import.meta.url)),server=spawn(process.env.PYTHON??'python',['launch_preview.py','--no-open','--port','8139'],{cwd:root,stdio:['ignore','pipe','pipe']});let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:950},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
 await page.locator('[data-tab="uxml-workflows"]').click();const p=page.locator('.native-port[data-port="uxml-workflows"]'),w=k=>p.locator('[data-gw="'+k+'"]'),r=k=>p.locator('[data-rg="'+k+'"]');
 await w('sample').click();await w('build').click();await w('result').waitFor({state:'visible'});
 await r('projection').selectOption('XY');assert.match(await r('canvasStatus').innerText(),/Single graph coordinate projection.*3 of 3/);
 await p.locator('[data-action="role"]').click();await w('build').click();await w('result').waitFor({state:'visible'});
 await r('rules').locator('[data-side="A"] [data-path="0"]').selectOption('field2');
 await r('rules').locator('[data-side="B"] [data-path="0"]').selectOption('field2');await r('run').click();
 await page.waitForFunction(()=>document.querySelector('[data-rg="status"]')?.textContent.includes('3 candidates'));
 assert.match(await r('canvasStatus').innerText(),/Single input/);const svg=r('canvas');
 assert.equal(await svg.locator('line[data-edge]').count(),3);
 await svg.scrollIntoViewIfNeeded();const bounds=await svg.boundingBox();await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);const old=await svg.getAttribute('viewBox');await page.mouse.wheel(0,-240);assert.notEqual(await svg.getAttribute('viewBox'),old);assert.equal(await svg.locator('line[data-edge]').count(),3);await r('fit').click();
 const source=svg.locator('g[data-side="a"]').first(),target=svg.locator('g[data-side="b"]').first();const a=await source.boundingBox(),b=await target.boundingBox();await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:12});await page.mouse.up();
 await page.waitForFunction(()=>document.querySelector('[data-rg="pair"]')?.textContent.includes('ELIGIBLE_CANDIDATE_REVIEW'));
 await r('reason').fill('Browser-reviewed same-source association');await r('accept').click();
 await page.waitForFunction(()=>document.querySelector('[data-rg="status"]')?.textContent.includes('1 reviewed'));
 const dl=page.waitForEvent('download');await r('receipt').click();const file=await(await dl).path(),receipt=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(receipt.decisions.length,1);assert.equal(receipt.decisions[0].disposition,'REVIEWED_CANDIDATE');
 await r('kind').fill('NEW_RELATION');assert.equal(await r('review').isVisible(),false);assert.equal(await r('roleview').isDisabled(),true);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',checks:['one-source geometry canvas','one physical file two role lanes','indexed text joins','zoom persistent connectors','drag source-target','explicit review receipt','stale recipe invalidation']}));
}finally{if(browser)await browser.close();server.kill()}
