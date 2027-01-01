import {test} from 'node:test';import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,readEvidenceGraph,GRAPH_PROFILE,inspectGraphInput} from '../ports/uxml-workflows/graph.mjs';
import {stagedRole,stagedPartitions} from '../ports/uxml-workflows/staged.mjs';import {navisRole} from '../ports/uxml-workflows/navis.mjs';import {clashRole} from '../ports/uxml-workflows/clash.mjs';
import {openRelationshipSession,RELATIONSHIP_SCHEMA} from '../ports/uxml-workflows/relationships.mjs';
import {navisTemplate,navisReviewedReport,supportSteelTemplate,familyAuditTemplate,runGraphReport} from '../ports/uxml-workflows/operators.mjs';
import {parseDelimited} from '../ports/workflow-templates/table-source.mjs';import {hashBytes} from '../core/workflow/contracts.mjs';import {convertRoute} from '../ports/converters/core.mjs';
const p=(x,y,z)=>({x,y,z}),b=(min,max)=>({min,max});
const staged=[{type:'BRANCH',name:'/P/B1',attributes:{NAME:'/P/B1'},children:[
 {type:'ATTA',name:'Support',attributes:{NAME:'/PS-101.1',OWNER:'/P/B1',POS:p(1000,2000,3000),BOUNDS:b(p(995,1995,2999),p(1005,2005,3010)),DTXR:'OLD',STEEL_REF:'/SL-10'}},
 {type:'ATTA',name:'Support',attributes:{NAME:'/PS-101.2',OWNER:'/P/B1',POS:p(1000,2000,3015),BOUNDS:b(p(995,1995,3010),p(1005,2005,3020)),DTXR:'OTHER'}}
]},{type:'STEEL_GROUP',name:'/SL-10',attributes:{NAME:'/SL-10'},children:[{type:'SCTN',name:'/SL-10/M1',attributes:{NAME:'/SL-10/M1',POS:p(1000,2000,2990),BOUNDS:b(p(950,1990,2980),p(1050,2010,2999)),AXIS_START:p(950,2000,2990),AXIS_END:p(1050,2000,2990)}}]}];
const navis='<exchange units="m"><viewpoints><view guid="V" name="Review"><comments><comment id="1"><body>PS-101.1 REST, GUIDE</body></comment></comments><redlines><rltag id="1" commentid="1"><pos3d><pos3f x="1" y="2" z="3"/></pos3d></rltag></redlines></view></viewpoints></exchange>';
const clash='<exchange units="m"><batchtest><clashtests><clashtest name="C"><clashresults><clashresult guid="CL" name="Clash" distance="-0.01" status="new"><clashobjects><clashobject><pathlink><node>/P/B1</node><node>/PS-101.1</node></pathlink></clashobject><clashobject><pathlink><node>/P/B1</node><node>/PS-101.2</node></pathlink></clashobject></clashobjects></clashresult></clashresults></clashtest></clashtests></batchtest></exchange>';
async function integrated(){
 const sources=await Promise.all([graphSource(JSON.stringify(staged),{id:'S',name:'combined.json',format:'json'}),graphSource(navis,{id:'N',name:'tags.xml',format:'xml'}),graphSource(clash,{id:'C',name:'clash.xml',format:'xml'}),graphSource('Member,Branch\n/PS-101.1,/P/B1\n/PS-101.2,/P/B1\n/PS-999.1,/P/B9',{id:'E',name:'expected.csv',format:'table'})]);
 const roles=[...stagedPartitions(false).map(k=>stagedRole('S',k,k,{unit:'mm',frame:'Plant',worldGeometry:true})),navisRole('N','Notes',{unit:'m',frame:'Plant'}),clashRole('C','Clashes',{unit:'m',frame:'Plant'}),{id:'Register',source:'E',type:'Register',fields:[{id:'member',kind:'text',column:1},{id:'scope',kind:'text',column:2}],groupBy:[]}];
 return buildEvidenceGraph(sources,{schema:GRAPH_PROFILE,roles});
}
test('G07 mixed-source graph: one combined model, Navis annotation, optional observation/register; all three domain macros reuse exact source graph',async()=>{
 const g=await integrated();assert.equal(g.sources.length,4);assert.equal(g.header.profile.roles.length,7);assert.equal((await readEvidenceGraph(g.text)).text,g.text);
 const oneGraphOutputs=[await runGraphReport(g.text,navisTemplate('Notes')),await runGraphReport(g.text,supportSteelTemplate()),await runGraphReport(g.text,familyAuditTemplate({register:{role:'Register',identityField:'member',scopeField:'scope'}}))];
 assert.ok(oneGraphOutputs.every(r=>r.status!=='FAIL'));
 const n=oneGraphOutputs[0].outputs.report.data,s=oneGraphOutputs[1].outputs.report.data,f=oneGraphOutputs[2].outputs.report.data,fm=oneGraphOutputs[2].outputs.summaryReport.data;
 assert.equal(n.rows,1);assert.match(n.csv,/PS-101\.1 REST, GUIDE/);assert.match(s.csv,/DECLARED_REFERENCE_CANDIDATE/);assert.match(s.csv,/PHYSICAL_CONTACT_NOT_EVALUATED/);assert.match(f.csv,/SCOPED_OBSERVATION_LINKS_REVIEW_ONLY/);assert.match(f.csv,/EXPECTED_MEMBER_NOT_IN_GRAPH/);assert.match(fm.csv,/CLASH_OBSERVATIONS/);
 for(const d of [n,s,f,fm]){const x=Uint8Array.from(atob(d.xlsxBase64),c=>c.charCodeAt(0));assert.equal(await hashBytes(x),d.sha.xlsx);assert.equal(await hashBytes(d.csv),d.sha.csv);assert.equal(await hashBytes(d.uxml),d.sha.uxml);assert.equal((await inspectGraphInput(x,'xlsx','Report')).rows.length,d.rows)}
 const match=paths=>({paths,separator:'|',pattern:'PS-\\d+\\.\\d+',group:0,trim:true,ignoreCase:false});
 const strictSide=paths=>({paths,separator:'|',pattern:'PS-101\\.1',group:0,trim:true,ignoreCase:false});const strictSession=await openRelationshipSession(g.text,{schema:RELATIONSHIP_SCHEMA,sourceRole:'Notes',targetRole:'support',kind:'NOTE_ASSOCIATION',cardinality:'1:1',joins:[{mode:'string',A:strictSide(['supportHint']),B:strictSide(['identity'])},{mode:'srss',tolerance:'25'}]});const strictEdge=strictSession.page().edges[0];assert.equal(strictSession.inspect(strictEdge.a,strictEdge.b).classification,'INCOMPLETE_JOIN_EVIDENCE');
 const session=await openRelationshipSession(g.text,{schema:RELATIONSHIP_SCHEMA,sourceRole:'Notes',targetRole:'support',kind:'NOTE_ASSOCIATION',cardinality:'1:1',joins:[{mode:'string',A:match(['supportHint']),B:match(['identity'])},{mode:'srss',tolerance:'25'}]});
 const page=session.page(),edge=page.edges[0];assert.equal(page.inventory.candidates,1);assert.equal(session.inspect(edge.a,edge.b).classification,'ELIGIBLE_CANDIDATE_REVIEW');
 const cfg={supportId:'identity',pipe:'scope',existingNote:'description'};let out=await navisReviewedReport(g.text,session,cfg);assert.equal(parseDelimited(out.report.csv,',').rows[1][3],'');
 await session.decide({a:edge.a,b:edge.b,disposition:'REVIEWED_CANDIDATE',reason:'Independent explicit mock review',expectedRunSha:page.runSha,expectedReceiptSha:page.receiptSha});
 out=await navisReviewedReport(g.text,session,cfg);const actual=parseDelimited(out.report.csv,',').rows[1];assert.deepEqual(actual.slice(0,4),['/PS-101.1','/P/B1','OLD','PS-101.1 REST, GUIDE']);assert.equal(out.receipt.graphSha,g.sha);assert.equal(out.receipt.relationshipReceiptSha,session.receipt().receiptSha);
 // Neither the evidence graph nor any generated domain report can be used to
 // create native CII/PSI. Raw native model and revision compare remain separate.
 for(const text of [g.text,n.uxml,s.uxml,f.uxml,fm.uxml,out.report.uxml]){for(const route of ['uxml-to-cii','uxml-to-xml']){const held=await convertRoute(route,text,'candidate.uxml',{historyAction:'projection',xmlMode:'projection'});assert.equal(held.ok,false);assert.match(held.reason,/report-only/);assert.ok(held.outputs.every(x=>x.name.endsWith('.json')))}}
});
