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
 const T=read(qname(d)),r=get(T,90),g=guide(T,r,{k:n(r.rows[0],2)}),paired=[[90,90]],props=['nodeAttachments'];
 // Share pointer 3 with another previously unowned element, preserving all other owner ordinals.
 let p=split(T),e=p.h.get('ELEMENTS')+1,ct=Number(f(p.l[p.h.get('CONTROL')+1],0)),chosen=-1;
 for(let i=0;i<ct;i++){const k=e+15*i;const ptr=[9,12].filter(j=>[0,1,2].every(z=>Array.from({length:z===2?3:6},(_,fidx)=>f(p.l[k+j+z],fidx)).every(v=>/^\s*\d+\s*$/.test(v))));if(ptr.length===1&&n(p.l[k+ptr[0]],3)===0){p.l[k+ptr[0]]=set(p.l[k+ptr[0]],3,r.pointer);chosen=i;break;}}
 if(chosen<0)throw Error('no spare owner');
 await attempt(g,join(p),paired,props,'v'+d+'-multi-owner','add','HOLD');
 // Preserve an opaque inactive payload on a completely unrelated block while adding a guide to a mapped owner.
 const unrelated=slots(T).find(x=>x.pointer!==r.pointer&&x.node===0);const U=mutate(T,unrelated,0,3,7);
 await attempt(g,U,paired,props,'v'+d+'-unrelated-inactive','add','ALLOW',{check:o=>slots(o).some(x=>x.rows[0]===slots(U).find(s=>s.i===unrelated.i).rows[0])});
 const rigid=mutate(T,r,0,2,n(r.rows[0],2)),finite=mutate(T,r,0,2,1000);
 await attempt(finite,rigid,paired,props,'v'+d+'-rigid-to-finite','replace','HOLD');
 await attempt(rigid,finite,paired,props,'v'+d+'-finite-to-rigid','replace','HOLD');
}
const T=read('method-c/S1.CII'),S=wall(T,0,1,0,18.3),pp=[[3790,3790],[3830,3830]],props=['wall_thickness'];
const {p,options}=await setup(S,T,pp,props);
const w=p.engineeringOverrides.find(c=>c.kind==='wall'),sel=[{id:w.id,action:'source'}],req={previewSha:p.receiptSha256,overrideSelections:sel,overrideAcknowledged:true,commonGlobalAxesReviewed:false};
const callCopy=x=>call('reviewed_transfer_copy',{a:S,b:T,options,reviewCopy:x});
const rec=(id,r,want)=>console.log(JSON.stringify({id,expected:want,produced:!!r.receipt?.output_text,receiptStatus:r.receipt?.status,error:r.error??null,result:want==='HOLD'?(!r.receipt&&!!r.error?'PASS':'FAIL'):r.receipt?.status==='PREVIEW_ONLY'&&!r.receipt.output_text?'PASS':'FAIL'}));
rec('forced-no-plan',await callCopy(req),'HOLD');
const plan=await callCopy({...req,overridePhase:'preview'});rec('preview-no-native-output',plan,'PREVIEW_ONLY');
const second=await callCopy({...req,overridePhase:'preview'});rec('latest-preview-no-native-output',second,'PREVIEW_ONLY');
rec('stale-identical-plan',await callCopy({...req,overridePlanId:plan.receipt.overridePlanId}),'HOLD');
rec('no-approval',await callCopy({...req,overrideAcknowledged:false,overridePlanId:second.receipt.overridePlanId}),'HOLD');
rec('changed-selection',await callCopy({...req,overrideSelections:[{id:w.id,action:'custom',value:'19'}],overridePlanId:second.receipt.overridePlanId}),'HOLD');
rec('duplicate-selection',await callCopy({...req,overrideSelections:[...sel,...sel],overridePhase:'preview'}),'HOLD');
rec('forged-id',await callCopy({...req,overrideSelections:[{id:'forged',action:'source'}],overridePhase:'preview'}),'HOLD');
rec('mixed-legacy',await callCopy({...req,selectedRows:[0],overridePhase:'preview'}),'HOLD');
