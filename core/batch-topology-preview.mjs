import {shaText,inspectNativeProfile} from './native-profile.mjs';
export const BATCH_KINDS=Object.freeze(['SAME_CLASS_SPATIAL_ORDER_REVIEW','MIXED_CLASS_SPATIAL_ORDER_REVIEW','COMPONENT_SUPERPOSITION_OVERLAP_REVIEW','REDUCER_DIAMETER_OUTLIER_REVIEW']);
export const batchEligible=q=>typeof q?.id==='string'&&BATCH_KINDS.includes(q.kind);
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export async function batchTopologyPreview(text,{sourceSha,candidateIds,explicit=false,inspect,preview,max=10}={}){
 if(!explicit)throw Error('Explicit batch selection required');
 if(await shaText(text)!==sourceSha)throw Error('Stale batch source');
 if(!Array.isArray(candidateIds)||!candidateIds.length||candidateIds.length>max||new Set(candidateIds).size!==candidateIds.length||candidateIds.some(x=>typeof x!=='string'))throw Error('Select 1–'+max+' unique current proposal IDs');
 const initial=await inspect(text),byId=new Map(initial.issues.filter(batchEligible).map(q=>[q.id,q]));
 const applied=[],skipped=[],actions=[];let current=text,currentSha=sourceSha,report=initial;
 for(const id of candidateIds){
  const original=byId.get(id);if(!original){skipped.push({id,reason:'Not a supported current bounded topology proposal'});continue;}
  const found=report.issues.find(q=>q.id===id&&batchEligible(q));
  // Never reuse an ID whose physical candidate has changed after an earlier step.
  if(!found||canonical(found)!==canonical(original)){skipped.push({id,reason:'Candidate changed after preceding proposal; review separately'});continue;}
  try{
   const r=await preview(current,report,found,currentSha);
   if(!r?.output_text||r.source_sha256!==currentSha||r.post_sha256!==await shaText(r.output_text)||r.post_sha256===currentSha||r.write_authority!=='REVIEW_ONLY')throw Error('Native preview custody not verified');
   const post=inspectNativeProfile(r.output_text);if(!post.ok||!post.geometryOk)throw Error('Native postimage not admitted');
   const next=await inspect(r.output_text); // fresh exact postimage report before accepting any step
   if(next.input_sha256!==r.post_sha256)throw Error('Postimage diagnosis SHA mismatch');
   const {output_text,...receipt}=r;
   applied.push({id,...receipt});actions.push(...(r.actions??[]));current=output_text;currentSha=r.post_sha256;report=next;
  }catch(e){skipped.push({id,reason:e.message||String(e)});}
 }
 const warning=skipped.length?'Some requested proposals were not compatible; retained unchanged and itemized.':'All selected proposals independently previewed.';
 const result={kind:'batch-topology-review',status:applied.length?'BATCH_REVIEW_PREVIEW':'BATCH_REVIEW_NO_CHANGE',source_sha256:sourceSha,post_sha256:currentSha,actions,applied,skipped,warning,write_authority:'REVIEW_ONLY',engineeringHold:applied.some(a=>a.engineeringHold===true),selectedCount:candidateIds.length};
 if(applied.length)result.output_text=current;
 return result;
}
