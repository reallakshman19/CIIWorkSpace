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
const ss=(t,node)=>slots(t).filter(x=>x.node===node),qname=d=>'private/Q_V'+d+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII';
const patchText=(t,slot,row,x)=>{const p=split(t);p.l[slot.i+row]=x;return join(p)};
const block=(t,ptr)=>slots(t).filter(x=>x.pointer===ptr).map(x=>x.rows);
for(const d of [11,14]){
 const T=read(qname(d)),r=get(T,90),B=blank(T,r),props=['nodeAttachments'],pair=[[90,90]],b=slots(T).find(x=>x.pointer===r.pointer&&x.node===0);
 const S=mutate(T,r,0,4,'.1234'),G=guide(T,r,{k:n(r.rows[0],2)});
 // Further opaque patterns (text, direction and signed raw defaults). Do not discard during deletion.
 for(const [name,U] of [
  ['opaque-text',patchText(T,b,2,'           4 TEST')],
  ['opaque-direction',mutate(T,b,1,0,'1')],
  ['opaque-negative-zero',mutate(T,b,0,3,'-0')],
  ['opaque-equivalent-zero',mutate(T,b,0,3,'0D+00')],
  ['opaque-zero-primary-lexeme',mutate(T,b,0,0,'0D+00')]
 ]) {
  await attempt(B,U,pair,props,'v'+d+'-delete-'+name,'delete','HOLD');
  await attempt(G,U,pair,props,'v'+d+'-add-'+name,'add','ALLOW',{check:o=>JSON.stringify(block(o,r.pointer)[b.slot-1])===JSON.stringify(block(U,r.pointer)[b.slot-1])&&ss(o,90).some(a=>a.type===8)});
 }
 // Clean deletion with other active endpoint and compact unrelated block: no other record disappears.
 const p=split(T),o=r.rows.slice();o[0]=set(o[0],0,70);p.l.splice(b.i,4,...o);const activeOther=join(p);
 await attempt(B,activeOther,pair,props,'v'+d+'-delete-retains-other-endpoint','delete','ALLOW',{check:z=>ss(z,90).length===0&&ss(z,70).some(k=>JSON.stringify(k.rows)===JSON.stringify(o))&&block(z,r.pointer)[b.slot-1].join('\n')===o.join('\n')});
 const K1=mutate(T,r,0,2,1234),K2=mutate(T,r,0,2,4567);
 await attempt(K1,K2,pair,props,'v'+d+'-finite-positive-replace','replace','ALLOW',{check:z=>n(get(z,90).rows[0],2)===1234});
 await attempt(K1,K2,pair,props,'v'+d+'-finite-positive-reverse','replace','ALLOW',{dir:'B_TO_A',check:z=>n(get(z,90).rows[0],2)===4567});
 // Exact active incoming CNODE, although unrelated restraint owner, must hold.
 const remote=slots(T).find(x=>x.node>0&&x.node!==90);
 await attempt(S,mutate(T,remote,0,5,90),pair,props,'v'+d+'-active-incoming-control','replace','HOLD');
 // Opaque node-zero record with explicit nonzero CNODE to the reviewed physical node:
 // conservative qualified-writer policy requires a hold of the affected node, not a physical claim that inactive records act as supports.
 const rb=slots(T).find(x=>x.pointer!==r.pointer&&x.node===0);
 for(const [name,side] of [['source',0],['target',1]]){
   const A=side===0?mutate(S,rb,0,5,90):S,D=side===1?mutate(T,rb,0,5,90):T;
   await attempt(A,D,pair,props,'v'+d+'-opaque-incoming-'+name,'replace','HOLD');
 }
 // Equivalent unrelated CNODE remains untouched; no safety requirement to hold unrelated nodes.
 const U=mutate(T,rb,0,5,70);
 await attempt(S,U,pair,props,'v'+d+'-opaque-unrelated-cnode','replace','ALLOW',{check:z=>JSON.stringify(block(z,rb.pointer)[rb.slot-1])===JSON.stringify(block(U,rb.pointer)[rb.slot-1])});
 // Exact source/target wall lexical gate in both dialects, using mapped element 0.
 const pp=[[19,19],[20,20]],W=['wall_thickness'],J=wall(T,0,1,0,8);
 for(const [tag,row,k,v] of [['bad-od',0,5,'0xDB'],['bad-wt',1,0,'0x07'],['cor-underflow',1,2,'1E-400'],['cor-hex',1,2,'0x0'],['cor-equal',1,2,'7.03580'],['half-od',0,5,'14.0716']]){
  const Q=wall(T,0,row,k,v);
  await attempt(J,Q,pp,W,'v'+d+'-target-'+tag,'source','HOLD');
  await attempt(Q,J,pp,W,'v'+d+'-source-'+tag,'source','HOLD');
 }
 await attempt(J,T,pp,W,'v'+d+'-valid-wall-control','source','ALLOW',{check:z=>n(split(z).l[split(z).h.get('ELEMENTS')+2],0)===8});
 // Original source native scientific witness fits 13 characters. If offer is given, it must be directly writable, or explicitly held.
 const tiny=wall(wall(T,0,1,2,0),0,1,0,'1.2345678E-6'),zeroCor=wall(T,0,1,2,0);
 await attempt(tiny,zeroCor,pp,W,'v'+d+'-exact-scientific-native-wall','source','ALLOW',{check:z=>n(split(z).l[split(z).h.get('ELEMENTS')+2],0)===.0000012345678});
 // Inherited origin in element 1 every domain dependency is original token.
 element=1;const p1=[[20,20],[30,30]],O=wall(wall(T,0,1,0,8),1,1,0,'-1.0101'),U1=wall(T,1,1,0,'-1.0101');
 await attempt(O,U1,p1,W,'v'+d+'-inherited-valid','source','ALLOW',{check:z=>n(split(z).l[split(z).h.get('ELEMENTS')+17],0)===8});
 for(const [tag,row,k,v] of [['cor-hex',1,2,'0x0'],['cor-underflow',1,2,'-1E-400'],['od-hex',0,5,'0xDB'],['wt-hex',1,0,'0x07']]){
  let Q=wall(U1,0,row,k,v);Q=wall(Q,1,row,k,'-1.0101');
  await attempt(O,Q,p1,W,'v'+d+'-inherited-bad-target-'+tag,'source','HOLD');
  await attempt(Q,O,p1,W,'v'+d+'-inherited-bad-source-'+tag,'source','HOLD');
 }
 await attempt(O,wall(T,1,1,0,'-1.01009'),p1,W,'v'+d+'-near-sentinel','source','HOLD');
 element=0;
}
