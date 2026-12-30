/* Native Workbench adaptation of pinned XCU engines; original sources vendored under vendor/.
 * The wrapper cross-checks physical custody and refuses unqualified pointer layouts. */
import {inspectNativeProfile} from '../../core/native-profile.mjs';
import {parseCii} from './vendor/ui/physical.js';
import {planNormal} from './vendor/normal/plan.js';
import {validatePostimage,sha256} from './vendor/ui/writer.js';
import {planNodalTransfer,validateNodalTransfer,parseNodalCsv} from './vendor/ui/nodal-transfer.js';
import {safeNonConflictIds} from './vendor/ui/nonconflict-review.js';
import {resolveImportedCsv} from './vendor/ui/csv-resolver.js';
export {sha256,parseNodalCsv,safeNonConflictIds};
const bad=msg=>{throw Error(msg)};
const td=new TextDecoder('latin1');
const maxBytes=128*1024*1024;
export function inspectNameSource(bytes){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>maxBytes)bad('TARGET_BYTES_OUTSIDE_LIMIT');
 const parsed=parseCii(bytes),native=inspectNativeProfile(td.decode(bytes));
 if(!native.ok||native.profile!=='V'+parsed.version||native.elements.length!==parsed.elements.length||
  native.counts[0]!==parsed.elements.length||native.counts[3]!==parsed.nonam)bad('NATIVE_STRUCTURE_OR_CARDINALITY_UNQUALIFIED');
 if(parsed.elements.some((e,i)=>e.index!==native.elements[i].index||String(e.from)!==native.elements[i].from||
  String(e.to)!==native.elements[i].to||e.pointer!==native.elements[i].pointers[11]))
  bad('NATIVE_NAME_POINTER_LAYOUT_UNQUALIFIED');
 return parsed;
}
export async function loadNameSource(bytes,name='TARGET0.CII'){
 const copy=new Uint8Array(bytes),parsed=inspectNameSource(copy);
 return {name,bytes:copy,hash:await sha256(copy),parsed};
}
const identity=(p,nodal)=>p.elements.map(e=>({index:e.index,from:e.from,to:e.to,branch:e.branch,...(!nodal?{pointer:e.pointer}:{})}));
const stringify=JSON.stringify;
function namedNodes(parsed){
 const ids=new Map(parsed.elements.map(e=>[e.witness,e])),names=new Map();
 for(const f of parsed.fields){let name=f.before.trim();if(!name)continue;
  for(const w of f.owners){const e=ids.get(w);if(!e)bad('NATIVE_NAME_OWNER_UNQUALIFIED');
   if(!names.has(name))names.set(name,new Set());
   names.get(name).add(String(f.fieldIdentity.endsWith('FROM')?e.from:e.to));
  }
 }
 return names;
}
function postGuard(before,bytes,nodal){
 const after=inspectNameSource(bytes);
 if(after.version!==before.version||stringify(identity(before,nodal))!==stringify(identity(after,nodal)))
   bad('NATIVE_TOPOLOGY_OR_BRANCH_CHANGED');
 const old=namedNodes(before);
 for(const [n,ns] of namedNodes(after))if(ns.size>1&&[...ns].some(v=>!old.get(n)?.has(v)))bad('NEW_DUPLICATE_NAME_ACROSS_PHYSICAL_NODES');
 return after;
}
function checkRules(rules){
 if(!Array.isArray(rules)||rules.length>5000)bad('RULE_COUNT_LIMIT');
 const ids=new Set();
 for(const r of rules){if(!r.id||ids.has(r.id))bad('RULE_ID_DUPLICATE_OR_MISSING');ids.add(r.id);
  if(String(r.find??'').length>256||String(r.replace??'').length>256)bad('RULE_LENGTH_LIMIT');
 }
 return rules.filter(r=>r.find||r.replace).map(r=>({...r}));
}
export async function generateNormal(target,rules){
 const normalized=checkRules(rules);
 if(await sha256(target.bytes)!==target.hash)bad('TARGET0_HASH_STALE');
 inspectNameSource(target.bytes);
 return planNormal({tab:'NORMAL',targetBytes:target.bytes,originalTargetSha256:target.hash,rules:normalized});
}
export async function validateNormal(target,rules,plan,approvedIds){
 const expected=await generateNormal(target,rules);
 if(stringify(expected)!==stringify(plan))bad('NORMAL_PLAN_STALE_OR_TAMPERED');
 const out=await validatePostimage({original:target.bytes,originalHash:target.hash,plan:expected,approvedIds,tab:'NORMAL'});
 postGuard(inspectNameSource(target.bytes),out.bytes,false);
 return out;
}
export async function normalApprovalSet(target,rules,plan,requireAll=false){
 const current=await generateNormal(target,rules);
 if(stringify(current)!==stringify(plan))bad('NORMAL_PLAN_STALE_OR_TAMPERED');
 const accepted=safeNonConflictIds(inspectNameSource(target.bytes),current);
 if(requireAll&&(!accepted.length||accepted.length!==current.claims.length))
  bad('APPROVE_ALL_REQUIRES_COMPLETE_NONCONFLICTING_LOGICAL_NODES');
 return accepted;
}
export async function generateNodal(target,rows){
 if(!Array.isArray(rows)||rows.length>5000)bad('NODAL_ROW_COUNT_LIMIT');
 if(await sha256(target.bytes)!==target.hash)bad('TARGET0_HASH_STALE');
 return planNodalTransfer(inspectNameSource(target.bytes),rows);
}
export async function validateNodal(target,rows,plan,approvedIds){
 const expected=await generateNodal(target,rows);
 if(stringify(expected)!==stringify(plan))bad('NODAL_PLAN_STALE_OR_TAMPERED');
 const out=await validateNodalTransfer({targetBytes:target.bytes,originalHash:target.hash,plan:expected,approvedIds});
 postGuard(inspectNameSource(target.bytes),out.bytes,true);
 return out;
}
export async function cleanupCsv(target,source,rules,options={}){
 const normalized=checkRules(rules);
 if(await sha256(target.bytes)!==target.hash)bad('TARGET0_HASH_STALE');
 if(source&&await sha256(source.bytes)!==source.hash)bad('SOURCE_HASH_STALE');
 return resolveImportedCsv(normalized,inspectNameSource(target.bytes),source?inspectNameSource(source.bytes):null,{...options,targetBytes:target.bytes},target.hash);
}
let serial=0;
export const newRule=()=>({id:'name-rule-'+(++serial),find:'',replace:'',mode:'LITERAL',flags:'g',field:'NODENAME.BOTH',scope:'DOCUMENT',from:'',to:'',branch:'',block:'NODENAME'});
export const newNodalRow=()=>({id:'node-row-'+(++serial),findInfo:'',findNode:'',replaceName:''});
export function parseNormalCsv(text){
 const rows=[];let row=[],value='',quote=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(c==='"'){if(quote&&text[i+1]==='"'){value+='"';i++;}else quote=!quote;}
  else if(c===','&&!quote){row.push(value);value='';}
  else if((c==='\r'||c==='\n')&&!quote){row.push(value);if(row.some(s=>s.trim()))rows.push(row);row=[];value='';if(c==='\r'&&text[i+1]==='\n')i++;}
  else value+=c;
 }
 if(quote)bad('CSV_UNTERMINATED_QUOTE');
 row.push(value);if(row.some(s=>s.trim()))rows.push(row);
 const h=(rows.shift()||[]).map(x=>x.replace(/^\ufeff/,'').trim().toLowerCase());
 const locate=keys=>{const a=h.flatMap((v,i)=>keys.includes(v)?[i]:[]);if(a.length>1)bad('CSV_DUPLICATE_HEADER');return a[0]??-1;};
 const find=locate(['find','findtext']),replace=locate(['replace','replacetext']),branch=locate(['branch']);
 if(find<0||replace<0)bad('CSV_FIND_REPLACE_HEADERS_REQUIRED');
 return rows.map(v=>{if(v.length!==h.length)bad('CSV_ROW_COLUMN_COUNT_MISMATCH');
  const b=branch>=0?v[branch].trim():'', get=(k,f)=>{const i=locate([k]);return i>=0?(v[i]||f):f};
  return {...newRule(),find:v[find],replace:v[replace],branch:b,scope:get('scope',b?'BRANCH':'DOCUMENT').trim().toUpperCase(),
   from:get('from',''),to:get('to',''),field:get('field','NODENAME.BOTH'),mode:get('mode','LITERAL').trim().toUpperCase(),flags:get('flags','g')};
 });
}
export function parseTsv(text,mode){
 const rows=String(text).replace(/\r\n?/g,'\n').trimEnd().split('\n').map(s=>s.split('\t')).filter(r=>r.some(x=>x.trim()));
 if(rows.length>5000)bad('PASTE_ROW_LIMIT');
 if(mode==='normal') return rows.map(r=>{if(r.length!==2)bad('PASTE_TWO_COLUMNS_FIND_REPLACE_REQUIRED');return {find:r[0],replace:r[1]};});
 return rows.map(r=>{if(r.length===2)return {findNode:r[0],replaceName:r[1]};if(r.length===3)return {findInfo:r[0],findNode:r[1],replaceName:r[2]};bad('PASTE_NODE_REPLACE_OR_FIND_NODE_REPLACE');});
}
