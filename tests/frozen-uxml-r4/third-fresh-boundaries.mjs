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
function token(g,id,key,value){let hits=0;const text=toUxmlXml(g).split('\n').map(l=>l.includes('&quot;id&quot;:&quot;'+id+'&quot;')?l.replace(new RegExp('(&quot;'+key+'&quot;:)([-0-9.eE+]+)'),(_,p,v)=>{hits++;return p+value}):l).join('\n');if(hits!==1)throw Error('Bad token patch '+id+' '+key+' '+hits);return text}
const station=(g,side,delta)=>{const p=g.anchors.find(a=>a.id===side+'-NR').point;return token(g,side+'-NR','x',String(p.x)+delta)};
const translated=(g,side,offset)=>{for(const a of g.anchors)a.point.x+=9007199254740992;const x=g.anchors.find(a=>a.id===side+'-NR').point.x;return token(g,side+'-NR','x',String(BigInt(x)+BigInt(offset)))};
const lawCases=[
 ['inventory-sources-nbsp',g=>toUxmlXml(g).replace('<Sources>','<Sources>\u00a0')],
 ['inventory-mappings-emspace',g=>toUxmlXml(g).replace('<Mappings>','<Mappings>\u2003')],
 ['inventory-components-nbsp',g=>toUxmlXml(g).replace('<Components>','<Components>\u00a0')],
 ['metadata-structured-source',g=>{g.segments[0].source={format:'CAESAR II native CII',record:7}}],
 ['metadata-structured-provenance',g=>{g.segments[0].provenance={format:'CAESAR II native CII',record:7}}],
 ['header-coupling', (g,side)=>{g.header.additionalRestraints=[{supportAnchorId:side+'-NR',cnode:'REMOTE',type:14}]}],
 ['adapter-coupling', (g,side)=>{g.adapter.cnode=side+'-NR'}],
 ['station-over-tolerance-decimal',(g,side)=>station(g,side,'.0000010000000000001')],
 ['station-one-mm-aliased',(g,side)=>translated(g,side,1)],
 ['station-outside-host-rounding',(g,side)=>{const host=g.segments[0];g.anchors.find(a=>a.id===side+'-NR').point={...g.anchors.find(a=>a.id===host.endAnchorId).point};return token(g,side+'-REST','stationMm','1000.00000000000000001')}],
];
for(const [id,m] of lawCases)await both(id,m,'Supports','A-REST','B-REST',law);
await both('inventory-xml-space-control',g=>toUxmlXml(g).replace('<Sources>','<Sources> \t\n'),'Supports','A-REST','B-REST',law,'ALLOW');
await both('station-exact-translated-control',(g,s)=>translated(g,s,0),'Supports','A-REST','B-REST',law,'ALLOW');
await both('station-near-tolerance-control',(g,s)=>station(g,s,'.00000099'),'Supports','A-REST','B-REST',law,'ALLOW');
if(pr>=18){
 for(const [id,m] of lawCases.slice(0,5))await both('process-'+id,m,'Components','A-C1','B-C1',proc);
 const marker={'CATALOGUE-FIELD-SOURCES':{'TEMPERATURE-1':{sourceValue:100}}};
 await both('catalogue-array-container',g=>{g.components[0].rawAttributes=[marker]},'Components','A-C1','B-C1',proc);
 await both('catalogue-string-container',g=>{g.components[0].rawAttributes=JSON.stringify(marker)},'Components','A-C1','B-C1',proc);
 await both('catalogue-object-owned-control',g=>{g.components[0].rawAttributes=marker},'Components','A-C1','B-C1',proc);
 await both('catalogue-object-unrelated-control',g=>{g.components[0].rawAttributes={'CATALOGUE-FIELD-SOURCES':{wallThicknessMm:{sourceValue:6.02}}}},'Components','A-C1','B-C1',proc,'ALLOW');
}
