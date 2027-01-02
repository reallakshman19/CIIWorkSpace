// Source-shape adapter for staged model JSON and legacy relationship evidence.
// No source utility geometry or association algorithm is ported.
import {jsonFields} from '../uxml-review/json-fields.mjs';
import {exactLength,compareLength} from './exact-length.mjs';
import {dimension,REPORT_UNITS,typedDecimal} from '../workflow-templates/typed-report.mjs';
const BUNDLE='SupportSteelRelationshipBundle.v1';
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
export function parseStagedJson(text){const parsed=jsonFields('{"root":'+text+'}');const value=parsed.value.root;if(!record(value)&&!Array.isArray(value))throw Error('Staged JSON must contain objects');return {value,fields:parsed.fields,bundle:value?.schema===BUNDLE}}
export function familyRoot(name){const m=typeof name==='string'?name.match(/^\/?(?:Copy-\(\d+\)-of-)?((?:PS|SL)-[A-Z0-9]+)(?=$|[.\/-])/i):null;return m?m[1].toUpperCase():null}
const partitionTypes={carrier:'Carrier',support:'SupportMember',steelGroup:'SteelGroup',steelMember:'SteelMember',legacy:'LegacyObservation',bundleSupport:'SupportMember',bundleSteelGroup:'SteelGroup',bundleSteelMember:'SteelMember'};
export const stagedPartitions=bundle=>bundle?['bundleSupport','bundleSteelGroup','bundleSteelMember','legacy']:['carrier','support','steelGroup','steelMember'];
export function stagedFields(unit,frame){
 const fields=['identity','sourceType','label','owner','scope','scopeState','familyRoot','steelRef','structureRef','supportType','description','legacyStatus','legacyEvidenceClass'].map(id=>({id,kind:'text',selector:'staged:'+id}));
 return fields.concat(['x','y','z'].map(id=>dimension(unit)==='length'?{id,kind:'numeric',unit,selector:'staged:'+id,...(frame?{axis:id}:{})}:{id,kind:'text',selector:'staged:'+id}));
}
export function stagedRole(source,id,partition,{unit,frame,worldGeometry=false}={}){
 if(!partitionTypes[partition])throw Error('Unknown staged partition');
 return {id,source,type:partitionTypes[partition],adapter:'staged-model',partition,groupBy:[],fields:stagedFields(unit,frame),worldGeometry,...(unit?{stagedUnit:unit}:{}),...(frame?{frame}:{})};
}
const str=x=>typeof x==='string'?x:undefined;
const token=(parsed,path)=>{const f=parsed.fields.get(path);return f?.type==='string'?f.value:f?.type==='number'?f.lexeme:undefined};
const at=(p,k)=>p+'/'+k.replaceAll('~','~0').replaceAll('/','~1');
const triplet=(p,base)=>['x','y','z'].map(a=>token(p,at(base,a)));
function metric(raw,unit){if(!dimension(unit)||raw.some(x=>!typedDecimal(x)))return null;const values=raw.map(x=>Number(x)*REPORT_UNITS[unit].factor);return values.every((x,i)=>Number.isFinite(x)&&Math.abs(x)<=Number.MAX_SAFE_INTEGER&&!(x===0&&/[1-9]/.test(raw[i].split(/[eE]/)[0])))?values.map(x=>x===0?0:x):null}
function shape(parsed,path,role){
 if(!role.worldGeometry||!role.frame||dimension(role.stagedUnit)!=='length')return null;
 const unit=role.stagedUnit,rawMin=triplet(parsed,path+'/attributes/BOUNDS/min'),rawMax=triplet(parsed,path+'/attributes/BOUNDS/max'),rawA=triplet(parsed,path+'/attributes/AXIS_START'),rawB=triplet(parsed,path+'/attributes/AXIS_END'),min=metric(rawMin,unit),max=metric(rawMax,unit),a=metric(rawA,unit),b=metric(rawB,unit);
 const cmp=(x,y)=>compareLength(exactLength(x,unit),exactLength(y,unit));
 const bounds=min&&max&&rawMin.every((v,i)=>cmp(v,rawMax[i])<=0)?{min,max,exact:{unit,min:rawMin,max:rawMax},witness:[path+'/attributes/BOUNDS/min',path+'/attributes/BOUNDS/max']}:null;
 const segment=a&&b&&a.some((v,i)=>v!==b[i])?{a,b,witness:[path+'/attributes/AXIS_START',path+'/attributes/AXIS_END']}:null;
 if(!bounds&&!segment)return null;
 const consistent=!bounds||!segment||[rawA,rawB].every(p=>p.every((v,i)=>cmp(v,rawMin[i])>=0&&cmp(v,rawMax[i])<=0));
 return {frame:role.frame,unit:'mm',bounds,segment,consistent,authority:'DECLARED_WORLD_SHAPE_EVIDENCE_ONLY'};
}
export function stagedOccurrences(parsed,role){
 const out=[],diagnostics=[];
 const push=(path,value,ancestors,values,positionPath,bundle=false)=>{
  const [x,y,z]=triplet(parsed,positionPath),witnesses=Object.fromEntries(Object.keys(values).map(k=>[k,{jsonPath:path,field:k}]));
  for(const a of ['x','y','z'])witnesses[a]={jsonPath:positionPath+'/'+a};
  const raw={sourceRecordType:values.sourceType??null,name:str(value.name)??null,attributeKeys:record(value.attributes)?Object.keys(value.attributes):[],sourcePath:path,importedReport:bundle};
  const s=bundle?null:shape(parsed,path,role);
  if(s&&!s.consistent)diagnostics.push({code:'CONTRADICTORY_WORLD_SHAPE',path});
  out.push({path,ancestors,values:{...values,x,y,z},witnesses,raw,shape:s,geometryAllowed:!bundle&&values.scopeState!=='SCOPE_CONFLICT',bundle});
 };
 if(parsed.bundle){
  if(!role.partition.startsWith('bundle')&&role.partition!=='legacy')throw Error('Choose explicit legacy bundle partitions');
  const value=parsed.value;
  if(role.partition==='legacy'){
   if(!Array.isArray(value.relationships))throw Error('Legacy relationship inventory missing');
   value.relationships.forEach((v,i)=>{if(!record(v))return;const p='/root/relationships/'+i;push(p,v,[],{identity:str(v.evidenceId)??str(v.relationshipId),sourceType:'LegacyRelationship',familyRoot:str(v.supportFamilyId),steelRef:str(v.steelGroupId),structureRef:str(v.structuralMemberId),legacyStatus:str(v.relationshipStatus),legacyEvidenceClass:str(v.evidenceClass),scopeState:'IMPORTED_REPORT_ONLY'},p+'/supportPositionGlobal',true)});
  }else if(role.partition==='bundleSupport'){
   if(!Array.isArray(value.supportFamilies))throw Error('Legacy support family inventory missing');
   value.supportFamilies.forEach((fam,i)=>{if(!Array.isArray(fam.members))return;fam.members.forEach((v,j)=>{if(!record(v))return;const p='/root/supportFamilies/'+i+'/members/'+j;push(p,v,[],{identity:str(v.memberId),sourceType:str(v.sourceRecordType),owner:str(v.sourceParentBranch),scope:str(v.sourceParentBranch),familyRoot:familyRoot(fam.familyId),supportType:str(v.semanticRole),scopeState:'IMPORTED_REPORT_ONLY'},p+'/positionGlobal',true)})});
  }else if(['bundleSteelGroup','bundleSteelMember'].includes(role.partition)){
   if(!Array.isArray(value.steelGroups))throw Error('Legacy steel group inventory missing');
   value.steelGroups.forEach((v,i)=>{const p='/root/steelGroups/'+i;if(role.partition==='bundleSteelGroup')push(p,v,[],{identity:str(v.steelGroupId),sourceType:'LegacySteelGroup',familyRoot:familyRoot(v.steelGroupId),scopeState:'IMPORTED_REPORT_ONLY'},p+'/steelPositionGlobal',true);else if(Array.isArray(v.records))v.records.forEach((m,j)=>{if(!record(m))return;const q=p+'/records/'+j;push(q,m,[p],{identity:str(m.recordId),sourceType:str(m.sourceRecordType),owner:str(m.owner),familyRoot:familyRoot(v.steelGroupId),scopeState:'IMPORTED_REPORT_ONLY'},q+'/positionGlobal',true)})});
  }
  return {occurrences:out,diagnostics};
 }
 if(role.partition.startsWith('bundle')||role.partition==='legacy')throw Error('Expected SupportSteelRelationshipBundle.v1 for legacy partition');
 const roots=Array.isArray(parsed.value)?parsed.value.map((v,i)=>({v,path:'/root/'+i})): [{v:parsed.value,path:'/root'}];
 const stack=roots.reverse().map(x=>({...x,ancestors:[],branch:null,steel:null}));let visited=0;
 while(stack.length){const {v,path,ancestors,branch,steel}=stack.pop();if(!record(v))continue;if(++visited>200000||ancestors.length>64)throw Error('Staged hierarchy limit');
  const type=str(v.type)?.toUpperCase(),attr=record(v.attributes)?v.attributes:{},identity=str(attr.NAME)??str(v.name),owner=str(attr.OWNER),isCarrier=['PIPE','BRANCH'].includes(type),isSteelGroup=type==='STEEL_GROUP'||type==='GROUP'&&/^\/?SL-/i.test(identity??'')&&/STRUCTURAL\s+STEEL/i.test(str(attr.DESCRIPTION)??''),isSupport=['ATTA','SUPPORT'].includes(type)&&!!familyRoot(identity),isSteelMember=['SCTN','GENSEC','PANEL','FRMWORK'].includes(type)&&!!steel;
  const region=isCarrier?{id:identity,path}:branch,steelRegion=isSteelGroup?{id:identity,path}:steel;
  const match=role.partition==='carrier'?isCarrier:role.partition==='support'?isSupport:role.partition==='steelGroup'?isSteelGroup:isSteelMember;
  if(role.partition==='support'&&type==='SUPPORT'&&!isSupport)diagnostics.push({code:'SUPPORT_FAMILY_ID_UNDECLARED',path,identity:identity??null,sourceType:type,reason:'Explicit support record outside declared PS/SL family profile; retained in source, not an inferred member'});
  if(match){const scope=role.partition==='steelMember'?steel?.id:role.partition==='steelGroup'?(steel?.id??(!owner?.trim()?identity:undefined)):region?.id;
   const scopeState=owner?.trim()&&scope&&owner!==scope?'SCOPE_CONFLICT':scope?.trim()?'SOURCE_HIERARCHY_SCOPE':'SCOPE_UNRESOLVED';
   if(scopeState==='SCOPE_CONFLICT')diagnostics.push({code:'STAGED_OWNER_SCOPE_CONFLICT',path,owner,scope});
   push(path,v,ancestors,{identity,sourceType:type,label:str(v.name),owner,scope,scopeState,familyRoot:familyRoot(identity),steelRef:str(attr.STEEL_REF),structureRef:str(attr.STRUCTURE_REF),supportType:str(attr.CMPSUPTYPE),description:str(attr.DTXR)??str(attr.DESCRIPTION)},path+'/attributes/POS');
  }
  if(Array.isArray(v.children))for(let i=v.children.length-1;i>=0;i--)stack.push({v:v.children[i],path:path+'/children/'+i,ancestors:[...ancestors,path],branch:region,steel:steelRegion});
 }
 return {occurrences:out,diagnostics};
}
