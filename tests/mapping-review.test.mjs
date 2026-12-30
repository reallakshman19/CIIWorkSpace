import {test} from 'node:test';
import assert from 'node:assert/strict';
import {candidateLinks,reviewedCandidates,selectUniqueReviewed,pairKey} from '../ui/mapping-review.mjs';
const candidate=(a,b,status='COORDINATE_NEAR_CANDIDATE')=>({source:String(a),target:String(b),status,distance:0});
test('57 candidates including two anchors yield 57 unique mappings, not 59',()=>{
 const rows=Array.from({length:57},(_,i)=>candidate(i+1,i+101)),receipt={candidates:{rows}};
 const anchors=[{source:'1',target:'101'},{source:'2',target:'102'}],pairs=[{nodeA:'1',nodeB:'101'}];
 const q=reviewedCandidates(receipt,pairs,anchors,new Set());assert.equal(q.accepted.length,56);
 assert.equal(q.held.length,0);assert.equal(new Set([...pairs,...q.accepted].map(x=>x.nodeA)).size,57);
});
test('ambiguous, outside tolerance, segment-only, removed and reused targets do not get bulk confirmation',()=>{
 const rows=[candidate(1,11),candidate(2,11),candidate(3,13,'AMBIGUOUS'),candidate(4,14,'OUTSIDE_TOLERANCE'),{source:'5',target:null,nearest:{target:'15'},status:'MISSING_TARGET_NODE_BUT_ALIGNED_SEGMENT'},candidate(6,16),candidate(7,17)];
 const excluded=new Set([pairKey(7,17)]),r={candidates:{rows}},pairs=[{nodeA:'8',nodeB:'16'}];
 assert.equal(candidateLinks(r,pairs,[],excluded).length,6);
 const q=reviewedCandidates(r,pairs,[],excluded);assert.equal(q.accepted.length,0);assert.equal(q.held.length,3);
});
test('bulk selection skips all contested rows rather than guessing first and deduplicates exact overlaps',()=>{
 const q=selectUniqueReviewed([{nodeA:'1',nodeB:'2'},{nodeA:'1',nodeB:'2'},{nodeA:'3',nodeB:'4'},{nodeA:'5',nodeB:'4'}]);
 assert.deepEqual(q.accepted,[{nodeA:'1',nodeB:'2'}]);assert.equal(q.held.length,2);
});

test('Names writer bridge exports only unambiguous changed names, never raw restraints or missing names',async()=>{
 const {reviewedNameRows}=await import('../ui/transfer-preview-view.mjs');
 const base={property:'nodeName',status:'PROPOSED_REVIEW_ONLY',before:{value:'OLD'},proposed:{value:'NEW'},target:{node:'100'}};
 assert.deepEqual(reviewedNameRows({rows:[base,{...base,status:'WARNING_REVIEW_ONLY'},{...base,property:'nodeAttachments'},{...base,proposed:{value:'=unsafe'}},{...base,status:'UNCHANGED'}]}),[['OLD','100','NEW']]);
});
