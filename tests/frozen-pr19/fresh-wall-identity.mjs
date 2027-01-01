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
let element=0;const call=(kind,args)=>run(kind,args);
async function setup(a,b,pairs,props,dir='A_TO_B') {const h={sourceSha:sha(a),targetSha:sha(b)},ps=pairs.map(([nodeA,nodeB])=>({nodeA:String(nodeA),nodeB:String(nodeB),...h,confirmed:true}));const m=await call('compareC',{a,b,options:{pairs:ps,tolerance:{x:100,y:100,z:100}}});if(!m.receipt)return {error:m.error};const members=props.includes('wall_thickness')?[{elementA:element,elementB:element,confirmed:true}]:[];const options={...h,mappingReceipt:m.receipt,confirmedPairs:ps,confirmedMembers:members,properties:props,acknowledged:true,direction:dir};const p=await call('transfer_preview',{a,b,options});return p.receipt?{options,p:p.receipt}:{error:p.error};}
async function attempt(a,b,pairs,props,id,action,expect,{custom,dir='A_TO_B',check=null}={}){const z=await setup(a,b,pairs,props,dir);const cs=z.p?.engineeringOverrides??[];const c=cs.find(x=>x.actions.includes(action)&&(action!=='custom'||x.kind==='wall'));const result={id,expect,action,offer:!!c,candidates:cs.map(x=>({id:x.id,actions:x.actions,confidence:x.confidence})),setupError:z.error??null};let copy;
 if(c){const selections=[{id:c.id,action,...(custom!==undefined?{value:custom}:{})}],req={previewSha:z.p.receiptSha256,overrideSelections:selections,overrideAcknowledged:true,commonGlobalAxesReviewed:true};const plan=await call('reviewed_transfer_copy',{a,b,options:z.options,reviewCopy:{...req,overridePhase:'preview'}});result.plan=plan.receipt?.status??null;result.previewBytes=!!plan.receipt?.output_text;result.planError=plan.error??null;if(plan.receipt){const r=await call('reviewed_transfer_copy',{a,b,options:z.options,reviewCopy:{...req,overridePlanId:plan.receipt.overridePlanId}});copy=r.receipt;result.copyError=r.error??null;}}
 result.produced=!!copy?.output_text;result.post=copy?.postSha256??null;result.exactUndo=copy?.undoSha256===sha(dir==='A_TO_B'?b:a);result.check=copy&&check?check(copy.output_text,copy):true;result.result=(expect==='HOLD'?!result.produced:result.produced&&result.exactUndo&&result.check===true)&&!result.previewBytes?'PASS':'FAIL';
 for(const [which,x] of [['A',a],['B',b]])fs.writeFileSync(out+'/'+id+'-'+which+'.CII',x);if(copy){fs.writeFileSync(out+'/'+id+'-post.CII',copy.output_text);fs.writeFileSync(out+'/'+id+'-receipt.json',JSON.stringify(copy,null,2));}console.log(JSON.stringify(result));return result;
}
const qname=d=>'private/Q_V'+d+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII';
function endpoint(t,node,lexeme){const p=split(t),st=p.h.get('ELEMENTS')+1,ct=n(p.l[p.h.get('CONTROL')+1],0);let found=0;for(let i=0;i<ct;i++)for(let k=0;k<2;k++){const j=st+i*15;if(n(p.l[j],k)===node){p.l[j]=set(p.l[j],k,lexeme);found++}}if(!found)throw Error('no endpoint');return join(p)}
for(const d of [11,14]){
 const T=read(qname(d)),S=wall(T,0,1,0,8),P=[[19,19],[20,20]],W=['wall_thickness'];
 for(const [tag,tok] of [['hex','0x13'],['binary','0b10011']]){
  await attempt(endpoint(S,19,tok),T,P,W,'v'+d+'-wall-endpoint-source-'+tag,'source','HOLD');
  await attempt(S,endpoint(T,19,tok),P,W,'v'+d+'-wall-endpoint-target-'+tag,'source','HOLD');
 }
 await attempt(S,endpoint(T,19,'1.9D+1'),P,W,'v'+d+'-wall-endpoint-valid-decimal','source','ALLOW');
}
