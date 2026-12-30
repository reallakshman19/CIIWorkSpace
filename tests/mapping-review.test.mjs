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
test('Pinned S1/T benchmark matching 57 and 1619 nodes: two reviewed anchors, 41 total eligible, 16 remain explicit review',async()=>{
 const {readFileSync}=await import('node:fs'),{shaText}=await import('../core/native-profile.mjs'),{run}=await import('./worker-smoke.mjs');
 const a=readFileSync(new URL('../benchmarks/method-c/S1.CII',import.meta.url),'utf8'),b=readFileSync(new URL('../benchmarks/method-c/T.CII',import.meta.url),'utf8');
 const h={sourceSha:await shaText(a),targetSha:await shaText(b)};
 assert.equal(h.sourceSha,'9a9cb14db4c13f5aac41cc74a60e7e528722eb5003d09f07192762ab6bfb1a2b');
 assert.equal(h.targetSha,'abfa3ffc9281fe75d4170b2d885d554cb1f120dadedae7c7ab609548b63cc060');
 const pairs=[{nodeA:'4960',nodeB:'1060',...h},{nodeA:'3870',nodeB:'870',...h}];
 const anchors=[...pairs].reverse().map(p=>({source:p.nodeA,target:p.nodeB,...h}));
 const q=await run('compareC',{a,b,options:{anchors,pairs,tolerance:{x:100,y:100,z:100}}});
 assert.equal(q.error,undefined);const r=q.receipt;
 assert.equal(r.candidates.rows.length,57);assert.ok(Math.abs(r.transform.separationMismatchMm-.5699872506957036)<1e-6);
 assert.deepEqual(r.candidates.counts,{COORDINATE_NEAR_CANDIDATE:39,OWNER_ANCHOR_EXPERIMENT:2,MISSING_TARGET_NODE_BUT_ALIGNED_SEGMENT:5,OUTSIDE_TOLERANCE:11});
 const reviewed=reviewedCandidates(r,pairs,anchors,new Set());assert.equal(reviewed.accepted.length,39);assert.equal(reviewed.held.length,0);
 assert.equal(new Set([...pairs,...reviewed.accepted].map(x=>x.nodeA)).size,41);
 const reversed=await run('compareC',{a,b,options:{anchors:[...anchors].reverse(),pairs,tolerance:{x:100,y:100,z:100}}});
 assert.equal(reversed.error,undefined);assert.match(reversed.receipt.transform.status,/TWIST_UNDETERMINED/);assert.equal(reversed.receipt.candidates.counts.COORDINATE_NEAR_CANDIDATE,42);
});

test('compare warning references retain exact A/B attachment and member authority',async()=>{
 const {normalizeIssue}=await import('../core/review-contract.mjs');
 const a=normalizeIssue('compare',{kind:'UNMAPPED_ATTACHMENT_A',node:'4960'});
 assert.deepEqual(a.refs.map(({side,kind,id})=>({side,kind,id})),[{side:'A',kind:'node',id:'4960'}]);
 const b=normalizeIssue('compare',{kind:'UNMAPPED_ATTACHMENT_B',node:'1060'});
 assert.deepEqual(b.refs.map(r=>r.side),['B']);
 const e=normalizeIssue('compare',{kind:'MEMBER_CORRESPONDENCE_UNASSESSED',elementA:0,elementB:17});
 assert.deepEqual(e.refs.map(({side,kind,id})=>({side,kind,id})),[{side:'A',kind:'element',id:'0'},{side:'B',kind:'element',id:'17'}]);
 assert.equal(normalizeIssue('compare',{kind:'UNQUALIFIED',node:'1060'}).refs[0].side,undefined);
});
