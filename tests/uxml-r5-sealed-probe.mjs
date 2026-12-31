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
 const aText=xstr(A),bText=xstr(B);let a,b;save(pr+'-'+id+'-'+direction.replace('→','to'),{A:aText,B:bText});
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


const law='/restraint/frictionCoefficient',proc='/derived/engineeringAttributes/TEMPERATURE-1';
const anchor=(g,s,id)=>g.anchors.find(a=>a.id===s+'-'+id);
const support=g=>g.supports[0];
const cases=[
 ['dual-coordinate-support-conflict',(g,s)=>{const a=anchor(g,s,'NR');a.position={...a.point,x:a.point.x+1}}],
 ['dual-coordinate-host-conflict',(g,s)=>{const a=anchor(g,s,'N2');a.position={...a.point,y:a.point.y+1}}],
 ['additional-restraints-map',g=>{support(g).restraints={secondary:{kind:'ANCHOR',frame:'GLOBAL',direction:'X',unilateral:false,stiffness:1000}}}],
 ['host-array-impostor',g=>{const x=support(g);x.hostCandidates={'0':x.hostCandidates[0],length:1}}],
 ['position-only-control',(g,s)=>{const a=anchor(g,s,'NR');a.position=a.point;delete a.point},'ALLOW'],
 ['diagonal-control',(g,s)=>{let a=anchor(g,s,'N1'),b=anchor(g,s,'N2'),p=anchor(g,s,'NR');b.point={x:a.point.x-600,y:a.point.y+800,z:a.point.z};p.point={x:a.point.x-300,y:a.point.y+400,z:a.point.z}},'ALLOW'],
 ['root-entity-space-control',g=>toUxmlXml(g).replace('<Sources>','<Sources>&#x20;'),'ALLOW'],
 ['inventory-entity-nbsp',g=>toUxmlXml(g).replace('<Sources>','<Sources>&#xA0;')],
 ['inventory-cdata-emspace',g=>toUxmlXml(g).replace('<Mappings>','<Mappings><![CDATA[\u2003]]>')],
];
for(const [id,m,expect] of cases)await both(id,m,'Supports','A-REST','B-REST',law,expect??'HOLD');
if(pr>=18){
 for(const [name,m] of [['catalogue-null-map',g=>{g.components[0].rawAttributes=null}],['catalogue-false-map',g=>{g.components[0].rawAttributes=false}],['catalogue-number-map',g=>{g.components[0].rawAttributes=42}]])await both(name,m,'Components','A-C1','B-C1',proc);
 await both('header-axes-format-native',g=>{g.header.axes.source.format='Synthetic native CII'},'Components','A-C1','B-C1',proc);
}
