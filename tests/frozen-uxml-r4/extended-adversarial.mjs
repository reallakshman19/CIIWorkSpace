import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const root=path.resolve(process.argv[2]),ev=path.resolve(process.argv[3]),out=path.resolve(process.argv[4]),pr=Number(process.argv[5]);
const mod=x=>import(pathToFileURL(root+'/'+x).href);
const core=await mod('ports/uxml-review/core.mjs'),{toUxmlXml}=await mod('vendor/converters/converters/uxml-cii/uxml-writer.js'),{fromUxmlXml}=await mod('vendor/converters/vendor/from-uxml-xml.js');
let reply,seq=0;globalThis.self={postMessage:x=>reply=x};await mod('ports/uxml-review/worker.mjs');
async function work(kind,args){reply=null;await self.onmessage({data:{kind,args,id:++seq}});return reply}
const read=(kind,side)=>fs.readFileSync(ev+'/'+kind+'-'+side+'.uxml','utf8'),sample=s=>fromUxmlXml(read('sample',s)),split=s=>fromUxmlXml(read('split',s)),xstr=g=>typeof g==='string'?g:toUxmlXml(g);
const log=x=>console.log(JSON.stringify(x));function save(id,v){fs.mkdirSync(out,{recursive:true});for(const [k,x] of Object.entries(v))fs.writeFileSync(out+'/'+id+'-'+k+(typeof x==='string'?'.uxml':'.json'),typeof x==='string'?x:JSON.stringify(x,null,2))}
async function doc(t){const r=await work('discover',[t]);if(r.error)throw Error(r.error);return r.result}
const obj=(d,c,id)=>[...d.objects.values()].find(o=>o.collection===c&&(id===null||o.id===id));
async function trial(id,A,B,collection,aId,bId,field,expect='HOLD',direction='A→B'){
 const aText=xstr(A),bText=xstr(B);let a,b;
 try{[a,b]=[await doc(aText),await doc(bText)]}catch(e){log({pr,id,direction,expect,pass:expect==='HOLD',result:'INTAKE_DENIED',error:e.message});return}
 const x=obj(a,collection,aId),y=obj(b,collection,bId);if(!x||!y){log({pr,id,direction,expect,pass:expect==='HOLD',result:'NO_OBJECT'});return}
 try{
 const rule=core.typeRule(a,b,x.typeKey,y.typeKey),pair=core.objectPair(a,b,rule,x.key,y.key),f=core.fieldRule(a,b,rule,field,field),p=await work('preview',[a,b,[rule],[pair],[f],direction]);
 if(p.error)throw Error(p.error);
 const row=p.result.rows[0],c=await work('exportCopy',[a,b,[rule],[pair],[f],direction,[row.id]]),produced=!!c.result&&c.result.text!==c.result.original,approved=['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW','AUTHORED_PROCESS_COPY_REVIEW'].includes(row.status), pass=expect==='HOLD'?(!approved&&!produced):(approved&&produced&&c.result.original===(direction==='A→B'?bText:aText));
 log({pr,id,direction,expect,status:row.status,reason:row.reason,approved,produced,pass,postSha:c.result?.receipt.postSha,exactUndo:c.result?.original===(direction==='A→B'?bText:aText),error:c.error});
 if(!pass||expect==='ALLOW')save(pr+'-'+id+'-'+direction.replace('→','to'),{A:aText,B:bText,ledger:p.result,...(c.result?{post:c.result.text,undo:c.result.original,receipt:c.result.receipt}:{denied:c})});
 }catch(e){log({pr,id,direction,expect,pass:expect==='HOLD',error:e.message})}
}
const both=async(id,mutate,collection,aId,bId,field,expect='HOLD')=>{for(const side of ['A','B'])for(const dir of ['A→B','B→A']){let a=sample('A'),b=sample('B');const changed=mutate(side==='A'?a:b,side);if(typeof changed==='string'){if(side==='A')a=changed;else b=changed;}await trial(id+'-'+side,a,b,collection,aId,bId,field,expect,dir)}};
const n='/name',law='/restraint/frictionCoefficient',proc='/derived/engineeringAttributes/TEMPERATURE-1';
for(const [id,xml,expect] of [
 ['illegal-numeric-char','<UXML><X data="&#0;"/></UXML>','HOLD'],
 ['illegal-surrogate','<UXML><X data="&#xD800;"/></UXML>','HOLD'],
 ['duplicate-expanded-attrs','<UXML xmlns:a="urn:x" xmlns:b="urn:x" a:x="1" b:x="2"/>','HOLD'],
 ['unbound-prefix','<UXML><a:X/></UXML>','HOLD'],
 ['mismatch-close','<UXML><X></Y></UXML>','HOLD'],
 ['bad-comment','<UXML><!-- a--b --></UXML>','HOLD'],
 ['invalid-text','<UXML>bad]]></UXML>','HOLD'],
 ['wrong-encoding','<?xml version="1.0" encoding="UTF-16"?><UXML/>','HOLD'],
 ['entity-control-ok','<UXML><X data="{&quot;name&quot;:&quot;&#x41;&amp;B&quot;}"/></UXML>','ALLOW'],
 ['valid-bom-crlf','\uFEFF<?xml version="1.0" encoding="UTF-8"?>\r\n<UXML>\r\n<X data="{&quot;a&quot;:1}"/>\r\n</UXML>','ALLOW']
]){const r=await work('discover',[xml]),accepted=!!r.result;log({pr,id,expect,accepted,pass:expect==='HOLD'?!accepted:accepted,error:r.error})}
for(const [id,value] of [['numeric-id',123],['whitespace-id',' A-C1 '],['null-id',null],['blank-id','']]){
 let a=sample('A'),b=sample('B');a.components[0].id=value;await trial(id,a,b,'Components',null,'B-C1',n);
}
// Qualified names are valid XML but must not confer canonical UXML unit/header authority.
const namespaced=(g,tag)=>toUxmlXml(g).replace('<'+tag+' data=','<'+tag+' xmlns="urn:foreign-authority" data=');
await both('foreign-units-law',g=>namespaced(g,'Units'),'Supports','A-REST','B-REST',law);
await both('foreign-header-law',g=>namespaced(g,'Header'),'Supports','A-REST','B-REST',law);
// Actual JSON fields are selected only by canonical IDs; unlisted graph record claims same owner with source provenance.
const sourceRef={sourceId:'cii-native-index',record:99,section:'ELEMENTS',revision:'ORPHAN'};
function incoming(g,side){
 const s=structuredClone(g.segments[0]);s.id=side+'-S-UNLISTED';s.sourceRefs=[sourceRef];g.segments.push(s);
}
await both('unlisted-native-segment-law',incoming,'Supports','A-REST','B-REST',law);
await both('listed-native-segment-law',g=>g.segments[0].sourceRefs=[sourceRef],'Supports','A-REST','B-REST',law);
if(pr>=17){
 async function interval(id,change,expect='HOLD',direction='A→B'){
  const g=split('A'),h=split('B');change?.(g,h);const aText=xstr(g),bText=xstr(h),a=await doc(aText),b=await doc(bText);
  const pairs=['start','end','third'].map(k=>({source:obj(a,'Anchors','A'+k).key,target:obj(b,'Anchors','B'+k).key}));
  const res=await work('intervalReview',[a,b,pairs,pairs,.001,direction]),rows=res.result?.rows??[];
  const qualified=rows.some(r=>r.status==='SPLIT_COVERAGE_REVIEW'||r.status==='ONE_MEMBER_REVIEW');
  const pass=expect==='HOLD'?!qualified:qualified&&res.result.authority==='READ_ONLY_NO_TRANSFER';
  log({pr,id,direction,expect,pass,rows:rows.map(r=>({source:r.source,status:r.status,coveredMm:r.coveredMm})),error:res.error});
  if(!pass||expect==='ALLOW')save(pr+'-'+id,{A:aText,B:bText,receipt:res.result??res})
 }
 function branch(g,side,at){
  const c=g.components[0],s=g.segments[0],a=g.anchors.find(o=>o.id===(at==='start'?s.startAnchorId:s.endAnchorId)),end=side+'-BRANCH';
  g.anchors.push({id:end,componentId:c.id,point:{x:a.point.x,y:a.point.y+250,z:a.point.z}});
  c.anchorIds.push(end);c.segmentIds.push(end);g.segments.push({id:end,componentId:c.id,type:'PIPE_AXIS',startAnchorId:a.id,endAnchorId:end});
 }
 await interval('source-end-branch',(a)=>branch(a,'A','end'));
 await interval('target-start-branch',(_a,b)=>branch(b,'B','start'));
 await interval('target-split-reverse-unmapped-midpoint',null,'HOLD','B→A'); // reverse one-to-many requires explicit intermediate anchor; may not qualify without it.
 await interval('invalid-section-wall',(_a,b)=>b.components[1].derived.engineeringGeometry.wallThicknessMm=60);
 await interval('section-unit-conflict',(_a,b)=>{b.units.length='IN'});
 await interval('section-catalogue-alias',(_a,b)=>b.components[1].rawAttributes={'catalogue_field_sources':JSON.stringify({odMm:0})});
}
if(pr>=18){
 await both('foreign-units-process',g=>namespaced(g,'Units'),'Components','A-C1','B-C1',proc);
 await both('foreign-header-process',g=>namespaced(g,'Header'),'Components','A-C1','B-C1',proc);
 await both('unlisted-native-segment-process',incoming,'Components','A-C1','B-C1',proc);
 await both('listed-native-segment-process',g=>g.segments[0].sourceRefs=[sourceRef],'Components','A-C1','B-C1',proc);
 for(const [id,v] of [['duplicate-catalogue','{"TEMPERATURE-1":{"sourceValue":100},"TEMPERATURE-1":{"sourceValue":80}}'],['false-catalogue',false],['null-catalogue',null],['alias-duplicate-catalogue','{"TEMPERATURE-1":{"sourceValue":100},"temperature_1":{"sourceValue":100}}']]){
  await both(id,g=>g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']=v,'Components','A-C1','B-C1',proc)
 }
}
