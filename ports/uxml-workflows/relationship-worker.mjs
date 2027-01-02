import {openRelationshipSession} from './relationships.mjs';
import {navisReviewedReport} from './operators.mjs';
let session=null,graphText=null;
self.onmessage=async({data})=>{try{let result;if(data.kind==='open'){session=null;graphText=data.text;session=await openRelationshipSession(data.text,data.recipe);result=session.page(data.page)}
else{if(!session)throw Error('No live relationship run');if(data.kind==='page')result=session.page(data.args);else if(data.kind==='inspect')result=session.inspect(data.args.a,data.args.b);else if(data.kind==='decide')result=await session.decide(data.args);else if(data.kind==='receipt')result=session.receipt();else if(data.kind==='navisReport')result=await navisReviewedReport(graphText,session,data.args);else throw Error('Unknown relationship operation')}
self.postMessage({id:data.id,result})}catch(e){self.postMessage({id:data.id,error:e.message??String(e)})}};
