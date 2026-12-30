// Bounded candidate-ledger scale only; not full native import or engineering writing.
import assert from 'node:assert/strict';
import {transferMemberCandidates,transferMappingCandidates} from '../core/transfer-preview.mjs';
for(const n of [10000,50000]){
 const build=(delta)=>({elements:Array.from({length:n},(_,i)=>({index:i,from:String(i+1+delta),to:String(i+2+delta),delta:[1000,0,0]}))});
 const a=build(0),b=build(100000),pairs=Array.from({length:n+1},(_,i)=>({nodeA:String(i+1),nodeB:String(i+100001),status:'REVIEW_ONLY'})),receipt={method:'A',write_authority:'NONE',geometry:{pairs}};
 const t=performance.now(),selected=transferMappingCandidates(receipt),members=transferMemberCandidates(a,b,selected),ms=Math.round(performance.now()-t);
 assert.equal(members.length,n);assert.ok(members.every(x=>x.status==='UNIQUE_ENDPOINT_MEMBER_REVIEW'));assert.equal(new Set(members.map(x=>x.elementB)).size,n);
 console.log(JSON.stringify({elementsPerSide:n,physicalPairReviewCandidates:selected.length,uniqueMemberReviewCandidates:members.length,ms,rssMiB:Math.round(process.memoryUsage().rss/1048576),writeAuthority:'NONE'}));
}
