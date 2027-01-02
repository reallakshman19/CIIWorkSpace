// Actual browser journey: rich source sample, CAD selection, native downloads, draft and held fitting review.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {buildXmlBuilder,RICH_SAMPLE,FITTING_REVIEW_SAMPLE} from '../ports/xml-builder/builder.mjs';
import {installSimpleXmlDom} from '../ports/xml-builder/evidence/simple-xml-dom.test-adapter.mjs';
import {fromUxmlXml,convertRoute} from '../ports/converters/core.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');installSimpleXmlDom();
const root=fileURLToPath(new URL('..',import.meta.url)),server=spawn('python3',['launch_preview.py','--no-open','--port','8131'],{cwd:root,stdio:['ignore','pipe','ignore']});
let browser;try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,executablePath:process.env.XB_CHROMIUM_PATH||undefined,args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(url)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url())});
 await page.goto(url);await page.locator('[data-tab="xml-builder"]').click();const xb=page.locator('.native-port[data-port="xml-builder"]'),q=k=>xb.locator('[data-xb-'+k+']'),pane=k=>xb.locator('[data-xb-pane="'+k+'"]'),input=k=>xb.locator('[data-tab="'+k+'"]');
 await q('rich').click();await q('build').click();await page.waitForFunction(()=>document.querySelector('[data-xb-count]')?.textContent.includes('18 unique nodes'));
 await pane('canvas').click();await q('canvas').waitFor();await page.waitForFunction(()=>document.querySelector('[data-xb-canvas]')?._workbenchCanvas?.points.length===18);
 const sample=buildXmlBuilder(RICH_SAMPLE);assert.match(await q('inspector').innerText(),/Select a node or member/);
 const layout=await q('canvas').evaluate(cv=>({y:cv.getBoundingClientRect().top,w:cv.clientWidth,h:cv.clientHeight,left:cv.previousElementSibling.clientWidth,right:cv.nextElementSibling.clientWidth}));assert.ok(layout.y<520&&layout.h>=430&&layout.left>=300&&layout.right>=280,JSON.stringify(layout));if(process.env.XB_EVIDENCE_DIR){await fs.mkdir(process.env.XB_EVIDENCE_DIR,{recursive:true});await page.screenshot({path:process.env.XB_EVIDENCE_DIR+'/rich-canvas.png'});}
 await q('left').evaluate(e=>{e.value='420';e.dispatchEvent(new Event('input',{bubbles:true}))});assert.ok(await q('canvas').evaluate(e=>e.previousElementSibling.clientWidth)>390);
 await q('focus').click();assert.equal(await q('canvas').evaluate(e=>getComputedStyle(e.previousElementSibling).display),'none');await q('focus').click();
 // Actual canvas node hit, fit/zoom/pan/orbit and keyboard. Use current CSS pixel geometry and visible point.
 await q('projection').selectOption('XZ');await q('canvas').scrollIntoViewIfNeeded();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const hit=await q('canvas').evaluate(cv=>{const r=cv.getBoundingClientRect(),pts=cv._workbenchCanvas.points;const p=pts.find(x=>x.xy[0]>15&&x.xy[0]<r.width-15&&x.xy[1]>15&&x.xy[1]<r.height-15&&r.top+x.xy[1]>80&&r.top+x.xy[1]<innerHeight-15&&document.elementFromPoint(r.left+x.xy[0],r.top+x.xy[1])===cv&&pts.filter(y=>Math.hypot(x.xy[0]-y.xy[0],x.xy[1]-y.xy[1])<11).length===1);return p?{x:r.left+p.xy[0],y:r.top+p.xy[1],id:p.node}:null});assert.ok(hit);
 await page.mouse.click(hit.x,hit.y);assert.match(await q('inspector').innerText(),new RegExp('Node\\s+'+hit.id));await q('canvas').focus();await page.keyboard.press('Home');assert.match(await q('inspector').innerText(),/Node\s+100/);
 const zoom0=await q('canvas').evaluate(e=>e._workbenchCanvas.zoom);await q('zoom-in').click();assert.ok(await q('canvas').evaluate(e=>e._workbenchCanvas.zoom)>zoom0);await q('fit').click();
 await q('canvas').scrollIntoViewIfNeeded();const box=await q('canvas').boundingBox();const x=box.x+box.width/2,y=box.y+Math.min(box.height/2,innerHeightSafe());function innerHeightSafe(){return 180;}
 const pan0=await q('canvas').evaluate(e=>[...e._workbenchCanvas.pan]);await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+45,y+25,{steps:5});await page.mouse.up();assert.notDeepEqual(await q('canvas').evaluate(e=>e._workbenchCanvas.pan),pan0);
 await page.mouse.move(x,y);await page.mouse.wheel(0,-120);await page.waitForFunction(()=>document.querySelector('[data-xb-canvas]')._workbenchCanvas.zoom>1);
 await q('orbit').click();assert.equal(await q('canvas').evaluate(e=>e._workbenchCanvas.interactionMode),'orbit');await q('canvas').scrollIntoViewIfNeeded();const ob=await q('canvas').boundingBox();await page.mouse.move(ob.x+ob.width/2,ob.y+180);await page.mouse.down();await page.mouse.move(ob.x+ob.width/2+35,ob.y+200,{steps:5});await page.mouse.up();assert.ok(await q('canvas').evaluate(e=>!!e._workbenchCanvas.camera));await q('pan').click();await q('fit').click();
 await q('edit-row').click();await page.waitForFunction(expected=>{const e=document.querySelector('[data-xb-table]');return e&&e.value.slice(e.selectionStart,e.selectionEnd)===expected},RICH_SAMPLE.coordinateRows.split('\n')[1]);assert.equal(await q('table').evaluate(e=>e.value.slice(e.selectionStart,e.selectionEnd)),RICH_SAMPLE.coordinateRows.split('\n')[1]);
 await pane('canvas').click();assert.match(await q('inspector').innerText(),/Node\s+100/);
 await pane('ports').click();await xb.locator('[data-xml-cii-5b-canvas]').waitFor();assert.match(await q('topology').innerText(),/Components: 16 \| Edges: 14/);await pane('review').click();await xb.locator('[data-review-scope="xml-builder"]').waitFor();
 const dl=async loc=>{const pending=page.waitForEvent('download');await loc.click();return fs.readFile(await(await pending).path(),'utf8')};
 assert.equal(await dl(xb.locator('[data-xb-dl="xml"]')),sample.xmlText);assert.equal(await dl(xb.locator('[data-xb-dl="psi"]')),sample.psiXmlText);assert.equal(await dl(xb.locator('[data-xb-dl="inputxml"]')),sample.inputXmlText);
 const uxml=await dl(q('uxml'));const doc=fromUxmlXml(uxml);assert.equal(doc.header.analysisRelease,'BLOCKED');assert.equal(doc.segments.length,16);assert.equal(doc.supports.length,9);assert.equal(doc.supports.flatMap(s=>[s.restraint,...(s.restraint.additionalRestraints||[])]).length,10);assert.equal(doc.sources.find(s=>s.id==='PSI116').sourceText,sample.psiXmlText);
 const restore=await convertRoute('uxml-to-xml',uxml,'builder.uxml');assert.equal(restore.outputs.find(o=>o.name.endsWith('.xml')).text,sample.psiXmlText);
 // Delay the actual converter worker, cancel the input revision, then release it:
 await page.evaluate(()=>{
   const NativeWorker=window.Worker;
   window.Worker=class extends NativeWorker{
     constructor(url,options){super(url,options);this.isConverter=String(url).includes('/ports/converters/worker.mjs');}
     postMessage(message,...rest){
       if(!this.isConverter)return super.postMessage(message,...rest);
       window.__xbRelease=()=>{this.addEventListener('message',()=>window.__xbWorkerCompleted=true,{once:true});super.postMessage(message,...rest);};
       window.Worker=NativeWorker;
     }
   };
 });
 let staleDownloads=0;const staleListener=()=>staleDownloads++;page.on('download',staleListener);
 await q('uxml').click();await page.waitForFunction(()=>typeof window.__xbRelease==='function');await q('cancel').click();await page.evaluate(()=>window.__xbRelease());await page.waitForFunction(()=>window.__xbWorkerCompleted===true);await page.waitForTimeout(400);
 assert.equal(staleDownloads,0);page.off('download',staleListener);assert.equal(await q('uxml').isDisabled(),true);
 await q('rich').click();await q('build').click();await page.waitForFunction(()=>document.querySelector('[data-xb-count]')?.textContent.includes('18 unique nodes'));await pane('review').click();
 // Sequential Sketcher reuses the same selected model and commits only the source draft.
 await pane('sketch').click();await q('nodes').locator('[data-xb-node="110"]').click();
 await xb.locator('[data-xb-sketch-field="x"]').fill('101900');await q('sketch-propose').click();await q('sketch-apply').waitFor();
 assert.equal(await xb.locator('[data-xb-dl="xml"]').isDisabled(),true);
 await q('sketch-cancel').click();assert.equal(await xb.locator('[data-xb-dl="xml"]').isDisabled(),false);
 await q('sketch-propose').click();await q('sketch-apply').click();
 await page.waitForFunction(()=>document.querySelector('[data-xb-inspector]').textContent.includes('101900'));
 await pane('review').click();const edited=await dl(xb.locator('[data-xb-dl="xml"]'));
 const expected=buildXmlBuilder({...RICH_SAMPLE,coordinateRows:RICH_SAMPLE.coordinateRows.replace('101800','101900')});
 assert.equal(edited,expected.xmlText);
 const sketchReceipt=JSON.parse(await dl(xb.locator('[data-xb-dl="receipt"]')));assert.equal(sketchReceipt.sequentialSketchEdits.length,1);
 await pane('sketch').click();await q('sketch-undo').click();await page.waitForFunction(()=>document.querySelector('[data-xb-inspector]').textContent.includes('101800'));
 await pane('review').click();assert.equal(await dl(xb.locator('[data-xb-dl="xml"]')),sample.xmlText);
 // Separate original draft save still round-trips byte-exact after undo.
 const draftPending=page.waitForEvent('download');await q('source').click();const draft=await draftPending,path=await draft.path();assert.deepEqual(JSON.parse(await fs.readFile(path,'utf8')).tables,RICH_SAMPLE);
 // Header-only component source retains optional declared fields in the
 // visual add-row form, with no silent fallback to default headings.
 const headerOnly={schema:'CiiWorkbench.XmlBuilderDraft.v1',drop:false,threshold:'6',radiusDefault:'1.5',tables:{...RICH_SAMPLE,weightRows:'BranchName\tNodeNumber\tComponentType\tRigid\tEndpoint\tWeight\tComponentRefNo\tBendRadius'}};
 await q('load-draft').setInputFiles({name:'header-only.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(headerOnly))});
 await page.waitForFunction(()=>document.querySelector('[data-xb-status]').textContent.includes('Draft restored'));
 await q('build').click();await page.waitForFunction(()=>document.querySelector('[data-xb-count]')?.textContent.includes('18 unique nodes'));await pane('sketch').click();
 await q('nodes').locator('[data-xb-node="110"]').click();await q('sketch-table').selectOption('weightRows');
 await xb.locator('[data-xb-sketch-field="bendRadius"]').waitFor();await xb.locator('[data-xb-sketch-field="componentType"]').fill('PIPE');
 await xb.locator('[data-xb-sketch-field="rigid"]').fill('0');await xb.locator('[data-xb-sketch-field="endpoint"]').fill('2');await xb.locator('[data-xb-sketch-field="weight"]').fill('0');await xb.locator('[data-xb-sketch-field="bendRadius"]').fill('150');
 await q('sketch-propose').click();await q('sketch-apply').click();
 await page.waitForFunction(()=>document.querySelector('[data-xb-inspector]').textContent.includes('150'));
 await pane('review').click();const changedDraft=JSON.parse(await dl(q('source')));assert.match(changedDraft.tables.weightRows,/bendRadius/);
 await pane('sketch').click();await q('sketch-undo').click();await page.waitForFunction(()=>document.querySelector('[data-xb-status]').textContent.includes('Build complete'));
 assert.equal(JSON.parse(await dl(q('source'))).tables.weightRows,headerOnly.tables.weightRows);
 // The exact padded-ID falsifier: both adjacent edges must be checked before Apply.
 const insertDraft={...headerOnly,tables:{branchRows:'BranchName\tNodeNumber\tBoreMm\tWallThickness\tOutsideDiameter\n/B1\t100\t100\t6\t114.3',coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n/B1\t100\t0\t0\t0\n/B1\t110\t500\t0\t0\n/B1\t120\t1000\t0\t0',weightRows:'',restraintRows:'',dtxrRows:''}};
 await q('load-draft').setInputFiles({name:'insertion.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(insertDraft))});
 await page.waitForFunction(()=>document.querySelector('[data-xb-status]').textContent.includes('Draft restored'));
 await q('build').click();await page.waitForFunction(()=>document.querySelector('[data-xb-count]').textContent.includes('3 unique nodes'));await pane('sketch').click();
 await q('nodes').locator('[data-xb-node="100"]').click();await q('sketch-operation').selectOption('insert');
 await q('sketch-new').fill(' 8 ');await xb.locator('[data-xb-sketch-field="y"]').fill('0');await xb.locator('[data-xb-sketch-field="z"]').fill('0');
 for(const x of ['0','500']){await xb.locator('[data-xb-sketch-field="x"]').fill(x);await q('sketch-propose').click();assert.match(await q('status').innerText(),/zero-length/);assert.equal(await q('sketch-apply').count(),0);}
 await xb.locator('[data-xb-sketch-field="x"]').fill('250');await q('sketch-propose').click();await q('sketch-apply').waitFor();
 const insertion=JSON.parse(await q('sketch-preview').locator('pre').innerText());assert.deepEqual(insertion.route,[{from:'100',to:'8',lengthMm:250},{from:'8',to:'110',lengthMm:250}]);
 await q('sketch-cancel').click();assert.deepEqual(JSON.parse(await dl(q('source'))).tables,insertDraft.tables);
 await q('fitting').click();await q('build').click();await page.waitForFunction(()=>document.querySelector('[data-xb-count]')?.textContent.includes('24 unique nodes'));await pane('review').click();assert.equal(await q('uxml').isDisabled(),true);assert.equal(await xb.locator('[data-xb-dl="inputxml"]').isDisabled(),true);assert.equal(await dl(xb.locator('[data-xb-dl="xml"]')),buildXmlBuilder(FITTING_REVIEW_SAMPLE).xmlText);
 assert.match(await q('results').innerText(),/PSI\/UXML: HOLD/);await xb.locator('[data-issue-ref="530"]').first().click();await pane('canvas').click();await page.waitForFunction(()=>document.querySelector('[data-xb-inspector]').textContent.includes('530'));
 await q('load-draft').setInputFiles(path);await page.waitForFunction(()=>document.querySelector('[data-xb-status]').textContent.includes('Draft restored'));assert.equal(await xb.locator('[data-xb-dl="xml"]').isDisabled(),true);
 await input('coordinateRows').click();assert.equal(await q('table').inputValue(),RICH_SAMPLE.coordinateRows);
 // Responsive widths, model continuity and explicit invalidation.
 await q('build').click();await pane('canvas').click();await page.waitForFunction(()=>document.querySelector('[data-xb-count]').textContent.includes('18 unique nodes'));
 const widths=[];for(const width of [1280,1440,1920]){await page.setViewportSize({width,height:900});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));widths.push(await q('canvas').evaluate(c=>({viewport:innerWidth,canvas:c.clientWidth,body:document.documentElement.scrollWidth})));}assert.ok(widths.every(w=>w.canvas>200&&w.body<=w.viewport+3),JSON.stringify(widths));
 await pane('input').click();await q('table').fill(RICH_SAMPLE.coordinateRows.replace('100000','100001'));assert.equal(await xb.locator('[data-xb-dl="xml"]').isDisabled(),true);await pane('canvas').click();assert.match(await q('count').innerText(),/No current model/);
 // User-facing short-drop transaction: preview cannot remove a station or allow native export until approved; Undo is exact.
 const short={schema:'CiiWorkbench.XmlBuilderDraft.v1',drop:true,threshold:'6',radiusDefault:'1.5',tables:{branchRows:'BranchName\tNodeNumber\tBoreMm\tWallThickness\tOutsideDiameter\n/B1\t10\t100\t6\t114.3',coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n/B1\t10\t0\t0\t0\n/B1\t20\t4\t0\t0\n/B1\t30\t100\t0\t0',weightRows:'',restraintRows:'',dtxrRows:''}};
 await q('load-draft').setInputFiles({name:'short.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(short))});await page.waitForFunction(()=>document.querySelector('[data-xb-status]').textContent.includes('Draft restored'));
 await q('build').click();await q('apply').waitFor();assert.equal(await xb.locator('[data-xb-dl="inputxml"]').isDisabled(),true);
 const original=await dl(xb.locator('[data-xb-dl="xml"]'));assert.equal((original.match(/<Node>/g)||[]).length,3);
 await q('apply').click();assert.match(await q('status').innerText(),/approval/);await q('approve').check();await q('apply').click();await q('undo-drop').waitFor();
 const after=await dl(xb.locator('[data-xb-dl="xml"]'));assert.equal((after.match(/<Node>/g)||[]).length,2);assert.match(after,/<ElementLengthMm>100\.000000<\/ElementLengthMm>/);
 await q('undo-drop').click();await page.waitForFunction(()=>document.querySelector('[data-xb-results]').textContent.includes('3 source stations'));assert.equal(await dl(xb.locator('[data-xb-dl="xml"]')),original);
 // Large user draft via actual file input: cancel after the worker starts, not
 // before the main-thread build starts. Source remains available for fresh build.
 const large={...short,drop:false,tables:{branchRows:short.tables.branchRows,coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n'+Array.from({length:10000},(_,i)=>'/B1\t'+(10+i*10)+'\t'+i*100+'\t0\t0').join('\n'),weightRows:'',restraintRows:'',dtxrRows:''}};
 await q('load-draft').setInputFiles({name:'large.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(large))});await page.waitForFunction(()=>document.querySelector('[data-xb-status]').textContent.includes('Draft restored'));
 const workerReady=page.waitForEvent('worker',w=>w.url().includes('build-worker.mjs'));await q('build').click();await workerReady;await page.waitForFunction(()=>document.querySelector('[data-xb-status]').dataset.xbBuildPhase==='computing');await q('cancel').click();await page.waitForTimeout(400);
 assert.match(await q('status').innerText(),/cancelled/);assert.equal(await xb.locator('[data-xb-dl="xml"]').isDisabled(),true);
 await input('coordinateRows').click();assert.equal(await q('table').inputValue(),large.tables.coordinateRows);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const dpi=await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1.5});await dpi.goto(url);await dpi.locator('[data-tab="xml-builder"]').click();await dpi.locator('[data-xb-rich]').click();await dpi.locator('[data-xb-build]').click();await dpi.waitForFunction(()=>document.querySelector('[data-xb-canvas]')?._workbenchCanvas?.points.length===18);
 const ratio=await dpi.locator('[data-xb-canvas]').evaluate(c=>c.width/c.getBoundingClientRect().width);assert.ok(Math.abs(ratio-1.5)<.02);await dpi.close();
 if(process.env.XB_EVIDENCE_DIR)await fs.writeFile(process.env.XB_EVIDENCE_DIR+'/layout-and-dpi.json',JSON.stringify({layout,widths,deviceScaleFactor:ratio,authority:'BROWSER_REVIEW_ONLY'},null,2));
 console.log(JSON.stringify({status:'PASS',layout,widths,checks:['rich sample 18 stations / 16 members / 10 restraint slots','actual direct pointer and keyboard','resizable panels, focus, fit, pan/orbit controls','exact source row link','5B evidence','XML/PSI/InputXML byte equality','UXML 16 segments and ten raw restraint slots; exact original recovery','held advanced fitting sample','draft import and stale export gate','responsive width matrix, no page or network errors']},null,2));
}finally{if(browser)await browser.close();server.kill();}
