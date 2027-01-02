import assert from 'node:assert/strict';
import {graphSource,buildEvidenceGraph,readEvidenceGraph,GRAPH_PROFILE} from '../ports/uxml-workflows/graph.mjs';
const count=Number(process.argv[2]??1000);assert.ok(Number.isInteger(count)&&count>0&&count<=50000);
const t='Family,Support,X,Y,Z\n'+Array.from({length:count},(_,i)=>`PS-${Math.floor(i/5)},PS-${i},${i},${i+1},${i+2}`).join('\n');
const source=await graphSource(t,{id:'S',name:'scale.csv',format:'table'});
const fields=[{id:'family',column:1,kind:'text'},{id:'support',column:2,kind:'text'},...['x','y','z'].map((axis,i)=>({id:axis,column:i+3,kind:'numeric',unit:'mm',axis}))];
const profile={schema:GRAPH_PROFILE,roles:[{id:'Support',source:'S',type:'Support',fields,groupBy:['family'],frame:'Plant'}]};
const t0=performance.now(),graph=await buildEvidenceGraph([source],profile),buildMs=performance.now()-t0;
const records=graph.objects.filter(x=>x.type==='Support');assert.equal(records.length,count);assert.equal(graph.objects.length,1+count+Math.ceil(count/5));
for(let i=0;i<count;i++){assert.equal(records[i].fields.support.raw,'PS-'+i);assert.deepEqual(records[i].geometry.xyz,[i,i+1,i+2]);}
const t1=performance.now();const reopened=await readEvidenceGraph(graph.text);assert.equal(reopened.sha,graph.sha);
console.log(JSON.stringify({count,objects:graph.objects.length,edges:graph.edges.length,bytes:Buffer.byteLength(graph.text),sha:graph.sha,buildMs:Math.round(buildMs),reopenMs:Math.round(performance.now()-t1),rssMB:Math.round(process.memoryUsage().rss/1024**2)}));
