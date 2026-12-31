import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
const root=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);fs.mkdirSync(out,{recursive:true});
const mod=x=>import(pathToFileURL(root+'/'+x).href),{run}=await mod('tests/worker-smoke.mjs');
const sha=x=>createHash('sha256').update(x).digest('hex'),read=x=>fs.readFileSync(root+'/benchmarks/'+x,'utf8');
const split=t=>{const eol=t.includes('\r\n')?'\r\n':'\n',l=t.split(eol),h=new Map(l.flatMap((x,i)=>{let m=x.trim().match(/^#\$\s+(\S+)$/);return m?[[m[1],i]]:[]}));return {l,h,eol}};
const f=(l,i)=>l.slice(2+13*i,15+13*i),n=(l,i)=>Number(f(l,i).replace(/[dD]/g,'E')),set=(l,i,v)=>l.slice(0,2+i*13)+String(v).padStart(13,' ')+l.slice(15+13*i);
const join=p=>p.l.join(p.eol);
const slots=t=>{const p=split(t),a=p.h.get('RESTRANT')+1,end=Math.min(...[...p.h.values()].filter(x=>x>a));return Array.from({length:(end-a)/4},(_,i)=>({i:a+4*i,pointer:Math.floor(i/6)+1,slot:i%6+1,rows:p.l.slice(a+4*i,a+4*i+4),node:n(p.l[a+4*i],0),type:n(p.l[a+4*i],1)}))};
const get=(t,node,type=14)=>slots(t).find(x=>x.node===node&&x.type===type);
function mutate(t,slot,row,k,v){const p=split(t);p.l[slot.i+row]=set(p.l[slot.i+row],k,v);return join(p)}
function blank(t,slot){const p=split(t),b=slots(t).find(x=>x.node===0&&n(x.rows[0],1)===0&&n(x.rows[0],3)===0&&n(x.rows[0],4)===0&&n(x.rows[0],5)===0);p.l.splice(slot.i,4,...b.rows);return join(p)}
function guide(t,slot,{axis=[1,0,0],gap=0,friction=0,k=1751200000000}={}){const p=split(t),b=slots(t).find(x=>x.pointer===slot.pointer&&x.node===0);if(!b)throw Error('no blank');const r=slot.rows.slice();for(const [i,v] of [[1,8],[2,k],[3,gap],[4,friction],[5,0]])r[0]=set(r[0],i,v);for(let i=0;i<3;i++)r[1]=set(r[1],i,axis[i]);p.l.splice(b.i,4,...r);return join(p)}
function wall(t,e,row,k,v){const p=split(t);const i=p.h.get('ELEMENTS')+1+15*e+row;p.l[i]=set(p.l[i],k,v);return join(p)}
const call=(kind,args)=>run(kind,args);
async function setup(a,b,pairs,props,dir='A_TO_B') {const h={sourceSha:sha(a),targetSha:sha(b)},ps=pairs.map(([nodeA,nodeB])=>({nodeA:String(nodeA),nodeB:String(nodeB),...h,confirmed:true}));const m=await call('compareC',{a,b,options:{pairs:ps,tolerance:{x:100,y:100,z:100}}});if(!m.receipt)return {error:m.error};const members=props.includes('wall_thickness')?[{elementA:0,elementB:0,confirmed:true}]:[];const options={...h,mappingReceipt:m.receipt,confirmedPairs:ps,confirmedMembers:members,properties:props,acknowledged:true,direction:dir};const p=await call('transfer_preview',{a,b,options});return p.receipt?{options,p:p.receipt}:{error:p.error};}
async function attempt(a,b,pairs,props,id,action,expect,{custom,dir='A_TO_B',check=null}={}){const z=await setup(a,b,pairs,props,dir);const cs=z.p?.engineeringOverrides??[];const c=cs.find(x=>x.actions.includes(action)&&(action!=='custom'||x.kind==='wall'));const result={id,expect,action,offer:!!c,candidates:cs.map(x=>({id:x.id,actions:x.actions,confidence:x.confidence})),setupError:z.error??null};let copy;
 if(c){const selections=[{id:c.id,action,...(custom!==undefined?{value:custom}:{})}],req={previewSha:z.p.receiptSha256,overrideSelections:selections,overrideAcknowledged:true,commonGlobalAxesReviewed:true};const plan=await call('reviewed_transfer_copy',{a,b,options:z.options,reviewCopy:{...req,overridePhase:'preview'}});result.plan=plan.receipt?.status??null;result.previewBytes=!!plan.receipt?.output_text;result.planError=plan.error??null;if(plan.receipt){const r=await call('reviewed_transfer_copy',{a,b,options:z.options,reviewCopy:{...req,overridePlanId:plan.receipt.overridePlanId}});copy=r.receipt;result.copyError=r.error??null;}}
 result.produced=!!copy?.output_text;result.post=copy?.postSha256??null;result.exactUndo=copy?.undoSha256===sha(dir==='A_TO_B'?b:a);result.check=copy&&check?check(copy.output_text,copy):true;result.result=(expect==='HOLD'?!result.produced:result.produced&&result.exactUndo&&result.check===true)&&!result.previewBytes?'PASS':'FAIL';
 for(const [which,x] of [['A',a],['B',b]])fs.writeFileSync(out+'/'+id+'-'+which+'.CII',x);if(copy){fs.writeFileSync(out+'/'+id+'-post.CII',copy.output_text);fs.writeFileSync(out+'/'+id+'-receipt.json',JSON.stringify(copy,null,2));}console.log(JSON.stringify(result));return result;
}
const ss=(t,node)=>slots(t).filter(x=>x.node===node),qname=d=>'private/Q_V'+d+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII';
for(const d of [11,14]){
 const T=read(qname(d)),r=get(T,90),blank90=blank(T,r),paired=[[90,90]],props=['nodeAttachments'];
 await attempt(T,blank90,paired,props,'v'+d+'-add-missing','add','ALLOW',{check:o=>ss(o,90).length===1&&ss(o,90)[0].type===14});
 const g=guide(T,r,{k:n(r.rows[0],2)});await attempt(g,T,paired,props,'v'+d+'-append-guide','add','ALLOW',{check:o=>ss(o,90).map(s=>s.type).sort().join(',')==='14,8'});
 const b=slots(T).find(x=>x.pointer===r.pointer&&x.node===0);
 for(const [tag,row,k,v] of [['inactive-cnode',0,5,91],['inactive-gap',0,3,'1e-400'],['inactive-type',0,1,8]]){
  const bad=mutate(T,b,row,k,v);
  await attempt(blank90,bad,paired,props,'v'+d+'-delete-'+tag,'delete','HOLD');
 }
 const finite=mutate(T,r,0,2,1000),zero=mutate(T,r,0,2,0);
 await attempt(zero,finite,paired,props,'v'+d+'-finite-to-zero','replace','HOLD');
 await attempt(finite,zero,paired,props,'v'+d+'-zero-to-finite','replace','HOLD');
 const opp=guide(T,r,{axis:[-1,0,0],k:n(r.rows[0],2)});
 await attempt(opp,g,paired,props,'v'+d+'-opposite-guide','add','HOLD');
 const otr=ss(g,90).find(x=>x.type===8);const hidden=mutate(g,otr,0,5,90);
 await attempt(hidden,T,paired,props,'v'+d+'-outgoing-cnode','add','HOLD');
 // Fill all five remaining records with unsupported co-located guides; no additional operation may overwrite them.
 let full=T;for(let i=0;i<5;i++)full=guide(full,get(full,90),{k:n(r.rows[0],2)});
 await attempt(g,full,paired,props,'v'+d+'-full-compound','add','HOLD');
}
const T=read('method-c/S1.CII'),pp=[[3790,3790],[3830,3830]],props=['wall_thickness'],S=wall(T,0,1,0,18.3);
const w=(o,i)=>{const p=split(o);let prev=null;for(let j=0;j<=i;j++){let a=n(p.l[p.h.get('ELEMENTS')+2+15*j],0);if(a!==-1.0101)prev=a;}return prev;};
await attempt(S,T,pp,props,'wall-control','source','ALLOW',{check:o=>w(o,0)===18.3&&w(o,1)===25.4});
const inherited=wall(wall(T,1,1,0,-1.0101),2,1,0,-1.0101);
await attempt(S,inherited,pp,props,'wall-inheritance-chain','source','ALLOW',{check:o=>w(o,0)===18.3&&w(o,1)===25.4&&w(o,2)===25.4});
await attempt(inherited,S,pp,props,'wall-reverse','source','ALLOW',{check:o=>w(o,0)===18.3&&w(o,1)===25.4,dir:'B_TO_A'});
for(const [id,value,expect] of [['negative','-1','HOLD'],['zero','0','HOLD'],['half-od','136.5','HOLD'],['corrosion','1','HOLD'],['underflow','1e-400','HOLD'],['overflow','1e400','HOLD'],['precision','19.00000000000000001','HOLD'],['hex','0x13','HOLD'],['good','19','ALLOW']])await attempt(S,T,pp,props,'wall-custom-'+id,'custom',expect,{custom:value,check:o=>w(o,0)===19});
for(const [tag,v] of [['negative-underflow','-1e-400'],['hex','0x0']]){
 const bad=wall(T,0,1,2,v);await attempt(S,bad,pp,props,'wall-corrosion-'+tag,'source','HOLD');
}
