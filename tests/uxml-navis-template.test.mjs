import {test} from 'node:test';import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,readEvidenceGraph,GRAPH_PROFILE} from '../ports/uxml-workflows/graph.mjs';
import {navisRole,noteTokens} from '../ports/uxml-workflows/navis.mjs';
import {navisTemplate,runGraphReport,navisReviewedReport} from '../ports/uxml-workflows/operators.mjs';
import {openRelationshipSession,RELATIONSHIP_SCHEMA} from '../ports/uxml-workflows/relationships.mjs';
import {parseDelimited} from '../ports/workflow-templates/table-source.mjs';
const view=(guid,body,tags)=>`<view name="Review" guid="${guid}"><comments><comment id="1"><body>${body}</body></comment></comments><redlines>${tags}</redlines></view>`,tag=(id,x,y,z)=>`<rltag id="${id}" commentid="1"><pos3d><pos3f x="${x}" y="${y}" z="${z}"/></pos3d></rltag>`;
const xml=views=>'<exchange units="m"><viewpoints>'+views+'</viewpoints></exchange>';
async function navis(views,frame='Plant',unit='m'){const s=await graphSource(xml(views),{id:'N',name:'tags.xml',format:'xml'});return buildEvidenceGraph([s],{schema:GRAPH_PROFILE,roles:[navisRole('N','Navis',{unit,frame})]})}
test('Navis real envelope shape, view-scoped repeated comment IDs, 3 direct XYZ, bounds-only tag and exact graph/report',async()=>{
 const g=await navis(view('v1','PS-101.1 DATUM REST, GUIDE, GAP 2 mm',tag('1',1,2,3))+view('v2','LINE STOP, LOAD 5 kN','<rltag id="1" commentid="1"><bounds><box3f><min><pos3f x="1" y="2" z="3"/></min><max><pos3f x="2" y="3" z="4"/></max></box3f></bounds></rltag>'));
 const records=g.objects.filter(o=>o.type==='Annotation');assert.equal(records.length,2);assert.deepEqual(records[0].geometry.xyz,[1000,2000,3000]);assert.equal(records[1].geometry,null);assert.equal(records[0].fields.supportHint.raw,'PS-101.1');assert.equal(g.objects.filter(o=>o.type==='NoteToken').length,5);
 assert.equal((await readEvidenceGraph(g.text)).sha,g.sha);const r=await runGraphReport(g.text,navisTemplate('Navis'));const d=r.outputs.report.data,rows=parseDelimited(d.csv,',').rows;assert.ok(rows[0].includes('Support ISONOTE'));assert.equal(rows[1][6],'PS-101.1 DATUM REST, GUIDE, GAP 2 mm');assert.equal(rows[2][6],'LINE STOP, LOAD 5 kN');assert.match(rows[1][8],/no model support association/);
});
test('duplicate View GUID or tag IDs never issue a note; raw comment remains retained; source unit conflict holds geometry',async()=>{
 const g=await navis(view('dup','REST',tag('1',1,2,3))+view('dup','GUIDE',tag('1',2,3,4)));
 const r=await runGraphReport(g.text,navisTemplate('Navis')),rows=parseDelimited(r.outputs.report.data.csv,',').rows;assert.equal(rows[1][5],'REST');assert.equal(rows[1][6],'');assert.equal(rows[2][6],'');assert.ok(g.objects.filter(o=>o.type==='Annotation').every(o=>!o.geometry));
 const conflict=await navis(view('v','REST',tag('1',1,2,3)),'Plant','mm');assert.equal(conflict.objects.find(o=>o.type==='Annotation').geometry,null);assert.equal(conflict.objects.find(o=>o.type==='Annotation').fields.x.state,'NAVIS_COORDINATE_AUTHORITY_UNRESOLVED');
 assert.equal(noteTokens('REST GAP 0 mm LOAD -2 kN').find(t=>t.category==='GAP').quantity,'0');
});
const pattern='^\\s*([+-]?\\d+(?:\\.\\d+)?)\\s+([+-]?\\d+(?:\\.\\d+)?)\\s+([+-]?\\d+(?:\\.\\d+)?)\\s*$';
const supportFields=[{id:'support',column:1,kind:'text',header:'Name of the element'},{id:'pipe',column:2,kind:'text'},{id:'existing',column:3,kind:'text'},...['x','y','z'].map((axis,i)=>({id:axis,column:4,header:'POS',kind:'numeric',unit:'mm',axis,extract:{pattern,group:i+1}}))];
async function combined(views,rows,fields=supportFields){
 const a=await graphSource(xml(views),{id:'N',name:'tags.xml',format:'xml'}),b=await graphSource('Name of the element,PIPE,ISOMETRIC NOTES,POS\n'+rows,{id:'S',name:'supports.csv',format:'table'});
 return buildEvidenceGraph([a,b],{schema:GRAPH_PROFILE,roles:[navisRole('N','Navis',{unit:'m',frame:'Plant'}),{id:'Support',source:'S',type:'Support',frame:'Plant',fields,groupBy:[]}]});
}
test('single POS cell explicitly parsed into 3 independent captures; bad/overlapping captures never establish geometry',async()=>{
 const g=await combined(view('v','REST',tag('1',1,2,3)),'PS-1,L,OLD,1000 2000 3000\nPS-2,L,OLD,1000 2000');
 const rows=g.objects.filter(o=>o.type==='Support');assert.deepEqual(rows[0].geometry.xyz,[1000,2000,3000]);assert.deepEqual(rows[0].fields.x.witness.capture,[0,4]);assert.equal(rows[1].geometry,null);
 const overlap=supportFields.map(f=>f.id==='x'?{...f,extract:{pattern:'^((\\d+) (\\d+) (\\d+))$',group:2}}:f.id==='y'?{...f,extract:{pattern:'^((\\d+) (\\d+) (\\d+))$',group:2}}:f);
 await assert.rejects(combined(view('v','REST',tag('1',1,2,3)),'PS-1,L,OLD,1000 2000 3000',overlap),/distinct/);
});
test('same-frame optional support association only issues after live explicit unique review; ambiguous manual is proposed only',async()=>{
 const g=await combined(view('v','REST, GUIDE',tag('1',1,2,3)),'PS-1,L,OLD,1000 2000 3000');
 const recipe={schema:RELATIONSHIP_SCHEMA,sourceRole:'Navis',targetRole:'Support',kind:'NOTE_ASSOCIATION',cardinality:'1:1',joins:[{mode:'srss',tolerance:'25'}]},config={supportId:'support',pipe:'pipe',existingNote:'existing'};
 const s=await openRelationshipSession(g.text,recipe),p=s.page(),a=p.a.items[0].id,b=p.b.items[0].id;assert.equal(p.inventory.candidates,1);
 let report=await navisReviewedReport(g.text,s,config);let row=parseDelimited(report.report.csv,',').rows[1];assert.equal(row[3],'');assert.equal(row[2],'OLD');
 await s.decide({a,b,disposition:'REVIEWED_CANDIDATE',reason:'reviewed same frame',expectedRunSha:p.runSha,expectedReceiptSha:p.receiptSha});
 report=await navisReviewedReport(g.text,s,config);row=parseDelimited(report.report.csv,',').rows[1];assert.equal(row[3],'REST, GUIDE');assert.equal(row[2],'OLD');assert.equal(row[5],'REVIEWED_REPORT_ASSOCIATION');
 await assert.rejects(navisReviewedReport(g.text,{candidateSnapshot:s.candidateSnapshot,receipt:s.receipt},config),/Live relationship/);
 const amb=await combined(view('v','REST',tag('1',1,2,3)+tag('2',1,2,3)),'PS-1,L,OLD,1000 2000 3000');const q=await openRelationshipSession(amb.text,recipe),qp=q.page(),qa=qp.a.items[0].id,qb=qp.b.items[0].id;
 await q.decide({a:qa,b:qb,disposition:'MANUAL_REPORT_ONLY',reason:'ambiguous reviewed candidate only',expectedRunSha:qp.runSha,expectedReceiptSha:qp.receiptSha});
 const ar=await navisReviewedReport(amb.text,q,config),line=parseDelimited(ar.report.csv,',').rows[1];assert.equal(line[3],'');assert.equal(line[4],'REST');assert.equal(line[5],'AMBIGUOUS_TAGS_REVIEW');
});
test('explicit frame registration: one parallel-axis translation or 3 noncollinear anchors; boundary uncertain; stale/collinear denied',async()=>{
 const a=await graphSource(xml(view('v','REST',tag('1',1,2,3)+tag('2',1,3,3)+tag('3',2,2,3))),{id:'N',name:'tags.xml',format:'xml'}),b=await graphSource('Name of the element,PIPE,ISOMETRIC NOTES,POS\nPS-1,L,OLD,1010 2000 3000\nPS-2,L,OLD,1010 3000 3000\nPS-3,L,OLD,2010 2000 3000\nPS-4,L,OLD,1035 2000 3000',{id:'S',name:'supports.csv',format:'table'});
 const g=await buildEvidenceGraph([a,b],{schema:GRAPH_PROFILE,roles:[navisRole('N','Navis',{unit:'m',frame:'NavisFrame'}),{id:'Support',source:'S',type:'Support',frame:'Plant',fields:supportFields,groupBy:[]}]});
 const A=g.objects.filter(o=>o.type==='Annotation'),B=g.objects.filter(o=>o.type==='Support'),pairs=A.map((o,i)=>({a:o.id,b:B[i].id})),base={schema:RELATIONSHIP_SCHEMA,sourceRole:'Navis',targetRole:'Support',kind:'NOTE_ASSOCIATION',cardinality:'1:N',joins:[{mode:'srss',tolerance:'25'}]};
 await assert.rejects(openRelationshipSession(g.text,base),/same explicit frame/);
 const q=await openRelationshipSession(g.text,{...base,registration:{mode:'rigid',pairs,toleranceMm:'0.01',sameAxes:false}}),p=q.page();
 assert.equal(p.roles.registered,true);assert.equal(p.roles.frameA,'Plant');assert.ok(q.receipt().registration.maxResidualMm<1e-8);
 assert.equal(q.inspect(A[0].id,B[0].id).classification,'ELIGIBLE_CANDIDATE_REVIEW');
 assert.equal(q.inspect(A[0].id,B[3].id).classification,'REGISTERED_BOUNDARY_REVIEW');
 const tr=await openRelationshipSession(g.text,{...base,registration:{mode:'translation',pairs:[pairs[0]],toleranceMm:'1',sameAxes:true}});
 assert.deepEqual(tr.receipt().registration.translation,[10,0,0]);
 await assert.rejects(openRelationshipSession(g.text,{...base,registration:{mode:'translation',pairs:[pairs[0]],toleranceMm:'1',sameAxes:false}}),/parallel axes/);
 await assert.rejects(openRelationshipSession(g.text,{...base,registration:{mode:'rigid',pairs:[pairs[0],pairs[0],pairs[2]],toleranceMm:'1',sameAxes:false}}),/duplicate/);
});
test('different regex declarations which capture overlapping source characters stay table-only',async()=>{
 const modified=supportFields.map(f=>f.id==='x'?{...f,extract:{pattern:'^(\\d+) (\\d+) (\\d+)$',group:1}}:f.id==='y'?{...f,extract:{pattern:'^(\\d+) .*$',group:1}}:f);
 const g=await combined(view('v','REST',tag('1',1,2,3)),'PS-1,L,OLD,1000 2000 3000',modified);
 assert.equal(g.objects.find(o=>o.type==='Support').geometry,null);
});
