import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {shaText,inspectNativeProfile} from '../core/native-profile.mjs';
import {run} from './worker-smoke.mjs';
import {buildTransferPreview,transferMappingCandidates,transferMemberCandidates} from '../core/transfer-preview.mjs';
const root=fileURLToPath(new URL('../benchmarks/compare-source/',import.meta.url)),read=f=>fs.readFileSync(root+f,'utf8'),a=read('BM_CII_SOURCE.CII'),sourceSha=await shaText(a);
const A=inspectNativeProfile(a),hashes=JSON.parse(read('qualification-input-hashes.json'));
const call=async(kind,args)=>{const out=await run(kind,args);assert.equal(out.error,undefined,out.error);return out.receipt};
const confirmations=(r,ids)=>transferMappingCandidates(r).filter(x=>ids.includes(x.nodeA)).map(x=>({nodeA:x.nodeA,nodeB:x.nodeB,confirmed:true}));
const opts=(r,chosen,properties,members=[],direction='A_TO_B')=>({sourceSha:r.sourceSha,targetSha:r.targetSha,mappingReceipt:r,confirmedPairs:chosen,confirmedMembers:members,properties,direction,acknowledged:true,reviewAuthority:['DIAGNOSTIC_REVIEW_ONLY','DIAGNOSTIC_REVIEW_ONLY']});
test('Actual BM Target1 and Target2: source-bound name, size and raw owners; no pointer writes, reverse preview',async()=>{
 assert.equal(sourceSha,hashes['BM_CII_SOURCE.CII']);
 for(const [file,base,manual] of [['BM_CII_TARGET1.CII','20010','20205'],['BM_CII_TARGET2.CII','10010','10205']]){
  const b=read(file),targetSha=await shaText(b),B=inspectNativeProfile(b);assert.equal(targetSha,hashes[file]);
  const r=await call('compareA',{a,b,options:{translationOnly:true,anchors:[{source:'10',target:base,sourceSha,targetSha}],tolerance:1}});
  // Use only actual reciprocal A candidates, never numbering offsets as identity.
  const chosen=confirmations(r,['35','70','130','250']),member=transferMemberCandidates(A,B,chosen).find(x=>x.elementA===28);
  assert.ok(member);const confirmed=[{elementA:member.elementA,elementB:member.elementB,confirmed:true}],p=opts(r,chosen,['nodeName','nodeAttachments','diameter','wall_thickness','memberAttachments'],confirmed);
  const out=await call('transfer_preview',{a,b,options:p});assert.equal(out.counts.pairs,4);assert.equal(out.counts.members,1);assert.equal(out.counts.rows,11);assert.equal(out.write_authority,'NONE');assert.equal(out.output_text,undefined);assert.equal(out.post_sha256,undefined);assert.equal(await shaText(a),sourceSha);assert.equal(await shaText(b),targetSha);
  const name=out.rows.find(q=>q.property==='nodeName'&&q.source.node==='35');assert.equal(name.before.value,file.includes('TARGET1')?'PS-NEW1':'PS NEW1');assert.equal(name.proposed.value,'PS-OLD1');
  const od=out.rows.find(q=>q.property==='diameter'),wall=out.rows.find(q=>q.property==='wall_thickness');assert.equal(od.before.value,file.includes('TARGET1')?114.3:88.9);assert.equal(od.proposed.value,60.3);assert.equal(od.status,'WARNING_REVIEW_ONLY');assert.equal(wall.before.value,file.includes('TARGET1')?4.7752:5.4864);assert.equal(wall.proposed.value,3.9);
  assert.ok(out.rows.find(q=>q.property==='nodeAttachments'&&q.source.node==='70').proposed.owners.some(o=>o.family==='SIF&TEES'));assert.ok(out.rows.find(q=>q.property==='nodeAttachments'&&q.source.node==='130').proposed.owners.some(o=>o.family==='RESTRANT'));
  const {receiptSha256,...hashable}=out;assert.equal(receiptSha256,await shaText(JSON.stringify(hashable)));
  const reverse=await call('transfer_preview',{a,b,options:{...p,direction:'B_TO_A'}});const rev=reverse.rows.find(q=>q.property==='diameter');assert.equal(rev.before.value,60.3);assert.equal(rev.proposed.value,file.includes('TARGET1')?114.3:88.9);assert.equal(rev.source.side,'B');
  const c=await call('compareC',{a,b,options:{pairs:[{nodeA:'205',nodeB:manual,sourceSha,targetSha}]}});
  const hanger=await call('transfer_preview',{a,b,options:opts(c,confirmations(c,['205']),['nodeAttachments'])});
  const h=hanger.rows[0];assert.equal(h.status,'UNASSESSED');assert.ok(h.proposed.owners.some(x=>x.family==='HANGER'));assert.ok(!h.before.owners.some(x=>x.family==='HANGER'));
  console.log(JSON.stringify({file,pairs:out.counts.pairs,member:out.confirmedMembers[0].elementA,rows:out.counts.rows,od:[od.before.value,od.proposed.value],wall:[wall.before.value,wall.proposed.value],name:[name.before.value,name.proposed.value],hanger:'RAW_UNASSESSED',receiptSha256}));
 }
});
test('Explicit mapping, stale SHA, unsupported property, unconfirmed or reused member are fail-closed',async()=>{
 const b=read('BM_CII_TARGET1.CII'),targetSha=await shaText(b),r=await call('compareA',{a,b,options:{translationOnly:true,anchors:[{source:'10',target:'20010',sourceSha,targetSha}],tolerance:1}}),chosen=confirmations(r,['70','250']),member={elementA:28,elementB:28,confirmed:true},p=opts(r,chosen,['diameter'],[member]);
 for(const [override,pattern] of [[{acknowledged:false},/acknowledgement/],[{sourceSha:'bad'},/Stale/],[{mappingReceipt:{...r,targetSha:'bad'}},/source-bound/],[{confirmedPairs:[]},/selection/],[{confirmedPairs:[{...chosen[0],confirmed:false}]},/Unconfirmed/],[{confirmedPairs:[...chosen,chosen[0]]},/reused/],[{confirmedPairs:[{nodeA:'205',nodeB:'20205',confirmed:true}]},/Unconfirmed/],[{properties:['unknown']},/supported/],[{confirmedMembers:[{...member,confirmed:false}]},/Unconfirmed/],[{confirmedMembers:[{...member,elementB:29}]},/ambiguous/],[{confirmedMembers:[member,member]},/reused/]]){
  await assert.rejects(buildTransferPreview(a,b,{...p,...override}),pattern);
 }
});
test('Unmatched and parallel members never form inferred selected carriers',()=>{
 const make=(from,to,index)=>({from,to,index,delta:[10,0,0]}),p=[{nodeA:'1',nodeB:'11'},{nodeA:'2',nodeB:'22'}],A={elements:[make('1','2',0)]},B={elements:[make('11','22',1),make('11','22',2)]};
 assert.equal(transferMemberCandidates(A,B,p)[0].status,'AMBIGUOUS_MEMBER_HOLD');
 B.elements=[make('11','33',1),make('33','22',2)];assert.equal(transferMemberCandidates(A,B,p)[0].status,'NO_WHOLE_MEMBER_HOLD');
});
test('Original larger pair leaves unselected/unregistered nodes untouched; unique mapping selection is partial',async()=>{
 const aa=read('SOURCE 3.CII'),bb=read('TARGET 3-1.CII'),sourceSha=await shaText(aa),targetSha=await shaText(bb),r=await call('compareA',{a:aa,b:bb,options:{componentGroups:[{translationOnly:true,anchors:[{source:'20030',target:'7030',sourceSha,targetSha}]},{translationOnly:true,anchors:[{source:'5010',target:'7430',sourceSha,targetSha}]}]}});
 assert.equal(r.geometry.pairs.length,126);const p=confirmations(r,['20030','5010']);const out=await call('transfer_preview',{a:aa,b:bb,options:opts(r,p,['nodeName'])});assert.equal(out.counts.pairs,2);assert.equal(out.counts.rows,2);assert.equal(out.counts.members,0);assert.ok(out.rows.every(q=>q.status==='UNCHANGED'||q.status==='UNASSESSED'||q.status==='WARNING_REVIEW_ONLY'));assert.equal(out.write_authority,'NONE');assert.equal(await shaText(aa),sourceSha);assert.equal(await shaText(bb),targetSha);
});
test('Native pressure unit and zero/unset provenance prevent invented proposed values',async()=>{
 const b=read('BM_CII_TARGET1.CII'),targetSha=await shaText(b),r=await call('compareA',{a,b,options:{translationOnly:true,anchors:[{source:'10',target:'20010',sourceSha,targetSha}],tolerance:1}});
 const out=await call('transfer_preview',{a,b,options:opts(r,confirmations(r,['70','250']),['pressure1','pressure2','temperature4','insulationDensity'],[{elementA:28,elementB:28,confirmed:true}])});
 const find=k=>out.rows.find(q=>q.property===k);assert.equal(find('pressure1').proposed.value,200);assert.equal(find('pressure1').proposed.raw,2);assert.equal(find('pressure1').proposed.unit,'kPa');assert.equal(find('pressure1').status,'UNCHANGED');
 for(const id of ['pressure2','temperature4']){assert.equal(find(id).status,'UNASSESSED');assert.equal(find(id).proposed.value,null);assert.equal(find(id).proposed.status,'NATIVE_ZERO_UNSET');}
 assert.equal(find('insulationDensity').proposed.value,140);assert.equal(out.fromSha,sourceSha);assert.equal(out.toSha,targetSha);
});
