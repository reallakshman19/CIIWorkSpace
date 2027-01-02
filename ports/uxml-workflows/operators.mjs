// Typed graph operators feed the existing report-only workflow DAG and macro
// table contract. A graph is reconstructed, never accepted on claimed hash.
import {AUTHORITY,TEMPLATE_SCHEMA,exactKeys,identifier,stableJson,hashBytes,makeArtifact,immutable} from '../../core/workflow/contracts.mjs';
import {operatorRegistry,executeWorkflow,validateTemplate} from '../../core/workflow/runner.mjs';
import {readEvidenceGraph} from './graph.mjs';
import {roleMembership} from './membership.mjs';
import {auditFamilies} from './family-audit.mjs';
import {normalizedFamilyBundle} from './normalized-family.mjs';
import {analyzeSupportSteel} from './support-steel.mjs';
import {openRelationshipSession,isLiveRelationshipSession} from './relationships.mjs';
import {macroRegistry} from '../workflow-templates/macro-operators.mjs';
import {typedDecimal} from '../workflow-templates/typed-report.mjs';
import {encodeSource} from '../workflow-templates/table-source.mjs';
import {xmlAttribute} from '../../core/strict-xml.mjs';
import {zip,encode} from '../../vendor/converters/tabs/model-converters/history/archive.js';
const V='1.0.0',G='evidence.uxml',T='macro.table',M='CIIWorkSpace.MacroTable/1',MAX=100000;
const check=(ok,msg)=>{if(!ok)throw Error(msg)},unique=a=>[...new Set(a)],refs=a=>[...new Map(a.map(x=>[stableJson(x),x])).values()];
const field=(id,kind='text',unit)=>({id,kind,...(unit?{unit}:{})});
const present=(value,w=[])=>({state:'PRESENT',value,refs:w}),unknown=(reason,w=[])=>({state:'UNKNOWN',value:null,reason,refs:w});
const val=(r,k)=>r.cells[k]?.state==='PRESENT'?r.cells[k].value:null;
const row=(id,cells,review=[],lineage=[])=>({id,cells,review:unique(review),lineage:unique(lineage)});
const table=(fields,rows,diagnostics=[],grain='OBJECT_OCCURRENCE')=>({schema:M,authority:AUTHORITY,fields,rows,diagnostics,grain});
const result=t=>({status:t.diagnostics.length||t.rows.some(r=>r.review.length)?'REVIEW':'PASS',data:t,diagnostics:t.diagnostics.slice(0,100)});
const op=(id,inputs,output,validate,run)=>({id,version:V,inputs,output,validate,run});
const fields=(t,ids)=>{check(t.schema===M&&t.authority===AUTHORITY,'Invalid graph table');const map=new Map(t.fields.map(f=>[f.id,f]));return ids.map(id=>{const f=map.get(id);check(f,'Unknown table field '+id);return f})};
function ids(v,min=1,max=64){check(Array.isArray(v)&&v.length>=min&&v.length<=max&&new Set(v).size===v.length,'Invalid field list');v.forEach(x=>identifier(x))}
function select(g,role,type){const r=g.header.profile.roles.find(x=>x.id===role);check(r,'Unknown graph role');return g.objects.filter(o=>roleMembership(o,r)&&(type===undefined||o.type===type))}
const wFor=(g,o,f)=>[{graphSha:g.sha,objectId:o.id,source:o.witness,...(f?{field:f,witness:o.fields[f]?.witness??null}:{})}];
// Only runGraphReport can supply this private, per-invocation verified graph.
// Externally supplied artifacts and direct operator invocations still reconstruct.
const verifiedReportGraph=Symbol('verified report graph');
async function graph(v,ctx){const cached=ctx?.[verifiedReportGraph],g=cached&&v.text===cached.text?cached:await readEvidenceGraph(v.text);check(v.sha===g.sha,'Graph input digest mismatch');return g}
function selection(p){identifier(p.role);if(p.type!==undefined)check(typeof p.type==='string'&&p.type.length<=512,'Invalid selected object type')}
const extract=op('graph.extract',[G],T,p=>{exactKeys(p,['role','type','columns','where'],'extract');selection(p);check(Array.isArray(p.columns)&&p.columns.length<=64,'Invalid extraction fields');ids(p.columns.map(c=>c.out),0);for(const c of p.columns){exactKeys(c,['out','field','layer'],'column');identifier(c.field);check(['raw','normalized'].includes(c.layer),'Declare raw or normalized')};if(p.where!==undefined){check(Array.isArray(p.where)&&p.where.length<=8,'Invalid filter');for(const x of p.where){exactKeys(x,['field','mode','value'],'filter');identifier(x.field);check(['exact','regex'].includes(x.mode)&&typeof x.value==='string'&&x.value.length<=200,'Invalid filter');if(x.mode==='regex')new RegExp(x.value)}}},async([input],p,ctx)=>{
 const g=await graph(input,ctx),role=g.header.profile.roles.find(r=>r.id===p.role);check(role,'Unknown role');const fm=new Map(role.fields.map(f=>[f.id,f]));
 const base=[field('objectId'),field('sourceId'),field('objectType'),field('label')];
 const cols=p.columns.map(c=>{const f=fm.get(c.field);check(f,'Unknown graph field '+c.field);return field(c.out,f.kind==='numeric'?'decimal':'text',f.unit)});
 ids([...base,...cols].map(f=>f.id),1,68);for(const x of p.where??[])check(fm.has(x.field),'Unknown filter field');
 const out=[],diagnostics=[],ragged=new Set(g.diagnostics.filter(d=>d.code==='ROW_WIDTH_MISMATCH').map(d=>d.id));
 const predicates=(p.where??[]).map(x=>({...x,re:x.mode==='regex'?new RegExp(x.value):null}));
 for(const o of select(g,p.role,p.type)){
  const states=predicates.map(x=>{const f=o.fields[x.field];if(ragged.has(o.id)||f?.state!=='PRESENT')return null;return x.mode==='exact'?f.raw===x.value:f.raw.length>4096?null:x.re.test(f.raw)});
  if(states.includes(false))continue;const review=ragged.has(o.id)?['ROW_WIDTH_MISMATCH']:[];if(states.includes(null)){review.push('FILTER_NOT_EVALUATED');diagnostics.push({code:'FILTER_NOT_EVALUATED',object:o.id})}
  const w=wFor(g,o),cells={objectId:present(o.id,w),sourceId:present(o.witness.source,w),objectType:present(o.type,w),label:present(o.label,w)};
  for(const c of p.columns){const v=o.fields[c.field],fw=wFor(g,o,c.field);if(!ragged.has(o.id)&&v?.state==='PRESENT')cells[c.out]=present(v[c.layer],fw);else{cells[c.out]=unknown(ragged.has(o.id)?'ROW_WIDTH_MISMATCH':v?.state??'NOT_DECLARED',fw);review.push('FIELD_'+(ragged.has(o.id)?'ROW_WIDTH_MISMATCH':v?.state??'NOT_DECLARED')+':'+c.out)}}
  out.push(row('o'+(out.length+1),cells,review,[o.id]));if(out.length>MAX)throw Error('Extraction row limit');
 }
 return result(table([...base,...cols],out,diagnostics));
});
const audit=op('graph.audit',[T],T,p=>{exactKeys(p,['required','uniqueKeys'],'audit');ids(p.required,0);ids(p.uniqueKeys,0)},async([t],p)=>{
 fields(t,[...p.required,...p.uniqueKeys]);check(!t.fields.some(f=>f.id==='auditStatus'),'auditStatus already exists');
 const groups=new Map();for(const r of t.rows){const v=p.uniqueKeys.map(k=>val(r,k));if(p.uniqueKeys.length&&v.every(x=>x!==null)){const k=stableJson(v);groups.set(k,(groups.get(k)??0)+1)}}
 const out=t.rows.map(r=>{const reasons=[...r.review];for(const k of p.required)if(val(r,k)===null||val(r,k)==='')reasons.push('REQUIRED_UNRESOLVED:'+k);if(p.uniqueKeys.length){const key=p.uniqueKeys.map(k=>val(r,k));if(key.some(x=>x===null||x===''))reasons.push('KEY_UNRESOLVED');else if((groups.get(stableJson(key))??0)>1)reasons.push('DUPLICATE_KEY')}return row(r.id,{...r.cells,auditStatus:present(reasons.length?'REVIEW':'CHECKED_IN_REPORT',refs(Object.values(r.cells).flatMap(c=>c.refs)))},reasons,r.lineage)});
 return result(table([...t.fields,field('auditStatus')],out,t.diagnostics,t.grain));
});
const pivot=op('graph.pivot',[T],T,p=>{exactKeys(p,['keys','category','categories','grainField'],'pivot');ids(p.keys,1,8);identifier(p.category);identifier(p.grainField);check(Array.isArray(p.categories)&&p.categories.length>0&&p.categories.length<=32,'Invalid category declarations');ids(p.categories.map(c=>c.out));for(const c of p.categories){exactKeys(c,['value','out'],'category');check(typeof c.value==='string','Text category required')}check(new Set(p.categories.map(c=>c.value)).size===p.categories.length,'Duplicate category');ids([...p.keys,...p.categories.map(x=>x.out),'totalDistinct'],1,64)},async([t],p)=>{
 fields(t,[...p.keys,p.category,p.grainField]);const groups=new Map(),diagnostics=[...t.diagnostics];for(const r of t.rows){const key=p.keys.map(k=>val(r,k)),k=key.some(v=>v===null)?stableJson(['UNRESOLVED',r.id]):stableJson(key);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)}
 const out=[];for(const group of groups.values()){const cells={},review=unique(group.flatMap(r=>r.review)),lineage=unique(group.flatMap(r=>r.lineage));for(const k of p.keys){const v=val(group[0],k),w=refs(group.flatMap(r=>r.cells[k]?.refs??[]));cells[k]=v===null?unknown('UNRESOLVED_GROUP',w):present(v,w)}
  const values=new Map(),total=new Set(),unknownGrain=new Set();for(const r of group){const id=val(r,p.grainField),cat=val(r,p.category);if(id===null||id===''){review.push('GRAIN_UNRESOLVED');continue}total.add(id);if(cat===null||!p.categories.some(x=>x.value===cat)){unknownGrain.add(id);continue}if(!values.has(cat))values.set(cat,new Set());values.get(cat).add(id)}
  const allRefs=refs(group.flatMap(r=>r.cells[p.grainField]?.refs??[]));for(const c of p.categories){const set=values.get(c.value)??new Set(),w=refs(group.filter(r=>set.has(val(r,p.grainField))&&val(r,p.category)===c.value).flatMap(r=>r.cells[p.grainField]?.refs??[]));cells[c.out]=present(String(set.size),w)}cells.totalDistinct=present(String(total.size),allRefs);
  if(unknownGrain.size)review.push('UNDECLARED_OR_UNKNOWN_CATEGORY');if([...values.values()].reduce((a,s)=>a+s.size,0)>total.size)review.push('MULTIPLE_CATEGORY_MEMBERSHIP');
  out.push(row('g'+(out.length+1),cells,review,lineage));}
 return result(table([...fields(t,p.keys),...p.categories.map(x=>field(x.out,'decimal','unitless')),field('totalDistinct','decimal','unitless')],out,diagnostics,'DISTINCT_DECLARED_GRAIN_PER_GROUP'));
});
async function snap(g,recipe){return (await openRelationshipSession(g.text,recipe)).candidateSnapshot()}
const relColumns=[field('sourceObject'),field('targetObject'),field('relationKind'),field('classification')];
const relation=op('graph.relation',[G],T,p=>{exactKeys(p,['recipe'],'relation');check(p.recipe&&typeof p.recipe==='object','Relationship recipe required')},async([input],p,ctx)=>{
 const g=await graph(input,ctx),s=await snap(g,p.recipe),by=new Map(g.objects.map(o=>[o.id,o])),src=new Set(),tgt=new Set(),out=[];
 if(s.edges.length>MAX)throw Error('Relationship export row limit; narrow roles');
 const add=(a,b,c)=>{const x=a?by.get(a):null,y=b?by.get(b):null,w=refs([...(x?wFor(g,x):[]),...(y?wFor(g,y):[])]);out.push(row('r'+(out.length+1),{sourceObject:a?present(a,w):unknown('NO_SOURCE_IN_EVIDENCE',w),targetObject:b?present(b,w):unknown('NO_TARGET_IN_EVIDENCE',w),relationKind:present(s.recipe.kind,w),classification:present(c,w)},[c],[a,b].filter(Boolean)))};
 for(const e of s.edges){src.add(e.a);tgt.add(e.b);add(e.a,e.b,e.classification)}
 const statuses=new Map(s.sourceStatus),invalidB=new Set(s.invalidTargets),uncertainB=new Set(s.uncertainTargets);for(const a of s.sourceIds)if(!src.has(a))add(a,null,s.complete?statuses.get(a)??'REVIEW':'INCOMPLETE_SEARCH');
 for(const b of s.targetIds)if(!tgt.has(b))add(null,b,!s.complete||invalidB.has(b)||uncertainB.has(b)?'TARGET_REVIEW':'TARGET_ONLY_EVIDENCE');
 check(out.length<=MAX,'Relation row limit');return result(table(relColumns,out,s.complete?[]:[{code:'CANDIDATE_SEARCH_INCOMPLETE'}],'CANDIDATE_PAIR_OR_UNASSOCIATED_OCCURRENCE'));
});
const traversal=op('graph.traverse',[G],T,p=>{exactKeys(p,['sourceRole','targetRole','sourceType','targetType','direction','depth','kinds','relationships'],'traverse');identifier(p.sourceRole);identifier(p.targetRole);check(['forward','reverse','both'].includes(p.direction)&&Number.isInteger(p.depth)&&p.depth>=1&&p.depth<=8,'Bounded direction/depth required');ids(p.kinds,1,8);check(Array.isArray(p.relationships)&&p.relationships.length<=6,'Relationship count limit')},async([input],p,ctx)=>{
 const g=await graph(input,ctx),nodes=new Map(g.objects.map(o=>[o.id,o])),starts=select(g,p.sourceRole,p.sourceType),targets=new Set(select(g,p.targetRole,p.targetType).map(o=>o.id)),adj=new Map(),diagnostics=[],out=[];let complete=true,budget=1000000;
 const add=(a,b,kind,authority)=>{if(!p.kinds.includes(kind))return;const link=(x,y)=>{if(!adj.has(x))adj.set(x,[]);adj.get(x).push({to:y,kind,authority})};if(p.direction!=='reverse')link(a,b);if(p.direction!=='forward')link(b,a)};
 for(const e of g.edges)add(e.from,e.to,e.kind,e.authority);
 for(const recipe of p.relationships){const s=await snap(g,recipe);if(!s.complete||s.sourceStatus.some(([,status])=>['INCOMPLETE_JOIN_EVIDENCE','INVALID_JOIN_KEY','CANDIDATE_DENSITY_REVIEW'].includes(status))||s.invalidTargets.length)complete=false;for(const e of s.edges)add(e.a,e.b,e.kind,e.authority)}
 const cols=[...relColumns,field('path'),field('depth','decimal','unitless')];
 function emit(a,b,path,status){const w=refs(path.map(x=>wFor(g,nodes.get(x.id))[0]));out.push(row('p'+(out.length+1),{sourceObject:present(a,w),targetObject:b?present(b,w):unknown(status,w),relationKind:present('BOUNDED_PATH',w),classification:present(status,w),path:present(stableJson(path),w),depth:present(String(path.length-1),w)},[status],path.map(x=>x.id)));if(out.length>MAX)throw Error('Path output limit; narrow scope')}
 for(const o of starts){let hits=0,localLimit=false;const visited=new Set([o.id]),queue=[[{id:o.id,kind:null,authority:'SOURCE_OCCURRENCE'}]];
  for(let i=0;i<queue.length;i++){const path=queue[i],id=path.at(-1).id;if(path.length>1&&targets.has(id)){hits++;emit(o.id,id,path,'WITNESSED_PATH_REVIEW_ONLY')}if(path.length>p.depth)continue;for(const e of adj.get(id)??[]){if(--budget<0){localLimit=true;complete=false;break}if(visited.has(e.to))continue;visited.add(e.to);queue.push([...path,{id:e.to,kind:e.kind,authority:e.authority}])}if(localLimit)break}
  if(!hits)emit(o.id,null,[{id:o.id,kind:null,authority:'SOURCE_OCCURRENCE'}],complete&&!localLimit?'NO_PATH_WITHIN_DECLARED_SCOPE':'PATH_SEARCH_INCOMPLETE');
 }
 if(!complete)diagnostics.push({code:'PATH_SEARCH_OR_RELATION_EVIDENCE_INCOMPLETE'});return result(table(cols,out,diagnostics,'ONE_WITNESSED_PATH_PER_START_TARGET_PAIR'));
});
const xesc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\r','&#13;');
const jesc=v=>xesc(stableJson(v).replace(/[\ufffe\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16)));
const quote=s=>'"'+String(s??'').replaceAll('"','""')+'"';
const display=v=>Array.isArray(v)?v.join(' | '):v??'';
const excelCol=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
async function xlsx(headers,body){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',r='http://schemas.openxmlformats.org/officeDocument/2006/relationships',p='http://schemas.openxmlformats.org/package/2006/relationships';
 if([headers,...body].some(r=>r.some(v=>String(v).length>32767||/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(String(v)))))throw Error('Cell exceeds exact XML/Excel text contract');
 const sheet='<worksheet xmlns="'+ns+'"><sheetData>'+[headers,...body].map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>'<c r="'+excelCol(j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xesc(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>';
 return zip(new Map(Object.entries({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>','_rels/.rels':'<Relationships xmlns="'+p+'"><Relationship Id="rId1" Type="'+r+'/officeDocument" Target="xl/workbook.xml"/></Relationships>','xl/workbook.xml':'<workbook xmlns="'+ns+'" xmlns:r="'+r+'"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+p+'"><Relationship Id="rId1" Type="'+r+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':sheet}).map(([k,v])=>[k,encode(v)])));
}
const report=op('graph.report',[T],'evidence.report',p=>{exactKeys(p,['columns','labels'],'report');ids(p.columns,1,64);if(p.labels!==undefined){check(Array.isArray(p.labels)&&p.labels.length===p.columns.length&&new Set(p.labels).size===p.labels.length&&p.labels.every(x=>typeof x==='string'&&x.length>0&&x.length<128&&!['Review status','Source lineage'].includes(x)),'Invalid output labels')}},async([t],p)=>{
 const fs=fields(t,p.columns),headers=[...(p.labels??p.columns),'Review status','Source lineage'],body=t.rows.map(r=>[...p.columns.map(k=>display(val(r,k))),r.review.join(' | '),stableJson(r.lineage)]);
 const safe=(v,kind)=>kind==='decimal'&&typedDecimal(String(v))?v:/^\s*[=+\-@\t\r]/.test(String(v))?"'"+v:v;
 const csv=[headers.map(h=>quote(safe(h,'text'))).join(','),...body.map(r=>r.map((v,i)=>quote(safe(v,fs[i]?.kind??'text'))).join(','))].join('\r\n')+'\r\n';
 let bytes=null,xlsxWarning=null;try{bytes=await xlsx(headers,body)}catch(e){xlsxWarning=e.message}const header={schema:'uxml-evidence-report-v1',authority:AUTHORITY,analysisRelease:'BLOCKED',grain:t.grain??'REPORT_TABLE',columns:fs,labels:headers,rowCount:t.rows.length,sourceTableSha:await hashBytes(stableJson(t))};
 const uxml='<?xml version="1.0" encoding="UTF-8"?>\n<UXML schemaVersion="uxml-evidence-report-v1" profile="UXML-EVIDENCE-REPORT">\n<Header data="'+xmlAttribute(stableJson(header).replace(/[\ufffe\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16)))+'"/>\n<EvidenceReportRows>\n'+t.rows.map(r=>'<Item>'+jesc(r)+'</Item>').join('\n')+'\n</EvidenceReportRows>\n<EvidenceReportDiagnostics>'+jesc(t.diagnostics)+'</EvidenceReportDiagnostics>\n</UXML>\n';
 return {status:t.rows.some(r=>r.review.length)||t.diagnostics.length||xlsxWarning?'REVIEW':'PASS',data:{header,rows:t.rows.length,preview:body.slice(0,50),headers,csv,uxml,xlsxBase64:bytes?encodeSource(bytes):null,sha:{csv:await hashBytes(csv),uxml:await hashBytes(uxml),xlsx:bytes?await hashBytes(bytes):null},diagnostics:[...t.diagnostics,...(xlsxWarning?[{code:'XLSX_NOT_EVALUATED',message:xlsxWarning}]:[])]}};
});
const navisCols=['viewGuid','viewName','tagId','commentId','supportHint','rawNote','SupportISONOTE','confidence','basis','x','y','z'];
const navisLabels=['Navis View GUID','Navis View Name','Navis Tag ID','Navis Comment ID','Support Text Hint','Raw Comment','Support ISONOTE','confidence','Basis','X','Y','Z'];
const navisExtract=op('navis.extract',[G],T,p=>{exactKeys(p,['role'],'Navis role');identifier(p.role)},async([input],p,ctx)=>{
 const g=await graph(input,ctx),r=g.header.profile.roles.find(r=>r.id===p.role);check(r?.adapter==='navis-tags','Choose a declared Navis Annotation role');
 const cols=navisCols.map(k=>{const f=r.fields.find(f=>f.id===k);return field(k,f?.kind==='numeric'?'decimal':'text',f?.unit)});
 const out=[];for(const o of select(g,p.role,'Annotation')){const w=wFor(g,o),cells={},raw=o.fields.rawNote,ready=raw?.state==='PRESENT'&&o.fields.noteStatus?.raw==='COMMENT_RESOLVED';
  for(const k of ['viewGuid','viewName','tagId','commentId','supportHint','rawNote','x','y','z']){const v=o.fields[k];cells[k]=v?.state==='PRESENT'?present(v.raw,wFor(g,o,k)):k==='rawNote'&&o.raw.commentBody!==null?present(o.raw.commentBody,wFor(g,o,k)):unknown(v?.state??'UNAVAILABLE',wFor(g,o,k))}
  cells.SupportISONOTE=ready?present(raw.raw,wFor(g,o,'rawNote')):unknown('COMMENT_LINK_REVIEW',w);cells.confidence=present(ready?'COMMENT_RESOLVED_REPORT_ONLY':'REVIEW',w);cells.basis=present('View-scoped exact tag/comment occurrence; no model support association or native restraint assertion',w);
  out.push(row('navis'+(out.length+1),cells,ready?[]:['COMMENT_LINK_REVIEW'],[o.id]));}
 return result(table(cols,out,g.diagnostics.filter(d=>d.source===r.source&&d.role===r.id),'ONE_NAVIS_TAG_OCCURRENCE'));
});
export function navisTemplate(roleId){return {schema:TEMPLATE_SCHEMA,id:'NavisTagISONOTE',version:V,label:'Navis Tag → ISONOTE (single-source extraction)',authority:AUTHORITY,inputs:[{id:'graph',kind:G}],steps:[{id:'notes',op:'navis.extract',version:V,inputs:['graph'],params:{role:roleId}},{id:'report',op:'graph.report',version:V,inputs:['notes'],params:{columns:navisCols,labels:navisLabels}}],outputs:['notes','report']}}
export async function navisReviewedReport(graphText,session,config){
 check(isLiveRelationshipSession(session),'Live relationship session required; imported receipts cannot issue note associations');exactKeys(config,['supportId','pipe','existingNote'],'support field mapping');identifier(config.supportId);for(const k of ['pipe','existingNote'])if(config[k])identifier(config[k]);
 const g=await readEvidenceGraph(graphText),snap=session.candidateSnapshot(),receipt=session.receipt();check(snap.graphSha===g.sha&&receipt.runSha===snap.runSha&&receipt.graphSha===g.sha,'Stale graph relationship receipt');
 const source=g.header.profile.roles.find(r=>r.id===snap.recipe.sourceRole),target=g.header.profile.roles.find(r=>r.id===snap.recipe.targetRole);check(source?.adapter==='navis-tags'&&target?.adapter!=='navis-tags','Choose Navis Annotation as source and support role as target');
 for(const k of ['supportId','pipe','existingNote'])if(config[k])check(target.fields.some(f=>f.id===config[k]),'Explicit target field not declared');
 const by=new Map(g.objects.map(o=>[o.id,o])),byTarget=new Map(),bySource=new Map(),accepted=new Map(),acceptedSource=new Map();const add=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v)};for(const e of snap.edges){add(byTarget,e.b,e);add(bySource,e.a,e)}
 for(const d of receipt.decisions)if(d.disposition==='REVIEWED_CANDIDATE'||d.disposition==='MANUAL_REPORT_ONLY'){add(accepted,d.b,d);add(acceptedSource,d.a,d)}
 const cols=['supportId','pipe','existingNote','SupportISONOTE','proposedNote','confidence','basis','viewGuid','tagId','commentId','alternate','targetObject'].map(k=>field(k));
 const rows=[];for(const id of snap.targetIds){const o=by.get(id),w=wFor(g,o),candidates=byTarget.get(id)??[],decisions=accepted.get(id)??[],d=decisions.length===1?decisions[0]:null,tag=d?by.get(d.a):null,note=tag?.fields.rawNote;
  const targetV=k=>{const f=config[k]&&o.fields[config[k]];return f?.state==='PRESENT'?present(f.raw,wFor(g,o,config[k])):unknown('TARGET_FIELD_UNRESOLVED',w)};
  const sourceUnique=!!d&&bySource.get(d.a)?.length===1&&acceptedSource.get(d.a)?.length===1;
  const qualified=snap.complete&&sourceUnique&&candidates.length===1&&d?.disposition==='REVIEWED_CANDIDATE'&&d.classification==='ELIGIBLE_CANDIDATE_REVIEW'&&candidates[0].a===d.a&&note?.state==='PRESENT'&&tag.fields.noteStatus?.raw==='COMMENT_RESOLVED'&&o.fields[config.supportId]?.state==='PRESENT';
  const tw=tag?wFor(g,tag,'rawNote'):[],tagV=k=>tag?.fields[k]?.state==='PRESENT'?present(tag.fields[k].raw,wFor(g,tag,k)):unknown('NO_REVIEWED_TAG',w);
  const status=qualified?'REVIEWED_REPORT_ASSOCIATION':candidates.length>1?'AMBIGUOUS_TAGS_REVIEW':d&&!sourceUnique?'AMBIGUOUS_SUPPORTS_REVIEW':!snap.complete?'INCOMPLETE_SEARCH':d?'MANUAL_OR_UNRESOLVED_REVIEW':'NO_REVIEWED_ASSOCIATION';
  rows.push(row('assoc'+(rows.length+1),{supportId:targetV('supportId'),pipe:targetV('pipe'),existingNote:targetV('existingNote'),SupportISONOTE:qualified?present(note.raw,tw):unknown(status,w),proposedNote:note?.state==='PRESENT'?present(note.raw,tw):unknown(status,w),confidence:present(status,w),basis:present((d?d.reason+' · ':'')+'Report association; no native restraint edits',w),viewGuid:tagV('viewGuid'),tagId:tagV('tagId'),commentId:tagV('commentId'),alternate:present(stableJson(candidates.map(e=>({annotation:e.a,classification:e.classification}))),w),targetObject:present(id,w)},qualified?[]:[status],[id,...(tag?[tag.id]:[])]));
 }
 const t=table(cols,rows,[],'ONE_TARGET_SUPPORT_OCCURRENCE'),p={columns:cols.map(c=>c.id),labels:['Name of the element','PIPE','ISOMETRIC NOTES','Support ISONOTE','Proposed Note','confidence','Basis','Navis View GUID','Navis Tag ID','Navis Comment ID','Alternate Match','Target Object']};
 const reportResult=await report.run([t],p);
 check(session.receipt().receiptSha===receipt.receiptSha,'Stale reviewed note report; review changed during generation');
 return {report:reportResult.data,receipt:{schema:'CIIWorkSpace.NavisReviewedReport/1',authority:AUTHORITY,graphSha:g.sha,relationshipRunSha:snap.runSha,relationshipReceiptSha:receipt.receiptSha,registration:receipt.registration??null,reviewRevision:receipt.revision,outputSha:reportResult.data.sha,config}};
}
const supportSteelCols=['supportFamilyId','supportMemberId','steelMemberId','scope','relationKind','relationshipStatus','evidenceClass','contactEvidenceStatus','distanceMm','basis','path','alternate','sourceObject','targetObject'];
const supportSteelLabels=['Support Family','Exact Support Member','Exact Steel/Member','Source Branch Scope','Relationship Kind','Relationship Status','Evidence Class','Contact Evidence Status','Distance mm (bounds)','Basis','Witnessed Path','Alternatives','Source Object','Target Object'];
const supportSteel=op('steel.relationships',[G],T,p=>{exactKeys(p,['toleranceMm','normalizeIds'],'Support Steel parameters');check(typedDecimal(p.toleranceMm)&&Number(p.toleranceMm)>=0&&typeof p.normalizeIds==='boolean','Explicit nonnegative tolerance and normalization')},async([input],p,ctx)=>{
 const g=await graph(input,ctx),analysis=analyzeSupportSteel(g,p),by=new Map(g.objects.map(o=>[o.id,o])),get=(o,k)=>o?.fields[k]?.state==='PRESENT'?o.fields[k].raw:null;
 const f=supportSteelCols.map(k=>k==='distanceMm'?field(k,'decimal','mm'):field(k));
 const rows=analysis.rows.map((r,i)=>{const a=by.get(r.source),b=by.get(r.target),w=refs(r.path.flatMap(n=>by.has(n.id)?wFor(g,by.get(n.id)):[])),cell=(v,reason='NOT_EVALUATED')=>v===null||v===undefined?unknown(reason,w):present(v,w);
  return row('s'+(i+1),{supportFamilyId:cell(get(a,'familyRoot')),supportMemberId:cell(get(a,'identity')),steelMemberId:cell(b?get(b,'identity'):get(a,'structureRef')??get(a,'steelRef')),scope:cell(get(a,'scope')),relationKind:cell(r.kind),relationshipStatus:cell(r.status),evidenceClass:cell(r.kind==='LEGACY_OBSERVATION'?'IMPORTED_REPORT_ONLY':r.kind==='EXPLICIT_REFERENCE'?'DECLARED_REFERENCE_EVIDENCE':'CANDIDATE_EVIDENCE_ONLY'),contactEvidenceStatus:cell('PHYSICAL_CONTACT_NOT_EVALUATED'),distanceMm:cell(r.distanceMm===null?null:String(r.distanceMm)),basis:cell(r.basis),path:cell(stableJson(r.path)),alternate:cell(stableJson(r.alternates)),sourceObject:cell(r.source),targetObject:cell(r.target)},[r.status],r.path.map(x=>x.id));
 });
 return result(table(f,rows,analysis.diagnostics,'SUPPORT_STEEL_CANDIDATE_OR_UNRESOLVED_OCCURRENCE'));
});
export function supportSteelTemplate({toleranceMm='25',normalizeIds=false}={}){return {schema:TEMPLATE_SCHEMA,id:'SupportSteel',version:V,label:'Support / Steel relationship evidence',authority:AUTHORITY,inputs:[{id:'graph',kind:G}],steps:[{id:'relationships',op:'steel.relationships',version:V,inputs:['graph'],params:{toleranceMm,normalizeIds}},{id:'report',op:'graph.report',version:V,inputs:['relationships'],params:{columns:supportSteelCols,labels:supportSteelLabels}}],outputs:['relationships','report']}}
const familyDetailCols=['grain','familyRoot','exactMember','scope','source','objectType','auditStatus','registerStatus','candidateCount','observationCount','notes','witnessedPath','rawObservation','objectId'];
const familyDetailLabels=['Record Grain','Family Root','Exact Member / Observation','Exact Branch Scope','Source','Object Type','Audit Status','Register Status','Distinct Structural Candidates','Scoped Observation Count','Evidence / Exceptions','Witnessed Path','Raw Clash Observation','Object ID'];
const familySummaryCols=['grain','familyRoot','scope','source','memberOccurrences','distinctExactMembers','duplicateRows','reviewRows','structuralCandidateOccurrences','linkedObservationOccurrences','familyScopes','registerOccurrences','observationOccurrences','notes'];
const familySummaryLabels=['Summary Grain','Family Root','Exact Branch Scope','Source','Member Occurrences','Distinct Exact Members','Duplicate Rows','Review Rows','Members With Structural Candidates','Distinct Scoped Observation Links','Family Scopes (root metadata)','Register Occurrences','Observation Occurrences','Evidence / Exceptions'];
const familyAudit=op('family.audit',[G],'family.audit',p=>{exactKeys(p,['toleranceMm','normalizeIds','register'],'family audit');check(typedDecimal(p.toleranceMm)&&Number(p.toleranceMm)>=0&&typeof p.normalizeIds==='boolean','Declare tolerance and normalization');if(p.register!==null&&p.register!==undefined){exactKeys(p.register,['role','identityField','scopeField'],'register mapping');identifier(p.register.role);identifier(p.register.identityField);if(p.register.scopeField)identifier(p.register.scopeField)}},async([input],p,ctx)=>{
 const g=await graph(input,ctx),audit=auditFamilies(g,p);return {status:'REVIEW',data:{...audit,witnesses:Object.fromEntries(g.objects.filter(o=>o.raw).map(o=>[o.id,wFor(g,o)[0]]))},diagnostics:audit.diagnostics};
});
const familyDetails=op('family.details',['family.audit'],T,p=>exactKeys(p,[],'family detail'),async([a])=>{
 check(a.schema==='CIIWorkSpace.PSFamilyAudit/1'&&a.authority===AUTHORITY,'Invalid family audit result');
 const fs=familyDetailCols.map(id=>['candidateCount','observationCount'].includes(id)?field(id,'decimal','unitless'):field(id));
 const rows=a.details.map((r,i)=>{const w=refs(unique([r.id,...r.path.map(p=>p.id),...r.candidateIds,...r.observationIds,...r.matchedMembers,...(r.alternateMembers??[])]).map(id=>a.witnesses[id]).filter(Boolean)),v=x=>x===null||x===undefined?unknown('UNRESOLVED',w):present(x,w);
 return row('f'+(i+1),{grain:v(r.grain),familyRoot:v(r.family),exactMember:v(r.identity),scope:v(r.scope),source:v(r.source),objectType:v(r.objectType),auditStatus:v(r.status),registerStatus:v(r.registerStatus),candidateCount:v(String(r.candidateIds.length)),observationCount:v(String(r.observationIds.length)),notes:v(r.notes.join(' | ')),witnessedPath:v(stableJson(r.path)),rawObservation:v(r.rawObservation?stableJson(r.rawObservation):null),objectId:v(r.id)},r.notes,[r.id,...r.path.map(x=>x.id)]);});
 return result(table(fs,rows,a.diagnostics,'FAMILY_AUDIT_EVIDENCE_OCCURRENCE'));
});
const familySummaryOp=op('family.summary',['family.audit'],T,p=>exactKeys(p,[],'family summary'),async([a])=>{
 check(a.schema==='CIIWorkSpace.PSFamilyAudit/1'&&a.authority===AUTHORITY,'Invalid family audit result');const fs=familySummaryCols.map(id=>['grain','familyRoot','scope','source','notes'].includes(id)?field(id):field(id,'decimal','unitless'));
 const rows=a.summary.map((r,i)=>{const w=r.ids.map(id=>a.witnesses[id]).filter(Boolean),v=x=>x===null||x===undefined?unknown('UNRESOLVED',w):present(String(x),w),cells={grain:v(r.grain),familyRoot:v(r.family),scope:v(r.scope),source:v(r.source),notes:v(r.notes.join(' | '))};for(const k of familySummaryCols.slice(4,-1))cells[k]=v(r[k]);return row('summary'+(i+1),cells,r.notes,r.ids)});
 return result(table(fs,rows,a.diagnostics,'SCOPED_FAMILY_SUMMARY_AND_SEPARATE_OBSERVATION_INVENTORIES'));
});
const familyNormalized=op('family.normalized',['family.audit',G],'evidence.family.bundle',p=>exactKeys(p,[],'normalized family export'),async([a,input],p,ctx)=>{
 const g=await graph(input,ctx);check(a.graphSha===g.sha,'Normalized family graph digest mismatch');
 const data=await normalizedFamilyBundle(a,(t,params)=>report.run([t],params),g.diagnostics);
 return {status:'REVIEW',data,diagnostics:data.manifest.diagnostics};
});
export function familyAuditTemplate({toleranceMm='25',normalizeIds=false,register=null,normalized=false}={}){if(typeof normalized!=='boolean')throw Error('Explicit normalized family export flag required');if(normalized)return {schema:TEMPLATE_SCHEMA,id:'PSFamilyAuditNormalized',version:V,label:'PS / SL family clash audit · normalized evidence export',authority:AUTHORITY,inputs:[{id:'graph',kind:G}],steps:[{id:'audit',op:'family.audit',version:V,inputs:['graph'],params:{toleranceMm,normalizeIds,register}},{id:'details',op:'family.details',version:V,inputs:['audit'],params:{}},{id:'report',op:'graph.report',version:V,inputs:['details'],params:{columns:familyDetailCols,labels:familyDetailLabels}},{id:'normalizedBundle',op:'family.normalized',version:V,inputs:['audit','graph'],params:{}}],outputs:['report','normalizedBundle']};return {schema:TEMPLATE_SCHEMA,id:'PSFamilyAudit',version:V,label:'PS / SL family clash evidence audit',authority:AUTHORITY,inputs:[{id:'graph',kind:G}],steps:[{id:'audit',op:'family.audit',version:V,inputs:['graph'],params:{toleranceMm,normalizeIds,register}},{id:'details',op:'family.details',version:V,inputs:['audit'],params:{}},{id:'summary',op:'family.summary',version:V,inputs:['audit'],params:{}},{id:'report',op:'graph.report',version:V,inputs:['details'],params:{columns:familyDetailCols,labels:familyDetailLabels}},{id:'summaryReport',op:'graph.report',version:V,inputs:['summary'],params:{columns:familySummaryCols,labels:familySummaryLabels}}],outputs:['report','summaryReport']}}
export const graphRegistry=operatorRegistry([extract,audit,pivot,relation,traversal,report,navisExtract,supportSteel,familyAudit,familyDetails,familySummaryOp,familyNormalized,...['macro.transform','macro.lookupText','macro.join','macro.group','macro.groupEvidence','macro.setDifference','macro.compareNumbers','macro.explodeSet'].map(k=>macroRegistry.get(k)).filter(Boolean)]);
export function extractTemplate(graphRole,columns,{auditRequired=[],uniqueKeys=[]}={}){
 const steps=[{id:'extract',op:'graph.extract',version:V,inputs:['graph'],params:{role:graphRole,columns}}];if(auditRequired.length||uniqueKeys.length)steps.push({id:'audit',op:'graph.audit',version:V,inputs:['extract'],params:{required:auditRequired,uniqueKeys}});
 steps.push({id:'report',op:'graph.report',version:V,inputs:[steps.at(-1).id],params:{columns:['objectId','sourceId','objectType','label',...columns.map(x=>x.out),...(auditRequired.length||uniqueKeys.length?['auditStatus']:[])]}});
 return {schema:TEMPLATE_SCHEMA,id:'EvidenceExtract',version:V,label:'Evidence extract and optional audit',authority:AUTHORITY,inputs:[{id:'graph',kind:G}],steps,outputs:['report']};
}
export async function runGraphReport(text,template,opts={}){
 const g=await readEvidenceGraph(text),checked=validateTemplate(template,graphRegistry);check(checked.inputs.length===1&&checked.inputs[0].id==='graph'&&checked.inputs[0].kind===G,'One source-backed graph input required');
 const artifact=await makeArtifact(G,{text:g.text,sha:g.sha});
 // Scope reuse to this execution; no shared cache or caller-provided trust token.
 const registry=new Map(graphRegistry);for(const [id,op] of graphRegistry)if(op.inputs.includes(G))registry.set(id,Object.freeze({...op,run:(inputs,params,ctx)=>op.run(inputs,params,{...ctx,[verifiedReportGraph]:g})}));
 return executeWorkflow(checked,{graph:artifact},registry,opts);
}
