import {toUxmlXml} from '../vendor/converters/converters/uxml-cii/uxml-writer.js';
export function physicalFixture(side,n,{reflect=false,collinear=false,outlier=false,units='MM'}={}){
 const anchors=Array.from({length:n},(_,i)=>{
  const a=collinear?[i*83,0,0]:[83*(i%47),127*(Math.floor(i/47)%43)+114*(i%3),37*(i%11)+91*(i%2)];
  const [x,y,z]=side==='A'?a:[-a[1]+1000,a[0]+2000,(reflect?-a[2]:a[2])+3000+(outlier&&i===n-1?500:0)];
  return {id:side+'-'+String(i).padStart(5,'0'),role:'STATION',point:{x,y,z},ReviewKey:'KEY-'+i};
 });
 const segments=anchors.slice(1).map((a,i)=>({id:side+'-S'+i,startAnchorId:anchors[i].id,endAnchorId:a.id,type:'PIPE_AXIS'}));
 return toUxmlXml({header:{modelId:'GEOMETRY-FALSIFIER-'+side,createdAt:'2026-01-01T00:00:00Z'},units:{coordinates:units},anchors,segments});
}
