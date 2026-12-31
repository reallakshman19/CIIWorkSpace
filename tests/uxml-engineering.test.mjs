import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discover,typeRule,objectPair,fieldRule,preview,exportCopy} from '../ports/uxml-review/core.mjs';
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {axesBlock} from '../vendor/converters/vendor/uxml-axes/uxml-axes.mjs';
import {convertRoute,fromUxmlXml} from '../ports/converters/core.mjs';
function graph(prefix,friction,overrides={}){
 const id=x=>prefix+x;
 const doc={header:{axes:axesBlock('AUTHORED_TEST','+Z')},units:{coordinates:'MM',length:'MM',gap:'MM',stiffness:'N/MM'},components:[{id:id('P'),type:'PIPE',anchorIds:[id('A'),id('B')],segmentIds:[id('S')]},{id:id('C'),type:'SUPPORT',anchorIds:[id('R')],supportId:id('REST')}],anchors:[{id:id('A'),componentId:id('P'),point:{x:0,y:0,z:0}},{id:id('B'),componentId:id('P'),point:{x:1000,y:0,z:0}},{id:id('R'),componentId:id('C'),point:{x:500,y:0,z:0}}],segments:[{id:id('S'),componentId:id('P'),type:'PIPE_AXIS',startAnchorId:id('A'),endAnchorId:id('B')}],supports:[{id:id('REST'),componentId:id('C'),supportAnchorId:id('R'),supportKind:'REST',hostCandidates:[{componentId:id('P'),segmentId:id('S'),confidence:'EXPLICIT_ENGINEERING',distanceMm:0,stationMm:500}],restraint:{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:prefix==='A'?4:2,stiffness:prefix==='A'?800:1000,frictionCoefficient:friction}}]};
 overrides.change?.(doc);return doc;
}
async function prepare(a,b){
 const A=await discover(toUxmlXml(a)),B=await discover(toUxmlXml(b)),x=[...A.types.values()].find(t=>t.collection==='Supports'),y=[...B.types.values()].find(t=>t.collection==='Supports'),r=typeRule(A,B,x.key,y.key),p=objectPair(A,B,r,x.objects[0],y.objects[0]);
 const fields=['frictionCoefficient','gap','stiffness'].map(k=>fieldRule(A,B,r,'/restraint/'+k,'/restraint/'+k));return {A,B,r,p,fields};
}
test('Authored three-field single REST transfer: reviewed UXML only, exact unaffected graph and original',async()=>{
 const {A,B,r,p,fields}=await prepare(graph('A',.3),graph('B',0));for(const direction of ['A→B','B→A']){
  const l=preview(A,B,[r],[p],fields,direction);assert.ok(l.rows.every(x=>x.status==='SUPPORT_LAW_COPY_REVIEW'));
  const out=await exportCopy(A,B,[r],[p],fields,direction,l.rows.map(x=>x.id)),target=direction==='A→B'?B:A,src=direction==='A→B'?A:B;
  const before=fromUxmlXml(target.text,{now:'2026-01-01T00:00:00Z'}),source=fromUxmlXml(src.text,{now:'2026-01-01T00:00:00Z'}),post=fromUxmlXml(out.text,{now:'2026-01-01T00:00:00Z'});
  before.supports[0].restraint=source.supports[0].restraint;before.header.uxmlTransferReview=out.receipt.reviewMarker;assert.deepEqual(post,before);assert.equal(out.original,target.text);
  for(const targetVersion of [11,14])assert.ok((await convertRoute('uxml-to-cii',out.text,'copy.uxml',{targetVersion,historyAction:'projection'})).blocked);
  assert.ok((await convertRoute('uxml-to-xml',out.text,'copy.uxml',{xmlMode:'projection'})).blocked);
 }
});
test('Support-law admission falsifiers: missing axes, compound/coupled, bad station, unqualified host, duplicate support, native provenance',async()=>{
 const checks=[
  d=>delete d.header.axes,d=>d.supports[0].restraint.additionalRestraints=[{kind:'GUIDE'}],d=>d.supports[0].restraint.cnode=1,d=>d.supports[0].hostCandidates[0].stationMm=600,d=>d.supports[0].hostCandidates[0].confidence='TOPOLOGY_INFERRED',d=>d.supports.push({...d.supports[0],id:'duplicate'}),d=>d.sources=[{id:'native'}],d=>d.supports[0].restraint.direction='Y',d=>d.supports[0].restraint.frictionCoefficient=-1
 ];
 for(const change of checks)for(const side of ['A','B']){
  const {A,B,r,p,fields}=await prepare(graph('A',.3,side==='A'?{change}:{}),graph('B',0,side==='B'?{change}:{}));
  const l=preview(A,B,[r],[p],fields);assert.equal(l.rows[0].status,'REVIEW_ONLY');await assert.rejects(exportCopy(A,B,[r],[p],fields,'A→B',[l.rows[0].id]),/held or stale/);
 }
});
test('Gap and finite stiffness units explicit; zero stiffness transition held, unrelated friction remains eligible',async()=>{
 const {A,B,r,p,fields}=await prepare(graph('A',.3),graph('B',0,{change:d=>{delete d.units.gap;d.supports[0].restraint.stiffness=0;}}));
 const l=preview(A,B,[r],[p],fields);assert.deepEqual(l.rows.map(x=>x.status),['SUPPORT_LAW_COPY_REVIEW','REVIEW_ONLY','REVIEW_ONLY']);
 await assert.rejects(exportCopy(A,B,[r],[p],fields,'A→B',l.rows.map(x=>x.id)),/held or stale/);
 const out=await exportCopy(A,B,[r],[p],fields,'A→B',[l.rows[0].id]);assert.equal(fromUxmlXml(out.text).supports[0].restraint.frictionCoefficient,.3);
});
test('Multi-endpoint type groups are not engineering or metadata copy authority',async()=>{
 const {A,B,r,p,fields}=await prepare(graph('A',.3),graph('B',0));
 const multi=typeRule(A,B,r.source,r.target,'1:N REVIEW'),mp=objectPair(A,B,multi,p.source,p.target);
 const l=preview(A,B,[multi],[mp],fields);assert.ok(l.rows.every(x=>x.status==='CARDINALITY_REVIEW_ONLY'));
 await assert.rejects(exportCopy(A,B,[multi],[mp],fields,'A→B',[l.rows[0].id]),/held or stale/);
});
test('Contradictory normalized pipe/support owner never qualifies a support law',async()=>{
 for(const side of ['A','B'])for(const idx of [0,1]){
  const change=d=>{d.components[idx].normalizedType=idx===0?'PIPE':'SUPPORT';d.components[idx].type='ELBOW'};
  const {A,B,r,p,fields}=await prepare(graph('A',.3,side==='A'?{change}:{}),graph('B',0,side==='B'?{change}:{}));const row=preview(A,B,[r],[p],fields).rows[0];assert.equal(row.status,'REVIEW_ONLY');await assert.rejects(exportCopy(A,B,[r],[p],fields,'A→B',[row.id]),/held or stale/);
 }
});
test('UX-IR-02 duplicate support at a distinct station holds all law fields in either direction',async()=>{
 const duplicate=(d,P)=>{const s=structuredClone(d.supports[0]);s.componentId=P+'C2';s.supportAnchorId=P+'R2';s.hostCandidates[0].stationMm=750;
 d.supports.push(s);d.components.push({id:P+'C2',type:'SUPPORT',anchorIds:[P+'R2'],supportId:s.id});d.anchors.push({id:P+'R2',componentId:P+'C2',point:{x:750,y:0,z:0}})};
 for(const side of ['A','B']){const {A,B,r,p,fields}=await prepare(graph('A',.3,side==='A'?{change:d=>duplicate(d,'A')}:{}),graph('B',0,side==='B'?{change:d=>duplicate(d,'B')}:{}));for(const dir of ['A→B','B→A']){
  const l=preview(A,B,[r],[p],fields,dir);assert.ok(l.rows.every(x=>x.status==='REVIEW_ONLY'));await assert.rejects(exportCopy(A,B,[r],[p],fields,dir,l.rows.map(x=>x.id)),/held or stale/);
 }}
});
test('UX-IR-07 unresolved provenance in affected support or host graph is held',async()=>{
 for(const side of ['A','B'])for(const change of [d=>d.supports[0].sourceRefs=[{sourceId:'missing'}],d=>d.components[0].sourceRefs=[{sourceId:'cii-native-index',recordId:'E1'}],d=>d.anchors[0].nativeRecordId='E9']){
  const {A,B,r,p,fields}=await prepare(graph('A',.3,side==='A'?{change}:{}),graph('B',0,side==='B'?{change}:{}));const l=preview(A,B,[r],[p],fields);assert.ok(l.rows.every(x=>x.status==='REVIEW_ONLY'));await assert.rejects(exportCopy(A,B,[r],[p],fields,'A→B',[l.rows[0].id]),/held or stale/);
 }
});
