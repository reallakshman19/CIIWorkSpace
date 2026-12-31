import {test} from 'node:test';import assert from 'node:assert/strict';
import {discover} from '../ports/uxml-review/core.mjs';
import {intervalReview} from '../ports/uxml-review/intervals.mjs';
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
function graph(prefix,split,opts={}){
 const o={units:{coordinates:'MM'},components:[],anchors:[],ports:[],segments:[]};
 const add=(n,x,y,owner)=>o.anchors.push({id:prefix+n,componentId:prefix+owner,point:{x:x+(prefix==='B'?100:0),y:y+(prefix==='B'?20:0),z:0}});
 const pipe=(n,start,end,from,to)=>{const c=prefix+n,seg=c+':S';add(from,start,0,n);add(to,end,0,n);o.components.push({id:c,type:'PIPE',anchorIds:[prefix+from,prefix+to],segmentIds:[seg],portIds:[c+':P1',c+':P2'],derived:{engineeringGeometry:{odMm:114.3,wallThicknessMm:6.02}}});o.segments.push({id:seg,componentId:c,type:'PIPE_AXIS',startAnchorId:prefix+from,endAnchorId:prefix+to});o.ports.push({id:c+':P1',componentId:c,anchorId:prefix+from,connectsTo:'ENDPOINT'},{id:c+':P2',componentId:c,anchorId:prefix+to,connectsTo:'ENDPOINT'})};
 if(!split)pipe('L',0,1000,'start','end');else{pipe('L',0,500,'start','m1');pipe('R',500,1000,'m2','end');if(!opts.disconnect){o.ports[1].connectsTo=prefix+'R:P1';o.ports[2].connectsTo=prefix+'L:P2';}}
 add('third',0,100,'control');if(opts.overlap)pipe('X',0,500,'x1','x2');
 if(opts.section)o.components[1].derived.engineeringGeometry.wallThicknessMm=4;
 if(opts.wrongPort)o.ports[2].connectsTo='ENDPOINT';
 return o;
}
async function run(options={}){
 const A=await discover(toUxmlXml(graph('A',false))),B=await discover(toUxmlXml(graph('B',true,options)));
 const pairs=['start','end','third'].map(n=>({source:[...A.objects.values()].find(o=>o.id==='A'+n).key,target:[...B.objects.values()].find(o=>o.id==='B'+n).key}));
 return {A,B,pairs,result:intervalReview(A,B,pairs,pairs,.001)};
}
test('Explicit reciprocal pipe ports establish 1:N coverage with signed station ranges; no transfer authority',async()=>{
 const {result}=await run();assert.equal(result.authority,'READ_ONLY_NO_TRANSFER');const row=result.rows[0];assert.equal(row.status,'SPLIT_COVERAGE_REVIEW');assert.equal(row.covers.length,2);assert.ok(Math.abs(row.coveredMm-1000)<1e-6);assert.ok(Math.abs(row.covers[0].toMm-500)<1e-6);assert.equal(row.covers[1].orientation,'FORWARD');
});
test('Coincident but disconnected endpoints and asymmetric ports do not imply connectivity',async()=>{
 for(const opts of [{disconnect:true},{wrongPort:true}]){const {result}=await run(opts);assert.equal(result.rows[0].status,'INCOMPLETE_OR_DISCONNECTED');assert.equal(result.rows[0].covers.length,1);}
});
test('Section differences remain review evidence, registration requires current reviewed anchors',async()=>{
 const {A,B,pairs,result}=await run({section:true});assert.equal(result.rows[0].status,'SECTION_CHANGED_REVIEW');
 assert.throws(()=>intervalReview(A,B,pairs.slice(0,2),pairs,.001),/not in reviewed/);
 assert.throws(()=>intervalReview(A,B,pairs,pairs.slice(0,2),.001),/registration/);
});
test('Reverse direction does not invent intermediate source mapping',async()=>{
 const {A,B,pairs}=await run();const reverse=intervalReview(A,B,pairs,pairs,.001,'B→A');assert.ok(reverse.rows.every(row=>row.status==='ENDPOINTS_UNREVIEWED'));assert.equal(reverse.authority,'READ_ONLY_NO_TRANSFER');
});
test('N:1 from opposite direction uses the same explicit endpoint chain proof',async()=>{
 const {A,B,pairs}=await run();const reversePairs=pairs.map(p=>({source:p.target,target:p.source}));
 const result=intervalReview(B,A,reversePairs,reversePairs,.001,'B→A');assert.equal(result.rows[0].status,'SPLIT_COVERAGE_REVIEW');assert.equal(result.rows[0].covers.length,2);
});
test('Competing explicit carrier is ambiguous; source overlap cannot silently share a target',async()=>{
 const a=graph('A',false),b=graph('B',true);
 const duplicate={...b.segments[0],id:'Bdup'};b.segments.push(duplicate);b.components[0].segmentIds.push(duplicate.id);
 const A=await discover(toUxmlXml(a)),B=await discover(toUxmlXml(b));const pairs=['start','end','third'].map(n=>({source:[...A.objects.values()].find(o=>o.id==='A'+n).key,target:[...B.objects.values()].find(o=>o.id==='B'+n).key}));
 assert.equal(intervalReview(A,B,pairs,pairs,.001).rows[0].status,'AMBIGUOUS_PATH');
 a.segments.push({...a.segments[0],id:'Adup'});a.components[0].segmentIds.push('Adup');const A2=await discover(toUxmlXml(a)),B2=await discover(toUxmlXml(graph('B',true)));const p2=['start','end','third'].map(n=>({source:[...A2.objects.values()].find(o=>o.id==='A'+n).key,target:[...B2.objects.values()].find(o=>o.id==='B'+n).key}));
 assert.ok(intervalReview(A2,B2,p2,p2,.001).rows.every(r=>r.status==='TARGET_REUSE_REVIEW'));
});
test('Contradictory normalized fitting classification cannot masquerade as straight pipe',async()=>{
 const a=graph('A',false),b=graph('B',true);b.components[1].type='ELBOW';b.components[1].normalizedType='PIPE';
 const A=await discover(toUxmlXml(a)),B=await discover(toUxmlXml(b));const pairs=['start','end','third'].map(n=>({source:[...A.objects.values()].find(o=>o.id==='A'+n).key,target:[...B.objects.values()].find(o=>o.id==='B'+n).key}));
 const result=intervalReview(A,B,pairs,pairs,.001);assert.equal(result.rows[0].status,'INCOMPLETE_OR_DISCONNECTED');assert.equal(result.rows[0].covers.length,1);
});
test('UX-IR-04–06 duplicated segments/ports, explicit off-axis branches and inconsistent section lanes hold',async()=>{
 const changes=[
  (a,b)=>{const s=structuredClone(a.segments[0]);s.componentId='remote';s.startAnchorId='R1';s.endAnchorId='R2';a.segments.push(s);a.components.push({id:'remote',type:'PIPE',anchorIds:['R1','R2'],segmentIds:[s.id],derived:{engineeringGeometry:{odMm:114.3,wallThicknessMm:6.02}}});a.anchors.push({id:'R1',componentId:'remote',point:{x:0,y:1000,z:0}},{id:'R2',componentId:'remote',point:{x:1000,y:1000,z:0}})},
  (a,b)=>b.ports.push({...b.ports[1],connectsTo:'ENDPOINT'}),
  (a,b)=>b.ports.unshift({...b.ports[1],connectsTo:'ENDPOINT'}),
  (a,b)=>{const c=b.components[0],s=b.segments[0],p=b.anchors.find(x=>x.id===s.endAnchorId);b.anchors.push({id:'branch-end',componentId:c.id,point:{...p.point,y:p.point.y+350}});c.anchorIds.push('branch-end');c.segmentIds.push('branch');b.segments.push({id:'branch',componentId:c.id,type:'PIPE_AXIS',startAnchorId:p.id,endAnchorId:'branch-end'})},
  (a,b)=>{b.components[1].rawAttributes={odMm:200};b.components[1].normalized={type:'PIPE',odMm:200}},
  (a,b)=>{a.components[0].rawAttributes={wallThicknessMm:4}},
  (a,b)=>{b.units.bore='IN'},
  (a,b)=>{b.components[1].derived.engineeringGeometry.wallThicknessMm=100}
 ];
 for(const change of changes){const a=graph('A',false),b=graph('B',true);change(a,b);const A=await discover(toUxmlXml(a)),B=await discover(toUxmlXml(b)),pairs=['start','end','third'].map(n=>({source:[...A.objects.values()].find(o=>o.id==='A'+n).key,target:[...B.objects.values()].find(o=>o.id==='B'+n).key}));const r=intervalReview(A,B,pairs,pairs,.001);assert.ok(!r.rows.some(x=>x.status==='SPLIT_COVERAGE_REVIEW'));assert.equal(r.authority,'READ_ONLY_NO_TRANSFER');}
});
test('UX-IR-R03 shared catalogue aliases/malformed ownership keep measured overlap unassessed in either model',async()=>{
 const bad=[{catalogue_field_sources:JSON.stringify({odMm:0})},{'CATALOGUE FIELD SOURCES':false},{'CATALOGUE-FIELD-SOURCES':null},{'catalogue-field-sources':'{"odMm":{"sourceValue":114.3},"OD_MM":{"sourceValue":114.3}}'},{'catalogue field sources':JSON.stringify({wallThicknessMm:{sourceValue:6.02}})},{'catalogue_field_sources':'{"odMm":{"sourceValue":114.3},"odMm":{"sourceValue":114.3}}'}];
 for(const raw of bad)for(const side of ['A','B']){
  const a=graph('A',false),b=graph('B',true);(side==='A'?a:b).components[0].rawAttributes=raw;const A=await discover(toUxmlXml(a)),B=await discover(toUxmlXml(b)),pairs=['start','end','third'].map(n=>({source:[...A.objects.values()].find(o=>o.id==='A'+n).key,target:[...B.objects.values()].find(o=>o.id==='B'+n).key}));const row=intervalReview(A,B,pairs,pairs,.001).rows[0];assert.equal(row.status,'SECTION_UNASSESSED');assert.ok(Math.abs(row.coveredMm-1000)<1e-6);
 }
});
test('UX-IR-R01 foreign Units cannot register or qualify interval even though XML parses and original geometry is inspectable',async()=>{
 const a=graph('A',false),b=graph('B',true);const A=await discover(toUxmlXml(a)),B=await discover(toUxmlXml(b).replace('<Units data=','<Units xmlns="urn:foreign" data=')),pairs=['start','end','third'].map(n=>({source:[...A.objects.values()].find(o=>o.id==='A'+n).key,target:[...B.objects.values()].find(o=>o.id==='B'+n).key}));const result=intervalReview(A,B,pairs,pairs,.001);assert.equal(result.rows[0].status,'SCHEMA_AUTHORITY_UNASSESSED');assert.equal(result.fit.accepted,false);assert.equal(result.authority,'READ_ONLY_NO_TRANSFER');
});

test('R07 catalogue numeric decimal lexeme survives embedded and structured markers',async()=>{
 const {catalogueAuthority}=await import('../ports/uxml-review/catalogue-authority.mjs');
 const huge='1.'+'0'.repeat(128)+'1';
 for(const [token,ok] of [[huge,false],['0e999999',false],['1e-400',false],['0e512',true],['6.02',true],['0e-513',false]])for(const embedded of [true,false])for(const marker of ['CATALOGUE-FIELD-SOURCES',' catalogue_field sources ']){
  const raw=embedded?JSON.stringify('{"TEMPERATURE-1":{"sourceValue":'+token+'}}'):'{"TEMPERATURE-1":{"sourceValue":'+token+'}}';
  const data='{"id":"X","type":"PIPE","rawAttributes":{'+JSON.stringify(marker)+':'+raw+'}}';
  const text='<UXML schemaVersion="uxml-topology-v1" profile="UXML-TOPOLOGY-FULL"><Header data="{}"/><Units data="{&quot;coordinates&quot;:&quot;MM&quot;}"/><Adapter data="{}"/><Sources/><Mappings/><Components><Item data="'+data.replaceAll('&','&amp;').replaceAll('"','&quot;')+'"/></Components></UXML>';
  let doc;try{doc=await discover(text)}catch(e){assert.equal(ok,false);continue;}
  const o=[...doc.objects.values()].find(x=>x.id==='X');
  assert.equal(catalogueAuthority(o,'odMm').held,!ok,JSON.stringify({token,embedded,marker}));
 }
});
