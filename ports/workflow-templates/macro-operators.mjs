// Composable report-only operations. Never call a native writer; all fields retain source witnesses.
import {AUTHORITY,exactKeys,identifier,stableJson,makeArtifact,jsonCopy,hashBytes} from '../../core/workflow/contracts.mjs';
import {operatorRegistry,validateTemplate,executeWorkflow} from '../../core/workflow/runner.mjs';
import {reportOperator} from './foundation.mjs';
import {readReportUxml} from './report-uxml.mjs';
import {dimension,baseUnit,typedDecimal} from './typed-report.mjs';
import {multiJoinCandidates,inspectJoinPair} from '../uxml-review/dynamic-connectors.mjs';
import {fitProperRigidAnchors} from '../../vendor/method-c/cii-workspace-method-c-rigid-fit.js';

const TABLE='macro.table',schema='CIIWorkSpace.MacroTable/1',V='1.0.0';
const text=(v,max=1000)=>typeof v==='string'&&v.length<=max;
const check=(condition,message)=>{if(!condition)throw Error(message)};
const ids=(a,min=1,max=64)=>{check(Array.isArray(a)&&a.length>=min&&a.length<=max&&new Set(a).size===a.length,'Invalid field list');a.forEach(v=>identifier(v));};
const list=(a,min,max)=>check(Array.isArray(a)&&a.length>=min&&a.length<=max,'Invalid item list');
const keys=(p,a)=>exactKeys(p,a,'macro operator parameters');
const unique=a=>[...new Set(a)];
const refs=a=>[...new Map(a.filter(Boolean).map(x=>[stableJson(x),x])).values()];
const allRefs=r=>refs(Object.values(r.cells).flatMap(c=>c.refs));
const present=(value,witness=[])=>({state:'PRESENT',value,refs:refs(witness)});
const unknown=(reason,witness=[])=>({state:'UNKNOWN',value:null,reason,refs:refs(witness)});
const absent=(reason='SIDE_NOT_JOINED')=>({state:'ABSENT',value:null,reason,refs:[]});
const c=(r,k)=>r?.cells[k]??absent('FIELD_UNAVAILABLE');
const val=(r,k)=>c(r,k).state==='PRESENT'?c(r,k).value:null;
const field=(id,kind='text',unit)=>({id,kind,...(unit?{unit}:{})});
const table=(fields,rows,diagnostics=[],extra={})=>({schema,authority:AUTHORITY,fields,rows,diagnostics,...extra});
const status=t=>t.diagnostics.length||t.rows.some(r=>r.review?.length)?'REVIEW':'PASS';
const output=t=>({status:status(t),data:t,diagnostics:t.diagnostics.slice(0,100)});
const fieldsOf=t=>new Map(t.fields.map(f=>[f.id,f]));
const getField=(t,id,kind)=>{const f=fieldsOf(t).get(id);check(f&&(!kind||f.kind===kind),'Unknown or incompatible field '+id);return f};
const checkOut=(t,fs)=>{const names=[...t.fields,...fs].map(f=>f.id);ids(names,1,192);};
const withReview=(r,...reasons)=>unique([...(r.review??[]),...reasons.filter(Boolean)]);
const row=(id,cells,review=[],lineage=[])=>({id,cells,review:unique(review),lineage:unique(lineage)});
const mergeDiag=(...ts)=>ts.flatMap(t=>t.diagnostics).slice(0,10000);
const requireTable=t=>check(t.schema===schema&&t.authority===AUTHORITY&&Array.isArray(t.rows)&&Array.isArray(t.fields),'Invalid macro table');
const units={mm:[1n,0],m:[1n,3],in:[254n,-1],ft:[3048n,-1],N:[1n,0],kN:[1n,3],Nm:[1n,0],kNm:[1n,3],unitless:[1n,0]};
function decimal(s){if(!typedDecimal(s))return null;const m=s.trim().replace(/^([+-]?)\./,(_,a)=>a+'0.').replace(/\.(?=[eE]|$)/,'.0').match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);return {n:BigInt((m[1]==='-'?'-':'')+m[2]+(m[3]??'')),p:Number(m[4]??0)-(m[3]?.length??0)};}
function scaled(a,p){return a.n*10n**BigInt(a.p-p);}
function difference(a,b){const p=Math.min(a.p,b.p);return {n:scaled(a,p)-scaled(b,p),p};}
function sum(a,b){const p=Math.min(a.p,b.p);return {n:scaled(a,p)+scaled(b,p),p};}
function lex(a){if(!a.n)return '0';let {n,p}=a;while(n%10n===0n){n/=10n;p++}return n.toString()+'e'+p;}
function canonical(s,u){const d=decimal(s);if(!d||!Object.hasOwn(units,u))return null;const [n,p]=units[u];return {n:d.n*n,p:d.p+p};}
function numericComparison(a,ua,b,ub,tolerance){const x=canonical(a,ua),y=canonical(b,ub),t=decimal(tolerance);if(!x||!y||!t||t.n<0n||dimension(ua)!==dimension(ub))return null;const delta=difference(x,y),p=Math.min(delta.p,t.p),d=scaled(delta,p);return {delta:lex(delta),unit:baseUnit(ua),within:(d<0n?-d:d)<=scaled(t,p)};}
function regex(pattern,ignoreCase=false){check(text(pattern,200)&&pattern.length&&typeof ignoreCase==='boolean','Invalid regex');return new RegExp(pattern,ignoreCase?'i':'');}
const op=(id,inputs,out,validate,run)=>({id,version:V,inputs,output:out,validate,async run(ts,p,o){ts.filter(t=>t.schema===schema).forEach(requireTable);return run(ts,p,o)}});

const fromReport=op('macro.fromReport',['report.uxml'],TABLE,p=>keys(p,[]),async ([artifact])=>{
 const doc=await readReportUxml(artifact.text),bad=new Set(doc.diagnostics.filter(x=>x.code==='ROW_WIDTH_MISMATCH').map(x=>x.row));
 const fields=doc.header.profile.fields.map(f=>field(f.id,f.kind,f.unit));
 const rows=doc.rows.map(r=>{const cells=Object.fromEntries(fields.map(f=>{const v=r.fields[f.id],witness=v.sourceCells.map(cell=>({sourceSha:doc.header.sourceSha,role:doc.header.role,row:r.id,cell}));return [f.id,bad.has(r.id)?unknown('ROW_WIDTH_MISMATCH',witness):v.state==='PRESENT'?present(v.raw,witness):unknown(v.state,witness)]}));return row(r.id,cells,bad.has(r.id)?['ROW_WIDTH_MISMATCH']:[],[doc.header.role+':'+r.id])});
 return output(table(fields,rows,doc.diagnostics.map(d=>({...d,role:doc.header.role,sourceSha:doc.header.sourceSha}))));
});
function transformValidate(p){keys(p,['columns']);list(p.columns,1,32);ids(p.columns.map(x=>x.out));for(const x of p.columns){keys(x,['out','mode','source','sources','separator','pattern','capture','ignoreCase','kind','unit','required','rules','reviewPattern','emptyPattern','warnPattern']);identifier(x.out);check(['regex','concat','set'].includes(x.mode),'Unknown transform mode');check(typeof x.required==='boolean','Set required explicitly');if(x.mode==='concat'){ids(x.sources,1,8);check(text(x.separator,40)&&x.separator.length>0,'Invalid separator');}else{identifier(x.source);if(x.mode==='regex'){regex(x.pattern,x.ignoreCase??false);if(x.warnPattern!==undefined)regex(x.warnPattern,x.ignoreCase??false);check(Number.isInteger(x.capture)&&x.capture>=0&&x.capture<=20,'Invalid capture');check(['text','decimal'].includes(x.kind),'Explicit transform type');check(x.kind==='decimal'?!!dimension(x.unit):x.unit===undefined,'Explicit compatible unit');}else{list(x.rules,1,20);if(x.reviewPattern!==undefined)regex(x.reviewPattern,true);if(x.emptyPattern!==undefined)regex(x.emptyPattern,true);check(new Set(x.rules.map(y=>y.label)).size===x.rules.length,'Duplicate set label');for(const y of x.rules){keys(y,['label','pattern','exclude','ignoreCase']);check(text(y.label,80)&&y.label.length,'Invalid label');regex(y.pattern,y.ignoreCase??false);if(y.exclude!==undefined)regex(y.exclude,y.ignoreCase??false);}}}}}
const transform=op('macro.transform',[TABLE],TABLE,transformValidate,async ([t],p)=>{
 const derived=p.columns.map(x=>field(x.out,x.mode==='set'?'set':x.mode==='concat'?'text':x.kind,x.unit));checkOut(t,derived);for(const x of p.columns)(x.mode==='concat'?x.sources:[x.source]).forEach(k=>getField(t,k));
 const rows=t.rows.map(r=>{const cells={...r.cells},warnings=[];for(const x of p.columns){const source=(x.mode==='concat'?x.sources:[x.source]).map(k=>c(r,k)),w=refs(source.flatMap(v=>v.refs));let v=null,reason='UNRESOLVED_SOURCE';
 if(source.every(z=>z.state==='PRESENT')){const s=source[0].value;if(source.some(z=>typeof z.value!=='string'||z.value.length>8192))reason='TRANSFORM_TOKEN_LIMIT';else if(x.mode==='concat')v=source.map(z=>z.value).join(x.separator);else if(x.mode==='regex'){const rx=regex(x.pattern,x.ignoreCase??false),matches=[...s.matchAll(new RegExp(rx.source,rx.flags+'g'))];v=matches.length===1?matches[0][x.capture]??null:null;reason=matches.length>1?'AMBIGUOUS_CAPTURE':'NO_CAPTURE';if(v!==null&&(!v.trim()||x.kind==='decimal'&&!decimal(v))){v=null;reason='INVALID_CAPTURE';}}else{const blocked=x.reviewPattern&&regex(x.reviewPattern,true).test(s);const ambiguous=x.rules.some(y=>{const r=regex(y.pattern,y.ignoreCase??false);return y.exclude&&regex(y.exclude,y.ignoreCase??false).test(s)&&[...s.matchAll(new RegExp(r.source,r.flags+'g'))].length>1});v=ambiguous||blocked?null:x.rules.filter(y=>regex(y.pattern,y.ignoreCase??false).test(s)&&(!y.exclude||!regex(y.exclude,y.ignoreCase??false).test(s))).map(y=>y.label).sort();if(blocked)reason='EXPLICIT_UNSUPPORTED_TOKEN_REVIEW';else if(ambiguous)reason='CONFLICTING_SET_TOKEN';else if(!v.length&&x.required&&!(x.emptyPattern&&regex(x.emptyPattern,true).test(s))){v=null;reason='NO_RECOGNIZED_TOKEN';}}}
 cells[x.out]=v===null?unknown(reason,w):present(v,w);if(v===null&&x.required)warnings.push(x.out+':'+reason);if(v!==null&&x.mode==='regex'&&x.warnPattern&&regex(x.warnPattern,x.ignoreCase??false).test(source[0].value))warnings.push(x.out+':NONSTANDARD_TOKEN_REVIEW');
 }return row(r.id,cells,withReview(r,...warnings),r.lineage)});
 return output(table([...t.fields,...derived],rows,t.diagnostics));
});
// Exact, configurable nominal/catalogue mapping; no implicit conversion or unit
// inference. The declaration and entire map are bound to the recipe hash.
const lookupText=op('macro.lookupText',[TABLE],TABLE,p=>{
 keys(p,['source','out','entries','declaration','enabled']);if(p.enabled!==undefined)check(typeof p.enabled==='boolean','Explicit lookup enable flag');identifier(p.source);identifier(p.out);
 check(text(p.declaration)&&p.declaration.trim(),'Explicit lookup declaration required');list(p.entries,1,256);
 const seen=new Set();for(const e of p.entries){keys(e,['key','value']);check(text(e.key,120)&&e.key.trim()&&text(e.value,120)&&e.value.trim()&&!seen.has(e.key),'Invalid or duplicate exact lookup key');seen.add(e.key);}
},async ([t],p)=>{
 getField(t,p.source,'text');checkOut(t,[field(p.out)]);const entries=new Map(p.entries.map(x=>[x.key,x.value]));
 const rows=t.rows.map(r=>{const v=c(r,p.source),known=p.enabled!==false&&v.state==='PRESENT'&&entries.has(v.value),cells={...r.cells,[p.out]:known?present(entries.get(v.value),v.refs):unknown(p.enabled===false?'LOOKUP_DECLARATION_REQUIRED':'LOOKUP_UNRESOLVED',v.refs)};return row(r.id,cells,withReview(r,known?null:p.out+':'+(p.enabled===false?'LOOKUP_DECLARATION_REQUIRED':'LOOKUP_UNRESOLVED')),r.lineage);});
 return output(table([...t.fields,field(p.out)],rows,t.diagnostics,{lookup:{declaration:p.declaration,enabled:p.enabled!==false,source:p.source,out:p.out,entries:p.entries}}));
});
function joinValidate(p){keys(p,['leftKeys','rightKeys','prefix','statusField','cardinality','mode']);ids(p.leftKeys,1,8);ids(p.rightKeys,1,8);check(p.leftKeys.length===p.rightKeys.length,'Join arity');identifier(p.prefix);identifier(p.statusField);check(['one-to-one','many-to-one'].includes(p.cardinality)&&['full','left'].includes(p.mode),'Invalid join policy');}
function tuple(r,ks){const v=ks.map(k=>val(r,k));return v.every(x=>typeof x==='string'&&x.trim())?stableJson(v):null;}
// Index partial tuples by their known-field mask. An incomplete key can only
// cast uncertainty over complete rows agreeing on every known field. Tuple
// encoding is collision-safe and each complete row needs at most 2^8 probes.
function index(rows,ks){const map=new Map(),invalid=[],partial=new Map();for(const r of rows){const key=tuple(r,ks);if(key===null){invalid.push(r.id);const values=ks.map(k=>val(r,k)),mask=values.reduce((m,v,i)=>typeof v==='string'&&v.trim()?m|(1<<i):m,0),signature=stableJson(values.filter((_,i)=>mask&(1<<i)));if(!partial.has(mask))partial.set(mask,new Set());partial.get(mask).add(signature);continue;}if(!map.has(key))map.set(key,[]);map.get(key).push(r);}return {map,invalid,possible(values){for(const [mask,set] of partial)if(set.has(stableJson(values.filter((_,i)=>mask&(1<<i)))))return true;return false;}};}
function mergedFields(a,b,p){const f=b.fields.map(x=>({...x,id:p.prefix+x.id}));checkOut(a,[...f,field(p.statusField)]);return [...a.fields,...f,field(p.statusField)];}
function mergeRow(a,b,x,y,p,code,n,w=[]){const cells=Object.fromEntries(a.fields.map(f=>[f.id,x?c(x,f.id):absent()]));for(const f of b.fields)cells[p.prefix+f.id]=y?c(y,f.id):absent();cells[p.statusField]=present(code,refs([...(x?allRefs(x):[]),...(y?allRefs(y):[])]));return {...row('j'+n,cells,unique([...(x?.review??[]),...(y?.review??[]),...w]),unique([...(x?.lineage??[]),...(y?.lineage??[])])),pair:{source:x?.id??null,target:y?.id??null}};}
const join=op('macro.join',[TABLE,TABLE],TABLE,joinValidate,async ([a,b],p)=>{
 p.leftKeys.forEach(k=>getField(a,k,'text'));p.rightKeys.forEach(k=>getField(b,k,'text'));const fields=mergedFields(a,b,p),A=index(a.rows,p.leftKeys),B=index(b.rows,p.rightKeys),used=new Set(),out=[],unresolvedB=new Set(),edges=[];let complete=true;
 const add=(x,y,s,w=[])=>out.push(mergeRow(a,b,x,y,p,s,out.length+1,w));
 for(const x of a.rows){const k=tuple(x,p.leftKeys),hits=k===null?[]:B.map.get(k)??[],duplicate=hits.length>1||p.cardinality==='one-to-one'&&(A.map.get(k)?.length??0)>1;const vals=p.leftKeys.map(f=>val(x,f)),uncertain=k===null||B.possible(vals)||p.cardinality==='one-to-one'&&hits.length>0&&A.possible(vals); if(complete){if(edges.length+hits.length>100000)complete=false;else for(const y of hits)edges.push([x.id,y.id]);}
 if(!duplicate&&!uncertain&&hits.length===1){used.add(hits[0].id);add(x,hits[0],'JOINED');}else{hits.forEach(y=>unresolvedB.add(y.id));add(x,null,duplicate||uncertain?'REVIEW':'A_ONLY',duplicate||uncertain?[duplicate?'AMBIGUOUS_JOIN':'INCOMPLETE_JOIN_KEYS']:[]);}}
 if(p.mode==='full')for(const y of b.rows)if(!used.has(y.id)){const uncertain=unresolvedB.has(y.id)||tuple(y,p.rightKeys)===null||A.possible(p.rightKeys.map(f=>val(y,f)));add(null,y,uncertain?'REVIEW':'B_ONLY',uncertain?['UNRESOLVED_RIGHT_ROW']:[]);}
 const diagnostics=mergeDiag(a,b);if(p.mode==='left'&&b.rows.some(r=>!used.has(r.id)))diagnostics.push({code:'RIGHT_ROWS_NOT_JOINED',count:b.rows.filter(r=>!used.has(r.id)).length,rowIds:b.rows.filter(r=>!used.has(r.id)).slice(0,1000).map(r=>r.id)});
 if(!complete)diagnostics.push({code:'RELATIONSHIP_PAGE_DENSITY_REVIEW',edgesRetained:edges.length});return output(table(fields,out,diagnostics,{relation:{leftSha:await tableSha(a),rightSha:await tableSha(b),params:p,edges,complete}}));
});
// Ordered identity tiers, all conditioned on an explicit context tuple. Missing
// identity is not permission to match: it remains independent review evidence.
// A complete exact claim may remain a report-only candidate despite an unrelated
// unidentified record in its context. No known competitor is silently discarded.
function resolveIdentityValidate(p){
 keys(p,['leftContext','rightContext','tiers','prefix','statusField','basisField','diagnosticContext','conflictReview']);
 if(p.conflictReview!==undefined){const r=p.conflictReview;keys(r,['mode','sourceSha','targetSha','priorRunSha','pairs']);check(['all','selected'].includes(r.mode)&&[r.sourceSha,r.targetSha,r.priorRunSha].every(v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)),'Invalid run-bound conflict review');if(r.mode==='selected'){list(r.pairs,1,1000);for(const q of r.pairs){keys(q,['source','target']);identifier(q.source);identifier(q.target);}check(new Set(r.pairs.map(q=>q.source)).size===r.pairs.length,'Conflicting selected source');}else check(r.pairs===undefined,'Bulk review does not take individual IDs');}
 ids(p.leftContext,1,8);ids(p.rightContext,1,8);check(p.leftContext.length===p.rightContext.length,'Context arity');if(p.diagnosticContext!==undefined)check(Array.isArray(p.diagnosticContext)&&p.diagnosticContext.length<=p.leftContext.length&&new Set(p.diagnosticContext).size===p.diagnosticContext.length&&p.diagnosticContext.every(i=>Number.isInteger(i)&&i>=0&&i<p.leftContext.length),'Invalid diagnostic context subset');
 list(p.tiers,1,8);ids(p.tiers.map(t=>t.id));identifier(p.prefix);ids([p.statusField,p.basisField],2,2);
 for(const t of p.tiers){keys(t,['id','leftKeys','rightKeys']);ids(t.leftKeys,1,8);ids(t.rightKeys,1,8);check(t.leftKeys.length===t.rightKeys.length,'Identity tier arity');check(new Set([...p.leftContext,...t.leftKeys]).size===p.leftContext.length+t.leftKeys.length&&new Set([...p.rightContext,...t.rightKeys]).size===p.rightContext.length+t.rightKeys.length,'Context and tier keys must be distinct');}
}
// Only the execution wrapper can mint this per-module capability; a recipe cannot.
const verifiedConflictReview=Symbol('verified conflict review');
const resolveIdentity=op('macro.resolveIdentity',[TABLE,TABLE],TABLE,resolveIdentityValidate,async ([a,b],p,o)=>{
 p.leftContext.forEach(k=>getField(a,k,'text'));p.rightContext.forEach(k=>getField(b,k,'text'));
 p.tiers.forEach(t=>{t.leftKeys.forEach(k=>getField(a,k,'text'));t.rightKeys.forEach(k=>getField(b,k,'text'));});
 const fields=mergedFields(a,b,p);ids([...fields.map(f=>f.id),p.basisField],1,192);
 const ix=p.tiers.map(t=>index(b.rows,[...p.rightContext,...t.rightKeys]));
 const identityIx=p.tiers.map(t=>index(b.rows,t.rightKeys));
 const diagLeft=(p.diagnosticContext??[]).map(i=>p.leftContext[i]),diagRight=(p.diagnosticContext??[]).map(i=>p.rightContext[i]),diagIx=p.tiers.map(t=>index(b.rows,[...diagRight,...t.rightKeys]));
 const potentialIx=p.tiers.map(t=>index(b.rows.filter(r=>tuple(r,t.rightKeys)!==null&&tuple(r,p.rightContext)===null),[...p.rightContext,...t.rightKeys]));
 const sourceContextUnavailable=!a.rows.some(r=>tuple(r,p.leftContext)!==null);
 const sourcePartial=p.tiers.map(t=>index(a.rows.filter(r=>tuple(r,t.leftKeys)!==null&&tuple(r,p.leftContext)===null),[...p.leftContext,...t.leftKeys]));
 const unidentifiedSource=index(a.rows.filter(r=>p.tiers.every(t=>tuple(r,t.leftKeys)===null)),p.leftContext);
 const potentialSource=y=>sourceContextUnavailable||p.tiers.some((t,i)=>tuple(y,[...p.rightContext,...t.rightKeys])!==null&&sourcePartial[i].possible([...p.rightContext,...t.rightKeys].map(k=>val(y,k))))||tuple(y,p.rightContext)!==null&&(unidentifiedSource.map.has(tuple(y,p.rightContext))||unidentifiedSource.possible(p.rightContext.map(k=>val(y,k))));
 const targetUnknownContexts=new Set(b.rows.filter(r=>p.tiers.every(t=>tuple(r,t.rightKeys)===null)).map(r=>tuple(r,p.rightContext)).filter(k=>k!==null));
 const used=new Set(),unresolved=new Set(),unresolvedBuckets=new Set(),edges=[],edgeTiers=[],contextConflicts=[],rejectedHigherTierConflicts=[],decisions=[],proposals=[];let complete=true,contextConflictsComplete=true,contextRejectedRows=0,higherScan=0;
 const leftSha=await tableSha(a),rightSha=await tableSha(b),review=p.conflictReview;
 if(review){check(o?.[verifiedConflictReview]===true,'Verified prior macro run required for context acceptance');check(review.sourceSha===leftSha&&review.targetSha===rightSha,'Stale context review; rerun before accepting');}
 const saveConflicts=(source,buckets,out)=>{if(!contextConflictsComplete)return;if(contextConflicts.length+rejectedHigherTierConflicts.length+buckets.reduce((n,h)=>n+h.rows.length,0)>100000){contextConflictsComplete=false;return;}const m=new Map();for(const {i,rows} of buckets)for(const z of rows){if(!m.has(z.id))m.set(z.id,[]);m.get(z.id).push(p.tiers[i].id);}for(const [target,tiers] of m)out.push({source,target,tiers});};
 for(const x of a.rows){
  const ck=tuple(x,p.leftContext),byTier=p.tiers.map((t,i)=>{const k=tuple(x,[...p.leftContext,...t.leftKeys]);return k===null?[]:ix[i].map.get(k)??[];});
  const available=p.tiers.some(t=>tuple(x,t.leftKeys)!==null),first=byTier.findIndex(h=>h.length),hits=first<0?[]:byTier[first];
  const potential=ck!==null&&p.tiers.some((t,i)=>(first<0||i<=first)&&tuple(x,t.leftKeys)!==null&&potentialIx[i].possible([...p.leftContext,...t.leftKeys].map(k=>val(x,k))));
  if(complete){
   // Bound materialization before enumerating dense buckets. Upper bound may
   // conservatively mark a duplicated-tier graph partial; never truncate silently.
   if(edges.length+byTier.reduce((n,h)=>n+h.length,0)>100000)complete=false;
   else{const pairHits=new Map();for(let i=0;i<byTier.length;i++)for(const y of byTier[i]){if(!pairHits.has(y.id))pairHits.set(y.id,[]);pairHits.get(y.id).push(p.tiers[i].id);}for(const [id,tierIds] of pairHits){edges.push([x.id,id]);edgeTiers.push(tierIds);}}
  }
  const warnings=[];if(ck!==null&&targetUnknownContexts.has(ck))warnings.push('UNIDENTIFIED_REFERENCE_CONTEXT_REVIEW');
  let y=null,status='A_ONLY',basis=null,proposal=null;
  // Higher-priority exact claims in other known contexts never disappear when
  // a lower-tier candidate exists. The diagnostic gate distinguishes same-size
  // mismatch evidence from rejected context (e.g. different nominal size).
  const higher=[],rejected=[];let higherPartial=false;
  if(ck!==null&&first>0)for(let i=0;i<first;i++){
   const t=p.tiers[i],k=tuple(x,t.leftKeys);if(k===null)continue;
   const bucket=identityIx[i].map.get(k)??[];
   if(bucket.length&&(!contextConflictsComplete||higherScan+bucket.length>100000)){contextConflictsComplete=false;higherPartial=true;continue;}higherScan+=bucket.length;
   const wrong=bucket.filter(z=>{const q=tuple(z,p.rightContext);return q!==null&&q!==ck;});
   const diagnosticKey=tuple(x,[...diagLeft,...t.leftKeys]);
   higher.push({i,rows:wrong.filter(z=>diagnosticKey!==null&&tuple(z,[...diagRight,...t.rightKeys])===diagnosticKey)});
   rejected.push({i,rows:wrong.filter(z=>diagnosticKey===null||tuple(z,[...diagRight,...t.rightKeys])!==diagnosticKey)});
  }
  const higherConflict=higherPartial||[...higher,...rejected].some(h=>h.rows.length);if(higherPartial)warnings.push('HIGHER_TIER_CONFLICT_EVIDENCE_PARTIAL');
  if(higherConflict){warnings.push('HIGHER_TIER_CONTEXT_CONFLICT_REVIEW');if(higher.some(h=>h.rows.length))warnings.push('IDENTITY_CONTEXT_MISMATCH_REVIEW');if(rejected.some(h=>h.rows.length)){warnings.push('IDENTITY_DIAGNOSTIC_CONTEXT_REJECTED');contextRejectedRows++;}saveConflicts(x.id,higher,contextConflicts);saveConflicts(x.id,rejected,rejectedHigherTierConflicts);}
  if(ck===null||!available){status='REVIEW';warnings.push('INCOMPLETE_IDENTITY_CONTEXT');}
  else if(potential){status='REVIEW';warnings.push('IDENTITY_CONTEXT_COMPETITOR_UNRESOLVED');for(const bucket of byTier)if(bucket.length)unresolvedBuckets.add(bucket);}
  else if(hits.length===1){basis=p.tiers[first].id;if(first>0)warnings.push('FALLBACK_IDENTITY_REVIEW');if(byTier.some(h=>h.length>1||h.length===1&&h[0].id!==hits[0].id))warnings.push('ALTERNATIVE_TIER_CANDIDATES_REVIEW');
   if(higherConflict){status='REVIEW';proposal={source:x.id,target:hits[0].id,basis};proposals.push(proposal);warnings.push('CONTEXT_FALLBACK_ACCEPTANCE_REQUIRED');}
   else{y=hits[0];status='JOINED';used.add(y.id);}
  }
  else if(hits.length>1){status='REVIEW';warnings.push('AMBIGUOUS_IDENTITY_TIER');for(const bucket of byTier)if(bucket.length)unresolvedBuckets.add(bucket);}
  if(!y&&hits.length===0&&available){
   const global=p.tiers.map((t,i)=>{const k=tuple(x,t.leftKeys);return k===null?[]:identityIx[i].map.get(k)??[];});
   const diag=p.tiers.map((t,i)=>{const k=tuple(x,[...diagLeft,...t.leftKeys]);return k===null?[]:diagIx[i].map.get(k)??[];});
   if(diag.some(h=>h.length)){status='REVIEW';warnings.push('IDENTITY_CONTEXT_MISMATCH_REVIEW');saveConflicts(x.id,diag.map((rows,i)=>({rows,i})),contextConflicts);}
   else if(global.some(h=>h.length)){warnings.push('IDENTITY_DIAGNOSTIC_CONTEXT_REJECTED');contextRejectedRows++;}
  }
  decisions.push({x,y,status,basis,warnings,proposal,proposedTarget:proposal?hits[0]:null});
 }
 // The explicit acceptance applies only to complete, single eligible fallback
 // proposals with complete context. A partial graph cannot be bulk accepted.
 const canAccept=complete&&contextConflictsComplete;
 const accepted=[],selected=new Map((review?.pairs??[]).map(q=>[q.source,q.target]));
 if(review){check(canAccept,'Incomplete context evidence cannot be accepted');check(proposals.length>0,'No eligible conflict proposals');if(review.mode==='selected'){const eligible=new Map(proposals.map(q=>[q.source,q.target]));check(review.pairs.every(q=>eligible.get(q.source)===q.target),'Selected pair is not an eligible conflict proposal');}}
 for(const d of decisions)if(d.proposal){const accept=review&&(review.mode==='all'||selected.get(d.proposal.source)===d.proposal.target);if(accept){d.y=d.proposedTarget;d.status='JOINED';d.warnings=d.warnings.filter(w=>w!=='CONTEXT_FALLBACK_ACCEPTANCE_REQUIRED');d.warnings.push('CONTEXT_FALLBACK_EXPLICITLY_ACCEPTED_REPORT_ONLY');used.add(d.y.id);accepted.push(d.proposal);}else{unresolved.add(d.proposal.target);d.basis=null;}}
 // Conflicting higher-tier references cannot assert absence when not joined.
 const proposalSources=new Set(proposals.map(q=>q.source));for(const e of [...contextConflicts,...rejectedHigherTierConflicts])if(proposalSources.has(e.source))unresolved.add(e.target);
 for(const bucket of unresolvedBuckets)for(const y of bucket)unresolved.add(y.id);
 const out=[];const add=(x,y,status,basis,warnings=[])=>{const w=[...warnings,...(y&&(unresolved.has(y.id)||potentialSource(y))?['POTENTIAL_MEMBER_UNRESOLVED']:[])],r=mergeRow(a,b,x,y,p,status,out.length+1,w);r.cells[p.basisField]=basis?present(basis,r.cells[p.statusField].refs):unknown('IDENTITY_BASIS_UNRESOLVED',r.cells[p.statusField].refs);out.push(r);};
 for(const d of decisions)add(d.x,d.y,d.status,d.basis,d.warnings);
 for(const y of b.rows)if(!used.has(y.id)){const unknownKey=tuple(y,p.rightContext)===null||p.tiers.every(t=>tuple(y,t.rightKeys)===null),uncertain=unknownKey||unresolved.has(y.id)||potentialSource(y);add(null,y,uncertain?'REVIEW':'B_ONLY',null,uncertain?['UNRESOLVED_RIGHT_ROW',...(sourceContextUnavailable?['SOURCE_CONTEXT_UNAVAILABLE']:[])]:[]);}
 const diagnostics=mergeDiag(a,b);if(!complete)diagnostics.push({code:'RELATIONSHIP_PAGE_DENSITY_REVIEW',edgesRetained:edges.length});if(!contextConflictsComplete)diagnostics.push({code:'CONTEXT_CONFLICT_DENSITY_REVIEW',edgesRetained:contextConflicts.length});
 return output(table([...fields,field(p.basisField)],out,diagnostics,{relation:{leftSha,rightSha,params:p,edges,edgeTiers,complete,contextConflicts,contextConflictsComplete,contextRejectedRows,cardinality:'many-to-one',rejectedHigherTierConflicts,proposals,accepted,canAccept}}));
});
// Project the rows carrying an actual left or right relation participant. The
// full relation remains an independently retained output; no uncertain pair is
// promoted. A missing-side row is not a member of the other side's group.
const selectRelationSide=op('macro.selectRelationSide',[TABLE],TABLE,p=>{keys(p,['side']);check(['source','target'].includes(p.side),'Explicit relation side required')},async ([t],p)=>{
 check(t.relation&&t.rows.every(r=>r.pair&&['source','target'].every(k=>r.pair[k]===null||typeof r.pair[k]==='string')),'Expected actual join relation rows');
 const included=t.rows.filter(r=>r.pair[p.side]!==null),excluded=t.rows.filter(r=>r.pair[p.side]===null);
 return output(table(t.fields,included,t.diagnostics,{selection:{side:p.side,inputSha:await tableSha(t),included:included.map(r=>r.id),excluded:excluded.map(r=>r.id)}}));
});
function groupValidate(p){keys(p,['keys','sets']);ids(p.keys,1,8);list(p.sets,1,16);ids(p.sets.map(x=>x.out));for(const s of p.sets){keys(s,['out','source']);identifier(s.source);}check(new Set([...p.keys,...p.sets.map(x=>x.out)]).size===p.keys.length+p.sets.length,'Duplicate group fields');}
const group=op('macro.group',[TABLE],TABLE,groupValidate,async ([t],p)=>{
 p.keys.forEach(k=>getField(t,k,'text'));p.sets.forEach(s=>getField(t,s.source,'set'));const groupMap=new Map();
 for(const r of t.rows){const k=tuple(r,p.keys)??stableJson({unresolved:r.id});if(!groupMap.has(k))groupMap.set(k,[]);groupMap.get(k).push(r);}
 const out=[];for(const rs of groupMap.values()){const cells={};for(const k of p.keys){const v=val(rs[0],k),w=rs.flatMap(r=>c(r,k).refs);cells[k]=v===null?unknown('GROUP_KEY_UNRESOLVED',w):present(v,w);}const warnings=unique(rs.flatMap(r=>r.review));if(tuple(rs[0],p.keys)===null)warnings.push('UNRESOLVED_GROUP');
 for(const s of p.sets){const parts=rs.map(r=>c(r,s.source)),w=parts.flatMap(x=>x.refs),values=unique(parts.filter(x=>x.state==='PRESENT').flatMap(x=>x.value)).sort();if(parts.some(x=>x.state!=='PRESENT')){cells[s.out]=unknown('INCOMPLETE_GROUP_SET',w);warnings.push('INCOMPLETE_GROUP_SET:'+s.out);}else cells[s.out]=present(values,w);}
 out.push(row('g'+(out.length+1),cells,warnings,unique(rs.flatMap(r=>r.lineage))));}
 return output(table([...p.keys.map(k=>field(k)),...p.sets.map(s=>field(s.out,'set'))],out,t.diagnostics));
});
// Aggregate positive set witnesses separately from unknown potential members.
const groupEvidence=op('macro.groupEvidence',[TABLE],TABLE,p=>{
 keys(p,['keys','source','out','completeness','supplemental','relationStatus','membership']);ids(p.keys,1,8);ids([p.source,p.out,p.completeness],3,3);if(p.supplemental!==undefined){ids(p.supplemental,1,8);check(!p.supplemental.includes(p.source),'Duplicate primary evidence');}if(p.relationStatus!==undefined){identifier(p.relationStatus);identifier(p.membership);}else check(p.membership===undefined,'Membership requires relation status');const outputs=[...p.keys,p.out,p.completeness,...(p.membership?[p.membership]:[])];ids(outputs,3,11);
},async ([t],p)=>{
 p.keys.forEach(k=>getField(t,k,'text'));getField(t,p.source,'set');for(const k of p.supplemental??[])getField(t,k,'set');if(p.relationStatus)getField(t,p.relationStatus,'text');const map=new Map();
 for(const r of t.rows){const k=tuple(r,p.keys)??stableJson({unresolved:r.id});if(!map.has(k))map.set(k,[]);map.get(k).push(r);}
 const rows=[];for(const rs of map.values()){const cells={},warnings=unique(rs.flatMap(r=>r.review));for(const k of p.keys){const v=val(rs[0],k),w=rs.flatMap(r=>c(r,k).refs);cells[k]=v===null?unknown('GROUP_KEY_UNRESOLVED',w):present(v,w);}
 const parts=rs.map(r=>c(r,p.source)),supplemental=rs.flatMap(r=>(p.supplemental??[]).map(k=>c(r,k))),all=[...parts,...supplemental],w=all.flatMap(x=>x.refs),values=unique(all.filter(x=>x.state==='PRESENT').flatMap(x=>x.value)).sort(),complete=parts.every(x=>x.state==='PRESENT')&&!rs.some(r=>r.review.includes('POTENTIAL_MEMBER_UNRESOLVED'))&&tuple(rs[0],p.keys)!==null;
 cells[p.out]=present(values,w);cells[p.completeness]=present(complete?'COMPLETE':'INCOMPLETE',refs(rs.flatMap(allRefs)));if(p.membership){const statuses=rs.map(r=>val(r,p.relationStatus));cells[p.membership]=present(statuses.some(x=>x==='JOINED')?'ASSOCIATED_REVIEW':statuses.every(x=>x==='B_ONLY')?'NO_ASSOCIATION':'UNRESOLVED',refs(rs.flatMap(allRefs)));}if(!complete)warnings.push('INCOMPLETE_GROUP_EVIDENCE');rows.push(row('g'+(rows.length+1),cells,warnings,unique(rs.flatMap(r=>r.lineage))));}
 return output(table([...p.keys.map(k=>field(k)),field(p.out,'set'),field(p.completeness),...(p.membership?[field(p.membership)]:[])],rows,t.diagnostics));
});
function setDiffValidate(p){keys(p,['required','provided','missing','extra','status','providedCompleteness','membership']);if(p.membership!==undefined)identifier(p.membership);if(p.providedCompleteness!==undefined)identifier(p.providedCompleteness);['required','provided','missing','extra','status'].forEach(k=>identifier(p[k]));ids([p.missing,p.extra,p.status]);}
const setDiff=op('macro.setDifference',[TABLE],TABLE,setDiffValidate,async ([t],p)=>{
 getField(t,p.required,'set');getField(t,p.provided,'set');if(p.providedCompleteness)getField(t,p.providedCompleteness,'text');if(p.membership)getField(t,p.membership,'text');const added=[field(p.missing,'set'),field(p.extra,'set'),field(p.status)];checkOut(t,added);return output(table([...t.fields,...added],t.rows.map(r=>{const a=c(r,p.required),b=c(r,p.provided),q=p.providedCompleteness?c(r,p.providedCompleteness):present('COMPLETE'),membership=p.membership?c(r,p.membership):unknown('NO_MEMBERSHIP_DECLARATION'),w=refs([...a.refs,...b.refs,...q.refs,...membership.refs]),ok=a.state==='PRESENT'&&b.state==='PRESENT',closed=q.state==='PRESENT'&&q.value==='COMPLETE';const missing=ok?a.value.filter(x=>!b.value.includes(x)):[],extra=ok?b.value.filter(x=>!a.value.includes(x)):[],result=membership.state==='PRESENT'&&membership.value==='NO_ASSOCIATION'?'NO_ASSOCIATION_REVIEW':ok&&(!missing.length||closed)?(missing.length?'MISSING_EVIDENCE_REVIEW':extra.length?'EXTRA_EVIDENCE_REVIEW':'SET_COVERED_REVIEW_ONLY'):'REVIEW_INCOMPLETE_GROUP';return row(r.id,{...r.cells,[p.missing]:ok&&(!missing.length||closed)?present(missing,w):unknown(result,w),[p.extra]:ok?present(extra,w):unknown(result,w),[p.status]:present(result,w)},withReview(r,result==='SET_COVERED_REVIEW_ONLY'?null:result),r.lineage)}),t.diagnostics));
});
function compareValidate(p){keys(p,['rules']);list(p.rules,1,12);ids(p.rules.map(x=>x.out));for(const x of p.rules){keys(x,['out','left','right','whenField','whenValue','tolerance']);identifier(x.left);identifier(x.right);if(x.whenField!==undefined){identifier(x.whenField);check(text(x.whenValue,80)&&x.whenValue,'Invalid discriminator');}else check(x.whenValue===undefined,'Discriminator field required');const t=decimal(x.tolerance);check(t&&t.n>=0n,'Nonnegative decimal tolerance required');}}
const compare=op('macro.compareNumbers',[TABLE],TABLE,compareValidate,async ([t],p)=>{
 const fs=fieldsOf(t),added=p.rules.flatMap(x=>[field(x.out),field(x.out+'Delta','decimal',baseUnit(getField(t,x.left,'decimal').unit))]);checkOut(t,added);for(const x of p.rules){const a=getField(t,x.left,'decimal'),b=getField(t,x.right,'decimal');check(!!dimension(a.unit)&&dimension(a.unit)===dimension(b.unit),'Incompatible numeric comparison units');if(x.whenField)getField(t,x.whenField,'set');}
 return output(table([...t.fields,...added],t.rows.map(r=>{const cells={...r.cells},review=[];for(const x of p.rules){const a=c(r,x.left),b=c(r,x.right),when=x.whenField?c(r,x.whenField):null,w=refs([...a.refs,...b.refs,...(when?.refs??[])]);let verdict,q=null;if(when&&when.state==='PRESENT'&&!when.value.includes(x.whenValue))verdict='NOT_APPLICABLE';else if(when&&when.state!=='PRESENT'||a.state!=='PRESENT'||b.state!=='PRESENT')verdict='REVIEW_UNKNOWN';else {q=numericComparison(a.value,fs.get(x.left).unit,b.value,fs.get(x.right).unit,x.tolerance);verdict=q?q.within?'WITHIN_TOLERANCE_REVIEW_ONLY':'OUTSIDE_TOLERANCE_REVIEW':'REVIEW_UNKNOWN';}if(['REVIEW_UNKNOWN','OUTSIDE_TOLERANCE_REVIEW'].includes(verdict))review.push(x.out+':'+verdict);cells[x.out]=present(verdict,w);cells[x.out+'Delta']=q?present(q.delta,w):unknown(verdict,w);}return row(r.id,cells,withReview(r,...review),r.lineage)}),t.diagnostics));
});
function registrationValidate(p){keys(p,['sourceAxes','targetAxes','outAxes','tolerance','review']);ids(p.sourceAxes,3,3);ids(p.targetAxes,3,3);ids(p.outAxes,3,3);const t=decimal(p.tolerance);check(t&&t.n>0n&&Number.isFinite(Number(p.tolerance)),'Positive registration tolerance');if(p.review!==null){const r=p.review;keys(r,['mode','sourceSha','targetSha','pairs','reason','axesConfirmed']);check(['translation','rigid'].includes(r.mode)&&/^[0-9a-f]{64}$/.test(r.sourceSha)&&/^[0-9a-f]{64}$/.test(r.targetSha)&&text(r.reason)&&r.reason.trim()&&typeof r.axesConfirmed==='boolean','Invalid reviewed frame');list(r.pairs,r.mode==='rigid'?3:1,32);for(const x of r.pairs){keys(x,['source','target']);identifier(x.source);identifier(x.target);}check(new Set(r.pairs.map(x=>x.source)).size===r.pairs.length&&new Set(r.pairs.map(x=>x.target)).size===r.pairs.length,'Nonunique anchors');if(r.mode==='translation')check(r.axesConfirmed,'Explicitly confirm common axis directions for translation');}}
const tableSha=async t=>(await makeArtifact(TABLE,t)).sha;
function axes(t,ks){return ks.map(k=>{const f=getField(t,k,'decimal');check(dimension(f.unit)==='length','Coordinate axes need length units');return f;});}
function point(r,fs){if(!r)return null;const v=fs.map(f=>canonical(val(r,f.id),f.unit));if(v.some(x=>!x))return null;const xyz=v.map(x=>Number(lex(x)));return xyz.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e12)?{v,xyz}:null;}
function withinVector(a,b,tol){const delta=a.map((x,i)=>difference(x,b[i])),p=Math.min(tol.p,...delta.map(x=>x.p)),sum=delta.reduce((n,x)=>n+scaled(x,p)**2n,0n),lim=scaled(tol,p);return sum<=lim*lim;}
const register=op('macro.registerFrame',[TABLE,TABLE],TABLE,registrationValidate,async ([a,b],p)=>{
 const fa=axes(a,p.sourceAxes),fb=axes(b,p.targetAxes),out=p.outAxes.map(k=>field(k,'decimal','mm'));checkOut(a,out);const shaA=await tableSha(a),shaB=await tableSha(b),r=p.review,tol=decimal(p.tolerance);let fit=null,reason='FRAME_REVIEW_REQUIRED';
 if(r&&r.sourceSha===shaA&&r.targetSha===shaB){const amap=new Map(a.rows.map(x=>[x.id,x])),bmap=new Map(b.rows.map(x=>[x.id,x]));const pairs=r.pairs.map(x=>({source:point(amap.get(x.source),fa),target:point(bmap.get(x.target),fb)}));if(pairs.every(x=>x.source&&x.target)){if(r.mode==='translation'){const shift=pairs[0].source.v.map((x,i)=>difference(pairs[0].target.v[i],x));if(pairs.every(q=>withinVector(q.source.v.map((x,i)=>sum(x,shift[i])),q.target.v,tol)))fit={mode:r.mode,translationExact:shift.map(lex),shift};else reason='ANCHOR_RESIDUAL_OUTSIDE_TOLERANCE';}else{const f=fitProperRigidAnchors(pairs.map(x=>({source:{xyz:x.source.xyz},target:{xyz:x.target.xyz}})));if(f){const move=x=>f.rotation.map((row,i)=>row.reduce((n,z,j)=>n+z*x[j],f.translation[i]));const residuals=pairs.map(x=>Math.hypot(...move(x.source.xyz).map((v,i)=>v-x.target.xyz[i])));if(residuals.every(x=>Number.isFinite(x)&&x<=Number(p.tolerance)))fit={mode:r.mode,rotation:f.rotation.map(row=>row.map(v=>Object.is(v,-0)?0:v)),translation:f.translation.map(v=>Object.is(v,-0)?0:v),residuals,approximate:true};else reason='ANCHOR_RESIDUAL_OUTSIDE_TOLERANCE';}else reason='NONCOLLINEAR_ANCHORS_REQUIRED';}}else reason='INVALID_OR_UNRESOLVED_ANCHOR';}else if(r)reason='STALE_FRAME_REVIEW';
 const anchorRefs=fit?refs([...a.rows.filter(x=>r.pairs.some(p=>p.source===x.id)).flatMap(x=>fa.flatMap(f=>c(x,f.id).refs)),...b.rows.filter(x=>r.pairs.some(p=>p.target===x.id)).flatMap(x=>fb.flatMap(f=>c(x,f.id).refs))]):[];const meta={accepted:!!fit,authority:'REPORT_REVIEW_ONLY',sourceSha:shaA,targetSha:shaB,sourceAxes:p.sourceAxes,targetAxes:p.targetAxes,outAxes:p.outAxes,reason:fit?'REVIEWED_FRAME':reason,review:r,fit:fit?Object.fromEntries(Object.entries(fit).filter(([k])=>k!=='shift')):null};const rows=a.rows.map(x=>{const q=point(x,fa),w=refs([...fa.flatMap(f=>c(x,f.id).refs),...anchorRefs]);let z=null;if(q&&fit){z=fit.mode==='translation'?q.v.map((v,i)=>lex(sum(v,fit.shift[i]))):fit.rotation.map((row,i)=>String(row.reduce((n,v,j)=>n+v*q.xyz[j],fit.translation[i])));if(!z.every(v=>typedDecimal(v)&&Number.isFinite(Number(v))&&Math.abs(Number(v))<=1e12))z=null;}const cells={...x.cells};p.outAxes.forEach((k,i)=>cells[k]=z?present(z[i],w):unknown(fit?'INVALID_COORDINATE':reason,w));return row(x.id,cells,withReview(x,z?null:fit?'INVALID_COORDINATE':reason),x.lineage)});
 return output(table([...a.fields,...out],rows,[...a.diagnostics,...(!fit?[{code:reason}]:[])],{registration:meta}));
});
function spatialValidate(p){keys(p,['leftAxes','rightAxes','tolerance','prefix','statusField','distanceField']);ids(p.leftAxes,3,3);ids(p.rightAxes,3,3);identifier(p.prefix);identifier(p.statusField);identifier(p.distanceField);const d=decimal(p.tolerance);check(d&&d.n>0n,'Positive exact spatial tolerance');}
function matcherDoc(t,type,ks){const objects=new Map(),fields=new Map(ks.map(k=>[k,{path:k}]));for(const r of t.rows){const f=new Map();for(const k of ks){const v=c(r,k);if(v.state==='PRESENT')f.set(k,{type:'string',value:v.value,arrayPath:false});}objects.set(r.id,{id:r.id,fields:f});}return {sha:'macro-'+type,types:new Map([[type,{fields,objects:t.rows.map(r=>r.id)}]]),objects};}
const spatial=op('macro.spatialJoin',[TABLE,TABLE],TABLE,spatialValidate,async ([a,b],p)=>{
 const fa=axes(a,p.leftAxes),fb=axes(b,p.rightAxes);check(fa.every(f=>f.unit===fa[0].unit)&&fb.every(f=>f.unit===fb[0].unit),'Spatial join requires same explicit axis units per side');const fields=mergedFields(a,b,p);checkOut({fields},[field(p.distanceField,'decimal','mm')]);
 const valid=b.registration?.accepted&&b.registration.targetSha===await tableSha(a)&&stableJson(b.registration.targetAxes)===stableJson(p.leftAxes)&&stableJson(b.registration.outAxes)===stableJson(p.rightAxes);const out=[],used=new Set();const add=(x,y,code,d,review=[])=>{const mr=mergeRow(a,b,x,y,p,code,out.length+1,review);mr.cells[p.distanceField]=d===null?unknown('DISTANCE_NOT_EVALUATED'):present(String(d),refs([...(x?allRefs(x):[]),...(y?allRefs(y):[])]));out.push(mr);};
 let graph=null;if(valid){graph=multiJoinCandidates(matcherDoc(a,'A',p.leftAxes),matcherDoc(b,'B',p.rightAxes),{id:'macro-spatial',source:'A',target:'B',cardinality:'1:1'},[{mode:'srss',tolerance:p.tolerance,A:{paths:p.leftAxes,unit:fa[0].unit},B:{paths:p.rightAxes,unit:fb[0].unit}}],{graph:true});}
 const B=new Map(b.rows.map(r=>[r.id,r])),bySource=new Map((graph?.rows??[]).map(r=>[r.source,r]));for(const x of a.rows){const q=bySource.get(x.id);if(q?.status==='CANDIDATE_REVIEW'){const hit=q.hits[0],y=B.get(hit.target);used.add(y.id);add(x,y,'SPATIAL_CANDIDATE_REVIEW',hit.rules[0].distance,b.registration.fit?.approximate?['APPROXIMATE_RIGID_FIT']:[]);}else add(x,null,q?.status==='UNMAPPED'?'A_ONLY':'REVIEW',null,q?.status==='UNMAPPED'?[]:[q?.status??'FRAME_REVIEW_REQUIRED']);}
 const possible=new Set([...(graph?.matchedTargetIds??[]),...(graph?.uncertainTargetIds??[]),...(graph?.invalidTarget??[]).map(x=>x.target)]);
 for(const y of b.rows)if(!used.has(y.id)){const uncertain=!valid||graph?.limited||possible.has(y.id);add(null,y,uncertain?'REVIEW':'B_ONLY',null,uncertain?['UNRESOLVED_SPATIAL_TARGET']:[]);}
 return output(table([...fields,field(p.distanceField,'decimal','mm')],out,mergeDiag(a,b),{candidateGraph:graph,registration:b.registration??null,spatialInputs:{leftSha:await tableSha(a),rightSha:await tableSha(b),params:p}}));
});
// Dedicated output operators: enumerate evidence instead of manufacturing model rows.
const explode=op('macro.explodeSet',[TABLE],TABLE,p=>{keys(p,['source','out']);identifier(p.source);identifier(p.out)},async ([t],p)=>{getField(t,p.source,'set');checkOut(t,[field(p.out)]);const out=[];for(const r of t.rows){const v=c(r,p.source);const values=v.state==='PRESENT'?v.value:[null];for(const value of values){out.push(row('event'+(out.length+1),{...r.cells,[p.out]:value===null?unknown('UNRESOLVED_SET',v.refs):present(value,v.refs)},withReview(r,value===null?'UNRESOLVED_SET':'REVIEW_ONLY_EVENT'),r.lineage));}}return output(table([...t.fields,field(p.out)],out,t.diagnostics));});
function coverageValidate(p){keys(p,['inventoryKey','inventoryStatus','matchKey','matchStatus','out']);for(const k of Object.values(p))identifier(k);}
const coverage=op('macro.coverage',[TABLE,TABLE],TABLE,coverageValidate,async ([a,b],p)=>{getField(a,p.inventoryKey,'text');getField(a,p.inventoryStatus,'text');getField(b,p.matchKey,'text');getField(b,p.matchStatus,'text');checkOut(a,[field(p.out)]);const by=new Map();for(const r of b.rows){const k=val(r,p.matchKey);if(k!==null){if(!by.has(k))by.set(k,[]);by.get(k).push(r);}}
 return output(table([...a.fields,field(p.out)],a.rows.map(r=>{const k=val(r,p.inventoryKey),inv=val(r,p.inventoryStatus),hits=by.get(k)??[],match=hits.length===1?val(hits[0],p.matchStatus):null;let result='REVIEW_INCOMPLETE';if(inv==='A_ONLY')result='MISSING_FROM_SOURCE_REVIEW';else if(inv==='JOINED'&&hits.length===1){if(match==='SPATIAL_CANDIDATE_REVIEW')result='CANDIDATE_COVERED_REVIEW_ONLY';else if(['A_ONLY','B_ONLY'].includes(match))result='UNMAPPED_REVIEW';}else if(inv==='B_ONLY')result='NOT_IN_MANDATORY_LIST_REVIEW';return row(r.id,{...r.cells,[p.out]:present(result,refs([...allRefs(r),...hits.flatMap(allRefs)]))},withReview(r,result),r.lineage)}),mergeDiag(a,b)));
});
const candidateRows=op('macro.candidateRows',[TABLE,TABLE,TABLE],TABLE,p=>{keys(p,['leftAxes','rightAxes','tolerance','sourceLabel','targetLabel']);ids(p.leftAxes,3,3);ids(p.rightAxes,3,3);identifier(p.sourceLabel);identifier(p.targetLabel);check(decimal(p.tolerance)?.n>0n,'Positive exact tolerance')},async ([a,b,joined],p)=>{
 const fa=axes(a,p.leftAxes),fb=axes(b,p.rightAxes),g=joined.candidateGraph,fields=[field('source'),field('target'),field('sourceLabel'),field('targetLabel'),field('distance','decimal','mm'),field('squaredExact'),field('deltaExact'),field('classification')],out=[],base=mergeDiag(a,b,joined);
 check(joined.spatialInputs?.leftSha===await tableSha(a)&&joined.spatialInputs?.rightSha===await tableSha(b)&&stableJson(joined.spatialInputs.params.leftAxes)===stableJson(p.leftAxes)&&stableJson(joined.spatialInputs.params.rightAxes)===stableJson(p.rightAxes)&&joined.spatialInputs.params.tolerance===p.tolerance,'Candidate graph input/recipe mismatch');
 getField(a,p.sourceLabel,'text');getField(b,p.targetLabel,'text');if(!g||!g.graph?.complete){base.push({code:'CANDIDATE_GRAPH_NOT_COMPLETE'});return output(table(fields,out,base));}
 const A=new Map(a.rows.map(r=>[r.id,r])),B=new Map(b.rows.map(r=>[r.id,r])),by=new Map(g.rows.map(r=>[r.source,r])),da=matcherDoc(a,'A',p.leftAxes),db=matcherDoc(b,'B',p.rightAxes),rule={id:'macro-spatial',source:'A',target:'B',cardinality:'1:1'},recipe=[{mode:'srss',tolerance:p.tolerance,A:{paths:p.leftAxes,unit:fa[0].unit},B:{paths:p.rightAxes,unit:fb[0].unit}}];
 if(g.graph.edges.length>100000){base.push({code:'CANDIDATE_EXPORT_LIMIT_REVIEW',total:g.graph.edges.length,exported:0});return output(table(fields,out,base));}
 for(const [x,y] of g.graph.edges){const ar=A.get(x),br=B.get(y);check(ar&&br,'Stale candidate edge');const w=refs([...allRefs(ar),...allRefs(br)]),metric=inspectJoinPair(da,db,rule,recipe,x,y)[0],classification=by.get(x)?.status??'REVIEW';check(metric.status==='MATCH','Candidate graph predicate mismatch');out.push(row('edge'+(out.length+1),{source:present(x,allRefs(ar)),target:present(y,allRefs(br)),sourceLabel:c(ar,p.sourceLabel),targetLabel:c(br,p.targetLabel),squaredExact:present(metric.squaredExact,w),deltaExact:present(JSON.stringify(metric.deltaExact),w),distance:metric.distance===null?unknown('UNREPRESENTABLE_DISPLAY_DISTANCE',w):present(String(metric.distance),w),classification:present(classification,w)},unique(['CANDIDATE_REVIEW_ONLY',...ar.review,...br.review,...(b.registration?.fit?.approximate?['APPROXIMATE_RIGID_FIT']:[])]),unique([...ar.lineage,...br.lineage])));}
 return output(table(fields,out,base));
});
function csvValidate(p){keys(p,['columns','includeEvidence']);list(p.columns,1,128);check(typeof p.includeEvidence==='boolean','Explicit evidence selection');const all=new Set();for(const x of p.columns){keys(x,['field','label']);identifier(x.field);check(text(x.label,100)&&x.label.trim()&&!all.has(x.label)&&!['Review status','Source lineage','Cell witnesses'].includes(x.label),'Invalid output label');all.add(x.label);}}
const quote=x=>'"'+String(x??'').replaceAll('"','""')+'"';
const csvOp=op('macro.csv',[TABLE],'report.csv',csvValidate,async ([t],p)=>{
 p.columns.forEach(x=>getField(t,x.field));const head=p.columns.map(x=>x.label),rows=t.rows.map(r=>p.columns.map(x=>{const v=val(r,x.field);return Array.isArray(v)?v.join(' | '):v??''}).concat(p.includeEvidence?[r.review.join(' | '),r.lineage.join(' | '),stableJson(Object.fromEntries(p.columns.map(x=>[x.field,c(r,x.field)])))]:[]));if(p.includeEvidence)head.push('Review status','Source lineage','Cell witnesses');const csv=[head,...rows].map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';return {status:'REVIEW',data:{text:csv,sha:await hashBytes(csv),rowCount:rows.length,authority:AUTHORITY}};
});
export const macroRegistry=operatorRegistry([reportOperator,fromReport,transform,lookupText,join,resolveIdentity,selectRelationSide,group,groupEvidence,setDiff,compare,register,spatial,explode,coverage,candidateRows,csvOp]);
export const macroOperators=[...macroRegistry.values()].map(o=>({id:o.id,inputs:o.inputs,output:o.output,version:o.version}));
export const validateMacro=t=>validateTemplate(t,macroRegistry);
// Live, immutable engine results are receipts. JSON, hashes and caller-created
// objects are not receipts; a new process must rerun the unapproved recipe.
// Weak keys avoid retaining prior runs beyond the caller's live reference.
const issuedRuns=new WeakMap();
const contextBinding=s=>s.op==='macro.resolveIdentity'?s.params.conflictReview:undefined;
const recipeWithoutContext=t=>{const r=jsonCopy(t);for(const s of r.steps)if(s.op==='macro.resolveIdentity')delete s.params.conflictReview;return stableJson(r);};
const sameBinding=(a,b)=>stableJson(a??null)===stableJson(b??null);
function reviewAuthority(template,priorRun){
 const prior=priorRun&&issuedRuns.get(priorRun);
 const oldSteps=new Map(prior?.steps.map(s=>[s.id,s])??[]);
 const changed=template.steps.filter(s=>!sameBinding(contextBinding(s),contextBinding(oldSteps.get(s.id)??{})));
 return (s,p,ctx)=>{
  check(prior&&priorRun.status!=='CANCELLED','Verified prior macro run required for context acceptance');
  check(recipeWithoutContext(template)===recipeWithoutContext(prior),'Context review recipe changed; rerun before accepting');
  check(stableJson(ctx.inputHashes)===stableJson(priorRun.inputHashes),'Context review source inputs changed; rerun before accepting');
  check(changed.length===1&&!!contextBinding(changed[0]),'One context review stage change required');
  const rel=priorRun.outputs[s]?.data.relation,old=contextBinding(oldSteps.get(s)??{});
  check(rel&&rel.canAccept&&rel.complete&&rel.contextConflictsComplete,'Current complete prior context evidence required');
  check(p.sourceSha===rel.leftSha&&p.targetSha===rel.rightSha,'Stale context review; rerun before accepting');
  if(s!==changed[0].id){
   // An unchanged previously verified decision may carry forward only from
   // the live predecessor, with the same input/recipe custody.
   check(old&&sameBinding(old,p)&&rel.accepted.length>0,'Prior context decision not verified');return;
  }
  check(p.priorRunSha===priorRun.runSha,'Context review prior run digest mismatch');
  const pairKey=q=>stableJson([q.source,q.target]),previous=new Set(rel.accepted.map(pairKey)),eligible=new Set(rel.proposals.map(pairKey));
  check(eligible.size>previous.size,'No pending eligible context proposal');
  if(p.mode==='selected'){
   const requested=new Set(p.pairs.map(pairKey));
   check([...previous].every(k=>requested.has(k))&&requested.size===previous.size+1&&[...requested].every(k=>eligible.has(k)),'Select exactly one pending eligible fallback; retain prior selections');
  }
 };
}
export async function executeMacro(t,inputs,{priorRun,onStage,signal}={}){
 const template=validateMacro(t),hasReview=template.steps.some(s=>contextBinding(s));
 let registry=macroRegistry;
 if(hasReview){
  const authorize=reviewAuthority(template,priorRun);
  // The ordinary exported registry always refuses a bound review. A single
  // execution gets a private wrapper which can authorize only its exact stage.
  registry=new Map(macroRegistry);
  registry.set(resolveIdentity.id,Object.freeze({...resolveIdentity,async run(ts,p,o){if(p.conflictReview){authorize(o.stepId,p.conflictReview,o);return resolveIdentity.run(ts,p,{...o,[verifiedConflictReview]:true});}return resolveIdentity.run(ts,p,o);}}));
 }
 const result=await executeWorkflow(template,inputs,registry,{onStage,signal});
 issuedRuns.set(result,template);
 return result;
}
export function macroSpatialPairEvidence(a,b,p,source,target){const fa=axes(a,p.leftAxes),fb=axes(b,p.rightAxes);return inspectJoinPair(matcherDoc(a,'A',p.leftAxes),matcherDoc(b,'B',p.rightAxes),{id:'macro-spatial',source:'A',target:'B',cardinality:'1:1'},[{mode:'srss',tolerance:p.tolerance,A:{paths:p.leftAxes,unit:fa[0].unit},B:{paths:p.rightAxes,unit:fb[0].unit}}],source,target);}
export {tableSha};
