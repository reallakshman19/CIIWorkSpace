import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discover,typeRule,objectPair,fieldRule,preview,exportCopy} from '../ports/uxml-review/core.mjs';
import {exactStationReview,exactPointCell,exactCoincident} from '../ports/uxml-review/identity.mjs';
import {sampleUxml} from '../ports/uxml-review/sample.mjs';
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {fromUxmlXml} from '../vendor/converters/vendor/from-uxml-xml.js';
const change=fn=>{const g=fromUxmlXml(sampleUxml('A'));fn(g);return toUxmlXml(g)};
async function support(a,b=sampleUxml('B')){const A=await discover(a),B=await discover(b),x=[...A.objects.values()].find(o=>o.collection==='Supports'),y=[...B.objects.values()].find(o=>o.collection==='Supports'),r=typeRule(A,B,x.typeKey,y.typeKey),p=objectPair(A,B,r,x.key,y.key),f=fieldRule(A,B,r,'/restraint/frictionCoefficient','/restraint/frictionCoefficient');return {A,B,r,p,f}}
async function held(text){const {A,B,r,p,f}=await support(text);for(const direction of ['A→B','B→A']){const row=preview(A,B,[r],[p],[f],direction).rows[0];assert.notEqual(row.status,'SUPPORT_LAW_COPY_REVIEW');await assert.rejects(exportCopy(A,B,[r],[p],[f],direction,[row.id]),/held or stale/)}}
test('R08 XML whitespace is explicit for every authority inventory; encoded characters retain custody',async()=>{
 for(const name of ['Sources','Mappings','Components','Anchors','Segments','Supports','TopologyHints','RayEvidence','LossContract','Diagnostics','Pipelines','Ports']){
  const s=sampleUxml('A');if(!s.includes('<'+name+'>'))continue;
  for(const token of ['&#160;','&#x2003;','\u00a0'])await held(s.replace('<'+name+'>','<'+name+'>'+token));
 }
 const z=await support(sampleUxml('A').replace('<Sources>','<Sources> \t\n&#x20;&#x9;'));const r=preview(z.A,z.B,[z.r],[z.p],[z.f]).rows[0];assert.equal(r.status,'SUPPORT_LAW_COPY_REVIEW');
});
test('R09 unresolved structured source declarations; R10 document coupling remain held',async()=>{
 for(const source of [{format:'CAESAR II',record:7},{type:'native',id:'R'},{format:'unrecognized'},{},['unknown']])await held(change(g=>g.segments[0].source=source));
 await held(change(g=>g.segments[0].provenance={source:{format:'native',record:7}}));
 await held(change(g=>g.header.additionalRestraints=[{supportAnchorId:'A-NR',cnode:'REMOTE',type:14}]));
 await held(change(g=>g.adapter.cnode='A-NR'));
 const z=await support(sampleUxml('A'));assert.equal(preview(z.A,z.B,[z.r],[z.p],[z.f]).rows[0].status,'SUPPORT_LAW_COPY_REVIEW');
});
const f=lexeme=>({type:'number',lexeme,value:Number(lexeme)});
function point(x,y='0',z='0'){const fields=new Map([['/point/x',f(x)],['/point/y',f(y)],['/point/z',f(z)]]);return {xyz:[Number(x),Number(y),Number(z)],value:{point:{x:Number(x),y:Number(y),z:Number(z)}},fields}}
test('R11 exact station bound, signed squared inequality, diagonal and large-origin support cells',()=>{
 const A=point('0'),B=point('1000');
 for(const [p,s,ok] of [['500.000001','500',true],['500.0000010000000000001','500',false],['1000','1000.00000000000000001',false],['-0.000001','0',true],['-0.0000010000000000001','0',false],['-0.0000006','0.0000008',false]])assert.equal(exactStationReview(A,B,point(p),f(s)).ok,ok,p+'/'+s);
 const a=point('9007199254740992'),b=point('9007199254741992'),p=point('9007199254741492'),q=point('9007199254741493');
 assert.equal(exactStationReview(a,b,p,f('500')).ok,true);assert.equal(exactStationReview(a,b,q,f('500')).ok,false);
 assert.equal(exactCoincident(p,q),false);assert.notDeepEqual(exactPointCell(p),exactPointCell(q));
 const c=point('300','400');assert.equal(exactStationReview(A,c,point('150','200'),f('250')).ok,true);
 assert.equal(exactStationReview(A,c,point('150.0000010000001','200'),f('250')).ok,false);
 assert.deepEqual(exactPointCell(point('-0.00000001')),[-1n,0n,0n]);
});
test('R12 malformed catalogue ownership map never implies authored authority',async()=>{
 const {catalogueAuthority}=await import('../ports/uxml-review/catalogue-authority.mjs');
 for(const rawAttributes of [null,[],[{'CATALOGUE-FIELD-SOURCES':{odMm:{sourceValue:114.3}}}],'{}',0,true]){
  // Validate the original parsed object without serializer normalization.
  assert.equal(catalogueAuthority({value:{rawAttributes}},'odMm').held,true);
 }
 assert.equal(catalogueAuthority({value:{rawAttributes:{}}},'odMm').held,false);
 assert.equal(catalogueAuthority({value:{}},'odMm').held,false);
});
test('Document-level restraint coupling does not prevent independent authored process review',async()=>{
 const A=await discover(change(g=>g.header.additionalRestraints=[{supportAnchorId:'A-NR',cnode:'REMOTE',type:14}])),B=await discover(sampleUxml('B')),x=[...A.objects.values()].find(o=>o.id==='A-C1'),y=[...B.objects.values()].find(o=>o.id==='B-C1'),r=typeRule(A,B,x.typeKey,y.typeKey),p=objectPair(A,B,r,x.key,y.key),f=fieldRule(A,B,r,'/derived/engineeringAttributes/TEMPERATURE-1','/derived/engineeringAttributes/TEMPERATURE-1'),row=preview(A,B,[r],[p],[f]).rows[0];assert.equal(row.status,'AUTHORED_PROCESS_COPY_REVIEW');const out=await exportCopy(A,B,[r],[p],[f],'A→B',[row.id]);assert.equal(out.original,B.text);
});

test('R4 sealed synthetic worker and section replay, no artifact uploader',async()=>{
 const {spawnSync}=await import('node:child_process'),{fileURLToPath}=await import('node:url'),root=fileURLToPath(new URL('..',import.meta.url));
 const r=spawnSync(process.execPath,['tests/uxml-r4-frozen-replay.mjs','18'],{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024});assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/120\/120 PASS/);
});
