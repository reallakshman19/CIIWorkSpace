import {readReportUxml} from './report-uxml.mjs';
import {reportMatcherView} from './generic-recipe.mjs';
import {inspectJoinPair} from '../uxml-review/dynamic-connectors.mjs';
import {reportCoordinates,FIELD_MODEL} from './typed-report.mjs';
const statuses={A:'source',B:'target'};
const bounded=(n,fallback=0)=>Number.isSafeInteger(n)&&n>=0?n:fallback;
export async function createReportGraph(output){
 const finding=output?.outputs?.findings?.data;
 if(finding?.authority!=='REPORT_ONLY')throw Error('No report evidence');
 const A=await readReportUxml(output.outputs.uxmlA.data.text),B=await readReportUxml(output.outputs.uxmlB.data.text);
 if(finding.aSha!==A.sha||finding.bSha!==B.sha)throw Error('Canvas report custody mismatch');
 const reports={A,B},rows={},byId={},byResult={},neighbors={A:new Map(),B:new Map()},coordinate={};
 for(const s of ['A','B']){
  const doc=reports[s],field=doc.header.profile.fields.find(f=>f.semanticRole==='identifier')??doc.header.profile.fields.find(f=>f.semanticRole==='key')??doc.header.profile.fields[0],groupBy=doc.header.profile.groupBy;
  byResult[s]=new Map(finding.rows.filter(r=>r[statuses[s]]).map((r,index)=>[r[statuses[s]],r]));
  rows[s]=doc.rows.map(r=>{const rr=byResult[s].get(r.id);if(!rr)throw Error('Canvas row lost from report');return {id:r.id,ordinal:r.ordinal,group:r.parentId,groupLabel:groupBy.map(k=>r.fields[k]?.raw??'').join(' / '),label:field?r.fields[field.id]?.raw??r.id:r.id,status:rr.status,reason:rr.reason};});
  byId[s]=new Map(doc.rows.map(r=>[r.id,r]));coordinate[s]=reportCoordinates(doc);
 }
 const c=finding.candidate,edgeData=c.graph?.edges??c.rows.flatMap(r=>r.hits.map(h=>[r.source,h.target])),complete=c.graph?.complete??(!c.limited&&!c.rows.some(r=>r.hitCount>r.hits.length));
 const edgeSet=new Set(),add=(m,k,val)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(val);};
 for(const [source,target] of edgeData){if(!byId.A.has(source)||!byId.B.has(target))throw Error('Invalid candidate edge');const key=source+'\0'+target;if(edgeSet.has(key))throw Error('Duplicate candidate edge');edgeSet.add(key);add(neighbors.A,source,target);add(neighbors.B,target,source);}
 if(c.graph?.complete){for(const r of c.rows)if((neighbors.A.get(r.source)?.length??0)!==r.hitCount)throw Error('Incomplete candidate graph');for(const [t,n] of c.graph.reverseCounts)if(neighbors.B.get(t)?.length!==n)throw Error('Reverse-count mismatch');}
 const view={A:reportMatcherView(A,'A'),B:reportMatcherView(B,'B')},rule={id:'report-row-connectors',source:'A',target:'B',cardinality:'1:1'},recipes=finding.parameters.joins??[finding.parameters.match],countInfo={A:new Map(c.rows.map(r=>[r.source,r.hitCount])),B:new Map(c.graph?.reverseCounts??[])};
 const reviewed=new Map();const inventory={A:rows.A.length,B:rows.B.length,edges:edgeData.length,complete,geometry:Object.fromEntries(['A','B'].map(s=>[s,{kind:coordinate[s].kind,points:coordinate[s].points.length,invalid:coordinate[s].invalid.length,segments:coordinate[s].segments.length,warnings:coordinate[s].warnings.length}]))};
 function page(args={}){
  const filtered={},pages={},status=args.status??'ALL',query=String(args.query??'').toLowerCase().trim(),limit=Math.min(80,Math.max(1,bounded(args.limit,40))),offsets=args.offsets??{};
  for(const s of ['A','B']){filtered[s]=rows[s].filter(r=>(status==='ALL'||r.status===status)&&(!query||r.id.toLowerCase().includes(query)||r.label.toLowerCase().includes(query)||r.groupLabel.toLowerCase().includes(query)));const offset=Math.min(bounded(offsets[s]),Math.max(0,filtered[s].length-1));pages[s]={rows:filtered[s].slice(offset,offset+limit).map(r=>({...r,hits:countInfo[s].get(r.id)??neighbors[s].get(r.id)?.length??0,hitCountComplete:complete})),total:filtered[s].length,offset};}
  const visibleB=new Set(pages.B.rows.map(r=>r.id)),edges=[];for(const r of pages.A.rows)for(const t of neighbors.A.get(r.id)??[])if(visibleB.has(t))edges.push({source:r.id,target:t,status:r.status,review:reviewed.get(r.id+'\0'+t)?.disposition??null});
  for(const e of reviewed.values())if(!edgeSet.has(e.source+'\0'+e.target)&&visibleB.has(e.target)&&pages.A.rows.some(r=>r.id===e.source))edges.push({source:e.source,target:e.target,status:'REVIEW',review:e.disposition,manual:true});
  // Clipped edge counts remain available even if the other page is offscreen.
  return {pages,edges,inventory:{...inventory,reviewed:reviewed.size}};
 }
 function pair({source,target}){
  const a=source?byId.A.get(source):null,b=target?byId.B.get(target):null;if(source&&!a||target&&!b)throw Error('Unknown report row');
  const full=(s,row)=>row?{id:row.id,ordinal:row.ordinal,rawCells:row.rawCells,fields:reports[s].header.profile.fields.map(f=>({id:f.id,header:f.aliases[0],ordinal:f.columnOrdinal??null,kind:f.kind,role:f.semanticRole??'unspecified',unit:f.unit??null,...row.fields[f.id]}))}:null;
  const matched=!!a&&!!b&&edgeSet.has(source+'\0'+target),selected=source?byResult.A.get(source):byResult.B.get(target),predicates=a&&b?inspectJoinPair(view.A,view.B,rule,recipes,source,target):[];
  const compared=selected?.source===source&&selected?.target===target?selected.fields:a&&b?finding.parameters.fields.map(f=>({label:f.label,source:a.fields[f.a]??null,target:b.fields[f.b]??null,status:'NOT_EVALUATED_REVIEW'})):[];
  return {A:full('A',a),B:full('B',b),matched,complete,classification:matched?selected?.status??'REVIEW':predicates.some(p=>p.status==='MISMATCH')?'REJECTED_PREDICATE':predicates.length?'REVIEW':'UNSELECTED_COUNTERPART',predicates,fields:compared,sourceHits:source?countInfo.A.get(source)??0:null,targetReverseCount:target?(countInfo.B.get(target)??(complete?neighbors.B.get(target)?.length??0:null)):null,review:source&&target?reviewed.get(source+'\0'+target)??null:null,authority:'REPORT_EVIDENCE_ONLY'};
 }
 function list({side,id,offset=0,limit=40}){if(!['A','B'].includes(side)||!byId[side].has(id))throw Error('Unknown report row');const arr=neighbors[side].get(id)??[],other=side==='A'?'B':'A',result=arr.slice(bounded(offset),bounded(offset)+Math.min(80,bounded(limit,40)));return {ids:result,total:arr.length,complete,oppositeSide:other};}
 function locate({side,id}){if(!['A','B'].includes(side))throw Error('Unknown side');const i=rows[side].findIndex(r=>r.id===id);if(i<0)throw Error('Unknown row');return i;}
 function review(args){if(!args||args.runSha!==output.runSha)throw Error('Review is not for current run');const {source,target,disposition,reason}=args;const e=pair({source,target});if(!e.A||!e.B||typeof reason!=='string'||!reason.trim()||reason.length>1000||!['REVIEWED_CANDIDATE','MANUAL_PAIR_REVIEW_ONLY'].includes(disposition))throw Error('Select two rows and give an explicit review reason');if(disposition==='REVIEWED_CANDIDATE'&&(!e.matched||e.classification!=='UNIQUE_CANDIDATE_EVIDENCE'||!complete))throw Error('Only complete unique candidate evidence can be reviewed as such');for(const v of reviewed.values())if((v.source===source||v.target===target)&&(v.source!==source||v.target!==target))throw Error('Remove the conflicting run-scoped disposition first');const entry={source,target,disposition,reason:reason.trim(),candidateClassification:e.classification,matched:e.matched,predicates:e.predicates,runSha:output.runSha,aSha:A.sha,bSha:B.sha,authority:'REPORT_REVIEW_ONLY'};reviewed.set(source+'\0'+target,entry);return entry;}
 function revoke({source,target,runSha}){if(runSha!==output.runSha)throw Error('Review is not for current run');return {removed:reviewed.delete(source+'\0'+target)};}
 function receipt(){return {schema:'CIIWorkSpace.ReportCanvasReview/1',runSha:output.runSha,aSha:A.sha,bSha:B.sha,authority:'REPORT_REVIEW_ONLY',decisions:[...reviewed.values()]};}
 return {inventory,page,pair,list,locate,review,revoke,receipt,geometry:()=>({A:coordinate.A,B:coordinate.B}),runSha:output.runSha};
}
