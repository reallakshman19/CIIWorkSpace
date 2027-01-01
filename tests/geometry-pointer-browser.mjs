// Real application gestures and actual UXML file inputs. No mocked pointer or mapping state.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
const fixture=(s,n)=>toUxmlXml({header:{modelId:'POINTER-REVIEW-'+s},units:{coordinates:'MM'},anchors:Array.from({length:n},(_,i)=>{
 const exact=s==='A'&&i===n-1;
 const id=s==='A'?(exact?'A-1':'A-1-'+i):'B-'+i;
 const pt=s==='A'&&(i<60||exact)||s==='B'&&i===0?[0,0,0]:[1000+(i%30)*100,(1+Math.floor(i/30))*100,(i%5)*100];
 return {id,role:'STATION',point:{x:pt[0],y:pt[1],z:pt[2]}};
})});
async function load(browser,url,n){
 const page=await browser.newPage({viewport:{width:1440,height:950},acceptDownloads:true,hasTouch:true});page.setDefaultTimeout(60000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.locator('[data-tab="uxml-compare"]').click();
 const panel=page.locator('[data-port="uxml-compare"]'),id=x=>panel.locator('[data-id="'+x+'"]'),stage=x=>panel.locator('[data-stage="'+x+'"]'),svg=panel.locator('.ux-geometry svg');
 for(const s of ['A','B']){await id('file'+s).setInputFiles({name:'pointer-'+s+'.uxml',mimeType:'application/xml',buffer:Buffer.from(fixture(s,n))});await panel.getByText('pointer-'+s+'.uxml',{exact:false}).waitFor()}
 for(const s of ['A','B'])await panel.locator('.ux-endpoint[data-side="'+s+'"]').filter({hasText:'/UXML/Anchors/Item'}).click();
 await stage('geometry').click();await id('projection').selectOption('XY');await svg.scrollIntoViewIfNeeded();await page.waitForTimeout(100);
 const pos=async(s,label)=>{const e=svg.locator('circle[aria-label="'+s+' '+label+'"]'),r=await e.boundingBox();assert.ok(r,label);return {x:r.x+r.width/2,y:r.y+r.height/2,key:await e.getAttribute('data-key')}};
 const receipt=async()=>{await stage('review').click();const dl=page.waitForEvent('download');await id('receipt').click();const r=JSON.parse(await fs.readFile(await (await dl).path(),'utf8'));await stage('geometry').click();return r};
 const scroll=async()=>{await svg.scrollIntoViewIfNeeded();await page.waitForTimeout(80)};
 return {page,panel,id,stage,svg,pos,receipt,scroll,errors};
}
const drag=async(page,a,b)=>{await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up()};
async function noPair(h){const r=await h.receipt();assert.equal(r.pairs.length,0);await h.scroll()}
export async function runPointerCustody(browser,url){
 let results=[];
 for(const n of [64,810]){
  const h=await load(browser,url,n);try{
   const a=await h.pos('A','A-1-0'),b=await h.pos('B','B-0'),overlap=await h.pos('A','A-1-1');assert.deepEqual([a.x,a.y],[overlap.x,overlap.y]);
   await drag(h.page,a,b);await h.page.waitForFunction(()=>document.querySelector('[data-id="geometryStatus"]')?.textContent.includes('Overlapping plotted points'));await noPair(h);
   const aa=await h.pos('A','A-1-0'),bb=await h.pos('B','B-0');await h.page.mouse.click(aa.x,aa.y);await h.page.waitForTimeout(80);await h.page.mouse.click(bb.x,bb.y);await noPair(h);
   // Exact label must outrank >500 substring distractors and remain focusable beyond the overlay cap.
   await h.id('filterA').fill('A-1');await h.id('filterA').press('Tab');await h.scroll();
   const opts=await h.id('objA').locator('option').allTextContents();assert.deepEqual(opts,['Choose…','A-1']);
   let selected=await h.pos('A','A-1'),target=await h.pos('B','B-0');
   // Real Chromium multi-touch (two actual pointer IDs); secondary move / release cannot complete primary.
   await h.svg.evaluate(svg=>{svg.dataset.testTouchIds='';svg.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')svg.dataset.testTouchIds+=e.pointerId+','})});
   const cdp=await h.page.context().newCDPSession(h.page),t1={x:selected.x,y:selected.y,id:1},t2={x:target.x,y:target.y,id:2};
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[t1]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[t1,t2]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[t1,{...t2,x:t2.x+12,y:t2.y+12}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();assert.equal(new Set((await h.svg.getAttribute('data-test-touch-ids')).split(',').filter(Boolean)).size,2);await noPair(h);
   selected=await h.pos('A','A-1');target=await h.pos('B','B-0');
   // Release pending capture before the first captured move. No lost-capture event
   // is guaranteed in Chromium here; the stale gesture must still never commit.
   await h.svg.evaluate(svg=>svg.addEventListener('pointerdown',e=>{svg.dataset.testPointer=String(e.pointerId)},{once:true,capture:true}));
   await h.page.mouse.move(selected.x,selected.y);await h.page.mouse.down();
   await h.svg.evaluate(e=>{const id=Number(e.dataset.testPointer);if(!e.hasPointerCapture(id))throw Error('Pending pointer capture was not acquired');e.releasePointerCapture(id)});
   await h.page.mouse.move(target.x,target.y,{steps:5});await h.page.mouse.up();await noPair(h);
   // Separately require real got/lostpointercapture after a captured move.
   selected=await h.pos('A','A-1');target=await h.pos('B','B-0');
   await h.svg.evaluate(svg=>{svg.dataset.testGot='0';svg.dataset.testLost='0';svg.addEventListener('pointerdown',e=>{svg.dataset.testPointer=String(e.pointerId)},{once:true,capture:true});svg.addEventListener('gotpointercapture',()=>{svg.dataset.testGot='1'},{once:true});svg.addEventListener('lostpointercapture',()=>{svg.dataset.testLost='1'},{once:true})});
   await h.page.mouse.move(selected.x,selected.y);await h.page.mouse.down();await h.page.mouse.move(selected.x+1,selected.y+1);
   assert.equal(await h.svg.getAttribute('data-test-got'),'1');
   await h.svg.evaluate(e=>{const id=Number(e.dataset.testPointer);if(!e.hasPointerCapture(id))throw Error('Pointer capture was not acquired');e.releasePointerCapture(id)});
   await h.page.mouse.move(target.x,target.y,{steps:5});await h.page.mouse.up();assert.equal(await h.svg.getAttribute('data-test-lost'),'1');await noPair(h);
   selected=await h.pos('A','A-1');const box=await h.svg.boundingBox();await drag(h.page,selected,{x:Math.min(1439,box.x+box.width+2),y:box.y+20});await noPair(h);
   // A camera change during an active mouse gesture invalidates that gesture.
   selected=await h.pos('A','A-1');target=await h.pos('B','B-0');
   await h.page.mouse.move(selected.x,selected.y);await h.page.mouse.down();
   await h.id('projection').evaluate(e=>{e.value='XZ';e.dispatchEvent(new Event('change',{bubbles:true}))});
   await h.page.mouse.move(target.x,target.y,{steps:5});await h.page.mouse.up();await noPair(h);
   await h.id('projection').selectOption('XY');await h.scroll();
   selected=await h.pos('A','A-1');target=await h.pos('B','B-0');await drag(h.page,selected,target);
   const r=await h.receipt();assert.equal(r.pairs.length,1);assert.equal(r.pairs[0].source,selected.key);assert.equal(r.pairs[0].target,target.key);
   assert.deepEqual(h.errors,[]);results.push({pointsPerSide:n,ambiguousDragDenied:true,ambiguousClickDenied:true,exactFilter:true,secondaryPointerNoMapping:true,pendingCaptureReleaseNoMapping:true,lostCaptureNoMapping:true,outsideReleaseNoMapping:true,projectionChangeNoMapping:true,uniqueDragExactPair:true});
  }finally{await h.page.close()}
 }
 console.log(JSON.stringify({geometryPointerCustody:results,status:'PASS'}));
}
