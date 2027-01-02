import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildEvidenceGraph,graphSource,GRAPH_PROFILE,inspectGraphInput} from '../ports/uxml-workflows/graph.mjs';
import {stagedRole,stagedPartitions} from '../ports/uxml-workflows/staged.mjs';
import {clashRole} from '../ports/uxml-workflows/clash.mjs';
import {familyAuditTemplate,runGraphReport,graphRegistry} from '../ports/uxml-workflows/operators.mjs';
import {auditFamilies} from '../ports/uxml-workflows/family-audit.mjs';
import {normalizedFamilyTables,reconstructNormalizedFamily,normalizedPartText} from '../ports/uxml-workflows/normalized-family.mjs';
import {reportDownloadView} from '../ports/uxml-workflows/report-transfer.mjs';
import {hashBytes,stableJson} from '../core/workflow/contracts.mjs';
import {unzip,decode} from '../vendor/converters/tabs/model-converters/history/archive.js';
import {parseDelimited} from '../ports/workflow-templates/table-source.mjs';
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function make(n=62){
 const members=Array.from({length:n},(_,i)=>({type:'SUPPORT',name:'/PS-7.'+i,attributes:{NAME:'/PS-7.'+i,OWNER:'/P/B1'}}));members.push({type:'SUPPORT',name:'/OTHER',attributes:{NAME:'/OTHER',OWNER:'/P/B1'}});
 const s=await graphSource(JSON.stringify([{type:'BRANCH',name:'/P/B1',attributes:{NAME:'/P/B1'},children:members}]),{id:'S',name:'stage.json',format:'json'});
 const cx='<exchange units="m"><batchtest><clashtests><clashtest name="Test"><clashresults><clashresult guid="x" name="test" status="new" distance="-0.1"><clashobjects><clashobject><pathlink><node>/P/B1</node><node>/PS-7.1</node></pathlink></clashobject><clashobject><pathlink><node>/P/B1</node><node>/PS-7.2</node></pathlink></clashobject></clashobjects></clashresult></clashresults></clashtest></clashtests></batchtest></exchange>';
 const c=await graphSource(cx,{id:'C',name:'clash.xml',format:'xml'}),roles=stagedPartitions(false).map((p,i)=>stagedRole('S','R'+i,p));
 roles.push(clashRole('C','Clash',{unit:'m',frame:'Clash'}));
 return buildEvidenceGraph([s,c],{schema:GRAPH_PROFILE,roles});
}
test('normalized family export recomposes original exact parent summary, ordered source witnesses and both diagnostic inventories; CSVs and XLSX replay',async()=>{
 const g=await make(),legacy=await runGraphReport(g.text,familyAuditTemplate()),t=familyAuditTemplate({normalized:true}),r=await runGraphReport(g.text,t);
 assert.equal(r.status,'REVIEW');assert.deepEqual(r.outputs.report.data.sha,legacy.outputs.report.data.sha);
 assert.deepEqual(familyAuditTemplate({normalized:false}),familyAuditTemplate());
 const b=r.outputs.normalizedBundle.data;
 assert.equal(b.graphSha,g.sha);assert.equal(b.manifest.totalGroups,2);assert.equal(b.manifest.totalWitnesses,63);assert.ok(b.csvZipBase64&&b.workbookBase64);
 const f=await unzip(bytes(b.csvZipBase64)),files=Object.fromEntries([...f].map(([k,v])=>[k,decode(v)]));assert.equal(await hashBytes(bytes(b.csvZipBase64)),b.csvZipSha);assert.deepEqual(JSON.parse(files['manifest.json']),b.manifest);
 const decoded=await reconstructNormalizedFamily(b.manifest,files);
 const a=auditFamilies(g);assert.deepEqual(decoded.summary,a.summary);assert.deepEqual(decoded.diagnostics,a.diagnostics);assert.deepEqual(decoded.graphDiagnostics,g.diagnostics);
 const audited=await graphRegistry.get('family.audit').run([{text:g.text,sha:g.sha}],{toleranceMm:'25',normalizeIds:false,register:null}),legacySummary=await graphRegistry.get('family.summary').run([audited.data],{}),rebuilt=await graphRegistry.get('family.summary').run([{...audited.data,summary:decoded.summary,diagnostics:decoded.diagnostics,witnesses:Object.fromEntries(decoded.witnessInventory.map(w=>[w.id,w.witness]).filter(([,w])=>w!==null))}],{});assert.deepEqual(rebuilt.data,legacySummary.data);
 for(const w of decoded.witnessInventory){const o=g.objects.find(x=>x.id===w.id);assert.deepEqual(w.witness.source,o.witness);assert.deepEqual(w.path,a.details.find(x=>x.id===w.id).path)}
 for(const rep of Object.values(b.reports)){
  for(const p of rep.csvParts){assert.ok(new TextEncoder().encode(files[p.name]).length<=8*1024*1024);assert.equal(await hashBytes(files[p.name]),p.sha);const parsed=await inspectGraphInput(files[p.name],'table',undefined,',');assert.equal(parsed.rows.length,p.rowCount);assert.ok(parsed.rows.every(x=>x.cells.every(v=>v.length<=32767)))}
 }
 assert.equal(await hashBytes(bytes(b.workbookBase64)),b.workbookSha);
 for(const name of ['Summary','Witnesses','Diagnostics']){const sheet=await inspectGraphInput(bytes(b.workbookBase64),'xlsx',name);assert.equal(sheet.rows.length,parseDelimited(files[name.toLowerCase()+'.csv'],',').rows.length-1);assert.equal(sheet.diagnostics.length,0)}
 const view=structuredClone(reportDownloadView(r));assert.equal(view.normalizedPackage.artifactSha,r.outputs.normalizedBundle.sha);assert.equal(await view.outputs.summaryReport.data.csv.text(),files['summary.csv']);
 const nav=view.outputs.witnessReport.data.navigation,group=Object.keys(nav.groups).find(k=>nav.groups[k].rows===63);assert.ok(group);const span=nav.groups[group];assert.equal(span.count,2);
 const [start,end]=nav.index[span.start+1],page=JSON.parse(await nav.blob.slice(start,end).text());assert.equal(page.length,13);assert.ok(page.every(row=>row[0]===group));
 const altered={...files,'witnesses.csv':files['witnesses.csv'].replace('WITNESS','CORRUPTED')};await assert.rejects(reconstructNormalizedFamily(b.manifest,altered),/digest/);
 // Re-signed CSV parts are still not permitted to contradict their own exact
 // group or witness chunk metadata; a manifest is not source authority.
 const tamper=async(id,row,col,value)=>{const m=structuredClone(b.manifest),part=m.parts[id].parts[0],data=parseDelimited(files[part.name],',').rows;data[row][col]=value;const text=data.map(a=>a.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';part.sha=await hashBytes(text);if(m.parts[id].parts.length===1)m.parts[id].outputSha.csv=part.sha;return reconstructNormalizedFamily(m,{...files,[part.name]:text})};
 await assert.rejects(tamper('summaryReport',1,5,'999'),/display/);
 await assert.rejects(tamper('witnessReport',2,5,'forged object'),/witness order/);
 await assert.rejects(tamper('witnessReport',2,6,'[]'),/witness order/);
 await assert.rejects(tamper('diagnosticsReport',1,4,'FORGED_CODE'),/diagnostic order/);
 await assert.rejects(tamper('summaryReport',0,1,'Wrong Header'),/header/);
 const next=await runGraphReport(g.text,t);assert.equal(next.outputs.normalizedBundle.sha,r.outputs.normalizedBundle.sha);
});
test('oversized source strings and Unicode/control tokens are chunked with no data loss, rather than truncated or elevated',async()=>{
 const g=await make(1),a=auditFamilies(g),id=a.summary[0].ids[0],witnesses=Object.fromEntries(g.objects.filter(o=>o.raw).map(o=>[o.id,{graphSha:g.sha,objectId:o.id,source:o.witness}]));
 const long='𝛼'.repeat(18000)+'\u0001\ufffe\r\n=SUM(1+1)';
 const large={...a,witnesses:{...witnesses,[id]:{...witnesses[id],exact:long}},summary:a.summary.map((s,i)=>i===0?{...s,scope:long,notes:[long]}:s),diagnostics:[{code:'REVIEW',text:long}]};
 const specs=await normalizedFamilyTables(large,[{code:'GRAPH_REVIEW',text:long}]);const w=specs[1].t.rows.filter(r=>r.cells.objectId.value===id);assert.ok(w.length>2);assert.equal(JSON.parse(w.map(r=>r.cells.payload.value.slice(2)).join('')).witness.exact,long);
 assert.ok(specs.flatMap(s=>s.t.rows).every(r=>Object.values(r.cells).every(c=>c.value===null||c.value.length<=32767)));
 const render=graphRegistry.get('graph.report').run;
 const {normalizedFamilyBundle}=await import('../ports/uxml-workflows/normalized-family.mjs');
 const b=await normalizedFamilyBundle(large,(t,p)=>render([t],p),[{code:'GRAPH_REVIEW',text:long}]),files={};
 for(const rep of Object.values(b.reports))for(const part of rep.csvParts)files[part.name]=normalizedPartText(rep,part);
 assert.ok(b.workbookBase64);const reconstructed=await reconstructNormalizedFamily(b.manifest,files);assert.equal(stableJson(reconstructed.summary),stableJson(large.summary));assert.equal(reconstructed.diagnostics[0].text,long);assert.equal(reconstructed.graphDiagnostics[0].text,long);
});
