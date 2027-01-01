import {toUxmlXml} from '../../vendor/converters/converters/uxml-cii/uxml-writer.js';
import {axesBlock} from '../../vendor/converters/vendor/uxml-axes/uxml-axes.mjs';
export function sampleUxml(side){
 const a=side==='A',prefix=a?'A':'B',offset=a?0:250;
 const points=[[0,0,0],[1000,0,0],[1000,1000,0],[1000,1000,1800],[2000,1000,1800]];
 const anchors=points.map(([x,y,z],i)=>({id:prefix+'-N'+(i+1),componentId:prefix+'-C'+Math.max(1,i),role:'STATION',point:{x:x+offset,y:y+offset,z:z+offset}}));
 const components=anchors.slice(0,-1).map((p,i)=>({id:prefix+'-C'+(i+1),type:i===1?'ELBOW':'PIPE',normalizedType:i===1?'ELBOW':'PIPE',name:(a?'Source':'Target')+' route item '+(i+1),anchorIds:[p.id,anchors[i+1].id],segmentIds:[prefix+'-S'+(i+1)],rawAttributes:{line:a?'L-A':'L-B'},normalized:{type:i===1?'ELBOW':'PIPE',nps:'4'},derived:{engineeringGeometry:{odMm:114.3,wallThicknessMm:6.02},engineeringAttributes:{'TEMPERATURE-1':a?100:80,'PRESSURE-1':a?500:300,'FLUID-DENSITY-KG-M3':a?900:800}}}));
 const segments=components.map((c,i)=>({id:prefix+'-S'+(i+1),componentId:c.id,type:'PIPE_AXIS',startAnchorId:c.anchorIds[0],endAnchorId:c.anchorIds[1]}));
 const supportAnchor=prefix+'-NR',supportComponent=prefix+'-C-REST',supportId=prefix+'-REST';
 anchors.push({id:supportAnchor,componentId:supportComponent,role:'SUPPORT_POINT',point:{x:500+offset,y:offset,z:offset}});
 components.push({id:supportComponent,type:'SUPPORT',normalizedType:'SUPPORT',name:(a?'Source':'Target')+' support',anchorIds:[supportAnchor],supportId});
 const supports=[{id:supportId,componentId:supportComponent,supportAnchorId:supportAnchor,supportKind:'REST',hostCandidates:[{componentId:prefix+'-C1',segmentId:prefix+'-S1',stationMm:500,distanceMm:0,confidence:'EXPLICIT_ENGINEERING'}],restraint:{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:a?4:2,stiffness:a?800:1000,frictionCoefficient:a?.3:0}}];
 return toUxmlXml({header:{modelId:'SYNTHETIC-'+prefix,createdAt:'2026-01-01T00:00:00Z',axes:axesBlock('SYNTHETIC authored sample','+Z')},units:{coordinates:'MM',length:'MM',gap:'MM',stiffness:'N/MM',temperature:'C',pressure:'kPa',pressureBasis:'GAUGE'},anchors,components,segments,supports});
}
