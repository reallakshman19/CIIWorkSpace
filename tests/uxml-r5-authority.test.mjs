import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {discover,register,typeRule,objectPair,fieldRule,preview,exportCopy} from '../ports/uxml-review/core.mjs';
import {coordinateClaims,pointWitness,exactCoincident} from '../ports/uxml-review/identity.mjs';
import {sampleUxml} from '../ports/uxml-review/sample.mjs';
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {fromUxmlXml} from '../vendor/converters/vendor/from-uxml-xml.js';
const law='/restraint/frictionCoefficient',obj=(d,c,id)=>[...d.objects.values()].find(o=>o.collection===c&&o.id===id);
function change(side,fn){const g=fromUxmlXml(sampleUxml(side));fn(g);return toUxmlXml(g)}
const anchor=(g,side,name)=>g.anchors.find(a=>a.id===side+'-'+name);
async function check(A,B,allow,ids=['A-REST','B-REST']){
 const a=await discover(A),b=await discover(B),x=obj(a,'Supports',ids[0]),y=obj(b,'Supports',ids[1]),r=typeRule(a,b,x.typeKey,y.typeKey),p=objectPair(a,b,r,x.key,y.key),f=fieldRule(a,b,r,law,law);
 for(const dir of ['A→B','B→A']){
  const args=[a,b,[r],[p],[f],dir],row=preview(...args).rows[0];assert.equal(row.status==='SUPPORT_LAW_COPY_REVIEW',allow,row.reason);
  if(allow){const out=await exportCopy(...args,[row.id]);assert.equal(out.original,dir==='A→B'?B:A);assert.notEqual(out.text,out.original)}
  else await assert.rejects(exportCopy(...args,[row.id]),/held or stale/);
 }
}
test('R13 original exact coordinate lanes both required when declared, including malformed secondary and legitimate equivalent aliases',async()=>{
 for(const side of ['A','B'])for(const name of ['NR','N2'])for(const v of [null,[],{},true,'{x:0}',{x:0,y:0},{x:'0',y:0,z:0}]){
  const m=change(side,g=>anchor(g,side,name).position=v);await check(side==='A'?m:sampleUxml('A'),side==='B'?m:sampleUxml('B'),false);
 }
 const eq=change('A',g=>anchor(g,'A','NR').position={...anchor(g,'A','NR').point});
 await check(eq,sampleUxml('B'),true);
 const alternate=change('A',g=>{const a=anchor(g,'A','NR');a.position=a.point;delete a.point});
 await check(alternate,sampleUxml('B'),true);
 const parse=async s=>[...(await discover('<UXML><Anchors><Item data="'+s.replaceAll('"','&quot;')+'"/></Anchors></UXML>')).objects.values()][0];
 const exact=await parse('{"point":{"x":9007199254740992,"y":0,"z":0},"position":{"x":9.007199254740992e15,"y":-0.0,"z":0e1}}');
 assert.ok(pointWitness(exact));assert.equal(coordinateClaims(exact).consistent,true);
 const mismatch=await parse('{"point":{"x":9007199254740992,"y":0,"z":0},"position":{"x":9007199254740993,"y":0,"z":0}}');
 assert.equal(mismatch.value.point.x,mismatch.value.position.x);assert.equal(pointWitness(mismatch),null);
 const micro=await parse('{"point":{"x":500,"y":0,"z":0},"position":{"x":500.000000000000000000001,"y":0,"z":0}}');
 assert.equal(pointWitness(micro),null);assert.equal(exactCoincident(exact,mismatch),false);
});
test('R14 host and additional law collections are strictly typed; valid empty secondary inventory remains eligible',async()=>{
 for(const side of ['A','B']){
  for(const key of ['restraints','hostCandidates'])for(const v of [null,false,0,'[]',{},{"0":{},"length":1},[null],[{}]]){
   const m=change(side,g=>g.supports[0][key]=v);await check(side==='A'?m:sampleUxml('A'),side==='B'?m:sampleUxml('B'),false);
  }
  const m=change(side,g=>g.supports[0].restraints=[]);await check(side==='A'?m:sampleUxml('A'),side==='B'?m:sampleUxml('B'),true);
 }
 for(const changeSupport of [v=>v.HostCandidates=v.hostCandidates,v=>v['re-straints']=[],v=>v.hostCandidates[0].alternateHost={componentId:'A-C2'}]){
  await check(change('A',g=>changeSupport(g.supports[0])),sampleUxml('B'),false);
 }
});
test('R13 conflicting registration anchors remain diagnostic and cannot establish spatial registration',async()=>{
 const a=await discover(change('A',g=>{const p=anchor(g,'A','N2');p.position={...p.point,y:p.point.y+1}})),b=await discover(sampleUxml('B'));
 assert.ok(obj(a,'Anchors','A-N2').xyz);assert.ok(a.warnings.some(w=>w.includes('A-N2')&&w.includes('point/position')));
 const pairs=['N1','N2','N3'].map(x=>({source:obj(a,'Anchors','A-'+x).key,target:obj(b,'Anchors','B-'+x).key}));
 assert.equal(register(a,b,pairs,1).accepted,false);
});
function extra(g,side,conflict){
 const a=structuredClone(anchor(g,side,'NR')),s=structuredClone(g.supports[0]),c=structuredClone(g.components.at(-1));
 a.id=side+'-NR2';a.componentId=side+'-C-REST2';a.point.x+=250;
 if(conflict)a.position={...a.point,x:a.point.x+1};
 c.id=a.componentId;c.anchorIds=[a.id];c.supportId=side+'-REST2';
 s.id=c.supportId;s.componentId=c.id;s.supportAnchorId=a.id;s.hostCandidates[0].stationMm+=250;g.anchors.push(a);g.components.push(c);g.supports.push(s);
}
test('R13 unrelated clean support stays eligible when both conflicting point claims are resolved to a different station',async()=>{
 const a=change('A',g=>extra(g,'A',true)),b=change('B',g=>extra(g,'B',false));await check(a,b,true);await check(a,b,false,['A-REST2','B-REST2']);
 const colliding=change('A',g=>{extra(g,'A',true);anchor(g,'A','NR2').position={...anchor(g,'A','NR').point}});
 await check(colliding,b,false);
});
test('R5 sealed actual-worker matrix',()=>{
 const root=fileURLToPath(new URL('..',import.meta.url)),r=spawnSync(process.execPath,['tests/uxml-r5-frozen-replay.mjs','17'],{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024});assert.equal(r.status,0,r.stderr);const rows=JSON.parse(r.stdout);assert.equal(rows.length,36);assert.ok(rows.every(x=>x.pass));
});
