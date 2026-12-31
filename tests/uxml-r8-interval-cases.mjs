// R18 actual interval classification uses the same shared graph authority.
import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {fromUxmlXml} from '../vendor/converters/vendor/from-uxml-xml.js';
const shape=(kind,v)=>kind==='array'?[v]:kind==='map'?{claim:v}:kind==='nested'?{claims:[{candidate:v}]}:[0,{candidate:v},null];
export async function runR8Intervals(call,splitText){
 const rows=[],obj=(d,c,id)=>[...d.objects.values()].find(o=>o.collection===c&&o.id===id);
 for(const lane of ['root','rawAttributes','normalized','derived'])for(const key of ['pipelineId','pipelineRef'])for(const kind of ['array','map','nested','mixed'])for(const scenario of ['complete','no-reverse','disjoint','unknown','unrecognized'])for(const side of ['A','B'])for(const direction of ['A→B','B→A']){
  const a=fromUxmlXml(splitText),b=fromUxmlXml(splitText);b.header={modelId:'SYNTHETIC-B'};
  const g=side==='A'?a:b,p={id:'OWN-PL',pipelineRef:'OWN-LINE',rawAttributes:{}};
  g.pipelines.push(p);g.components[0].pipelineId=p.id;g.components[0].pipelineRef=p.pipelineRef;if(scenario!=='no-reverse')p.componentIds=['AL'];
  let q=p;if(scenario==='disjoint'){q={id:'DISTINCT',pipelineRef:'OTHER',componentIds:[],rawAttributes:{}};g.pipelines.push(q);}
  const claimant={id:'UNRESOLVED',type:'PIPE',anchorIds:[],segmentIds:[],portIds:[],rawAttributes:{},normalized:{},derived:{}},d=lane==='root'?claimant:claimant[lane],v=scenario==='unknown'?'NONEXISTENT':key==='pipelineId'?q.id:q.pipelineRef;
  d[scenario==='unrecognized'?'unrelatedProperty':key]=shape(kind,v);g.components.push(claimant);
  const da=(await call('discover',[toUxmlXml(a)])).result,db=(await call('discover',[toUxmlXml(b)])).result;
  const pairs=['Astart','Aend','Athird'].map(id=>({source:obj(da,'Anchors',id).key,target:obj(db,'Anchors',id).key}));
  const response=await call('intervalReview',[da,db,pairs,pairs,.001,direction]),r=response.result?.rows.find(x=>x.source==='AL:S');
  const qualified=['ONE_MEMBER_REVIEW','SPLIT_COVERAGE_REVIEW'].includes(r?.status),allow=scenario!=='complete';
  rows.push({lane,key,kind,scenario,side,direction,allow,status:r?.status,pass:!response.error&&qualified===allow});
 }
 return rows;
}
