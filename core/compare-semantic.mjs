import {compareEngineeringField,NATIVE_FIELD_BASIS,FIELD_INDEX} from './engineering-fields.mjs';
import {hangerInventory} from './hanger-inventory.mjs';
// Semantic attachment and selected engineering field review, pointer-number
// independent. Unsupported blocks remain raw observations, not guessed laws.
const nums=s=>(s.match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?/g)||[]).map(x=>Number(x.replace(/[dD]/g,'E')));
const equal=(a,b,t=1e-4)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<=t:JSON.stringify(a)===JSON.stringify(b);
const fields=['diameter','wall_thickness','insulation_thickness','corrosion_allowance','temperature1','temperature2','temperature3','pressure1','materialId'];
function records(model){
 const rs=new Map(),add=(n,r)=>{if(!rs.has(n))rs.set(n,[]);rs.get(n).push(r)};
 const seen=new Set();
 for(const o of model.owners){let key=o.family+'|'+o.pointer;if(seen.has(key)&&o.family!=='NODENAME')continue;seen.add(key);
  const q=o.rawRows;
  if(o.family==='RESTRANT'){
   for(let i=0;i<q.length;i+=4){const v=q.slice(i,i+4).flatMap(nums),n=String(Math.round(v[0]||0));if(Number(n)>0)add(n,{family:o.family,pointer:o.pointer,slot:i/4+1,role:'PRIMARY',values:v.slice(1,5),cnode:v[5]>0?String(Math.round(v[5])):null,extra:v.slice(6),sourceElement:o.element});}
  }else if(o.family==='SIF&TEES'){
   const w=q.length/2;for(let i=0;i<2;i++){const v=q.slice(i*w,(i+1)*w).flatMap(nums),n=String(Math.round(v[0]||0));if(Number(n)>0)add(n,{family:o.family,pointer:o.pointer,slot:i+1,role:'PRIMARY',values:v.slice(1),sourceElement:o.element});}
  }else if(o.family==='NODENAME'){
   const s=q[0]??'';for(const [n,v,role] of [[o.from,s.slice(2,28).trim(),'FROM'],[o.to,s.slice(28,53).trim(),'TO']])if(v)add(n,{family:o.family,pointer:o.pointer,role,values:[v],sourceElement:o.element});
  }else if(['DISPLMNT','FORCMNT','FLANGES','EQUIPMNT'].includes(o.family)){
   if(o.family==='FLANGES'&&model.profile==='V14')continue;
   const starts=['DISPLMNT','FORCMNT'].includes(o.family)?[0,Math.floor(q.length/2)]:[0];for(let i=0;i<starts.length;i++){const v=q.slice(starts[i],starts[i+1]??q.length).flatMap(nums),n=String(Math.round(v[0]||0));if(Number(n)>0)add(n,{family:o.family,pointer:o.pointer,slot:i+1,role:'PRIMARY',values:v.slice(1),rawOnly:true,sourceElement:o.element})}
  }
 }
 // Duplicate exact node-name aliases are presentation/owner witnesses, not
 // multiple independent semantic name changes. Preserve every raw pointer
 // and slot in the record but compare the physically attached unique name.
 for(const [node,list]of rs){const grouped=new Map(),out=[];for(const r of list){if(r.family!=='NODENAME'){out.push(r);continue}const k=String(r.values[0]),w={pointer:r.pointer,role:r.role,sourceElement:r.sourceElement};if(grouped.has(k)){grouped.get(k).aliasWitnesses.push(w);continue}const record={...r,aliasWitnesses:[w]};grouped.set(k,record);out.push(record)}rs.set(node,out)}
 const inventory=hangerInventory(model);for(const r of inventory.records){const {node,slot,cnode,...rest}=r;add(node,{family:'HANGER',pointer:null,slot,role:'PRIMARY',values:[rest],cnode:cnode??null,rawOnly:true,sourceElement:null});}
 return rs;
}
function rawOwnersByElement(m){const r=new Map();for(const o of m.owners){if(!['RIGID','BEND','REDUCERS','EXPJT','OFFSETS','UNIFORM','WIND','ALLOWBLS'].includes(o.family))continue;if(!r.has(o.element))r.set(o.element,[]);r.get(o.element).push({family:o.family,values:o.rawRows.flatMap(nums),pointer:o.pointer})}return r}
export function compareSemantic(a,b,geometry,{manualPairs=null,rotationIdentity=true}={}){
 const pairs=manualPairs??geometry.pairs,af=records(a),bf=records(b),map=new Map(pairs.map(x=>[String(x.nodeA),String(x.nodeB)])),changes=[],unassessed=[],dialectReconciliations=[],aliasReconciliations=[];
 if(geometry.unassessed?.length)unassessed.push(...geometry.unassessed);const mappedB=new Set(map.values());for(const [node,records] of af)if(!map.has(node))unassessed.push({kind:'UNMAPPED_ATTACHMENT_A',node,records});for(const [node,records] of bf)if(!mappedB.has(node))unassessed.push({kind:'UNMAPPED_ATTACHMENT_B',node,records});
 for(const [side,m]of [['A',a],['B',b]])if(m.profile==='V14')for(const o of m.owners.filter(x=>x.family==='FLANGES'))unassessed.push({kind:'V14_FLANGE_NODE_LAYOUT_UNQUALIFIED',side,elementA:side==='A'?o.element:null,elementB:side==='B'?o.element:null,record:o,detail:'Preserved original V14 flange owner; node-field interpretation not qualified.'});
 if(a.profile!==b.profile)unassessed.push({kind:'CROSS_DIALECT_RAW_AUX',detail:'Common scalar fields comparable; version-specific auxiliary payloads are raw review only.'});
 const ha=hangerInventory(a),hb=hangerInventory(b);if(ha.declared||hb.declared||ha.authority==='UNASSESSED'||hb.authority==='UNASSESSED')unassessed.push({kind:'HANGER_LAW_UNASSESSED',source:{authority:ha.authority,declared:ha.declared,reason:ha.reason},target:{authority:hb.authority,declared:hb.declared,reason:hb.reason},detail:'Native raw hanger inventory only; selected spring and load case engineering law not qualified.'});
 if(ha.header&&hb.header&&!equal(ha.header.map(nums),hb.header.map(nums)))changes.push({kind:'MISCEL_HANGER_DEFAULTS',a:ha.header,b:hb.header,status:'MODIFIED',authority:'RAW_REVIEW'});
 if(ha.execution&&hb.execution&&!equal(ha.execution.map(nums),hb.execution.map(nums)))changes.push({kind:'MISCEL_EXECUTION_OPTIONS',a:ha.execution,b:hb.execution,status:'MODIFIED',authority:'RAW_REVIEW'});
 if(ha.rawNozzles&&hb.rawNozzles&&!equal(ha.rawNozzles.map(nums),hb.rawNozzles.map(nums)))changes.push({kind:'MISCEL_NOZZLE_DATA',a:ha.rawNozzles,b:hb.rawNozzles,status:'MODIFIED',authority:'RAW_REVIEW'});
 function unsupportedSif(r,side){if(a.profile===b.profile||r.family!=='SIF&TEES')return false;const v=r.values,profile=side==='A'?a.profile:b.profile;return v.length!==(profile==='V14'?41:29)||v.slice(17,21).some(x=>x!==0)||v.slice(25).some(x=>x!==0)}
 function canonical(r,side){const profile=side==='A'?a.profile:b.profile,values=r.values.slice();if(a.profile!==b.profile&&r.family==='RESTRANT'){const sentinels=profile==='V11'?[[1.75127e12,'NATIVE_DEFAULT_STIFFNESS'],[9.41952e19,'NATIVE_RIGID_STIFFNESS']]:[[1.75120e12,'NATIVE_DEFAULT_STIFFNESS'],[9.419142e19,'NATIVE_RIGID_STIFFNESS']];for(const [value,label]of sentinels)if(values[1]===value)values[1]=label;}if(a.profile!==b.profile&&r.family==='SIF&TEES'&&profile==='V14'&&!unsupportedSif(r,side)){[values[13],values[14]]=[values[14],values[13]];values.length=29}return values}
 function sig(r,side){let c=r.cnode??null;if(side==='A'&&c)c=map.get(c)??'UNMAPPED:'+c;return JSON.stringify([r.family,r.role==='FROM'||r.role==='TO'?'NAME':r.role,canonical(r,side),c,r.extra??[]])}
 const changed=(x,y,family,v,u)=>changes.push({kind:'NODE_ATTACHMENT',nodeA:x,nodeB:y,family,status:v&&u?'MODIFIED':v?'REMOVED':'ADDED',a:v??null,b:u??null,authority:!rotationIdentity||v?.rawOnly||u?.rawOnly||a.profile!==b.profile?'RAW_REVIEW':'SEMANTIC_REVIEW'});
 for(const p of pairs){
  const x=String(p.nodeA),y=String(p.nodeB),aa=af.get(x)||[],bb=bf.get(y)||[];
  for(const family of new Set([...aa,...bb].map(z=>z.family))){
   const l=aa.filter(z=>z.family===family),r=bb.filter(z=>z.family===family),used=new Set(),remaining=[];
   // Unknown reference or unsupported cross-dialect field: never label an arbitrary
   // other attachment as a modification/addition/deletion.
   const unknownA=l.filter(v=>v.cnode&&!map.has(v.cnode)),unknownB=r.filter(v=>v.cnode&&!mappedB.has(v.cnode));
   if(unknownA.length||unknownB.length){for(const q of unknownA)unassessed.push({kind:'UNMAPPED_CNODE_A',nodeA:x,nodeB:y,record:q});for(const q of unknownB)unassessed.push({kind:'UNMAPPED_CNODE_B',nodeA:x,nodeB:y,record:q});unassessed.push({kind:'ATTACHMENT_REFERENCE_SCOPE_UNASSESSED',nodeA:x,nodeB:y,family,a:l,b:r,detail:'Unmapped companion node; no inferred attachment change.'});continue;}
   if(l.some(v=>unsupportedSif(v,'A'))||r.some(v=>unsupportedSif(v,'B'))){unassessed.push({kind:'SIF_VERSION_FIELDS_UNASSESSED',nodeA:x,nodeB:y,family,a:l,b:r,detail:'Nonzero version-only SIF fields retained; common-field equality does not establish complete equivalence.'});continue;}
   for(const v of l){const k=r.findIndex((w,i)=>!used.has(i)&&sig(v,'A')===sig(w,'B'));if(k<0){remaining.push(v);continue}used.add(k);if(family==='NODENAME'&&v.aliasWitnesses?.length!==r[k].aliasWitnesses?.length)aliasReconciliations.push({kind:'EXACT_PHYSICAL_NAME_ALIAS_MULTIPLICITY',nodeA:x,nodeB:y,name:v.values[0],sourceWitnesses:v.aliasWitnesses,targetWitnesses:r[k].aliasWitnesses,authority:'RAW_REVIEW'});if(a.profile!==b.profile&&!equal(v.values,r[k].values))dialectReconciliations.push({kind:'DOCUMENTED_DIALECT_REPRESENTATION',nodeA:x,nodeB:y,family,a:v.values,b:r[k].values,basis:'Pinned V11/V14 converter exact sentinel or qualified SIF position mapping'});}
   const other=r.filter((_,i)=>!used.has(i));if(remaining.length===1&&other.length===1){changed(x,y,family,remaining[0],other[0]);}
   else if(remaining.length&&other.length){unassessed.push({kind:'AMBIGUOUS_ATTACHMENT_CORRESPONDENCE',nodeA:x,nodeB:y,family,a:remaining,b:other,detail:'Multiple unmatched same-family records; no arbitrary pairing.'});}
   else{for(const v of remaining)changed(x,y,family,v,null);for(const u of other)changed(x,y,family,null,u);}
  }
 }
 for(const i of geometry.intervals??[])if(i.status==='CONFIRMED_ENDPOINT_MEMBER_REVIEW'&&Math.abs(i.signedLengthDeltaMm)>1e-4)changes.push({kind:'CONFIRMED_MEMBER_LENGTH',elementA:i.elementA,elementB:i.covers[0].elementB,field:'developed_centerline_length_mm',a:i.lengthMm,b:i.lengthBmm,delta:i.signedLengthDeltaMm,status:'MODIFIED',authority:'USER_MAPPING_REVIEW_ONLY'});
 const ea=new Map(a.elements.map(e=>[e.index,e])),eb=new Map(b.elements.map(e=>[e.index,e])),ra=rawOwnersByElement(a),rb=rawOwnersByElement(b);
 const matchedA=new Set(),matchedB=new Set(),coveredIntervals=(geometry.intervals??[]).filter(i=>i.covers?.length&&i.status!=='AMBIGUOUS_OVERLAP'&&i.status!=='PARTIAL_COVERAGE');
 const reverseCoverage=new Map((geometry.targetCoverage??[]).map(q=>[q.elementB,q]));
 for(const i of coveredIntervals){if(i.covers.every(c=>reverseCoverage.get(c.elementB)?.status!=='AMBIGUOUS_TARGET_OVERLAP'))matchedA.add(i.elementA);for(const c of i.covers)if(!reverseCoverage.has(c.elementB)||reverseCoverage.get(c.elementB).status==='FULL_TARGET_COVERAGE')matchedB.add(c.elementB);}
 for(const [side,elements,matched,owners]of [['A',a.elements,matchedA,ra],['B',b.elements,matchedB,rb]])for(const e of elements)if(!matched.has(e.index))unassessed.push({kind:'MEMBER_CORRESPONDENCE_UNASSESSED',side,elementA:side==='A'?e.index:null,elementB:side==='B'?e.index:null,from:e.from,to:e.to,records:owners.get(e.index)??[],detail:'No complete unambiguous carrier correspondence; no inferred change.'});
 for(const i of geometry.intervals??[]){
  if(!i.covers?.length||i.status==='AMBIGUOUS_OVERLAP')continue;
  const e=ea.get(i.elementA);if(!e)continue;
  for(const c of i.covers){const f=eb.get(c.elementB);if(!f||reverseCoverage.get(c.elementB)?.status==='AMBIGUOUS_TARGET_OVERLAP')continue;
 if(i.status==='PARTIAL_COVERAGE'||reverseCoverage.has(c.elementB)&&reverseCoverage.get(c.elementB).status!=='FULL_TARGET_COVERAGE'){
  unassessed.push({kind:'PARTIAL_OVERLAP_RAW_REVIEW',elementA:e.index,elementB:f.index,a:e.engineeringProperties??e.resolvedProperties,b:f.engineeringProperties??f.resolvedProperties,sourceCoverage:{coveredMm:i.coveredMm,lengthMm:i.lengthMm,fromMm:c.fromMm,toMm:c.toMm},targetCoverage:reverseCoverage.get(c.elementB)??null,authority:'RAW_REVIEW',detail:'Partial reciprocal coverage; no whole-member semantic modification.'});continue;}
 if(e.engineeringProperties&&f.engineeringProperties){for(const field of Object.keys(e.engineeringProperties)){const x=e.engineeringProperties[field],y=f.engineeringProperties[field],v=compareEngineeringField(x,y);if(!v)continue;if(!v.assessed){if(v.changed||['UNIT_UNASSESSED','NATIVE_ZERO_UNSET','UNSET_UNRESOLVED'].includes(x.status)||['UNIT_UNASSESSED','NATIVE_ZERO_UNSET','UNSET_UNRESOLVED'].includes(y.status))unassessed.push({kind:'ELEMENT_PROPERTY_UNASSESSED',elementA:e.index,elementB:f.index,field,a:x,b:y,availabilityChanged:v.availabilityChanged??false,detail:'Missing/unset or unresolved units; no assessed engineering comparison.'});continue}if(v.changed)changes.push({kind:'ELEMENT_PROPERTY',elementA:e.index,elementB:f.index,field,a:x.value,b:y.value,rawA:x.raw,rawB:y.raw,statusA:x.status,statusB:y.status,unit:x.unit,delta:typeof x.value==='number'&&typeof y.value==='number'?y.value-x.value:null,status:'MODIFIED',authority:'SEMANTIC_REVIEW',basis:NATIVE_FIELD_BASIS})}
 const known=new Set(Object.values(FIELD_INDEX)),opaque=[];for(let j=5;j<Math.min(e.rawFields.length,f.rawFields.length);j++)if(!known.has(j)&&!equal(e.rawFields[j],f.rawFields[j]))opaque.push({nativeIndex:j+1,a:e.rawFields[j],b:f.rawFields[j]});if(opaque.length)changes.push({kind:'ELEMENT_UNMAPPED_FIELDS',elementA:e.index,elementB:f.index,fields:opaque,status:'MODIFIED',authority:'RAW_REVIEW',detail:'Native field indices only; no unverified engineering labels'});const metadataA=(e.metadata??[]).map(x=>x.trimEnd()),metadataB=(f.metadata??[]).map(x=>x.trimEnd());if(!equal(metadataA,metadataB)&&e.lineName===f.lineName)changes.push({kind:'ELEMENT_OPAQUE_METADATA',elementA:e.index,elementB:f.index,a:metadataA,b:metadataB,status:'MODIFIED',authority:'RAW_REVIEW'})
 }else for(const field of fields){const x=e.resolvedProperties[field]??null,y=f.resolvedProperties[field]??null;if(!equal(x,y))changes.push({kind:'ELEMENT_PROPERTY',elementA:e.index,elementB:f.index,field,a:x,b:y,delta:typeof x==='number'&&typeof y==='number'?y-x:null,status:'MODIFIED',authority:'SEMANTIC_REVIEW'})}
   if(i.covers.length===1&&i.status!=='SEGMENTATION_ONLY'&&i.status!=='PARTIAL_COVERAGE'&&(!reverseCoverage.has(c.elementB)||reverseCoverage.get(c.elementB).status==='FULL_TARGET_COVERAGE')){
    const x=ra.get(e.index)??[],y=rb.get(f.index)??[];for(const fam of new Set([...x,...y].map(x=>x.family))){const aa=x.find(z=>z.family===fam),bb=y.find(z=>z.family===fam);if(a.profile!==b.profile&&fam==='REDUCERS'&&aa&&bb){const small=a.profile==='V11'?aa:bb,large=a.profile==='V14'?aa:bb;if(large.values.length===10&&large.values.slice(5).every(v=>v===0)&&equal(small.values,large.values.slice(0,5))){dialectReconciliations.push({kind:'DOCUMENTED_DIALECT_REPRESENTATION',elementA:e.index,elementB:f.index,family:fam,basis:'Pinned converter zero-only reducer extension',a:aa.values,b:bb.values});continue}}if(fam==='BEND'&&aa&&bb){const av=aa.values.slice(),bv=bb.values.slice(),missing=[];for(const j of [3,5,7]){if(av[j]>0){const mapped=map.get(String(Math.round(av[j])));if(mapped)av[j]=Number(mapped);else if(av[j]!==bv[j])missing.push({index:j+1,source:av[j],target:bv[j]})}}if(missing.length){unassessed.push({kind:'BEND_AUX_NODE_MAPPING_UNASSESSED',elementA:e.index,elementB:f.index,refs:missing,detail:'Intermediate native bend identities require explicit station correspondence'});for(const j of [3,5,7]){av[j]=null;bv[j]=null}}if(equal(av,bv))continue}
 if(!equal(aa?.values??null,bb?.values??null)){const names=fam==='RIGID'?['weight','rawType']:fam==='REDUCERS'?['outletOD','outletWT','alpha']:fam==='BEND'?['radius','typeCode','angle1','intermediateNode1','angle2','intermediateNode2','angle3','intermediateNode3','miterCount','fittingThickness','kFactor']:[];const decoded=names.map((name,i)=>({field:name,a:aa?.values[i]??null,b:bb?.values[i]??null})).filter(x=>!equal(x.a,x.b));changes.push({kind:'COMPONENT_AUX',elementA:e.index,elementB:f.index,family:fam,a:aa??null,b:bb??null,decoded,status:aa&&bb?'MODIFIED':aa?'REMOVED':'ADDED',authority:'RAW_REVIEW'})}}
   }
  }
 }
 if(!rotationIdentity)unassessed.push({kind:'ROTATED_DIRECTIONAL_LAWS',detail:'Directional loads/restraints need explicit vector transform before engineering equivalence.'});
 return {changes,unassessed,dialectReconciliations,aliasReconciliations,coverage:{nodePairs:pairs.length,attachmentNodesA:af.size,attachmentNodesB:bf.size},authority:'READ_ONLY_REVIEW',limitations:'Known native OD/WT/insulation/corrosion, nine P/T values, two densities, material ID/line label; opaque EL fields by index; primary attachments and raw hanger inventory. Full load-case combinations, hanger law and actual fitting mechanics not qualified.'};
}
