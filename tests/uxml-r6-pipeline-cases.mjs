// Authored synthetic pipeline controls. No source-backed independent witnesses.
import {sampleUxml} from '../ports/uxml-review/sample.mjs';
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {fromUxmlXml} from '../vendor/converters/vendor/from-uxml-xml.js';
const support='/restraint/frictionCoefficient',process='/derived/engineeringAttributes/TEMPERATURE-1';
const c=(g,s,n)=>g.components.find(o=>o.id===s+'-C'+n);
const pipeline=(g,s,n=1)=>{
 const p={id:s+'-PL'+n,pipelineRef:s+'-LINE-'+n,lineKey:s+'-LINE-'+n,lineNo:s+'-LINE-'+n,rawAttributes:{}};
 (g.pipelines??=[]).push(p);return p;
};
const link=(o,p)=>{o.pipelineId=p.id;o.pipelineRef=p.pipelineRef};
const host=(g,s)=>{const p=pipeline(g,s);link(c(g,s,1),p);return p;};
const native=p=>{p.rawAttributes.nativeRecord={section:'ELEMENTS',record:1,revision:'SYNTHETIC'};};
const fresh=s=>{const g=fromUxmlXml(sampleUxml(s));g.units.temperature='C';g.components[0].derived.engineeringAttributes={'TEMPERATURE-1':s==='A'?100:120};return g;};
const cases=[
 ['pipeline-native',(g,s)=>native(host(g,s)),false],
 ['pipeline-source-ref',(g,s)=>{host(g,s).sourceRefs=['SYNTHETIC-UNRESOLVED']},false],
 ['pipeline-missing',(g,s)=>{const o=c(g,s,1);o.pipelineId=s+'-PL-ABSENT';o.pipelineRef=s+'-LINE-ABSENT'},false],
 ['pipeline-duplicate',(g,s)=>{const p=host(g,s);g.pipelines.push(structuredClone(p))},false],
 ['pipeline-compound',(g,s)=>{const p=host(g,s);native(p);p.sourceRefs=['SYNTHETIC-UNRESOLVED']},false],
 ['pipeline-clean',(g,s)=>host(g,s),true],
 ['pipeline-unrelated',(g,s)=>{const p=pipeline(g,s);link(c(g,s,4),p);native(p)},true],
 ['pipeline-ref-only',(g,s)=>{const p=host(g,s);delete c(g,s,1).pipelineId},true],
 ['pipeline-id-only',(g,s)=>{host(g,s);delete c(g,s,1).pipelineRef},true],
 ['pipeline-disagree',(g,s)=>{host(g,s);c(g,s,1).pipelineRef=pipeline(g,s,2).pipelineRef},false],
 ['pipeline-duplicate-ref',(g,s)=>{const p=host(g,s),q=pipeline(g,s,2);q.pipelineRef=p.pipelineRef},false],
 ['pipeline-raw-conflict',(g,s)=>{host(g,s);c(g,s,1).rawAttributes.pipelineId=pipeline(g,s,2).id},false],
 ['pipeline-normalized-conflict',(g,s)=>{host(g,s);c(g,s,1).normalized.pipelineRef=pipeline(g,s,2).pipelineRef},false],
 ['pipeline-derived-conflict',(g,s)=>{host(g,s);c(g,s,1).derived.pipelineId=pipeline(g,s,2).id},false],
 ['pipeline-typed',(g,s)=>{host(g,s);c(g,s,1).pipelineId={id:s+'-PL1'}},false],
 ['pipeline-record-typed',(g,s)=>{host(g,s).pipelineRef=null},false],
 ['pipeline-reverse-clean',(g,s)=>{host(g,s).componentIds=[s+'-C1']},true],
 ['pipeline-reverse-conflict',(g,s)=>{host(g,s).componentIds=[s+'-C4']},false],
 ['pipeline-reverse-only',(g,s)=>{pipeline(g,s).componentIds=[s+'-C1']},false],
 ['pipeline-reverse-arraylike',(g,s)=>{pipeline(g,s).componentIds={0:s+'-C1',length:1}},false],
 ['pipeline-segment-conflict',(g,s)=>{host(g,s);link(g.segments[0],pipeline(g,s,2))},false],
 ['pipeline-segment-matching',(g,s)=>{link(g.segments[0],host(g,s))},true],
 ['pipeline-raw-matching',(g,s)=>{const p=host(g,s);c(g,s,1).rawAttributes.pipelineRef=p.pipelineRef},true],
 ['pipeline-sibling-native',(g,s)=>{const p=host(g,s),o=c(g,s,4);link(o,p);o.rawAttributes.nativeRecord={section:'SYNTHETIC'}},true],
 ['pipeline-line-label-only',(g,s)=>{const p=pipeline(g,s);native(p);c(g,s,1).lineKey=p.lineKey;c(g,s,1).lineNo=p.lineNo},true],
];
export function pipelineCases(pr,selected=cases){
 const rows=[];for(const [id,mutate,allow,supportOnly] of selected)for(const side of ['A','B'])for(const direction of ['A→B','B→A']){
  const a=fresh('A'),b=fresh('B');mutate(side==='A'?a:b,side);
  for(const kind of pr===18&&!supportOnly?['support','process']:['support'])rows.push({id,side,direction,allow,kind,A:toUxmlXml(a),B:toUxmlXml(b)});
 }
 return rows;
}
export async function runPipelineCases(core,call,pr,selected=cases){
 const obj=(d,c,id)=>[...d.objects.values()].find(o=>o.collection===c&&o.id===id),approved=s=>['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW','AUTHORED_PROCESS_COPY_REVIEW'].includes(s);
 const output=[];
 for(const r of pipelineCases(pr,selected)){
  const a=(await call('discover',[r.A])).result,b=(await call('discover',[r.B])).result;
  const proc=r.kind==='process',collection=proc?'Components':'Supports',path=proc?process:support,fieldId=proc?'C1':'REST';
  const x=obj(a,collection,'A-'+fieldId),y=obj(b,collection,'B-'+fieldId),rule=core.typeRule(a,b,x.typeKey,y.typeKey),pair=core.objectPair(a,b,rule,x.key,y.key),field=core.fieldRule(a,b,rule,path,path);
  const args=[a,b,[rule],[pair],[field],r.direction],q=await call('preview',args),row=q.result?.rows[0];
  if(!row)throw Error(q.error??'No review row');
  const copy=await call('exportCopy',[...args,[row.id]]);
  const original=r.direction==='A→B'?r.B:r.A;
  let exact=false;
  if(copy.result){
   const read=fromUxmlXml(copy.result.text),before=fromUxmlXml(original),from=fromUxmlXml(r.direction==='A→B'?r.A:r.B),beforeId=(r.direction==='A→B'?'B-':'A-')+fieldId,fromId=(r.direction==='A→B'?'A-':'B-')+fieldId;
   const list=proc?'components':'supports',t=before[list].find(o=>o.id===beforeId),s=from[list].find(o=>o.id===fromId);
   if(proc)t.derived.engineeringAttributes['TEMPERATURE-1']=s.derived.engineeringAttributes['TEMPERATURE-1'];else t.restraint.frictionCoefficient=s.restraint.frictionCoefficient;
   delete read.header.uxmlTransferReview;
   exact=copy.result.original===original&&JSON.stringify(read)===JSON.stringify(before)&&copy.result.receipt.postSha===await core.sha(copy.result.text);
  }
  let mixed=false,other=false;
  if(!r.allow){
   // A different descriptive operation remains eligible but cannot make a
   // held engineering selection materialize as a partial output.
   const x2=obj(a,'Components','A-C4'),y2=obj(b,'Components','B-C4'),r2=core.typeRule(a,b,x2.typeKey,y2.typeKey),p2=core.objectPair(a,b,r2,x2.key,y2.key),f2=core.fieldRule(a,b,r2,'/name','/name');
   // C1/C4 may share an object type rule; reuse to avoid duplicate rules.
   const args2=[a,b,rule.id===r2.id?[rule]:[rule,r2],[pair,p2],[field,f2],r.direction],w=await call('preview',args2);
   if(w.error)throw Error(w.error);
   const held=w.result.rows.find(v=>v.id===row.id),valid=w.result.rows.find(v=>v.id!==row.id&&approved(v.status));
   const forced=await call('exportCopy',[...args2,[held.id,valid.id]]),one=await call('exportCopy',[...args2,[valid.id]]);
   mixed=!!forced.error&&!forced.result;
   other=!!one.result&&one.result.original===original&&one.result.text!==original;
  }
  output.push({id:r.id,side:r.side,direction:r.direction,kind:r.kind,expect:r.allow?'ALLOW':'HOLD',pass:r.allow?approved(row.status)&&exact:!approved(row.status)&&!!copy.error&&!copy.result&&mixed&&other,isolated:!r.allow&&!!copy.error&&!copy.result,mixed,other,exact,status:row.status,reason:row.reason});
 }
 return output;
}

// Each reverse membership declaration is a full independent assertion. These
// authored synthetic schema cases include valid redundant assertions, missing
// memberships, malformed paths, and related/unrelated controls.
export const r7OwnershipCases=[
 ['reverse-split',(g,s)=>{const p=host(g,s);link(c(g,s,4),p);p.componentIds=[s+'-C1'];p.rawAttributes.componentIds=[s+'-C4']},false],
 ['reverse-empty-conflict',(g,s)=>{const p=host(g,s);p.componentIds=[];p.rawAttributes.componentIds=[s+'-C1']},false],
 ['reverse-same-level-conflict',(g,s)=>{const p=host(g,s);link(c(g,s,4),p);p.componentIds=[s+'-C1'];p.components=[s+'-C4']},false],
 ['reverse-repeated-equivalent',(g,s)=>{const p=host(g,s);link(c(g,s,4),p);p.componentIds=[s+'-C1',s+'-C4'];p.rawAttributes.componentIds=[s+'-C4',s+'-C1'];p.normalized={components:[s+'-C1',s+'-C4']}},true],
 ['reverse-duplicate-within-list',(g,s)=>{const p=host(g,s);p.componentIds=[s+'-C1',s+'-C1']},false],
 ['reverse-incomplete-single',(g,s)=>{const p=host(g,s);link(c(g,s,4),p);p.componentIds=[s+'-C1']},false],
 ['reverse-unresolved-member',(g,s)=>{const p=host(g,s);p.componentIds=[s+'-C1',s+'-ABSENT']},false],
 ['reverse-typed-raw-only',(g,s)=>{const p=host(g,s);p.rawAttributes.componentIds=[s+'-C1']},true],
 ['reverse-invalid-nested',(g,s)=>{const p=host(g,s);p.componentIds=[s+'-C1'];p.normalized={nested:{components:[s+'-C1']}}},false],
 ['reverse-array-container',(g,s)=>{const p=host(g,s);p.componentIds=[s+'-C1'];p.derived=[{componentIds:[s+'-C1']}]},false],
 ['pipeline-reference-array',(g,s)=>{const p=pipeline(g,s);c(g,s,1).pipelineRef=p.pipelineRef;p.rawAttributes=[{pipelineRef:p.pipelineRef}];delete p.pipelineRef},false],
 ['pipeline-reference-map',(g,s)=>{const p=pipeline(g,s);c(g,s,1).pipelineRef=p.pipelineRef;p.rawAttributes={pipelineRef:p.pipelineRef};delete p.pipelineRef},true],
 ['component-raw-array',(g,s)=>{const p=host(g,s);c(g,s,1).rawAttributes=[{pipelineId:p.id}]},false],
 ['component-normalized-array',(g,s)=>{const p=host(g,s);c(g,s,1).normalized=[{pipelineRef:p.pipelineRef}]},false],
 ['component-derived-array',(g,s)=>{const p=host(g,s);c(g,s,1).derived=[{pipelineId:p.id}]},false,true],
 ['component-nested-claim',(g,s)=>{const p=host(g,s);c(g,s,1).normalized.nested={pipelineId:p.id}},false],
 ['segment-array-claim',(g,s)=>{const p=host(g,s);g.segments[0].rawAttributes=[{pipelineId:p.id}]},false],
 ['segment-map-claim',(g,s)=>{const p=host(g,s);g.segments[0].rawAttributes={pipelineId:p.id}},true],
 ['port-array-claim',(g,s)=>{const p=host(g,s);const o={id:s+'-P1',componentId:s+'-C1',anchorId:s+'-N1',connectsTo:'ENDPOINT',rawAttributes:[{pipelineId:p.id}]};g.ports.push(o);c(g,s,1).portIds=[o.id]},false],
 ['anchor-array-claim',(g,s)=>{const p=host(g,s);let o=g.anchors.find(o=>o.componentId===s+'-C1');o.rawAttributes=[{pipelineRef:p.pipelineRef}]},false],
 ['support-array-claim',(g,s)=>{const p=host(g,s),sup=g.supports[0];link(g.components.find(x=>x.id===sup.componentId),p);sup.rawAttributes=[{pipelineRef:p.pipelineRef}]},false,true],
 ['support-map-claim',(g,s)=>{const p=host(g,s),sup=g.supports[0];link(g.components.find(x=>x.id===sup.componentId),p);sup.rawAttributes={pipelineRef:p.pipelineRef}},true,true],
 ['unrelated-invalid-pipeline',(g,s)=>{const p=pipeline(g,s);link(c(g,s,4),p);p.normalized=[{pipelineId:p.id}]},true],
 ['reverse-unresolved-unlisted-claim',(g,s)=>{const p=host(g,s);p.componentIds=[s+'-C1'];c(g,s,4).rawAttributes=[{pipelineId:p.id}]},false],
 ['no-reverse-unresolved-sibling',(g,s)=>{const p=host(g,s);c(g,s,4).rawAttributes=[{pipelineId:p.id}]},true],
 ['separate-incomplete-reverse',(g,s)=>{host(g,s);const q=pipeline(g,s,2);link(c(g,s,4),q);q.componentIds=[]},true],
 ['compound-split-malformed',(g,s)=>{const p=host(g,s);link(c(g,s,4),p);p.componentIds=[s+'-C1'];p.rawAttributes.componentIds=[s+'-C4'];c(g,s,1).rawAttributes=[{pipelineId:p.id}]},false],
];

// R18: diagnostic-only attribution of exact known values inside a malformed
// recognized relationship. No type coercion, no diagnostic-only resolution.
// Exercise full reverse assertions, absent reverse, disjoint pipeline, unknown
// tokens, and unrecognized metadata at each legitimate declaration location.
export const r8DiagnosticCases=[];
const r8shape=(shape,v)=>shape==='array'?[v]:shape==='map'?{claim:v}:shape==='nested'?{claims:[{candidate:v}]}:[0,{candidate:v},null];
for(const lane of ['root','rawAttributes','normalized','derived'])for(const relation of ['pipelineId','pipelineRef'])for(const shape of ['array','map','nested','mixed'])for(const scenario of ['complete','no-reverse','disjoint','unknown','unrecognized']){
 r8DiagnosticCases.push([lane+'-'+relation+'-'+shape+'-'+scenario,(g,s)=>{
  const p=host(g,s),o=c(g,s,4);
  if(scenario!=='no-reverse')p.componentIds=[s+'-C1'];
  const q=scenario==='disjoint'?pipeline(g,s,2):p;if(scenario==='disjoint')q.componentIds=[];
  const v=scenario==='unknown'?s+'-NONEXISTENT':relation==='pipelineId'?q.id:q.pipelineRef;
  const dest=lane==='root'?o:(o[lane]??={});dest[scenario==='unrecognized'?'unrelatedProperty':relation]=r8shape(shape,v);
 },scenario!=='complete']);
}
