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
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CII_CHROMIUM_PATH?{executablePath:process.env.CII_CHROMIUM_PATH}:{})});const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
 for(const [side,file] of [['A','SOURCE 3.CII'],['B','TARGET 3-1.CII']]){
  await page.locator('#file'+side).setInputFiles(root+'/benchmarks/compare-source/'+file);
  await page.locator('[data-review-scope="prepare:'+side+'"]').waitFor({timeout:60000});
  await page.waitForFunction(({side,file})=>{const m=document.querySelector('#registry .file.'+side.toLowerCase()+' .meta');return m?.querySelector('strong')?.textContent===file&&m.textContent.includes('Not promoted')&&!m.textContent.includes('unvalidated')&&document.querySelector('#status')?.textContent.includes('Validation complete')},{side,file},{timeout:60000});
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
 // Real pointer gestures on two independent native-model canvases.
 // Focus the exact reviewed nodes: dense fitted views may legitimately have no isolated hit.
 for(const [side,id] of [['A','20030'],['B','7030']]){
   await page.locator('#node'+side).fill(id);await page.locator('#select'+side).click();
 }
 await page.locator('#focusSel').click();
 await page.locator('#mapMode').click();
 const point=async (side,id)=>page.locator('#can'+side).evaluate((el,id)=>{
   const c=el._workbenchCanvas,r=el.getBoundingClientRect();
   const pts=c.points.filter(p=>p.xy[0]>20&&p.xy[0]<r.width-20&&p.xy[1]>20&&p.xy[1]<r.height-20&&r.top+p.xy[1]>0&&r.top+p.xy[1]<innerHeight);
   const q=id?pts.find(p=>p.node===id):pts.find(p=>c.points.filter(k=>Math.hypot(k.xy[0]-p.xy[0],k.xy[1]-p.xy[1])<11).length===1);
   return q?{id:q.node,x:r.left+q.xy[0],y:r.top+q.xy[1]}:null;
 },id??null);
 await page.locator('#mappingSplit').scrollIntoViewIfNeeded();
 const pa=await point('A','20030'),pb=await point('B','7030');assert.ok(pa&&pb,'focused exact physical nodes in both fixtures');
 const drag=async (a,b)=>{await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:12});await page.mouse.up()};
 const links=kind=>page.locator('#mappingLinks [data-link="'+kind+'"]');
 await page.mouse.move(pa.x,pa.y);await page.mouse.down();await page.mouse.move((pa.x+pb.x)/2,(pa.y+pb.y)/2,{steps:4});
 await page.waitForFunction(()=>document.querySelector('[data-link="dragging"]').getAttribute('d')?.length>0);
 await page.keyboard.press('Escape');await page.mouse.up();assert.equal(await page.locator('[id^="removeP"]').count(),0);assert.match(await page.locator('#status').innerText(),/Connector cancelled/);
 // A pointer capture released before activation may never emit lostpointercapture.
 // It must not publish a pending pair, and a fresh gesture must immediately work.
 await page.locator('#canA').evaluate(e=>document.addEventListener('pointerdown',ev=>{if(ev.target===e)e.dataset.testPointer=String(ev.pointerId)},{capture:true,once:true}));
 await page.mouse.move(pa.x,pa.y);await page.mouse.down();
 await page.locator('#canA').evaluate(e=>{const id=Number(e.dataset.testPointer);if(!e.hasPointerCapture(id))throw Error('Connector did not acquire capture');e.releasePointerCapture(id)});
 await page.mouse.move(pb.x,pb.y,{steps:5});await page.mouse.up();
 assert.equal(await page.locator('[id^="removeP"]').count(),0);
 assert.doesNotMatch(await page.locator('#status').innerText(),/Pending mapping/);
 // Active capture loss must also cancel the connector, not merely its drawing.
 await page.locator('#canA').evaluate(e=>{e.dataset.testGot='0';e.dataset.testLost='0';document.addEventListener('pointerdown',ev=>{if(ev.target===e)e.dataset.testPointer=String(ev.pointerId)},{capture:true,once:true});e.addEventListener('gotpointercapture',()=>e.dataset.testGot='1',{once:true});e.addEventListener('lostpointercapture',()=>e.dataset.testLost='1',{once:true})});
 await page.mouse.move(pa.x,pa.y);await page.mouse.down();await page.mouse.move(pa.x+1,pa.y+1);
 assert.equal(await page.locator('#canA').getAttribute('data-test-got'),'1');
 await page.locator('#canA').evaluate(e=>e.releasePointerCapture(Number(e.dataset.testPointer)));
 await page.mouse.move(pb.x,pb.y,{steps:5});await page.mouse.up();
 assert.equal(await page.locator('#canA').getAttribute('data-test-lost'),'1');
 assert.equal(await page.locator('[id^="removeP"]').count(),0);
 assert.doesNotMatch(await page.locator('#status').innerText(),/Pending mapping/);
 await drag(pa,pb);
 assert.match(await page.locator('#status').innerText(),/Pending mapping 20030 → 7030/);
 console.log(JSON.stringify({ciiPointerPendingReleaseNoMapping:true,ciiActiveCaptureLossNoMapping:true,ciiFreshDragRecovered:true}));

 await page.waitForFunction(()=>document.querySelector('[data-link="pending"]').getAttribute('d')?.length>0);
 assert.equal(await page.locator('#nodeA').inputValue(),pa.id);assert.equal(await page.locator('#nodeB').inputValue(),pb.id);
 assert.equal(await page.locator('[id^="removeP"]').count(),0,'drop is pending only');
 await page.locator('#pairConfirm').click();await page.waitForFunction(()=>document.querySelector('#mappingLinks').dataset.visibleConfirmed==='1');
 assert.equal(await links('pending').getAttribute('d'),'');assert.equal(await page.locator('[id^="removeP"]').count(),1);
 const saved=await download('#saveMapping');assert.equal(saved.pairs[0].nodeA,pa.id);assert.equal(saved.pairs[0].nodeB,pb.id);
 // Projection redraw keeps DOM overlay bound to projected points; removal clears the confirmed visual.
 await page.locator('[data-proj="XZ"]').click();await page.waitForFunction(()=>document.querySelector('#mappingLinks').dataset.visibleConfirmed==='1');
 await page.locator('#removeP0').click();await page.waitForFunction(()=>document.querySelector('#mappingLinks').dataset.visibleConfirmed==='0');
 await page.locator('[data-proj="ISO"]').click();await page.locator('#mapMode').click();
 console.log('Method C pointer gesture: Esc cancels, drag selects exact A/B IDs, confirmation and saved mapping, projection redraw, removal; no writer.');

 for(const [x,y]of [['20030','7030'],['5010','7430']]){
  await page.locator('#nodeA').fill(x);await page.locator('#selectA').click();await page.locator('#nodeB').fill(y);await page.locator('#selectB').click();
  await page.locator('#anchorAdd').click();await page.locator('#pairConfirm').click();
 }
 await page.locator('#cComponent').selectOption('0:0');await page.locator('#runC').click();await page.waitForFunction(()=>{const s=document.querySelector('#status');return s?.textContent.includes('Method C review complete')||s?.classList.contains('error')},{},{timeout:60000});assert.match(await page.locator('#status').innerText(),/Method C review complete/);let c=await download('#exportC');assert.equal(c.activeComponent,'0:0');assert.equal(c.pairs[1].residual,null);assert.equal(c.write_authority,'NONE');
 await page.locator('#cComponent').selectOption('1:1');assert.equal(await page.locator('#exportC').isDisabled(),true);await page.locator('#runC').click();await page.waitForFunction(()=>{const s=document.querySelector('#status');return s?.textContent.includes('Method C review complete')||s?.classList.contains('error')},{},{timeout:60000});assert.match(await page.locator('#status').innerText(),/Method C review complete/);c=await download('#exportC');assert.equal(c.activeComponent,'1:1');assert.equal(c.pairs[0].residual,null);assert.ok(c.pairs[1].residual);
 await page.locator('[data-tab="transfer"]').click();assert.match(await page.locator('#main').innerText(),/locked/i);assert.deepEqual(errors,[]);
 console.log('Actual Source3/Target3-1 browser: 126 Method A spatial review pairs, two explicit component scopes; independent Method C switch and stale-export guard, Transfer locked.');
}finally{if(browser)await browser.close();server.kill()}
