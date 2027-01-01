import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {runGeometryNavigation} from './geometry-navigation-browser.mjs';
import {sampleUxml} from '../ports/uxml-review/sample.mjs';
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {fromUxmlXml} from '../vendor/converters/vendor/from-uxml-xml.js';
const cwd=fileURLToPath(new URL('..',import.meta.url)),server=spawn(process.env.PYTHON??'python',['launch_preview.py','--port','8171','--no-open'],{cwd,stdio:['ignore','pipe','pipe']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});page.setDefaultTimeout(20000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.locator('[data-tab="uxml-compare"]').click();
 const panel=page.locator('[data-port="uxml-compare"]'),id=s=>panel.locator('[data-id="'+s+'"]'),dyn=s=>panel.locator('[data-dyn="'+s+'"]');
 const create=side=>{const g=fromUxmlXml(sampleUxml(side));g.anchors.forEach((o,i)=>{if(side==='A'){o.Key1='SL';o.Key2=String(101+i)+'.1';o.E=100+1000*i;o.N=100;o.EL=101;}else{o.Key3='SL-'+(101+i);o.X=100+1000*i;o.Y=50;o.Z=100;}});return toUxmlXml(g)};
 for(const s of ['A','B']){await id('file'+s).setInputFiles({name:'Dynamic-'+s+'.uxml',mimeType:'application/xml',buffer:Buffer.from(create(s))});await panel.getByText('Dynamic-'+s+'.uxml',{exact:false}).waitFor();}
 const anchors=s=>panel.locator('.ux-endpoint[data-side="'+s+'"]').filter({hasText:'/UXML/Anchors/Item'});
 await anchors('A').click();await anchors('B').click();await panel.getByText('Anchors → Anchors · 1:1',{exact:false}).waitFor();
 await panel.locator('[data-stage="geometry"]').click();
 await id('dynPanel').locator('summary').click();
 await dyn('A-path-0').selectOption('/Key1');await dyn('A-path-1').selectOption('/Key2');await dyn('B-path-0').selectOption('/Key3');
 await dyn('A-pattern').fill('^(SL-\\d+)(?:\\.\\d+)?$');await dyn('A-pattern').press('Tab');
 await id('dynRun').click();await panel.getByText('6 unique available',{exact:false}).waitFor();
 const link=panel.locator('svg line[aria-label="Review dynamic candidate"]');assert.equal(await link.count(),6);
 await panel.locator('.ux-geometry svg').hover();await page.mouse.wheel(0,-500);assert.equal(await link.count(),6);
 assert.equal(await panel.locator('svg line[aria-label="Remove confirmed pair"]').count(),0);
 // Candidate receipt is not an approval. Select dynamic pairs explicitly.
 const p=page.waitForEvent('download');await id('dynReceipt').click();const receipt=JSON.parse(await fs.readFile(await (await p).path(),'utf8'));assert.equal(receipt.authority,'CANDIDATE_EVIDENCE_ONLY');assert.equal(receipt.rows.find(x=>x.key==='SL-101').hitCount,1);
 // Exclusion in the existing geometry panel survives rerun, cancel and recipe navigation.
 const excluded=receipt.rows.find(x=>x.key==='SL-101').source;
 const row=()=>panel.locator('[data-dyn-source]').filter({hasText:'SL-101'}).first();
 await row().locator('.ux-dyn-exclude').click();await row().getByText('USER_EXCLUDED').waitFor();
 await id('dynRun').click();await panel.getByText('5 unique available',{exact:false}).waitFor();
 assert.equal(await link.count(),5);assert.equal(await row().locator('.ux-dyn-select').isDisabled(),true);
 await panel.locator('[data-stage="types"]').click();await panel.locator('[data-stage="geometry"]').click();
 await panel.getByText('5 unique available',{exact:false}).waitFor();assert.equal(await link.count(),5);
 for(const action of ['dynAll','dynHigh']){await id(action).click();assert.equal(await panel.locator('.ux-dyn-select:checked').count(),5);}
 // Cancel in the same browser event turn, before the worker can deliver its result.
 await page.evaluate(()=>{document.querySelector('[data-id="dynRun"]').click();document.querySelector('[data-id="dynCancel"]').click()});
 await id('dynRun').click();await panel.getByText('5 unique available',{exact:false}).waitFor();
 const originalPattern=await dyn('A-pattern').inputValue();
 await dyn('A-pattern').fill('^(SL-\\d+)(?:\\.\\d+)?$|^NEVER$');await dyn('A-pattern').press('Tab');
 await id('dynRun').click();await panel.getByText('6 unique available',{exact:false}).waitFor();
 await dyn('A-pattern').fill(originalPattern);await dyn('A-pattern').press('Tab');
 await id('dynRun').click();await panel.getByText('5 unique available',{exact:false}).waitFor();
 const q=page.waitForEvent('download');await id('dynReceipt').click();const rejectedReceipt=JSON.parse(await fs.readFile(await (await q).path(),'utf8'));
 assert.equal(rejectedReceipt.rows.find(x=>x.source===excluded).status,'USER_EXCLUDED');
 await row().locator('.ux-dyn-restore').click();await panel.getByText('6 unique available',{exact:false}).waitFor();
 assert.equal(await link.count(),6);
 await id('dynHigh').click();await id('dynApprove').click();await panel.getByText('6 object pairs',{exact:false}).waitFor();assert.equal(await panel.locator('svg line[aria-label="Remove confirmed pair"]').count(),6);
 // Existing Method C registration (only actual unique physical anchors).
 const checks=panel.locator('.ux-anchor');for(const i of [0,1,2])await checks.nth(i).check();
 await id('register').click();await panel.getByText(/Registration residuals:/).waitFor();
 // Removing a confirmed pair makes it a review candidate again, not silently confirmed.
 await panel.locator('.ux-remove-pair').first().click();await panel.getByText('5 object pairs',{exact:false}).waitFor();assert.equal(await link.count(),1);
 // Same canvas, numeric E/N/EL to X/Y/Z; user example distance 50.01 mm.
 await dyn('mode').selectOption('srss');
 for(const [s,fields] of [['A',['/E','/N','/EL']],['B',['/X','/Y','/Z']]])for(let i=0;i<3;i++)await dyn(s+'-path-'+i).selectOption(fields[i]);
 await id('dynRun').click();await panel.getByText('1 unique available',{exact:false}).waitFor();
 assert.equal(await link.count(),1);assert.ok((await id('dynPanel').innerText()).includes('50.01'));
 await id('dynHigh').click();assert.equal(await id('dynApprove').isDisabled(),true); // 50.01 > half tolerance
 await id('dynAll').click();await id('dynApprove').click();await panel.getByText('6 object pairs',{exact:false}).waitFor();
 // New input invalidates all old review mappings, candidates, and download authority.
 await id('fileB').setInputFiles({name:'Replacement-B.uxml',mimeType:'application/xml',buffer:Buffer.from(create('B'))});await panel.getByText('Replacement-B.uxml',{exact:false}).waitFor();assert.equal(await panel.locator('svg line[aria-label="Remove confirmed pair"]').count(),0);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({status:'PASS',compositeRegex:true,dynamicCanvasZoom:true,candidateReceipt:true,explicitApproval:true,registration:true,srss:true,highConfidence:true,staleInvalidation:true,rejectionPersistence:true,explicitRestore:true,recipeScope:true,cancelPreservesRejection:true}));
 await runGeometryNavigation(browser,url);
}finally{await browser?.close();server.kill()}
