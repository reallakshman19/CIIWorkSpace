// Actual browser acceptance: source revision, CAD edit transaction and worker gates.
// Uses repository launcher; no public deployment or external service.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {SAMPLE_TABLE_1,SAMPLE_TABLE_2,SAMPLE_TABLE_3,buildPipelineReview,reviewEvidence} from '../ports/pipeline/core.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn('python3',['launch_preview.py','--no-open','--port','8128'],{cwd:root,stdio:['ignore','pipe','ignore']});
let browser;
try{
 const [chunk]=await once(server.stdout,'data'),url=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];assert.ok(url);
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 const errors=[],external=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{requests.push(r.url());if(!r.url().startsWith(url)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url())});
 await page.goto(url);
 await page.locator('[data-tab="pipeline"]').click();
 const p=key=>page.locator('[data-p="'+key+'"]'),c=key=>page.locator('[data-c="'+key+'"]'),tab=key=>page.locator('[data-p-tab="'+key+'"]');
 await p('sample').waitFor();
 assert.equal(await page.locator('[data-p-tab]').count(),5);
 assert.ok(!requests.some(x=>x.endsWith('/ports/pipeline/core.mjs')),'Initial shell must not load generator');
 await p('sample').click();
 const before=await p('table1').inputValue();assert.equal(before,SAMPLE_TABLE_1);
 await tab('engineering').click();await c('catalogue-panel').waitFor();
 await tab('input').click();assert.equal(await p('table1').inputValue(),before);
 await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('63 review vertices'),{},{timeout:60000});
 await tab('model').click();await p('model-nodes').locator('button').first().waitFor();
 await p('model-nodes').locator('button').first().click();assert.match(await p('picked').innerText(),/nodeNumber/);
 await p('projection').selectOption('XY');
 // Actual pointer pick, not direct inspector callback; projecting the rendered canvas point to CSS.
 await p('model').scrollIntoViewIfNeeded();
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const hit=await p('model').evaluate(cv=>{const model=cv._workbenchCanvas,r=cv.getBoundingClientRect();const pt=model.points.find(p=>p.xy[0]>16&&p.xy[0]<r.width-16&&p.xy[1]>16&&p.xy[1]<r.height-16&&r.top+p.xy[1]>80&&r.top+p.xy[1]<innerHeight-16&&document.elementFromPoint(r.left+p.xy[0],r.top+p.xy[1])===cv&&model.points.filter(q=>Math.hypot(q.xy[0]-p.xy[0],q.xy[1]-p.xy[1])<11).length===1);return pt?{x:r.left+pt.xy[0],y:r.top+pt.xy[1],id:pt.node}:null;});assert.ok(hit);
 await p('model').evaluate(cv=>{window.pipelinePointerTrace=[];for(const type of ['pointerdown','pointerup','click'])cv.addEventListener(type,e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;window.pipelinePointerTrace.push({type,x,y,nearest:cv._workbenchCanvas.points.filter(q=>Math.hypot(q.xy[0]-x,q.xy[1]-y)<11).map(q=>q.node)});});});
 await page.mouse.click(hit.x,hit.y);const picked=await p('find-node').inputValue();assert.equal(picked,String(hit.id),JSON.stringify({hit,trace:await page.evaluate(()=>window.pipelinePointerTrace),inspector:await p('picked').innerText()}));
 await p('model').focus();await page.keyboard.press('Home');assert.equal(await p('find-node').inputValue(),String(rFirstNode()));
 function rFirstNode(){return buildPipelineReview({table1Text:SAMPLE_TABLE_1,table2Text:SAMPLE_TABLE_2,table3Text:SAMPLE_TABLE_3}).output.coordinateRows[0].nodeNumber;}
 // Resizable explorer width with actual CSS grid; focus canvas hides inspectors.
 await p('left-width').evaluate(e=>{e.value='420';e.dispatchEvent(new Event('input',{bubbles:true}));});
 assert.ok(await page.locator('[data-p-pane="model"] .wbp-workspace aside').first().evaluate(e=>e.getBoundingClientRect().width)>400);
 await p('focus-canvas').click();assert.equal(await page.locator('[data-p-pane="model"] .wbp-workspace aside').first().isVisible(),false);await p('focus-canvas').click();
 await tab('export').click();await page.waitForFunction(()=>document.querySelector('[data-p="gate"]').textContent.startsWith('HOLD:'));
 assert.equal(await p('download-xml').isDisabled(),true);
 const pending=page.waitForEvent('download');await p('download-coordinate').click();
 const actual=await fs.readFile(await (await pending).path(),'utf8');
 const r=buildPipelineReview({table1Text:SAMPLE_TABLE_1,table2Text:SAMPLE_TABLE_2,table3Text:SAMPLE_TABLE_3});
 assert.equal(actual,r.output.coordinateText,'Actual worker output must be exact direct-core TSV');
 // Load and Run on the same event turn, without an artificial wait.
 await page.evaluate(()=>{document.querySelector('[data-p="multi"]').click();document.querySelector('[data-p="run"]').click();});
 await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('30 review vertices'),{},{timeout:60000});
 await tab('cad').click();await p('cad-view').selectOption('sheet');
 await page.waitForFunction(()=>document.querySelector('[data-p="sheet-select"]').options.length===2&&!!document.querySelector('[data-p="sheet-canvas"]').dataset.renderedRevision);
 // Compute source-sheet first-point screen coordinates from independent geometry.
 const sheet=await p('sheet-canvas').evaluate(async cv=>{const mod=await import('./ports/pipeline/core.mjs');const pts=mod.parseTable1(document.querySelector('[data-p="table1"]').value),sh=mod.groupPointsIntoSheets(pts)[0],p=pts.slice(sh.startIndex,sh.endIndex+1),w=cv.parentElement.clientWidth,H=cv.parentElement.clientHeight,r=cv.getBoundingClientRect(),minX=Math.min(...p.map(q=>q.x)),maxX=Math.max(...p.map(q=>q.x)),minY=Math.min(...p.map(q=>q.y)),maxY=Math.max(...p.map(q=>q.y)),scale=Math.min((w-88)/(maxX-minX||1),(H-88)/(maxY-minY||1));return {x:(w/2+(p[0].x-(minX+(maxX-minX||1)/2))*scale)*r.width/w,y:(H/2-(p[0].y-(minY+(maxY-minY||1)/2))*scale)*r.height/H};});
 await p('sheet-canvas').click({position:sheet});await page.waitForFunction(()=>!document.querySelector('[data-p="sheet-delete"]').disabled);
 const listText=await p('table1').inputValue();await p('sheet-delete').click();assert.equal(await p('table1').inputValue(),listText);
 await p('sample').click();await page.waitForFunction(()=>document.querySelector('[data-p="sheet-select"]').options[1]?.textContent.includes('2 pts'));
 assert.equal(await p('sheet-delete').isDisabled(),true);assert.equal(await p('sheet-apply').isDisabled(),true);assert.equal(await p('table1').inputValue(),SAMPLE_TABLE_1);
 // Grade/key plan are draft-current without a run. The split uses a dedicated side-by-side canvas.
 await p('cad-view').selectOption('split');await page.waitForFunction(()=>document.querySelector('.wbp-split')&&document.querySelector('[data-p="legend"]').textContent.includes('Draft geometry'));
 const rects=await page.locator('.wbp-split canvas').evaluateAll(els=>els.map(e=>({x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,w:e.getBoundingClientRect().width})));assert.equal(rects.length,2);assert.ok(rects[1].x>rects[0].x+rects[0].w-4);
 await p('cad-view').selectOption('grade');
 await p('multi').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('multi-sheet source LIST sample'));
 await tab('cad').click();await c('rows').locator('[data-row]').first().waitFor();
 const baseline=await p('table2a').inputValue();
 const pick=c('rows').locator('[data-row^="table2a"]').first();await pick.check();
 await c('action').selectOption('precision');await c('y').fill('@1');await c('preview').click();
 assert.equal(await p('table2a').inputValue(),baseline,'Preview does not mutate source');
 await c('apply').click();assert.notEqual(await p('table2a').inputValue(),baseline);
 const changed=await p('table2a').inputValue();
 await c('undo').click();assert.equal(await p('table2a').inputValue(),baseline);
 await c('redo').click();assert.equal(await p('table2a').inputValue(),changed);
 await c('undo').click();assert.equal(await p('table2a').inputValue(),baseline);
 await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('30 review vertices'),{},{timeout:60000});
 await page.locator('[data-tab="converters"]').click();await page.locator('.native-port[data-port="converters"] select').first().waitFor();
 assert.ok(!requests.some(x=>x.endsWith('/ports/converters/core.mjs')),'Converters shell must not load heavy converter core');
 await page.locator('[data-tab="pipeline"]').click();assert.equal(await p('table2a').inputValue(),baseline);
 await tab('input').click();await p('table1').fill('A\t0\t0\t0\nB\t10\t0\t0');assert.equal(await p('download-evidence').isDisabled(),true);
 await tab('export').click();assert.match(await p('gate').innerText(),/HOLD/);
 // Explicit worker cancellation (on the same browser event loop turn).
 await p('sample').click();await page.evaluate(()=>{document.querySelector('[data-p="run"]').click();document.querySelector('[data-p="cancel-run"]').click()});
 assert.match(await p('status').innerText(),/Cancelled/);assert.equal(await p('download-coordinate').isDisabled(),true);
 // Positive reviewed straight-pipe input: exact InputXML and UXML physical/source ledger.
 const positiveValues={profileId:'normal-metallic',jobName:'SYNTHETIC-TEST',issueNo:'A',caesarVersion:'14.00',branchName:'B1',lineNo:'LINE-1',outsideDiameterMm:100,wallThickness:6,materialNumber:106,corrosionAllowance:0,insulationThickness:0,insulationDensity:0,fluidDensity:100,hydroPressure:15,pressure1:10,temperature1:120,bendScreeningEnabled:false,emitToInputXml:true,screeningOnlyAcknowledged:true,normalFittingPolicyId:'normal-standard-elbow',normalRadiusD:1.5};
 const positiveInput={table1Text:'100\t100\t200\t0\n110\t100\t210\t0',table2Text:'0\t1e2\n10\t2e2',table3Text:'PM-001\t0\t0',engineeringValues:positiveValues,sourceReference:'Synthetic explicitly specified test only'};
 await page.evaluate(input=>{
  const set=(selector,value)=>{const e=document.querySelector(selector);if(!e)throw Error('Missing '+selector);e.value=String(value);e.dispatchEvent(new Event('input',{bubbles:true}));};
  set('[data-p="mode"]','legacy');set('[data-p="table1"]',input.table1Text);set('[data-p="table2"]',input.table2Text);set('[data-p="table3"]',input.table3Text);set('[data-p="authority"]',input.sourceReference);
  for(const [k,v] of Object.entries(input.engineeringValues))set('[data-eng="'+k+'"]',v);
 },positiveInput);
 await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('Source XML ready.'),{},{timeout:60000});
 await tab('export').click();await page.waitForFunction(()=>document.querySelector('[data-p="gate"]').textContent.startsWith('Source InputXML gate READY'));
 const xdl=page.waitForEvent('download');await p('download-xml').click();const xml=await fs.readFile(await(await xdl).path(),'utf8');assert.equal(xml,buildPipelineReview(positiveInput).output.xmlText);
 const udl=page.waitForEvent('download');await p('download-uxml').click();const uxml=await fs.readFile(await(await udl).path(),'utf8');
 const {fromUxmlXml}=await import('../ports/converters/core.mjs');const doc=fromUxmlXml(uxml);assert.equal(doc.sources.find(s=>s.id==='INPUTXML-ORIGINAL').sourceText,xml);assert.equal(doc.header.analysisRelease,'BLOCKED');assert.deepEqual(buildPipelineReview(positiveInput).output.coordinateRows.map(p=>[p.x,p.y,p.z]),[[100000,200000,100000],[100000,210000,200000]]);
 // Independent IR01/02: raw UI entrance, not a call to a post-parser core object.
 const rawSection=idx=>`{"sections":[{"analysisSectionId":"AS1","startElementIndex":${idx},"profileId":"normal-metallic","outsideDiameterMm":100,"boundaryAuthority":"USER_SETTINGS_UI","boundarySourceReference":"Synthetic explicitly specified test only","sourceAuthority":"USER_SETTINGS_UI","sourceReference":"Synthetic explicitly specified test only"}]}`;
 const cadPts=(m='',tail='')=>'at point X=0 Y=1 Z=0\n'+(m?m+'\n':'')+'at point X=10 Y=1 Z=0'+(tail?'\n'+tail:'');
 const routePts='at point X=100 Y=200 Z=0\nat point X=110 Y=200 Z=0';
 const inputCases=[
   ['table2','0 0x10\n10 2'],['table2','0 12mm\n10 2'],['table2','0 1e-1000\n10 2'],['table2','0 1\n5 NaN\n10 2'],
   ['table1','START 100 200 0\nBAD NaN 205 0\nEND 110 200 0'],['table2','at point X=0 Y=1 Z=0\n5\t100\nat point X=10 Y=1 Z=0'],
   ['extra',rawSection('1e-1000')],['extra',rawSection('-1e-1000')],['extra',rawSection('"1e-1000"')],['extra','{"materialNumber":106.00000000000000000001}'],
   ['extra','{"startElementIndex":0,"startElementIndex":1}'],
   ['table2',cadPts('bulge 1')],['table2',cadPts('bulge -1')],
   ['table2','at point X=0 Y=1 Z=0\nbulge 1\nat point X=8 Y=7 Z=0'],
   ['table2',cadPts('bulge 1\nbulge 0')],['table2',cadPts('','bulge 1')],
   ['table2',cadPts('bulge 1\nradius 10\nstart angle 0\nend angle 57.29577951308232')],
   ['table2',cadPts().replace('at point X=0','BAD 37 at point X=0')],
   ['table2',cadPts('bulge 1\nradius 5\nstart angle 180\nend angle 0\ncenter point, X=5 Y=2 Z=0')],
   ['table2','at point X=0 Y=1 Z=0\nbulge 1\nradius 5\nstart angle 0\nend angle 180\nat point X=8 Y=7 Z=0'],
   ['table1','Closed\nlength 20\n'+routePts],
   ['table1','Open\nlength 100\n'+routePts],
   ['table1','Open\nlength 10\nlength 20\n'+routePts],
   ['table1','LWPOLYLINE Layer: "A"\nOpen\nat point X=100 Y=200 Z=0\nLWPOLYLINE Layer: "B"\nOpen\nat point X=110 Y=200 Z=0'],
   ['table1','Closed\nlength 20\n\n'+routePts],['table1','BAD 37 '+routePts],
   ['table1','Open\nlength 10.0001\n'+routePts],
   ['table1','Open\nlength 5\nat point X=100 Y=200 Z=0\nat point X=105 Y=200 Z=0\n\nOpen\nlength 5\nat point X=0 Y=0 Z=0\nat point X=5 Y=0 Z=0']];
 const setRaw=async (patch={})=>{await tab('input').click();await page.evaluate(({input,patch})=>{for(const [k,v] of Object.entries({table1:input.table1Text,table2:input.table2Text,table3:input.table3Text,extra:'',...patch})){const e=document.querySelector('[data-p="'+k+'"]');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}},{input:positiveInput,patch});};
 let deniedDownloads=0;const denialListener=()=>deniedDownloads++;page.on('download',denialListener);
 for(const [key,val] of inputCases){await setRaw({[key]:val});await p('run').click();await page.waitForFunction(()=>!document.querySelector('[data-p="run"]').disabled&&/malformed|mixed|source JSON|HOLD/i.test(document.querySelector('[data-p="status"]').textContent));
   for(const k of ['download-xml','download-uxml','use-xml'])assert.equal(await p(k).isDisabled(),true,`${key}: ${val}`);
   await tab('export').click();assert.match(await p('gate').innerText(),/HOLD/);
 }
 assert.equal(deniedDownloads,0);page.off('download',denialListener);
 await setRaw({table1:'100 | 100 | 200 | 0\n110 | 100 | 210 | 0',table2:'0 1e2\n10 2e2',extra:rawSection('0e-1000')});
 await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('Source XML ready.'));
 await tab('export').click();const pipeDownload=page.waitForEvent('download');await p('download-xml').click();assert.equal(await fs.readFile(await(await pipeDownload).path(),'utf8'),xml);
 const arcPatch={table1:'START\t100\t200\t0\nEND\t115.708\t200\t0',table2:'length 15.708\n'+cadPts('bulge 1\nradius 5\nstart angle 180\nend angle 0\ncenter point, X=5 Y=1 Z=0')};
 await setRaw(arcPatch);await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('Source XML ready.'));
 await tab('export').click();const arcDownload=page.waitForEvent('download');await p('download-xml').click();
 assert.equal(await fs.readFile(await(await arcDownload).path(),'utf8'),buildPipelineReview({...positiveInput,table1Text:arcPatch.table1,table2Text:arcPatch.table2}).output.xmlText);
 const openPatch={table1:'LWPOLYLINE Layer: "Route"\nOpen\nlength 10\n\n'+routePts};
 await setRaw(openPatch);await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('Source XML ready.'));
 await tab('export').click();const routeDownload=page.waitForEvent('download');await p('download-xml').click();
 assert.equal(await fs.readFile(await(await routeDownload).path(),'utf8'),buildPipelineReview({...positiveInput,table1Text:openPatch.table1}).output.xmlText);
 console.log(JSON.stringify({sourceExportDenials:inputCases.length,positiveArcChainage:15.708,positiveArcNativeXml:'byte-identical',positiveRouteNativeXml:'byte-identical',positiveRouteLength:10}));

 await setRaw();await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('Source XML ready.'));await tab('export').click();
 // Draft download and actual upload round-trip; restore deliberately invalidates previous result.
 const ddl=page.waitForEvent('download');await p('save-draft-top').click();const draftPath=await(await ddl).path();
 await p('open-draft').setInputFiles(draftPath);await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('Draft restored'));
 assert.equal(await p('table1').inputValue(),positiveInput.table1Text);assert.equal(await p('download-xml').isDisabled(),true);
 // Large synthetic grade input, bounded DOM, no omitted output rows.
 await page.evaluate(()=>{for(const [key,value] of [['table1','A\t0\t0\t0\nB\t9999\t0\t0'],['table2',Array.from({length:10000},(_,i)=>i+'\t'+(10+i*.001)).join('\n')],['table3',''],['authority','']]){const e=document.querySelector('[data-p="'+key+'"]');e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}});
 await p('run').click();await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('10000 review vertices'),{},{timeout:60000});
 await tab('model').click();await page.waitForFunction(()=>document.querySelector('[data-p="model-summary"]').textContent.includes('10000'));assert.equal(await p('model-nodes').locator('button').count(),100);
 await tab('export').click();await page.waitForFunction(()=>document.querySelector('[data-p="coordinate-out"] tbody tr'));assert.equal(await p('coordinate-out').locator('tbody tr').count(),100);
 const scale=page.waitForEvent('download');await p('download-coordinate').click();const scaleText=await fs.readFile(await(await scale).path(),'utf8');assert.equal(scaleText.trim().split(/\r?\n/).length,10001);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({status:'PASS',checks:['five tabs and persistent draft','lazy generator/converter','63-vertex worker TSV byte equality','30-vertex LIST source','CAD preview/apply/undo/redo','stale review export gate','cancelled worker','positive InputXML byte-exact / UXML embedded source','10,000-vertex bounded DOM and full TSV','no external requests or page errors']},null,2));
}finally{if(browser)await browser.close();server.kill()}
