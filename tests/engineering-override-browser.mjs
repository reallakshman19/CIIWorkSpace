import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parseSections,inspectNativeProfile,shaText} from '../core/native-profile.mjs';
import {restraintIndex} from '../core/restraint-transfer-review.mjs';
import {coordsCases,expectedCoordsCase} from './native-coords-cases.mjs';
import {deltaCases} from './native-delta-cases.mjs';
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
 const wallIndex=cs.findIndex(c=>c.kind==='wall');assert.ok(wallIndex>=0&&wallIndex<50);
 await page.locator('#trOverrideAction'+wallIndex).selectOption('custom');
 const input=page.locator('#trOverrideValue'+wallIndex);await input.fill('19');await input.press('Tab');
 await page.locator('#trOverridePreview').click();await wait('Engineering override preview verified');
 await page.locator('#trOverrideAck').check();assert.equal(await page.locator('#trOverrideBuild').isEnabled(),true);
 await page.locator('#trOverrideValue'+wallIndex).fill('20');await page.locator('#trOverrideValue'+wallIndex).press('Tab');
 assert.equal(await page.locator('#trOverrideBuild').isDisabled(),true);assert.equal(await page.locator('#trOverrideDownload').isDisabled(),true);
 await page.locator('#trDirection').selectOption('A_TO_B');assert.equal(await page.locator('#trNativeDownload').isDisabled(),true);assert.equal(await page.locator('#trOverrideDownload').count(),0);
 // Actual Chromium module worker, exact independently frozen A/B witnesses.
 // The UI above exercises a real download; these additional adversarial
 // requests exercise the same worker gate without DOM-only mocks.
 const frozen=process.env.EO_FROZEN_OUTPUT??await fs.mkdtemp(path.join(os.tmpdir(),'eo-browser-'));
 if(!process.env.EO_FROZEN_OUTPUT)execFileSync(process.execPath,[root+'/tests/engineering-override-frozen-replay.mjs'],{cwd:root,env:{...process.env,EO_FROZEN_OUTPUT:frozen}});
 let denies=0,positive=0;
 for(const id of [...[11,14].flatMap(d=>['delete-inactive-cnode','delete-inactive-gap','delete-inactive-type','finite-to-zero','zero-to-finite','add-missing'].map(x=>'v'+d+'-'+x)),'wall-corrosion-negative-underflow','wall-corrosion-hex']){
  const dir=path.join(frozen,'adversarial'),a=await fs.readFile(path.join(dir,id+'-A.CII'),'utf8'),b=await fs.readFile(path.join(dir,id+'-B.CII'),'utf8'),wall=id.startsWith('wall'),allow=id.endsWith('add-missing'),action=wall?'source':allow?'add':id.includes('delete')?'delete':'replace';
  const result=await page.evaluate(async ({a,b,wall,action,allow})=>{
   const worker=new Worker(new URL('workers/workbench-worker.js',location.href),{type:'module'});
   let i=0;const call=(kind,args)=>new Promise((resolve,reject)=>{const request=++i;worker.onmessage=({data})=>{if(data.request===request)resolve(data)};worker.onerror=e=>reject(Error(e.message));worker.postMessage({request,kind,...args})});
   const hash=async t=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].map(x=>x.toString(16).padStart(2,'0')).join('');
   try{
    const h={sourceSha:await hash(a),targetSha:await hash(b)},pairs=(wall?['3790','3830']:['90']).map(n=>({nodeA:n,nodeB:n,...h,confirmed:true}));
    const m=await call('compareC',{a,b,options:{pairs,tolerance:{x:100,y:100,z:100}}});if(!m.receipt)throw Error(m.error);
    const options={...h,mappingReceipt:m.receipt,confirmedPairs:pairs,confirmedMembers:wall?[{elementA:0,elementB:0,confirmed:true}]:[],properties:[wall?'wall_thickness':'nodeAttachments'],acknowledged:true,direction:'A_TO_B'};
    const p=await call('transfer_preview',{a,b,options});if(!p.receipt)throw Error(p.error);
    const c=p.receipt.engineeringOverrides.find(x=>x.actions.includes(action));
    const req={previewSha:p.receipt.receiptSha256,overrideSelections:[{id:c?.id??JSON.stringify(wall?['wall',0]:['slot','90',3,1,action]),action}],overrideAcknowledged:true,commonGlobalAxesReviewed:true};
    const plan=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...req,overridePhase:'preview'}});
    if(!allow)return {offered:!!c,denied:!!plan.error&&!plan.receipt};
    if(!plan.receipt||plan.receipt.output_text)throw Error(plan.error??'Preview leaked output');
    const copy=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...req,overridePlanId:plan.receipt.overridePlanId}});
    return {offered:!!c,post:copy.receipt?.postSha256,undo:copy.receipt?.undoSha256,control:copy.receipt?.restraintUndo?.control,output:copy.receipt?.output_text};
   }finally{worker.terminate()}
  },{a,b,wall,action,allow});
  if(!allow){assert.deepEqual(result,{offered:false,denied:true},id);denies++;}
  else {const ref=JSON.parse(await fs.readFile(path.join(dir,id+'-receipt.json'),'utf8'));assert.equal(result.post,ref.postSha256,id);assert.equal(result.output,ref.output_text,id);assert.equal(result.undo,await shaText(b),id);assert.equal(result.control.oldCount,result.control.newCount);positive++;}
 }
 // Repeat the newly frozen identity/CNODE denials through the real browser
 // worker. For restraint witnesses add an independent valid wall operation;
 // forged mixed selection must deny the whole transaction, not partial-write.
 let residualDenied=0,residualMixed=0,scientificCopies=0;
 for(const group of ['fresh-boundaries','fresh-identity','fresh-wall-identity']){
  const all=(await fs.readFile(path.join(frozen,group+'.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
  for(const row of all.filter(r=>r.id.includes('endpoint-')&&r.expect==='HOLD'||r.id.includes('opaque-incoming-')||r.id.includes('exact-scientific-native-wall'))){
   const {id,action,expect}=row,wall=id.includes('wall'),dir=path.join(frozen,group);
   const a=await fs.readFile(path.join(dir,id+'-A.CII'),'utf8'),b=await fs.readFile(path.join(dir,id+'-B.CII'),'utf8');
   const result=await page.evaluate(async ({a,b,wall,action,expect})=>{
    const worker=new Worker(new URL('workers/workbench-worker.js',location.href),{type:'module'});let i=0;
    const call=(kind,args)=>new Promise((resolve,reject)=>{const request=++i;worker.onmessage=({data})=>{if(data.request===request)resolve(data)};worker.onerror=e=>reject(Error(e.message));worker.postMessage({request,kind,...args})});
    const hash=async t=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].map(x=>x.toString(16).padStart(2,'0')).join('');
    try{
     // Override member 0 wall only for the independent mixed control.
     if(!wall){const eol=a.includes('\r\n')?'\r\n':'\n',lines=a.split(eol),k=lines.findIndex(x=>x.trim()==='#$ ELEMENTS')+2;lines[k]=lines[k].slice(0,2)+'8'.padStart(13,' ')+lines[k].slice(15);a=lines.join(eol);}
     const h={sourceSha:await hash(a),targetSha:await hash(b)},pairs=(wall?['19','20']:['90','19','20']).map(n=>({nodeA:n,nodeB:n,...h,confirmed:true}));
     const m=await call('compareC',{a,b,options:{pairs,tolerance:{x:100,y:100,z:100}}});if(!m.receipt)throw Error(m.error);
     const options={...h,mappingReceipt:m.receipt,confirmedPairs:pairs,confirmedMembers:[{elementA:0,elementB:0,confirmed:true}],properties:wall?['wall_thickness']:['wall_thickness','nodeAttachments','nodeRestraints'],acknowledged:true,direction:'A_TO_B'};
     const p=await call('transfer_preview',{a,b,options});if(!p.receipt)throw Error(p.error);
     const cs=p.receipt.engineeringOverrides,c=cs.find(x=>x.kind===(wall?'wall':'restraint')&&x.actions.includes(action)),valid=cs.find(x=>x.kind==='wall'&&x.actions.includes('source'));
     const req={previewSha:p.receipt.receiptSha256,overrideSelections:[{id:c?.id??JSON.stringify(wall?['wall',0]:['slot','90',3,1,action]),action}],overrideAcknowledged:true,commonGlobalAxesReviewed:true};
     const plan=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...req,overridePhase:'preview'}});
     if(expect==='HOLD'){
      let mixed=false;if(!wall){if(!valid)throw Error('Independent wall control absent');const r=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...req,overrideSelections:[{id:valid.id,action:'source'},...req.overrideSelections],overridePhase:'preview'}});mixed=!!r.error&&!r.receipt;}
      return {offered:!!c,denied:!!plan.error&&!plan.receipt,mixed};
     }
     if(!plan.receipt||plan.receipt.output_text)throw Error(plan.error??'Preview leaked output');
     const copy=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...req,overridePlanId:plan.receipt.overridePlanId}});
     return {offered:!!c,output:copy.receipt?.output_text,undo:copy.receipt?.undoSha256};
    }finally{worker.terminate()}
   },{a,b,wall,action,expect});
   if(expect==='HOLD'){assert.deepEqual(result,{offered:false,denied:true,mixed:!wall},id);residualDenied++;if(!wall)residualMixed++;}
   else{const ref=JSON.parse(await fs.readFile(path.join(dir,id+'-receipt.json'),'utf8'));assert.equal(result.output,ref.output_text,id);assert.equal(result.undo,await shaText(b),id);scientificCopies++;}
  }
 }
 assert.equal(residualDenied,32);assert.equal(residualMixed,24);assert.equal(scientificCopies,2);
 console.log(JSON.stringify({residualBrowserDenials:residualDenied,residualMixedAtomicDenials:residualMixed,exactScientificBrowserCopies:scientificCopies}));
 console.log(JSON.stringify({frozenBrowserDenials:denies,exactEmptyOwnerBrowserCopies:positive,customDirectionInvalidation:true}));
 // Full synthetic fixed-width COORDS authority contract through actual Chromium
 // module-worker. A malformed frame must not affect the independent frame.
 let coordDenied=0,coordMixed=0,coordCopies=0;
 for(const c of coordsCases()){
  const r=await page.evaluate(async ({a,b,direction,hold,globalHold})=>{
   const {coordsWorkerExercise}=await import(new URL('tests/native-coords-worker.mjs',location.href));
   const worker=new Worker(new URL('workers/workbench-worker.js',location.href),{type:'module'});let i=0;
   const call=(kind,args)=>new Promise((resolve,reject)=>{const request=++i;worker.onmessage=({data})=>{if(data.request===request)resolve(data)};worker.onerror=e=>reject(Error(e.message));worker.postMessage({request,kind,...args})});
   try{return await coordsWorkerExercise(call,a,b,direction,hold,globalHold)}finally{worker.terminate()}
  },c);
  assert.deepEqual({...r,reason:!!r.reason},expectedCoordsCase(c),c.id);
  if(c.hold){coordDenied++;coordMixed++;}
  if(!c.globalHold)coordCopies++;
 }
 assert.equal(coordDenied,48);assert.equal(coordMixed,48);assert.equal(coordCopies,64);
 console.log(JSON.stringify({coordsBrowserDenials:coordDenied,coordsMixedAtomicDenials:coordMixed,coordsExactCopies:coordCopies}));
 let deltaDenied=0,deltaMixed=0,deltaCopies=0;
 for(const c of deltaCases()){
  const r=await page.evaluate(async ({a,b,direction,hold,globalHold})=>{
   const {coordsWorkerExercise}=await import(new URL('tests/native-coords-worker.mjs',location.href));
   const worker=new Worker(new URL('workers/workbench-worker.js',location.href),{type:'module'});let i=0;
   const call=(kind,args)=>new Promise((resolve,reject)=>{const request=++i;worker.onmessage=({data})=>{if(data.request===request)resolve(data)};worker.onerror=e=>reject(Error(e.message));worker.postMessage({request,kind,...args})});
   try{return await coordsWorkerExercise(call,a,b,direction,hold,globalHold)}finally{worker.terminate()}
  },c);
  assert.deepEqual({...r,reason:!!r.reason},expectedCoordsCase(c),c.id);
  if(c.hold){deltaDenied++;deltaMixed++;}
  if(!c.globalHold)deltaCopies++;
 }
 assert.equal(deltaDenied,44);assert.equal(deltaMixed,44);assert.equal(deltaCopies,72);
 console.log(JSON.stringify({deltaBrowserDenials:deltaDenied,deltaMixedAtomicDenials:deltaMixed,deltaExactCopies:deltaCopies}));
 assert.deepEqual(errors,[]);console.log(JSON.stringify({status:'PASS',rows:r.counts.rows,selected:n,wall:copy.wallChanges.length,slots:copy.slotChanges.length,previewApprovalSeparated:true,compactEvidence:true,download:copy.postSha256,undo:copy.undoSha256}));
}finally{if(browser)await browser.close();server.kill()}
