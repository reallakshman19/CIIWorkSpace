// Report-only semantic field contracts. Raw source values remain immutable.
export const FIELD_MODEL='typed-report-v1';
export const FIELD_ROLES=['property','key','identifier','x','y','z','load','remark','from','to'];
export const REPORT_UNITS={mm:{dimension:'length',factor:1},m:{dimension:'length',factor:1000},in:{dimension:'length',factor:25.4},ft:{dimension:'length',factor:304.8},N:{dimension:'force',factor:1},kN:{dimension:'force',factor:1000},Nm:{dimension:'moment',factor:1},kNm:{dimension:'moment',factor:1000},unitless:{dimension:'unitless',factor:1}};
export const dimension=u=>Object.hasOwn(REPORT_UNITS,u)?REPORT_UNITS[u].dimension:null;
export const baseUnit=u=>({length:'mm',force:'N',moment:'Nm',unitless:'unitless'})[dimension(u)]??null;
const coordinateRoles=['x','y','z'];
export function validateTypedProfile(p){
 if(p.fieldModel===undefined){if(p.fields.some(f=>f.semanticRole!==undefined))throw Error('Semantic roles require typed field model');return;}
 if(p.fieldModel!==FIELD_MODEL)throw Error('Unknown typed report field model');
 const roles=new Set();
 for(const f of p.fields){
  if(!FIELD_ROLES.includes(f.semanticRole))throw Error('Explicit semantic role required');
  if(f.kind==='decimal'){if(!dimension(f.unit))throw Error('Explicit supported numeric unit required');}
  else if(f.unit!==undefined)throw Error('Text fields cannot have numeric units');
  if(coordinateRoles.includes(f.semanticRole)){
   if(f.kind!=='decimal'||dimension(f.unit)!=='length'||roles.has(f.semanticRole))throw Error('Each coordinate axis needs one numeric length field');
   roles.add(f.semanticRole);
  }
  if(['identifier','from','to'].includes(f.semanticRole)&&f.kind!=='text')throw Error('Identity and endpoint fields must be Text');
 }
 for(const r of ['identifier','from','to'])if(p.fields.filter(f=>f.semanticRole===r).length>1)throw Error('Select only one '+r+' role');
}
export function validateTypedJoin(profile,side,mode){
 if(profile.fieldModel!==FIELD_MODEL)return;
 const byId=new Map(profile.fields.map(f=>[f.id,f]));
 if(mode!=='string'){
  for(const k of side.paths){const f=byId.get(k);if(!f||f.kind!=='decimal'||f.unit!==side.unit)throw Error('Numeric rules require explicitly Numeric fields with the selected unit');}
  if(mode==='srss'&&dimension(side.unit)!=='length')throw Error('3D SRSS needs three length values');
 }
 // Joining even a Numeric constituent produces its raw TEXT spelling.
}
export function typedDecimal(raw){if(typeof raw!=='string'||raw.trim().length>256)return false;const t=raw.trim().replace(/^([+-]?)\./,(_,s)=>s+'0.').replace(/\.(?=[eE]|$)/,'.0'),m=t.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);if(!m)return false;const p=Number(m[4]??0)-(m[3]?.length??0);return m[2].length+(m[3]?.length??0)<=128&&Number.isInteger(p)&&Math.abs(p)<=512;}
export function coordinateMap(profile){if(profile.fieldModel!==FIELD_MODEL)return null;const axes=coordinateRoles.map(r=>profile.fields.find(f=>f.semanticRole===r));return axes.every(Boolean)?axes:null;}
export function reportCoordinates(report){
 const axes=coordinateMap(report.header.profile),invalidRows=new Set(report.diagnostics.filter(x=>x.code==='ROW_WIDTH_MISMATCH').map(x=>x.row)),points=[],invalid=[];
 if(!axes)return {kind:'TABLE',points,invalid,segments:[],warnings:['THREE_EXPLICIT_COORDINATES_REQUIRED']};
 for(const row of report.rows){const values=axes.map(f=>row.fields[f.id]),xyz=axes.map((f,i)=>values[i]?.state==='PRESENT'&&typedDecimal(values[i].raw)?Number(values[i].raw)*REPORT_UNITS[f.unit].factor:NaN);
  if(invalidRows.has(row.id)||!xyz.every(v=>Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER)){invalid.push(row.id);continue;}points.push({row:row.id,xyz});}
 const byRow=new Map(points.map(p=>[p.row,p])),ids=new Map(),duplicate=new Set(),profile=report.header.profile,role=r=>profile.fields.find(f=>f.semanticRole===r),id=role('identifier'),from=role('from'),to=role('to'),segments=[],warnings=[];
 if(id&&from&&to){for(const row of report.rows){const token=row.fields[id.id];if(token?.state!=='PRESENT'||invalidRows.has(row.id))continue;if(ids.has(token.raw))duplicate.add(token.raw);else ids.set(token.raw,row.id);}
  for(const row of report.rows){if(invalidRows.has(row.id))continue;const a=row.fields[from.id],b=row.fields[to.id];if(a?.state!=='PRESENT'&&b?.state!=='PRESENT')continue;const ar=ids.get(a?.raw),br=ids.get(b?.raw);if(a?.state!=='PRESENT'||b?.state!=='PRESENT'||duplicate.has(a.raw)||duplicate.has(b.raw)||ar===br||!byRow.has(ar)||!byRow.has(br)){warnings.push({row:row.id,reason:'UNRESOLVED_EXPLICIT_ENDPOINTS'});continue;}segments.push({row:row.id,from:ar,to:br});}
 }
 return {kind:segments.length?'CONNECTED_REVIEW_GEOMETRY':points.length?'POINTS':'TABLE',points,invalid,segments,warnings,authority:'REPORT_VISUALIZATION_ONLY'};
}
