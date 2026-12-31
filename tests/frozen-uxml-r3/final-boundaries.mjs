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
// New cases frozen under final-extension-criteria.md. Every forced copy uses actual worker.
const lawCases=[
 ['root-mixed-text',g=>toUxmlXml(g).replace(/(<UXML\b[^>]*>)/,'$1\nUNQUALIFIED NATIVE CUSTODY TEXT\n')],
 ['root-native-source-attribute',g=>toUxmlXml(g).replace('<UXML ','<UXML sourceFormat="CAESAR II native CII" ')],
 ['foreign-adapter',g=>toUxmlXml(g).replace('<Adapter data=','<Adapter xmlns="urn:foreign" data=')],
 ['duplicate-foreign-adapter',g=>toUxmlXml(g).replace('</UXML>','<f:Adapter xmlns:f="urn:foreign" data="{&quot;sourceFormat&quot;:&quot;CII&quot;}"/>\n</UXML>')],
 ['foreign-component-item',g=>toUxmlXml(g).replace(/(<Components>\s*)<Item data=/,'$1<Item xmlns="urn:foreign" data=')],
 ['prefixed-header',g=>toUxmlXml(g).replace('<Header data=','<f:Header xmlns:f="urn:foreign" data=')],
 ['segment-cnode',g=>{g.segments[0].cnode='REMOTE-NATIVE-NODE'}],
 ['segment-additional-restraints',g=>{g.segments[0].additionalRestraints=[{type:14,cnode:'REMOTE'}]}],
 ['port-noncoincident', (g,side)=>{const c=g.components[0],d=g.components[2];c.portIds=[side+'-P1'];d.portIds=[side+'-P2'];g.ports.push({id:side+'-P1',componentId:c.id,anchorId:side+'-N1',connectsTo:side+'-P2'},{id:side+'-P2',componentId:d.id,anchorId:side+'-N4',connectsTo:side+'-P1'});}],
 ['space-separated-native-reference',g=>{g.segments[0]['source refs']=[{source:'native CII',record:18}]}],
];
for(const [id,mutate] of lawCases)await both(id,mutate,'Supports','A-REST','B-REST',law);
await both('unused-root-namespace-control',g=>toUxmlXml(g).replace('<UXML ','<UXML xmlns:unused="urn:harmless" '),'Supports','A-REST','B-REST',law,'ALLOW');
if(pr>=18){
  for(const [id,mutate] of lawCases.filter(([id])=>['root-mixed-text','root-native-source-attribute','port-noncoincident','space-separated-native-reference'].includes(id)))await both('process-'+id,mutate,'Components','A-C1','B-C1',proc);
  // Marks a genuinely unrelated field but violates the shared catalogue's 128-digit
  // sourceValue lexical boundary. Preserve the exact string as embedded JSON.
  const huge='1.'+'0'.repeat(128)+'1';
  const catCases=[
   ['catalogue-number-lexical-bound',g=>{g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']='{"wallThicknessMm":{"sourceValue":'+huge+'}}'}],
   ['catalogue-string-lexical-bound',g=>{g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']='{"wallThicknessMm":{"sourceValue":"'+huge+'"}}'}],
   ['catalogue-number-exponent-bound',g=>{g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']='{"wallThicknessMm":{"sourceValue":0e999999}}'}],
   ['catalogue-duplicate-embedded-key',g=>{g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']='{"wallThicknessMm":{"sourceValue":1,"sourceValue":2}}'}],
   ['catalogue-multiple-marker',g=>{g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']={wallThicknessMm:{sourceValue:1}};g.components[0].rawAttributes['catalogue_field_sources']={odMm:{sourceValue:2}}}],
   ['catalogue-null-marker',g=>{g.components[0].rawAttributes['CATALOGUE-FIELD-SOURCES']=null}],
   ['catalogue-unrelated-valid-control',g=>{g.components[0].rawAttributes[' catalogue_field sources ']={wallThicknessMm:{sourceValue:6.02}}}],
  ];
  for(const [id,m] of catCases)await both(id,m,'Components','A-C1','B-C1',proc,id.endsWith('control')?'ALLOW':'HOLD');
}
