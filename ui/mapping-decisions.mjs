// Physical identity and review decisions, not native transfer authority.
const str=v=>String(v);
const key=(a,b)=>JSON.stringify([str(a),str(b)]);
const pairOf=(p)=>[str(p.nodeA),str(p.nodeB)];
const anchorOf=(h)=>[str(h.source),str(h.target)];
const conflict=(a,b,c,d)=>(a===c||b===d)&&(a!==c||b!==d);
export function conflictingReview(a,b,pairs,anchors){
 const x=str(a),y=str(b);
 return [...pairs.map(pairOf),...anchors.map(anchorOf)].find(([c,d])=>conflict(x,y,c,d))??null;
}
export function rejectMapping(pairs,anchors,excluded,a,b){
 const k=key(a,b);
 return {pairs:pairs.filter(p=>key(...pairOf(p))!==k),anchors:anchors.filter(h=>key(...anchorOf(h))!==k),excluded:new Set([...excluded,k])};
}
// Editing a dual-role pair must not leave an old anchor or approval behind.
// An explicit re-confirmation of an exact excluded pair removes that rejection.
export function editMapping({pairs,anchors,excluded,selected,a,b,sourceSha,targetSha}){
 const x=str(a),y=str(b),old=key(selected.nodeA,selected.nodeB),next=key(x,y);
 const oldPair=pairs.find(p=>key(...pairOf(p))===old),oldAnchor=anchors.find(h=>key(...anchorOf(h))===old);
 const restPairs=pairs.filter(p=>key(...pairOf(p))!==old);
 const restAnchors=anchors.filter(h=>key(...anchorOf(h))!==old);
 const other=conflictingReview(x,y,restPairs,restAnchors);
 if(other)return {conflict:other};
 if(selected.kind!=='anchor'||oldPair){
  if(!restPairs.some(p=>key(...pairOf(p))===next))restPairs.push({nodeA:x,nodeB:y,sourceSha,targetSha,origin:'REVIEWED_EDIT'});
 }
 if(selected.kind==='anchor'||oldAnchor){
  // Keep the anchor's original order (first-anchor datum is meaningful).
  const at=anchors.findIndex(h=>key(...anchorOf(h))===old);
  if(!restAnchors.some(h=>key(...anchorOf(h))===next))restAnchors.splice(at<0?restAnchors.length:at,0,{source:x,target:y,sourceSha,targetSha});
 }
 const nextExcluded=new Set(excluded);
 if(old!==next)nextExcluded.add(old);
 nextExcluded.delete(next);
 return {pairs:restPairs,anchors:restAnchors,excluded:nextExcluded};
}
export function restoreExclusions(values,physicalA,physicalB,pairs=[]){
 const confirmed=new Set(pairs.map(p=>key(...pairOf(p)))),valid=new Set();
 for(const k of (Array.isArray(values)?values:[]).slice(0,60000)){
  if(typeof k!=='string'||k.length>=200)continue;
  try{const q=JSON.parse(k);if(Array.isArray(q)&&q.length===2&&q.every(x=>typeof x==='string')&&physicalA.has(q[0])&&physicalB.has(q[1])&&!confirmed.has(key(...q)))valid.add(key(...q));}catch{}
 }
 return valid;
}
export function mappingLedger(receipt,pairs,anchors,excluded,eligible=[]){
 const sourceRows=receipt?.candidates?.rows??[],confirmedBySource=new Map(pairs.map(p=>[str(p.nodeA),p]));
 const anchorBySource=new Map(anchors.map(p=>[str(p.source),p]));
 const eligibleKeys=new Set(eligible.map(p=>key(p.nodeA,p.nodeB)));
 const rows=sourceRows.map(r=>{
  const source=str(r.source),proposal=r.target??r.nearest?.target??null,confirmed=confirmedBySource.get(source),anchor=anchorBySource.get(source);
  const registered=anchor?str(anchor.target):null, candidate=proposal==null?null:str(proposal),candidateKey=candidate==null?null:key(source,candidate);
  const rejected=candidateKey!=null&&excluded.has(candidateKey);
  const disposition=confirmed?'CONFIRMED_REVIEW':rejected?'REJECTED_REVIEW':candidateKey&&eligibleKeys.has(candidateKey)?'AVAILABLE_FOR_REVIEW':'UNRESOLVED_WARNING';
  return {source,originalStatus:r.status,candidate,confirmedTarget:confirmed?str(confirmed.nodeB):null,anchorTarget:registered,disposition,rejectedCandidate:rejected,residualMm:r.residual??null,distanceMm:r.distance??null,sourceWitness:r.sourceWitness??[],alternatives:(r.alternatives??[]).map(p=>({target:str(p.target),distanceMm:p.distance??null,residualMm:p.residual??null,sourceDegree:r.degree??null,targetDegree:p.degree??null,targetWitness:p.targetWitness??[],sourceOd:r.sourceOd??null,targetOd:p.od??null,sourceWall:r.sourceWall??null,targetWall:p.wall??null})),segment:r.segment??null,explanation:r.explanation??null};
 });
 const count={};for(const r of rows)count[r.disposition]=(count[r.disposition]??0)+1;
 const scope=new Set(rows.map(r=>r.source)),anchorReferences=anchors.map(h=>({source:str(h.source),target:str(h.target),inCandidateScope:scope.has(str(h.source)),confirmed:pairs.some(p=>key(...pairOf(p))===key(...anchorOf(h)))}));
 return {schema:'cii-method-c-review-ledger-v1',sourceSha:receipt?.sourceSha??null,targetSha:receipt?.targetSha??null,authority:'REVIEW_ONLY_NO_TRANSFER_AUTHORITY',sourceCount:rows.length,uniqueSourceCount:scope.size,anchorReferenceCount:anchorReferences.length,anchorsWithinSourceCount:anchorReferences.filter(h=>h.inCandidateScope).length,confirmedOutsideCandidateScope:pairs.filter(p=>!scope.has(str(p.nodeA))).map(p=>({source:p.nodeA,target:p.nodeB})),counts:count,anchorReferences,rows};
}
