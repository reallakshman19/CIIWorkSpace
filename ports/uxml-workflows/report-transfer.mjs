// UI transport only. The canonical workflow result and artifact hashes have
// already been computed in the worker. Send only the report download payloads
// and bounded previews, not the intermediate evidence tables.
export function reportDownloadView(run){
 const outputs=Object.create(null);
 for(const [id,artifact] of Object.entries(run.outputs)){
  if(artifact.kind!=='evidence.report')continue;
  const {csv,uxml,xlsxBase64,...meta}=artifact.data;
  // Blobs are immutable, structured-cloneable handles, allowing the browser
  // to avoid materializing large export strings or decoding XLSX on the UI thread.
  const xlsx=xlsxBase64?new Blob([Uint8Array.from(atob(xlsxBase64),c=>c.charCodeAt(0))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}):null;
  outputs[id]={...artifact,data:{...meta,csv:new Blob([csv],{type:'text/csv'}),uxml:new Blob([uxml],{type:'application/xml'}),xlsx}};
 }
 return {...run,outputs};
}
