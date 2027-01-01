import {runGraphReport} from './operators.mjs';
self.onmessage=async({data})=>{try{const result=await runGraphReport(data.text,data.template,{onStage:s=>self.postMessage({id:data.id,stage:s})});self.postMessage({id:data.id,result})}catch(e){self.postMessage({id:data.id,error:e.message??String(e)})}};
