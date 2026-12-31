// Independent UXML compare/transfer model. Never invoke CII writers or alter loaded originals.
import {parseStrictXml,xmlAttribute} from '../../core/strict-xml.mjs';
import {declaredId,uniqueCanonicalObject,pointWitness} from './identity.mjs';
import {supportLawAdmission} from './engineering.mjs';
import {fitProperRigidAnchors} from '../../vendor/method-c/cii-workspace-method-c-rigid-fit.js';
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
export const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof text==='string'?enc.encode(text):text)),b=>b.toString(16).padStart(2,'0')).join('');
const known=new Set(['Components','Anchors','Ports','Segments','Supports','Pipelines']);
const metadataNames=new Set(['Header','Units','Adapter']),inventoryNames=new Set(['Sources','Mappings',...known,'TopologyHints','RayEvidence','LossContract','Diagnostics']),reserved=new Set([...metadataNames,...inventoryNames]);
const localName=n=>n.name.split(':').at(-1),canonicalName=(n,name)=>n.name===name&&n.uri==='';
const xmlWhitespace=text=>/^[ \t\r\n]*$/.test(text);
const canonicalData=n=>n.uri===''&&Object.keys(n.attributes).length===1&&Object.hasOwn(n.attributes,'data')&&!n.children.length&&xmlWhitespace(n.text);
const escapePointer=s=>s.replaceAll('~','~0').replaceAll('/','~1');
const unsafe=new Set(['__proto__','constructor','prototype']);
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const typeOf=v=>v===null?'null':Array.isArray(v)?'array':typeof v;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function jsonFields(raw){
 // Lexical scanner: reject duplicate names, unrepresentable values and prototype aliases.
 // Keep exact number tokens and scalar offsets, so numbers never imply exact equality by rounding.
 let i=0;const fields=new Map();const ws=()=>{while(/[ \t\r\n]/.test(raw[i]??'X'))i++};
 const str=()=>{const m=raw.slice(i).match(/^"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/);if(!m)throw Error('Invalid JSON string');i+=m[0].length;return JSON.parse(m[0])};
 function visit(path,depth){
  if(depth>80)throw Error('JSON nesting limit');ws();const start=i,c=raw[i];let value;
  if(c==='{'){i++;value=Object.create(null);ws();if(raw[i]!=='}')while(true){ws();const k=str();if(unsafe.has(k)||Object.hasOwn(value,k))throw Error('Duplicate or unsafe JSON key '+k);ws();if(raw[i++]!==':')throw Error('Invalid JSON member');value[k]=visit(path+'/'+escapePointer(k),depth+1);ws();if(raw[i]!==',')break;i++;}if(raw[i++]!=='}')throw Error('Invalid JSON object');}
  else if(c==='['){i++;value=[];ws();if(raw[i]!==']')while(true){value.push(visit(path+'/'+value.length,depth+1));ws();if(raw[i]!==',')break;i++;}if(raw[i++]!==']')throw Error('Invalid JSON array');}
  else if(c==='"')value=str();
  else {const m=raw.slice(i).match(/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/);if(!m)throw Error('Invalid JSON value');i+=m[0].length;value=JSON.parse(m[0]);if(typeof value==='number'&&(!Number.isFinite(value)||(value===0&&/[1-9]/.test(m[0].split(/[eE]/)[0]))))throw Error('Unrepresentable JSON number');}
  if(path&&(!value||typeof value!=='object'))fields.set(path,{value,type:typeOf(value),lexeme:raw.slice(start,i),start,end:i,layer:layer(path),arrayPath:/\/\d+(?:\/|$)/.test(path)});
  return value;
 }
 const value=visit('',0);ws();if(i!==raw.length)throw Error('Trailing JSON');if(!value||Array.isArray(value)||typeof value!=='object')throw Error('UXML item must be JSON object');// Provide stable semantic aliases for uniquely keyed arrays; retain ordinal paths
 // as raw evidence only. Unknown/duplicate keys aren't silently guessed.
 const walk=(v,path)=>{if(Array.isArray(v)){
  const keys=v.map(x=>x&&typeof x==='object'&&!Array.isArray(x)?(typeof x.id==='string'?'id='+x.id:typeof x.key==='string'?'key='+x.key:typeof x.kind==='string'&&typeof x.direction==='string'?'kind='+x.kind+';direction='+x.direction:typeof x.type==='string'&&typeof x.direction==='string'?'type='+x.type+';direction='+x.direction:null):null);
  if(keys.every(Boolean)&&new Set(keys).size===keys.length){const prefix=path+'/';for(const [k,f] of [...fields])if(k.startsWith(prefix)){const rest=k.slice(prefix.length),idx=rest.indexOf('/'),j=Number(rest.slice(0,idx));if(idx>0&&Number.isInteger(j)&&keys[j]&&String(j)===rest.slice(0,idx))fields.set(prefix+'@'+escapePointer(keys[j])+rest.slice(idx),{...f,semanticKey:true,arrayPath:false});}}
  for(let j=0;j<v.length;j++)walk(v[j],path+'/'+j);
 }else if(v&&typeof v==='object')for(const [k,z] of Object.entries(v))walk(z,path+'/'+escapePointer(k));};
 walk(value,'');return {value,fields};
}
function layer(path){return /^\/rawAttributes(?:\/|$)/.test(path)?'raw':/^\/normalized(?:\/|$)/.test(path)?'normalized':/^\/derived(?:\/|$)/.test(path)?'derived':'object'}
function validateXmlEnvelope(text){
 const root=parseStrictXml(text);
 if(root.name!=='UXML')throw Error('Expected UXML root; use Converters for native XML');
 return root;
}
export async function discover(bytes,name='model.uxml'){
 if(typeof bytes==='string')bytes=enc.encode(bytes);
 if(bytes.byteLength>128*1024*1024)throw Error('UXML input exceeds 128 MiB');
 const text=dec.decode(bytes),root=validateXmlEnvelope(text);
 const objects=new Map(),types=new Map(),warnings=[],classificationWarnings=[],sections=new Set(),authorityMetadata={header:null,units:null,adapter:null};
 // The canonical root schema is part of authority, not merely successful
 // XML parsing. Namespace declarations are not data attributes; foreign or
 // unknown root data, mixed (including non-XML-whitespace) root text, and
 // unsupported profile cannot claim authored engineering custody.
 const rootData=Object.keys(root.attributes).filter(k=>k!=='xmlns'&&!k.startsWith('xmlns:'));
 const canonicalRoot=root.uri===''&&xmlWhitespace(root.text)&&rootData.length===2&&rootData.every(k=>k==='schemaVersion'||k==='profile')&&root.attributes.schemaVersion==='uxml-topology-v1'&&root.attributes.profile==='UXML-TOPOLOGY-FULL';
 let authorityValid=canonicalRoot;
 if(!canonicalRoot)warnings.push('Noncanonical root envelope or root metadata; review only');
 for(const name of metadataNames){const matches=root.children.filter(n=>localName(n)===name),n=matches[0];
  if(matches.length!==1||!canonicalName(n,name)||!canonicalData(n)||!new RegExp('^<'+name+'\\s+data=\"[^\"]*\"\\s*\\/>$').test(text.slice(n.start,n.end))){authorityValid=false;continue;}
  authorityMetadata[name.toLowerCase()]=jsonFields(n.attributes.data).value;
 }
 let serial=0;const native=root.attributes.schemaVersion==='uxml-topology-v1';
 function add(node,path,collection,parsed,canonical){
  const value=parsed.value;
  const declared=[value.type,value.normalizedType,value.normalized?.type].filter(v=>v!==null&&v!==undefined&&v!=='');
  const classificationConflict=collection==='Components'&&(typeof value.type!=='string'||!value.type.trim()||declared.some(v=>typeof v!=='string'||v!==value.type));
  const semantic=collection==='Components'?(classificationConflict?'CLASSIFICATION_CONFLICT':String(value.type)):node.name==='Item'?collection:node.name;
  if(classificationConflict)classificationWarnings.push('Component '+String(value.id??'unknown')+' has missing or conflicting declared/normalized classification; review only');
  const typeKey=JSON.stringify([path,semantic]);const key='o'+(++serial),id=String(value.id??value.NodeNumber??value.nodeNumber??value.ID??value['@id']??key);
  const p=value.point??value.position;const xyz=p&&[p.x,p.y,p.z].every(x=>typeof x==='number'&&Number.isFinite(x))?[p.x,p.y,p.z]:null;
  const obj={key,id,canonicalId:declaredId(value),typeKey,collection,semantic,classificationConflict,fields:parsed.fields,value,xyz,canonical,start:node.start,end:node.end,json:node.attributes.data};
  objects.set(key,obj);if(!types.has(typeKey))types.set(typeKey,{key:typeKey,path,semantic,collection,count:0,objects:[],fields:new Map()});
  const t=types.get(typeKey);t.count++;t.objects.push(key);
  for(const [p,f] of obj.fields){const entry=t.fields.get(p)??{path:p,layer:f.layer,types:new Set(),count:0,arrayPath:f.arrayPath,semanticKey:f.semanticKey===true};entry.types.add(f.type);entry.count++;t.fields.set(p,entry)}
 }
 function generic(node,path,collection){
  const value=Object.create(null);for(const [k,v] of Object.entries(node.attributes)){if(k!=='data')value['@'+k]=v;}
  const childCounts=new Map();for(const c of node.children)childCounts.set(c.name,(childCounts.get(c.name)??0)+1);
  for(const c of node.children)if(!c.children.length&&childCounts.get(c.name)===1)value[c.name]=c.text;
  if(!xmlWhitespace(node.text))value['#text']=node.text;
  if(Object.keys(value).length)add(node,path,collection,jsonFields(JSON.stringify(value)),false);
  for(const c of node.children)if(c.children.length||Object.keys(c.attributes).length||childCounts.get(c.name)>1)visit(c,path+'/'+c.name,collection,false);
 }
 function visit(node,path,collection,canonical){
  if(Object.hasOwn(node.attributes,'data')){
   const parsed=jsonFields(node.attributes.data);
   if(node.children.length||!xmlWhitespace(node.text))throw Error('Ambiguous JSON object mixed markup at '+path);
   add(node,path,collection,parsed,canonical&&node.uri===''&&node.name==='Item'&&Object.keys(node.attributes).length===1&&/^<Item\s+data="[^"]*"\s*\/>$/.test(text.slice(node.start,node.end)));
  }else generic(node,path,collection);
 }
 for(const section of root.children){
  const local=localName(section);
  if(sections.has(local)){warnings.push('Repeated section '+local+'; review only');authorityValid=false;}
  sections.add(local);
  if(reserved.has(local)&&!canonicalName(section,local)){warnings.push('Foreign namespace cannot confer '+local+' authority; review only');authorityValid=false;}
  if(inventoryNames.has(local)&&(!canonicalName(section,local)||Object.keys(section.attributes).length||!xmlWhitespace(section.text)||section.children.some(n=>!canonicalName(n,'Item')||!canonicalData(n)))){warnings.push('Noncanonical inventory '+local+'; review only');authorityValid=false;}
  if(native&&known.has(section.name)&&!section.children.every(c=>c.name==='Item'))warnings.push('Noncanonical collection '+section.name+'; review only');
  if(section.children.length&&section.children.every(n=>Object.hasOwn(n.attributes,'data'))){for(const n of section.children)visit(n,'/UXML/'+section.name+'/'+n.name,section.name,native&&section.uri===''&&known.has(section.name));}
  else visit(section,'/UXML/'+section.name,section.name,false);
 }
 const nativeSource=rootData.some(k=>/(?:source|native|custody|cii|provenance|origin|record|pointer)/i.test(k.split(':').at(-1)))||root.children.some(n=>['Sources','Mappings','LossContract','Diagnostics','TopologyHints','RayEvidence'].includes(localName(n))&&(n.children.length||Object.keys(n.attributes).length>0||!xmlWhitespace(n.text)));
 const unit=authorityValid?authorityMetadata.units?.coordinates??null:null;
 // Export scope intentionally limited to authored, canonical metadata; unknown fields retained byte-wise.
 const canonicalModel=native&&authorityValid&&!warnings.length&&root.children.filter(n=>n.name==='Sources').length===1&&root.children.filter(n=>n.name==='Mappings').length===1&&root.children.every(n=>['Header','Units','Adapter','Sources','Mappings','Pipelines','Components','Anchors','Ports','Segments','Supports','TopologyHints','RayEvidence','LossContract','Diagnostics'].includes(n.name));
 // Resolve geometry only from unique declared anchors; centroid is display/candidate evidence, never physical identity.
 const anchorIds=new Map(),duplicateAnchors=new Set();
 for(const o of objects.values())if(o.collection==='Anchors'&&o.canonicalId!==null&&o.xyz){if(anchorIds.has(o.id))duplicateAnchors.add(o.id);else anchorIds.set(o.id,o.xyz)}
 for(const id of duplicateAnchors)anchorIds.delete(id);
 for(const o of objects.values())if(!o.xyz&&o.collection==='Components'&&Array.isArray(o.value.anchorIds)&&o.value.anchorIds.length){
  const pts=o.value.anchorIds.map(id=>anchorIds.get(id));if(pts.every(Boolean))o.xyz=[0,1,2].map(i=>pts.reduce((s,p)=>s+p[i],0)/pts.length);
 }
 const seenObjectIds=new Set(),duplicateObjectIds=new Set();for(const o of objects.values()){if(o.canonicalId===null)continue;const k=JSON.stringify([o.collection,o.canonicalId]);if(seenObjectIds.has(k))duplicateObjectIds.add(k);else seenObjectIds.add(k)}
 const priorTransfer=[...objects.values()].some(o=>o.collection==='Header'&&Object.hasOwn(o.value,'uxmlTransferReview'));
 const pristine=canonicalModel&&!nativeSource&&!priorTransfer;warnings.push(...classificationWarnings);
 for(const o of objects.values())if(o.collection==='Anchors'&&(Object.hasOwn(o.value,'point')||Object.hasOwn(o.value,'position'))&&!pointWitness(o))warnings.push('Anchor '+o.id+' has conflicting or malformed point/position declarations; spatial authority held');
 for(const o of objects.values())if(o.canonical&&o.canonicalId===null)warnings.push('Missing explicit canonical ID for '+o.collection+' record '+o.key+'; review only');
 if(duplicateAnchors.size)warnings.push(duplicateAnchors.size+' duplicate anchor identities; geometry review only');
 if(!canonicalModel)warnings.push('Noncanonical UXML: compare and transfer preview only');else if(nativeSource)warnings.push('Source-backed UXML: descriptive names only; native history is immutable and regeneration held');
 if(unit!=='MM')warnings.push('No explicit MM coordinate authority; spatial registration held');
 return {name,text,sha:await sha(bytes),native,pristine,canonicalModel,authorityValid,authorityMetadata,nativeSource,priorTransfer,duplicateObjectIds,unit,objects,types,warnings};
}
export function typeRule(a,b,source,target,cardinality='1:1'){
 if(!a.types.has(source)||!b.types.has(target))throw Error('Unknown collection');if(!['1:1','1:N REVIEW','N:1 REVIEW'].includes(cardinality))throw Error('Unsupported mapping cardinality');
 return {source,target,id:JSON.stringify([source,target]),cardinality,authority:'EXPLICIT_SCHEMA_REVIEW'};
}
export function objectPair(a,b,rule,source,target,prior=[]){
 const x=a.objects.get(source),y=b.objects.get(target);
 if(x?.typeKey!==rule.source||y?.typeKey!==rule.target)throw Error('Object does not belong to mapped collection');
 if(prior.some(p=>p.source===source||p.target===target))throw Error('One-to-one object conflict; remove the existing pair first');
 return {source,target,rule:rule.id,authority:'USER_REVIEWED_PAIR'};
}
export function fieldRule(a,b,rule,source,target){
 const x=a.types.get(rule.source)?.fields.get(source),y=b.types.get(rule.target)?.fields.get(target);
 if(!x||!y)throw Error('Unknown field');
 return {source,target,rule:rule.id,id:JSON.stringify([rule.id,source,target]),authority:'EXPLICIT_FIELD_REVIEW'};
}
export function register(a,b,pairs,tolerance=1){
 if(!a.authorityValid||!b.authorityValid||a.unit!=='MM'||b.unit!=='MM'||!Number.isFinite(tolerance)||tolerance<=0||pairs.length<3||pairs.length>32)return {accepted:false,reason:'Require 3–32 noncollinear reviewed MM anchor pairs'};
 const p=pairs.map(p=>{const x=a.objects.get(p.source),y=b.objects.get(p.target);return {source:{xyz:x?.collection==='Anchors'&&uniqueCanonicalObject(a,x)&&pointWitness(x)?x.xyz:null},target:{xyz:y?.collection==='Anchors'&&uniqueCanonicalObject(b,y)&&pointWitness(y)?y.xyz:null}}});
 if(p.some(x=>!x.source.xyz||!x.target.xyz)||new Set(pairs.map(p=>p.source)).size!==pairs.length||new Set(pairs.map(p=>p.target)).size!==pairs.length)return {accepted:false,reason:'Ambiguous anchor pairs'};
 const f=fitProperRigidAnchors(p);if(!f)return {accepted:false,reason:'Noncollinear anchor basis required'};
 const transform=xyz=>f.rotation.map((r,i)=>r.reduce((s,n,j)=>s+n*xyz[j],f.translation[i]));
 const residuals=p.map(x=>distance(transform(x.source.xyz),x.target.xyz));return {accepted:residuals.every(r=>r<=tolerance),rotation:f.rotation,translation:f.translation,residuals,tolerance,authority:'NUMERIC_REVIEW_ONLY'};
}
export function candidates(a,b,rule,registration,tol){
 if(!registration?.accepted||!Number.isFinite(tol)||tol<=0)throw Error('Valid registration and positive tolerance required');
 const bucket=new Map(),k=p=>p.map(x=>Math.floor(x/tol)).join(',');
 for(const key of b.types.get(rule.target).objects){const o=b.objects.get(key);if(!o.xyz)continue;const id=k(o.xyz);if(!bucket.has(id))bucket.set(id,[]);bucket.get(id).push(o)}
 const result=[];let budget=1000000;
 for(const key of a.types.get(rule.source).objects){const o=a.objects.get(key);if(!o.xyz)continue;const xyz=registration.rotation.map((r,i)=>r.reduce((s,n,j)=>s+n*o.xyz[j],registration.translation[i])),base=xyz.map(x=>Math.floor(x/tol));const hits=[];
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let h=-1;h<=1;h++)for(const z of bucket.get([base[0]+i,base[1]+j,base[2]+h].join(','))??[]){if(--budget<0)throw Error('Candidate density limit; reduce tolerance');if(o.value.role&&z.value.role&&o.value.role!==z.value.role)continue;const d=distance(xyz,z.xyz);if(d<=tol)hits.push({target:z.key,distance:d});}
  hits.sort((x,y)=>x.distance-y.distance);result.push({source:key,hits,status:hits.length===1?'CANDIDATE_REVIEW':hits.length?'AMBIGUOUS':'UNMAPPED'});
 }
 const counts=new Map();for(const r of result)if(r.hits.length===1)counts.set(r.hits[0].target,(counts.get(r.hits[0].target)??0)+1);
 for(const r of result)if(r.hits.length===1&&counts.get(r.hits[0].target)>1)r.status='AMBIGUOUS_TARGET_REUSE';
 return result;
}
function compareScalar(x,y){if(!x||!y)return false;if(x.type!==y.type)return false;return x.type==='number'?x.lexeme===y.lexeme:equal(x.value,y.value);}
export function preview(a,b,rules,pairs,fields,direction='A→B'){
 if(!['A→B','B→A'].includes(direction))throw Error('Invalid transfer direction');
 const reverse=direction==='B→A',rows=[],targets=new Set(),ruleById=new Map(rules.map(r=>[r.id,r])),fieldsByRule=new Map(),seenA=new Set(),seenB=new Set();
 for(const f of fields){if(!fieldsByRule.has(f.rule))fieldsByRule.set(f.rule,[]);fieldsByRule.get(f.rule).push(f)}
 for(const p of pairs){
  const rule=ruleById.get(p.rule);if(!rule)throw Error('Stale pair rule');
  if(seenA.has(p.source)||seenB.has(p.target))throw Error('Duplicate object mapping');seenA.add(p.source);seenB.add(p.target);
  objectPair(a,b,rule,p.source,p.target);
  const x=(reverse?b:a).objects.get(reverse?p.target:p.source),y=(reverse?a:b).objects.get(reverse?p.source:p.target);
  for(const f of fieldsByRule.get(rule.id)??[]){
   fieldRule(a,b,rule,f.source,f.target);
   const fp=reverse?f.target:f.source,tp=reverse?f.source:f.target,s=x.fields.get(fp),t=y.fields.get(tp),key=JSON.stringify([y.key,tp]);
   if(targets.has(key))throw Error('Duplicate target field; resolve mapping conflict');targets.add(key);
   // No generic engineering writer. Only exact same canonical component descriptive name in source-independent UXML.
   const write=!!(s&&t&&s.type==='string'&&t.type==='string'&&fp==='/name'&&tp==='/name'&&x.collection==='Components'&&y.collection==='Components'&&x.semantic===y.semantic&&!x.classificationConflict&&!y.classificationConflict&&uniqueCanonicalObject(reverse?b:a,x)&&uniqueCanonicalObject(reverse?a:b,y)&&(reverse?b:a).canonicalModel&&(reverse?a:b).canonicalModel&&!(reverse?a:b).priorTransfer&&!(reverse?b:a).duplicateObjectIds.has(JSON.stringify([x.collection,x.id]))&&!(reverse?a:b).duplicateObjectIds.has(JSON.stringify([y.collection,y.id])));
   const law=fp.startsWith('/restraint/')?supportLawAdmission(reverse?b:a,reverse?a:b,x,y,fp,tp,s,t):null;
   const status=x.classificationConflict||y.classificationConflict?'CLASSIFICATION_CONFLICT_REVIEW':rule.cardinality!=='1:1'?'CARDINALITY_REVIEW_ONLY':!s||!t?'MISSING_FIELD':s.arrayPath||t.arrayPath?'ORDINAL_ARRAY_REVIEW_ONLY':compareScalar(s,t)?'EQUAL':write?'METADATA_COPY_REVIEW':law?.ok?'SUPPORT_LAW_COPY_REVIEW':'REVIEW_ONLY';
   rows.push({id:key,source:x.key,target:y.key,sourceId:x.id,targetId:y.id,sourcePath:fp,targetPath:tp,before:t?.value,proposed:s?.value,beforeToken:t?.lexeme,proposedToken:s?.lexeme,sourceLayer:s?.layer,targetLayer:t?.layer,sourceType:s?.type,targetType:t?.type,status,reason:law?.reason??null});
  }
 }
 return {schema:'CIIWorkSpace.UxmlMapping/1',aSha:a.sha,bSha:b.sha,direction,rows,authority:'UXML_REVIEW_ONLY'};
}
export async function exportCopy(a,b,rules,pairs,fields,direction,selected){
 // Rebuild from immutable user bytes and current mapping, never accept postimage/row values from caller.
 const aa=await discover(a.text,a.name),bb=await discover(b.text,b.name);
 if(aa.sha!==a.sha||bb.sha!==b.sha)throw Error('Input revision changed');
 const ledger=preview(aa,bb,rules,pairs,fields,direction),target=direction==='A→B'?bb:aa;
 const selection=new Set(selected),rows=ledger.rows.filter(r=>selection.has(r.id));
 if(new Set(selected).size!==selected.length||rows.length!==selected.length||rows.some(r=>!['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW','EQUAL'].includes(r.status)))throw Error('Selection contains held or stale field');
 const edits=new Map();for(const r of rows.filter(r=>['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW'].includes(r.status))){
  const o=target.objects.get(r.target),f=o.fields.get(r.targetPath);
  if(!edits.has(o.key))edits.set(o.key,{o,edits:[]});edits.get(o.key).edits.push({start:f.start,end:f.end,text:r.status==='SUPPORT_LAW_COPY_REVIEW'?r.proposedToken:JSON.stringify(r.proposed).replaceAll('&','\\u0026')});
 }
 const patches=[];let marker=null;for(const {o,edits:es} of edits.values()){
  let raw=o.json;for(const e of es.sort((a,b)=>b.start-a.start))raw=raw.slice(0,e.start)+e.text+raw.slice(e.end);
  const attr=xmlAttribute(raw);
  patches.push({start:o.start,end:o.end,before:target.text.slice(o.start,o.end),after:'<Item data="'+attr+'"/>'});
 }
 if(patches.length&&(target.nativeSource||rows.some(r=>r.status==='SUPPORT_LAW_COPY_REVIEW'))){
  const header=target.authorityValid&&[...target.objects.values()].find(o=>o.collection==='Header'&&o.json);
  if(!header||!/^<Header\s+data="[^"]*"\s*\/>$/.test(target.text.slice(header.start,header.end)))throw Error('Source-backed header cannot retain review marker safely');
  // Do not replace existing origin markers: append a dedicated transfer receipt, hold all regeneration.
  if(Object.hasOwn(header.value,'uxmlTransferReview'))throw Error('Existing transfer review revision; recover original or compare afresh');
  marker={kind:'UXML_TRANSFER_REVIEW/1',originalUxmlSha256:target.sha,authority:'ORIGINAL_RECOVERY_ONLY'};
  const raw=header.json.trimEnd(),updated=raw.slice(0,-1)+(Object.keys(header.value).length?',':'')+'"uxmlTransferReview":'+JSON.stringify(marker)+'}'+header.json.slice(raw.length);
  const attr=xmlAttribute(updated);
  patches.push({start:header.start,end:header.end,before:target.text.slice(header.start,header.end),after:'<Header data="'+attr+'"/>'});
 }
 let text=target.text;for(const p of patches.sort((a,b)=>b.start-a.start))text=text.slice(0,p.start)+p.after+text.slice(p.end);
 const post=await discover(text,target.name),modified=new Set(rows.filter(r=>['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW'].includes(r.status)).map(r=>r.target)),changes=new Map(rows.filter(r=>['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW'].includes(r.status)).map(r=>[JSON.stringify([r.target,r.targetPath]),r]));
 if(post.objects.size!==target.objects.size)throw Error('Postimage object inventory mismatch');
 for(const [key,old] of target.objects){const n=post.objects.get(key);if(!n||n.typeKey!==old.typeKey||n.fields.size!==old.fields.size+(marker&&old.collection==='Header'?3:0))throw Error('Postimage schema drift');if(marker&&old.collection==='Header'&&!equal(n.value.uxmlTransferReview,marker))throw Error('Review marker lost');
  for(const [path,f] of old.fields){const q=n.fields.get(path),r=changes.get(JSON.stringify([key,path]));if(!q||(r?(q.type==='number'?q.lexeme!==r.proposedToken:q.value!==r.proposed):q.lexeme!==f.lexeme))throw Error('Unexpected postimage field change');}
 }
 return {text,original:target.text,receipt:{...ledger,rows,postSha:post.sha,originalSha:target.sha,modifiedObjects:modified.size,reviewMarker:marker,engineeringAuthority:'NOT_EVALUATED'}};
}

export function schemaTemplate(a,b,rules,fields){
 return {schema:'CIIWorkSpace.UxmlSchemaTemplate/1',sourceTypes:[...a.types.keys()],targetTypes:[...b.types.keys()],rules:rules.map(r=>({source:r.source,target:r.target,cardinality:r.cardinality})),fields:fields.map(f=>({rule:f.rule,source:f.source,target:f.target})),authority:'SUGGESTIONS_ONLY'};
}
export function importSchemaTemplate(a,b,template){
 if(template?.schema!=='CIIWorkSpace.UxmlSchemaTemplate/1'||!Array.isArray(template.rules)||!Array.isArray(template.fields))throw Error('Invalid schema template');
 const rules=[],fields=[],warnings=[];
 for(const t of template.rules){try{const r=typeRule(a,b,t.source,t.target,t.cardinality??'1:1');if(rules.some(x=>x.id===r.id||(x.source===r.source&&!(x.cardinality==='1:N REVIEW'&&r.cardinality==='1:N REVIEW'))||(x.target===r.target&&!(x.cardinality==='N:1 REVIEW'&&r.cardinality==='N:1 REVIEW'))))throw Error('Type conflict');rules.push(r)}catch(e){warnings.push(e.message)}}
 for(const f of template.fields){try{const r=rules.find(x=>x.id===f.rule);if(!r)throw Error('Missing type rule');const z=fieldRule(a,b,r,f.source,f.target);if(fields.some(x=>x.rule===z.rule&&(x.source===z.source||x.target===z.target)))throw Error('Field conflict');fields.push(z)}catch(e){warnings.push(e.message)}}
 return {rules,fields,warnings,authority:'SUGGESTIONS_ONLY'};
}
