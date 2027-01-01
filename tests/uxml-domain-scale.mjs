import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,readEvidenceGraph,GRAPH_PROFILE} from '../ports/uxml-workflows/graph.mjs';
import {stagedRole,stagedPartitions} from '../ports/uxml-workflows/staged.mjs';
import {analyzeSupportSteel} from '../ports/uxml-workflows/support-steel.mjs';
import {auditFamilies} from '../ports/uxml-workflows/family-audit.mjs';
const n=Number(process.argv[2]??1000),mode=process.argv[3]??'shape';assert.ok(n>0&&n<=50000);
const t0=performance.now();let g;
if(mode==='shape'){
 const p=(x,y,z)=>({x,y,z}),bounds=(a,b)=>({min:a,max:b});
 const supports=Array.from({length:n},(_,i)=>{const x=i*1000;return {type:'ATTA',name:'PS-'+i,attributes:{NAME:'/PS-'+i+'.1',OWNER:'/P/B1',POS:p(x,0,10),BOUNDS:bounds(p(x-5,-5,5),p(x+5,5,15))}}});
 const beams=Array.from({length:n},(_,i)=>{const x=i*1000;return {type:'SCTN',name:'/SL-1/M'+i,attributes:{NAME:'/SL-1/M'+i,POS:p(x,0,-5),AXIS_START:p(x-20,0,-5),AXIS_END:p(x+20,0,-5),BOUNDS:bounds(p(x-20,-5,-10),p(x+20,5,0))}}});
 const input=[{type:'BRANCH',name:'/P/B1',attributes:{NAME:'/P/B1'},children:supports},{type:'STEEL_GROUP',name:'/SL-1',attributes:{NAME:'/SL-1'},children:beams}];
 const s=await graphSource(JSON.stringify(input),{id:'S',name:'shape.json',format:'json'});g=await buildEvidenceGraph([s],{schema:GRAPH_PROFILE,roles:stagedPartitions(false).map((part,i)=>stagedRole('S','R'+i,part,{unit:'mm',frame:'Plant',worldGeometry:true}))});
 const result=analyzeSupportSteel(g,{toleranceMm:'25'});assert.equal(result.complete,true);assert.equal(result.rows.filter(r=>r.status==='WORLD_BOUNDS_PROXIMITY_CANDIDATE').length,n);assert.ok(result.rows.every(r=>r.authority==='REPORT_CANDIDATE_ONLY'));
 const family=auditFamilies(g);assert.equal(family.counts.memberOccurrences,2*n+1);assert.equal(family.details.filter(d=>d.objectType==='SupportMember'&&d.candidateIds.length===1).length,n);
}else{
 const s=await graphSource('identity,family,scope,state\n'+Array.from({length:n},(_,i)=>`/PS-${i}.1,PS-${i},/P/B1,SOURCE_HIERARCHY_SCOPE`).join('\n'),{id:'S',name:'inventory.csv',format:'table'});
 const fields=['identity','familyRoot','scope','scopeState'].map((id,i)=>({id,kind:'text',column:i+1}));g=await buildEvidenceGraph([s],{schema:GRAPH_PROFILE,roles:[{id:'Support',source:'S',type:'SupportMember',groupBy:[],fields}]});
 const family=auditFamilies(g);assert.equal(family.counts.memberOccurrences,n);assert.equal(family.counts.scopedFamilyGroups,n);assert.equal(family.details.filter(d=>d.status==='REVIEW'&&!d.candidateIds.length).length,n);
}
const elapsed=performance.now()-t0;const replay=await readEvidenceGraph(g.text);assert.equal(replay.sha,g.sha);
console.log(JSON.stringify({mode,n,objects:g.objects.length,edges:g.edges.length,bytes:Buffer.byteLength(g.text),sha:g.sha,elapsedMs:Math.round(elapsed),rssMB:Math.round(process.memoryUsage().rss/1024**2),status:'PASS_REPORT_ONLY'}));
