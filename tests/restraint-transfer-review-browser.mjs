import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parseSections,inspectNativeProfile,shaText} from '../core/native-profile.mjs';
import {restraintIndex} from '../core/restraint-transfer-review.mjs';
import {readCsv} from './transfer-evidence-csv.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),root=fileURLToPath(new URL('..',import.meta.url));
const server=spawn('python3',['launch_preview.py','--no-open','--port','8142'],{cwd:root,stdio:['ignore','pipe','ignore']});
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
 const downloadText=async id=>{const d=page.waitForEvent('download');await page.locator(id).click();return fs.readFile(await(await d).path(),'utf8')};
 const download=async id=>JSON.parse(await downloadText(id));
 const before=await download('#exportC');assert.equal(before.candidates.rows.length,57);assert.equal(before.anchors.length,2);
 // Owner model: exactly 57 candidate stations, with both anchor roles already counted.
 const initialLedger=await download('#exportMappingLedger');
 assert.equal(initialLedger.uniqueSourceCount,57);assert.equal(initialLedger.anchorReferenceCount,2);assert.equal(initialLedger.anchorsWithinSourceCount,2);
 assert.deepEqual(initialLedger.counts,{AVAILABLE_FOR_REVIEW:39,CONFIRMED_REVIEW:2,UNRESOLVED_WARNING:16});
 const q=initialLedger.rows.find(r=>r.disposition==='AVAILABLE_FOR_REVIEW'),label=q.source+' → '+q.candidate;
 const locate=()=>page.locator('#locateMapping option').filter({hasText:label});
 await page.locator('#locateMapping').selectOption({label:await locate().innerText()});
 await page.locator('#excludeLink').click();assert.equal(await locate().count(),0);
 await page.locator('#cTol').fill('101,101,101');await page.locator('#runC').click();await wait('Method C review complete');
 assert.equal(await locate().count(),0);let ledger=await download('#exportMappingLedger');
 assert.equal(ledger.rows.find(r=>r.source===q.source).disposition,'REJECTED_REVIEW');
 const saved=await download('#saveMapping');assert.ok(saved.excludedCandidates.includes(JSON.stringify([q.source,q.candidate])));
 await page.locator('#loadMapping').setInputFiles({name:'reviewed-session.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
 await wait('Manual mapping rows restored');await page.locator('#cTol').fill('100,100,100');await page.locator('#runC').click();await wait('Method C review complete');
 assert.equal(await locate().count(),0);ledger=await download('#exportMappingLedger');
 assert.equal(ledger.rows.find(r=>r.source===q.source).disposition,'REJECTED_REVIEW');
 await page.locator('#restoreCandidates').click();assert.equal(await locate().count(),1);
 console.log(JSON.stringify({ownerModelLedger:{uniqueSourceStations:57,anchorRoles:2,anchorRolesAlreadyIncluded:2,initialCounts:initialLedger.counts,explicitRejectionPersisted:true,reloadPersisted:true,restored:true}}));

 await page.locator('#confirmCandidates').click();await wait('Method C review complete');const mapped=await download('#exportC');assert.equal(mapped.pairs.length,41);const finalLedger=await download('#exportMappingLedger');assert.deepEqual(finalLedger.counts,{CONFIRMED_REVIEW:41,UNRESOLVED_WARNING:16});assert.equal(finalLedger.rows.length,57);assert.equal(finalLedger.authority,'REVIEW_ONLY_NO_TRANSFER_AUTHORITY');
 await page.locator('[data-tab="transfer"]').click();await page.locator('#trMethod').selectOption('C');await page.locator('#trSelectAll').click();
 await page.waitForFunction(()=>document.querySelector('#main').textContent.includes('41 explicitly selected'));
 assert.match(await page.locator('#trScopeWarning').innerText(),/57 source stations · 41 explicitly reviewed · 16 unresolved warnings/);
 assert.match(await page.locator('#trGenerate').innerText(),/Proceed with warnings/);
 // Master checkbox selects every unique whole-member row, never the held one.
 await page.locator('#trMemberMaster').check();
 await page.waitForFunction(()=>document.querySelector('#main').textContent.includes('38 selected / 38 unique candidates'));
 assert.equal(await page.locator('input[data-member-a]:checked').count(),38);
 await page.locator('#trMemberClear').click();assert.equal(await page.locator('input[data-member-a]:checked').count(),0);
 await page.locator('#trMemberAll').click();assert.equal(await page.locator('input[data-member-a]:checked').count(),38);
 const coverage=readCsv(await downloadText('#trMemberCoverageCSV'));assert.equal(coverage.length,56);assert.equal(coverage.filter(q=>q.selected_for_property_review==='true').length,38);assert.match(await page.locator('#trMemberCoverage').innerText(),/56 source members · 38 selected · 18 not selected/);assert.equal(new Set(coverage.map(q=>q.source_element_1based)).size,56);
 // Actual wheel zoom: all 41 mappings remain represented even when a node
 // leaves either canvas, and the same path remains selectable.
 const selectedLine=page.locator('#trLinks [data-review-link="confirmed"][data-node-a="4960"]');
 await selectedLine.waitFor({state:'attached'});const linkHandle=await selectedLine.elementHandle();
 await page.locator('#trCanA').evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest'}));
 // Ten-tab navigation can wrap to two sticky rows. Choose a visibly hit-testable
 // canvas point rather than delivering the wheel to the sticky navigation.
 const point=await page.locator('#trCanA').evaluate(e=>{const r=e.getBoundingClientRect();for(const fx of [.15,.3,.45])for(const fy of [.2,.35,.5,.65]){const x=r.left+r.width*fx,y=r.top+r.height*fy,h=document.elementFromPoint(x,y);if(h===e||h?.closest('#trLinks'))return {x,y};}throw Error('Transfer canvas has no visible wheel target');});
 await page.mouse.move(point.x,point.y);await page.mouse.wheel(0,-3200);
 await page.waitForFunction(()=>Number(document.querySelector('#trLinks').dataset.offscreenConfirmed)>0);
 assert.equal(await page.locator('#trLinks [data-review-link="confirmed"]').count(),41);
 assert.equal(await selectedLine.evaluate((e,old)=>e===old,linkHandle),true);
 assert.ok(await page.locator('#trLinks [data-edge-continuation]').count()>0);
 await page.locator('#trFit').click();await page.waitForFunction(()=>Number(document.querySelector('#trLinks').dataset.offscreenConfirmed)===0);
 await page.locator('#trF-nodeName').check();await page.locator('#trF-nodeRestraints').check();await page.locator('#trAck').check();await page.locator('#trGenerate').click();await wait('Read-only transfer preview');
 const r=await download('#trJSON');assert.equal(r.sourceSha,'9a9cb14db4c13f5aac41cc74a60e7e528722eb5003d09f07192762ab6bfb1a2b');assert.equal(r.targetSha,'abfa3ffc9281fe75d4170b2d885d554cb1f120dadedae7c7ab609548b63cc060');assert.equal(r.counts.rows,82);assert.ok(r.previewIssueId);
 const engineering=readCsv(await downloadText('#trEngineeringCSV')),slotSchedule=readCsv(await downloadText('#trRestraintCSV'));assert.equal(engineering.length,82);assert.equal(new Set(slotSchedule.map(q=>q.source_node)).size,41);const qualified=slotSchedule.filter(q=>q.eligible_scoped_native_review_copy==='true');assert.equal(qualified.length,1);assert.equal(qualified[0].field,'friction');assert.equal(qualified[0].source_node,'4560');assert.equal(qualified[0].target_node,'1000');assert.equal(qualified[0].signed_raw_delta,'0.3');assert.equal(r.memberCoverage.sourceMemberCount,56);
 const row=r.rows.find(x=>x.property==='nodeRestraints'&&x.source.node==='4560');assert.equal(row.target.node,'1000');assert.equal(row.proposed.actions[0].target.friction,0);assert.equal(row.proposed.actions[0].source.friction,.3);assert.equal(row.proposed.actions[0].status,'CONDITIONAL_EXISTING_SLOT_CHANGE');assert.ok(row.proposed.retainedTargetSlots.some(x=>x.type===8));assert.equal(r.write_authority,'NONE');assert.equal(r.output_text,undefined);
 const beforeText=await fs.readFile(root+'/benchmarks/method-c/T.CII','utf8');
 await page.locator('#trCopyP0').check();assert.ok(await page.locator('#trCopyBuild').isDisabled());
 await page.locator('#trCopyAxes').check();await page.locator('#trCopyAck').check();await page.locator('#trCopyBuild').click();await wait('Native CII friction review copy ready');
 const copy=await download('#trCopyReceipt');assert.equal(copy.status,'REVIEW_COPY_ONLY');assert.equal(copy.previewIssueId,r.previewIssueId);assert.equal(copy.changes.length,1);const c=copy.changes[0];assert.equal(c.targetNode,'1000');assert.equal(c.from,0);assert.equal(c.to,.3);
 const copyAudit=readCsv(await downloadText('#trCopyChangeCSV'));assert.equal(copyAudit.length,1);assert.equal(copyAudit[0].post_sha,copy.postSha256);assert.equal(copyAudit[0].undo_sha,copy.undoSha256);assert.equal(Number(copyAudit[0].original_target_byte_offset_0based),c.byteOffset);
 console.log(JSON.stringify({actualTransferSchedulesBrowser:{memberCoverage:coverage.length,selectedMembers:38,engineeringRows:engineering.length,restraintStations:41,qualifiedLawFields:qualified.length,exactNativeChangeRows:copyAudit.length}}));
 const native=page.waitForEvent('download');await page.locator('#trCopyDownload').click();const f=await native;assert.match(f.suggestedFilename(),/\.CII$/);
 const text=await fs.readFile(await f.path(),'utf8');assert.equal(text,beforeText.slice(0,c.byteOffset)+c.newToken+beforeText.slice(c.byteOffset+13));assert.equal(text,copy.output_text);
 await page.locator('#trCopyAxes').uncheck();assert.ok(await page.locator('#trCopyDownload').isDisabled());
 // Regenerating the identical ledger is a NEW approval identity; the prior
 // native selection, confirmations and download must be cleared.
 await page.locator('#trGenerate').click();await wait('Read-only transfer preview');const regenerated=await download('#trJSON');
 assert.notEqual(regenerated.previewIssueId,r.previewIssueId);assert.notEqual(regenerated.receiptSha256,r.receiptSha256);
 assert.ok(await page.locator('#trCopyDownload').isDisabled());assert.ok(await page.locator('#trCopyBuild').isDisabled());assert.equal(await page.locator('#trCopyP0').isChecked(),false);
 await page.locator('#trMemberClear').click();await page.locator('#trF-nodeName').uncheck();await page.locator('#trF-nodeRestraints').uncheck();await page.locator('#trF-wall_thickness').check();await page.locator('#trAck').check();await page.locator('#trGenerate').click();await wait('Read-only transfer preview');const warningOnly=await download('#trJSON');assert.equal(warningOnly.rows.length,0);assert.equal(warningOnly.memberCoverage.sourceMemberCount,56);assert.equal(warningOnly.memberCoverage.selectedMemberCount,0);assert.ok(warningOnly.warnings.some(w=>w.includes('no confirmed whole-member')));assert.ok(await page.locator('#trNativeDownload').isDisabled());await page.locator('#trF-wall_thickness').uncheck();await page.locator('#trF-nodeName').check();await page.locator('#trF-nodeRestraints').check();await page.locator('#trMemberAll').click();console.log('Actual member-only selection with no eligible selected whole member: warning-only preview downloadable; native output remains unchanged.');
 // The screenshot path: selecting only raw node attachments must expose
 // decoded native fields and a direct review-copy download, not a ledger of
 // undifferentiated UNASSESSED raw record counts.
 await page.locator('#trF-nodeName').uncheck();await page.locator('#trF-nodeRestraints').uncheck();
 await page.locator('#trF-nodeAttachments').check();await page.locator('#trAck').check();await page.locator('#trGenerate').click();await wait('Read-only transfer preview');
 const attachment=await download('#trJSON');assert.equal(attachment.rows.length,41);assert.equal(attachment.counts.byStatus.RESTRAINT_TERMS_EQUAL,31);assert.equal(attachment.counts.byStatus.RESTRAINT_CHANGE_REVIEW,1);
 assert.match(await page.locator('#main').innerText(),/RESTRAINT_TERMS_EQUAL/);assert.match(await page.locator('#main').innerText(),/Decoded physical node restraint slots/);
 await page.locator('#trCopyAll').click();await page.locator('#trCopyAxes').check();await page.locator('#trCopyAck').check();
 await page.locator('#trCopyBuild').click();await wait('Native CII friction review copy ready');const rawCopy=await download('#trCopyReceipt');
 assert.equal(rawCopy.output_text,copy.output_text);assert.equal(rawCopy.undoSha256,r.targetSha);
 await page.locator('#trF-nodeName').check();await page.locator('#trF-nodeRestraints').check();
 console.log(JSON.stringify({rawAttachmentOnlyRows:41,equal:31,actualNativeEdit:1,post:rawCopy.postSha256,undo:rawCopy.undoSha256}));
 // Whole-member operating fields and nodal names now go through one
 // independently controlled new-copy writer with optional reviewed friction.
 for(const id of ['temperature2','insulation_thickness','fluidDensity','diameter','nodeAttachments'])await page.locator('#trF-'+id).check();
 await page.locator('#trAck').check();await page.locator('#trGenerate').click();await wait('Read-only transfer preview');
 await page.locator('#trCopyP0').check();await page.locator('#trCopyAxes').check();await page.locator('#trCopyAck').check();
 await page.locator('#trNativeAll').click();await page.locator('#trNativeAck').check();
 await page.locator('#trNativeBuild').click();await wait('Reviewed transfer CII copy ready');
 const combined=await download('#trNativeReceipt');assert.equal(combined.nameChanges.length,29);assert.equal(combined.memberChanges.length,87);assert.equal(combined.frictionChanges.length,1);assert.equal(combined.undoSha256,r.targetSha);
 const combinedAudit=readCsv(await downloadText('#trNativeChangeCSV'));assert.equal(combinedAudit.length,117);assert.ok(combinedAudit.every(q=>q.post_sha===combined.postSha256&&q.undo_sha===combined.undoSha256));console.log(JSON.stringify({combinedChangeSchedule:combinedAudit.length,verifiedReceiptHashes:true}));
 const mixedDownload=page.waitForEvent('download');await page.locator('#trNativeDownload').click();const mf=await mixedDownload;
 assert.match(mf.suggestedFilename(),/\.CII$/);assert.equal(await fs.readFile(await mf.path(),'utf8'),combined.output_text);
 await page.locator('#trNativeAck').uncheck();assert.ok(await page.locator('#trNativeDownload').isDisabled());
 console.log(JSON.stringify({pairs:41,wholeMembers:38,zoomContinuations:'PASS',nativeNames:29,nativeMemberFields:87,nativeFrictionFields:1,combinedSha:combined.postSha256,exactUndo:combined.undoSha256}));
 // All 30 properties, both directions, actual original models and receipt-bound CSVs.
 await page.locator('#trAllProperties').click();
 for(const direction of ['A_TO_B','B_TO_A']){
  if(direction==='B_TO_A')await page.locator('#trDirection').selectOption(direction);
  await page.locator('#trAck').check();await page.locator('#trGenerate').click();await wait('Read-only transfer preview');
  const all=await download('#trJSON'),matrix=readCsv(await downloadText('#trPropertyAuditCSV')),labels=readCsv(await downloadText('#trNamesAuditCSV')),fields=readCsv(await downloadText('#trEngineeringCSV'));
  assert.equal(all.direction,direction);assert.equal(all.rows.length,1149);assert.equal(matrix.length,30);assert.ok(matrix.every(q=>q.disposition==='REVIEWED_ROWS_ACCOUNTED'&&q.expected_rows===q.actual_rows&&q.preview_sha===all.receiptSha256));assert.equal(fields.length,1149);assert.equal(labels.length,79);assert.equal(labels.filter(q=>q.native_copy_candidate==='true').length,direction==='A_TO_B'?29:30);assert.match(await page.locator('#trPropertyAudit summary').innerText(),/30 \/ 30 selected/);
  assert.equal(fields.filter(q=>/^(temperature|pressure)[1-9]$/.test(q.property)).length,684);assert.ok(await page.locator('#trNativeDownload').isDisabled());
  console.log(JSON.stringify({releaseAuditBrowser:{direction,propertyDispositions:matrix.length,engineeringRows:fields.length,caseRows:684,labelRows:labels.length,nativeNameCandidates:labels.filter(q=>q.native_copy_candidate==='true').length}}));
 }
 // Exercise actual UI denial on two audit counterexamples without
 // modifying sealed fixtures. The same native T geometry carries a changed
 // impossible T2 at 65–67 and a changed T2 on a genuine tee at 615–620.
 const parts=parseSections(beforeText);
 for(const [i,raw] of [[11,'-273.151'],[124,'309']]){
  const row=parts.headers.get('ELEMENTS')+1+15*i+1,start=2+4*13;
  parts.lines[row]=parts.lines[row].slice(0,start)+raw.padStart(13,' ')+parts.lines[row].slice(start+13);
 }
 const badText=parts.lines.join(parts.eol),badPage=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
 badPage.on('pageerror',e=>errors.push(e.message));await badPage.goto(url);
 const badWait=async text=>{await badPage.waitForFunction(t=>document.querySelector('#status')?.textContent.includes(t)||document.querySelector('#status')?.classList.contains('error'),text,{timeout:60000});assert.match(await badPage.locator('#status').innerText(),new RegExp(text))};
 for(const [side,buffer] of [['A',badText],['B',beforeText]]){
  await badPage.locator('#file'+side).setInputFiles({name:side+'.CII',mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});
  await badPage.locator('[data-review-scope="prepare:'+side+'"]').waitFor({timeout:60000});await badWait('Validation complete');
  await badPage.locator('#promote').click();await badPage.locator('#ack').check();await badPage.locator('#confirmPromote').click();await badPage.locator('#dialog').waitFor({state:'hidden'});
 }
 await badPage.locator('[data-tab="compare"]').click();await badPage.locator('#methodC').click();
 for(const n of ['65','67','615','620']){
  await badPage.locator('#nodeA').fill(n);await badPage.locator('#selectA').click();await badPage.locator('#nodeB').fill(n);await badPage.locator('#selectB').click();await badPage.locator('#pairConfirm').click();
 }
 await badPage.locator('#runC').click();await badWait('Method C review complete');
 await badPage.locator('[data-tab="transfer"]').click();await badPage.locator('#trMethod').selectOption('C');await badPage.locator('#trSelectAll').click();await badPage.locator('#trMemberAll').click();
 await badPage.locator('#trF-temperature2').check();await badPage.locator('#trAck').check();await badPage.locator('#trGenerate').click();await badWait('Read-only transfer preview');
 const denialDownload=badPage.waitForEvent('download');await badPage.locator('#trJSON').click();const denialLedger=JSON.parse(await fs.readFile(await(await denialDownload).path(),'utf8'));
 assert.equal(denialLedger.rows.length,2);assert.ok(denialLedger.rows.every(row=>!row.nativeTransfer.eligible));assert.match(await badPage.locator('#main').innerText(),/Absolute temperature below/);assert.match(await badPage.locator('#main').innerText(),/Fitting\/rigid\/offset/);
 assert.ok(await badPage.locator('#trNativeAll').isDisabled());assert.ok(await badPage.locator('#trNativeBuild').isDisabled());assert.ok(await badPage.locator('#trNativeDownload').isDisabled());
 await badPage.close();console.log('TR-IR-01/02 actual browser: impossible temperature and tee-owned member both visible in proposal ledger, no native selection/build/download.');
 // Actual existing-slot law UI: synthetic finite k, gap and friction,
 // based on unchanged target geometry with exact raw fixed-field edits.
 const lawSlot=restraintIndex(inspectNativeProfile(beforeText)).get('1000').find(x=>x.type===14);
 function lawVariant(k,g,mu){const q=parseSections(beforeText),line=q.headers.get('RESTRANT')+1+(lawSlot.pointer-1)*24+(lawSlot.slot-1)*4;for(const [i,v] of [[2,k],[3,g],[4,mu]]){const start=2+13*i;q.lines[line]=q.lines[line].slice(0,start)+String(v).padStart(13,' ')+q.lines[line].slice(start+13);}return q.lines.join(q.eol);}
 const lawSource=lawVariant(20000,2,'3.000000E-01'),lawTarget=lawVariant(10000,1,'0.000000E+00'),lawPage=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});lawPage.on('pageerror',e=>errors.push(e.message));await lawPage.goto(url);
 const lawWait=async text=>{await lawPage.waitForFunction(t=>document.querySelector('#status')?.textContent.includes(t)||document.querySelector('#status')?.classList.contains('error'),text,{timeout:60000});assert.match(await lawPage.locator('#status').innerText(),new RegExp(text))};
 for(const [side,buffer] of [['A',lawSource],['B',lawTarget]]){await lawPage.locator('#file'+side).setInputFiles({name:side+'.CII',mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});await lawPage.locator('[data-review-scope="prepare:'+side+'"]').waitFor({timeout:60000});await lawWait('Validation complete');await lawPage.locator('#promote').click();await lawPage.locator('#ack').check();await lawPage.locator('#confirmPromote').click();await lawPage.locator('#dialog').waitFor({state:'hidden'});}
 await lawPage.locator('[data-tab="compare"]').click();await lawPage.locator('#methodC').click();
 await lawPage.locator('#nodeA').fill('1000');await lawPage.locator('#selectA').click();await lawPage.locator('#nodeB').fill('1000');await lawPage.locator('#selectB').click();await lawPage.locator('#pairConfirm').click();await lawPage.locator('#runC').click();await lawWait('Method C review complete');
 await lawPage.locator('[data-tab="transfer"]').click();await lawPage.locator('#trMethod').selectOption('C');await lawPage.locator('#trSelectAll').click();await lawPage.locator('#trF-nodeAttachments').check();await lawPage.locator('#trAck').check();await lawPage.locator('#trGenerate').click();await lawWait('Read-only transfer preview');
 assert.match(await lawPage.locator('#main').innerText(),/stiffness: 10000 → 20000/);
 await lawPage.locator('#trCopyAll').click();await lawPage.locator('#trCopyAxes').check();await lawPage.locator('#trCopyAck').check();await lawPage.locator('#trNativeAck').check();await lawPage.locator('#trNativeBuild').click();await lawWait('Reviewed transfer CII copy ready');
 const ld=lawPage.waitForEvent('download');await lawPage.locator('#trNativeReceipt').click();const lr=JSON.parse(await fs.readFile(await(await ld).path(),'utf8'));
 assert.equal(lr.restraintLawChanges.length,2);assert.equal(lr.frictionChanges.length,1);assert.equal(lr.output_text,lawSource);assert.equal(lr.undoSha256,await shaText(lawTarget));
 const actualDownload=lawPage.waitForEvent('download');await lawPage.locator('#trNativeDownload').click();assert.equal(await fs.readFile(await(await actualDownload).path(),'utf8'),lawSource);
 console.log(JSON.stringify({existingLawBrowser:'PASS',changedFields:3,post:lr.postSha256,exactUndo:lr.undoSha256}));
 // Compound target bug witness, using the same real target geometry: an
 // additional type-14 slot with CNODE 995 must not enter bulk selection.
 const compoundParts=parseSections(lawTarget),compoundSlot=restraintIndex(inspectNativeProfile(lawTarget)).get('1000').find(x=>x.type===14),compoundAt=compoundParts.headers.get('RESTRANT')+1+(compoundSlot.pointer-1)*24+8;
 assert.equal(Number(compoundParts.lines[compoundAt].slice(2,15)),0);const compoundRows=compoundSlot.rawRows.slice();compoundRows[0]=compoundRows[0].slice(0,67)+'995'.padStart(13,' ')+compoundRows[0].slice(80);compoundParts.lines.splice(compoundAt,4,...compoundRows);
 const compoundTarget=compoundParts.lines.join(compoundParts.eol),cleanParts=parseSections(lawSource),cleanSlot=restraintIndex(inspectNativeProfile(lawSource)).get('1115').find(x=>x.type===14),cleanLine=cleanParts.headers.get('RESTRANT')+1+(cleanSlot.pointer-1)*24+(cleanSlot.slot-1)*4;
 cleanParts.lines[cleanLine]=cleanParts.lines[cleanLine].slice(0,54)+'3.000000E-01'.padStart(13,' ')+cleanParts.lines[cleanLine].slice(67);const compoundSource=cleanParts.lines.join(cleanParts.eol);
 const variantFor=(type,cos)=>{
  const p=parseSections(lawTarget),rows=(type===1?restraintIndex(inspectNativeProfile(sourceTextForAnchor)).get('5229').find(x=>x.type===1):compoundSlot).rawRows.slice();
  const replace=(row,i,v)=>row.slice(0,2+13*i)+String(v).padStart(13,' ')+row.slice(15+13*i);
  rows[0]=replace(replace(rows[0],0,1000),1,type);for(let i=0;i<3;i++)rows[1]=replace(rows[1],i,cos[i]);p.lines.splice(compoundAt,4,...rows);return p.lines.join(p.eol);
 };
 const sourceTextForAnchor=await fs.readFile(root+'/benchmarks/method-c/S1.CII','utf8');
 const incomingVariant=text=>{const p=parseSections(text),r=restraintIndex(inspectNativeProfile(text)).get('685').find(x=>x.type===14),at=p.headers.get('RESTRANT')+1+(r.pointer-1)*24+(r.slot-1)*4;p.lines[at]=p.lines[at].slice(0,67)+'1000'.padStart(13,' ')+p.lines[at].slice(80);return p.lines.join(p.eol);};
 for(const [variant,variantTarget,reason,variantSource=compoundSource] of [['same-type-CNODE',compoundTarget,/Multiple native type-14 slots/],['bilateral-Y',variantFor(3,[0,1,0]),/compound restraint pair/],['anchor',variantFor(1,[0,0,0]),/compound restraint pair/],['opposite-stop',variantFor(17,[0,1,0]),/compound restraint pair/],['target-incoming',incomingVariant(lawTarget),/Incoming CNODE/],['source-incoming',lawTarget,/Incoming CNODE/,incomingVariant(compoundSource)]]){
 await lawPage.goto(url);for(const [side,buffer] of [['A',variantSource],['B',variantTarget]]){await lawPage.locator('#file'+side).setInputFiles({name:side+'.CII',mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});await lawPage.locator('[data-review-scope="prepare:'+side+'"]').waitFor({timeout:60000});await lawWait('Validation complete');await lawPage.locator('#promote').click();await lawPage.locator('#ack').check();await lawPage.locator('#confirmPromote').click();await lawPage.locator('#dialog').waitFor({state:'hidden'});}
 await lawPage.locator('[data-tab="compare"]').click();await lawPage.locator('#methodC').click();
 for(const n of ['1000','1115']){await lawPage.locator('#nodeA').fill(n);await lawPage.locator('#selectA').click();await lawPage.locator('#nodeB').fill(n);await lawPage.locator('#selectB').click();await lawPage.locator('#pairConfirm').click();}
 await lawPage.locator('#runC').click();await lawWait('Method C review complete');await lawPage.locator('[data-tab="transfer"]').click();await lawPage.locator('#trMethod').selectOption('C');await lawPage.locator('#trSelectAll').click();await lawPage.locator('#trF-nodeAttachments').check();await lawPage.locator('#trAck').check();await lawPage.locator('#trGenerate').click();await lawWait('Read-only transfer preview');
 assert.match(await lawPage.locator('#main').innerText(),reason);assert.equal(await lawPage.locator('input[id^="trCopyP"]').count(),1);
 await lawPage.locator('#trCopyAll').click();assert.equal(await lawPage.locator('input[id^="trCopyP"]:checked').count(),1);await lawPage.locator('#trCopyAxes').check();await lawPage.locator('#trCopyAck').check();await lawPage.locator('#trCopyBuild').click();await lawWait('Native CII friction review copy ready');
 const crd=lawPage.waitForEvent('download');await lawPage.locator('#trCopyReceipt').click();const cr=JSON.parse(await fs.readFile(await(await crd).path(),'utf8'));assert.equal(cr.changes.length,1);assert.equal(cr.changes[0].targetNode,'1115');assert.equal(cr.undoSha256,await shaText(variantTarget));
 const heldBefore=restraintIndex(inspectNativeProfile(variantTarget)).get('1000'),heldAfter=restraintIndex(inspectNativeProfile(cr.output_text)).get('1000');assert.deepEqual(heldBefore,heldAfter);const cd=lawPage.waitForEvent('download');await lawPage.locator('#trCopyDownload').click();assert.equal(await fs.readFile(await(await cd).path(),'utf8'),cr.output_text);
 if(variant.includes('incoming')){
  // Actual browser worker protocol, not a DOM-only assertion: forge a
  // selected held law and a mixed held+clean request from a valid preview.
  const result=await lawPage.evaluate(async({a,b,sourceSha,targetSha})=>{
   const worker=new Worker(new URL('workers/workbench-worker.js',location.href),{type:'module'});let seq=0;
   const run=(kind,args)=>new Promise((resolve,reject)=>{const request=++seq,timeout=setTimeout(()=>reject(Error('Worker timeout')),60000);worker.onmessage=e=>{if(e.data.request===request){clearTimeout(timeout);resolve(e.data);}};worker.onerror=e=>{clearTimeout(timeout);reject(Error(e.message));};worker.postMessage({request,kind,...args});});
   try{const h={sourceSha,targetSha},pairs=['1000','1115'].map(n=>({nodeA:n,nodeB:n,...h,confirmed:true})),mapping=await run('compareC',{a,b,options:{pairs,anchors:[],tolerance:{x:100,y:100,z:100}}}),options={...h,confirmedPairs:pairs,properties:['nodeAttachments','nodeRestraints'],direction:'A_TO_B',acknowledged:true,mappingReceipt:mapping.receipt};
    const p=await run('transfer_preview',{a,b,options});if(!p.receipt)throw Error(p.error);
    const common={previewSha:p.receipt.receiptSha256,selectedRows:[],acknowledged:true,commonGlobalAxesReviewed:true},held={sourceNode:'1000',targetNode:'1000',confirmed:true,fields:['stiffness','gap','friction']},clean={sourceNode:'1115',targetNode:'1115',confirmed:true,fields:['friction']};
    const isolated=await run('reviewed_transfer_copy',{a,b,options,reviewCopy:{...common,selectedPairs:[held]}}),mixed=await run('reviewed_transfer_copy',{a,b,options,reviewCopy:{...common,selectedPairs:[clean,held]}});return {isolatedDenied:!isolated.receipt&&!!isolated.error,mixedDenied:!mixed.receipt&&!!mixed.error};
   }finally{worker.terminate();}
  },{a:variantSource,b:variantTarget,sourceSha:await shaText(variantSource),targetSha:await shaText(variantTarget)});
  assert.deepEqual(result,{isolatedDenied:true,mixedDenied:true});console.log(JSON.stringify({incomingCnodeBrowserForcedRequest:'PASS',variant,...result}));
 }
 console.log(JSON.stringify({compoundBulkBrowser:'PASS',variant,heldNode:'1000',cleanNode:'1115',changedFields:1,post:cr.postSha256,exactUndo:cr.undoSha256}));
 }
 await lawPage.close();
 assert.deepEqual(errors,[]);
 console.log('Pinned actual S1/T browser: 57 source nodes, two anchors, 41 unique mapped, 82 transfer rows, 4560→1000 conditional friction 0→0.3; guide retained, separately acknowledged one-field native review copy downloaded byte-exact.');
}finally{if(browser)await browser.close();server.kill()}
