import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
const dir=path.resolve(process.argv[2]), ev=path.resolve(process.argv[3]), outdir=path.resolve(process.argv[4]), pr=Number(process.argv[5]);
const mod=x=>import(pathToFileURL(dir+'/'+x).href);
const core=await mod('ports/uxml-review/core.mjs'),{toUxmlXml}=await mod('vendor/converters/converters/uxml-cii/uxml-writer.js'),{fromUxmlXml}=await mod('vendor/converters/vendor/from-uxml-xml.js');
let result;globalThis.self={postMessage:m=>{result=m}};await mod('ports/uxml-review/worker.mjs');let serial=0;
const work=async(kind,args)=>{result=null;await self.onmessage({data:{id:++serial,kind,args}});return result;};
const sample=side=>fromUxmlXml(fs.readFileSync(ev+'/sample-'+side+'.uxml','utf8'));
const split=side=>fromUxmlXml(fs.readFileSync(ev+'/split-'+side+'.uxml','utf8'));
const emit=x=>console.log(JSON.stringify(x));
const write=(id,files)=>{fs.mkdirSync(outdir,{recursive:true});for(const [k,v] of Object.entries(files))fs.writeFileSync(path.join(outdir,id+'-'+k+'.'+(typeof v==='string'?'uxml':'json')),typeof v==='string'?v:JSON.stringify(v,null,2))};
const discover=async text=>{const res=await work('discover',[text]);if(res.error)throw Error(res.error);return res.result};
const obj=(d,kind,id)=>[...d.objects.values()].find(o=>o.collection===kind&&(id===null||o.id===id));
const metadataPath='/name',lawPath='/restraint/frictionCoefficient',processPath='/derived/engineeringAttributes/TEMPERATURE-1';
async function trial(id,A,B,collection,aId,bId,field,expect='HOLD',direction='A→B'){
 const aText=typeof A==='string'?A:toUxmlXml(A),bText=typeof B==='string'?B:toUxmlXml(B);
 let a,b;try{[a,b]=[await discover(aText),await discover(bText)]}catch(e){emit({id,pr,direction,expect,status:'INTAKE_DENIED',error:e.message,pass:expect==='HOLD'});return;}
 let x=obj(a,collection,aId),y=obj(b,collection,bId);
 if(!x||!y){emit({id,pr,direction,expect,status:'NO_OBJECT',pass:expect==='HOLD'});return;}
 try{
 const r=core.typeRule(a,b,x.typeKey,y.typeKey),p=core.objectPair(a,b,r,x.key,y.key),f=core.fieldRule(a,b,r,field,field),l=await work('preview',[a,b,[r],[p],[f],direction]);
 if(l.error){emit({id,pr,direction,expect,error:l.error,pass:expect==='HOLD'});return;}
 const row=l.result.rows[0],copy=await work('exportCopy',[a,b,[r],[p],[f],direction,[row.id]]);
 const produced=!!copy.result&&copy.result.text!==copy.result.original,approved=['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW','AUTHORED_PROCESS_COPY_REVIEW'].includes(row.status),pass=expect==='HOLD'?(!approved&&!produced):(approved&&produced&&copy.result.original===(direction==='A→B'?bText:aText));
 const record={id,pr,direction,expect,status:row.status,reason:row.reason,approved,produced,originalExact:copy.result?.original===(direction==='A→B'?bText:aText),postSha:copy.result?.receipt.postSha,sourceSha:a.sha,targetSha:b.sha,error:copy.error,pass};
 emit(record);if(!pass||id==='positive-name'||id==='positive-support'||id==='positive-process')write(pr+'-'+id+'-'+direction.replace('→','to'),{A:aText,B:bText,ledger:l.result,...(copy.result?{post:copy.result.text,undo:copy.result.original,receipt:copy.result.receipt}:{denial:copy})});
 }catch(e){emit({id,pr,direction,expect,error:e.message,pass:expect==='HOLD'});}
}
const both=async(id,change,collection,aId,bId,field)=>{for(const side of ['A','B']){let a=sample('A'),b=sample('B');change(side==='A'?a:b,side);for(const d of ['A→B','B→A'])await trial(id+'-'+side,a,b,collection,aId,bId,field,'HOLD',d)}};
await trial('positive-name',sample('A'),sample('B'),'Components','A-C1','B-C1',metadataPath,'ALLOW');
await trial('positive-support',sample('A'),sample('B'),'Supports','A-REST','B-REST',lawPath,'ALLOW');
await both('duplicate-component-id',(g)=>g.components.push({...g.components[0]}),'Components','A-C1','B-C1',metadataPath);
await both('classification-conflict',g=>g.components[0].normalized.type='ELBOW','Components','A-C1','B-C1',metadataPath);
// Missing ID in canonical component: use first pipe in collection selected by serial rather than missing value.
for(const side of ['A','B']){let a=sample('A'),b=sample('B');delete (side==='A'?a:b).components[0].id;await trial('missing-component-id-'+side,a,b,'Components',side==='A'?null:'A-C1',side==='B'?null:'B-C1',metadataPath);}
await both('duplicate-support-id-separated',(g,side)=>{
 const s=structuredClone(g.supports[0]),c=structuredClone(g.components.at(-1)),p=structuredClone(g.anchors.at(-1));p.id=side+'-NR2';p.componentId=side+'-C-REST2';p.point.x+=250;c.id=p.componentId;c.anchorIds=[p.id];s.componentId=c.id;s.supportAnchorId=p.id;s.hostCandidates[0].stationMm+=250;g.components.push(c);g.anchors.push(p);g.supports.push(s);
},'Supports','A-REST','B-REST',lawPath);
await both('missing-support-id',g=>{g.supports[0].id=null;g.components.at(-1).supportId=null},'Supports',null,null,lawPath);
// Malformed native XML attribute with a literal ampersand on untouched second component.
const badTarget=toUxmlXml(sample('B')).replace('Target route item 2','Target & route item 2');
assert.ok(badTarget.includes('Target & route item 2'));
await trial('invalid-xml-untouched-target',sample('A'),badTarget,'Components','A-C1','B-C1',metadataPath);
for(const [id,raw] of [['bad-entity','<UXML><X data="{&quot;name&quot;:&quot;&bad;&quot;}"/></UXML>'],['bare-amp','<UXML><X data="{&quot;name&quot;:&quot;A & B&quot;}"/></UXML>'],['raw-less-than','<UXML><X data="{&quot;name&quot;:&quot;A < B&quot;}"/></UXML>'],['duplicate-json','<UXML><X data="{&quot;a&quot;:1,&quot;a&quot;:2}"/></UXML>'],['underflow','<UXML><X data="{&quot;a&quot;:1e-400}"/></UXML>']]){
 const r=await work('discover',[raw]);emit({id,pr,expect:'HOLD',accepted:!!r.result,error:r.error,pass:!r.result});
}
if(pr>=17){
 async function interval(id,change,expect='HOLD'){
  let x=split('A'),y=split('B');change?.(x,y);
  const aText=toUxmlXml(x),bText=toUxmlXml(y),a=await discover(aText),b=await discover(bText);
  const pairs=['start','end','third'].map(n=>({source:obj(a,'Anchors','A'+n).key,target:obj(b,'Anchors','B'+n).key}));
  const res=await work('intervalReview',[a,b,pairs,pairs,.001,'A→B']);
  const row=res.result?.rows[0],qualified=row?.status==='SPLIT_COVERAGE_REVIEW'&&row?.covers.length===2&&Math.abs(row.coveredMm-1000)<1e-6;
  const pass=expect==='HOLD'?!qualified:qualified&&res.result.authority==='READ_ONLY_NO_TRANSFER';
  emit({id,pr,expect,status:row?.status,covers:row?.covers,authority:res.result?.authority,error:res.error,pass});
  if(!pass||expect==='ALLOW')write(pr+'-'+id,{A:aText,B:bText,receipt:res.result??res});
 }
 await interval('positive-interval',null,'ALLOW');
 await interval('disconnected',(_a,b)=>{b.ports[1].connectsTo='ENDPOINT';b.ports[2].connectsTo='ENDPOINT'});
 await interval('duplicate-source-segment-identity',(a)=>{const s=structuredClone(a.segments[0]);s.componentId='Aother';s.startAnchorId='AX1';s.endAnchorId='AX2';a.segments.push(s);a.components.push({id:'Aother',type:'PIPE',anchorIds:['AX1','AX2'],segmentIds:[s.id],derived:{engineeringGeometry:{odMm:114.3,wallThicknessMm:6.02}}});a.anchors.push({id:'AX1',componentId:'Aother',point:{x:0,y:1000,z:0}},{id:'AX2',componentId:'Aother',point:{x:1000,y:1000,z:0}})});
 await interval('off-axis-connected-branch',(_a,b)=>{const c=b.components[0],s=b.segments[0],a=b.anchors.find(o=>o.id===s.endAnchorId);const branch={id:'branch-end',componentId:c.id,point:{x:a.point.x,y:a.point.y+350,z:a.point.z}};b.anchors.push(branch);c.anchorIds.push(branch.id);c.segmentIds.push('branch');b.segments.push({id:'branch',componentId:c.id,type:'PIPE_AXIS',startAnchorId:a.id,endAnchorId:branch.id})});
 await interval('contradictory-derived-section',(_a,b)=>{b.components[1].normalized={type:'PIPE',odMm:200};b.components[1].rawAttributes={odMm:200}});
 await interval('duplicate-port-identity',(_a,b)=>{b.ports.push({...b.ports[1],connectsTo:'ENDPOINT'})});
}
if(pr>=18){
 await trial('positive-process',sample('A'),sample('B'),'Components','A-C1','B-C1',processPath,'ALLOW');
 await both('abs-below-zero',(g)=>g.components[0].derived.engineeringAttributes['TEMPERATURE-1']=-273.151,'Components','A-C1','B-C1',processPath);
 await both('source-ref-unresolved',(g)=>g.components[0].sourceRefs=[{sourceId:'UNAVAILABLE_NATIVE_CII',recordId:'E11'}],'Components','A-C1','B-C1',processPath);
 await both('embedded-catalogue-falsey',(g)=>g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']=JSON.stringify({'TEMPERATURE-1':0}),'Components','A-C1','B-C1',processPath);
 await both('conflicting-lane',(g)=>g.components[0].normalized['TEMPERATURE-1']=500,'Components','A-C1','B-C1',processPath);
 // Missing declared ID targets only the first object;
 for(const side of ['A','B']){let a=sample('A'),b=sample('B');delete (side==='A'?a:b).components[0].id;await trial('process-missing-component-id-'+side,a,b,'Components',side==='A'?null:'A-C1',side==='B'?null:'B-C1',processPath);}
}
