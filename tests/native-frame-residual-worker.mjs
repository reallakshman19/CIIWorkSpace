// Ordinary frozen mixed-control replay. Member 0 (19→20) belongs to the
// connected frame containing node 90; member 22 (270→280) is a distinct
// frame in both V11 and V14 ordinary fixtures. Keep both controls. Never
// change the frozen witnesses, or give an affected frame write authority.
import {inspectNativeProfile} from '../core/native-profile.mjs';

const wallId=i=>JSON.stringify(['wall',i]);
const changeWall=(text,i)=>{
 const eol=text.includes('\r\n')?'\r\n':'\n',lines=text.split(eol),k=lines.findIndex(x=>x.trim()==='#$ ELEMENTS')+2+15*i;
 lines[k]=lines[k].slice(0,2)+'8'.padStart(13,' ')+lines[k].slice(15);
 return lines.join(eol);
};
const require=(ok,message)=>{if(!ok)throw Error(message)};
export async function frameResidualExercise(call,{a,b,wall,action,expect,endpoint}){
 const hash=async t=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(!wall){
  for(const t of [a,b]){
   const m=inspectNativeProfile(t),related=m.frames.find(f=>f.nodes.includes('90')),independent=m.frames.find(f=>f.nodes.includes('270'));
   require(related&&independent&&related!==independent&&related.nodes.includes('19')&&related.nodes.includes('20')&&independent.nodes.includes('280'),'Ordinary control frames are not distinct');
   require(m.elements[0]?.from==='19'&&m.elements[0]?.to==='20'&&m.elements[22]?.from==='270'&&m.elements[22]?.to==='280','Ordinary member identity changed');
  }
  a=changeWall(changeWall(a,0),22);
 }
 const h={sourceSha:await hash(a),targetSha:await hash(b)},pairs=(wall?['19','20']:['90','19','20','270','280']).map(n=>({nodeA:n,nodeB:n,...h,confirmed:true}));
 const m=await call('compareC',{a,b,options:{pairs,tolerance:{x:100,y:100,z:100}}});if(!m.receipt)throw Error(m.error);
 const options={...h,mappingReceipt:m.receipt,confirmedPairs:pairs,confirmedMembers:(wall?[0]:[0,22]).map(i=>({elementA:i,elementB:i,confirmed:true})),properties:wall?['wall_thickness']:['wall_thickness','nodeAttachments','nodeRestraints'],acknowledged:true,direction:'A_TO_B'};
 const p=await call('transfer_preview',{a,b,options});if(!p.receipt)throw Error(p.error);
 const cs=p.receipt.engineeringOverrides,c=cs.find(x=>x.kind===(wall?'wall':'restraint')&&x.actions.includes(action));
 const req={previewSha:p.receipt.receiptSha256,overrideAcknowledged:true,commonGlobalAxesReviewed:true};
 const denied=r=>!!r.error&&!r.receipt;
 const plan=s=>call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...req,overrideSelections:s,overridePhase:'preview'}});
 const selection=[{id:c?.id??(wall?wallId(0):JSON.stringify(['slot','90',3,1,action])),action}];
 const build=(s,r)=>call('reviewed_transfer_copy',{a,b,options,reviewCopy:{...req,overrideSelections:s,overridePlanId:r.receipt.overridePlanId}});
 const initial=await plan(selection);
 if(expect==='HOLD'){
  const result={offered:!!c,denied:denied(initial),mixed:false};
  if(!wall){
   const related=cs.find(x=>x.id===wallId(0)&&x.actions.includes('source')),independent=cs.find(x=>x.id===wallId(22)&&x.actions.includes('source'));
   require(independent,'Independent wall control absent');
   require(!!related===!endpoint,'Same-frame wall authority must follow endpoint validity');
   const valid=[{id:independent.id,action:'source'}],relatedSelection=[{id:wallId(0),action:'source'}];
   result.mixed=denied(await plan([...valid,...selection]));
   if(endpoint){
    require(denied(await plan(relatedSelection)),'Forged same-frame wall not denied');
    require(denied(await plan([...valid,...relatedSelection])),'Mixed affected and unaffected walls not atomically denied');
   }
   const positive=await plan(valid);
   require(positive.receipt&&!positive.receipt.output_text,positive.error??'Independent preview leaked output');
   const copy=await build(valid,positive);
   require(copy.receipt?.output_text===changeWall(b,22),'Independent wall copy changed unselected bytes');
   require(copy.receipt.undoSha256===await hash(b),'Independent wall undo differs');
   result.independentExact=true;result.independentUndo=true;result.sameFrameHeld=endpoint;
  }
  return result;
 }
 require(initial.receipt&&!initial.receipt.output_text,initial.error??'Preview leaked output');
 const copy=await build(selection,initial);
 return {offered:!!c,output:copy.receipt?.output_text,undo:copy.receipt?.undoSha256};
}
