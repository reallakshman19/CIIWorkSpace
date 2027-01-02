import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,GRAPH_PROFILE,inspectGraphInput} from '../ports/uxml-workflows/graph.mjs';
import {familyAuditTemplate,runGraphReport} from '../ports/uxml-workflows/operators.mjs';
import {normalizedPartText,reconstructNormalizedFamily} from '../ports/uxml-workflows/normalized-family.mjs';
import {auditFamilies} from '../ports/uxml-workflows/family-audit.mjs';
import {hashBytes,stableJson} from '../core/workflow/contracts.mjs';
const n=Number(process.argv[2]??50000);assert.ok(n>0&&n<=50000);
const start=performance.now(),source=await graphSource('Identity,Family,Scope,State\n'+Array.from({length:n},(_,i)=>'/PS-7.'+i+',PS-7,/P/B1,SOURCE_HIERARCHY_SCOPE').join('\n'),{id:'S',name:'inventory.csv',format:'table'});
const fields=['identity','familyRoot','scope','scopeState'].map((id,i)=>({id,kind:'text',column:i+1})),g=await buildEvidenceGraph([source],{schema:GRAPH_PROFILE,roles:[{id:'Supports',source:'S',type:'SupportMember',groupBy:[],fields}]});
const graphMs=performance.now()-start;
const t=familyAuditTemplate({normalized:true});t.steps=t.steps.filter(s=>s.id==='audit'||s.id==='normalizedBundle');t.outputs=['normalizedBundle'];
const before=performance.now(),r=await runGraphReport(g.text,t);assert.equal(r.status,'REVIEW');const reportMs=performance.now()-before,b=r.outputs.normalizedBundle?.data;assert.ok(b,JSON.stringify(r.stages));assert.equal(b.manifest.totalGroups,1);assert.equal(b.manifest.totalWitnesses,n);
const files={};let partCount=0,maxCsvBytes=0;for(const rep of Object.values(b.reports))for(const part of rep.csvParts){
 const csv=normalizedPartText(rep,part),size=Buffer.byteLength(csv);assert.ok(size<=8*1024*1024);maxCsvBytes=Math.max(size,maxCsvBytes);assert.equal(await hashBytes(csv),part.sha);const parsed=await inspectGraphInput(csv,'table',undefined,',');assert.equal(parsed.rows.length,part.rowCount);assert.ok(parsed.rows.every(r=>r.cells.every(v=>v.length<=32767)));files[part.name]=csv;partCount++
}
const reconstructed=await reconstructNormalizedFamily(b.manifest,files),expected=auditFamilies(g);assert.equal(stableJson(reconstructed.summary),stableJson(expected.summary));assert.equal(reconstructed.witnessInventory.length,n);
const expectedByID=new Map(g.objects.map(x=>[x.id,x]));for(const w of reconstructed.witnessInventory){assert.equal(w.witness.objectId,w.id);assert.equal(stableJson(w.witness.source),stableJson(expectedByID.get(w.id).witness))}
assert.ok(b.workbookBase64&&b.csvZipBase64);const workbook=Uint8Array.from(atob(b.workbookBase64),c=>c.charCodeAt(0));assert.equal(await hashBytes(workbook),b.workbookSha);let witnessRows=0;for(const name of b.manifest.workbook.sheets){const sheet=await inspectGraphInput(workbook,'xlsx',name);assert.equal(sheet.diagnostics.length,0);if(name.startsWith('Witnesses'))witnessRows+=sheet.rows.length;}assert.equal(witnessRows,n+1);
console.log(JSON.stringify({status:'PASS_REPORT_ONLY',n,graphSha:g.sha,summaryRows:1,witnesses:n,witnessExportRows:witnessRows,partCount,maxCsvBytes,workbookSheets:b.manifest.workbook.sheets,graphMs:Math.round(graphMs),reportMs:Math.round(reportMs),elapsedMs:Math.round(performance.now()-start),rssMB:Math.round(process.memoryUsage().rss/1024**2),artifactSha:r.outputs.normalizedBundle.sha,workbookSha:b.workbookSha,csvZipSha:b.csvZipSha}));
