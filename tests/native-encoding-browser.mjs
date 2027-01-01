// Full native transfer UI exercise; fixtures are derived from checked-in synthetic controls.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {parseSections,shaText} from '../core/native-profile.mjs';
const set=(row,i,v)=>row.slice(0,2+i*13)+String(v).padStart(13,' ')+row.slice(15+i*13);
export async function encodingBrowserCases(){
 const cases=[];
 for(const [dialect,file] of [[11,'benchmarks/synthetic/D01_facing_40mm.CII'],[14,'ports/names/demo-v14.CII']]){
  const target=await fs.readFile(new URL('../'+file,import.meta.url),'utf8'),p=parseSections(target),at=p.headers.get('ELEMENTS')+2;
  for(const i of [0,1])p.lines[at+i*15]=set(p.lines[at+i*15],0,8);
  const source=p.lines.join(p.eol);
  const unicode=t=>{const s=parseSections(t),i=s.headers.get('COORDS')+2;s.lines[i]=set(s.lines[i],2,'\u00a00');return s.lines.join(s.eol)};
  for(const bad of ['source','target'])for(const direction of ['A_TO_B','B_TO_A']){
   const s=bad==='source'?unicode(source):source,t=bad==='target'?unicode(target):target;
   cases.push({id:'v'+dialect+'-seed-y-unicode-'+bad+'-'+direction,dialect,bad,direction,a:direction==='A_TO_B'?s:t,b:direction==='A_TO_B'?t:s});
  }
 }
 return cases;
}
export async function runNativeEncodingBrowser(browser,url){
 let count=0;
 for(const c of await encodingBrowserCases()){
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  page.setDefaultTimeout(60000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(url);
   for(const [side,text] of [['A',c.a],['B',c.b]]){
    const file=c.id+'-'+side+'.CII';
    await page.locator('#file'+side).setInputFiles({name:file,mimeType:'text/plain',buffer:Buffer.from(text)});
    await page.waitForFunction(({side,file})=>{const m=document.querySelector('#registry .file.'+side.toLowerCase()+' .meta');return m?.querySelector('strong')?.textContent===file&&m.textContent.includes('Not promoted')&&!m.textContent.includes('unvalidated')&&document.querySelector('#status')?.textContent.includes('Validation complete')&&!!document.querySelector('[data-review-scope="prepare:'+side+'"]')},{side,file});
    await page.locator('#promote').click();await page.locator('#ack').check();await page.locator('#confirmPromote').click();await page.locator('#dialog').waitFor({state:'hidden'});
   }
   await page.locator('[data-tab="compare"]').click();await page.locator('#methodC').click();
   for(const id of ['10','20','30','40']){
    for(const side of ['A','B']){await page.locator('#node'+side).fill(id);await page.locator('#select'+side).click()}
    await page.locator('#pairConfirm').click();
    if(id==='10'||id==='30')await page.locator('#anchorAdd').click();
   }
   await page.locator('#cTol').fill('100,100,100');await page.locator('#runC').click();
   await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Method C review complete')||document.querySelector('#status')?.classList.contains('error'));
   assert.match(await page.locator('#status').innerText(),/Method C review complete/,c.id);
   await page.locator('[data-tab="transfer"]').click();await page.locator('#trMethod').selectOption('C');await page.locator('#trSelectAll').click();
   await page.locator('#trMemberAll').click();await page.locator('#trDirection').selectOption(c.direction);
   await page.locator('#trF-wall_thickness').check();await page.locator('#trAck').check();await page.locator('#trGenerate').click();
   await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Read-only transfer preview')||document.querySelector('#status')?.classList.contains('error'));
   assert.match(await page.locator('#status').innerText(),/Read-only transfer preview/,c.id);
   const expectedSide=c.bad==='source'?(c.direction==='A_TO_B'?'A':'B'):(c.direction==='A_TO_B'?'B':'A');
   const expected=(c.bad==='source'?'Source ':'Target ')+expectedSide+': non-ASCII';
   const notice=page.locator('[data-native-encoding-notice]');
   await notice.waitFor();assert.equal(await notice.count(),1);assert.ok((await notice.innerText()).includes(expected),c.id);
   const download=page.waitForEvent('download');await page.locator('#trJSON').click();const receipt=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
   assert.equal(receipt.counts.pairs,4,c.id);assert.equal(receipt.counts.members,2,c.id);assert.equal(receipt.rows.length,2,c.id);assert.equal(receipt.engineeringOverrides.length,0,c.id);assert.equal(receipt.sourceSha,await shaText(c.a),c.id);assert.equal(receipt.targetSha,await shaText(c.b),c.id);
   for(const id of ['#trOverrideDownload','#trOverridePreview','#trOverrideBuild']){const control=page.locator(id);assert.ok(await control.count()===0||await control.isDisabled(),c.id+' '+id)}
   assert.ok(await page.locator('#trNativeDownload').isDisabled(),c.id);
   assert.deepEqual(errors,[],c.id);count++;
   console.log(JSON.stringify({nativeEncodingBrowser:{id:c.id,notice:expected,sourceSha:receipt.sourceSha,targetSha:receipt.targetSha,nativeOverrides:0,proposalRows:receipt.rows.length,result:'PASS'}}));
  }finally{await page.close()}
 }
 assert.equal(count,8);console.log(JSON.stringify({nativeEncodingBrowserCases:count,status:'PASS'}));
}
