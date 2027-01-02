// UI transport only. The canonical workflow result and artifact hashes have
// already been computed in the worker. Send only the report download payloads
// and bounded previews, not the intermediate evidence tables.
import {parseDelimited} from '../workflow-templates/table-source.mjs';
import {normalizedPartText} from './normalized-family.mjs';
const blob64=(v,type)=>v?new Blob([Uint8Array.from(atob(v),c=>c.charCodeAt(0))],{type}):null;
function normalizedView(data){
 const {csv,uxml,xlsxBase64,csvParts,...meta}=data,parts=csvParts.map(p=>({name:p.name,rowCount:p.rowCount,sha:p.sha,blob:new Blob([normalizedPartText(data,p)],{type:'text/csv'})}));
 // Construct a compact page index in the worker, not thousands of DOM rows
 // or giant witness lists on the UI thread. Group boundaries align pages.
 const isWitness=data.header.grain==='NORMALIZED_FAMILY_WITNESSES_V1',index=[],groups=Object.create(null),chunks=[],encoder=new TextEncoder();let page=[],group=null,offset=0;
 function flush(){if(!page.length)return;const bytes=encoder.encode(JSON.stringify(page)),i=index.length;index.push([offset,offset+bytes.length]);chunks.push(bytes);offset+=bytes.length;
  if(isWitness){const span=groups[group]??{start:i,count:0,rows:0};span.count++;span.rows+=page.length;groups[group]=span}page=[]}
 for(const part of csvParts){const rows=parseDelimited(normalizedPartText(data,part),',').rows;for(const row of rows.slice(1)){const g=isWitness?row[0]:null;if(page.length&&(page.length===50||g!==group))flush();group=g;page.push(row)}}flush();
 return {...meta,csv:parts.length===1?parts[0].blob:null,csvParts:parts,uxml:new Blob([uxml],{type:'application/xml'}),xlsx:blob64(xlsxBase64,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),navigation:{index,groups,blob:new Blob(chunks,{type:'application/json'})}};
}
export function reportDownloadView(run){
 const outputs=Object.create(null);let normalizedPackage=null;
 for(const [id,artifact] of Object.entries(run.outputs)){
  if(artifact.kind==='evidence.family.bundle'){
   if(normalizedPackage)throw Error('Only one normalized family package can be displayed per run');
   const b=artifact.data;normalizedPackage={artifactSha:artifact.sha,manifest:b.manifest,csvZipSha:b.csvZipSha,workbookSha:b.workbookSha,csvZip:blob64(b.csvZipBase64,'application/zip'),workbook:blob64(b.workbookBase64,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')};
   for(const [name,data] of Object.entries(b.reports)){if(outputs[name]||Object.hasOwn(run.outputs,name))throw Error('Normalized output name conflicts with a workflow output');outputs[name]={kind:'evidence.report',sha:artifact.sha,data:normalizedView(data)}}
   continue;
  }
  if(artifact.kind!=='evidence.report')continue;
  const {csv,uxml,xlsxBase64,...meta}=artifact.data;
  // Blobs are immutable, structured-cloneable handles, allowing the browser
  // to avoid materializing large export strings or decoding XLSX on the UI thread.
  const xlsx=blob64(xlsxBase64,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  outputs[id]={...artifact,data:{...meta,csv:new Blob([csv],{type:'text/csv'}),uxml:new Blob([uxml],{type:'application/xml'}),xlsx}};
 }
 return {...run,outputs,...(normalizedPackage?{normalizedPackage}:{})};
}
