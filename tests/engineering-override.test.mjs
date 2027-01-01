import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {shaText,inspectNativeProfile,parseSections} from '../core/native-profile.mjs';
import {reviewedCandidates} from '../ui/mapping-review.mjs';
import {transferMemberCandidates} from '../core/transfer-preview.mjs';
import {restraintIndex} from '../core/restraint-transfer-review.mjs';
import {run} from './worker-smoke.mjs';
const save=(name,r)=>{if(process.env.OVERRIDE_EVIDENCE_DIR){fs.mkdirSync(process.env.OVERRIDE_EVIDENCE_DIR,{recursive:true});fs.writeFileSync(process.env.OVERRIDE_EVIDENCE_DIR+'/'+name+'.CII',r.output_text);fs.writeFileSync(process.env.OVERRIDE_EVIDENCE_DIR+'/'+name+'.json',JSON.stringify(r,null,2));}};
const read=f=>fs.readFileSync(new URL('../benchmarks/'+f,import.meta.url),'utf8'),a=read('method-c/S1.CII'),b=read('method-c/T.CII');
const call=async(kind,args)=>{const r=await run(kind,args);assert.ok(r.receipt,r.error);return r.receipt};
async function setup(a,b,pairs,props,direction='B_TO_A',anchors=[]){
 const h={sourceSha:await shaText(a),targetSha:await shaText(b)},ps=pairs.map(([nodeA,nodeB])=>({nodeA,nodeB,...h,confirmed:true})),as=anchors.map(([source,target])=>({source,target,...h}));
 const mappingReceipt=await call('compareC',{a,b,options:{pairs:ps,anchors:as,tolerance:{x:100,y:100,z:100}}});
 const confirmedMembers=transferMemberCandidates(inspectNativeProfile(a),inspectNativeProfile(b),ps).filter(q=>q.status==='UNIQUE_ENDPOINT_MEMBER_REVIEW').map(q=>({elementA:q.elementA,elementB:q.elementB,confirmed:true}));
 const options={...h,mappingReceipt,confirmedPairs:ps,confirmedMembers,properties:props,acknowledged:true,direction};
 const preview=await call('transfer_preview',{a,b,options});
 return {preview,options};
}
const request=(p,rows)=>({previewSha:p.receiptSha256,overrideSelections:rows,overrideAcknowledged:true,commonGlobalAxesReviewed:true});
async function approve(a,b,options,p,rows){const args=request(p,rows),plan=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...args,overridePhase:'preview'}});assert.equal(plan.output_text,undefined);assert.equal(plan.status,'PREVIEW_ONLY');const out=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...args,overridePlanId:plan.overridePlanId}});assert.equal(out.postSha256,plan.postSha256);return out;}
test('Real S1/T B→A: exact missing +Y, orthogonal type8 addition; equal pair retained; explicit wall and custom wall changes',async()=>{
 const h={sourceSha:await shaText(a),targetSha:await shaText(b)},anchors=[['3870','870'],['4960','1060']],ps=anchors.map(([nodeA,nodeB])=>({nodeA,nodeB,...h,confirmed:true})),as=anchors.map(([source,target])=>({source,target,...h}));
 const first=await call('compareC',{a,b,options:{pairs:ps,anchors:as,tolerance:{x:100,y:100,z:100}}});
 const all=[...ps,...reviewedCandidates(first,ps,as,new Set()).accepted].map(x=>[x.nodeA,x.nodeB]);
 const {preview,options}=await setup(a,b,all,['wall_thickness','nodeAttachments'],'B_TO_A',anchors);
 const cs=preview.engineeringOverrides;
 console.log('Benchmark',JSON.stringify({rows:preview.counts,override:cs.map(x=>[x.kind,x.target.node??x.target.element,x.actions,x.before,x.proposed])}));
 const plus=cs.find(c=>c.target.node==='3790'&&c.actions.includes('add')),guide=cs.find(c=>c.target.node==='3870'&&c.sourceSlot?.type===8),wall=cs.find(c=>c.kind==='wall'&&c.actions.includes('source'));
 assert.ok(plus&&guide&&wall);assert.ok(!cs.some(c=>c.target.node==='4960'));
 for(const selections of [[{id:plus.id,action:'add'},{id:guide.id,action:'add'},{id:wall.id,action:'source'}],[{id:wall.id,action:'custom',value:'19'}]]){
  const r=await approve(a,b,options,preview,selections);
  const m=inspectNativeProfile(r.output_text);assert.ok(m.geometryOk);assert.equal(r.undoSha256,await shaText(a));
  if(selections.length>1){const ix=restraintIndex(m);assert.equal(ix.get('3790').length,1);assert.equal(ix.get('3790')[0].type,14);assert.deepEqual(ix.get('3870').map(x=>x.type).sort((a,b)=>a-b),[8,14]);assert.equal(m.elements[wall.target.element].wall,wall.proposed);}
  else assert.equal(m.elements[wall.target.element].wall,19);
  save(selections.length>1?'S1-T-explicit-wall-plus-guide-rest':'S1-T-custom-wall',r);console.log('Actual CII review copy',r.postSha256,'undo',r.undoSha256);
 }
 // Bulk source-approved candidates except deletion and custom-only.
 const picked=cs.filter(c=>c.actions.some(a=>a!=='delete'&&a!=='custom')).map(c=>({id:c.id,action:c.actions.find(a=>a!=='delete'&&a!=='custom')}));
 const bulk=await approve(a,b,options,preview,picked);save('S1-T-bulk-reviewed',bulk);assert.equal(bulk.undoSha256,await shaText(a));
 console.log('Bulk review copy',JSON.stringify({selected:picked.length,wall:bulk.wallChanges.length,slots:bulk.slotChanges.length,hash:bulk.postSha256,undo:bulk.undoSha256}));
 const planArgs=request(preview,[{id:plus.id,action:'add'}]),plan1=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,overridePhase:'preview'}});
 const plan2=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,overridePhase:'preview'}});assert.notEqual(plan1.overridePlanId,plan2.overridePlanId);
 for(const patch of [{overridePlanId:plan1.overridePlanId},{overridePlanId:plan2.overridePlanId,overrideAcknowledged:false},{overridePlanId:plan2.overridePlanId,overrideSelections:[{id:guide.id,action:'add'}]}]){const denied=await run('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,...patch}});assert.ok(denied.error);assert.equal(denied.receipt,undefined);}
 const valid=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,overridePlanId:plan2.overridePlanId}});assert.equal(valid.postSha256,plan2.postSha256);
 // A new preview cannot grant authority for an earlier plan even with identical choices.
 const regenerated=await call('transfer_preview',{a,b,options});const stale=await run('reviewed_transfer_copy',{a,b,options,reviewCopy:{...planArgs,previewSha:regenerated.receiptSha256,overridePlanId:plan2.overridePlanId}});assert.ok(stale.error);
 for(const patch of [{overrideAcknowledged:false},{commonGlobalAxesReviewed:false},{overrideSelections:[{id:plus.id,action:'add'},{id:'forged',action:'add'}]},{overrideSelections:[{id:wall.id,action:'custom',value:'1e-400'}]}]){
  const denied=await run('reviewed_transfer_copy',{a,b,options,reviewCopy:{...request(regenerated,[{id:plus.id,action:'add'}]),...patch}});assert.ok(denied.error);assert.equal(denied.receipt,undefined);
 }
});
test('V11/V14 native explicit deletion and replacement in source-preserving identical native pair',async()=>{
 for(const dialect of ['v11','v14']){
  const target=read('private/Q_V'+(dialect==='v11'?'11':'14')+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'),m=inspectNativeProfile(target),ix=restraintIndex(m),slot=[...ix.values()].flat().find(r=>r.type===14&&r.cnode===null&&r.rawRows.slice(2).every(x=>/^ {7} *0 *$/.test(x))&&ix.get(r.node).length===1);
  assert.ok(slot,dialect);
  const p=parseSections(target),row=p.headers.get('RESTRANT')+1+(slot.pointer-1)*24+(slot.slot-1)*4;
  p.lines[row]=p.lines[row].slice(0,54)+'0.2'.padStart(13,' ')+p.lines[row].slice(67);
  const source=p.lines.join(p.eol),{preview,options}=await setup(source,target,[[slot.node,slot.node]],['nodeAttachments'],'A_TO_B');
  const replace=preview.engineeringOverrides.find(c=>c.actions.includes('replace'));assert.ok(replace,dialect);
  const r=await approve(source,target,options,preview,[{id:replace.id,action:'replace'}]);
  assert.equal(restraintIndex(inspectNativeProfile(r.output_text)).get(slot.node)[0].friction,.2);assert.equal(r.undoSha256,await shaText(target));
  // Independent direct source omission: explicit deletion candidate must not
  // implicitly remove anything else; exact target block ownership is rebased.
  const q=parseSections(target);q.lines[row]=q.lines[row].slice(0,2)+'0'.padStart(13,' ')+q.lines[row].slice(15);const missing=q.lines.join(q.eol);
  const d=await setup(missing,target,[[slot.node,slot.node]],['nodeAttachments'],'A_TO_B'),del=d.preview.engineeringOverrides.find(c=>c.actions.includes('delete'));assert.ok(del,dialect);
  const out=await approve(missing,target,d.options,d.preview,[{id:del.id,action:'delete'}]);assert.equal(restraintIndex(inspectNativeProfile(out.output_text)).has(slot.node),false);assert.equal(out.undoSha256,await shaText(target));
  save(dialect+'-replacement',r);save(dialect+'-delete',out);console.log(dialect,'replacement/delete/undo',out.postSha256);
 }
});

test('Incoming CNODE on either side or unresolved compound law never receives override authority; actual malformed plan denied',async()=>{
 const mutate=(text,node,field,value)=>{const model=inspectNativeProfile(text),r=restraintIndex(model).get(node).find(x=>x.type===14),p=parseSections(text),line=p.headers.get('RESTRANT')+1+(r.pointer-1)*24+(r.slot-1)*4,start=2+13*field;p.lines[line]=p.lines[line].slice(0,start)+String(value).padStart(13,' ')+p.lines[line].slice(start+13);return p.lines.join(p.eol);};
 for(const [x,y] of [[mutate(a,'3870',5,'3790'),b],[a,mutate(b,'870',5,'855')]]){
  const {preview,options}=await setup(x,y,[['3790','855']],['nodeAttachments'],'B_TO_A');
  assert.equal(preview.engineeringOverrides.length,0);
  const denied=await run('reviewed_transfer_copy',{a:x,b:y,options,reviewCopy:{...request(preview,[{id:JSON.stringify(['slot','3790',260,1,'add']),action:'add'}]),overridePhase:'preview'}});assert.ok(denied.error);assert.equal(denied.receipt,undefined);
 }
});

const setNative=(t,section,offset,field,value)=>{const p=parseSections(t),i=p.headers.get(section)+1+offset,k=2+field*13;p.lines[i]=p.lines[i].slice(0,k)+String(value).padStart(13,' ')+p.lines[i].slice(k+13);return p.lines.join(p.eol);};
const setWall=(t,element,field,value)=>setNative(t,'ELEMENTS',element*15+Math.floor(field/6),field%6,value);
test('Exact native wall domain: direct and inherited source/target corrosion, OD, wall and sentinel authority',async()=>{
 const T=a,S=setWall(T,0,6,18.3),pair0=[['3790','3790'],['3830','3830']],pair1=[['3830','3830'],['3840','3840']];
 const check=async(x,y,pairs,field,label,dir='A_TO_B')=>{
  const {preview,options}=await setup(x,y,pairs,['wall_thickness'],dir);
  assert.ok(!preview.engineeringOverrides.some(c=>c.kind==='wall'),label);
  const deny=await run('reviewed_transfer_copy',{a:x,b:y,options,reviewCopy:{...request(preview,[{id:JSON.stringify(['wall',field]),action:'source'}]),overridePhase:'preview'}});
  assert.ok(deny.error,label);assert.equal(deny.receipt,undefined,label);
 };
 for(const token of ['-1e-400','1e-400','0x0','-1','18.3']){
  // Both native originals are examined even if the desired value is custom.
  await check(S,setWall(T,0,8,token),pair0,0,'target corrosion '+token);
  if(token!=='18.3')await check(setWall(S,0,8,token),T,pair0,0,'source corrosion '+token,'A_TO_B');
 }
 const T1=setWall(setWall(T,0,8,'-1e-400'),1,8,'-1.0101');
 const S1=setWall(S,1,6,18.3);
 await check(S1,T1,pair1,1,'inherited target origin');
 await check(T1,S1,pair1,1,'inherited source origin');
 await check(S1,T1,pair1,1,'reversed inherited origin','B_TO_A');
 await check(S1,setWall(T,1,8,'-1.01009'),pair1,1,'near sentinel');
 await check(setWall(S,0,5,'0x111'),T,pair0,0,'nondecimal OD');
 await check(setWall(S,0,6,'0x12'),T,pair0,0,'nondecimal wall');
 const finite=setWall(T,0,8,'18.299999999');
 const ok=await setup(S,finite,pair0,['wall_thickness'],'A_TO_B');
 assert.ok(ok.preview.engineeringOverrides.length,'strictly lower corrosion control');
 const c=ok.preview.engineeringOverrides.find(c=>c.kind==='wall');
 const out=await approve(S,finite,ok.options,ok.preview,[{id:c.id,action:'source'}]);
 assert.equal(inspectNativeProfile(out.output_text).elements[0].wall,18.3);
});

test('Exact empty owner reuse, blank-template compaction and opaque deletion hold with logical owner custody',async()=>{
 for(const d of [11,14]){
  const T=read('private/Q_V'+d+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'),p=parseSections(T),model=inspectNativeProfile(T),s=restraintIndex(model).get('90').find(r=>r.type===14),start=(s.pointer-1)*24+(s.slot-1)*4,aux=p.sections.get('RESTRANT'),b=aux.slice(start+4,start+8),pair=[['90','90']];
  const empty=parseSections(T);empty.lines.splice(empty.headers.get('RESTRANT')+1+start,4,...b);
  const E=empty.lines.join(empty.eol);
  const z=await setup(T,E,pair,['nodeAttachments'],'A_TO_B'),add=z.preview.engineeringOverrides.find(c=>c.actions.includes('add'));assert.ok(add);
  const r=await approve(T,E,z.options,z.preview,[{id:add.id,action:'add'}]);assert.equal(r.restraintUndo.control.oldCount,r.restraintUndo.control.newCount);assert.equal(r.slotChanges[0].oldPointer,s.pointer);assert.equal(r.slotChanges[0].ownerElement,s.ownerElements[0].element);assert.equal(restraintIndex(inspectNativeProfile(r.output_text)).get('90')[0].type,14);assert.deepEqual(r.restraintUndo.pointerEdits,[]);assert.equal(r.undoSha256,await shaText(E));
  const clean=await setup(E,T,pair,['nodeAttachments'],'A_TO_B'),del=clean.preview.engineeringOverrides.find(c=>c.actions.includes('delete'));assert.ok(del);
  const deleted=await approve(E,T,clean.options,clean.preview,[{id:del.id,action:'delete'}]);assert.equal(deleted.restraintUndo.control.newCount,deleted.restraintUndo.control.oldCount-1);assert.deepEqual(deleted.restraintUndo.opaquePreservation.compacted,[s.pointer]);assert.ok(deleted.restraintUndo.pointerEdits.every(x=>Number.isInteger(x.element)&&Number.isInteger(x.oldPointer)&&Number.isInteger(x.newPointer)));
  for(const [f,v] of [[5,'91'],[3,'1e-400'],[1,'8'],[3,'0x0']]){
   const bad=setNative(T,'RESTRANT',start+4,f,v),z=await setup(E,bad,pair,['nodeAttachments'],'A_TO_B');assert.ok(!z.preview.engineeringOverrides.some(c=>c.actions.includes('delete')));assert.ok(z.preview.rows.some(x=>x.warnings.some(w=>w.includes('opaque native slot')||w.includes('restraint decode unavailable'))));
   const denial=await run('reviewed_transfer_copy',{a:E,b:bad,options:z.options,reviewCopy:{...request(z.preview,[{id:del.id,action:'delete'}]),overridePhase:'preview'}});assert.ok(denial.error);assert.equal(denial.receipt,undefined);
  }
  // A mixed wall + blocked deletion cannot issue any postimage plan.
  const e=model.elements[s.ownerElements[0].element],mapped=[...new Set([e.from,e.to,'90'])].map(n=>[n,n]),bad=setNative(T,'RESTRANT',start+4,3,'1e-400'),src=setWall(E,e.index,6,8);
  const mixed=await setup(src,bad,mapped,['nodeAttachments','wall_thickness'],'A_TO_B'),w=mixed.preview.engineeringOverrides.find(c=>c.kind==='wall'&&c.target.element===e.index);assert.ok(w);
  const denied=await run('reviewed_transfer_copy',{a:src,b:bad,options:mixed.options,reviewCopy:{...request(mixed.preview,[{id:w.id,action:'source'},{id:del.id,action:'delete'}]),overridePhase:'preview'}});assert.ok(denied.error);assert.equal(denied.receipt,undefined);
  const wallOnly=await approve(src,bad,mixed.options,mixed.preview,[{id:w.id,action:'source'}]);assert.deepEqual(parseSections(wallOnly.output_text).sections.get('RESTRANT'),parseSections(bad).sections.get('RESTRANT'));assert.equal(wallOnly.restraintUndo,null);
  const finite=setNative(T,'RESTRANT',start,2,1000),other=setNative(T,'RESTRANT',start,2,2000),zero=setNative(T,'RESTRANT',start,2,0);
  for(const [x,y] of [[finite,zero],[zero,finite]]){const z=await setup(x,y,pair,['nodeAttachments'],'A_TO_B');assert.ok(!z.preview.engineeringOverrides.some(c=>c.actions.includes('replace')));}
  const positive=await setup(finite,other,pair,['nodeAttachments'],'A_TO_B'),c=positive.preview.engineeringOverrides.find(c=>c.actions.includes('replace'));assert.ok(c);const out=await approve(finite,other,positive.options,positive.preview,[{id:c.id,action:'replace'}]);assert.equal(restraintIndex(inspectNativeProfile(out.output_text)).get('90')[0].stiffness,1000);
 }
});

test('Exact mapped endpoint identity and opaque CNODE deny mixed override without blocking independent wall',async()=>{
 for(const d of [11,14]){
  const T=read('private/Q_V'+d+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'),m=inspectNativeProfile(T),r=restraintIndex(m).get('90').find(s=>s.type===14),p=parseSections(T),aux=p.sections.get('RESTRANT'),at=(r.pointer-1)*24+(r.slot-1)*4;
  const remote=Array.from({length:aux.length/4},(_,i)=>i*4).find(i=>Math.floor(i/24)+1!==r.pointer&&Number(aux[i].slice(2,15))===0);
  assert.notEqual(remote,undefined);
  const S=setWall(setNative(T,'RESTRANT',at,4,'.314'),0,6,8),bad=setNative(T,'RESTRANT',remote,5,'9.0D+1'),pairs=[['90','90'],['19','19'],['20','20']];
  for(const [A,B,dir] of [[S,bad,'A_TO_B'],[bad,S,'B_TO_A']]){
   const z=await setup(A,B,pairs,['nodeRestraints','wall_thickness'],dir),wall=z.preview.engineeringOverrides.find(c=>c.kind==='wall');
   assert.ok(wall);assert.ok(!z.preview.engineeringOverrides.some(c=>c.kind==='restraint'));
   const forged={id:JSON.stringify(['slot','90',r.pointer,r.slot,'replace']),action:'replace'};
   for(const selection of [[forged],[{id:wall.id,action:'source'},forged]]){
    const denied=await run('reviewed_transfer_copy',{a:A,b:B,options:z.options,reviewCopy:{...request(z.preview,selection),overridePhase:'preview'}});assert.ok(denied.error);assert.equal(denied.receipt,undefined);
   }
   const copy=await approve(A,B,z.options,z.preview,[{id:wall.id,action:'source'}]);assert.equal(copy.undoSha256,await shaText(bad));assert.deepEqual(parseSections(copy.output_text).sections.get('RESTRANT'),parseSections(bad).sections.get('RESTRANT'));
   save('r06-unrelated-wall-'+d+'-'+dir,copy);
  }
  for(const token of ['0x13','0b10011','1.9E+1','19']){
   const B=setNative(T,'ELEMENTS',0,0,token),z=await setup(S,B,[['19','19'],['20','20']],['wall_thickness'],'A_TO_B');
   assert.equal(!!z.preview.engineeringOverrides.length,['1.9E+1','19'].includes(token),token);
  }
 }
});

test('Exact scientific wall source, custom and downstream inherited origin serialize without rounding',async()=>{
 for(const d of [11,14]){
  const T=read('private/Q_V'+d+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'),zero=setWall(T,0,8,0),tiny=setWall(zero,0,6,'1.2345678E-6'),pairs=[['19','19'],['20','20']];
  const z=await setup(tiny,zero,pairs,['wall_thickness'],'A_TO_B'),c=z.preview.engineeringOverrides.find(x=>x.kind==='wall');assert.ok(c);
  for(const sel of [{id:c.id,action:'source'},{id:c.id,action:'custom',value:'0.0000012345678'}]){
   const out=await approve(tiny,zero,z.options,z.preview,[sel]);assert.equal(inspectNativeProfile(out.output_text).elements[0].wall,.0000012345678);assert.equal(out.undoSha256,await shaText(zero));save('r07-scientific-'+d+'-'+sel.action,out);
  }
  const inherited=setWall(setWall(tiny,1,8,0),1,6,'-1.0101'),src=setWall(inherited,0,6,8),x=await setup(src,inherited,pairs,['wall_thickness'],'A_TO_B'),v=x.preview.engineeringOverrides.find(c=>c.kind==='wall');assert.ok(v);
  const out=await approve(src,inherited,x.options,x.preview,[{id:v.id,action:'source'}]);assert.equal(inspectNativeProfile(out.output_text).elements[1].wall,.0000012345678);assert.equal(out.undoSha256,await shaText(inherited));save('r07-inherited-'+d,out);
 }
});
