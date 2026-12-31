import {test} from 'node:test';import assert from 'node:assert/strict';
import {discover,typeRule,objectPair,fieldRule,preview,exportCopy} from '../ports/uxml-review/core.mjs';import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';import {fromUxmlXml,convertRoute} from '../ports/converters/core.mjs';import {axesBlock} from '../vendor/converters/vendor/uxml-axes/uxml-axes.mjs';
function graph(id,values,units={},change){const g={header:{axes:axesBlock('AUTHORED_TEST','+Z')},units:{coordinates:'MM',length:'MM',bore:'MM',temperature:'C',pressure:'kPa',pressureBasis:'GAUGE',...units},components:[{id,type:'PIPE',rawAttributes:{},normalized:{type:'PIPE'},derived:{engineeringAttributes:{...values},engineeringGeometry:{odMm:114.3,wallThicknessMm:6.02}}}]};change?.(g);return g}
async function make(a,b,paths){const A=await discover(toUxmlXml(a)),B=await discover(toUxmlXml(b)),x=[...A.types.values()].find(t=>t.semantic==='PIPE'),y=[...B.types.values()].find(t=>t.semantic==='PIPE'),r=typeRule(A,B,x.key,y.key),p=objectPair(A,B,r,x.objects[0],y.objects[0]),fields=paths.map(z=>fieldRule(A,B,r,...(Array.isArray(z)?z:[z,z])));return {A,B,r,p,fields,rows:preview(A,B,[r],[p],fields).rows}}
const der=k=>'/derived/engineeringAttributes/'+k;
test('Exact authored process review copy, all nine explicit cases, density and byte-exact inverse',async()=>{
 const va=Object.fromEntries([...Array.from({length:9},(_,i)=>['TEMPERATURE-'+(i+1),100+i]),...Array.from({length:9},(_,i)=>['PRESSURE-'+(i+1),500+i]),['FLUID-DENSITY-KG-M3',900],['INSULATION-DENSITY-KG-M3',120]]),vb=Object.fromEntries(Object.keys(va).map(k=>[k,1]));
 const {A,B,r,p,fields,rows}=await make(graph('A',va),graph('B',vb),Object.keys(va).map(der));assert.equal(rows.length,20);assert.ok(rows.every(r=>r.status==='AUTHORED_PROCESS_COPY_REVIEW'));const copy=await exportCopy(A,B,[r],[p],fields,'A→B',rows.map(r=>r.id));const actual=fromUxmlXml(copy.text);assert.deepEqual(actual.components[0].derived.engineeringAttributes,va);assert.equal(copy.original,B.text);assert.equal(actual.header.uxmlTransferReview.authority,'ORIGINAL_RECOVERY_ONLY');for(const targetVersion of [11,14])assert.ok((await convertRoute('uxml-to-cii',copy.text,'review.uxml',{targetVersion,historyAction:'projection'})).blocked);
 const inverse=preview(A,B,[r],[p],fields,'B→A'),back=await exportCopy(A,B,[r],[p],fields,'B→A',inverse.rows.map(x=>x.id));assert.deepEqual(fromUxmlXml(back.text).components[0].derived.engineeringAttributes,vb);assert.equal(back.original,A.text);
});
test('Exact canonical equivalence across C/F and kPa/MPa, differing units never authorize copies',async()=>{
 const {rows}=await make(graph('A',{'TEMPERATURE-1':100,'PRESSURE-1':1000,'PRESSURE-2':1000}),graph('B',{'TEMPERATURE-1':212,'PRESSURE-1':1,'PRESSURE-2':2},{temperature:'F',pressure:'MPa'}),['TEMPERATURE-1','PRESSURE-1','PRESSURE-2'].map(der));
 assert.deepEqual(rows.map(r=>r.status),['ENGINEERING_EQUIVALENT_REVIEW','ENGINEERING_EQUIVALENT_REVIEW','ENGINEERING_DIFFERENCE_REVIEW']);assert.equal(rows[0].engineeringEvidence.sourceCanonical,'7463/20');assert.equal(rows[1].engineeringEvidence.targetCanonical,'1000');
});
test('Authority conflicts, normalized classifiers, native-origin, catalogue and unit/field mismatch remain non-writable',async()=>{
 const key='TEMPERATURE-1',p=der(key);
 for(const change of [g=>g.components[0].rawAttributes[key]=999,g=>g.components[0].normalized[key]=100,g=>g.sources=[{id:'native'}],g=>g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']=JSON.stringify({[key]:{sourceValue:100}}),g=>delete g.units.temperature]){
  for(const side of ['A','B']){const {A,B,r,p:pair,fields,rows}=await make(graph('A',{[key]:100},{},side==='A'?change:null),graph('B',{[key]:20},{},side==='B'?change:null),[p]);assert.notEqual(rows[0].status,'AUTHORED_PROCESS_COPY_REVIEW');await assert.rejects(exportCopy(A,B,[r],[pair],fields,'A→B',[rows[0].id]),/held or stale/)}
 }
 const {rows}=await make(graph('A',{[key]:100}),graph('B',{'PRESSURE-1':300}),[[p,der('PRESSURE-1')]]);assert.equal(rows[0].status,'FIELD_FAMILY_MISMATCH');
});
test('Physical range and pressure-basis checks plus coupled section review',async()=>{
 const {rows}=await make(graph('A',{'TEMPERATURE-1':-273.151,'PRESSURE-1':-1,'FLUID-DENSITY-KG-M3':-1},{pressureBasis:'ABSOLUTE'}),graph('B',{'TEMPERATURE-1':20,'PRESSURE-1':1,'FLUID-DENSITY-KG-M3':1},{pressureBasis:'ABSOLUTE'},g=>g.components[0].derived.engineeringGeometry.wallThicknessMm=4),['TEMPERATURE-1','PRESSURE-1','FLUID-DENSITY-KG-M3'].map(der).concat('/derived/engineeringGeometry/wallThicknessMm'));
 assert.deepEqual(rows.map(r=>r.status),['ENGINEERING_RANGE_HOLD','ENGINEERING_RANGE_HOLD','ENGINEERING_RANGE_HOLD','ENGINEERING_DIFFERENCE_REVIEW']);
 const z=await make(graph('A',{'PRESSURE-1':100}),graph('B',{'PRESSURE-1':200},{},g=>delete g.units.pressureBasis),[der('PRESSURE-1')]);assert.equal(z.rows[0].status,'PRESSURE_BASIS_UNASSESSED');
});
test('Conflicting raw/normalized classification cannot falsely admit authored process transfer',async()=>{
 for(const change of [g=>{g.components[0].type='ELBOW';g.components[0].normalizedType='PIPE'},g=>{g.components[0].normalized.type='ELBOW'},g=>{delete g.components[0].type;g.components[0].normalizedType='PIPE'}])for(const side of ['A','B']){
  const A=await discover(toUxmlXml(graph('A',{'TEMPERATURE-1':100},{},side==='A'?change:null))),B=await discover(toUxmlXml(graph('B',{'TEMPERATURE-1':50},{},side==='B'?change:null)));
  const x=[...A.types.values()].find(t=>t.collection==='Components'),y=[...B.types.values()].find(t=>t.collection==='Components'),r=typeRule(A,B,x.key,y.key),p=objectPair(A,B,r,x.objects[0],y.objects[0]),f=fieldRule(A,B,r,der('TEMPERATURE-1'),der('TEMPERATURE-1')),l=preview(A,B,[r],[p],[f]);assert.equal(l.rows[0].status,'CLASSIFICATION_CONFLICT_REVIEW');await assert.rejects(exportCopy(A,B,[r],[p],[f],'A→B',[l.rows[0].id]),/held or stale/);
 }
});
test('UX-IR-07/08 exact affected provenance and catalogue presence: both sides and directions',async()=>{
 const key='TEMPERATURE-1',cases=[
  g=>g.components[0].sourceRefs=[{sourceId:'missing-native',recordId:'E11'}],
  g=>g.components[0].sourceRefs=[{sourceId:'cii-native-index',recordId:'E11',nativeRevision:'unknown',pointers:{restraint:3}}],
  ...[0,null,false,'',JSON.stringify({[key]:0}),JSON.stringify({[key]:null}),JSON.stringify({[key]:false}),JSON.stringify({[key]:''}),JSON.stringify({[key]:{sourceValue:20}}),'{"TEMPERATURE-1":{"sourceValue":20},"TEMPERATURE-1":{"sourceValue":50}}',JSON.stringify({'temperature_1':{sourceValue:20}}),JSON.stringify({'unknown-key':{sourceValue:10}})].map(cat=>g=>g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']=cat)
 ];
 for(const change of cases)for(const side of ['A','B']){
  const {A,B,r,p,fields}=await make(graph('A',{[key]:100},{},side==='A'?change:null),graph('B',{[key]:50},{},side==='B'?change:null),[der(key)]);
  for(const dir of ['A→B','B→A']){const row=preview(A,B,[r],[p],fields,dir).rows[0];assert.equal(row.status,'ENGINEERING_AUTHORITY_REVIEW');await assert.rejects(exportCopy(A,B,[r],[p],fields,dir,[row.id]),/held or stale/)}
 }
 const clean=await make(graph('A',{[key]:100},{},g=>g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']=JSON.stringify({odMm:{sourceValue:114.3}})),graph('B',{[key]:50}),[der(key)]);
 assert.equal(clean.rows[0].status,'AUTHORED_PROCESS_COPY_REVIEW');
});
test('Unresolved sourceRef on one owner does not deny unrelated authored copy; mixed selection must hold',async()=>{
 const k='TEMPERATURE-1',a=graph('A',{[k]:100}),b=graph('B',{[k]:50});
 a.components.push({...structuredClone(a.components[0]),id:'A2',sourceRefs:[{sourceId:'native',recordId:'E1'}]});b.components.push({...structuredClone(b.components[0]),id:'B2'});
 const {A,B,r,p,fields}=await make(a,b,[der(k)]),p2=objectPair(A,B,r,[...A.objects.values()].find(o=>o.id==='A2').key,[...B.objects.values()].find(o=>o.id==='B2').key,[p]);
 const l=preview(A,B,[r],[p,p2],fields);assert.deepEqual(l.rows.map(x=>x.status),['AUTHORED_PROCESS_COPY_REVIEW','ENGINEERING_AUTHORITY_REVIEW']);
 await assert.rejects(exportCopy(A,B,[r],[p,p2],fields,'A→B',l.rows.map(x=>x.id)),/held or stale/);
 const c=await exportCopy(A,B,[r],[p,p2],fields,'A→B',[l.rows[0].id]);assert.equal(fromUxmlXml(c.text).components[0].derived.engineeringAttributes[k],100);assert.equal(fromUxmlXml(c.text).components[1].derived.engineeringAttributes[k],50);
});
test('UX-IR-R01/R02 foreign metadata and incoming graph provenance hold both directions, unrelated authored component still selectable',async()=>{
 const {sampleUxml}=await import('../ports/uxml-review/sample.mjs'),key='TEMPERATURE-1',path=der(key);
 for(const side of ['A','B']){
  const source=fromUxmlXml(sampleUxml(side));source.segments.push({...structuredClone(source.segments[0]),id:side+'-incoming-native',sourceRefs:[{sourceId:'cii-native-index',recordId:'E1',revision:'R0'}]});
  const A=await discover(side==='A'?toUxmlXml(source):sampleUxml('A')),B=await discover(side==='B'?toUxmlXml(source):sampleUxml('B'));
  const x=[...A.objects.values()].find(o=>o.id==='A-C1'),y=[...B.objects.values()].find(o=>o.id==='B-C1'),r=typeRule(A,B,x.typeKey,y.typeKey),p1=objectPair(A,B,r,x.key,y.key),p2=objectPair(A,B,r,[...A.objects.values()].find(o=>o.id==='A-C3').key,[...B.objects.values()].find(o=>o.id==='B-C3').key,[p1]),f=fieldRule(A,B,r,path,path);
  for(const dir of ['A→B','B→A']){const l=preview(A,B,[r],[p1,p2],[f],dir);assert.equal(l.rows[0].status,'ENGINEERING_AUTHORITY_REVIEW');assert.equal(l.rows[1].status,'AUTHORED_PROCESS_COPY_REVIEW');
   await assert.rejects(exportCopy(A,B,[r],[p1,p2],[f],dir,l.rows.map(o=>o.id)),/held or stale/);const out=await exportCopy(A,B,[r],[p1,p2],[f],dir,[l.rows[1].id]);assert.equal(out.original,dir==='A→B'?B.text:A.text);}
 }
 for(const tag of ['Header','Units','Adapter'])for(const side of ['A','B']){
  const altered=sampleUxml(side).replace('<'+tag+' data=','<'+tag+' xmlns="urn:foreign" data='),A=await discover(side==='A'?altered:sampleUxml('A')),B=await discover(side==='B'?altered:sampleUxml('B')),x=[...A.objects.values()].find(o=>o.id==='A-C1'),y=[...B.objects.values()].find(o=>o.id==='B-C1'),r=typeRule(A,B,x.typeKey,y.typeKey),p=objectPair(A,B,r,x.key,y.key),f=fieldRule(A,B,r,path,path);
  for(const dir of ['A→B','B→A']){const row=preview(A,B,[r],[p],[f],dir).rows[0];assert.equal(row.status,'ENGINEERING_AUTHORITY_REVIEW');await assert.rejects(exportCopy(A,B,[r],[p],[f],dir,[row.id]),/held or stale/);}
 }
});
test('R04/R06/R07 authored process graph custody and original catalogue lexeme: local hold, clean independent copy, no mixed admission',async()=>{
 const {sampleUxml}=await import('../ports/uxml-review/sample.mjs'),key='TEMPERATURE-1',path=der(key);
 const addClean=(g,side)=>{const id=side+'-INDEPENDENT',a=id+'-A',b=id+'-B',s=id+'-S';g.components.push({id,type:'PIPE',anchorIds:[a,b],segmentIds:[s],derived:{engineeringAttributes:{[key]:side==='A'?100:50}}});g.anchors.push({id:a,componentId:id,point:{x:5000,y:7000,z:0}},{id:b,componentId:id,point:{x:6000,y:7000,z:0}});g.segments.push({id:s,type:'PIPE_AXIS',componentId:id,startAnchorId:a,endAnchorId:b});};
 const cases=['port','catalogue-numeric','catalogue-exponent'];
 for(const name of cases)for(const side of ['A','B']){
  const a=fromUxmlXml(sampleUxml('A')),b=fromUxmlXml(sampleUxml('B'));addClean(a,'A');addClean(b,'B');const g=side==='A'?a:b;
  if(name==='port'){const x=g.components[0],y=g.components[2];x.portIds=[side+'-P1'];y.portIds=[side+'-P2'];g.ports.push({id:side+'-P1',componentId:x.id,anchorId:side+'-N1',connectsTo:side+'-P2'},{id:side+'-P2',componentId:y.id,anchorId:side+'-N4',connectsTo:side+'-P1'})}
  else g.components[0].rawAttributes[' catalogue_field sources ']={wallThicknessMm:{sourceValue:73491826}};
  let Atext=toUxmlXml(a),Btext=toUxmlXml(b);
  if(name!=='port'){const token=name==='catalogue-numeric'?'1.'+'0'.repeat(128)+'1':'0e999999';if(side==='A')Atext=Atext.replace('73491826',token);else Btext=Btext.replace('73491826',token)}
  const A=await discover(Atext),B=await discover(Btext),obj=(d,id)=>[...d.objects.values()].find(o=>o.id===id),x=obj(A,'A-C1'),y=obj(B,'B-C1'),r=typeRule(A,B,x.typeKey,y.typeKey),p1=objectPair(A,B,r,x.key,y.key),p2=objectPair(A,B,r,obj(A,'A-INDEPENDENT').key,obj(B,'B-INDEPENDENT').key,[p1]),f=fieldRule(A,B,r,path,path);
  for(const dir of ['A→B','B→A']){const l=preview(A,B,[r],[p1,p2],[f],dir);assert.deepEqual(l.rows.map(o=>o.status),['ENGINEERING_AUTHORITY_REVIEW','AUTHORED_PROCESS_COPY_REVIEW']);
   await assert.rejects(exportCopy(A,B,[r],[p1,p2],[f],dir,l.rows.map(x=>x.id)),/held or stale/);const out=await exportCopy(A,B,[r],[p1,p2],[f],dir,[l.rows[1].id]);assert.equal(out.original,dir==='A→B'?B.text:A.text);}
 }
});
