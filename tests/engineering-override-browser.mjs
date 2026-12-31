import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parseSections,inspectNativeProfile,shaText} from '../core/native-profile.mjs';
import {restraintIndex} from '../core/restraint-transfer-review.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn('python3',['launch_preview.py','--no-open','--port','8146'],{cwd:root,stdio:['ignore','pipe','ignore']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CII_CHROMIUM_PATH?{executablePath:process.env.CII_CHROMIUM_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
 const wait=async text=>{await page.waitForFunction(t=>document.querySelector('#status')?.textContent.includes(t)||document.querySelector('#status')?.classList.contains('error'),text,{timeout:60000});assert.match(await page.locator('#status').innerText(),new RegExp(text));};
 for(const [side,file] of [['A','S1.CII'],['B','T.CII']]){
  await page.locator('#file'+side).setInputFiles(root+'/benchmarks/method-c/'+file);
  await page.waitForFunction(({side,file})=>{const m=document.querySelector('#registry .file.'+side.toLowerCase()+' .meta');return m?.querySelector('strong')?.textContent===file&&m.textContent.includes('Not promoted')&&!m.textContent.includes('unvalidated')&&document.querySelector('#status')?.textContent.includes('Validation complete')&&!!document.querySelector('[data-review-scope="prepare:'+side+'"]')},{side,file},{timeout:60000});
  await page.locator('#promote').click();await page.locator('#ack').check();await page.locator('#confirmPromote').click();await page.locator('#dialog').waitFor({state:'hidden'});
 }
 await page.locator('[data-tab="compare"]').click();await page.locator('#methodC').click();
 for(const [a,b]of [['3870','870'],['4960','1060']]){
  await page.locator('#nodeA').fill(a);await page.locator('#selectA').click();await page.locator('#nodeB').fill(b);await page.locator('#selectB').click();await page.locator('#pairConfirm').click();await page.locator('#anchorAdd').click();
 }
 await page.locator('#cTol').fill('100,100,100');await page.locator('#runC').click();await wait('Method C review complete');
 const download=async id=>{const d=page.waitForEvent('download');await page.locator(id).click();return JSON.parse(await fs.readFile(await(await d).path(),'utf8'))};
 const before=await download('#exportC');assert.equal(before.candidates.rows.length,57);assert.equal(before.anchors.length,2);
 await page.locator('#confirmCandidates').click();await wait('Method C review complete');const mapped=await download('#exportC');assert.equal(mapped.pairs.length,41);
 await page.locator('[data-tab="transfer"]').click();await page.locator('#trMethod').selectOption('C');await page.locator('#trSelectAll').click();
 await page.waitForFunction(()=>document.querySelector('#main').textContent.includes('41 explicitly selected'));
 // Master checkbox selects every unique whole-member row, never the held one.
 await page.locator('#trMemberMaster').check();
 await page.waitForFunction(()=>document.querySelector('#main').textContent.includes('38 selected / 38 unique candidates'));
 assert.equal(await page.locator('input[data-member-a]:checked').count(),38);
 await page.locator('#trMemberClear').click();assert.equal(await page.locator('input[data-member-a]:checked').count(),0);
 await page.locator('#trMemberAll').click();assert.equal(await page.locator('input[data-member-a]:checked').count(),38);

 await page.locator('#trDirection').selectOption('B_TO_A');
 for(const p of ['wall_thickness','nodeAttachments'])await page.locator('#trF-'+p).check();
 await page.locator('#trAck').check();await page.locator('#trGenerate').click();await wait('Read-only transfer preview');
 const r=await download('#trJSON'),cs=r.engineeringOverrides;
 assert.equal(r.counts.members,38);assert.ok(cs.some(c=>c.target.node==='3790'&&c.actions.includes('add')));assert.ok(cs.some(c=>c.target.node==='3870'&&c.sourceSlot?.type===8));
 assert.equal(await page.locator('details.proposal-evidence[open]').count(),0);
 // Bulk buttons select exact eligible rows across pages, never deletion.
 if(await page.locator('#trOverrideHigh').isEnabled()){
  await page.locator('#trOverrideHigh').click();assert.equal(await page.locator('input[id^="trOverrideP"]:checked').count(),cs.filter(c=>c.confidence==='HIGH'&&c.actions.includes('source')).length);
 }
 await page.locator('#trOverrideAll').click();assert.equal(await page.locator('#trOverrideBuild').isDisabled(),true);
 const n=cs.filter(c=>c.actions.some(x=>x!=='delete'&&x!=='custom')).length;
 assert.equal(await page.locator('input[id^="trOverrideP"]:checked').count(),n);
 await page.locator('#trOverrideAxes').check();await page.locator('#trOverridePreview').click();await wait('Engineering override preview verified');
 assert.equal(await page.locator('#trOverrideDownload').isDisabled(),true);
 await page.locator('#trOverrideAck').check();await page.locator('#trOverrideBuild').click();await wait('Engineering review copy ready');
 const copy=await download('#trOverrideReceipt');const d=page.waitForEvent('download');await page.locator('#trOverrideDownload').click();const downloaded=await fs.readFile(await(await d).path(),'utf8');
 assert.equal(downloaded,copy.output_text);const model=inspectNativeProfile(downloaded),ix=restraintIndex(model);assert.ok(model.geometryOk);assert.equal(ix.get('3790')[0].type,14);assert.deepEqual(ix.get('3870').map(x=>x.type).sort((a,b)=>a-b),[8,14]);assert.equal(copy.undoSha256,r.sourceSha);
 await page.locator('#trOverrideClear').click();assert.equal(await page.locator('#trOverrideDownload').isDisabled(),true);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({status:'PASS',rows:r.counts.rows,selected:n,wall:copy.wallChanges.length,slots:copy.slotChanges.length,previewApprovalSeparated:true,compactEvidence:true,download:copy.postSha256,undo:copy.undoSha256}));
}finally{if(browser)await browser.close();server.kill()}
