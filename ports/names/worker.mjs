import * as core from './core.mjs';
const allowed=new Set(['loadNameSource','generateNormal','validateNormal','generateNodal','validateNodal','cleanupCsv','normalApprovalSet']);
self.onmessage=async({data:{operation,args}})=>{
 try{if(!allowed.has(operation))throw Error('UNSUPPORTED_OPERATION');const result=await core[operation](...args);self.postMessage({result});}
 catch(e){self.postMessage({error:e.message||String(e)});}
};
