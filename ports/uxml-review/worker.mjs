import {discover,preview,exportCopy} from './core.mjs';
self.onmessage=async({data})=>{
 const {id,kind,args}=data;
 try{
  const task={discover,preview,exportCopy}[kind];if(!task)throw Error('Unknown UXML review operation');
  self.postMessage({id,result:await task(...args)});
 }catch(e){self.postMessage({id,error:e.message??String(e)})}
};
