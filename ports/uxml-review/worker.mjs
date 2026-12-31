import {discover,preview,exportCopy} from './core.mjs';
import {intervalReview} from './intervals.mjs';
self.onmessage=async({data})=>{
 const {id,kind,args}=data;
 try{
  const task={discover,preview,exportCopy,intervalReview}[kind];if(!task)throw Error('Unknown UXML review operation');
  self.postMessage({id,result:await task(...args)});
 }catch(e){self.postMessage({id,error:e.message??String(e)})}
};
