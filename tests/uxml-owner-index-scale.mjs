// Pure graph-index scale regression: valid ownership plus an unlisted native
// claimant affecting only owner 0. A single large owner supports O(1) queries.
import assert from 'node:assert/strict';
import {authoredObject,graphOwnerReview} from '../ports/uxml-review/identity.mjs';
for(const n of [10000,50000]){
 let i=0;const objects=new Map(),add=(collection,id,value,xyz=null)=>{const o={key:'o'+(++i),collection,canonical:true,canonicalId:id,id,value:{id,...value},xyz};objects.set(o.key,o);return o};
 const owners=[],segments=[];
 for(let j=0;j<n;j++){
  const id='C'+j,a='A'+j,b='B'+j,s='S'+j;
  owners.push(add('Components',id,{type:'PIPE',anchorIds:[a,b],segmentIds:[s]}));add('Anchors',a,{componentId:id},[j*3,0,0]);add('Anchors',b,{componentId:id},[j*3+1,0,0]);segments.push(add('Segments',s,{componentId:id,startAnchorId:a,endAnchorId:b}));
 }
 add('Segments','unlisted',{componentId:'C0',startAnchorId:'A0',endAnchorId:'B0',sourceRefs:[{sourceId:'cii-native-index',recordId:'E1'}]});
 const doc={objects,pristine:true,duplicateObjectIds:new Set()};const t=performance.now();
 assert.equal(authoredObject(doc,owners[0]),false);for(let j=1;j<n;j++)assert.equal(authoredObject(doc,owners[j]),true);
 const indexAndLookupsMs=performance.now()-t;const q=performance.now();for(let j=1;j<n;j++)assert.equal(graphOwnerReview(doc,owners[j]),true);
 console.log(JSON.stringify({owners:n,objects:objects.size,heldOwners:1,unrelatedAllowed:n-1,indexAndLookupsMs,repeatLookupMs:performance.now()-q,status:'PASS'}));
}
