// Compute exactly the existing source review, away from the UI thread.
import {buildPipelineReview,buildReviewCanvasModel} from './core.mjs';
self.onmessage=({data:{input,token}})=>{
 try{
  const review=buildPipelineReview(input);
  self.postMessage({token,review,native:buildReviewCanvasModel(review.output)});
 }catch(error){self.postMessage({token,error:error.message||String(error)});}
};
