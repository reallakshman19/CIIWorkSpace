// Reviewed candidate selection is explicit, one-to-one, and separate from registration.
export const pairKey=(a,b)=>JSON.stringify([String(a),String(b)]);
export function selectUniqueReviewed(rows,existing=[]){
 const a=new Set(existing.map(p=>String(p.nodeA))),b=new Set(existing.map(p=>String(p.nodeB)));
 const byA=new Map(),byB=new Map(),unique=new Map(),existingKeys=new Set(existing.map(p=>pairKey(p.nodeA,p.nodeB)));
 for(const p of rows){if(p.nodeA==null||p.nodeB==null)continue;const x=String(p.nodeA),y=String(p.nodeB),k=pairKey(x,y);if(unique.has(k))continue;unique.set(k,p);byA.set(x,(byA.get(x)??0)+1);byB.set(y,(byB.get(y)??0)+1);}
 const accepted=[],held=[];
 for(const p of unique.values()){const x=String(p.nodeA),y=String(p.nodeB);if(existingKeys.has(pairKey(x,y)))continue;if(a.has(x)||b.has(y)||byA.get(x)>1||byB.get(y)>1){held.push(p);continue;}accepted.push({...p,nodeA:x,nodeB:y});a.add(x);b.add(y);}
 return {accepted,held};
}
export function candidateLinks(receipt,pairs,anchors,excluded=new Set()){
 const seen=new Set(pairs.map(p=>pairKey(p.nodeA,p.nodeB)));
 const out=[];
 for(const h of anchors){const k=pairKey(h.source,h.target);out.push({nodeA:String(h.source),nodeB:String(h.target),kind:'anchor',key:k,status:'Registration anchor'});seen.add(k);}
 for(const r of receipt?.candidates?.rows??[]){
  const y=r.target??r.nearest?.target;if(y==null)continue;const k=pairKey(r.source,y);
  if(seen.has(k)||excluded.has(k))continue;
  out.push({nodeA:String(r.source),nodeB:String(y),kind:'candidate',key:k,status:r.status,eligible:r.status==='COORDINATE_NEAR_CANDIDATE',distance:r.distance});
 }
 return out;
}
export function reviewedCandidates(receipt,pairs,anchors,excluded){
 const links=candidateLinks(receipt,pairs,anchors,excluded);
 const currentRows=new Map((receipt?.candidates?.rows??[]).map(r=>[pairKey(r.source,r.target),r]));
 // Unregistered/ambiguous anchor references remain visible and manually reviewable;
 // bulk confirmation uses current, unique candidate evidence only.
 return selectUniqueReviewed(links.filter(q=>!excluded?.has(q.key)&&(q.eligible||q.kind==='anchor'&&['OWNER_ANCHOR_EXPERIMENT','COORDINATE_NEAR_CANDIDATE'].includes(currentRows.get(q.key)?.status))),pairs);
}
export const mappingSvg=id=>'<svg id="'+id+'" class="mapping-links" aria-label="Mapping connections"><path data-link="confirmed"/><path data-link="pending"/><path data-link="dragging"/><g data-review-links></g><g data-edge-continuations></g><circle data-drop-ring r="9" visibility="hidden"/><text data-drop-label visibility="hidden"/></svg>';
