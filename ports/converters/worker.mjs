import {convertRoute} from './core.mjs';
self.onmessage=async ({data})=>{
  try{
    const result=await convertRoute(data.route,data.bytes,data.name,data.options||{});
    self.postMessage({id:data.id,result});
  }catch(error){self.postMessage({id:data.id,error:error?.message||String(error)});}
};
