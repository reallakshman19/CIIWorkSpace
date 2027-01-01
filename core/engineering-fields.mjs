// Native field indices from the pinned 3D_Converters cii-reader.js
// (f22921f / blob 586d0c68d7d6eae4ffed6c983389ff9615a23ce0).
// Raw remaining fields are never generically described as material laws.
export const NATIVE_FIELD_BASIS='3D_Converters f22921f: converters/uxml-cii/cii-reader.js (586d0c68d7d6eae4ffed6c983389ff9615a23ce0)';
export const FIELD_INDEX={diameter:5,wall_thickness:6,insulation_thickness:7,corrosion_allowance:8,...Object.fromEntries(Array.from({length:9},(_,i)=>['temperature'+(i+1),9+i])),...Object.fromEntries(Array.from({length:9},(_,i)=>['pressure'+(i+1),18+i])),insulationDensity:30,fluidDensity:31};
const fKey=s=>String(s??'').trim().toUpperCase().replace(/[.\s]/g,'').replace('KG/CUCM','KGCUCM').replace('KG/CUM','KGCUM');
const close=(x,y)=>Number.isFinite(x)&&Math.abs(x-y)<=Math.max(1e-8,Math.abs(y)*.001);
const nums=s=>(String(s).match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?/g)||[]).map(x=>Number(x.replace(/[dD]/g,'E')));
export function engineeringUnitProfile(rows){
 const v=rows.slice(0,4).flatMap(nums),labels=rows.slice(6),get=i=>fKey(labels[i]);const rec=(i,target,scale,english)=>({label:labels[i]?.trim()??null,canonical:target,scale,verified:close(v[i]*scale,english)});
 const length=rec(0,'mm',1,25.4),diameter=rec(20,'mm',1,25.4),wall=rec(21,'mm',1,25.4);for(const [r,i]of [[length,0],[diameter,20],[wall,21]])r.verified&&=get(i)==='MM';
 const pressureScale={KPA:1,MPA:1000,BAR:100,BARS:100,PA:.001,PSI:6.89476,'LB/SQIN':6.89476,'KG/SQCM':98.0665}[get(8)],pressure=rec(8,'kPa',pressureScale??NaN,6.89476);
 const densScale=k=>({KGCUCM:1e6,KGCUM:1,'LB/CUIN':27679.9,'LB/CUFT':16.0185})[k];
 const insulationDensity=rec(11,'kg/m³',densScale(get(11))??NaN,27679.9),fluidDensity=rec(12,'kg/m³',densScale(get(12))??NaN,27679.9);
 const tk=get(6),temperature={label:labels[6]?.trim()??null,canonical:'°C',scale:tk==='C'?1:5/9,offset:tk==='C'?0:-160/9,verified:tk==='C'?close(v[6],5/9)&&close(v[7],-160/9):tk==='F'&&close(v[6],1)&&close(v[7],0)};
 return {length,diameter,wall,pressure,temperature,insulationDensity,fluidDensity};
}
const unset=v=>Math.abs(v+1.0101)<1e-4;
export function engineeringFieldRecords(raw,carry,units,materialId,lineName){
 const fields={};
 for(const [name,i]of Object.entries(FIELD_INDEX)){const v=raw[i],group=name.startsWith('pressure')?'pressure':name.startsWith('temperature')?'temperature':name.endsWith('Density')?name:name==='diameter'?'diameter':'wall',u=units[group];let status='VALUE',value=null;
  // Legacy converter confirms carry-forward for OD/WT/insulation/corrosion,
  // T1–3 and P1 only. Other unset markers remain explicitly unknown.
  const provenCarry=i<=11||i===18;
  if(unset(v)){if(provenCarry&&Object.hasOwn(carry,name)){status='CARRY_FORWARD';value=carry[name]}else status='UNSET_UNRESOLVED'}else{value=v;if(provenCarry)carry[name]=v}
  if((group==='temperature'||group==='pressure')&&value===0){status='NATIVE_ZERO_UNSET';value=null}
  if(!u?.verified&&value!=null){status='UNIT_UNASSESSED';value=null}
  if(value!=null){value=value*u.scale+(u.offset??0);if(!Number.isFinite(value)){status='NUMERIC_UNREPRESENTABLE';value=null;}else if(group==='temperature'&&u.label?.toUpperCase()==='F'&&Math.abs(value)<1e-9)status='VALUE_ZERO_C_EXPLICIT'}
  fields[name]={value,status,raw:v,unit:u?.canonical??null,sourceUnit:u?.label??null,index:i};
 }
 fields.materialId={value:materialId,status:materialId==null?'UNSET_UNRESOLVED':'SOURCE_ID_ONLY',raw:materialId,unit:null};
 fields.lineName={value:lineName||null,status:lineName?'SOURCE_LABEL_ONLY':'UNSET_UNRESOLVED',raw:lineName??null,unit:null};return fields
}
export function compareEngineeringField(a,b){if(!a||!b)return null;if(['UNIT_UNASSESSED','UNSET_UNRESOLVED','NUMERIC_UNREPRESENTABLE'].includes(a.status)||['UNIT_UNASSESSED','UNSET_UNRESOLVED','NUMERIC_UNREPRESENTABLE'].includes(b.status))return {assessed:false,changed:a.raw!==b.raw};if(a.status==='NATIVE_ZERO_UNSET'||b.status==='NATIVE_ZERO_UNSET')return {assessed:false,changed:a.status!==b.status||a.raw!==b.raw,availabilityChanged:a.status!==b.status};const same=typeof a.value==='number'&&typeof b.value==='number'?Math.abs(a.value-b.value)<=1e-4:a.value===b.value;return {assessed:true,changed:!same}}
