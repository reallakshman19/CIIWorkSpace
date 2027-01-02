// Evidence UXML, separate from engineering UXML and report-v1.
import {parseStrictXml,xmlAttribute} from '../../core/strict-xml.mjs';
import {AUTHORITY,exactKeys,identifier,immutable,jsonCopy,stableJson,hashBytes} from '../../core/workflow/contracts.mjs';
import {parseDelimited,encodeSource,decodeSource} from '../workflow-templates/table-source.mjs';
import {typedDecimal,REPORT_UNITS,dimension} from '../workflow-templates/typed-report.mjs';
import {workbookTable} from './xlsx.mjs';
import {declaredTableLayout,chooseTableRows,tableLayoutPreview,unresolvedLayoutPreview} from './table-layout.mjs';
import {jsonFields} from '../uxml-review/json-fields.mjs';
import {navisFields,navisOccurrences} from './navis.mjs';
import {clashFields,clashOccurrences,finalizeClashRows} from './clash.mjs';
import {parseStagedJson,stagedFields,stagedRole,stagedOccurrences} from './staged.mjs';
import {COMPACT_STORAGE,COMPACT_XML_BYTES,compactClashXml,compactIndex} from './compact-xml.mjs';
export const COMPACT_GRAPH_SCHEMA='uxml-evidence-graph-v2';
export const GRAPH_SCHEMA='uxml-evidence-graph-v1', GRAPH_PROFILE='CIIWorkSpace.EvidenceGraphProfile/1';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}), MAX=128*1024*1024;
const objectLimit=200000, fieldLimit=64, roleLimit=16;
const str=(v,max=255)=>typeof v==='string'&&v.length>0&&v.length<=max;
const xmlJson=v=>xmlAttribute(stableJson(v).replace(/[\ufffe\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16)));
const item=v=>'<Item data="'+xmlJson(v)+'"/>';
const graphItem=v=>'<Item>'+stableJson(v).replace(/[\ufffe\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16)).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</Item>';
const idOf=(...parts)=>stableJson(parts); // unambiguous scope and occurrence tuple
export async function graphSource(bytes,{id,name,format,sheet,delimiter='auto',storage,tableLayout}){
 identifier(id);if(!str(name)||!['table','xml','xlsx','json'].includes(format))throw Error('Invalid graph source');
 if(typeof bytes==='string')bytes=enc.encode(bytes);
 if(storage!==undefined&&(format!=='xml'||storage!==COMPACT_STORAGE))throw Error('Invalid compact source storage');
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>(storage===COMPACT_STORAGE?COMPACT_XML_BYTES:16*1024*1024))throw Error('Graph source size limit');
 if(format==='xlsx'&&!str(sheet))throw Error('Specify exact worksheet name');
 if(format!=='xlsx'&&sheet!==undefined)throw Error('Worksheet applies to XLSX only');
 if(format!=='table'&&delimiter!=='auto')throw Error('Delimiter applies to tables only');
 if(tableLayout!==undefined&&!['table','xlsx'].includes(format))throw Error('Table layout applies only to delimited tables and worksheets');
 const layout=declaredTableLayout(tableLayout);
 if(format==='table'&&!['auto',',','\t',';','tsv-literal'].includes(delimiter))throw Error('Unsupported table parsing declaration');
 return immutable({id,name,format,...(sheet===undefined?{}:{sheet}),delimiter,...(storage?{storage}:{}),...(layout?{tableLayout:layout}:{}),sha:await hashBytes(bytes),bytesBase64:encodeSource(bytes)});
}
export async function inspectGraphInput(bytes,format,sheet,delimiter='auto',storage,tableLayout,{previewOnLayoutError=false}={}){
 if(typeof bytes==='string')bytes=enc.encode(bytes);
 if(storage!==undefined&&(format!=='xml'||storage!==COMPACT_STORAGE))throw Error('Invalid compact source storage');
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>(storage===COMPACT_STORAGE?COMPACT_XML_BYTES:16*1024*1024))throw Error('Graph source size limit');
 if(tableLayout!==undefined&&!['table','xlsx'].includes(format))throw Error('Table layout applies only to delimited tables and worksheets');
 const layout=declaredTableLayout(tableLayout);
 if(storage===COMPACT_STORAGE){const p=compactClashXml(dec.decode(bytes),{inspectOnly:true});return {root:p.root.name,namespace:p.root.uri,xmlUnits:p.root.attributes.units??null,xmlKind:'clash',rawElementCount:p.count,rowCount:p.rows.length,storage}}
 if(format==='xlsx')return workbookTable(bytes,sheet,layout,{previewOnLayoutError});
 if(format==='json'){const p=parseStagedJson(dec.decode(bytes));return {jsonRoot:p.bundle?'SupportSteelRelationshipBundle.v1':'Staged model JSON',bundle:p.bundle}}
 if(format==='table'){
  const p=parseDelimited(dec.decode(bytes),delimiter,{includeRecordLines:true,allowLeadingBlankRecords:delimiter==='tsv-literal'&&layout?.headerRow>1}),all=p.rows.map((cells,i)=>({ordinal:i+1,cells}));
  try{const {header,body,selection}=chooseTableRows(all,layout,'table');
   if(layout&&!header.cells.some(c=>c.trim()))throw Error('Declared header record is empty');
   return {columns:header.cells,rows:body,diagnostics:[],recordLines:p.recordLines,layoutPreview:tableLayoutPreview(all,selection,p.recordLines)};
  }catch(e){if(!previewOnLayoutError)throw e;return {layoutError:e.message,layoutPreview:unresolvedLayoutPreview(all,layout,p.recordLines)}}
 }
 if(format==='xml'){const root=parseStrictXml(dec.decode(bytes));const kinds=root.children.filter(n=>n.uri===root.uri).map(n=>n.name.split(':').at(-1));return {root:root.name,namespace:root.uri,xmlUnits:root.attributes.units??null,xmlKind:root.name.split(':').at(-1)==='exchange'&&kinds.includes('viewpoints')&&!kinds.includes('batchtest')?'navis':root.name.split(':').at(-1)==='exchange'&&kinds.includes('batchtest')&&!kinds.includes('viewpoints')?'clash':'generic'}};
 throw Error('Unknown graph source format');
}
function checkedProfile(value,sources){
 const p=jsonCopy(value);exactKeys(p,['schema','roles'],'graph profile');
 if(p.schema!==GRAPH_PROFILE||!Array.isArray(p.roles)||!p.roles.length||p.roles.length>roleLimit)throw Error('Invalid graph profile roles');
 const seen=new Set(),bySource=new Map(sources.map(s=>[s.id,s]));
 for(const role of p.roles){
  exactKeys(role,['id','source','type','fields','groupBy','filter','frame','xmlPath','adapter','navisUnit','partition','stagedUnit','worldGeometry','clashUnit'],'role');
  identifier(role.id);identifier(role.source);identifier(role.type);if(seen.has(role.id)||!bySource.has(role.source))throw Error('Duplicate or unknown graph role/source');seen.add(role.id);
  const src=bySource.get(role.source),isXml=src.format==='xml',isJson=src.format==='json',navis=role.adapter==='navis-tags',staged=role.adapter==='staged-model',clash=role.adapter==='clash-observations';
  if(src.storage===COMPACT_STORAGE&&!clash)throw Error('Compact clash storage supports only declared clash observation roles');
  if(role.adapter!==undefined&&!navis&&!staged&&!clash||role.clashUnit!==undefined&&!clash||role.navisUnit!==undefined&&!navis||isJson!==staged||!staged&&(role.partition!==undefined||role.stagedUnit!==undefined||role.worldGeometry!==undefined))throw Error('Unknown evidence adapter');
  if(navis&&(!isXml||role.type!=='Annotation'||role.xmlPath!==undefined||role.navisUnit!==undefined&&dimension(role.navisUnit)!=='length'||stableJson(role.fields)!==stableJson(navisFields(role.navisUnit,role.frame))))throw Error('Invalid Navis adapter profile');
  if(clash&&(!isXml||role.type!=='ClashObservation'||role.xmlPath!==undefined||role.clashUnit!==undefined&&dimension(role.clashUnit)!=='length'||stableJson(role.fields)!==stableJson(clashFields(role.clashUnit,role.frame))))throw Error('Invalid legacy clash observation profile');
  if(staged){if(role.type!==stagedRole(role.source,role.id,role.partition).type||role.stagedUnit!==undefined&&dimension(role.stagedUnit)!=='length'||typeof role.worldGeometry!=='boolean'||role.xmlPath!==undefined||role.filter!==undefined||stableJson(role.fields)!==stableJson(stagedFields(role.stagedUnit,role.frame)))throw Error('Invalid staged model adapter declaration')}
  if(!Array.isArray(role.fields)||role.fields.length>fieldLimit||!Array.isArray(role.groupBy)||role.groupBy.length>16||new Set(role.groupBy).size!==role.groupBy.length)throw Error('Field/group limit');
  if((isXml||isJson)&&(role.filter!==undefined||role.groupBy.length))throw Error('XML uses its real hierarchy, not table groups');
  if(role.xmlPath!==undefined&&(!isXml||!Array.isArray(role.xmlPath)||!role.xmlPath.length||role.xmlPath.length>64||role.xmlPath.some(x=>!Array.isArray(x)||x.length!==2||typeof x[0]!=='string'||!str(x[1],512))))throw Error('Invalid expanded XML path');
  if(isXml&&!navis&&!clash&&role.fields.length&&!role.xmlPath)throw Error('Explicit XML path required for typed fields');
  if(role.filter!==undefined&&(!Array.isArray(role.filter)||!role.filter.length||role.filter.length>16||role.filter.some(r=>!r||Object.keys(r).length!==2||!Number.isInteger(r.column)||r.column<1||r.column>512||typeof r.equals!=='string')))throw Error('Invalid exact row filter');
  if(role.frame!==undefined&&!str(role.frame,128))throw Error('Invalid frame declaration');
  const ids=new Set(),axes=new Set();
  for(const f of role.fields){
   exactKeys(f,['id','column','selector','kind','unit','axis','header','extract'],'field');identifier(f.id);
   if(ids.has(f.id)||!['text','numeric'].includes(f.kind))throw Error('Invalid duplicate field');ids.add(f.id);
   if((isXml||isJson)?(f.column!==undefined||!str(f.selector,512)||!(navis&&f.selector.startsWith('navis:')||staged&&f.selector.startsWith('staged:')||clash&&f.selector.startsWith('clash:')||f.selector==='#text'||/^@[\w:.-]+$/.test(f.selector)||/^child:[\w:.-]+$/.test(f.selector)||/^data:(?:\/[\w~.:-]+)+$/.test(f.selector))):(!Number.isInteger(f.column)||f.column<1||f.column>512||f.selector!==undefined))throw Error('Invalid explicit field binding');
   if(f.extract!==undefined){const e=f.extract;exactKeys(e,['pattern','group'],'field parse');if(isXml||isJson||typeof e.pattern!=='string'||!e.pattern.length||e.pattern.length>200||!Number.isInteger(e.group)||e.group<1||e.group>20)throw Error('Invalid explicit field parse');new RegExp(e.pattern,'d')}
   if(f.header!==undefined&&(isXml||isJson||typeof f.header!=='string'||f.header.length>262144))throw Error('Invalid exact header binding');
   if(f.kind==='numeric'?!dimension(f.unit):f.unit!==undefined)throw Error('Numeric fields require supported explicit units; text has no units');
   if(f.axis!==undefined){if(!['x','y','z'].includes(f.axis)||axes.has(f.axis)||f.kind!=='numeric'||dimension(f.unit)!=='length')throw Error('Invalid coordinate axis');axes.add(f.axis)}
  }
  if(role.groupBy.some(k=>!ids.has(k)))throw Error('Unknown group field');
  if(axes.size&&(axes.size!==3||!role.frame))throw Error('Geometry needs 3 independent length coordinates and explicit frame');
  if(new Set(role.fields.filter(f=>f.axis).map(f=>isXml||isJson?f.selector:stableJson([f.column,f.extract??null]))).size!==axes.size)throw Error('Coordinate bindings must be distinct');
 }
 if(sources.some(s=>!p.roles.some(r=>r.source===s.id)))throw Error('Every source needs an explicit role');
 return immutable(p);
}
function fieldValue(f,raw,witness,unverified){
 if(unverified)return {kind:f.kind,...(f.unit?{unit:f.unit}:{}),raw:raw??null,normalized:null,state:unverified,witness};
 if(raw===undefined)return {kind:f.kind,raw:null,normalized:null,state:'MISSING',witness};
 if(typeof raw!=='string')raw=String(raw);
 if(!raw.trim())return {kind:f.kind,raw,normalized:null,state:'BLANK',witness};
 if(f.kind==='text')return {kind:'text',raw,normalized:raw.trim(),state:'PRESENT',witness};
 const b=Number(raw)*REPORT_UNITS[f.unit].factor;
 if(!typedDecimal(raw)||!Number.isFinite(b)||Math.abs(b)>Number.MAX_SAFE_INTEGER||b===0&&/^[+-]?[\d.]*[1-9]/.test(raw.split(/[eE]/)[0]))return {kind:'numeric',unit:f.unit,raw,normalized:null,state:'INVALID_NUMERIC',witness};
 return {kind:'numeric',unit:f.unit,raw,normalized:raw.trim(),state:'PRESENT',witness};
}
function point(role,fields,valid){
 if(!valid||!role.frame)return null;const axes=['x','y','z'].map(a=>role.fields.find(f=>f.axis===a));
 if(!axes.every(Boolean))return null;
 if(axes.some(f=>fields[f.id].state!=='PRESENT'))return null;
 for(let i=0;i<axes.length;i++)for(let j=i+1;j<axes.length;j++){const a=fields[axes[i].id].witness,b=fields[axes[j].id].witness;if(a.column!==undefined&&a.column===b.column&&(!a.capture||!b.capture||a.capture[0]<b.capture[1]&&b.capture[0]<a.capture[1]))return null}
 return {xyz:axes.map(f=>{const n=Number(fields[f.id].raw)*REPORT_UNITS[f.unit].factor;return n===0?0:n}),unit:'mm',frame:role.frame,authority:'DECLARED_REPORT_POINT',witnessFields:axes.map(f=>f.id)};
}
function parsedTableField(row,f,witness){
 const raw=row.cells[f.column-1],state=row.cellStatus?.[f.column];if(!f.extract||state||raw===undefined)return fieldValue(f,raw,witness,state);if(raw.length>4096)return fieldValue(f,raw,witness,'PARSE_LIMIT');const match=new RegExp(f.extract.pattern,'d').exec(raw),capture=match?.indices?.[f.extract.group];if(!capture||capture[0]===capture[1])return fieldValue(f,raw,witness,'PARSE_NO_CAPTURE');return fieldValue(f,match[f.extract.group],{...witness,capture,pattern:f.extract.pattern,group:f.extract.group});
}
function xmlValue(n,sel){
 if(sel==='#text')return n.children.length?undefined:n.text;
 if(sel.startsWith('@'))return Object.hasOwn(n.attributes,sel.slice(1))?n.attributes[sel.slice(1)]:undefined;
 if(sel.startsWith('child:')){const cs=n.children.filter(c=>c.name===sel.slice(6));return cs.length===1&&!cs[0].children.length?cs[0].text:undefined}
 // Use the existing exact lexical scanner, not rounded JS number values.
 if(sel.startsWith('data:')&&Object.hasOwn(n.attributes,'data')&&!n.children.length&&!n.text.trim()){
  try{const field=jsonFields(n.attributes.data).fields.get(sel.slice(5));return field?.type==='string'?field.value:field?.type==='number'?field.lexeme:undefined}catch{return undefined}
 }
}
export async function buildEvidenceGraph(inputSources,inputProfile){
 if(!Array.isArray(inputSources)||!inputSources.length||inputSources.length>8)throw Error('Graph source count limit');
 const sources=[],parsed=new Map(),rawIndexes=[];let total=0;
 for(const s of inputSources){exactKeys(s,['id','name','format','sheet','delimiter','sha','bytesBase64','storage','tableLayout'],'graph source');const bytes=decodeSource(s.bytesBase64,s.storage===COMPACT_STORAGE?COMPACT_XML_BYTES:16*1024*1024);if((total+=bytes.length)>64*1024*1024)throw Error('Combined source size limit');const verified=await graphSource(bytes,s);
  if(stableJson(verified)!==stableJson(s)||parsed.has(s.id))throw Error('Source digest or identity mismatch');
  sources.push(verified);if(s.storage===COMPACT_STORAGE){const p=compactClashXml(dec.decode(bytes));rawIndexes.push({source:s.id,...await compactIndex(p)});parsed.set(s.id,p);}else parsed.set(s.id,s.format==='xml'?parseStrictXml(dec.decode(bytes)):s.format==='json'?parseStagedJson(dec.decode(bytes)):await inspectGraphInput(bytes,s.format,s.sheet,s.delimiter,s.storage,s.tableLayout));
 }
 // Runtime-only line provenance is reconstructed from verified source bytes using the selected dialect.
 // Do not alter the v1/v2 canonical witnesses, serialization, or artifact hashes.
 const tableRecordLines=sources.filter(s=>s.format==='table').map(s=>({source:s.id,sha:s.sha,recordLines:parsed.get(s.id).recordLines}));
 const profile=checkedProfile(inputProfile,sources),objects=[],edges=[],diagnostics=[];
 const add=(o)=>{if(objects.length>=objectLimit)throw Error('Evidence graph object limit');objects.push({...o,authority:AUTHORITY});if(o.parentId!==null)edges.push({kind:'CONTAINS',from:o.parentId,to:o.id,authority:'SOURCE_HIERARCHY',witnessObject:o.id})};
 for(const role of profile.roles){
  const src=sources.find(s=>s.id===role.source),raw=parsed.get(role.source),rootId=idOf(src.id,role.id,'root'),rootWitness={source:src.id,sha:src.sha};
  add({id:rootId,parentId:null,role:role.id,type:'Role',label:role.id,witness:rootWitness,fields:{},geometry:null});
  if(src.format==='xml'){
   const compact=src.storage===COMPACT_STORAGE;
   if(compact){const scope=(n,parent)=>add({id:idOf(src.id,role.id,'xml',n.start),parentId:parent,role:role.id,type:n.name,label:n.attributes.name??n.name,witness:{...rootWitness,start:n.start,end:n.end,sourceKind:'COMPACT_RAW_SCOPE'},raw:{attributes:n.attributes},fields:{},geometry:null});for(const t of raw.scopes)scope(t,t.parentStart===null?rootId:idOf(src.id,role.id,'xml',t.parentStart));}
   const stack=compact?[]:[{n:raw,parent:rootId,path:[],occ:[]}];
   while(stack.length){const {n,parent,path,occ}=stack.pop(),next=[...path,[n.uri,n.name.split(':').at(-1)]],p=[...occ,n.start],id=idOf(src.id,role.id,'xml',n.start);
    const witness={...rootWitness,path:next,occurrence:p,start:n.start,end:n.end};
    if(next.length>64)throw Error('Evidence XML depth limit');
    const selected=role.xmlPath&&stableJson(next)===stableJson(role.xmlPath);
    const fields=Object.fromEntries(selected?role.fields.map(f=>[f.id,fieldValue(f,xmlValue(n,f.selector),{selector:f.selector})]):[]);
    const geometry=selected?point(role,fields,true):null;
    if(selected&&!geometry&&role.frame)diagnostics.push({code:'UNRESOLVED_POINT',id});
    add({id,parentId:parent,role:role.id,type:selected?role.type:n.name,label:n.name,witness,raw:{attributes:n.attributes,text:n.text},fields,geometry});
    for(let i=n.children.length-1;i>=0;i--)stack.push({n:n.children[i],parent:id,path:next,occ:p});
   }
   if(role.adapter==='clash-observations'){
    const data=compact?finalizeClashRows(raw.rows,raw.root,role):clashOccurrences(raw,role);for(const d of data.diagnostics)diagnostics.push({...d,source:src.id,role:role.id});
    for(const n of data.occurrences){const id=idOf(src.id,role.id,'clash-observation',n.node.start),witness={...rootWitness,start:n.node.start,end:n.node.end,clashGuid:n.values.clashGuid??null,sourceKind:'LEGACY_CLASH_OBSERVATION'};
     const fields=Object.fromEntries(role.fields.map(f=>[f.id,fieldValue(f,n.values[f.id],['x','y','z'].includes(f.id)&&n.position?{start:n.position.start,end:n.position.end}:{start:n.node.start,end:n.node.end})]));
     if(!n.geometryAllowed)for(const a of ['x','y','z'])fields[a]={...fields[a],normalized:null,state:'CLASH_UNIT_UNRESOLVED'};
     add({id,parentId:idOf(src.id,role.id,'xml',n.test.start),role:role.id,type:'ClashObservation',label:n.values.clashName??'Clash observation',witness,raw:n.raw,fields,geometry:point(role,fields,n.geometryAllowed)});
    }
   }
   if(role.adapter==='navis-tags'){
    const data=navisOccurrences(raw,role);
    for(const d of data.diagnostics)diagnostics.push({...d,source:src.id,role:role.id});
    for(const n of data.occurrences){
     const id=idOf(src.id,role.id,'annotation',n.tag.start),witness={...rootWitness,start:n.tag.start,end:n.tag.end,viewGuid:n.values.viewGuid??null,tagId:n.values.tagId??null,commentId:n.values.commentId??null,sourceKind:'NAVIS_TAG_OCCURRENCE'};
     const fields=Object.fromEntries(role.fields.map(f=>[f.id,fieldValue(f,n.values[f.id],n.witnesses[f.id]??{start:n.tag.start,end:n.tag.end})]));
     if(!n.geometryAllowed)for(const a of ['x','y','z'])fields[a]={...fields[a],state:'NAVIS_COORDINATE_AUTHORITY_UNRESOLVED',normalized:null};
     if(n.status!=='COMMENT_RESOLVED'){fields.rawNote={...fields.rawNote,state:n.status,normalized:null};fields.supportHint={...fields.supportHint,state:n.status,normalized:null}}
     const geometry=point(role,fields,n.geometryAllowed);if(role.frame&&!geometry)diagnostics.push({code:'UNRESOLVED_POINT',id});
     add({id,parentId:idOf(src.id,role.id,'xml',n.view.start),role:role.id,type:'Annotation',label:n.values.tagId??'Unresolved tag',witness,raw:{tagAttributes:n.tag.attributes,commentBody:n.values.rawNote??null,commentStatus:n.status},fields,geometry});
     if(n.comment&&n.bodyNode){const cid=idOf(src.id,role.id,'annotation-comment',n.tag.start,n.comment.start),cw={...rootWitness,start:n.comment.start,end:n.comment.end,bodyStart:n.bodyNode.start,bodyEnd:n.bodyNode.end};add({id:cid,parentId:id,role:role.id,type:'Comment',label:n.values.commentId??'Comment',witness:cw,raw:{attributes:n.comment.attributes,text:n.values.rawNote??null},fields:{},geometry:null});
      for(const token of n.tokens)add({id:idOf(src.id,role.id,'note-token',n.tag.start,token.offset),parentId:cid,role:role.id,type:'NoteToken',label:token.category,witness:{...cw,textOffset:token.offset,textEnd:token.end},raw:token,fields:{},geometry:null});
     }
    }
   }
  }else if(src.format==='json'){
   const data=stagedOccurrences(raw,role);
   for(const d of data.diagnostics)diagnostics.push({...d,source:src.id,role:role.id});
   for(const n of data.occurrences){const id=idOf(src.id,role.id,'staged',n.path),witness={...rootWitness,jsonPath:n.path,ancestorPaths:n.ancestors,sourceKind:n.bundle?'IMPORTED_REPORT_OBSERVATION':'STAGED_SOURCE_OCCURRENCE'};
    const fields=Object.fromEntries(role.fields.map(f=>[f.id,fieldValue(f,n.values[f.id],n.witnesses[f.id]??{jsonPath:n.path})]));
    if(n.bundle)for(const a of ['x','y','z'])fields[a]={...fields[a],state:'IMPORTED_DERIVED_POSITION',normalized:null};
    const geometry=point(role,fields,n.geometryAllowed);
    add({id,parentId:rootId,role:role.id,type:role.type,label:n.values.identity??n.values.label??role.type,witness,raw:n.raw,fields,geometry,...(n.shape?{shape:n.shape}:{})});
    if(role.frame&&!geometry&&role.type!=='LegacyObservation')diagnostics.push({code:'STAGED_POINT_UNRESOLVED',id});
   }
  }else{
   const {columns,rows}=raw,groups=new Set();
   if(src.tableLayout)diagnostics.push({code:'DECLARED_TABLE_LAYOUT',source:src.id,role:role.id,coordinate:src.format==='xlsx'?'WORKSHEET_ROW':'LOGICAL_RECORD',...raw.layoutPreview.selection,...(src.format==='table'?{headerPhysicalLine:raw.recordLines[src.tableLayout.headerRow-1]?.[0],headerPhysicalEndLine:raw.recordLines[src.tableLayout.headerRow-1]?.[1]}:{sheet:src.sheet})});
   if(role.fields.some(f=>f.column>columns.length)||role.filter?.some(f=>f.column>columns.length))throw Error('Profile column not in source header');
   for(const f of role.fields)if(f.header!==undefined&&f.header!==columns[f.column-1])throw Error('Exact header changed for field '+f.id+'; review column binding');
   for(const d of raw.diagnostics)diagnostics.push({...d,source:src.id,role:role.id});
   const seen=new Set();columns.forEach((h,i)=>{const k=h.trim().toUpperCase();if(!k||seen.has(k))diagnostics.push({code:k?'DUPLICATE_HEADER':'EMPTY_HEADER',source:src.id,column:i+1});seen.add(k)});
   for(const row of rows){
    if(role.filter?.some(f=>row.cellStatus?.[f.column]||row.cells[f.column-1]===undefined)){diagnostics.push({code:'UNRESOLVED_ROLE_FILTER',source:src.id,role:role.id,record:row.ordinal});continue}
    if(role.filter&&!role.filter.every(f=>row.cells[f.column-1]===f.equals))continue;
    const witness={...rootWitness,record:row.ordinal,...(src.sheet?{sheet:src.sheet}:{})};
    const id=idOf(src.id,role.id,'row',row.ordinal),fields=Object.fromEntries(role.fields.map(f=>[f.id,parsedTableField(row,f,{column:f.column,header:columns[f.column-1]})]));
    let parent=rootId;const parts=[];const valid=row.cells.length===columns.length;
    if(!valid)diagnostics.push({code:'ROW_WIDTH_MISMATCH',id,expected:columns.length,actual:row.cells.length});
    for(const k of role.groupBy){const v=fields[k];parts.push([k,v.state==='PRESENT'?v.normalized:['UNRESOLVED',row.ordinal]]);const gid=idOf(src.id,role.id,'group',parts);
     if(!groups.has(gid)){groups.add(gid);add({id:gid,parentId:parent,role:role.id,type:'Group',label:v.normalized??'Unresolved '+k,witness:{...rootWitness,group:jsonCopy(parts)},fields:{},geometry:null})}parent=gid;
    }
    const geometry=point(role,fields,valid);if(role.frame&&!geometry)diagnostics.push({code:'UNRESOLVED_POINT',id});
    for(const [f,v] of Object.entries(fields))if(v.state!=='PRESENT')diagnostics.push({code:'FIELD_'+v.state,id,field:f});
    add({id,parentId:parent,role:role.id,type:role.type,label:String(row.ordinal),witness,raw:{cells:row.cells,...(row.cellStatus?{cellStatus:row.cellStatus}:{})},fields,geometry});
   }
  }
 }
 const stagedObjects=objects.filter(o=>o.witness.jsonPath&&Array.isArray(o.witness.ancestorPaths)),occByPath=new Map();
 for(const o of stagedObjects){const k=idOf(o.witness.source,o.witness.jsonPath);if(!occByPath.has(k))occByPath.set(k,[]);occByPath.get(k).push(o)}
 for(const o of stagedObjects){for(const p of [...o.witness.ancestorPaths].reverse()){const parent=occByPath.get(idOf(o.witness.source,p));if(!parent?.length)continue;for(const other of parent)edges.push({kind:'CONTAINS',from:other.id,to:o.id,authority:o.witness.sourceKind==='IMPORTED_REPORT_OBSERVATION'?'IMPORTED_REPORT_HIERARCHY':'SOURCE_HIERARCHY',witnessObject:o.id});break}}
 const schema=rawIndexes.length?COMPACT_GRAPH_SCHEMA:GRAPH_SCHEMA;
 const header={schema,authority:AUTHORITY,analysisRelease:'BLOCKED',profile,profileSha:await hashBytes(stableJson(profile)),sourceCount:sources.length,objectCount:objects.length,edgeCount:edges.length,...(rawIndexes.length?{rawIndexes:rawIndexes.map(({source,count,sha,nameSha,offsets,stride})=>({source,count,sha,nameSha,offsets,stride}))}:{})};
 const text='<?xml version="1.0" encoding="UTF-8"?>\n<UXML schemaVersion="'+schema+'" profile="UXML-EVIDENCE-GRAPH">\n<Header data="'+xmlJson(header)+'"/>\n<GraphSources>'+sources.map(item).join('')+'</GraphSources>\n<GraphObjects>\n'+objects.map(graphItem).join('\n')+'\n</GraphObjects>\n<GraphRelations>\n'+edges.map(graphItem).join('\n')+'\n</GraphRelations>\n<GraphDiagnostics>\n'+diagnostics.map(graphItem).join('\n')+'\n</GraphDiagnostics>\n</UXML>\n';
 if(enc.encode(text).length>MAX)throw Error('Evidence UXML size limit');
 return immutable({schema,authority:AUTHORITY,header,sources,objects,edges,diagnostics,text,sha:await hashBytes(text),...(rawIndexes.length?{rawIndexes}:{}),...(tableRecordLines.length?{tableRecordLines}:{})});
}
// A physical line span belongs to its verified source and logical record. XLSX uses worksheet row witnesses instead.
export function physicalRecordLocation(graph,witness){
 if(!Number.isSafeInteger(witness?.record)||witness.record<1)return null;
 const source=graph.tableRecordLines?.find(s=>s.source===witness.source&&s.sha===witness.sha);
 const span=source?.recordLines[witness.record-1];
 return span?{record:witness.record,physicalLine:span[0],physicalEndLine:span[1],source:witness.source,sha:witness.sha}:null;
}
export async function readEvidenceGraph(text){
 if(typeof text!=='string'||enc.encode(text).length>MAX)throw Error('Evidence UXML size limit');
 let end=-1;for(let i=0;i<4;i++){end=text.indexOf('\n',end+1);if(end<0)throw Error('Invalid graph envelope')}
 const root=parseStrictXml(text.slice(0,end+1)+'</UXML>');
 if(root.name!=='UXML'||root.uri!==''||![GRAPH_SCHEMA,COMPACT_GRAPH_SCHEMA].includes(root.attributes.schemaVersion)||root.attributes.profile!=='UXML-EVIDENCE-GRAPH'||root.children.length!==2)throw Error('Expected evidence graph UXML');
 const [h,s]=root.children;if(h.name!=='Header'||s.name!=='GraphSources')throw Error('Malformed graph envelope');
 const read=n=>JSON.parse(n.attributes.data);
 const rebuilt=await buildEvidenceGraph(s.children.map(read),read(h).profile);
 if(rebuilt.text!==text)throw Error('Evidence UXML does not reproduce exact source/profile');return rebuilt;
}
