import {engineeringUnitProfile,engineeringFieldRecords} from './engineering-fields.mjs';
// Native-profile intake/physical graph, no mutation. Independent fixed-field
// counts follow the owner-confirmed native V11/V14 CII CONTROL layout.
export const FAMILIES=['BEND','RIGID','EXPJT','RESTRANT','DISPLMNT','FORCMNT','UNIFORM','WIND','OFFSETS','ALLOWBLS','SIF&TEES','NODENAME','REDUCERS','FLANGES','EQUIPMNT'];
const COUNTS=[6,7,8,9,10,11,12,13,14,15,16,3,4,5,18];
const WIDTH11=[3,1,1,24,20,20,6,1,1,26,10,1,1,12,6];
const EPS=1e-8, MAX=60000;
const num=s=>Number(s.replace(/[dD]/g,'E'));
export async function shaText(t){const b=new TextEncoder().encode(t);return [...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('')}
export function parseSections(t){
 if(typeof t!=='string'||!t.length||t.length>128*1024*1024)throw Error('Empty or oversized native CII text');
 const lines=t.split(/\r?\n/),sections=new Map(),headers=new Map();let current=null;
 for(let i=0;i<lines.length;i++){const l=lines[i],h=l.match(/^\s*#\$\s+(\S+)\s*$/);if(h){current=h[1].toUpperCase();if(sections.has(current))throw Error('Duplicate section '+current);sections.set(current,[]);headers.set(current,i)}else if(current&&(l.trim()||FAMILIES.includes(current)||current==='ELEMENTS'||current==='MISCEL_1'))sections.get(current).push(l)}
 return {lines,sections,headers,eol:t.includes('\r\n')?'\r\n':'\n',trailing:t.endsWith('\n')};
}
function fixed(row,n,int=false){
 if(typeof row!=='string'||row.length<2+13*n||row.slice(0,2).trim()||row.slice(2+13*n).trim())throw Error('Native fixed row has wrong width');
 return Array.from({length:n},(_,i)=>{const s=row.slice(2+13*i,15+13*i).trim();if(!s||int&&!/^\d+$/.test(s))throw Error('Missing/nonlexical fixed field');const v=num(s);if(!Number.isFinite(v)||int&&!Number.isSafeInteger(v))throw Error('Invalid fixed field');return v});
}
function tokens(s){return (s.match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?/g)||[]).map(num)}
const plus=(a,b,s=1)=>a.map((x,i)=>x+s*b[i]),dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const issue=(code,detail,section='ELEMENTS',severity='HOLD')=>({code,detail,section,severity});
export function inspectNativeProfile(t,{frameTol=.1}={}){
 const problems=[];let p;
 try{p=parseSections(t)}catch(e){return {ok:false,geometryOk:false,profile:null,problems:[issue('PARSE',e.message)]}}
 const sec=p.sections;let profile,counts,elements=[],owners=[],frames=[],nodes=[],seeds=[],units=[],engineeringUnits=null,miscState=null;
 try{
  const v=tokens(sec.get('VERSION')?.[0]??'');if(v[0]!==5||![11,14].includes(v[1]))throw Error('Only explicit native V11/V14 admitted');profile='V'+v[1];
  const c=sec.get('CONTROL');if(!c||c.length!==4)throw Error('CONTROL requires four rows');
  counts=[...fixed(c[0],6,true),...fixed(c[1],6,true),...fixed(c[2],6,true),...fixed(c[3],1,true)];
  if(!counts[0]||counts[0]>MAX)throw Error('Element limit');
  const width=[...WIDTH11];if(profile==='V14'){width[9]=28;width[10]=14;width[12]=2}
  for(let k=0;k<15;k++){const actual=sec.get(FAMILIES[k])?.length??0,expected=counts[COUNTS[k]]*width[k];if(actual!==expected)problems.push(issue('AUX_COUNT',FAMILIES[k]+' rows '+actual+' vs '+expected,FAMILIES[k]));}
  units=sec.get('UNITS')??[];const nativeMm=units.some(l=>/\bSI\s*\(mm\)/i.test(l)||l.trim().toUpperCase()==='METRIC')&&units.some(l=>/^mm\.$/i.test(l.trim()));
  engineeringUnits=engineeringUnitProfile(units);
  if(!nativeMm||!engineeringUnits.length.verified||!engineeringUnits.diameter.verified||!engineeringUnits.wall.verified)problems.push(issue('UNIT_PROFILE','Only explicitly metric mm geometry admitted','UNITS'));
  const rows=sec.get('ELEMENTS')??[],names=sec.get('NODENAME')??[];
  if(rows.length!==15*counts[0])throw Error('ELEMENTS rows do not match CONTROL');
  let lastOD=null,lastWT=null;const engCarry={},carry={},propertyIndices={diameter:5,wall_thickness:6,insulation_thickness:7,corrosion_allowance:8,temperature1:9,temperature2:10,temperature3:11,pressure1:18};
  const materials=(sec.get('MISCEL_1')||[]).slice(0,Math.ceil(counts[0]/6)).flatMap(tokens);
  for(let i=0;i<counts[0];i++){
   const base=i*15,a=fixed(rows[base],6),b=fixed(rows[base+1],6),from=a[0],to=a[1];
   if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<1||to<1)throw Error('Invalid physical node at row '+(i+1));
   let pa,pb;try{pa=[...fixed(rows[base+12],6,true),...fixed(rows[base+13],6,true),...fixed(rows[base+14],3,true)]}catch{}try{pb=[...fixed(rows[base+9],6,true),...fixed(rows[base+10],6,true),...fixed(rows[base+11],3,true)]}catch{}
   if(!!pa===!!pb)throw Error('Ambiguous IEL lexemes row '+(i+1));const ptr=pa??pb;
   const od=a[5]>0?a[5]:Math.abs(a[5]+1.0101)<.0001?lastOD:null,wt=b[0]>0?b[0]:Math.abs(b[0]+1.0101)<.0001?lastWT:null;if(od!=null)lastOD=od;if(wt!=null)lastWT=wt;
   const raw=Array.from({length:9},(_,k)=>fixed(rows[base+k],k===8?5:6)).flat();
   for(const [k,j] of Object.entries(propertyIndices))if(Math.abs(raw[j]+1.0101)>.0001)carry[k]=raw[j];
   const name=ptr[11]?names[ptr[11]-1]??'':'';
   const meta=rows.slice(base+(pa?9:12),base+(pa?12:15)),lineLength=Number((meta[1]??'').slice(7,12).trim()),lineName=Number.isSafeInteger(lineLength)&&lineLength>0?(meta[1]??'').slice(13,13+lineLength).trim():'';
   const engineeringProperties=engineeringFieldRecords(raw,engCarry,engineeringUnits,materials[i]??null,lineName);
   const e={index:i,lineName,engineeringProperties,from:String(from),to:String(to),delta:a.slice(2,5),od,wall:wt,rawOd:a[5],rawWt:b[0],rawFields:raw,resolvedProperties:{...carry,materialId:materials[i]??null},pointers:ptr,fromName:name.slice(2,28).trim(),toName:name.slice(28,53).trim(),witness:'ELEMENTS#'+(i+1),metadata:meta};
   elements.push(e);
   for(let j=0;j<15;j++){const q=ptr[j];if(q){if(q>counts[COUNTS[j]])problems.push(issue('DANGLING_IEL','Row '+(i+1)+' '+FAMILIES[j]+' #'+q+' > '+counts[COUNTS[j]],FAMILIES[j]));else owners.push({family:FAMILIES[j],pointer:q,element:i,from:e.from,to:e.to,rawRows:(sec.get(FAMILIES[j])??[]).slice((q-1)*width[j],q*width[j])})}}
  }
  for(const o of owners)if(o.family==='REDUCERS'){const r=tokens(o.rawRows[0]??'');if(r.length===5&&r[0]>0&&r[1]>0)elements[o.element].reducerOutlet={od:r[0],wall:r[1],alpha:r[2],raw:r};}
  miscState={rows:sec.get('MISCEL_1')??[],materialCount:counts[0],nozzleCount:counts[1],hangerCount:counts[2]};
  const owned=new Set(owners.map(o=>o.family+'|'+o.pointer));
  for(let j=0;j<15;j++)for(let k=1;k<=counts[COUNTS[j]];k++)if(!owned.has(FAMILIES[j]+'|'+k))problems.push(issue('UNOWNED_AUX',FAMILIES[j]+' #'+k+' no IEL owner',FAMILIES[j]));
  const cr=sec.get('COORDS')??[];
  if(cr.length){const declared=tokens(cr[0]);if(declared.length!==1||declared[0]!==cr.length-1)throw Error('COORDS count mismatch');const seen=new Set();for(const l of cr.slice(1)){const q=tokens(l);if(q.length!==4||!q.every(Number.isFinite)||!Number.isSafeInteger(q[0])||q[0]<1||seen.has(q[0]))throw Error('COORDS invalid/duplicate node');seen.add(q[0]);seeds.push({node:String(q[0]),xyz:q.slice(1)})}}
 }catch(e){problems.push(issue('NATIVE_STRUCTURE',e.message,'CONTROL'));return {ok:false,geometryOk:false,profile,counts,problems,elements,owners,nodes,frames,seeds}}
 const structural=problems.length===0;const adj=new Map(),names=new Map(),bySeed=new Map(seeds.map(x=>[x.node,x.xyz]));
 const add=(n,o)=>{if(!adj.has(n))adj.set(n,[]);adj.get(n).push(o)};
 for(const e of elements){add(e.from,{to:e.to,sign:1,edge:e});add(e.to,{to:e.from,sign:-1,edge:e});for(const [n,v]of [[e.from,e.fromName],[e.to,e.toName]])if(v){if(!names.has(n))names.set(n,new Set());names.get(n).add(v)}}
 for(const s of seeds)if(!adj.has(s.node))problems.push(issue('SEED_NOT_PHYSICAL','Seed '+s.node+' not an endpoint','COORDS'));
 const visited=new Set(),cycleWitnesses=[],seedWitnesses=[];const cycleSeen=new Set();let maxCycle=0,maxSeed=0;
 for(const first of adj.keys()){
  if(visited.has(first))continue;const component=frames.length,queue=[first],local=new Map([[first,[0,0,0]]]);visited.add(first);
  for(let k=0;k<queue.length;k++){const n=queue[k];for(const a of adj.get(n)){const q=plus(local.get(n),a.edge.delta,a.sign);if(!local.has(a.to)){local.set(a.to,q);visited.add(a.to);queue.push(a.to)}else {const residual=dist(q,local.get(a.to));maxCycle=Math.max(maxCycle,residual);if(residual>frameTol&&!cycleSeen.has(a.edge.index)){cycleSeen.add(a.edge.index);cycleWitnesses.push({kind:'CYCLE_RESIDUAL',id:'CYCLE:'+a.edge.index,element:a.edge.index,nodes:[n,a.to],component,residualMm:residual,expectedXYZ:q,existingXYZ:local.get(a.to),detail:'Signed edge closure mismatch; inspect physical source before repair',severity:'HOLD'})}}}}
  const seedNodes=queue.filter(n=>bySeed.has(n)),s0=seedNodes[0],shift=s0?plus(bySeed.get(s0),local.get(s0),-1):[0,0,0];let err=0;
  for(const n of seedNodes){const reconstructed=plus(local.get(n),shift),residual=dist(bySeed.get(n),reconstructed);err=Math.max(err,residual);if(residual>frameTol)seedWitnesses.push({kind:'SEED_RESIDUAL',id:'SEED:'+n,node:n,component,residualMm:residual,expectedXYZ:bySeed.get(n),existingXYZ:reconstructed,detail:'Coordinate seed mismatch; inspect original coordinate against reconstructed network',severity:'HOLD'})}maxSeed=Math.max(maxSeed,err);
  frames.push({component,nodeCount:queue.length,nodes:queue,coordinateFrame:s0?'ORIGINAL_CII_COORDS_SEED':'RELATIVE_NO_ORIGINAL_CII_SEED',witnesses:seedNodes,seedResidualMm:err});
  for(const n of queue){const i=adj.get(n),q=plus(local.get(n),shift);nodes.push({id:n,xyz:q,component,coordinateFrame:frames.at(-1).coordinateFrame,degree:i.length,incident:i.map(x=>x.edge.index),od:i[0].edge.od,wall:i[0].edge.wall,nodeName:[...(names.get(n)||[])][0]??'',nameConflicts:[...(names.get(n)||[])].slice(1)})}
 }
 if(maxCycle>frameTol)problems.push(...cycleWitnesses);
 if(maxSeed>frameTol)problems.push(...seedWitnesses);
 const geometryOk=structural&&!problems.some(i=>i.severity==='HOLD');
 return {ok:structural,geometryOk,profile,counts,izup:counts[17],problems,elements,owners,nodes,frames,seeds,units,engineeringUnits,miscState,maxCycleMm:maxCycle,maxSeedMm:maxSeed,relativeComponents:frames.filter(f=>f.coordinateFrame.startsWith('RELATIVE')).length};
}
// Explicit internal compatibility view only. Frozen WASM Diff v0.5.1 has
// an observed wrong native CONTROL reducer/flange/equipment indexing. Preserve
// native original bytes in session, never export this internal projection.
export function legacyDiffView(text,native){
 if(!native?.ok||!native.geometryOk)throw Error('Native original must pass structural and geometric checks before comparison adapter');
 const p=parseSections(text),i=p.headers.get('CONTROL')+1,c=native.counts;
 if(i<1)throw Error('CONTROL missing');
 const row=v=>'  '+v.map(x=>String(x).padStart(13,' ')).join('');
 // original row 3 slot 6 is IZUP; legacy expects reducer count there.
 // original row 4 single is EQUIPMNT; legacy expects flange,equipment.
 p.lines[i+2]=row([...c.slice(12,17),c[4]]);p.lines[i+3]=row([c[5],c[18]]);
 const view=p.lines.join(p.eol);
 return {text:view,changed:view!==text,originalControl:c,legacyControl:[...c.slice(0,17),c[4],c[5],c[18]],nativeOrientation:c[17],reason:'INTERNAL DIFF CONTROL INDEX ADAPTER — NOT NATIVE CII / NEVER EXPORT'};
}
export function methodCGraph(native,member,sha256){
 if(!native.geometryOk)throw Error('Invalid source geometry for manual overlay');
 const nodes=native.nodes.map(n=>({...n,member,sha256})),nodeIndex=new Map(nodes.map(n=>[n.id,n])),adjacency=new Map();
 for(const n of nodes)adjacency.set(n.id,[]);
 const edges=native.elements.map(e=>({...e,pointer:e.pointers[11]}));
 for(const e of edges){adjacency.get(e.from).push({to:e.to,sign:1,edge:e});adjacency.get(e.to).push({to:e.from,sign:-1,edge:e})}
 return {member,sha256,nodes,edges,components:native.frames.map(f=>f.nodes),coordinateFrames:native.frames,nameConflicts:nodes.filter(n=>n.nameConflicts.length),adjacency,nodeIndex};
}
