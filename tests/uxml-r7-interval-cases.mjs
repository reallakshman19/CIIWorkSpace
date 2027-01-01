import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {fromUxmlXml} from '../vendor/converters/vendor/from-uxml-xml.js';
const host=g=>{const p={id:'OWN-PL',pipelineRef:'OWN-LINE',rawAttributes:{}};g.pipelines.push(p);g.components[0].pipelineId=p.id;g.components[0].pipelineRef=p.pipelineRef;return p};
const checks=[
 ['reverse-empty-other',g=>{const p=host(g);p.componentIds=[];p.rawAttributes.componentIds=['AL']},false],
 ['reverse-equal-repeat',g=>{const p=host(g);p.componentIds=['AL'];p.rawAttributes.components=['AL'];p.normalized={componentIds:['AL']}},true],
 ['reverse-duplicate',g=>{const p=host(g);p.componentIds=['AL','AL']},false],
 ['pipe-ref-nested',g=>{const p=host(g);delete g.components[0].pipelineId;delete p.pipelineRef;p.rawAttributes={nested:{pipelineRef:'OWN-LINE'}}},false],
 ['pipe-ref-map',g=>{const p=host(g);delete g.components[0].pipelineId;delete p.pipelineRef;p.rawAttributes={pipelineRef:'OWN-LINE'}},true],
 ['owned-port-array',g=>{const p=host(g);g.ports[0].rawAttributes=[{pipelineId:p.id}]},false],
 ['owned-port-map',g=>{const p=host(g);g.ports[0].rawAttributes={pipelineId:p.id}},true],
 ['owned-anchor-array',g=>{const p=host(g);g.anchors[0].rawAttributes=[{pipelineId:p.id}]},false],
 ['owned-anchor-map',g=>{const p=host(g);g.anchors[0].rawAttributes={pipelineId:p.id}},true],
 ['native-structural-evidence',g=>{const p=host(g);p.componentIds=['AL'];p.rawAttributes.nativeRecord={section:'SYNTHETIC'}},true],
];
export async function runR7Intervals(call,splitText){
 const rows=[],obj=(d,c,id)=>[...d.objects.values()].find(o=>o.collection===c&&o.id===id);
 for(const [name,change,allow] of checks)for(const side of ['A','B'])for(const direction of ['A→B','B→A']){
  const a=fromUxmlXml(splitText),b=fromUxmlXml(splitText);b.header={modelId:'SYNTHETIC-B'};change(side==='A'?a:b);
  const da=(await call('discover',[toUxmlXml(a)])).result,db=(await call('discover',[toUxmlXml(b)])).result;
  const pairs=['Astart','Aend','Athird'].map(id=>({source:obj(da,'Anchors',id).key,target:obj(db,'Anchors',id).key}));
  const response=await call('intervalReview',[da,db,pairs,pairs,.001,direction]),r=response.result?.rows.find(x=>x.source==='AL:S');
  const qualified=['ONE_MEMBER_REVIEW','SPLIT_COVERAGE_REVIEW'].includes(r?.status);rows.push({name,side,direction,allow,status:r?.status,pass:!response.error&&qualified===allow});
 }
 return rows;
}
