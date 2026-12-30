import {buildXmlBuilder} from './builder.mjs';
self.onmessage=({data})=>{
 const {token,tables,options}=data;
 try{self.postMessage({token,phase:'started'});self.postMessage({token,result:buildXmlBuilder(tables,options)});}
 catch(error){self.postMessage({token,error:error?.message??String(error)});}
};
