// G13 opt-in normalized family export. Legacy report templates are untouched.
// Every group is bound to the exact graph and group key; ordered payload chunks
// preserve JSON values losslessly without putting inventory arrays into cells.
import {AUTHORITY,stableJson,hashBytes} from '../../core/workflow/contracts.mjs';
import {encodeSource,parseDelimited} from '../workflow-templates/table-source.mjs';
import {zip,encode} from '../../vendor/converters/tabs/model-converters/history/archive.js';
const SCHEMA='CIIWorkSpace.NormalizedFamilyExport/1',CHUNK=12000,CSV_BYTES=8*1024*1024,CSV_ROWS=20000;
const summaryFields=['grain','familyRoot','scope','source','memberOccurrences','distinctExactMembers','duplicateRows','reviewRows','structuralCandidateOccurrences','linkedObservationOccurrences','familyScopes','registerOccurrences','observationOccurrences','notes'];
const summaryLabels=['Summary Grain','Family Root','Exact Branch Scope','Source','Member Occurrences','Distinct Exact Members','Duplicate Rows','Review Rows','Members With Structural Candidates','Distinct Scoped Observation Links','Family Scopes (root metadata)','Register Occurrences','Observation Occurrences','Evidence / Exceptions'];
const memberKeys=['groupId','recordKind','ordinal','part','parts','objectId','witnessedPath','payload'];
const memberLabels=['Evidence Group ID','Record Kind','Record Ordinal','Part','Parts','Object ID','Witnessed Path','Exact JSON Chunk'];
const diagKeys=['origin','ordinal','part','parts','code','payload'],diagLabels=['Diagnostic Origin','Diagnostic Ordinal','Part','Parts','Code','Exact JSON Chunk'];
const decFields=new Set(['memberOccurrences','distinctExactMembers','duplicateRows','reviewRows','structuralCandidateOccurrences','linkedObservationOccurrences','familyScopes','registerOccurrences','observationOccurrences','witnessCount','ordinal','part','parts']);
const fields=keys=>keys.map(id=>decFields.has(id)?{id,kind:'decimal',unit:'unitless'}:{id,kind:'text'});
const cell=v=>v===null||v===undefined?{state:'UNKNOWN',value:null,reason:'UNRESOLVED',refs:[]}:{state:'PRESENT',value:String(v),refs:[]};
const row=(id,values,review=[])=>({id,cells:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,cell(v)])),review,lineage:[]});
const table=(keys,rows,grain)=>({schema:'CIIWorkSpace.MacroTable/1',authority:AUTHORITY,fields:fields(keys),rows,diagnostics:[],grain});
const codeSafe=s=>String(s??'').isWellFormed?.()!==false&&String(s??'').length<=CHUNK&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(String(s??''))?s:'[Exact value in evidence payload]';
const safeJson=v=>stableJson(v).replace(/[\ufffe\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16));
function chunks(value){const s=safeJson(value),out=[];for(let pos=0;pos<s.length;){let end=Math.min(pos+CHUNK,s.length);if(end<s.length&&/[\uD800-\uDBFF]/.test(s[end-1]))end--;out.push('j:'+s.slice(pos,end));pos=end}return out}
const pathFor=(id,detail)=>{const p=detail?.path??[{id,kind:null,authority:'SOURCE_OCCURRENCE'}];const full=safeJson(p),direct=safeJson([{id,kind:null,authority:'SOURCE_OCCURRENCE'}]);return full.length<=CHUNK?full:direct.length<=CHUNK?direct:''};
const sKeys=['groupId',...summaryFields,'witnessCount'],sLabels=['Evidence Group ID',...summaryLabels,'Witness Count'];
function summaryDisplay(groupId,s){const summary={groupId,grain:s.grain,familyRoot:codeSafe(s.family),scope:codeSafe(s.scope),source:codeSafe(s.source),notes:codeSafe(s.notes.join(' | ')),witnessCount:s.ids.length};for(const k of summaryFields.slice(4,-1))summary[k]=s[k];return summary}
export async function normalizedFamilyTables(a,graphDiagnostics=[]){
 if(a?.schema!=='CIIWorkSpace.PSFamilyAudit/1'||a.authority!==AUTHORITY||typeof a.graphSha!=='string')throw Error('Invalid family audit result');
 const detail=new Map(a.details.map(x=>[x.id,x])),idsSeen=new Set(),srows=[],wrows=[],drows=[];
 for(const [i,s] of a.summary.entries()){
  const {ids,...meta}=s,groupId='G-'+await hashBytes(stableJson([SCHEMA,a.graphSha,s.grain,s.group]));
  if(idsSeen.has(groupId))throw Error('Duplicate normalized evidence group');idsSeen.add(groupId);
  const summary=summaryDisplay(groupId,s);
  srows.push(row('ns'+(i+1),summary,s.reviewRows?['GROUP_HAS_REVIEW_ROWS']:[]));
  const emit=(recordKind,ordinal,payload,id='',witnessedPath='')=>{
   const parts=chunks(payload);
   for(let j=0;j<parts.length;j++)wrows.push(row('nw'+(wrows.length+1),{groupId,recordKind,ordinal,part:j+1,parts:parts.length,objectId:codeSafe(id),witnessedPath,payload:parts[j]}));
  };
  emit('GROUP',0,{summaryOrdinal:i+1,meta});
  // Witness grain preserves exact ordered membership. Source witness and audit
  // path are independently retained; no copied authority or inferred matching.
  for(const [k,id] of ids.entries()){
   const d=detail.get(id);if(!d)throw Error('Missing family detail occurrence');
   emit('WITNESS',k+1,{id,witness:a.witnesses[id]??null,path:d.path},id,pathFor(id,d));
  }
 }
 for(const [origin,items] of [['AUDIT',a.diagnostics],['GRAPH',graphDiagnostics]])for(const [i,d] of items.entries()){
  const parts=chunks(d);
  for(let j=0;j<parts.length;j++)drows.push(row('nd'+(drows.length+1),{origin,ordinal:i+1,part:j+1,parts:parts.length,code:codeSafe(d.code),payload:parts[j]}));
 }
 return [
  {id:'summaryReport',name:'Summary',keys:sKeys,labels:sLabels,t:table(sKeys,srows,'NORMALIZED_FAMILY_SUMMARY_V1')},
  {id:'witnessReport',name:'Witnesses',keys:memberKeys,labels:memberLabels,t:table(memberKeys,wrows,'NORMALIZED_FAMILY_WITNESSES_V1')},
  {id:'diagnosticsReport',name:'Diagnostics',keys:diagKeys,labels:diagLabels,t:table(diagKeys,drows,'NORMALIZED_FAMILY_DIAGNOSTICS_V1')}
 ];
}
const val=(r,k)=>r.cells[k]?.value??'';
const quote=v=>'"'+String(v).replaceAll('"','""')+'"';
const safe=(v,kind)=>kind==='decimal'&&/^\d+$/.test(v)?v:/^\s*[=+\-@\t\r]/.test(v)?"'"+v:v;
function reportBody(spec){return spec.t.rows.map(r=>[...spec.keys.map(k=>String(val(r,k))),r.review.join(' | '),stableJson(r.lineage)])}
const reportHeaders=spec=>[...spec.labels,'Review status','Source lineage'];
async function csvParts(spec,body){
 const headers=reportHeaders(spec),header=headers.map(v=>quote(safe(v,'text'))).join(',')+'\r\n';
 const kinds=[...spec.t.fields.map(f=>f.kind),'text','text'],parts=[];let lines=[header],size=encode(header).length,count=0;
 const flush=()=>{parts.push({text:lines.join(''),rowCount:count});lines=[header];size=encode(header).length;count=0};
 for(const row of body){const line=row.map((v,i)=>quote(safe(v,kinds[i]))).join(',')+'\r\n',bytes=encode(line).length;if(bytes+encode(header).length>CSV_BYTES)throw Error('Normalized CSV row exceeds partition budget');if(count>=CSV_ROWS||size+bytes>CSV_BYTES)flush();lines.push(line);size+=bytes;count++}if(count||!parts.length)flush();
 const multi=parts.length>1;
 return Promise.all(parts.map(async(p,i)=>({...p,name:spec.name.toLowerCase()+(multi?'-'+String(i+1).padStart(3,'0'):'')+'.csv',sha:await hashBytes(p.text)})));
}
const xesc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\r','&#13;');
const col=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
async function workbook(specs){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',r='http://schemas.openxmlformats.org/officeDocument/2006/relationships',p='http://schemas.openxmlformats.org/package/2006/relationships',files=new Map(),sheetNames=[];
 for(const {name,headers,body} of specs){
  // Excel cells are literal strings; split big inventories into worksheets
  // well inside Excel/native row and cell budgets.
  const n=Math.max(1,Math.ceil(body.length/CSV_ROWS));
  for(let i=0;i<n;i++){
   const sheetName=name+(n>1?' '+(i+1):''),rows=[headers,...body.slice(i*CSV_ROWS,(i+1)*CSV_ROWS)];
   if(rows.some(row=>row.some(v=>v.length>32767||/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(v))))throw Error('Normalized field exceeds Excel text contract');
   sheetNames.push(sheetName);files.set('xl/worksheets/sheet'+sheetNames.length+'.xml',encode('<worksheet xmlns="'+ns+'"><sheetData>'+rows.map((row,j)=>'<row r="'+(j+1)+'">'+row.map((v,k)=>'<c r="'+col(k)+(j+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xesc(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>'));
  }
 }
 files.set('[Content_Types].xml',encode('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheetNames.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'));
 files.set('_rels/.rels',encode('<Relationships xmlns="'+p+'"><Relationship Id="rId1" Type="'+r+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'));
 files.set('xl/workbook.xml',encode('<workbook xmlns="'+ns+'" xmlns:r="'+r+'"><sheets>'+sheetNames.map((name,i)=>'<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'));
 files.set('xl/_rels/workbook.xml.rels',encode('<Relationships xmlns="'+p+'">'+sheetNames.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+r+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>'));
 return {bytes:await zip(files),sheetNames};
}
export function normalizedPartText(report,part){return part.text??report.csv}
export async function normalizedFamilyBundle(a,render,graphDiagnostics=[]){
 const specs=await normalizedFamilyTables(a,graphDiagnostics),reports={},zipFiles=new Map(),books=[],partsManifest={},diagnostics=[];
 for(const spec of specs){
  const body=reportBody(spec),headers=reportHeaders(spec),parts=await csvParts(spec,body);
  // Existing report UXML contract is retained. Normalized table rows have no
  // giant lineage or refs; exact source witness payload lives in ordered chunks.
  const r=await render(spec.t,{columns:spec.keys,labels:spec.labels}),data=r.data;
  const full=parts.length===1?parts[0].text:null;
  const csvMeta=parts.map(({text,...p})=>({...p,...(parts.length>1?{text}:{})}));
  const out={...data,csv:full,sha:{...data.sha,csv:full===null?null:parts[0].sha},csvParts:csvMeta};
  reports[spec.id]=out;books.push({name:spec.name,headers,body});
  partsManifest[spec.id]={rows:body.length,parts:parts.map(({text,...x})=>x),outputSha:out.sha};
  for(const part of parts)zipFiles.set(part.name,encode(part.text));
 }
 let book=null,bookSha=null,sheetNames=[],csvZip=null,csvZipSha=null;
 try{const result=await workbook(books);book=encodeSource(result.bytes);bookSha=await hashBytes(result.bytes);sheetNames=result.sheetNames}catch(e){diagnostics.push({code:'NORMALIZED_WORKBOOK_NOT_EVALUATED',message:e.message})}
 const detail=new Map(a.details.map(d=>[d.id,d])),witnessInventory=a.summary.flatMap(s=>s.ids.map(id=>({id,witness:a.witnesses[id]??null,path:detail.get(id).path})));
 const manifest={schema:SCHEMA,authority:AUTHORITY,graphSha:a.graphSha,summaryInventorySha:await hashBytes(stableJson(a.summary)),diagnosticsSha:await hashBytes(stableJson(a.diagnostics)),witnessInventorySha:await hashBytes(stableJson(witnessInventory)),totalGroups:a.summary.length,totalWitnesses:a.summary.reduce((n,x)=>n+x.ids.length,0),diagnosticCount:a.diagnostics.length,graphDiagnosticsSha:await hashBytes(stableJson(graphDiagnostics)),graphDiagnosticCount:graphDiagnostics.length,parts:partsManifest,workbook:{sha:bookSha,sheets:sheetNames},diagnostics};
 try{zipFiles.set('manifest.json',encode(stableJson(manifest)));const bytes=await zip(zipFiles);csvZip=encodeSource(bytes);csvZipSha=await hashBytes(bytes)}catch(e){diagnostics.push({code:'NORMALIZED_CSV_BUNDLE_NOT_EVALUATED',message:e.message})}
 return {schema:SCHEMA,authority:AUTHORITY,graphSha:a.graphSha,reports,manifest,csvZipBase64:csvZip,csvZipSha,workbookBase64:book,workbookSha:bookSha};
}
// Lossless readback from just the exported CSV parts and manifest. This is
// evidence reconstruction, never an engineering/native writer.
export async function reconstructNormalizedFamily(manifest,files){
 if(manifest?.schema!==SCHEMA||manifest.authority!==AUTHORITY)throw Error('Invalid normalized manifest');
 const partNames=new Set(),headerFor={summaryReport:sLabels,witnessReport:memberLabels,diagnosticsReport:diagLabels};
 const read=async id=>{const p=manifest.parts[id],out=[],headers=[...headerFor[id],'Review status','Source lineage'];if(!p||!Array.isArray(p.parts)||!p.parts.length)throw Error('Missing normalized parts');if(p.outputSha?.csv!==(p.parts.length===1?p.parts[0].sha:null))throw Error('Normalized CSV part/output digest mismatch');for(const part of p.parts){
  if(typeof part.name!=='string'||partNames.has(part.name))throw Error('Duplicate/invalid normalized part name');partNames.add(part.name);
  const text=files[part.name];if(typeof text!=='string'||encode(text).length>CSV_BYTES||await hashBytes(text)!==part.sha)throw Error('Normalized CSV digest/budget mismatch');
  const [h,...rows]=parseDelimited(text,',').rows;if(stableJson(h)!==stableJson(headers)||rows.some(r=>r.length!==headers.length||r.some(v=>v.length>32767)))throw Error('Normalized CSV header or field contract mismatch');if(rows.length!==part.rowCount||rows.length>CSV_ROWS)throw Error('Normalized CSV row count mismatch');out.push(...rows);
 }if(out.length!==p.rows)throw Error('Normalized row count mismatch');return out};

 const summaryRows=await read('summaryReport'),witnessRows=await read('witnessReport'),diagnosticRows=await read('diagnosticsReport');
 function collect(rows,get){
  const records=[],index=new Map();
  for(const row of rows){const {key,part,parts,payload,meta,display}=get(row),p=Number(part),n=Number(parts);
   if(!Number.isInteger(p)||!Number.isInteger(n)||p<1||n<p||String(p)!==part||String(n)!==parts||!payload.startsWith('j:')||payload.length>CHUNK+2)throw Error('Invalid normalized chunk');
   if(!index.has(key)){if(p!==1)throw Error('Missing first normalized chunk');const r={key,meta,display,parts:n,chunks:[]};index.set(key,r);records.push(r)}
   const r=index.get(key);if(r.parts!==n||p!==r.chunks.length+1||stableJson(r.display)!==stableJson(display))throw Error('Duplicate or out-of-order normalized chunk');r.chunks.push(payload.slice(2))
  }
  return records.map(r=>{if(r.chunks.length!==r.parts)throw Error('Incomplete normalized chunks');return {...r,value:JSON.parse(r.chunks.join(''))}})
 }
 const records=collect(witnessRows,r=>({key:stableJson(r.slice(0,3)),meta:r.slice(0,3),part:r[3],parts:r[4],payload:r[7],display:[r[5],r[6],r[8],r[9]]})),groups=new Map(),witnessInventory=[];
 for(const record of records){const [group,kind,ordinal]=record.meta;
  if(kind==='GROUP'){if(stableJson(record.display)!==stableJson(['','','','[]'])||groups.has(group)||ordinal!=='0')throw Error('Invalid normalized group header');groups.set(group,{...record.value,ids:[]})}
  else if(kind==='WITNESS'){const g=groups.get(group),expectedDisplay=[safe(String(codeSafe(record.value.id)),'text'),safe(pathFor(record.value.id,{path:record.value.path}),'text'),'','[]'];if(typeof record.value.id!=='string'||!Array.isArray(record.value.path)||!record.value.path.some(x=>x.id===record.value.id)||record.value.witness!==null&&(record.value.witness.objectId!==record.value.id||record.value.witness.graphSha!==manifest.graphSha)||stableJson(record.display)!==stableJson(expectedDisplay)||!g||String(g.ids.length+1)!==ordinal)throw Error('Invalid normalized group witness order');g.ids.push(record.value.id);witnessInventory.push(record.value)}
  else throw Error('Unknown normalized member kind');
 }
 if(groups.size!==manifest.totalGroups||summaryRows.length!==groups.size||witnessInventory.length!==manifest.totalWitnesses)throw Error('Normalized group/witness count mismatch');
 const summary=[];for(const [i,r] of summaryRows.entries()){
  const group=groups.get(r[0]);if(!group||group.summaryOrdinal!==i+1||Number(r[15])!==group.ids.length)throw Error('Normalized summary order/count mismatch');
  if(r[0]!=='G-'+await hashBytes(stableJson([SCHEMA,manifest.graphSha,group.meta.grain,group.meta.group])))throw Error('Normalized group identity mismatch');
  const original={...group.meta,ids:group.ids},display=summaryDisplay(r[0],original);const projected=[...sKeys.map(k=>safe(String(display[k]??''),decFields.has(k)?'decimal':'text')),original.reviewRows?'GROUP_HAS_REVIEW_ROWS':'','[]'];if(stableJson(projected)!==stableJson(r))throw Error('Normalized summary display contradicts group payload');summary.push(original)
 }
 const diagnostics=[],graphDiagnostics=[];for(const r of collect(diagnosticRows,x=>({key:stableJson(x.slice(0,2)),meta:x.slice(0,2),part:x[2],parts:x[3],payload:x[5],display:[x[4],x[6],x[7]]}))){const [origin,ordinal]=r.meta,list=origin==='AUDIT'?diagnostics:origin==='GRAPH'?graphDiagnostics:null;if(!list||String(list.length+1)!==ordinal||stableJson(r.display)!==stableJson([safe(String(codeSafe(r.value.code)??''),'text'),'','[]']))throw Error('Invalid normalized diagnostic order');list.push(r.value)}
 if(diagnostics.length!==manifest.diagnosticCount||graphDiagnostics.length!==manifest.graphDiagnosticCount||await hashBytes(stableJson(summary))!==manifest.summaryInventorySha||await hashBytes(stableJson(witnessInventory))!==manifest.witnessInventorySha||await hashBytes(stableJson(diagnostics))!==manifest.diagnosticsSha||await hashBytes(stableJson(graphDiagnostics))!==manifest.graphDiagnosticsSha)throw Error('Normalized reconstruction digest mismatch');
 return {summary,witnessInventory,diagnostics,graphDiagnostics};
}
