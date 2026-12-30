// Read-only direct member correspondence from explicit selected node ledger.
// Never infer intermediate nodes, split components or transfer writer authority.
const k=(a,b)=>[String(a),String(b)].sort().join('|');
export function geometryFromConfirmedPairs(a,b,pairs){const map=new Map(pairs.map(p=>[String(p.nodeA),String(p.nodeB)])),bByPair=new Map(),usedB=new Set(),intervals=[],unassessed=[];
 for(const e of b.elements){const key=k(e.from,e.to);if(!bByPair.has(key))bByPair.set(key,[]);bByPair.get(key).push(e)}
 for(const e of a.elements){const from=map.get(e.from),to=map.get(e.to);if(!from||!to){unassessed.push({kind:'MEMBER_ENDPOINT_MAPPING_UNASSESSED',elementA:e.index,from:e.from,to:e.to});continue}const hit=bByPair.get(k(from,to))??[];if(hit.length!==1){unassessed.push({kind:hit.length?'MANUAL_MEMBER_AMBIGUOUS':'MANUAL_MEMBER_NOT_FOUND',elementA:e.index,targetNodes:[from,to],alternatives:hit.map(z=>z.index)});continue}const q=hit[0];if(usedB.has(q.index)){unassessed.push({kind:'MANUAL_MEMBER_TARGET_REUSE',elementA:e.index,elementB:q.index});continue}usedB.add(q.index);const L=Math.hypot(...e.delta),Lb=Math.hypot(...q.delta);intervals.push({elementA:e.index,fromA:e.from,toA:e.to,lengthMm:L,status:'CONFIRMED_ENDPOINT_MEMBER_REVIEW',lengthBmm:Lb,signedLengthDeltaMm:Lb-L,covers:[{elementB:q.index,targetFrom:q.from,targetTo:q.to,orientation:q.from===from&&q.to===to?'FORWARD':'REVERSED'}],authority:'USER_MAPPING_REVIEW_ONLY'})}
 return {pairs,intervals,unassessed,authority:'READ_ONLY_CONFIRMED_PAIR_REVIEW'}
}
