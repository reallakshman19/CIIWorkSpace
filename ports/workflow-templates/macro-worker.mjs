import {tableArtifact} from './foundation.mjs';
import {readTable,sourceInput} from './table-source.mjs';
import {executeMacro,validateMacro} from './macro-operators.mjs';
import {macroGraph,macroGeometry} from './macro-graph.mjs';
let result=null,template=null,graph=null,activeInputs=null,running=false;
const input=async x=>{if(x?.blob){if(x.blob.size>16*1024*1024)throw Error('Source byte limit');return new Uint8Array(await x.blob.arrayBuffer());}if(typeof x?.text==='string'&&x.text.length)return x.text;throw Error('Missing table source');};
const sourceOptions=(t,id,x)=>{const roles=[...new Set(t.steps.filter(s=>s.op==='table.reportUxml'&&s.inputs[0]===id).map(s=>s.params.profile.role))];if(roles.length!==1)throw Error('Source slot '+id+' requires one explicit profile role');return {role:roles[0],delimiter:x.delimiter,name:x.name};};
const get=id=>{if(!result?.outputs[id])throw Error('No current artifact '+id);return result.outputs[id];};
function frame(id){const s=template.steps.find(x=>x.id===id&&x.op==='macro.registerFrame');if(!s)throw Error('Unknown frame step');const A=get(s.inputs[0]),B=get(s.inputs[1]);return {sourceSha:A.sha,targetSha:B.sha,source:s.inputs[0],target:s.inputs[1],geometry:{A:macroGeometry(A.data,s.params.sourceAxes),B:macroGeometry(B.data,s.params.targetAxes)},registration:result.outputs[id]?.data.registration??null,sourceRows:A.data.rows.slice(0,200).map(r=>({id:r.id,label:r.cells[A.data.fields[0]?.id]?.value??r.id,lineage:r.lineage})),targetRows:B.data.rows.slice(0,200).map(r=>({id:r.id,label:r.cells[B.data.fields[0]?.id]?.value??r.id,lineage:r.lineage}))};}
function summary(){return {runSha:result.runSha,status:result.status,stages:result.stages,outputs:Object.entries(result.outputs).map(([id,x])=>({id,kind:x.kind,sha:x.sha,rows:x.data.rowCount??x.data.rows?.length??x.data.rows,registration:x.data.registration?.reason??null})),graphs:template.steps.filter(s=>['macro.join','macro.resolveIdentity','macro.spatialJoin'].includes(s.op)&&[s.id,...s.inputs].every(k=>result.outputs[k])).map(s=>s.id),contextReviews:template.steps.filter(s=>s.op==='macro.resolveIdentity'&&result.outputs[s.id]?.data.relation).map(s=>{const x=result.outputs[s.id].data.relation;return {id:s.id,leftSha:x.leftSha,rightSha:x.rightSha,pending:x.proposals.length-x.accepted.length,accepted:x.accepted.length,canAccept:x.canAccept};}),declarations:template.steps.filter(s=>s.op==='macro.lookupText').map(s=>({id:s.id,declaration:s.params.declaration,enabled:s.params.enabled!==false})),frames:template.steps.filter(s=>s.op==='macro.registerFrame'&&s.inputs.every(k=>result.outputs[k])).map(s=>s.id)};}
self.onmessage=async({data:{id,kind,args}})=>{const send=(event,value)=>self.postMessage({id,event,value});try{
 if(kind==='inspect'){const t=validateMacro(args.template),r={};for(const {id:k} of t.inputs){try{const x=args.sources[k],raw=await readTable(await sourceInput(await input(x),sourceOptions(t,k,x)));r[k]={rows:raw.rows.length,headers:raw.columns,diagnostics:raw.diagnostics.slice(0,50),preview:raw.rows.slice(0,10),delimiter:raw.delimiter};}catch(e){r[k]={error:e.message};}}send('result',r);}
 else if(kind==='run'||kind==='context.accept'){
 if(running)throw Error('Macro run already in progress');running=true;
 try{
  if(kind==='run'){
   result=null;graph=null;activeInputs=null;template=validateMacro(args.template);
   const inputs={};for(const {id:k} of template.inputs){const x=args.sources[k];inputs[k]=await tableArtifact(await input(x),sourceOptions(template,k,x));}
   activeInputs=inputs;result=await executeMacro(template,inputs,{onStage:s=>send('stage',s)});
  }else{
   const priorRun=result;
   if(!priorRun||!activeInputs||priorRun.runSha!==args.runSha)throw Error('Stale context acceptance; run current macro first');
   const next=structuredClone(template),s=next.steps.find(x=>x.id===args.stepId&&x.op==='macro.resolveIdentity'),rel=priorRun.outputs[args.stepId]?.data.relation;
   if(!s||!rel?.canAccept||rel.proposals.length<=rel.accepted.length)throw Error('No complete eligible fallback proposals');
   const binding={mode:args.mode,sourceSha:rel.leftSha,targetSha:rel.rightSha,priorRunSha:priorRun.runSha};
   if(args.mode==='selected'){
    if(!args.source||!args.target||!rel.proposals.some(q=>q.source===args.source&&q.target===args.target)||rel.accepted.some(q=>q.source===args.source))throw Error('Select a pending eligible source and target');
    binding.pairs=[...rel.accepted.map(({source,target})=>({source,target})),{source:args.source,target:args.target}];
   }else if(args.mode!=='all')throw Error('Unknown context acceptance mode');
   s.params.conflictReview=binding;
   template=validateMacro(next);result=null;graph=null;
   result=await executeMacro(template,activeInputs,{priorRun,onStage:s=>send('stage',s)});
  }
  send('result',summary());
 }finally{running=false;}
}
 else if(kind==='page'){const t=get(args.id).data;if(!Array.isArray(t.rows))throw Error('Select a row-table artifact');const offset=Math.max(0,Math.min(Math.floor((t.rows.length-1)/40)*40,args.offset??0));send('result',{fields:t.fields,rows:t.rows.slice(offset,offset+40),offset,total:t.rows.length,diagnostics:t.diagnostics.slice(0,50),registration:t.registration??null});}
 else if(kind==='download'){if(args==='audit'){if(!result)throw Error('No current run');send('result',JSON.stringify(result,null,2));}else{const x=get(args);send('result',x.data.text??JSON.stringify(x.data,null,2));}}
 else if(kind==='frame'){send('result',frame(args));}
 else if(kind==='graph.open'){graph=await macroGraph(result,template,args);send('result',true);}
 else if(kind.startsWith('graph.')){if(!graph)throw Error('Choose a current relationship stage');const m=kind.slice(6);if(!['page','pair','list','locate','geometry','review','revoke','receipt'].includes(m))throw Error('Unknown graph call');send('result',graph[m](args??{}));}
 else throw Error('Unknown macro worker action');
 }catch(e){send('error',String(e.message??e));}};
