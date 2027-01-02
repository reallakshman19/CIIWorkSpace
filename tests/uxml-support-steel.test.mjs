import {test} from 'node:test';import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,readEvidenceGraph,GRAPH_PROFILE} from '../ports/uxml-workflows/graph.mjs';
import {stagedRole,stagedPartitions} from '../ports/uxml-workflows/staged.mjs';
import {analyzeSupportSteel} from '../ports/uxml-workflows/support-steel.mjs';
import {supportSteelTemplate,runGraphReport} from '../ports/uxml-workflows/operators.mjs';
const box=(x1,y1,z1,x2,y2,z2)=>({min:{x:x1,y:y1,z:z1},max:{x:x2,y:y2,z:z2}});
const support=(name,owner,attrs={})=>({name:'Support',type:'ATTA',attributes:{NAME:name,OWNER:owner,...attrs}});
const carrier=(name,children)=>({name,type:'BRANCH',attributes:{NAME:name},children});
const steel=(name,children)=>({name,type:'STEEL_GROUP',attributes:{NAME:name},children});
const member=(name,attrs)=>({name,type:'SCTN',attributes:{NAME:name,...attrs}});
const point=(x,y,z)=>({x,y,z});
const sample=[
 carrier('/PIPE/B1',[support('/PS-1/DATUM','/PIPE/B1',{POS:point(0,0,0),STRUCTURE_REF:'/SL-1'}),support('/PS-1.1','/PIPE/B1',{POS:point(0,0,30),BOUNDS:box(-5,-5,20,5,5,40)}),support('/PS-1.2','/PIPE/B1',{POS:point(0,0,50),BOUNDS:box(-5,-5,40,5,5,60)}),support('/PS-2/DATUM','/PIPE/B1',{POS:point(100,0,0)})]),
 carrier('/PIPE/B2',[support('/PS-1.3','/PIPE/B2',{POS:point(0,0,50),BOUNDS:box(-5,-5,40,5,5,60)})]),
 steel('/SL-1',[member('/SL-1/BEAM',{POS:point(0,0,-10),AXIS_START:point(-50,0,-10),AXIS_END:point(50,0,-10),BOUNDS:box(-50,-5,-20,50,5,0)})]),
 steel('/SL-2',[])
];
async function graph(data=sample,{world=true,frame='Plant',unit='mm',bundle=false}={}){const s=await graphSource(JSON.stringify(data),{id:'S',name:'model.json',format:'json'});return buildEvidenceGraph([s],{schema:GRAPH_PROFILE,roles:stagedPartitions(bundle).map((p,i)=>stagedRole('S','R'+i,p,{unit,frame,worldGeometry:world}))})}
test('one combined staged JSON creates typed source roles, exact identities and real cross-role hierarchy',async()=>{const g=await graph();assert.equal(g.sources.length,1);assert.equal(g.header.profile.roles.length,4);const types=g.objects.filter(o=>o.raw).map(o=>o.type);assert.equal(types.filter(x=>x==='Carrier').length,2);assert.equal(types.filter(x=>x==='SupportMember').length,5);const a=g.objects.find(o=>o.label==='/PS-1.1');assert.equal(a.fields.familyRoot.raw,'PS-1');assert.equal(a.fields.identity.raw,'/PS-1.1');assert.ok(g.edges.some(e=>e.to===a.id&&g.objects.find(o=>o.id===e.from)?.type==='Carrier'));assert.equal((await readEvidenceGraph(g.text)).sha,g.sha);});
test('explicit reference and declared world AABB candidates only; no contact rating, scoped chain and real multi-hop',async()=>{const g=await graph(),r=analyzeSupportSteel(g,{toleranceMm:'25'});const get=id=>g.objects.find(o=>o.id===id);
 assert.ok(r.rows.some(x=>x.status==='DECLARED_REFERENCE_CANDIDATE'&&get(x.target).label==='/SL-1'));
 assert.ok(r.rows.some(x=>x.status==='WORLD_BOUNDS_PROXIMITY_CANDIDATE'&&x.distanceMm===20));assert.ok(r.rows.some(x=>x.kind==='MEMBER_CHAIN_CANDIDATE'&&get(x.source).fields.scope.raw===get(x.target).fields.scope.raw));
 assert.ok(!r.rows.some(x=>x.kind==='MEMBER_CHAIN_CANDIDATE'&&[get(x.source).label,get(x.target).label].includes('/PS-1.3')));
 assert.ok(r.rows.some(x=>x.kind==='MULTI_HOP_PATH_CANDIDATE'&&x.path.length>=4));assert.ok(r.rows.some(x=>x.status==='INSUFFICIENT_SHAPE_EVIDENCE'));
 const out=await runGraphReport(g.text,supportSteelTemplate());assert.equal(out.status,'REVIEW');assert.match(out.outputs.report.data.csv,/PHYSICAL_CONTACT_NOT_EVALUATED/);
});
test('world declaration missing, point-only and malformed axes cannot establish contact candidate; conflicting explicit references held',async()=>{
 const g=await graph(sample,{world:false});assert.ok(g.objects.filter(o=>o.raw).every(o=>!o.shape));assert.equal(analyzeSupportSteel(g).rows.filter(x=>x.status==='WORLD_BOUNDS_PROXIMITY_CANDIDATE').length,0);
 const data=[carrier('/P/B1',[support('/PS-1/DATUM','/P/B1',{STRUCTURE_REF:'/SL-1',STEEL_REF:'/SL-2',POS:point(0,0,0)})]),steel('/SL-1',[member('/SL-1/B',{AXIS_START:point(0,0,0),AXIS_END:point(0,0,0),BOUNDS:box(-1,-1,-1,1,1,1)})]),steel('/SL-2',[])];const c=await graph(data),r=analyzeSupportSteel(c);assert.ok(r.rows.some(x=>x.status==='AMBIGUOUS_REFERENCE_REVIEW'));assert.ok(!r.rows.some(x=>x.status==='DECLARED_REFERENCE_CANDIDATE'));assert.equal(c.objects.find(o=>o.label==='/SL-1/B').shape.segment,null);
});
test('different frames cannot establish spatial candidate; separate source files still share source references',async()=>{
 const a=await graphSource(JSON.stringify(sample.slice(0,2)),{id:'A',name:'support.json',format:'json'}),b=await graphSource(JSON.stringify(sample.slice(2)),{id:'B',name:'steel.json',format:'json'});
 const roles=['carrier','support'].map((p,i)=>stagedRole('A','A'+i,p,{unit:'mm',frame:'PlantA',worldGeometry:true})).concat(['steelGroup','steelMember'].map((p,i)=>stagedRole('B','B'+i,p,{unit:'mm',frame:'Other',worldGeometry:true})));
 const g=await buildEvidenceGraph([a,b],{schema:GRAPH_PROFILE,roles}),r=analyzeSupportSteel(g);assert.ok(r.rows.some(x=>x.status==='DECLARED_REFERENCE_CANDIDATE'));assert.ok(!r.rows.some(x=>x.status==='WORLD_BOUNDS_PROXIMITY_CANDIDATE'));
});
test('legacy bundle is imported as observation only; no legacy inferred result is promoted to source contact',async()=>{
 const data={schema:'SupportSteelRelationshipBundle.v1',supportFamilies:[{familyId:'/PS-1',members:[{memberId:'/PS-1.1',sourceRecordType:'ATTA',sourceParentBranch:'/P/B1',positionGlobal:point(0,0,0)}]}],steelGroups:[{steelGroupId:'/SL-1',steelPositionGlobal:point(0,0,0),records:[]}],relationships:[{evidenceId:'E1',supportFamilyId:'/PS-1',steelGroupId:'/SL-1',relationshipStatus:'RESOLVED_EXPLICIT',evidenceClass:'INFERRED',supportPositionGlobal:point(0,0,0)}]};
 const g=await graph(data,{bundle:true}),r=analyzeSupportSteel(g);assert.equal(r.counts.legacyObservations,1);assert.ok(r.rows.some(x=>x.status==='IMPORTED_REPORT_OBSERVATION'));assert.ok(g.objects.filter(o=>o.raw).every(o=>!o.geometry&&!o.shape));assert.ok(!r.rows.some(x=>x.status==='DECLARED_REFERENCE_CANDIDATE'));
});
test('duplicate JSON keys, contradictory owner and malformed source bounds do not gain authority',async()=>{
 const a=await graphSource('[{"type":"ATTA","type":"SUPPORT","attributes":{"NAME":"/PS-1"}}]',{id:'S',name:'broken.json',format:'json'});
 await assert.rejects(buildEvidenceGraph([a],{schema:GRAPH_PROFILE,roles:[stagedRole('S','R','support')]}),/Duplicate/);
 const data=[carrier('/P/B1',[support('/PS-1','/P/B2',{POS:point(0,0,0),STRUCTURE_REF:'/SL-1',BOUNDS:box(1,0,0,0,1,1)})]),steel('/SL-1',[])];
 const g=await graph(data);const o=g.objects.find(o=>o.type==='SupportMember');assert.equal(o.geometry,null);assert.equal(o.shape,undefined);assert.ok(analyzeSupportSteel(g).rows.some(x=>x.status==='SCOPE_CONFLICT_REVIEW'));
});
test('explicit support names outside PS/SL role survive as source-located review diagnostics without fabricated family or geometry',async()=>{
 const input=[{type:'BRANCH',attributes:{NAME:'/P/B1'},children:[{type:'SUPPORT',attributes:{NAME:'/PS-21.1',OWNER:'/P/B1',POS:{x:1,y:2,z:3}}},{type:'SUPPORT',attributes:{NAME:'/NONSTANDARD-100',OWNER:'/P/B1',POS:{x:4,y:5,z:6}}},{type:'ATTA',attributes:{NAME:'not-a-support'}}]}];
 const s=await graphSource(JSON.stringify(input),{id:'S',name:'stage.json',format:'json'});
 const g=await buildEvidenceGraph([s],{schema:GRAPH_PROFILE,roles:stagedPartitions(false).map((p,i)=>stagedRole('S','R'+i,p))});
 assert.equal(g.objects.filter(o=>o.type==='SupportMember').length,1);
 const d=g.diagnostics.filter(d=>d.code==='SUPPORT_FAMILY_ID_UNDECLARED');assert.equal(d.length,1);assert.equal(d[0].identity,'/NONSTANDARD-100');assert.equal(d[0].path,'/root/0/children/1');assert.equal(g.sources[0].sha,s.sha);assert.equal((await readEvidenceGraph(g.text)).sha,g.sha);
 const r=analyzeSupportSteel(g);assert.ok(r.rows.every(x=>x.target===null));assert.equal(r.rows.length,1);
});
