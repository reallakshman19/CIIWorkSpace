// Native adaptation of the reference Sequential Sketcher's scoped command /
// before-after review model. Source table text is authoritative; no independent
// mutable geometry, no inferred coordinates or unreviewed native writer.
import {TABLES,createBuilderModel} from './builder.mjs';
import {parseCustomInputTable,customInputTableHeaders} from './vendor/converters/xml-cii2019-core/custom-input-table-parser.js';
const trim=v=>String(v??'').trim();
const station=(r,b,n)=>trim(r.branchName)===b&&/^\d+$/.test(trim(r.nodeNumber))&&String(Number(r.nodeNumber))===n;
const parse=(raw,k)=>parseCustomInputTable(raw,{defaultHeaders:TABLES[k].headers});
const keys=r=>Object.keys(r).filter(k=>k!=='_rowIndex');
const clean=r=>Object.fromEntries(keys(r).map(k=>[k,r[k]]));
function encode(fields,rows){
 return [fields.join('\t'),...rows.map(r=>fields.map(f=>{const v=String(r[f]??'');if(/[\t\r\n]/.test(v))throw Error('Cells cannot contain tabs or line breaks');return v;}).join('\t'))].join('\n');
}
// Preserve parser-level values including exact decimal tokens; original text
// is retained verbatim in the transaction for exact undo.
function rewrite(raw,k,rows,fields){
 const output=encode(fields,rows);
 const actual=parse(output,k).map(clean),expected=rows.map(r=>Object.fromEntries(fields.map(f=>[f,trim(r[f])])));
 if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Source table rewrite did not reconcile exactly');
 return output;
}
export function stationSourceRows(tables,branch,node){
 return Object.entries(TABLES).map(([table,spec])=>{
  const rows=parse(tables[table],table);
  const fields=customInputTableHeaders(tables[table],{defaultHeaders:spec.headers}).headers;
  return {table,label:spec.label,fields:fields.filter(f=>f!=='branchName'&&f!=='nodeNumber'),rows:rows.filter(r=>station(r,branch,node)).map(clean)};
 });
}
export function previewSequentialEdit(tables,command){
 const {branch,node,table,action='update',occurrence=0}=command;
 // Canonical identity is shared by insertion, the adjacent-edge guard, preview and receipt.
 const newNode=action==='insert'?trim(command.newNode):undefined;
 if(!Object.hasOwn(TABLES,table)||!['update','add','remove','insert'].includes(action))throw Error('Unsupported sketch command');
 const coordinates=parse(tables.coordinateRows,'coordinateRows');
 const matches=coordinates.filter(r=>station(r,branch,node));
 if(matches.length!==1)throw Error('Choose one exact source branch/station');
 const rows=parse(tables[table],table),indices=rows.flatMap((r,i)=>station(r,branch,node)?[i]:[]);
 const fields=customInputTableHeaders(tables[table],{defaultHeaders:TABLES[table].headers}).headers,next=rows.map(clean);
 const values=command.values||{};
 if(Object.keys(values).some(f=>!fields.includes(f)||f==='nodeNumber'||f==='branchName'))throw Error('Only declared source fields can be changed');
 if(action==='insert'){
  if(table!=='coordinateRows')throw Error('Insert must be a coordinate station');
  const id=newNode;
  if(!/^[1-9]\d*$/.test(id)||!Number.isSafeInteger(Number(id))||coordinates.some(r=>String(Number(r.nodeNumber))===id))throw Error('Enter a new globally unique positive integer station ID');
  const route=coordinates.filter(r=>trim(r.branchName)===branch),at=route.findIndex(r=>station(r,branch,node));
  if(at<route.length-1){
   // Member properties are carried on the TO station. Do not split a
   // component or explicit section boundary into fictitious pieces.
   const target=String(Number(route[at+1].nodeNumber)),model=createBuilderModel(tables);
   const b=model.branches.find(x=>x.branchName===branch),end=b.nodes.find(x=>x.nodeNumber===target);
   if(!end||end.componentType!=='PIPE'||Number(end.rigid)!==0||end.componentRefExplicit||parse(tables.branchRows,'branchRows').some(r=>station(r,branch,target))||parse(tables.dtxrRows,'dtxrRows').some(r=>station(r,branch,target))||parse(tables.weightRows,'weightRows').some(r=>station(r,branch,target)))throw Error('Explicit member/section boundary: edit its source definition instead of splitting it automatically');
  }
  next.splice(indices[0]+1,0,{branchName:branch,nodeNumber:id,...values});
 }else if(action==='add'){
  if(table==='coordinateRows'||(table!=='restraintRows'&&indices.length))throw Error('Station already has this source definition');
  next.push({branchName:branch,nodeNumber:node,...values});
 }else{
  if(!Number.isInteger(occurrence)||indices[occurrence]===undefined)throw Error('Source occurrence changed');
  const index=indices[occurrence];
  if(action==='remove'){
   if(!['restraintRows','dtxrRows'].includes(table))throw Error('Geometry and member/section deletion requires explicit source-table review');
   next.splice(index,1);
  }else{
   if(table==='coordinateRows'&&coordinates.filter(r=>String(Number(r.nodeNumber))===node).length>1)throw Error('Shared station: edit all branch occurrences explicitly in source tables');
   next[index]={...next[index],...values};
  }
 }
 const before={...tables},after={...tables,[table]:rewrite(tables[table],table,next,fields)};
 if(action==='update'&&JSON.stringify(next)===JSON.stringify(rows.map(clean)))throw Error('No source values changed');
 // Existing source validation is the authority. Other engineering holds are
 // generated by the unchanged build/review path, not bypassed here.
 const model=createBuilderModel(after);
 const route=model.branches.find(b=>b.branchName===branch)?.nodes||[];
 const p=n=>n.sourcePosition.map(Number);
 const edges=route.slice(1).map((n,i)=>({from:route[i].nodeNumber,to:n.nodeNumber,lengthMm:Math.hypot(...p(n).map((v,j)=>v-p(route[i])[j]))}));
 if(table==='coordinateRows'&&edges.some(e=>e.lengthMm===0&&[node,newNode].some(id=>id===e.from||id===e.to)))throw Error('Edit creates a zero-length or unrepresentable separation at current geometry precision');
 return {command:structuredClone(action==='insert'?{...command,newNode}:command),before,after,changes:{old:indices.map(i=>clean(rows[i])),new:next.filter(r=>station(r,branch,action==='insert'?newNode:node)),route:edges.filter(e=>[node,newNode].some(id=>id===e.from||id===e.to))},authority:'DRAFT_ONLY'};
}
export function sequentialEditIsCurrent(tables,preview){return !!preview&&Object.keys(TABLES).every(k=>tables[k]===preview.before[k]);}
export function sequentialUndoIsCurrent(tables,preview){return !!preview&&Object.keys(TABLES).every(k=>tables[k]===preview.after[k]);}
