import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=path.resolve(process.argv[2]??'pr14-candidate');
const mod=x=>import(pathToFileURL(root+'/'+x).href);
const {run}=await mod('tests/worker-smoke.mjs');
const {inspectNativeProfile,parseSections,shaText}=await mod('core/native-profile.mjs');
const T=fs.readFileSync(root+'/benchmarks/method-c/T.CII','utf8');
const A=inspectNativeProfile(T);assert.ok(A.ok&&A.geometryOk);
const read=(i,k)=>A.elements[i].rawFields[k];
const fixed=(text,i,k,token)=>{const p=parseSections(text);const at=p.headers.get('ELEMENTS')+1+15*i+Math.floor(k/6),s=2+(k%6)*13;assert.ok(token.length<=13);p.lines[at]=p.lines[at].slice(0,s)+token.padStart(13,' ')+p.lines[at].slice(s+13);return p.lines.join(p.eol)};
const tee=A.owners.filter(o=>o.family==='SIF&TEES'&&Number(o.rawRows[0].slice(15,28))>0&&[0,1,2,8,12,13,14].every(i=>!A.elements[o.element].pointers[i]));
const valid=i=>read(i,10)===310&&read(i+1,10)===310&&A.elements[i].from!==A.elements[i].to;
const noDup=i=>A.elements.filter(z=>[z.from,z.to].sort().join('|')===[A.elements[i].from,A.elements[i].to].sort().join('|')).length===1;
const straight=A.elements.find(e=>valid(e.index)&&noDup(e.index)&&e.pointers.every((p,i)=>i===11||!p));
const bend=A.elements.find(e=>valid(e.index)&&noDup(e.index)&&e.pointers[0]);
assert.ok(straight&&bend);
const tee3=tee.find(o=>Number(o.rawRows[0].slice(15,28))===3&&valid(o.element)&&noDup(o.element));
const tee5=tee.find(o=>Number(o.rawRows[0].slice(15,28))===5&&valid(o.element)&&noDup(o.element));
assert.ok(tee3&&tee5);
const fixtures=[
 {id:'ordinary-control',i:straight.index,prop:'temperature2',k:10,token:'309',expect:true},
 {id:'bend-owner-control',i:bend.index,prop:'temperature2',k:10,token:'309',expect:false},
 {id:'tee-type3',i:tee3.element,prop:'temperature2',k:10,token:'309',expect:false},
 {id:'tee-type5',i:tee5.element,prop:'temperature2',k:10,token:'309',expect:false},
 {id:'tee-type3-reverse',i:tee3.element,prop:'temperature2',k:10,token:'309',direction:'B_TO_A',expect:false},
 {id:'tee-type5-reverse',i:tee5.element,prop:'temperature2',k:10,token:'309',direction:'B_TO_A',expect:false},
 {id:'nondecimal-source',i:straight.index,prop:'temperature2',k:10,token:'0x135',expect:false},
 {id:'nonzero-underflow',i:straight.index,prop:'fluidDensity',k:31,token:'1E-999',expect:false},
 {id:'subnormal-source',i:straight.index,prop:'fluidDensity',k:31,token:'1E-310',expect:false},
 {id:'negative-density',i:straight.index,prop:'fluidDensity',k:31,token:'-0.00001',expect:false},
 {id:'carry-target-dependency',i:straight.index,prop:'temperature2',k:10,token:'309',targetNext:'-1.0101',expect:false},
 {id:'unphysical-temperature-observation',i:straight.index,prop:'temperature2',k:10,token:'-500',expect:null},
 {id:'unquantified-temperature-magnitude-observation',i:straight.index,prop:'temperature2',k:10,token:'1E+300',expect:null},
];
for (const f of fixtures) {
 const src=fixed(T,f.i,f.k,f.token),dst=f.targetNext?fixed(T,f.i+1,f.k,f.targetNext):T;
 const M=inspectNativeProfile(src),N=inspectNativeProfile(dst);assert.ok(M.geometryOk&&N.geometryOk);
 const e=A.elements[f.i],h={sourceSha:await shaText(src),targetSha:await shaText(dst)};
 const pairs=[e.from,e.to].map(n=>({nodeA:n,nodeB:n,...h,confirmed:true}));
 const m=await run('compareC',{a:src,b:dst,options:{pairs}});assert.ok(m.receipt,m.error);
 const options={...h,mappingReceipt:m.receipt,confirmedPairs:pairs,confirmedMembers:[{elementA:f.i,elementB:f.i,confirmed:true}],properties:[f.prop],acknowledged:true,direction:f.direction??'A_TO_B'};
 const p=await run('transfer_preview',{a:src,b:dst,options});assert.ok(p.receipt,p.error);
 const row=p.receipt.rows[0];assert.equal(row.property,f.prop);
 const q=await run('reviewed_transfer_copy',{a:src,b:dst,options,reviewCopy:{previewSha:p.receipt.receiptSha256,selectedRows:[0],acknowledged:true}});
 const accepted=!!q.receipt?.output_text, target=f.direction==='B_TO_A'?src:dst;
 let byteExact=null,postField=null;
 if(accepted){const expected=f.direction==='B_TO_A'?fixed(src,f.i,f.k,String(read(f.i,f.k))):fixed(dst,f.i,f.k,f.token);
 // For reverse uses actual original native token instead of respelling.
 const original=parseSections(T),index=original.headers.get('ELEMENTS')+1+15*f.i+Math.floor(f.k/6),begin=2+(f.k%6)*13;
 const expectedExact=f.direction==='B_TO_A'?fixed(src,f.i,f.k,original.lines[index].slice(begin,begin+13)):expected;
 byteExact=q.receipt.output_text===expectedExact&&q.receipt.undoSha256===await shaText(target);
 postField=inspectNativeProfile(q.receipt.output_text).elements[f.i].rawFields[f.k];
 assert.ok(byteExact);
 }
 console.log(JSON.stringify({id:f.id,element:f.i,nodes:[e.from,e.to],ownerPointers:e.pointers,teeTypes:A.owners.filter(o=>o.element===f.i&&o.family==='SIF&TEES').map(o=>({pointer:o.pointer,type:Number(o.rawRows[0].slice(15,28))})),direction:options.direction,property:f.prop,sourceToken:f.token,before:row.before.value,proposed:row.proposed.value,previewStatus:row.status,eligible:row.nativeTransfer,expectedAccepted:f.expect,accepted,error:q.error??null,byteExact,postField,pass:f.expect===null?null:accepted===f.expect&&row.nativeTransfer.eligible===f.expect,postSha:q.receipt?.postSha256??null}));
}
