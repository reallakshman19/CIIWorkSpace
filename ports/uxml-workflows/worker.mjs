import {buildEvidenceGraph,readEvidenceGraph,inspectGraphInput,graphSource} from './graph.mjs';
self.onmessage=async({data})=>{
 try{
  const {id,kind}=data;let result;
  if(kind==='inspect'){const r=await inspectGraphInput(data.bytes,data.format,data.sheet,data.delimiter,data.storage,data.tableLayout,{previewOnLayoutError:true});result={sheets:r.sheets,columns:r.columns,root:r.root,namespace:r.namespace,xmlUnits:r.xmlUnits,xmlKind:r.xmlKind,jsonRoot:r.jsonRoot,bundle:r.bundle,storage:r.storage,rawElementCount:r.rawElementCount,rowCount:r.rowCount??r.rows?.length,diagnosticCount:r.diagnostics?.length,layoutPreview:r.layoutPreview,layoutError:r.layoutError}}
  else if(kind==='build'){const sources=await Promise.all(data.sources.map(s=>graphSource(s.bytes,s)));result=await buildEvidenceGraph(sources,data.profile)}
  else if(kind==='reopen')result=await readEvidenceGraph(data.text);
  else throw Error('Unknown evidence graph operation');
  self.postMessage({id,result});
 }catch(e){self.postMessage({id:data.id,error:e.message??String(e)})}
};
