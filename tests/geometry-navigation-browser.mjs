import {runPointerCustody} from './geometry-pointer-browser.mjs';
// Real application, same browser and fixtures for predecessor/current timing. No mock renderer.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {physicalFixture} from './geometry-fixture.mjs';
const predecessor='4556b4617b281e457f3237b7c69af4cef6386360';
const cwd=fileURLToPath(new URL('..',import.meta.url));
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
function handles(page){const panel=page.locator('[data-port="uxml-compare"]');return {panel,id:s=>panel.locator('[data-id="'+s+'"]'),svg:panel.locator('.ux-geometry svg'),stage:s=>panel.locator('[data-stage="'+s+'"]')}}
async function load(page,url,n,fixtures,modern){
 await page.goto(url);await page.locator('[data-tab="uxml-compare"]').click();
 const {panel,id,stage,svg}=handles(page);
 await stage('types').click();
 for(const s of ['A','B']){await id('file'+s).setInputFiles({name:n+'-'+s+'.uxml',mimeType:'application/xml',buffer:fixtures[s]});await panel.getByText(n+'-'+s+'.uxml',{exact:false}).waitFor({timeout:180000})}
 for(const s of ['A','B'])await panel.locator('.ux-endpoint[data-side="'+s+'"]').filter({hasText:'/UXML/Anchors/Item'}).click({timeout:180000});
 await stage('geometry').click({timeout:180000});
 await svg.waitFor({timeout:180000});
 if(modern)await page.waitForFunction(n=>Number(document.querySelector('[data-port="uxml-compare"] .ux-geometry svg')?.dataset.totalPoints)===n*2,n,{timeout:180000});
 return handles(page);
}
async function receipt(page,h){
 await h.stage('review').click();const download=page.waitForEvent('download');await h.id('receipt').click();const result=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));await h.stage('geometry').click();return result;
}
async function gestureTimes(h){
 return h.svg.evaluate(async svg=>{
  const r=svg.getBoundingClientRect(),samples={zoom:[],pan:[]},wait=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  for(let i=0;i<5;i++){
   const t=performance.now();svg.dispatchEvent(new WheelEvent('wheel',{deltaY:i%2?200:-200,clientX:r.left+r.width*.25,clientY:r.top+r.height*.5,bubbles:true,cancelable:true}));await wait();samples.zoom.push(performance.now()-t);
  }
  return samples;
 });
}
async function panTimes(page,h){
 const samples=[];
 // Real browser pointer capture; drag on empty top-left margin after restoring fit.
 await h.id('fit').click();await h.svg.scrollIntoViewIfNeeded();await h.svg.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const b=await h.svg.boundingBox();
 for(let i=0;i<5;i++){
  const marker=await h.svg.locator('circle[data-side="A"]').first().evaluate(e=>({key:e.dataset.key,x:e.getAttribute('cx'),y:e.getAttribute('cy')}));
  await page.mouse.move(b.x+12,b.y+12);await page.mouse.down();
  const t=Date.now();await page.mouse.move(b.x+12+(i%2?15:26),b.y+25,{steps:3});await page.mouse.up();
  await h.svg.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));samples.push(Date.now()-t);
  const after=await h.svg.evaluate((svg,key)=>{const e=[...svg.querySelectorAll('circle[data-side="A"]')].find(e=>e.dataset.key===key);return e?{x:e.getAttribute('cx'),y:e.getAttribute('cy')}:null},marker.key);assert.ok(!after||after.x!==marker.x||after.y!==marker.y,'Pan must actually move plotted geometry');
 }
 return samples;
}
export async function runGeometryNavigation(browser,url){
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});page.setDefaultTimeout(180000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const fixture=n=>Object.fromEntries(['A','B'].map(s=>[s,Buffer.from(physicalFixture(s,n))]));
 const h=await load(page,url,32,fixture(32),true);
 // Exact pair identities are always chosen explicitly.
 for(let i=0;i<32;i++){
  for(const s of ['A','B'])await h.id('obj'+s).selectOption({label:s+'-'+String(i).padStart(5,'0')});
  await h.id('pair').click();
 }
 const check=h.panel.locator('.ux-anchor');
 for(const n of [3,8,16,32]){
  for(let i=0;i<n;i++)if(!await check.nth(i).isChecked())await check.nth(i).check();
  await h.id('register').click();await h.panel.getByText(/Registration residuals:/).waitFor();
  const proof=await receipt(page,h);assert.equal(proof.anchors.length,n);assert.equal(proof.pairs.length,32);assert.ok(proof.registration.accepted);assert.ok(proof.registration.residuals.every(r=>r<1e-7));
 }
 const before=await receipt(page,h),first=before.anchors[0],coords=()=>h.svg.locator('circle[data-side="A"]').evaluateAll(es=>es.map(e=>[e.dataset.key,e.getAttribute('cx'),e.getAttribute('cy')]));
 const start=await coords();
 for(const mode of ['XY','XZ','YZ','orbit','oblique']){
  const old=await h.svg.getAttribute('data-frame');await h.id('projection').selectOption(mode);await page.waitForFunction(old=>document.querySelector('[data-port="uxml-compare"] .ux-geometry svg').dataset.frame!==old,old);
  assert.equal(await h.svg.locator('line[aria-label="Remove confirmed pair"]').count(),32);
  assert.deepEqual((await coords()).map(x=>x[0]).sort(),start.map(x=>x[0]).sort());
 }
 await h.id('projection').selectOption('orbit');await h.id('yaw').fill('110');await h.id('pitch').fill('40');await h.id('fit').click();
 await page.waitForTimeout(100);assert.notDeepEqual(await coords(),start);
 await page.setViewportSize({width:800,height:900});await h.id('fit').click();await page.waitForTimeout(100);
 assert.ok(Number(await h.svg.getAttribute('data-visible-points'))===64);
 await page.setViewportSize({width:1440,height:900});await h.id('fit').click();
 const after=await receipt(page,h);assert.deepEqual(after,before);
 await h.panel.locator('.ux-remove-pair').nth(31).click();
 const remaining=await receipt(page,h);assert.equal(remaining.anchors.length,31);assert.deepEqual(remaining.anchors[0],first);assert.equal(remaining.registration,null);
 assert.deepEqual(errors,[]);
 // Paired comparison with the exact predecessor's real app. The temporary worktree is read-only.
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ux-geometry-baseline-')),base=path.join(dir,'tree');
 let server,oldPage,newPage;
 const timings=[];
 try{
  execFileSync('git',['worktree','add','--detach',base,predecessor],{cwd,stdio:'ignore'});
  server=spawn(process.env.PYTHON??'python',['launch_preview.py','--port','8172','--no-open'],{cwd:base,stdio:['ignore','pipe','pipe']});
  const [chunk]=await once(server.stdout,'data'),oldUrl=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(oldUrl);
  await page.close();
  for(const n of [1000,10000,50000]){
   const data=fixture(n);
   // Do not retain two full dense DOM/model revisions at the same time.
   oldPage=await browser.newPage({viewport:{width:1440,height:900}});oldPage.setDefaultTimeout(180000);
   const legacy=await load(oldPage,oldUrl,n,data,false);
   const oldZoom=(await gestureTimes(legacy)).zoom,oldPan=await panTimes(oldPage,legacy);await oldPage.close();oldPage=null;
   newPage=await browser.newPage({viewport:{width:1440,height:900}});newPage.setDefaultTimeout(180000);newPage.on('pageerror',e=>errors.push(e.message));
   const now=await load(newPage,url,n,data,true);
   const stats=await now.svg.evaluate(e=>({...e.dataset}));assert.equal(Number(stats.totalPoints),2*n);assert.equal(Number(stats.visiblePoints),2*n);assert.equal(Number(stats.segments),2*(n-1));assert.equal(stats.mode,'canvas');assert.ok(Number(stats.pointOverlay)<=480);
   // Exact object ID remains accessible beyond the former 2,000-point cap.
   const key='A-'+String(n-1).padStart(5,'0');await now.id('filterA').fill(key);await now.id('filterA').press('Tab');await now.id('objA').selectOption({label:key});await now.id('filterA').fill('');await now.id('filterA').press('Tab');
   const newZoom=(await gestureTimes(now)).zoom,newPan=await panTimes(newPage,now);await newPage.close();newPage=null;
   const result={pointsPerSide:n,stats,oldZoom,newZoom,oldPan,newPan,zoomReductionPct:100*(1-median(newZoom)/median(oldZoom)),panReductionPct:100*(1-median(newPan)/median(oldPan))};
   timings.push(result);console.log(JSON.stringify({geometryPerformance:result}));
  }
 }finally{await oldPage?.close();await newPage?.close();server?.kill();try{execFileSync('git',['worktree','remove','--force',base],{cwd,stdio:'ignore'})}catch{}await fs.rm(dir,{recursive:true,force:true});await page.close()}
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',geometryNavigation:{projectionModes:5,registrationCounts:[3,8,16,32],receiptInvariant:true,firstAnchorPreserved:true,narrowViewport:true,denseIdentity:true,performance:timings,performanceTargetMet:timings.every(x=>x.zoomReductionPct>=20&&x.panReductionPct>=20)}}));
 await runPointerCustody(browser,url);
}
