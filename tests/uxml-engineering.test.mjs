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
test('UX-IR-R01 namespace authority: reserved foreign sections, prefixes and same-local-name duplicates stay held, namespace reset stays canonical',async()=>{
 const normal=toUxmlXml(graph('A',.3)),other=await discover(toUxmlXml(graph('B',0)));
 const mk=async(text)=>{const A=await discover(text),x=[...A.types.values()].find(t=>t.collection==='Supports'),y=[...other.types.values()].find(t=>t.collection==='Supports'),r=typeRule(A,other,x.key,y.key),p=objectPair(A,other,r,x.objects[0],y.objects[0]),f=fieldRule(A,other,r,'/restraint/frictionCoefficient','/restraint/frictionCoefficient');return {A,r,p,f}};
 const data=normal.match(/<Units data="[^"]*"\/>/)[0];
 for(const text of [normal.replace('<Units data=','<Units xmlns="urn:foreign" data='),normal.replace('<Header data=','<Header xmlns="urn:foreign" data='),normal.replace('<Adapter data=','<Adapter xmlns="urn:foreign" data='),normal.replace('<Units data=','<f:Units xmlns:f="urn:foreign" data='),normal.replace(data,data+data.replace('<Units data=','<f:Units xmlns:f="urn:foreign" data=')),normal.replace('<Segments>','<Segments xmlns="urn:foreign">')]){
  const {A,r,p,f}=await mk(text);assert.equal(A.authorityValid,false);assert.equal(A.unit,null);
  for(const dir of ['A→B','B→A']){const row=preview(A,other,[r],[p],[f],dir).rows[0];assert.equal(row.status,'REVIEW_ONLY');await assert.rejects(exportCopy(A,other,[r],[p],[f],dir,[row.id]),/held or stale/);}
 }
 const {A,r,p,f}=await mk(normal.replace('<UXML ','<UXML xmlns:f="urn:foreign" '));assert.equal(A.authorityValid,true);assert.equal(preview(A,other,[r],[p],[f]).rows[0].status,'SUPPORT_LAW_COPY_REVIEW');
});
test('UX-IR-R02 reverse claimant membership: incoming unlisted anchor/port/support/segment, overlapping physical carrier and source provenance hold locally',async()=>{
 for(const side of ['A','B'])for(const change of [
  d=>d.segments.push({...structuredClone(d.segments[0]),id:'unlisted',sourceRefs:[{sourceId:'native-record'}]}),
  d=>d.anchors.push({...structuredClone(d.anchors[0]),id:'unlisted-anchor'}),
  d=>d.ports=[{id:'unlisted-port',componentId:d.components[0].id,anchorId:d.anchors[0].id,connectsTo:'ENDPOINT'}],
  d=>d.supports.push({...structuredClone(d.supports[0]),id:'unlisted-support',componentId:d.components[0].id}),
  d=>{const x=structuredClone(d.segments[0]);x.id='duplicate-carrier';d.segments.push(x);d.components[0].segmentIds.push(x.id);}
 ]){
  const {A,B,r,p,fields}=await prepare(graph('A',.3,side==='A'?{change}:{}),graph('B',0,side==='B'?{change}:{}));
  for(const dir of ['A→B','B→A']){const row=preview(A,B,[r],[p],fields,dir).rows[0];assert.equal(row.status,'REVIEW_ONLY');await assert.rejects(exportCopy(A,B,[r],[p],fields,dir,[row.id]),/held or stale/);}
 }
});

// R04–R06: canonical root envelope, whole restraint coupling inventory,
// and the same physical connection witness used by interval review.
test('R04–R06 exact root, segment coupling and reciprocal-port authority with clean controls',async()=>{
 const A0=toUxmlXml(graph('A',.3)),B0=toUxmlXml(graph('B',0));
 const mutate=(text,change)=>{const g=fromUxmlXml(text);change(g);return toUxmlXml(g)};
 const connect=(g,side,offset)=>{let c=g.components[0],a=g.anchors[1];const id=side+'-P2',n0=side+'-P2-start',n1=side+'-P2-end';
  g.components.push({id,type:'PIPE',anchorIds:[n0,n1],segmentIds:[id+'-seg'],portIds:[id+'-port']});g.anchors.push({id:n0,componentId:id,point:{x:a.point.x+offset,y:a.point.y,z:a.point.z}},{id:n1,componentId:id,point:{x:a.point.x+1000+offset,y:a.point.y,z:a.point.z}});
  g.segments.push({id:id+'-seg',componentId:id,type:'PIPE_AXIS',startAnchorId:n0,endAnchorId:n1});c.portIds=[c.id+'-port'];g.ports.push({id:c.id+'-port',componentId:c.id,anchorId:a.id,connectsTo:id+'-port'},{id:id+'-port',componentId:id,anchorId:n0,connectsTo:c.id+'-port'});
 };
 const cases=[
  [false,(t)=>t.replace(/(<UXML[^>]*>)/,'$1\nUNQUALIFIED CUSTODY\n')],
  [false,t=>t.replace(/(<UXML[^>]*>)/,'$1&#160;')],
  [false,t=>t.replace('<UXML ','<UXML sourceFormat="CAESAR II" ')],
  [false,t=>t.replace('<UXML ','<UXML xmlns:f="urn:foreign" f:sourceFormat="CII" ')],
  [false,t=>t.replace('profile="UXML-TOPOLOGY-FULL"','profile="UNKNOWN"')],
  [false,t=>mutate(t,g=>g.segments[0]['C-NODE']='REMOTE')],
  [false,t=>mutate(t,g=>g.segments[0]['additional restraints']=[{type:14,cnode:'REMOTE'}])],
  [false,(t,s)=>mutate(t,g=>connect(g,s,10))],
  [true,(t,s)=>mutate(t,g=>connect(g,s,0))],
  [true,t=>t.replace('<UXML ','<UXML xmlns:free="urn:unused" ')],
  [true,t=>t.replace(/(<UXML[^>]*>)/,'$1\n   \t\r\n')]
 ];
 for(const [ok,change] of cases)for(const side of ['A','B']){
  const A=await discover(side==='A'?change(A0,'A'):A0),B=await discover(side==='B'?change(B0,'B'):B0);
  const x=[...A.objects.values()].find(o=>o.collection==='Supports'),y=[...B.objects.values()].find(o=>o.collection==='Supports'),r=typeRule(A,B,x.typeKey,y.typeKey),p=objectPair(A,B,r,x.key,y.key),f=fieldRule(A,B,r,'/restraint/frictionCoefficient','/restraint/frictionCoefficient');
  for(const dir of ['A→B','B→A']){const row=preview(A,B,[r],[p],[f],dir).rows[0];assert.equal(row.status,ok?'SUPPORT_LAW_COPY_REVIEW':'REVIEW_ONLY');if(ok){const o=await exportCopy(A,B,[r],[p],[f],dir,[row.id]);assert.equal(o.original,dir==='A→B'?B.text:A.text)}else await assert.rejects(exportCopy(A,B,[r],[p],[f],dir,[row.id]),/held or stale/);}
 }
});

test('R06 coincidence uses original decimal coordinate tokens, not binary rounding',async()=>{
 const {graphOwnerReview}=await import('../ports/uxml-review/identity.mjs');
 const fixtures=[
  ['9007199254740992','9007199254740993',false],
  ['9007199254740992','9007199254740992',true],
  ['0','0.0000010000000000000001',false],
  ['0','0.000001',true],
  ['0','0e999999',false]
 ];
 for(const [x,y,ok] of fixtures){
  const g={units:{coordinates:'MM'},components:[{id:'C1',type:'PIPE',anchorIds:['A'],portIds:['P']},{id:'C2',type:'PIPE',anchorIds:['B'],portIds:['Q']}],anchors:[{id:'A',componentId:'C1',point:{x:73491825,y:0,z:0}},{id:'B',componentId:'C2',point:{x:73491826,y:0,z:0}}],ports:[{id:'P',componentId:'C1',anchorId:'A',connectsTo:'Q'},{id:'Q',componentId:'C2',anchorId:'B',connectsTo:'P'}]};
  const doc=await discover(toUxmlXml(g).replace('73491825',x).replace('73491826',y));
  for(const o of [...doc.objects.values()].filter(o=>o.collection==='Components'))assert.equal(graphOwnerReview(doc,o),ok,JSON.stringify({x,y,id:o.id}));
 }
});
