// Authored regression controls for the integrated custody rules.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,GRAPH_PROFILE} from '../ports/uxml-workflows/graph.mjs';
import {roleMembership,logicalObjects} from '../ports/uxml-workflows/membership.mjs';
import {navisRole} from '../ports/uxml-workflows/navis.mjs';
import {clashRole} from '../ports/uxml-workflows/clash.mjs';
import {stagedRole,stagedPartitions} from '../ports/uxml-workflows/staged.mjs';
import {extractTemplate,runGraphReport,navisReviewedReport} from '../ports/uxml-workflows/operators.mjs';
import {openRelationshipSession,RELATIONSHIP_SCHEMA} from '../ports/uxml-workflows/relationships.mjs';
import {analyzeSupportSteel} from '../ports/uxml-workflows/support-steel.mjs';
import {auditFamilies} from '../ports/uxml-workflows/family-audit.mjs';
import {parseDelimited} from '../ports/workflow-templates/table-source.mjs';
const source=(bytes,id,format)=>graphSource(bytes,{id,name:id+'.'+format,format});
const profile=roles=>({schema:GRAPH_PROFILE,roles});
const field=(id,column)=>({id,kind:'text',column});
const coordinates=['x','y','z'].map((axis,i)=>({id:axis,kind:'numeric',unit:'mm',column:2+i,axis}));
const regRole={id:'Register',source:'Reg',type:'Expected',groupBy:[],fields:[field('id',1),field('scope',2)]};
const register={role:'Register',identityField:'id',scopeField:'scope'};
const point=(x,y,z)=>({x,y,z}),box=(x,y)=>({min:point(x,0,0),max:point(y,2,2)});
const support=(id,owner,attributes={})=>({type:'ATTA',attributes:{NAME:id,OWNER:owner,...attributes}});
const branch=(id,children)=>({type:'BRANCH',attributes:{NAME:id},children});
const steel=(id,children)=>({type:'STEEL_GROUP',attributes:{NAME:id},children});
const beam=(id,owner,attributes={})=>({type:'SCTN',attributes:{NAME:id,OWNER:owner,...attributes}});
async function domain(data,reg,clash){
 const sources=[await source(JSON.stringify(data),'Model','json')],roles=stagedPartitions(false).map((p,i)=>stagedRole('Model','M'+i,p,{unit:'mm',frame:'Plant',worldGeometry:true}));
 if(reg){sources.push(await source(reg,'Reg','table'));roles.push(regRole)}
 if(clash){sources.push(await source(clash,'Obs','xml'));roles.push(clashRole('Obs','Observation',{unit:'mm',frame:'Plant'}))}
 return buildEvidenceGraph(sources,profile(roles));
}
const textJoin={mode:'string',A:{paths:['id'],separator:'',pattern:'',group:0,trim:true,ignoreCase:false},B:{paths:['id'],separator:'',pattern:'',group:0,trim:true,ignoreCase:false}};
test('R01 logical membership discriminates expanded paths, namespaces, repeated occurrences and connector lanes',async()=>{
 const t=await source('ID\n1\n2\n3\n4','T','table');
 const a={id:'Selected',source:'XML',type:'a:N',xmlPath:[['','R'],['','A'],['urn:a','N']],fields:[{id:'id',kind:'text',selector:'@id'}],groupBy:[]};
 // Identifier contract forbids colons in role.type; use no-prefix names for a
 // literal same-name collision, and namespaces via the expanded path.
 const x2=await source('<R><A><N xmlns="urn:a" id="1"/><N xmlns="urn:a" id="2"/><N xmlns="urn:b" id="3"/></A><B><N xmlns="urn:a" id="4"/></B></R>','XML','xml');
 const r={...a,type:'N'},b={id:'Target',source:'T',type:'Record',fields:[field('id',1)],groupBy:[]};
 const g=await buildEvidenceGraph([x2,t],profile([r,b]));
 assert.equal(g.objects.filter(o=>o.type==='N').length,4);
 assert.deepEqual(g.objects.filter(o=>roleMembership(o,r)).map(o=>o.fields.id.raw),['1','2']);
 const report=await runGraphReport(g.text,extractTemplate('Selected',[{out:'id',field:'id',layer:'raw'}]));
 assert.equal(report.outputs.report.data.rows,2);
 const s=await openRelationshipSession(g.text,{schema:RELATIONSHIP_SCHEMA,sourceRole:'Selected',targetRole:'Target',kind:'Match',cardinality:'1:1',joins:[textJoin]});
 assert.equal(s.page().a.total,2);assert.equal(s.candidateSnapshot().edges.length,2);assert.equal(logicalObjects(g).length,6);
});
const tag=(id,c)=>'<rltag id="'+id+'" commentid="'+c+'"><pos3d><pos3f x="0" y="0" z="0"/></pos3d></rltag>';
const view=(id,comment,tagId)=>'<view guid="'+id+'"><comments><comment id="'+comment+'"><body>GUIDE</body></comment></comments><redlines>'+tag(tagId,comment)+'</redlines></view>';
const tags=views=>'<exchange units="mm"><viewpoints>'+views+'</viewpoints></exchange>';
test('R02 invalid individual identity tokens and trimmed aliases held, valid view-scoped reuse survives',async()=>{
 const v=await source(tags(view('valid','1','a')+view(' valid ','2','b')+view('c',' ','c')+view('d','4',' ')+view('e','1','a')+view('f','1','a')),'N','xml');
 const g=await buildEvidenceGraph([v],profile([navisRole('N','Tag',{unit:'mm',frame:'Plant'})]));
 const notes=logicalObjects(g);assert.deepEqual(notes.map(o=>!!o.geometry),[false,false,false,false,true,true]);
 assert.deepEqual(notes.map(o=>o.fields.rawNote.state==='PRESENT'),[false,false,false,false,true,true]);
 assert.equal(notes[2].fields.commentId.raw,' ');
});
test('R03 an unaccepted competing target still denies final note; distinct 1:1 permitted',async()=>{
 const v=await source(tags(view('v','1','t')),'N','xml'),csv=await source('ID,X,Y,Z\nPS-A,0,0,0\nPS-B,0,0,0','S','table');
 const roles=[navisRole('N','Tag',{unit:'mm',frame:'Plant'}),{id:'Support',source:'S',type:'Support',groupBy:[],frame:'Plant',fields:[field('id',1),...coordinates]}];
 const g=await buildEvidenceGraph([v,csv],profile(roles)),recipe={schema:RELATIONSHIP_SCHEMA,sourceRole:'Tag',targetRole:'Support',kind:'Association',cardinality:'1:N',joins:[{mode:'srss',tolerance:'1'}]};
 const s=await openRelationshipSession(g.text,recipe),edge=s.candidateSnapshot().edges[0],r=s.receipt();
 await s.decide({a:edge.a,b:edge.b,expectedRunSha:r.runSha,expectedReceiptSha:r.receiptSha,disposition:'REVIEWED_CANDIDATE',reason:'checked one of two'});
 const output=await navisReviewedReport(g.text,s,{supportId:'id'}),rows=parseDelimited(output.report.csv,',').rows;
 assert.equal(rows[1][3],'');assert.equal(rows[1][4],'GUIDE');assert.equal(rows[1][5],'AMBIGUOUS_SUPPORTS_REVIEW');
});
test('R04 conflicted terminal stays out of direct and multi-hop paths; fresh group remains eligible',async()=>{
 const g=await domain([branch('/P/B1',[support('/PS-1.1','/P/B1',{STRUCTURE_REF:'/SL-1/M',BOUNDS:box(0,2)}),support('/PS-1.2','/P/B1',{BOUNDS:box(1,3)}),support('/PS-2','/P/B1',{STRUCTURE_REF:'/SL-1'})]),steel('/SL-1',[beam('/SL-1/M','/SL-wrong')])]);
 const r=analyzeSupportSteel(g);const bad=g.objects.find(o=>o.label==='/SL-1/M');
 assert.ok(r.rows.some(x=>x.status==='SCOPE_CONFLICT_REVIEW'&&x.alternates.includes(bad.id)));
 assert.ok(!r.rows.some(x=>x.target===bad.id));assert.ok(r.rows.some(x=>x.status==='DECLARED_REFERENCE_CANDIDATE'&&g.objects.find(o=>o.id===x.target).label==='/SL-1'));
});
test('R05/R06 retain contradictory and duplicate register occurrences without matched paths or false zero-review summary',async()=>{
 const g=await domain([branch('/P/B1',[support('/PS-1.1','/P/B2'),support('/PS-2.1','/P/B1')])],'ID,Scope\n/PS-1.1,/P/B1\n/PS-2.1,/P/B1\n/PS-2.1,/P/B1');
 const a=auditFamilies(g,{register}),rows=a.details.filter(x=>x.grain==='REGISTER_OCCURRENCE');
 assert.deepEqual(rows.map(x=>x.status),['EXPECTED_AMBIGUOUS_REVIEW','DUPLICATE_REGISTER_REVIEW','DUPLICATE_REGISTER_REVIEW']);
 assert.ok(rows.every(x=>x.path.length===1));const summary=a.summary.find(x=>x.group==='REGISTER_INVENTORY');
 assert.equal(summary.reviewRows,3);assert.equal(summary.distinctExactMembers,2);assert.equal(summary.duplicateRows,2);
 assert.equal(a.details.find(x=>x.grain==='MEMBER_OCCURRENCE'&&x.identity==='/PS-2.1').registerStatus,'DUPLICATE_REGISTER_REVIEW');
});
test('R07 source-wide GUID ambiguity retains each occurrence; distinct GUID remains linked',async()=>{
 const row=id=>'<clashresult guid="'+id+'"><clashobjects>'+['/PS-1','/PS-2'].map(x=>'<clashobject><pathlink><node>/P/B1</node><node>'+x+'</node></pathlink></clashobject>').join('')+'</clashobjects></clashresult>';
 const xml='<exchange units="mm"><batchtest><clashtests>'+[row('A'),row('A'),row('B')].map(s=>'<clashtest><clashresults>'+s+'</clashresults></clashtest>').join('')+'</clashtests></batchtest></exchange>';
 const g=await domain([branch('/P/B1',[support('/PS-1','/P/B1'),support('/PS-2','/P/B1')])],null,xml);
 const a=auditFamilies(g),obs=a.details.filter(x=>x.grain==='CLASH_OBSERVATION');
 assert.deepEqual(obs.map(x=>x.status),['OBSERVATION_IDENTITY_REVIEW','OBSERVATION_IDENTITY_REVIEW','SCOPED_OBSERVATION_LINKS_REVIEW_ONLY']);
 assert.equal(new Set(obs.map(x=>x.id)).size,3);assert.ok(obs.slice(0,2).every(x=>x.path.length===1));
});
test('R08 zero bound uses source decimals at large origin rather than rounded coincident display',async()=>{
 const L=1000000000,src=await source(JSON.stringify([branch('/P/B1',[support('/PS-1','/P/B1',{BOUNDS:box(L-1,L)})]),steel('/SL-1',[beam('/SL-1/M','/SL-1',{BOUNDS:box(L,L+1),AXIS_START:point(L,0,0),AXIS_END:point(L,2,0)})])]).replaceAll('"x":1000000000','"x":1000000000.00000000001').replace('"max":{"x":1000000000.00000000001','"max":{"x":1000000000'),'Model','json');
 const g=await buildEvidenceGraph([src],profile(stagedPartitions(false).map((p,i)=>stagedRole('Model','M'+i,p,{unit:'mm',frame:'Plant',worldGeometry:true}))));
 const r=analyzeSupportSteel(g,{toleranceMm:'0'});
 assert.ok(r.rows.some(x=>x.status==='TOLERANCE_BOUNDARY_REVIEW'));assert.ok(!r.rows.some(x=>x.status==='WORLD_BOUNDS_PROXIMITY_CANDIDATE'));
 assert.throws(()=>analyzeSupportSteel(g,{toleranceMm:'-1e-500'}),/tolerance/);
});
