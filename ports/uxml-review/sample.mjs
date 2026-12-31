import {toUxmlXml} from '../../vendor/converters/converters/uxml-cii/uxml-writer.js';
export function sampleUxml(side){
 const a=side==='A',prefix=a?'A':'B',offset=a?0:250;
 const points=[[0,0,0],[1000,0,0],[1000,1000,0],[1000,1000,1800],[2000,1000,1800]];
 const anchors=points.map(([x,y,z],i)=>({id:prefix+'-N'+(i+1),role:'STATION',point:{x:x+offset,y:y+offset,z:z+offset}}));
 const components=anchors.slice(0,-1).map((p,i)=>({id:prefix+'-C'+(i+1),type:i===1?'ELBOW':'PIPE',normalizedType:i===1?'ELBOW':'PIPE',name:(a?'Source':'Target')+' route item '+(i+1),anchorIds:[p.id,anchors[i+1].id],rawAttributes:{line:a?'L-A':'L-B',temperature:100},normalized:{type:i===1?'ELBOW':'PIPE',nps:'4'},derived:{engineeringGeometry:{odMm:114.3,wallThicknessMm:6.02}}}));
 const segments=components.map((c,i)=>({id:prefix+'-S'+(i+1),componentId:c.id,type:'PIPE_AXIS',startAnchorId:c.anchorIds[0],endAnchorId:c.anchorIds[1]}));
 const supports=[{id:prefix+'-REST',supportAnchorId:anchors[1].id,restraints:[{kind:'REST',direction:'+Y',frictionCoefficient:a?.3:0}]}];
 return toUxmlXml({header:{modelId:'SYNTHETIC-'+prefix,createdAt:'2026-01-01T00:00:00Z'},units:{coordinates:'MM',length:'MM'},anchors,components,segments,supports});
}
