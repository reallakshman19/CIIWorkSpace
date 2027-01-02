import {test} from 'node:test';import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,GRAPH_PROFILE,inspectGraphInput} from '../ports/uxml-workflows/graph.mjs';
import {extractTemplate,runGraphReport} from '../ports/uxml-workflows/operators.mjs';
import {TEMPLATE_SCHEMA,AUTHORITY,hashBytes} from '../core/workflow/contracts.mjs';
import {convertRoute} from '../ports/converters/core.mjs';
import {parseDelimited} from '../ports/workflow-templates/table-source.mjs';
const f=(id,column)=>({id,column,kind:'text'}),fields=[f('tag',1),f('role',2),f('family',3),f('category',4)],role=id=>({id,source:'S',type:id,fields,groupBy:[],filter:[{column:2,equals:id}]});
async function make(rows,roles=['Pipe','Support','Steel']){const s=await graphSource('tag,role,family,category\n'+rows,{id:'S',name:'input.csv',format:'table'});return buildEvidenceGraph([s],{schema:GRAPH_PROFILE,roles:roles.map(role)})}
const col=id=>({out:'v'+id,field:id,layer:'raw'}),step=(id,op,inputs,params)=>({id,op,inputs,params,version:'1.0.0'}),template=(steps,outputs=['report'])=>({schema:TEMPLATE_SCHEMA,authority:AUTHORITY,id:'Test',label:'Graph test',version:'1.0.0',inputs:[{id:'graph',kind:'evidence.uxml'}],steps,outputs});
const report=(id,cols)=>step('report','graph.report',[id],{columns:cols});
const side={paths:['tag'],separator:'',pattern:'',group:0,trim:true,ignoreCase:false},relationship=(a,b,kind)=>({schema:'CIIWorkSpace.EvidenceRelationship/1',sourceRole:a,targetRole:b,kind,cardinality:'1:1',joins:[{mode:'string',A:side,B:side}]});
test('unary extraction, required/unique validation and reproducible safe CSV/XLSX/UXML with raw source witnesses',async()=>{
 const g=await make('001,Pipe,F,A\n001,Pipe,F,B\n=SUM(1+1),Pipe,F,A\n,Pipe,F,B\nzzz,Pipe,F',['Pipe']);
 const t=extractTemplate('Pipe',[col('tag'),col('category')],{auditRequired:['vtag','vcategory'],uniqueKeys:['vtag']});
 const r=await runGraphReport(g.text,t),d=r.outputs.report.data;assert.equal(d.rows,5);assert.equal(r.status,'REVIEW');assert.match(d.uxml,/DUPLICATE_KEY/);assert.match(d.uxml,/ROW_WIDTH_MISMATCH/);assert.match(d.uxml,/sourceTableSha/);
 const csv=parseDelimited(d.csv,',').rows;assert.equal(csv[1][4],'001');assert.equal(csv[3][4],"'=SUM(1+1)");assert.equal(csv[5][4],'');
 const x=Uint8Array.from(atob(d.xlsxBase64),c=>c.charCodeAt(0));assert.equal(await hashBytes(x),d.sha.xlsx);const sheet=await inspectGraphInput(x,'xlsx','Report');assert.equal(sheet.rows[0].cells[4],'001');assert.equal(sheet.rows[2].cells[4],'=SUM(1+1)');assert.equal(sheet.diagnostics.length,0);
 const again=await runGraphReport(g.text,t);assert.deepEqual(again.outputs.report.data.sha,d.sha);
 for(const route of ['uxml-to-cii','uxml-to-xml']){const x=await convertRoute(route,d.uxml,'report.uxml',{historyAction:'projection',xmlMode:'projection'});assert.equal(x.ok,false);assert.match(x.reason,/report-only/)}
});
test('explicit distinct pivot counts one object grain, preserves category coverage and unknown category review',async()=>{
 const g=await make('001,Pipe,F,A\n002,Pipe,F,A\n003,Pipe,F,B\n004,Pipe,F,C',['Pipe']);
 const t=template([step('extract','graph.extract',['graph'],{role:'Pipe',columns:[col('family'),col('category')]}),step('pivot','graph.pivot',['extract'],{keys:['vfamily'],category:'vcategory',grainField:'objectId',categories:[{value:'A',out:'catA'},{value:'B',out:'catB'}]}),report('pivot',['vfamily','catA','catB','totalDistinct'])],['pivot','report']);
 const r=await runGraphReport(g.text,t);const t2=r.outputs.pivot.data;assert.equal(t2.rows.length,1);assert.deepEqual(['catA','catB','totalDistinct'].map(k=>t2.rows[0].cells[k].value),['2','1','4']);assert.ok(t2.rows[0].review.includes('UNDECLARED_OR_UNKNOWN_CATEGORY'));assert.equal(t2.grain,'DISTINCT_DECLARED_GRAIN_PER_GROUP');
});
test('role association candidate output retains unmatched and multi-hop paths deduplicate actual start/target grain',async()=>{
 const g=await make('P1,Pipe,F,A\nP1,Support,F,B\nP1,Steel,F,C\nP2,Pipe,F,A\nS9,Steel,F,C');
 const rel=template([step('r','graph.relation',['graph'],{recipe:relationship('Pipe','Support','CARRIER')}),report('r',['sourceObject','targetObject','classification'])],['r','report']);
 const r=await runGraphReport(g.text,rel);assert.equal(r.outputs.r.data.rows.length,2);
 const tr=template([step('paths','graph.traverse',['graph'],{sourceRole:'Pipe',targetRole:'Steel',direction:'forward',depth:3,kinds:['CARRIER','TERMINAL'],relationships:[relationship('Pipe','Support','CARRIER'),relationship('Support','Steel','TERMINAL')]}),report('paths',['sourceObject','targetObject','classification','depth','path'])],['paths','report']);
 const x=await runGraphReport(g.text,tr),rows=x.outputs.paths.data.rows;assert.equal(rows.length,2);assert.equal(rows[0].cells.classification.value,'WITNESSED_PATH_REVIEW_ONLY');assert.equal(rows[0].cells.depth.value,'2');assert.equal(rows[1].cells.classification.value,'NO_PATH_WITHIN_DECLARED_SCOPE');assert.equal(rows[1].cells.targetObject.state,'UNKNOWN');
});
test('recipe DAG validation and unknown filters remain diagnostic rather than invented match',async()=>{
 const g=await make('P,Pipe,F,A\n,Pipe,F,A',['Pipe']);
 const t=template([step('extract','graph.extract',['graph'],{role:'Pipe',columns:[col('tag')],where:[{field:'tag',mode:'exact',value:'P'}]}),report('extract',['vtag'])],['extract','report']);
 const r=await runGraphReport(g.text,t);assert.equal(r.outputs.extract.data.rows.length,2);assert.ok(r.outputs.extract.data.rows[1].review.includes('FILTER_NOT_EVALUATED'));
 await assert.rejects(runGraphReport(g.text,{...t,steps:[{...t.steps[0],inputs:['report']},t.steps[1]]}),/incompatible|cycle/i);
});
test('run-scoped graph reuse preserves all stage and report bytes and rejects mismatched or stale graph authority',async()=>{
 const {makeArtifact}=await import('../core/workflow/contracts.mjs');
 const {executeWorkflow}=await import('../core/workflow/runner.mjs');
 const {graphRegistry}=await import('../ports/uxml-workflows/operators.mjs');
 const g=await make('one,Pipe,F,A\ntwo,Pipe,F,B',['Pipe']);
 const t=extractTemplate('Pipe',[col('tag')]);
 const input=await makeArtifact('evidence.uxml',{text:g.text,sha:g.sha});
 const fresh=await executeWorkflow(t,{graph:input},graphRegistry);
 const scoped=await runGraphReport(g.text,t);
 assert.equal(scoped.runSha,fresh.runSha);
 assert.deepEqual(scoped.outputs,fresh.outputs);
 assert.deepEqual(scoped.stages.map(({elapsedMs,...s})=>s),fresh.stages.map(({elapsedMs,...s})=>s));
 const changed=await make('changed,Pipe,F,A',['Pipe']);
 const next=await runGraphReport(changed.text,t);
 assert.notEqual(next.runSha,scoped.runSha);assert.match(next.outputs.report.data.csv,/changed/);
 const forged=await makeArtifact('evidence.uxml',{text:changed.text,sha:g.sha});
 const denied=await executeWorkflow(t,{graph:forged},graphRegistry);
 assert.equal(denied.status,'FAIL');assert.equal(Object.keys(denied.outputs).length,0);
 await assert.rejects(()=>runGraphReport(g.text.replace('REPORT_ONLY','ENGINEERING_GO'),t),/exact source\/profile/);
});
test('worker download projection retains exact canonical bytes and metadata, omits intermediate tables',async()=>{
 const {reportDownloadView}=await import('../ports/uxml-workflows/report-transfer.mjs');
 const g=await make('=SUM(1+1),Pipe,F,é\n002,Pipe,F,B',['Pipe']);
 const t=extractTemplate('Pipe',[col('tag')]);t.outputs=['extract','report'];
 const r=await runGraphReport(g.text,t),view=structuredClone(reportDownloadView(r)),a=r.outputs.report,b=view.outputs.report;
 assert.deepEqual(Object.keys(view.outputs),['report']);assert.equal(view.runSha,r.runSha);assert.equal(a.sha,b.sha);
 assert.equal(await b.data.csv.text(),a.data.csv);assert.equal(await b.data.uxml.text(),a.data.uxml);
 assert.equal(await hashBytes(new Uint8Array(await b.data.xlsx.arrayBuffer())),a.data.sha.xlsx);
 assert.deepEqual(b.data.header,a.data.header);assert.deepEqual(b.data.sha,a.data.sha);
 assert.equal(r.outputs.report.data.csv,a.data.csv);
});
