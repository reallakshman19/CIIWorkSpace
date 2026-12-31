import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn('python3',['launch_preview.py','--no-open','--port','8141'],{cwd:root,stdio:['ignore','pipe','ignore']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CII_CHROMIUM_PATH?{executablePath:process.env.CII_CHROMIUM_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
 const wait=async text=>{await page.waitForFunction(t=>document.querySelector('#status')?.textContent.includes(t)||document.querySelector('#status')?.classList.contains('error'),text,{timeout:60000});assert.ok((await page.locator('#status').innerText()).includes(text));};
 for(const [side,file] of [['A','BM_CII_SOURCE.CII'],['B','BM_CII_TARGET1.CII']]){
  await page.locator('#file'+side).setInputFiles(root+'/benchmarks/compare-source/'+file);await page.locator('[data-review-scope="prepare:'+side+'"]').waitFor({timeout:60000});await wait('Validation complete');await page.locator('#promote').click();await page.locator('#ack').check();await page.locator('#confirmPromote').click();await page.locator('#dialog').waitFor({state:'hidden'});
 }
 await page.locator('[data-tab="compare"]').click();await page.locator('#methodC').click();
 const select=async(side,id)=>{await page.locator('#node'+side).fill(id);await page.locator('#select'+side).click();};
 await select('A','10');await select('B','20010');await page.locator('#pairConfirm').click();await page.locator('#anchorAdd').click();
 await select('A','30');assert.equal(await page.locator('#nodeB').inputValue(),'','second pair must not carry first target');assert.equal(await page.locator('[id^="removeP"]').count(),1);
 await select('B','20030');await page.locator('#pairConfirm').click();await select('A','200');await select('B','20200');await page.locator('#pairConfirm').click();
 await page.locator('#allAnchors').click();assert.equal(await page.locator('[id^="removeH"]').count(),3);
 await page.locator('#cTol').fill('1,1,1');await page.locator('#runC').click();await wait('Method C review complete');
 const download=async id=>{const d=page.waitForEvent('download');await page.locator(id).click();return JSON.parse(await fs.readFile(await(await d).path(),'utf8'))};
 // Compare canvas wheel gesture: dotted/confirmed links persist with an
 // edge continuation, then fit restores all actual endpoint locations.
 await page.waitForFunction(()=>Number(document.querySelector('#mappingLinks').dataset.visibleConfirmed)===3);const originalCount=await page.locator('#mappingLinks [data-review-link]').count();
 await page.locator('#canA').scrollIntoViewIfNeeded();const zz=await page.locator('#canA').boundingBox();await page.mouse.move(zz.x+zz.width*.1,zz.y+zz.height*.15);await page.mouse.wheel(0,-3000);
 await page.waitForFunction(()=>Number(document.querySelector('#mappingLinks').dataset.offscreenConfirmed)>0);
 assert.ok(await page.locator('#mappingLinks [data-edge-continuation]').count()>0);
 assert.ok(await page.locator('#mappingLinks [data-review-link]').count()>=originalCount);
 await page.locator('#fit').click();await page.waitForFunction(()=>Number(document.querySelector('#mappingLinks').dataset.offscreenConfirmed)===0);
 const before=await download('#exportC');assert.equal(before.candidates.rows.length,40);assert.equal(before.anchors.length,3);
 await page.waitForFunction(()=>document.querySelector('#mappingLinks [data-review-link="candidate"][data-node-a="35"]'));
 const line=page.locator('#mappingLinks [data-review-link="candidate"][data-node-a="35"]');
 await line.focus();await page.keyboard.press('Enter');assert.equal(await page.locator('#nodeA').inputValue(),'35');assert.equal(await page.locator('#nodeB').inputValue(),'20035');
 await page.locator('#excludeLink').click();assert.equal(await page.locator('#locateMapping option').filter({hasText:'35 → 20035'}).count(),0);
 await page.locator('#restoreCandidates').click();assert.equal(await page.locator('#locateMapping option').filter({hasText:'35 → 20035'}).count(),1);
 await page.locator('#locateMapping').selectOption({label:(await page.locator('#locateMapping option').filter({hasText:'35 → 20035'}).innerText())});
 await page.locator('#replaceLink').click();await wait('Method C review complete');assert.equal(await page.locator('[id^="removeP"]').count(),4);
 await page.locator('#confirmCandidates').click();await wait('Method C review complete');
 const mapped=await download('#exportC');const count=mapped.pairs.length;assert.ok(count>20&&count<=40);assert.equal(new Set(mapped.pairs.map(p=>p.nodeA)).size,count);assert.equal(new Set(mapped.pairs.map(p=>p.nodeB)).size,count);
 const review=page.locator('[data-review-scope="compare"]');await review.getByRole('button',{name:'Pop out review'}).click();assert.equal(await review.evaluate(e=>getComputedStyle(e).position),'fixed');assert.equal(await review.evaluate(e=>getComputedStyle(e).resize),'both');
 const ref=review.locator('[data-issue-ref]').filter({hasText:/^[AB]: (node|element) /}).first();assert.ok(await ref.count(),'warning must expose an exact sided physical ref');const label=await ref.innerText();const m=label.match(/^([AB]): (node|element) (.+)$/);assert.ok(m);await ref.click();assert.ok(await page.locator('#can'+m[1]).evaluate((e,{side,kind,id})=>e._workbenchCanvas.selected.some(x=>x.side===side&&x.kind===kind&&String(x.id)===id),{side:m[1],kind:m[2],id:m[3]}));
 await review.getByRole('button',{name:'Dock review'}).click();
 await page.locator('[data-tab="transfer"]').click();await page.locator('#trMethod').selectOption('C');await page.locator('#trSelectAll').click();
 await page.waitForFunction(n=>Number(document.querySelector('#trLinks').dataset.visibleConfirmed)>0&&document.querySelector('#main').textContent.includes(n+' explicitly selected'),count);
 await page.locator('#trF-nodeName').check();await page.locator('#trF-nodeAttachments').check();await page.locator('#trAck').check();await page.locator('#trGenerate').click();await wait('Read-only transfer preview');
 const r=await download('#trJSON');assert.equal(r.counts.rows,count*2);assert.equal(r.write_authority,'NONE');assert.equal(r.output_text,undefined);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({sourceNodes:40,anchors:3,confirmed:count,transferRows:r.counts.rows,errors,writeAuthority:r.write_authority}));
}finally{if(browser)await browser.close();server.kill()}
