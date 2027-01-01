import {test} from 'node:test';import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,readEvidenceGraph,GRAPH_PROFILE} from '../ports/uxml-workflows/graph.mjs';
import {stagedRole,stagedPartitions} from '../ports/uxml-workflows/staged.mjs';
import {clashRole} from '../ports/uxml-workflows/clash.mjs';
import {auditFamilies} from '../ports/uxml-workflows/family-audit.mjs';
import {familyAuditTemplate,runGraphReport} from '../ports/uxml-workflows/operators.mjs';
const carrier=(name,children)=>({type:'BRANCH',name,attributes:{NAME:name},children});
const member=(name,scope)=>({type:'ATTA',name,attributes:{NAME:name,OWNER:scope,POS:{x:0,y:0,z:0}}});
const sample=[carrier('/P/B1',[member('/PS-111.1','/P/B1'),member('/PS-111.1','/P/B1'),member('/Copy-(2)-of-PS-111.9','/P/B1'),member('/SL-2.1','/P/B1')]),carrier('/P/B2',[member('/PS-111.1','/P/B2'),member('/PS-111.2','/P/B2')])];
const clash=(guid,a,sa,b,sb)=>`<clashresult guid="${guid}" name="Clash" distance="-0.01" status="new"><clashpoint><pos3f x="1" y="2" z="3"/></clashpoint><clashobjects><clashobject><pathlink><node>${sa}</node><node>${a}</node></pathlink><smarttags><smarttag><name>Item Name</name><value>${a}</value></smarttag></smarttags></clashobject><clashobject><pathlink><node>${sb}</node><node>${b}</node></pathlink></clashobject></clashobjects></clashresult>`;
const clashXML=rows=>'<exchange units="m"><batchtest><clashtests><clashtest name="Test"><clashresults>'+rows+'</clashresults></clashtest></clashtests></batchtest></exchange>';
async function make({data=sample,clashes=null,register=null}={}){
 const s=await graphSource(JSON.stringify(data),{id:'S',name:'combined.json',format:'json'}),sources=[s],roles=stagedPartitions(false).map((p,i)=>stagedRole('S','R'+i,p,{frame:'Plant',unit:'mm'}));
 if(clashes){sources.push(await graphSource(clashXML(clashes),{id:'C',name:'clash.xml',format:'xml'}));roles.push(clashRole('C','Clash',{unit:'m',frame:'Plant'}))}
 if(register){sources.push(await graphSource(register,{id:'E',name:'expected.csv',format:'table'}));roles.push({id:'Register',source:'E',type:'Register',groupBy:[],fields:[{id:'member',kind:'text',column:1},{id:'scope',kind:'text',column:2}]})}
 return buildEvidenceGraph(sources,{schema:GRAPH_PROFILE,roles});
}
test('one graph input, PS/SL family roots do not collapse aliases or separate branch scopes; distinct counts',async()=>{
 const g=await make(),a=auditFamilies(g);assert.equal(g.sources.length,1);assert.equal(a.counts.memberOccurrences,6);assert.equal(a.counts.scopedFamilyGroups,3);
 const x=a.summary.find(s=>s.family==='PS-111'&&s.scope==='/P/B1');assert.equal(x.memberOccurrences,3);assert.equal(x.distinctExactMembers,2);assert.equal(x.duplicateRows,2);assert.equal(x.familyScopes,2);
 assert.ok(a.details.some(d=>d.identity==='/Copy-(2)-of-PS-111.9'&&d.family==='PS-111'));assert.ok(a.details.some(d=>d.family==='SL-2'));
 const r=await runGraphReport(g.text,familyAuditTemplate());assert.equal(r.outputs.report.data.rows,6);assert.equal(r.outputs.summaryReport.data.rows,3);assert.match(r.outputs.summaryReport.data.csv,/Distinct Exact Members/);assert.equal((await readEvidenceGraph(g.text)).sha,g.sha);
});
test('legacy clash XML is scoped observation evidence, not evaluated clash severity; unmatched and ambiguous retained',async()=>{
 const g=await make({clashes:clash('c1','/PS-111.1','/P/B2','/PS-111.2','/P/B2')+clash('c2','/PS-111.1','/P/B1','/NO-99','/P/B2')});
 const a=auditFamilies(g),obs=a.details.filter(d=>d.grain==='CLASH_OBSERVATION');assert.equal(obs.length,2);assert.equal(obs[0].status,'SCOPED_OBSERVATION_LINKS_REVIEW_ONLY');assert.equal(obs[0].path.length,3);assert.equal(obs[1].status,'OBSERVATION_UNRESOLVED');assert.equal(obs[1].rawObservation.distance,'-0.01');
 assert.ok(a.details.filter(d=>d.grain==='MEMBER_OCCURRENCE'&&d.scope==='/P/B2').every(d=>d.observationIds.length===1));assert.ok(a.details.filter(d=>d.grain==='MEMBER_OCCURRENCE'&&d.scope==='/P/B1').every(d=>d.observationIds.length===0));
 const obsGraph=g.objects.find(o=>o.type==='ClashObservation');assert.deepEqual(obsGraph.geometry.xyz,[1000,2000,3000]);assert.ok(obsGraph.raw.pathA.includes('/P/B2'));
});
test('optional register retains exact expected members and explicit scope; absent/ambiguous scope not false missing',async()=>{
 const g=await make({register:'Member,Branch\n/PS-111.2,/P/B2\n/PS-111.1,/P/B1\n/PS-999.1,/P/B9\n/PS-888.1,'});
 const a=auditFamilies(g,{register:{role:'Register',identityField:'member',scopeField:'scope'}}),r=a.details.filter(x=>x.grain==='REGISTER_OCCURRENCE');
 assert.deepEqual(r.map(x=>x.status),['EXPECTED_MATCH_REVIEW_ONLY','EXPECTED_AMBIGUOUS_REVIEW','EXPECTED_MEMBER_NOT_IN_GRAPH','EXPECTED_SCOPE_UNRESOLVED']);
 const absent=auditFamilies(g,{register:{role:'Register',identityField:'member'}});assert.ok(absent.details.filter(x=>x.grain==='REGISTER_OCCURRENCE').every(x=>x.status!=='EXPECTED_MEMBER_NOT_IN_GRAPH'));
});
test('conflicting observation smarttag/path, absent unit and duplicate GUID remain review evidence',async()=>{
 const s=await graphSource(clashXML(clash('dup','/PS-111.1','/P/B2','/PS-111.2','/P/B2').replace('<value>/PS-111.1</value>','<value>/PS-OTHER</value>')+clash('dup','/PS-111.1','/P/B2','/PS-111.2','/P/B2')),{id:'C',name:'clash.xml',format:'xml'});
 const g=await buildEvidenceGraph([s],{schema:GRAPH_PROFILE,roles:[clashRole('C','Clash')]});const a=auditFamilies(g);assert.equal(a.counts.clashObservations,2);assert.ok(g.objects.filter(o=>o.type==='ClashObservation').every(o=>o.geometry===null&&o.fields.identityStatus.raw==='OBSERVATION_IDENTITY_REVIEW'));assert.ok(a.details.every(x=>x.status==='OBSERVATION_IDENTITY_REVIEW'));
});
test('single legacy relationship bundle imports member audit and inferred relationship observation separately',async()=>{
 const legacy={schema:'SupportSteelRelationshipBundle.v1',supportFamilies:[{familyId:'/PS-10',members:[{memberId:'/PS-10.1',sourceRecordType:'ATTA',sourceParentBranch:'/P/B1'}]}],steelGroups:[{steelGroupId:'/SL-10',records:[]}],relationships:[{evidenceId:'E',supportFamilyId:'/PS-10',steelGroupId:'/SL-10',relationshipStatus:'RESOLVED_EXPLICIT',evidenceClass:'INFERRED'}]};
 const s=await graphSource(JSON.stringify(legacy),{id:'L',name:'legacy.json',format:'json'}),g=await buildEvidenceGraph([s],{schema:GRAPH_PROFILE,roles:stagedPartitions(true).map((p,i)=>stagedRole('L','L'+i,p))}),a=auditFamilies(g);
 assert.equal(a.counts.memberOccurrences,2);assert.equal(a.counts.legacyObservations,1);assert.ok(a.details.some(r=>r.status==='IMPORTED_REPORT_OBSERVATION'));assert.ok(!a.details.some(r=>r.status==='PHYSICAL_CONTACT_VERIFIED'));
});
