import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPipelineReview,buildReviewCanvasModel,SAMPLE_TABLE_1,SAMPLE_TABLE_2,SAMPLE_TABLE_3,SAMPLE_TABLE_1_MULTISHEET,SAMPLE_TABLE_2_PASTE_MULTISHEET,SAMPLE_TABLE_3_PASTE_MULTISHEET,parseListPastes} from '../ports/pipeline/core.mjs';
test('Pipeline background worker emits cloneable exact review and canvas for both source sample modes; failure stays explicit',async()=>{
 let response;globalThis.self={postMessage:r=>{response=structuredClone(r)}};
 await import('../ports/pipeline/review-worker.mjs');
 const raw=parseListPastes({table1Text:SAMPLE_TABLE_1_MULTISHEET,table2Paste:SAMPLE_TABLE_2_PASTE_MULTISHEET,table3Paste:SAMPLE_TABLE_3_PASTE_MULTISHEET});
 const inputs=[{table1Text:SAMPLE_TABLE_1,table2Text:SAMPLE_TABLE_2,table3Text:SAMPLE_TABLE_3},{mode:'profile',table1Text:SAMPLE_TABLE_1_MULTISHEET,profileRaw:raw}];
 for(const [token,input] of inputs.entries()){
  const before=JSON.stringify(input),ref=buildPipelineReview(input);
  self.onmessage({data:{input,token}});
  assert.equal(response.token,token);assert.deepEqual(response.review,structuredClone(ref));
  assert.deepEqual(response.native,buildReviewCanvasModel(ref.output));assert.equal(JSON.stringify(input),before);
  assert.equal(response.review.exportAllowed,false);
 }
 self.onmessage({data:{input:{table1Text:'A'},token:3}});
 assert.equal(response.token,3);assert.match(response.error,/requires at least two/);assert.equal(response.review,undefined);
 delete globalThis.self;
});
