import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const root=path.resolve(process.argv[2]),ev=path.resolve(process.argv[3]),out=path.resolve(process.argv[4]),pr=Number(process.argv[5]);
const mod=x=>import(pathToFileURL(root+'/'+x).href),core=await mod('ports/uxml-review/core.mjs'),{toUxmlXml}=await mod('vendor/converters/converters/uxml-cii/uxml-writer.js'),{fromUxmlXml}=await mod('vendor/converters/vendor/from-uxml-xml.js');
let reply,seq=0;globalThis.self={postMessage:x=>reply=x};await mod('ports/uxml-review/worker.mjs');async function work(kind,args){reply=null;await self.onmessage({data:{kind,args,id:++seq}});return reply}
const read=()=>fromUxmlXml(fs.readFileSync(ev+'/split-A.uxml','utf8')),obj=(d,c,id)=>[...d.objects.values()].find(o=>o.collection===c&&o.id===id);
const term='1.'+'0'.repeat(128)+'1';
const cases=[
 ['lexical-numeric', '{"TEMPERATURE-1":{"sourceValue":'+term+'}}','HOLD'],
 ['exponent-numeric', '{"TEMPERATURE-1":{"sourceValue":0e999999}}','HOLD'],
 ['lexical-string', '{"TEMPERATURE-1":{"sourceValue":"'+term+'"}}','HOLD'],
 ['valid-unrelated', '{"TEMPERATURE-1":{"sourceValue":100}}','ALLOW'],
 ['wrong-ownership', '{"odMm":{"sourceValue":114.3}}','HOLD'],
];
fs.mkdirSync(out,{recursive:true});
for(const [name,marker,expect] of cases)for(const side of ['A','B'])for(const direction of ['A→B','B→A']){
 const a=read(),b=read();b.header={modelId:'INDEPENDENT-B'};const changed=(side==='A'?a:b);changed.components[0].rawAttributes={'CATALOGUE-FIELD-SOURCES':marker};
 const A=toUxmlXml(a),B=toUxmlXml(b),da=(await work('discover',[A])).result,db=(await work('discover',[B])).result;
 const p=['Astart','Aend','Athird'].map(id=>({source:obj(da,'Anchors',id).key,target:obj(db,'Anchors',id).key}));
 const res=await work('intervalReview',[da,db,p,p,.001,direction]),r=res.result?.rows.find(x=>x.source==='AL:S'),qualified=['ONE_MEMBER_REVIEW','SPLIT_COVERAGE_REVIEW'].includes(r?.status);
 const id=pr+'-section-'+name+'-'+side+'-'+direction.replace('→','to'),pass=expect==='HOLD'?!qualified:qualified;
 let direct=null,directPass=null;if(pr>=18){const ca=obj(da,'Components','AL'),cb=obj(db,'Components','AL'),rule=core.typeRule(da,db,ca.typeKey,cb.typeKey),pair=core.objectPair(da,db,rule,ca.key,cb.key),f=core.fieldRule(da,db,rule,'/derived/engineeringGeometry/odMm','/derived/engineeringGeometry/odMm');
  direct=(await work('preview',[da,db,[rule],[pair],[f],direction])).result;const s=direct.rows[0].status;directPass=expect==='HOLD'?s==='ENGINEERING_AUTHORITY_REVIEW':s==='ENGINEERING_EQUIVALENT_REVIEW';}
 console.log(JSON.stringify({pr,id,direction,expect,intervalStatus:r?.status,coveredMm:r?.coveredMm,pass,directStatus:direct?.rows[0].status,directPass,error:res.error}));
 for(const [k,v] of Object.entries({A,B,interval:res.result??res,...(direct?{direct}: {})}))fs.writeFileSync(out+'/'+id+'-'+k+(typeof v==='string'?'.uxml':'.json'),typeof v==='string'?v:JSON.stringify(v,null,2));
}
