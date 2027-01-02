import {createRequire} from 'node:module';import {spawn} from 'node:child_process';import {once} from 'node:events';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {fileURLToPath} from 'node:url';import {parseDelimited} from '../ports/workflow-templates/table-source.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('..',import.meta.url)),server=spawn(process.env.PYTHON??'python',['launch_preview.py','--no-open','--port','8141'],{cwd:root,stdio:['ignore','pipe','pipe']});let browser;
try{const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1440,height:950},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Deterministically hold delivery of a real worker result, not a mocked report.
 await page.addInitScript(()=>{const NativeWorker=window.Worker;window.Worker=class extends NativeWorker{
  postMessage(data,...rest){if(data.kind==='navisReport'&&window.__holdNavis)this.heldReportId=data.id;return super.postMessage(data,...rest)}
  set onmessage(fn){super.onmessage=e=>{if(this.heldReportId!==undefined&&this.heldReportId===e.data.id){this.heldReportId=undefined;window.__releaseNavis=()=>fn(e);window.__navisReady=true}else fn(e)}}
  get onmessage(){return super.onmessage}
 }});
 await page.goto(url);
 await page.locator('[data-tab="uxml-workflows"]').click();const p=page.locator('.native-port[data-port="uxml-workflows"]'),w=k=>p.locator('[data-gw="'+k+'"]'),r=k=>p.locator('[data-rg="'+k+'"]'),rep=k=>p.locator('[data-gr="'+k+'"]');
 const xml='<exchange units="m"><viewpoints><view guid="V1" name="Review"><comments><comment id="1"><body>PS-101 REST, GUIDE</body></comment></comments><redlines><rltag id="1" commentid="1"><pos3d><pos3f x="1" y="2" z="3"/></pos3d></rltag></redlines></view></viewpoints></exchange>';
 await p.locator('[data-action="file"]').setInputFiles({name:'tags.xml',mimeType:'application/xml',buffer:Buffer.from(xml)});
 await p.locator('[data-navis-unit]').waitFor();assert.equal(await p.locator('[data-navis-unit]').inputValue(),'m');
 const frame=p.locator('[data-frame]').first();await frame.fill('Plant');await frame.press('Tab');await w('build').click();await w('result').waitFor({state:'visible'});
 assert.match(await w('counts').innerText(),/1 source\(s\).*1 role\(s\).*1 declared XYZ points/);assert.equal(await rep('kind').inputValue(),'navis');
 await rep('run').click();await page.waitForFunction(()=>document.querySelector('[data-gr="status"]')?.textContent.includes('1 report rows'));const dl=page.waitForEvent('download');await rep('csv').click();const exp=parseDelimited(await fs.readFile(await(await dl).path(),'utf8'),',').rows;assert.equal(exp[1][6],'PS-101 REST, GUIDE');
 await w('add').click();await p.locator('[data-action="file"]').last().setInputFiles({name:'supports.csv',mimeType:'text/csv',buffer:Buffer.from('Name of the element,PIPE,ISOMETRIC NOTES,POS\nPS-101,L-1,OLD,1000 2000 3000')});
 await p.locator('[data-role-index="1"] [data-field-index="3"]').waitFor();const role=p.locator('[data-role-index="1"]');const fr=role.locator('[data-frame]');await fr.fill('Plant');await fr.press('Tab');
 const pos=role.locator('[data-field-index="3"]');await pos.locator('[data-duplicate]').click();await pos.locator('[data-duplicate]').click();
 const regex='^\\s*([+-]?\\d+(?:\\.\\d+)?)\\s+([+-]?\\d+(?:\\.\\d+)?)\\s+([+-]?\\d+(?:\\.\\d+)?)\\s*$';
 for(let j=0;j<3;j++){const row=role.locator('[data-field-index="'+(3+j)+'"]');await row.locator('[data-kind]').selectOption('numeric');await row.locator('[data-unit]').selectOption('mm');await row.locator('[data-axis]').selectOption(['x','y','z'][j]);await row.locator('[data-parse]').fill(regex);await row.locator('[data-parse]').press('Tab');if(j){await row.locator('[data-capture]').fill(String(j+1));await row.locator('[data-capture]').press('Tab')}}
 await w('build').click();await w('result').waitFor({state:'visible'});assert.match(await w('counts').innerText(),/2 source\(s\).*2 role\(s\).*2 declared XYZ points/);
 await r('rules').locator('[data-mode]').selectOption('srss');await r('run').click();await page.waitForFunction(()=>document.querySelector('[data-rg="status"]')?.textContent.includes('1 candidates'));
 const edge=r('canvas').locator('line[data-edge]').first();await edge.focus();await edge.press('Enter');await page.waitForFunction(()=>document.querySelector('[data-rg="pair"]')?.textContent.includes('ELIGIBLE_CANDIDATE_REVIEW'));
 await r('reason').fill('Reviewed exact support location');await r('accept').click();await page.waitForFunction(()=>document.querySelector('[data-rg="status"]')?.textContent.includes('1 reviewed'));
 await r('supportId').selectOption('field1');await r('pipe').selectOption('field2');await r('existingNote').selectOption('field3');
 await r('navisReport').click();await page.waitForFunction(()=>document.querySelector('[data-rg="navisStatus"]')?.textContent.includes('1 support occurrences'));
 const dl2=page.waitForEvent('download');await r('navisCSV').click();const row=parseDelimited(await fs.readFile(await(await dl2).path(),'utf8'),',').rows[1];assert.deepEqual(row.slice(0,4),['PS-101','L-1','OLD','PS-101 REST, GUIDE']);
 // S01: old report arrives after field mapping was edited. All downloads
 // must remain disabled; a fresh report uses the new mapping.
 await page.evaluate(()=>{window.__holdNavis=true;window.__navisReady=false});
 await r('navisReport').click();await page.waitForFunction(()=>window.__navisReady);
 await r('existingNote').selectOption('field2');await page.evaluate(()=>{window.__holdNavis=false;window.__releaseNavis()});
 await page.waitForFunction(()=>document.querySelector('[data-rg="receipt"]').disabled===false);
 for(const key of ['navisCSV','navisXLSX','navisUXML','navisProof'])assert.equal(await r(key).isDisabled(),true);
 await r('navisReport').click();await page.waitForFunction(()=>document.querySelector('[data-rg="navisStatus"]')?.textContent.includes('1 support occurrences'));
 const dl3=page.waitForEvent('download');await r('navisCSV').click();const fresh=parseDelimited(await fs.readFile(await(await dl3).path(),'utf8'),',').rows[1];assert.deepEqual(fresh.slice(0,4),['PS-101','L-1','L-1','PS-101 REST, GUIDE']);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',checks:['Navis XML auto adapter','single-input note extraction','explicit frame and direct XYZ','POS capture UI','same-frame SRSS connector','live reviewed note association','existing ISONOTE preserved','S01 stale worker response discarded; all four downloads remain disabled; fresh mapping exported']}));
}finally{if(browser)await browser.close();server.kill()}
