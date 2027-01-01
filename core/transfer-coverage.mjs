// Accounting only: uses the existing exact whole-member admission result.
// Unmapped or unselected members remain visible warnings, never substitute carriers.
const id=v=>String(v),key=(a,b)=>JSON.stringify([a,b]);
const length=e=>Array.isArray(e?.delta)&&e.delta.every(Number.isFinite)?Math.hypot(...e.delta):null;
const value=(e,k)=>e?.engineeringProperties?.[k]?.value??null;
const witness=(e,k)=>e?.engineeringProperties?.[k]?.status??null;
export function transferCoverage(a,b,pairs,possible,selected=[],direction='A_TO_B'){
 const forward=direction==='A_TO_B',from=forward?a:b,to=forward?b:a,targetId=forward?'elementB':'elementA';
 const map=new Map(pairs.map(p=>[id(forward?p.nodeA:p.nodeB),id(forward?p.nodeB:p.nodeA)]));
 const chosen=new Set(selected.map(p=>key(p.elementA,p.elementB))),bySource=new Map(),targetByIndex=new Map(to.elements.map(e=>[e.index,e]));
 // A-direction admission is symmetric for endpoint uniqueness. A reverse ambiguous
 // match can contain several target alternatives; retain all actual source members.
 for(const p of possible){const sourceIds=forward?[p.elementA]:p.elementB==null?p.targetAlternatives??[]:[p.elementB];for(const e of sourceIds){if(!bySource.has(e))bySource.set(e,[]);bySource.get(e).push(p);}}
 const rows=from.elements.map(e=>{
  const x=map.get(id(e.from))??null,y=map.get(id(e.to))??null,hits=bySource.get(e.index)??[],p=hits.length===1?hits[0]:null;
  const singular=p?.status==='UNIQUE_ENDPOINT_MEMBER_REVIEW',q=singular?targetByIndex.get(p[targetId]):null,selectedForReview=!!singular&&chosen.has(key(p.elementA,p.elementB));
  const status=x===null||y===null?'ENDPOINT_MAPPING_UNASSESSED_WARNING':selectedForReview?'SELECTED_FOR_PROPERTY_REVIEW':q?'UNIQUE_WHOLE_MEMBER_AVAILABLE':hits.some(h=>h.status==='AMBIGUOUS_MEMBER_HOLD'||h.status==='TARGET_MEMBER_REUSE_HOLD')||hits.length>1?'AMBIGUOUS_OR_REUSED_MEMBER_WARNING':'NO_WHOLE_MEMBER_WARNING';
  const alternatives=[...new Set(hits.flatMap(r=>forward?r.targetAlternatives??[]:[r.elementA]))];
  const L=length(e),Lt=length(q),beforeOd=value(q,'diameter'),proposedOd=value(e,'diameter'),beforeWall=value(q,'wall_thickness'),proposedWall=value(e,'wall_thickness');
  return {sourceSide:forward?'A':'B',targetSide:forward?'B':'A',sourceElement:e.index,sourceNodes:[id(e.from),id(e.to)],mappedTargetNodes:[x,y],targetElement:q?.index??null,targetNodes:q?[id(q.from),id(q.to)]:null,targetAlternatives:alternatives,orientation:q?(id(q.from)===x&&id(q.to)===y?'FORWARD':'REVERSED'):null,sourceLengthMm:L,targetLengthMm:Lt,signedLengthDeltaMm:L!==null&&Lt!==null?L-Lt:null,proposedOdMm:proposedOd,beforeOdMm:beforeOd,proposedWallMm:proposedWall,beforeWallMm:beforeWall,sourceOdState:witness(e,'diameter'),targetOdState:witness(q,'diameter'),sourceWallState:witness(e,'wall_thickness'),targetWallState:witness(q,'wall_thickness'),status,selectedForReview,writeAuthority:'NONE'};
 });
 const counts={};for(const r of rows)counts[r.status]=(counts[r.status]??0)+1;
 return {schema:'cii-transfer-member-coverage-v1',direction,sourceMemberCount:rows.length,uniqueSourceMemberCount:new Set(rows.map(r=>r.sourceElement)).size,selectedMemberCount:rows.filter(r=>r.selectedForReview).length,counts,rows,writeAuthority:'NONE'};
}
export function coverageSummary(coverage){const {rows,...summary}=coverage;return summary;}
