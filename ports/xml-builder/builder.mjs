import {generatedXmlTree} from './generated-xml-tree.mjs';
import {validateScopedProfile,radiusProposal} from '../../core/scoped-review-profile.mjs';
import {parseCustomInputTable} from './vendor/converters/xml-cii2019-core/custom-input-table-parser.js';
import {buildCustomInputModel,summarizeCustomInputModel} from './vendor/converters/xml-cii2019-core/custom-input-model.js';
import {buildCustomInputXml} from './vendor/converters/xml-cii2019-core/custom-input-xml-builder.js';
import {detectCustomInputReducers} from './vendor/converters/xml-cii2019-core/custom-input-auto-reducer.js';
import {buildInputXmlFromNodeXml} from './vendor/tabs/model-converters/xml-cii-node-to-inputxml-core.js';

export {RICH_SAMPLE,FITTING_REVIEW_SAMPLE} from './samples.mjs';
export const TABLES=Object.freeze({
 branchRows:{label:'Branches',headers:['branchName','nodeNumber','boreMm','wallThickness','p1','t1','t2','t3','fluidDensity'],extra:['outsideDiameter','hydroPressure','insulationThickness','corrosionAllowance','pipingClass','rating','materialName','materialCode','lineKey']},
 weightRows:{label:'Nodes/components',headers:['branchName','nodeNumber','componentType','rigid','endpoint','weight','componentRefNo'],extra:['elementLengthMm','outsideDiameter','bendRadius','sif','connectionType']},
 dtxrRows:{label:'DTXR',headers:['branchName','nodeNumber','dtxr'],extra:[]},
 restraintRows:{label:'Supports/restraints',headers:['branchName','nodeNumber','nodeName','restraintType','gap','stiffness','friction','direction'],extra:[]},
 coordinateRows:{label:'Coordinates',headers:['branchName','nodeNumber','x','y','z'],extra:['pos']},
});
const branch='/CUSTOM-4"-P8810212-31441C4-PP/B1';
export const SAMPLE=Object.freeze({
 branchRows:'BranchName\tNodeNumber\tBoreMm\tWallThickness\tP1\tT1\tT2\tT3\tFluidDensity\tOutsideDiameter\tMaterialCode\n'+branch+'\t100\t100\t6.02\t4140\t260\t151\t5\t983\t114.3\t177',
 coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n'+branch+'\t100\t200000\t-1098000\t101000\n'+branch+'\t110\t200500\t-1098000\t101000\n'+branch+'\t120\t200750\t-1098000\t101000',
 weightRows:'BranchName\tNodeNumber\tComponentType\tRigid\tEndpoint\tWeight\tComponentRefNo\n'+branch+'\t100\tPIPE\t0\t1\t0\n'+branch+'\t110\tPIPE\t0\t2\t0\n'+branch+'\t120\tRIGID\t2\t2\t12',
 restraintRows:'BranchName\tNodeNumber\tNodeName\tRestraintType\tGap\tStiffness\tFriction\tDirection\n'+branch+'\t100\tPS-1001\tREST\t0\t1.751270E+12\t0.3\t+Y',
 dtxrRows:'BranchName\tNodeNumber\tDTXR\n'+branch+'\t120\tGATE VALVE FLGD 300#',
});
const t=v=>String(v??'').trim();
const unique=(a)=>[...new Set(a)];
const key=(b,n)=>JSON.stringify([b,n]);
const decimalToken=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const finite=v=>decimalToken.test(t(v))&&Number.isFinite(Number(v))&&(Number(v)!==0||!/[1-9]/.test(t(v).split(/[eE]/)[0]));
const discreteFields=new Set(['materialCode','rigid','endpoint']);
const numericFields=new Set(['x','y','z','boreMm','outsideDiameter','wallThickness','p1','t1','t2','t3','hydroPressure','fluidDensity','insulationThickness','corrosionAllowance','rigid','endpoint','weight','elementLengthMm','bendRadius','sif','gap','stiffness','friction','materialCode']);
const nonnegative=new Set(['boreMm','outsideDiameter','wallThickness','fluidDensity','insulationThickness','corrosionAllowance','weight','elementLengthMm','bendRadius','sif','gap','stiffness','friction']);
const context=['p1','hydroPressure','t1','t2','t3','fluidDensity','lineKey'];
const section=['boreMm','outsideDiameter','wallThickness','pipingClass','rating','insulationThickness','materialName','materialCode','corrosionAllowance'];
const point=n=>n.position.split(/\s+/).map(Number);
const d=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
// The output writer uses six decimal places and reserves -1.010100 for unset.
// A finite value that rounds to this sentinel, zero from nonzero, or exponent
// notation outside the fixed-decimal writer's range is not representable.
const NATIVE_UNSET=-1.0101;
const nativeText=v=>v.toFixed(6);
const representable=v=>Number.isFinite(v)&&Math.abs(v)<1e21&&nativeText(v)!==nativeText(NATIVE_UNSET)&&(v===0||Number(nativeText(v))!==0);
// Independent decimal witness of the source token. BigInt avoids silently
// accepting cancellation or coarse JS Number spacing at large coordinates.
// The token budget covers the entire finite IEEE754 exponent range and is
// a parser resource bound, not a plant engineering value limit.
function exactDecimal(raw){
 const m=t(raw).match(/^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/);
 if(!m)return null;
 const digits=(m[2]+(m[3]||'')).replace(/^0+/,'');
 if(!digits)return {n:0n,e:0};
 const significant=digits.replace(/0+$/,'');
 const e=Number(m[4]||0)-(m[3]||'').length+digits.length-significant.length;
 if(significant.length>1024||!Number.isSafeInteger(e)||Math.abs(e)>2048)return null;
 return {n:BigInt((m[1]==='-'?'-':'')+significant),e};
}
const ten=e=>10n**BigInt(e);
// Admission of categorical codes never uses the continuous-field tolerance.
// An exact mathematical integer (decimal/exponent spelling permitted) must
// be within the declared bounds before conversion to Number.
function exactInteger(raw,min,max){
 if(!decimalToken.test(t(raw)))return null;
 const parsed=exactDecimal(raw);
 if(!parsed)return null;
 let n=parsed.n;
 if(parsed.e>=0)n*=ten(parsed.e);
 else {const divisor=ten(-parsed.e);if(n%divisor!==0n)return null;n/=divisor;}
 return n<BigInt(min)||n>BigInt(max)?null:Number(n);
}

const subtractExact=(a,b)=>{if(!a||!b)return null;const e=Math.min(a.e,b.e);return {n:a.n*ten(a.e-e)-b.n*ten(b.e-e),e};};
const multiplyExact=(a,b)=>a&&b?{n:a.n*b.n,e:a.e+b.e}:null;
function matchesNativeQuantum(exact,target){
 if(!exact||!representable(target))return false;
 if(exact.n!==0n&&target===0)return false;
 const diff=subtractExact(exact,exactDecimal(nativeText(target)));
 const magnitude=diff.n<0n?-diff.n:diff.n;
 // At most half of the six-decimal quantum (0.0000005) in native units.
 const e=Math.min(diff.e,-7);
 return magnitude*ten(diff.e-e)<=5n*ten(-7-e);
}
function convertedRepresentable(raw,transform=x=>x,exactFactor='1'){
 const source=Number(raw),target=transform(source);
 return finite(raw)&&matchesNativeQuantum(multiplyExact(exactDecimal(raw),exactDecimal(exactFactor)),target);
}
const nativePoint=n=>{const [x,y,z]=point(n);return [x,z,-y];};
const nativeDelta=(a,b)=>sub(nativePoint(b),nativePoint(a));
const sourceNativeExact=n=>{
 const [x,y,z]=n.sourcePosition.map(exactDecimal);
 return [x,z,y?{n:-y.n,e:y.e}:null];
};

const sentinelTemperaturePressure=v=>Math.abs(v+100000)<1e-9||Number(nativeText(v))===-100000;

const rigidType=n=>/^(RIGID|FLAN|FLANGE|VALV|VALVE|INST|COUP|PCOM)$/.test(n.componentType);
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
function straightInterior(a,m,z){
 const v=sub(z,a),w=sub(m,a),length=Math.hypot(...v);
 if(!Number.isFinite(length)||length<=0)return false;
 const unit=v.map(x=>x/length),along=dot(w,unit);
 return along>0&&along<length&&Math.hypot(...w.map((x,i)=>x-along*unit[i]))<=1e-6;
}
const neg=['-X','-Y','-Z'];
const axes=['X','Y','Z'];
const typeCodes={ANC:1,ANCHOR:1,GUI:8,GUIDE:8,LIM:9,LIMIT:9,LINESTOP:9,XSNB:10,YSNB:11,ZSNB:12,'+X':13,'+Y':14,'+Z':15,'-X':16,'-Y':17,'-Z':18,'+RX':19,'+RY':20,'+RZ':21,'-RX':22,'-RY':23,'-RZ':24,X:2,Y:3,Z:4,RX:5,RY:6,RZ:7};
function supportType(row) {
 const raw=t(row.restraintType).toUpperCase(),dir=t(row.direction).toUpperCase();
 // Table support axes explicitly CAESAR frame; geometry in source PSI X/Y/Z, Z up.
 // Signed vertical REST uses native +Y; do not collapse arbitrary direction into REST.
 let mnemonic=raw;
 if(raw==='REST'||raw==='RESTING'){if(dir!=='+Y')throw Error('REST must explicitly use +Y (CAESAR up); use a signed axis type for another direction');mnemonic='+Y';}
 const code=/^\d+$/.test(mnemonic)&&Number(mnemonic)>=1&&Number(mnemonic)<=62?Number(mnemonic):typeCodes[mnemonic];
 if(!code)throw Error('Unknown restraint type '+raw+'; choose explicit native code/type');
 if(dir&&!/^[+-]?[XYZ]$/.test(dir))throw Error('Unknown restraint direction '+dir+'; enter an axis or leave blank for pipe-local/anchor');
 const declaredAxis=Object.entries(typeCodes).find(([name,n])=>n===code&&/^[+-]?[XYZ]$/.test(name))?.[0];
 if(declaredAxis&&dir&&(declaredAxis.replace(/^\+/,'')!==dir.replace(/^\+/,'')||/^[+-]/.test(declaredAxis)&&!dir.startsWith(declaredAxis[0])))throw Error('Restraint type/direction conflict: '+raw+' '+dir);
 const axis=dir||declaredAxis||null;
 let cosines=null;if(axis){const x=axis.at(-1);cosines=axes.map(a=>a===x?(neg.includes(axis)?-1:1):0)}
 const psiType=({1:'ANC',8:'GUI',9:'LIM',2:'X',3:'Y',4:'Z',13:'+X',14:'+Y',15:'+Z',16:'-X',17:'-Y',18:'-Z'})[code];
 const inputCode=({1:0,2:1,3:2,4:3,8:7,9:10,14:17,15:18})[code];
 return {nativeCode:code,psiType,inputCode,cosines};
}
function readTables(tables) {
 const result={},seen=new Map(),coords=new Map(),branchNames=new Set();
 let count=0;
 for(const [id,spec] of Object.entries(TABLES)){
   const input=tables[id]??'';
   if(typeof input==='string'&&input.length>5_000_000)throw Error(spec.label+': source table exceeds 5 million characters');
   const rows=Array.isArray(input)?input.map(r=>({...r})):parseCustomInputTable(input,{defaultHeaders:spec.headers});
   const allowed=new Set([...spec.headers,...spec.extra,'_rowIndex']);
   for(let i=0;i<rows.length;i++){
      const row=rows[i],label=spec.label+' row '+(i+1);
      if(++count>50000)throw Error('Table budget exceeded (50,000 input rows)');
      for(const [field,value] of Object.entries(row)){
        if(!allowed.has(field)&&t(value))throw Error(label+': unsupported field '+field+'; no data was discarded');
        if(numericFields.has(field)&&t(value)&&!(discreteFields.has(field)?decimalToken.test(t(value)):finite(value)))throw Error(label+': invalid number in '+field);
        if(nonnegative.has(field)&&t(value)&&Number(value)<0)throw Error(label+': negative '+field);
        if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(String(value??'')))throw Error(label+': illegal XML control character');
      }
      row.branchName=t(row.branchName);if(!row.branchName)throw Error(label+': BranchName required');
      const station=t(row.nodeNumber);
      if(!station&&id==='branchRows'){branchNames.add(row.branchName);continue}
      const nodeId=/^\d+$/.test(station)?exactInteger(station,1,Number.MAX_SAFE_INTEGER):null;
      if(nodeId===null)throw Error(label+': positive exact integer NodeNumber required; helper rows must be entered in source XML instead');
      row.nodeNumber=String(nodeId);
      const k=key(row.branchName,row.nodeNumber),dup=id+'|'+k;
      if(id!=='restraintRows'&&seen.has(dup))throw Error(label+': duplicate branch/node row; merge it explicitly');
      seen.set(dup,true);
      if(id==='branchRows')branchNames.add(row.branchName);
      if(id==='coordinateRows'){
        const p=t(row.pos)?t(row.pos).split(/\s+/):['x','y','z'].map(a=>t(row[a]));
        if(p.length!==3||!p.every(finite))throw Error(label+': three explicit finite coordinate values required');
        if(t(row.pos)&&['x','y','z'].some(a=>t(row[a])))throw Error(label+': choose Position or X/Y/Z, not both');
        row.sourcePosition=p.slice();row.pos=p.map(Number).join(' ');coords.set(k,row.pos);
      }
      if(id==='restraintRows'){if(!t(row.restraintType))throw Error(label+': restraint type required');supportType(row);}
   }
   result[id]=rows;
 }
 if(!branchNames.size)throw Error('At least one branch row is required');
 for(const [id,rows] of Object.entries(result))for(const r of rows){if(!branchNames.has(r.branchName))throw Error(TABLES[id].label+': undefined branch '+r.branchName);if(t(r.nodeNumber)&&!coords.has(key(r.branchName,r.nodeNumber)))throw Error('Missing coordinates for '+r.branchName+' node '+r.nodeNumber+'; no origin substituted');}
 return result;
}
export function coordinateSourceLine(raw,branch,node){
 const parsed=parseCustomInputTable(raw,{defaultHeaders:TABLES.coordinateRows.headers});
 const lines=String(raw??'').split(/\r?\n/),nonblank=lines.map((line,i)=>({line,i})).filter(x=>x.line.trim());
 const index=parsed.findIndex(r=>t(r.branchName)===branch&&String(Number(r.nodeNumber))===String(node));
 if(index<0)return null;const offset=nonblank.length-parsed.length;
 if(offset<0||offset>1)return null;
 return nonblank[index+offset]?.i??null;
}
export function createBuilderModel(tables){
 const rows=readTables(tables),model=buildCustomInputModel(rows);
 // Preserve section carry at physical stations instead of upstream last-row fallback.
 for(const b of model.branches) {
   const br=rows.branchRows.filter(r=>r.branchName===b.branchName);
   for(const f of context) { const v=unique(br.map(r=>t(r[f])).filter(Boolean));if(v.length>1)throw Error('Conflicting branch-level '+f+' in '+b.branchName+'; split branch/context explicitly');b[f]=v[0]||'';}
   b.sourceDefaultMaterialCodes=br.filter(r=>!r.nodeNumber&&t(r.materialCode)).map(r=>t(r.materialCode));
   const defaults={};for(const r of br.filter(r=>!r.nodeNumber))for(const f of section)if(t(r[f])){if(defaults[f]!==undefined&&defaults[f]!==t(r[f]))throw Error('Conflicting default '+f+' in '+b.branchName);defaults[f]=t(r[f]);}
   // The coordinate table's row order is authoritative; IDs are labels, not chainage.
   const coordinateRows=rows.coordinateRows.filter(r=>r.branchName===b.branchName);
   const order=new Map(coordinateRows.map((r,i)=>[r.nodeNumber,i]));
   b.nodes.sort((a,b)=>order.get(a.nodeNumber)-order.get(b.nodeNumber));
   const station=new Map(br.filter(r=>r.nodeNumber).map(r=>[r.nodeNumber,r]));
   const comp=new Map(rows.weightRows.filter(r=>r.branchName===b.branchName).map(r=>[r.nodeNumber,r]));
   const restraintByNode=new Map();for(const r of rows.restraintRows.filter(r=>r.branchName===b.branchName)){const list=restraintByNode.get(r.nodeNumber)||[];list.push(r);restraintByNode.set(r.nodeNumber,list);}
   const carry={...defaults};
   if(b.nodes.length<2)throw Error('Branch '+b.branchName+' needs at least two explicit positions');
   for(const f of section)b[f]=''; // avoid source fallback to a later station
   for(const n of b.nodes){
      const r=station.get(n.nodeNumber)||{},c=comp.get(n.nodeNumber)||{};
      for(const f of section){if(t(r[f]))carry[f]=t(r[f]);if(t(c[f]))carry[f]=t(c[f]);n[f]=carry[f]??'';}
      const support=restraintByNode.get(n.nodeNumber)||[];
      const names=unique(support.map(r=>t(r.nodeName)).filter(Boolean));
      if(names.length>1)throw Error('Conflicting support names at '+b.branchName+' node '+n.nodeNumber);
      if(support.length>6)throw Error('More than six support slots at node '+n.nodeNumber);
      n.restraints=(n.restraints||[]).map((x,i)=>({...x,...supportType(support[i])}));
      n.componentRefExplicit=!!t(c.componentRefNo);
      n.sectionConflict=t(r.outsideDiameter)&&t(c.outsideDiameter)&&Number(r.outsideDiameter)!==Number(c.outsideDiameter);
      n.sourceDeclaration=Object.keys(r).length||Object.keys(c).length?{branch:{...r},component:{...c}}:null;
      n.componentType=t(n.componentType).toUpperCase();
      n.explicitElementLength=t(c.elementLengthMm);
      n.sourceCoordinateRow=order.get(n.nodeNumber)+1;
      n.sourcePosition=coordinateRows[n.sourceCoordinateRow-1].sourcePosition.slice();
      n.nodeName=names[0]||n.nodeName||'';
      if(!n.position)throw Error('Missing coordinates at '+n.nodeNumber);
   }
 }
 const locations=new Map();
 for(const b of model.branches)for(const n of b.nodes){
    if(locations.has(n.nodeNumber)&&locations.get(n.nodeNumber)!==n.position)throw Error('Node '+n.nodeNumber+' has multiple different global positions');
    locations.set(n.nodeNumber,n.position);
 }
 // preserve original table model (map entries internal; source serializer copies values)
 return model;
}
function serialized(model,psi=false,inputXml=false) {
 const xml=buildCustomInputXml(model,{dropShortElementLengthNodes:false,preserveElementLengths:!psi||inputXml,psiRestraints:psi,inputXmlRestraints:inputXml});
 if(!psi)return xml;
 // Native node XML is a PSI Branch/Node dialect; wrap once, do not regex-reserialize text values.
 return xml.replace('<Root>','<PipeStressExport xmlns="http://aveva.com/pipeStress116.xsd">\n<Source>XML Builder</Source>\n<Version>0.0.0.0</Version>\n<Units><DistanceUnits>mm</DistanceUnits><BoreUnits>mm</BoreUnits><WallThicknessUnits>mm</WallThicknessUnits><PressureUnits>kPa</PressureUnits><TemperatureUnits>degC</TemperatureUnits><WeightUnits>kg</WeightUnits><ForceUnits>newton</ForceUnits><FluidDensityUnits>kg/m3</FluidDensityUnits></Units>\n<RestrainOpenEnds>No</RestrainOpenEnds>\n<Pipe>\n<FullName>/CUSTOM/XML_BUILDER</FullName>').replace('</Root>','</Pipe>\n</PipeStressExport>');
}

function psiMemberProjection(model) {
 // The builder is a sequential endpoint/TO-member table; PSI116 requires
 // explicit component port pairs. Expand only known incoming member rows.
 // Coordinates and positive node identities are unchanged; no guessed fitting ports.
 const p={...model,branches:[]};
 const typeMap={PIPE:'PIPE',TUBE:'PIPE',RIGID:'RIGID',FLAN:'FLAN',FLANGE:'FLAN',VALV:'VALV',VALVE:'VALV',INST:'INST',COUP:'COUP',PCOM:'PCOM',REDU:'REDU',REDUCER:'REDU'};
 for(const b of model.branches){
   const branch={...b,nodes:[]},placements=new Map();
   for(let i=1;i<b.nodes.length;i++){
      const a=b.nodes[i-1],z=b.nodes[i];
      const type=typeMap[t(z.componentType).toUpperCase()]||t(z.componentType).toUpperCase();
      const ref=z.componentRefNo+' / '+a.nodeNumber+'-'+z.nodeNumber;
      const sectionOwner=type==='REDU'?a:z;
      const entry={...a,...Object.fromEntries(section.map(f=>[f,sectionOwner[f]])),componentRefNo:ref,componentType:type,endpoint:'1',rigid:z.rigid,weight:'',dtxr:'',elementLengthMm:'',restraints:[]};
      const exit={...z,componentRefNo:ref,componentType:type,endpoint:'2',elementLengthMm:'',restraints:[]};
      branch.nodes.push(entry,exit);
      for(const [old,port] of [[a,entry],[z,exit]]){
        const list=placements.get(old.nodeNumber)||[];list.push(port);placements.set(old.nodeNumber,list);
      }
   }
   for(const node of b.nodes){
     const list=placements.get(node.nodeNumber)||[];
     const host=list.find(x=>x.componentType==='PIPE')||list[0];
     if(host)host.restraints=node.restraints||[];
   }
   p.branches.push(branch);
 }
 return p;
}

function recalcSequential(model){
 for(const b of model.branches)for(let i=0;i<b.nodes.length;i++){
   const n=b.nodes[i];const length=i?d(point(b.nodes[i-1]),point(n)):0;if(!Number.isFinite(length))throw Error(b.branchName+' node '+n.nodeNumber+': nonfinite derived coordinate distance; source draft retained');n.elementLengthMm=i?length.toFixed(6):'';
 }
}
function exactTopology(model){
 const incidence=new Map(),edges=new Map(),bends=[],tees=[],coincident=[],duplicateMembers=[];
 for(const b of model.branches)for(let i=0;i<b.nodes.length;i++){
   const n=b.nodes[i],p=point(n),key=p.join('|'),x=incidence.get(key)||{nodes:[],degree:0};x.nodes.push({branch:b.branchName,node:n.nodeNumber,componentType:n.componentType});x.degree+=(i>0?1:0)+(i<b.nodes.length-1?1:0);incidence.set(key,x);
   if(i>0){const prior=b.nodes[i-1],edge=[prior.nodeNumber,n.nodeNumber].sort().join('|'),old=edges.get(edge);if(old)duplicateMembers.push({from:prior.nodeNumber,to:n.nodeNumber,branches:[old,b.branchName]});else edges.set(edge,b.branchName);}
   if(i>0&&i<b.nodes.length-1){const a=point(b.nodes[i-1]),c=point(b.nodes[i+1]),u=p.map((v,j)=>v-a[j]),v=c.map((q,j)=>q-p[j]),den=Math.hypot(...u)*Math.hypot(...v);if(den){const angle=Math.acos(Math.max(-1,Math.min(1,u.reduce((sum,q,j)=>sum+q*v[j],0)/den)))*180/Math.PI;if(angle>3)bends.push({branchName:b.branchName,nodeNumber:n.nodeNumber,angleDeg:angle,componentType:n.componentType,defined:/^(BEND|ELBO)$/.test(n.componentType),radiusMm:n.bendRadius});}}
 }
 for(const [position,x] of incidence){if(x.nodes.length>1&&new Set(x.nodes.map(n=>n.node)).size>1)coincident.push({position,nodes:x.nodes});if(x.degree>=3)tees.push({position,degree:x.degree,nodes:x.nodes,defined:x.nodes.some(n=>/^(TEE|OLET|BRAN)$/.test(n.componentType))});}
 return {bends,tees,coincident,duplicateMembers};
}
// Presentation-only scene adapter; not a CII native export. XYZ converted to CAESAR to keep support axes exact.
export function buildBuilderCanvasModel(model){
 const nodes=new Map(),elements=[],owners=[],rows=[];
 for(const b of model.branches){
  for(let i=0;i<b.nodes.length;i++){
   const n=b.nodes[i],id=n.nodeNumber,source=point(n);if(!nodes.has(id))nodes.set(id,{id,xyz:[source[0],source[2],-source[1]],component:0,name:n.nodeName,label:n.nodeName,od:Number(n.outsideDiameter)||null});
   rows.push({node:id,branch:b.branchName,sourceRow:n.sourceCoordinateRow,sourceXYZ:source,caesarXYZ:[source[0],source[2],-source[1]],componentType:n.componentType,nodeName:n.nodeName,od:n.outsideDiameter,wall:n.wallThickness,bendRadius:n.bendRadius,weight:n.weight,componentRef:n.componentRefNo,dtxr:n.dtxr,restraints:n.restraints||[]});
   if(i){const from=b.nodes[i-1],e={index:elements.length,from:from.nodeNumber,to:id,lineName:b.branchName,od:Number(n.outsideDiameter)||null,wall:Number(n.wallThickness)||null,pointers:[],componentType:n.componentType,lengthMm:d(point(from),source)};elements.push(e);
     if(/^(RIGID|FLAN|FLANGE|VALV|VALVE|INST|COUP|PCOM)$/.test(n.componentType)||Number(n.rigid)>0)owners.push({family:'RIGID',element:e.index,pointer:owners.length+1,rawRows:[String(Number(n.weight)||0)+' '+(/^(FLAN|FLANGE)$/.test(n.componentType)?2:/^(VALV|VALVE)$/.test(n.componentType)?1:0)]});
     if(/^(BEND|ELBO)$/.test(n.componentType)&&Number(n.bendRadius)>0)owners.push({family:'BEND',element:e.index,pointer:owners.length+1,rawRows:[String(Number(n.bendRadius))]});
     if(/^(REDU|REDUCER)$/.test(n.componentType)&&Number(n.outsideDiameter)>0&&Number(from.outsideDiameter)>0){e.od=Number(from.outsideDiameter);e.pointers[12]=1;e.reducerOutlet={od:Number(n.outsideDiameter)};}
   }
  }
 }
 const hostByNode=new Map();for(const e of elements){if(!hostByNode.has(e.from))hostByNode.set(e.from,e);if(!hostByNode.has(e.to))hostByNode.set(e.to,e);}
 for(const row of rows)for(const r of row.restraints){if(!r.nativeCode||!finite(r.stiffness)||!finite(r.gap)||!finite(r.friction))continue;const host=hostByNode.get(row.node);if(host)owners.push({family:'RESTRANT',element:host.index,pointer:owners.length+1,rawRows:[[row.node,r.nativeCode,r.stiffness,r.gap,r.friction,0,...(r.cosines||[0,0,0])].join(' '),'','','']});}
 return {native:{izup:0,nodes:[...nodes.values()],elements,owners},rows};
}
// Evaluate source authority before any deletion. The ledger is immutable in
// preview and apply: an unresolved station can only be corrected in its source
// tables, not by removing the node. Postimage geometry is checked separately.
function sourceAdmission(model){
 const issues=[],byStation=new Map();
 const add=(b,n,message)=>{const label=b.branchName+' node '+n.nodeNumber+': '+message,k=key(b.branchName,n.nodeNumber);issues.push(label);const list=byStation.get(k)||[];list.push(label);byStation.set(k,list);};
 for(const b of model.branches)for(const [i,n] of b.nodes.entries()){
   // Source PSI coordinates are finite at intake. Only the actual target
   // frame carries the native unset sentinel; examine sign-flipped fields.
   const exact=sourceNativeExact(n);
   if(nativePoint(n).some((v,j)=>!matchesNativeQuantum(exact[j],v)))add(b,n,'coordinate not representable in six-decimal native fields after axis transform');
   if(i){const prior=b.nodes[i-1],prev=sourceNativeExact(prior);
     if(nativeDelta(prior,n).some((v,j)=>!matchesNativeQuantum(subtractExact(exact[j],prev[j]),v)))add(b,n,'coordinate delta not representable in native fields after axis transform');
   }
   for(const f of ['outsideDiameter','wallThickness','corrosionAllowance','insulationThickness','bendRadius','sif'])if(t(n[f])&&!convertedRepresentable(n[f]))add(b,n,f+' not representable');
   for(const f of ['p1','hydroPressure','t1','t2','t3'])if(t(b[f])&&(!convertedRepresentable(b[f])||sentinelTemperaturePressure(Number(b[f]))))add(b,n,f+' collides with unset or is not representable');
   if(t(b.fluidDensity)&&!convertedRepresentable(b.fluidDensity,x=>x/1e6,'0.000001'))add(b,n,'converted fluid density not representable (nonzero loss or reserved native field)');
   if(t(n.materialCode)&&exactInteger(n.materialCode,1,Number.MAX_SAFE_INTEGER)===null)add(b,n,'material code must be an exact positive safe integer; fractional, zero, or out-of-range codes are unresolved');
   if(i===0&&b.sourceDefaultMaterialCodes?.some(v=>exactInteger(v,1,Number.MAX_SAFE_INTEGER)===null))add(b,n,'branch default material code is not an exact positive safe integer; correct the original default row');
   if(n.sectionConflict){const a=n.sourceDeclaration.branch.outsideDiameter,c=n.sourceDeclaration.component.outsideDiameter;add(b,n,'contradictory section declarations: branch OD '+a+' vs component OD '+c+' mm; edit source rows explicitly');}
   const rigid=exactInteger(n.rigid,0,2);
   if(rigid===null)add(b,n,'ambiguous rigid flag; exact integer 0, 1 or 2 required');
   // Sequential Builder supplies member pairs; other native fitting endpoint
   // roles require explicit reviewed port groups, not silent 1/2 substitution.
   if(exactInteger(n.endpoint,1,2)===null)add(b,n,'endpoint must be exact integer 1 or 2 for sequential projection; other roles require explicit fitting authority');
   if(!rigidType(n)&&rigid!==null&&rigid>0)add(b,n,'rigid flag conflicts with component classification');
   if(!rigidType(n)&&Number(n.weight)>0)add(b,n,'non-rigid component weight would be omitted');
   if(rigidType(n)&&(!(rigid!==null&&rigid>0)||!convertedRepresentable(n.weight,x=>x*9.80665,'9.80665')))add(b,n,'explicit representable rigid flag and weight required');
   for(const r of n.restraints||[]){
     for(const f of ['gap','stiffness','friction'])if(t(r[f])&&!convertedRepresentable(r[f]))add(b,n,'restraint '+f+' is not representable');
     if(r.cosines?.some(v=>!representable(v)))add(b,n,'restraint cosine is not representable');
   }
 }
 return {issues,byStation};
}
function dropPlan(model,threshold,sourceIssues) {
 const counts=new Map(),positionCount=new Map();
 for(const b of model.branches)for(const n of b.nodes){counts.set(n.nodeNumber,(counts.get(n.nodeNumber)||0)+1);positionCount.set(n.position,(positionCount.get(n.position)||0)+1)}
 const plan=[];
 for(const b of model.branches)for(let i=0;i<b.nodes.length;i++){
   const n=b.nodes[i],left=b.nodes[i-1],right=b.nodes[i+1],len=finite(n.elementLengthMm)?Number(n.elementLengthMm):null;
   if(len==null||len>threshold)continue;
   let reason='';
   if(!left||!right)reason='Branch endpoint';
   else if(sourceIssues.has(key(b.branchName,n.nodeNumber)))reason='Protected unresolved source evidence: '+sourceIssues.get(key(b.branchName,n.nodeNumber)).join('; ');
   else if(n.sourceDeclaration)reason='Protected explicitly declared source row; edit source tables to remove';
   else if(n.componentType!=='PIPE'||Number(n.rigid)>0||Number(n.weight)>0||n.nodeName||n.dtxr||n.restraints?.length||n.componentRefExplicit||n.connectionType||Number(n.sif)>0||Number(n.bendRadius)>0)reason='Protected component / source property';
   else if(right.componentType!=='PIPE'||Number(right.rigid)>0||right.componentRefExplicit||right.connectionType||Number(right.sif)>0||Number(right.bendRadius)>0)reason='Next fitting or explicit member reference would change extent';
   else if(n.explicitElementLength&&Math.abs(Number(n.explicitElementLength)-len)>.01)reason='Declared length disagrees with geometry';
   else if(counts.get(n.nodeNumber)>1||positionCount.get(n.position)>1)reason='Shared station';
   else if(section.some(f=>n[f]!==left[f]||n[f]!==right[f]))reason='Property change';
   else {
     const a=point(left),m=point(n),z=point(right);
     if(d(a,m)>threshold+1e-6)reason='Actual preceding geometry exceeds threshold';
     else if(!straightInterior(a,m,z))reason='Non-collinear or reversal';
   }
   plan.push({branch:b.branchName,node:n.nodeNumber,elementLengthMm:len,eligible:!reason,reason:reason||'Reviewed plain collinear interior node; no attached data'});
 }
 return plan;
}
export function buildXmlBuilder(tables,options={}){
 const model=createBuilderModel(tables);
 recalcSequential(model);
 const threshold=Number(options.thresholdMm??6);
 if(!Number.isFinite(threshold)||threshold<=0||threshold>1000)throw Error('Short-element threshold must be >0 and <=1000 mm');
 const originalAdmission=sourceAdmission(model);
 const sourceContradictions=model.branches.flatMap(b=>b.nodes.filter(n=>n.sectionConflict).map(n=>({branch:b.branchName,node:n.nodeNumber,source:structuredClone(n.sourceDeclaration)})));
 const plan=options.dropShort?dropPlan(model,threshold,originalAdmission.byStation):[];
 if(options.applyDrop&&!options.dropShort)throw Error('Enable short-element review first');
 const applied=[];
 // Re-evaluate the complete proposed postimage. Adjacent candidates can be
 // individually straight yet violate the same perpendicular budget together.
 if(options.dropShort)for(const b of model.branches){
   const candidates=new Map(plan.filter(x=>x.branch===b.branchName&&x.eligible).map(x=>[x.node,x]));
   let left=0;
   for(let i=1;i<b.nodes.length;i++)if(!candidates.has(b.nodes[i].nodeNumber)){
     const run=b.nodes.slice(left+1,i);
     if(run.some(n=>!straightInterior(point(b.nodes[left]),point(n),point(b.nodes[i]))))for(const n of run){const item=candidates.get(n.nodeNumber);if(item){item.eligible=false;item.reason='Combined removal violates collinearity budget';}}
     left=i;
   }
 }
 if(options.applyDrop){for(const b of model.branches){const eligible=new Set(plan.filter(p=>p.branch===b.branchName&&p.eligible).map(p=>p.node));b.nodes=b.nodes.filter(n=>{if(!eligible.has(n.nodeNumber))return true;applied.push({branch:b.branchName,node:n.nodeNumber,original:n});return false;});}}
 recalcSequential(model);
 const summary=summarizeCustomInputModel(model),warnings=[];
 const scopedProfile=validateScopedProfile("xml-builder",options.scopedProfile),bendProposals=[];
 const hold=[],uxmlHold=[],topology=exactTopology(model);
 const both=msg=>{hold.push(msg);uxmlHold.push(msg);};
 // Source holds survive every short-drop transaction; re-evaluate transformed
 // postimage geometry, too, because the replacement span might be unsafe.
 for(const msg of originalAdmission.issues)both(msg);
 if(applied.length)for(const msg of sourceAdmission(model).issues)both(msg);
 const global=new Map();
 for(const b of model.branches)for(let i=0;i<b.nodes.length;i++){
   const n=b.nodes[i],entry=global.get(n.nodeNumber)||{stations:[],members:[]};
   entry.stations.push({b,n});
   if(i)entry.members.push({b,n,section:n,other:b.nodes[i-1]});
   if(i+1<b.nodes.length)entry.members.push({b,n,section:b.nodes[i+1],other:b.nodes[i+1]});
   global.set(n.nodeNumber,entry);
 }
 for(const [id,e] of global){
   const terms=e.stations.flatMap(({b,n})=>(n.restraints||[]).map(r=>({b,n,r})));
   const slots=new Set();
   for(const {b,r} of terms){
     const k=JSON.stringify([r.nativeCode,r.cosines??null]);
     if(slots.has(k))both(b.branchName+' node '+id+': duplicate or contradictory restraint direction/slot; explicit ownership review required');
     slots.add(k);
     if([1,8,9].includes(r.nativeCode)&&t(r.direction))both(b.branchName+' node '+id+': anchor/guide/limit global axis conflicts with pipe-local semantics');
   }
   if(e.stations.length>1&&terms.length&&new Set(terms.map(t=>t.b.branchName)).size>1)both('Shared node '+id+': restraint ownership declared by multiple branches');
   if(e.stations.length>1&&e.members.length===2){
     const [a,z]=e.members;
     if(['outsideDiameter','wallThickness'].some(f=>Number(a.section[f])!==Number(z.section[f])))both('Shared node '+id+': section transition requires explicit fitting authority');
     const u=sub(point(a.other),point(a.n)),v=sub(point(z.other),point(z.n)),ul=Math.hypot(...u),vl=Math.hypot(...v);
     if(ul&&vl&&Math.acos(Math.max(-1,Math.min(1,-dot(u.map(x=>x/ul),v.map(x=>x/vl)))))*180/Math.PI>3)both('Shared node '+id+': direction change lacks explicit bend authority');
   }
 }
 const known=new Set(['PIPE','TUBE','RIGID','FLAN','FLANGE','VALV','VALVE','INST','COUP','PCOM','REDU','REDUCER','GASK','TEE','OLET','BRAN','BEND','ELBO']);
 for(const hit of topology.bends.filter(h=>!h.defined)){const msg=hit.branchName+' node '+hit.nodeNumber+': direction change '+hit.angleDeg.toFixed(2)+'° lacks explicit bend authority';hold.push(msg);uxmlHold.push(msg);}
 for(const hit of topology.tees.filter(h=>!h.defined)){const msg='Junction '+hit.position+' has '+hit.degree+' incident members and no explicit tee/olet definition';hold.push(msg);uxmlHold.push(msg);}
 for(const hit of topology.duplicateMembers){const msg='Duplicate or reversed member '+hit.from+'→'+hit.to+' across branches; review ownership before export';hold.push(msg);uxmlHold.push(msg);}
 for(const hit of topology.coincident){const msg='Coincident positions with distinct node IDs at '+hit.position+'; confirm connection or independent endpoints';warnings.push(msg);hold.push(msg);uxmlHold.push(msg);}

 for(const b of model.branches){
   for(const [i,n] of b.nodes.entries()){
      const label=b.branchName+' node '+n.nodeNumber;
      if(Number(n.bendRadius)>0||Number(n.sif)>0||t(n.connectionType))both(label+': explicit radius/SIF/connection evidence requires reviewed fitting authority; no helper invented');
      if(i===0&&n.dtxr)both(label+': first-station DTXR has no incoming member authority; retained in raw XML');
      if(t(b.lineKey)&&b.lineKey!==b.branchName)warnings.push(label+': explicit LineNo '+b.lineKey+' preserved in raw/PSI; native LINE_ID uses branch name.');
      if(!known.has(n.componentType)){hold.push(label+': unknown component '+n.componentType);uxmlHold.push(label+': unsupported component '+n.componentType);}
      if(n.explicitElementLength&&i&&Math.abs(Number(n.explicitElementLength)-Number(n.elementLengthMm))>.01)warnings.push(label+': declared element length differs from coordinate length; generated length uses exact coordinates.');
      if(/^(FLAN|FLANGE|VALV|VALVE|INST|COUP|PCOM)$/.test(n.componentType)&&(!(Number(n.rigid)>0)||!finite(n.weight)))hold.push(label+': explicit rigid/weight required for native fitting.');

      if(!finite(n.outsideDiameter)||Number(n.outsideDiameter)<=0){hold.push(label+': explicit OD missing; BoreMm is nominal bore, not OD');uxmlHold.push(label+': explicit OD missing');}
      if(!finite(n.wallThickness)||Number(n.wallThickness)<=0){hold.push(label+': positive wall thickness not supplied');uxmlHold.push(label+': positive wall thickness not supplied');}
      if(finite(n.outsideDiameter)&&finite(n.wallThickness)&&2*Number(n.wallThickness)>=Number(n.outsideDiameter)){hold.push(label+': wall does not fit OD');uxmlHold.push(label+': invalid wall');}
      if(i&&['outsideDiameter','wallThickness'].some(f=>n[f]!==b.nodes[i-1][f])&&!/^(REDU|REDUCER)$/i.test(n.componentType)){hold.push(label+': section transition needs explicit reducer/fitting authority');uxmlHold.push(label+': unreviewed section transition');}
      if(i&&d(point(n),point(b.nodes[i-1]))<=0.5){hold.push(label+': adjacent distance <=0.5 mm; original node retained, source InputXML writer would skip it');uxmlHold.push(label+': unresolved coincident/microspan');}
      if(/^(GASK|TEE|OLET|BRAN|BEND|ELBO)$/i.test(n.componentType))uxmlHold.push(label+': source has no complete explicit PSI fitting port group; raw XML retained');
      if(/^(REDU|REDUCER|GASK|TEE|OLET|BRAN)$/i.test(n.componentType))hold.push(label+': legacy InputXML source cannot losslessly encode this fitting without reviewed reducer/SIF/helper native authority');
      if(/^(BEND|ELBO)$/i.test(n.componentType))hold.push(label+': native bend helper-node authority not supplied; raw source retained.');
      if(Number(n.sif)>0||t(n.connectionType)&&!['PIPE','TUBE'].includes(n.componentType))hold.push(label+': explicit SIF/connection definition requires native fitting authority');
      if(/^(FLAN|FLANGE|VALV|VALVE|INST|COUP|PCOM)$/.test(n.componentType)&&Number(n.rigid)>0&&finite(n.weight))warnings.push(label+': InputXML rigid subtype is Unspecified in the pinned source writer; raw component classification retained in PSI and receipt.');
      if(/^(BEND|ELBO)$/i.test(n.componentType)&&!(Number(n.bendRadius)>0)){
         hold.push(label+': explicit bend radius missing');
         const r=radiusProposal(scopedProfile,{sourceRadiusMm:n.bendRadius,odMm:n.outsideDiameter});
         bendProposals.push({...r,branch:b.branchName,node:n.nodeNumber,sourceRow:n.nodeNumber,componentType:n.componentType,warning:label+': '+(r.warning??'Inspect bend radius')});
       }
      if(i===0&&n.componentType!=='PIPE'){hold.push(label+': first-station component cannot be represented by incoming-element writer');uxmlHold.push(label+': first-station component lacks explicit incoming member');}
      if((n.restraints||[]).some(r=>r.inputCode===undefined))hold.push(label+': unsupported InputXML restraint code; raw source retained');
      if((n.restraints||[]).some(r=>!r.psiType))uxmlHold.push(label+': unsupported PSI restraint type; native raw source retained');
      if((n.restraints||[]).some(r=>!finite(r.stiffness)||!finite(r.gap)||!finite(r.friction))){hold.push(label+': undefined support stiffness/gap/friction; raw XML retained');uxmlHold.push(label+': incomplete restraint fields; raw source retained');}
      if(n.componentType==='RIGID'&&!finite(n.weight)){hold.push(label+': rigid weight missing');uxmlHold.push(label+': rigid weight missing');}
   }
   if((b.nodes[0].restraints?.length||0)+(b.nodes[1].restraints?.length||0)>6)hold.push(b.branchName+': first element requires >6 support slots; no overflow dropped');
 }
 if(plan.length)warnings.push(options.applyDrop?'Explicit drop applied to '+applied.length+' of '+plan.length+' candidate stations; protected rows retained.':'Short-element review only; no rows dropped until exact preview approval.');
 warnings.push('Native InputXML is a review candidate. Source axes X,Y,Z → CAESAR X,Z,-Y. Unknown material law/modulus uses unset sentinel, not a default steel law. InputXML converts explicit source mass kg to N using standard gravity 9.80665 m/s²; PSI retains original kg. Native rigid subtype is not engineering-qualified. No automatic coalescing, ray filler or closure. PSI export expands sequential TO-member records into same-coordinate explicit endpoint pairs; use raw XML receipt for original station rows.');
 const xmlText=serialized(model,false),psiXmlText=uxmlHold.length?'':serialized(psiMemberProjection(model),true);
 let inputXmlText='',inputDiagnostics=null;
 if(options.buildInputXml!==false&&!hold.length){
   const generated=serialized(model,true,true);
   const source=buildInputXmlFromNodeXml(generated,{generatedTree:generatedXmlTree(generated),applyEnrichment:false,buildProfile:'xml-builder-reviewed',jobName:'XML_BUILDER',sourceName:'xml-builder-generated.xml',repeatContextOnEveryElement:true,enableDuplicateCoordinateCoalescing:false,enableShortFillers:false,enableSecondPassFillers:false,enableRayFillers:false});
   const expected=model.branches.reduce((a,b)=>a+b.nodes.length-1,0);
   const elements=source.elements;const supportCount=(source.finalInputXmlText.match(/<RESTRAINT\b[^>]*\bNODE="(?!-1\.010100)[^"]+"/g)||[]).length;
   const expectedPairs=model.branches.flatMap(b=>b.nodes.slice(1).map((n,i)=>[Number(b.nodes[i].nodeNumber),Number(n.nodeNumber)]));
   if(JSON.stringify(elements.map(e=>[e.from,e.to]))!==JSON.stringify(expectedPairs))hold.push('Output member order/identity differs from explicit coordinate rows');
   if(elements.length!==expected)hold.push('Output member count mismatch: '+elements.length+' vs '+expected);
   const native=source.finalInputXmlText;
   // Check serialized per-member fields rather than count-only validation.
   const attrs=text=>Object.fromEntries([...text.matchAll(/([A-Z_][A-Z_0-9]*)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
   const elementRows=[...native.matchAll(/<PIPINGELEMENT\b([^>]*)>([\s\S]*?)<\/PIPINGELEMENT>/g)];
   const records=model.branches.flatMap(b=>b.nodes.slice(1).map((n,i)=>({b,n,a:b.nodes[i],i})));
   const unset=NATIVE_UNSET,num=v=>t(v)?Number(v):unset;
   // Native writer precision is exact six-decimal text. A sentinel is legal
   // only for an expected absent field or zero delta; sourceAdmission has
   // already rejected physical (including rounded) sentinel collisions.
   const same=(actual,expected)=>Number.isFinite(expected)&&actual===nativeText(expected);

   if(elementRows.length!==records.length)hold.push('Serialized native member count mismatch');
   for(let i=0;i<Math.min(elementRows.length,records.length);i++){
     const {b,n,a,i:local}=records[i],f=attrs(elementRows[i][1]),from=nativePoint(a),to=nativePoint(n),expected={FROM_NODE:Number(a.nodeNumber),TO_NODE:Number(n.nodeNumber),DIAMETER:Number(n.outsideDiameter),WALL_THICK:Number(n.wallThickness),CORR_ALLOW:num(n.corrosionAllowance),INSUL_THICK:num(n.insulationThickness),MATERIAL_NUM:num(n.materialCode),PRESSURE1:num(b.p1),HYDRO_PRESSURE:num(b.hydroPressure),TEMP_EXP_C1:num(b.t1),TEMP_EXP_C2:num(b.t2),TEMP_EXP_C3:num(b.t3),FLUID_DENSITY:t(b.fluidDensity)?Number(b.fluidDensity)/1e6:unset};
     for(let j=0;j<3;j++){expected['FROM_'+axes[j]]=from[j];expected['TO_'+axes[j]]=to[j];expected['DELTA_'+axes[j]]=to[j]-from[j]||unset;}
     if(Object.entries(expected).some(([k,v])=>!same(f[k],v)))hold.push(b.branchName+' node '+n.nodeNumber+': serialized native geometry/property mismatch');
     const expectedSlots=[...(local===0?(a.restraints||[]).map(r=>({r,node:Number(a.nodeNumber)})):[]),...(n.restraints||[]).map(r=>({r,node:Number(n.nodeNumber)}))];
     const actualSlots=[...elementRows[i][2].matchAll(/<RESTRAINT\b([^>]*)\/>/g)].map(m=>attrs(m[1])).filter(r=>Number(r.NODE)!==unset);
     if(expectedSlots.length!==actualSlots.length||expectedSlots.some(({r,node},j)=>{
       const expected={NODE:node,TYPE:r.inputCode,STIFFNESS:Number(r.stiffness),GAP:Number(r.gap),FRIC_COEF:Number(r.friction),XCOSINE:r.cosines?.[0]??unset,YCOSINE:r.cosines?.[1]??unset,ZCOSINE:r.cosines?.[2]??unset};
       return Object.entries(expected).some(([k,v])=>!same(actualSlots[j]?.[k],v));
     }))hold.push(b.branchName+' node '+n.nodeNumber+': serialized native restraint owner/slot mismatch');
   }

   if(/<(?:BEND|SIF|REDUCER)\b/.test(native))hold.push('Unexpected native fitting/helper emitted without authority');
   const rigidExpected=model.branches.flatMap(b=>b.nodes.slice(1).filter(rigidType).map(n=>Number(n.weight)*9.80665));
   const rigidActual=[...native.matchAll(/<RIGID\b[^>]*\bWEIGHT="([^"]+)"/g)].map(m=>m[1]);
   if(rigidExpected.length!==rigidActual.length||rigidExpected.some((v,i)=>!same(rigidActual[i],v)))hold.push('Native rigid mass postimage mismatch');
   if(supportCount!==summary.restraints)hold.push('Output support count mismatch: '+supportCount+' vs '+summary.restraints);
   if(!hold.length){inputXmlText=source.finalInputXmlText;inputDiagnostics={...source.diagnostics.summary,supportSlots:supportCount,restraintNodeCount:model.branches.reduce((a,b)=>a+b.nodes.filter(n=>n.restraints?.length).length,0),expectedMembers:expected};}
 }
 return {scopedProfile,bendProposals,xmlText,psiXmlText,inputXmlText,summary,inputDiagnostics,hold:unique(hold),uxmlHold:unique(uxmlHold),warnings,shortPlan:plan,applied,sourceContradictions,
  detections:{...topology,reducers:detectCustomInputReducers(model)},canvasModel:buildBuilderCanvasModel(model),
  source:'XML_Compare_Utilities @ 01a6ce57a36b97d1c7be60628d7eebf5b931c268',authority:'REVIEW_ONLY'};
}
