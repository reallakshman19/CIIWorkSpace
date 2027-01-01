// Field-driven correspondence candidates, never engineering or writer authority.
import {objectPair} from './core.mjs';
import {dynamicRecipeKey} from './dynamic-recipe.mjs';
const unitScale={mm:[1n,0],m:[1n,3],in:[254n,-1],ft:[3048n,-1],N:[1n,0],kN:[1n,3],Nm:[1n,0],kNm:[1n,3],unitless:[1n,0]};
const unitDimension=u=>['mm','m','in','ft'].includes(u)?'length':['N','kN'].includes(u)?'force':['Nm','kNm'].includes(u)?'moment':u==='unitless'?'unitless':null;
const MAX_HITS=20,MAX_COMPARISONS=1000000;
function decimal(token){
 if(typeof token!=='string'||token.length>256)return null;
 token=token.replace(/^([+-]?)\./,(_,sign)=>sign+'0.').replace(/\.(?=[eE]|$)/,'.0');
 const m=token.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
 if(!m||m[2].length+(m[3]?.length??0)>128)return null;
 const power=Number(m[4]??0)-(m[3]?.length??0);
 if(!Number.isInteger(power)||Math.abs(power)>512)return null;
 return {n:BigInt((m[1]==='-'?'-':'')+m[2]+(m[3]??'')),p:power};
}
const scale=(x,p)=>x.n*10n**BigInt(x.p-p);
const scalar=f=>f&&!f.arrayPath&&['string','number'].includes(f.type);
function numeric(f,unit){
 if(!scalar(f))return null;
 const x=decimal(f.type==='number'?f.lexeme:f.value.trim());
 if(!x)return null;
 const [n,p]=unitScale[unit];return {n:x.n*n,p:x.p+p};
}
function cell(x,t){
 const p=Math.min(x.p,t.p),n=scale(x,p),d=scale(t,p),q=n/d;
 return n<0n&&n%d!==0n?q-1n:q;
}
function metric(a,b,t){
 const p=Math.min(t.p,...a.map(x=>x.p),...b.map(x=>x.p));
 const d2=a.reduce((s,x,i)=>{const d=scale(x,p)-scale(b[i],p);return s+d*d},0n);
 const bound=scale(t,p);
 // Exact comparison including boundary; display rounding has no authority.
 if(d2>bound*bound)return null;
 const digits=d2.toString(),exp=digits.length-1+2*p;
 const distance=d2===0n?0:Math.sqrt(Number(digits[0]+'.'+digits.slice(1,16)))*10**(exp/2);
 return {distance:Number.isFinite(distance)?distance:null,squaredExact:digits+'e'+(2*p),highConfidence:4n*d2<=bound*bound};
}
function validateSide(doc,type,side,mode,dimension,report=false){
 if(!side||!Array.isArray(side.paths)||side.paths.length<1||side.paths.length>(mode==='string'?4:dimension)||mode!=='string'&&side.paths.length!==dimension)throw Error('Select the required key fields on both sides');
 if(side.paths.some(p=>typeof p!=='string'||!type.fields.has(p))||mode!=='string'&&new Set(side.paths).size!==side.paths.length)throw Error('Missing, unknown or duplicated key field');
 if(mode!=='string'){
  if(!Object.hasOwn(unitScale,side.unit)||!report&&!['mm','m','in','ft','unitless'].includes(side.unit)||dimension===3&&unitDimension(side.unit)!=='length')throw Error('Choose explicit compatible units');
  return {...side,unit:side.unit};
 }
 if(typeof side.separator!=='string'||side.separator.length>40||typeof side.pattern!=='string'||side.pattern.length>200||!Number.isInteger(side.group)||side.group<0||side.group>20)throw Error('Invalid string key transform');
 let regex=null;try{if(side.pattern)regex=new RegExp(side.pattern,side.ignoreCase?'i':'')}catch{throw Error('Invalid regular expression')}
 return {...side,regex};
}
function signature(o,side,mode){
 const fs=side.paths.map(p=>o.fields.get(p));if(fs.some(f=>!scalar(f)))return {error:'MISSING_OR_ORDINAL_KEY'};
 const raw=fs.map(f=>f.type==='number'?f.lexeme:f.value);
 if(mode!=='string'){
  const values=fs.map(f=>numeric(f,side.unit));return values.every(Boolean)?{raw,values}:{error:'NONDECIMAL_KEY',raw};
 }
 if(raw.some(x=>typeof x!=='string'||x.length>2048))return {error:'KEY_TOO_LONG',raw};
 let key=raw.map(x=>side.trim?x.trim():x).join(side.separator);
 if(key.length>4096)return {error:'KEY_TOO_LONG',raw};
 if(side.regex){const m=side.regex.exec(key);if(!m||m[side.group]===undefined)return {error:'REGEX_NO_MATCH',raw};key=m[side.group];}
 if(side.ignoreCase)key=key.toLowerCase();
 if(!key.length||raw.some(x=>!x.trim()))return {error:'EMPTY_KEY',raw};
 return {raw,key};
}
function neighbors(c){
 if(c.length===1)return [-1n,0n,1n].map(i=>[c[0]+i]);
 const out=[];for(const i of [-1n,0n,1n])for(const j of [-1n,0n,1n])for(const k of [-1n,0n,1n])out.push([c[0]+i,c[1]+j,c[2]+k]);return out;
}
export function dynamicCandidates(a,b,rule,recipe,prior=[]){
 const ta=a.types.get(rule?.source),tb=b.types.get(rule?.target);
 if(!ta||!tb||rule.cardinality!=='1:1')throw Error('Select a reviewed 1:1 object type rule');
 const mode=recipe?.mode,dim=mode==='srss'?3:1;
 if(!['string','numeric','srss'].includes(mode))throw Error('Select key comparison mode');
 const sa=validateSide(a,ta,recipe.A,mode,dim),sb=validateSide(b,tb,recipe.B,mode,dim);
 const tol=mode==='string'?null:decimal(recipe.tolerance);
 if(mode!=='string'&&(!tol||tol.n<=0n||unitDimension(sa.unit)!==unitDimension(sb.unit)))throw Error('Use a positive tolerance and compatible units');
 const index=new Map(),invalidTarget=[],rows=[],targetCounts=new Map(),usedA=new Map(prior.map(p=>[p.source,p.target])),usedB=new Map(prior.map(p=>[p.target,p.source]));
 for(const k of tb.objects){
  const o=b.objects.get(k),s=signature(o,sb,mode);
  if(s.error){invalidTarget.push({target:k,reason:s.error,raw:s.raw});continue;}
  const key=mode==='string'?s.key:s.values.map(x=>cell(x,tol)).join(',');if(!index.has(key))index.set(key,[]);index.get(key).push({target:k,...s});
 }
 let budget=MAX_COMPARISONS;
 for(const k of ta.objects){
  const o=a.objects.get(k),s=signature(o,sa,mode),hits=[];let count=0;
  if(s.error){rows.push({source:k,raw:s.raw,status:s.error,hits,hitCount:0});continue;}
  const blocks=mode==='string'?[s.key]:neighbors(s.values.map(x=>cell(x,tol))).map(x=>x.join(','));
  for(const block of blocks)for(const z of index.get(block)??[]){
   if(--budget<0)throw Error('Candidate density limit; use more discriminating keys or lower tolerance');
   const evidence=mode==='string'?{distance:0,highConfidence:true}:metric(s.values,z.values,tol);
   if(evidence===null)continue;
   count++;targetCounts.set(z.target,(targetCounts.get(z.target)??0)+1);
   if(hits.length<MAX_HITS)hits.push({target:z.target,raw:z.raw,key:z.key,...evidence});
  }
  hits.sort((x,y)=>(x.distance??Infinity)-(y.distance??Infinity)||x.target.localeCompare(y.target));
  rows.push({source:k,raw:s.raw,key:s.key,hits,hitCount:count,status:count===0?'UNMAPPED':count===1?'CANDIDATE_REVIEW':'AMBIGUOUS'});
 }
 for(const row of rows)if(row.status==='CANDIDATE_REVIEW'){
  const target=row.hits[0].target;
  row.baseStatus=targetCounts.get(target)>1?'AMBIGUOUS_TARGET_REUSE':'CANDIDATE_REVIEW';
  if(usedA.get(row.source)===target&&usedB.get(target)===row.source)row.status='ALREADY_CONFIRMED';
  else if(usedA.has(row.source)||usedB.has(target))row.status='EXISTING_MAPPING_CONFLICT';
  else if(targetCounts.get(target)>1)row.status='AMBIGUOUS_TARGET_REUSE';
 }
 return {schema:'CIIWorkSpace.DynamicConnector/1',aSha:a.sha,bSha:b.sha,rule:rule.id,ruleScope:[rule.source,rule.target,rule.cardinality],recipe:structuredClone(recipe),recipeKey:dynamicRecipeKey(recipe),rows,invalidTarget,authority:'CANDIDATE_EVIDENCE_ONLY'};
}
// Separate report-only AND join: select the smallest COMPLETE index bucket,
 // then evaluate every predicate, never intersect the truncated display hits.
export function multiJoinCandidates(a,b,rule,recipes,{graph=false}={}){
 const ta=a.types.get(rule.source),tb=b.types.get(rule.target);
 if(!ta||!tb||rule.cardinality!=='1:1'||!Array.isArray(recipes)||recipes.length<1||recipes.length>6)throw Error('Select 1–6 join rules');
 const plans=recipes.map(recipe=>{
  const mode=recipe.mode,dim=mode==='srss'?3:1;
  if(!['string','numeric','srss'].includes(mode))throw Error('Invalid join mode');
  const sa=validateSide(a,ta,recipe.A,mode,dim,true),sb=validateSide(b,tb,recipe.B,mode,dim,true),tol=mode==='string'?null:decimal(recipe.tolerance);
  if(mode!=='string'&&(!tol||tol.n<=0n||unitDimension(sa.unit)!==unitDimension(sb.unit)))throw Error('Use a positive tolerance and compatible units');
  const sigA=new Map(ta.objects.map(k=>[k,signature(a.objects.get(k),sa,mode)])),sigB=new Map(tb.objects.map(k=>[k,signature(b.objects.get(k),sb,mode)])),index=new Map();
  for(const [k,s] of sigB)if(!s.error){const key=mode==='string'?s.key:s.values.map(x=>cell(x,tol)).join(',');if(!index.has(key))index.set(key,[]);index.get(key).push(k);}
  return {mode,tol,sigA,sigB,buckets(s){return (mode==='string'?[s.key]:neighbors(s.values.map(x=>cell(x,tol))).map(x=>x.join(','))).map(k=>index.get(k)??[]);},evaluate(x,y){if(y.error)return null;return mode==='string'?(x.key===y.key?{distance:0,highConfidence:true}:null):metric(x.values,y.values,tol);}};
 });
 const invalidTarget=[],invalidSource=[],rows=[],counts=new Map(),allTargets=new Set(),uncertainA=new Set(),uncertainB=new Set(),adjacency=graph?[]:null;let budget=MAX_COMPARISONS,limited=false;
 for(const k of tb.objects){const errors=plans.flatMap((p,i)=>p.sigB.get(k).error?[{rule:i+1,reason:p.sigB.get(k).error}]:[]);if(errors.length)invalidTarget.push({target:k,reason:'INVALID_JOIN_KEY',errors});}
 for(const k of ta.objects){
  const signs=plans.map(p=>p.sigA.get(k)),errors=signs.flatMap((s,i)=>s.error?[{rule:i+1,reason:s.error}]:[]),hits=[];
  if(errors.length)invalidSource.push(k);if(errors.length||limited){rows.push({source:k,errors,status:limited?'CANDIDATE_DENSITY_REVIEW':'INVALID_JOIN_KEY',hits,hitCount:0});continue;}
  const blocks=plans.map((p,i)=>p.buckets(signs[i])).sort((x,y)=>x.reduce((n,z)=>n+z.length,0)-y.reduce((n,z)=>n+z.length,0))[0];let count=0;
  scan:for(const block of blocks)for(const target of block){
   if((budget-=plans.length)<0){limited=true;break scan;}
   const evidence=[];for(let i=0;i<plans.length;i++){const p=plans[i],y=p.sigB.get(target),x=signs[i],e=p.evaluate(x,y);if(!e)break;evidence.push({rule:i+1,sourceRaw:x.raw,targetRaw:y.raw,...(p.mode==='string'?{sourceKey:x.key,targetKey:y.key}:{}),...e});}
   if(evidence.length!==plans.length)continue;
   count++;if(adjacency)adjacency.push([k,target]);counts.set(target,(counts.get(target)??0)+1);allTargets.add(target);
   if(hits.length<MAX_HITS)hits.push({target,rules:evidence,highConfidence:evidence.every(e=>e.highConfidence)});
  }
  rows.push({source:k,hits,hitCount:count,status:limited?'CANDIDATE_DENSITY_REVIEW':count===0?'UNMAPPED':count===1?'CANDIDATE_REVIEW':'AMBIGUOUS'});
 }
 // A malformed key is unknown, not a known mismatch. Compare every other
 // available predicate to scope the warning; no hypothetical pair is approved.
 // Bound this pass with the same budget. Known mismatch excludes a possibility.
 function possible(source,target){if((budget-=plans.length)<0){limited=true;return;}
  for(const p of plans){const x=p.sigA.get(source),y=p.sigB.get(target);if(!x.error&&!y.error&&!p.evaluate(x,y))return;}
  uncertainA.add(source);uncertainB.add(target);
 }
 if(!limited){outer:for(const source of invalidSource)for(const target of tb.objects){possible(source,target);if(limited)break outer;}}
 if(!limited){const invalidA=new Set(invalidSource);outer:for(const {target} of invalidTarget)for(const source of ta.objects){if(invalidA.has(source))continue;possible(source,target);if(limited)break outer;}}
 for(const row of rows)if(limited)row.status='CANDIDATE_DENSITY_REVIEW';else if(row.status==='CANDIDATE_REVIEW'&&counts.get(row.hits[0].target)>1)row.status='AMBIGUOUS_TARGET_REUSE';else if(['UNMAPPED','CANDIDATE_REVIEW'].includes(row.status)&&(uncertainA.has(row.source)||row.hits.some(h=>uncertainB.has(h.target))))row.status='INCOMPLETE_JOIN_EVIDENCE';
 return {schema:'CIIWorkSpace.ReportMultiJoin/1',aSha:a.sha,bSha:b.sha,rule:rule.id,recipes:structuredClone(recipes),combine:'AND',rows,invalidTarget,matchedTargetIds:[...allTargets],uncertainTargetIds:[...uncertainB],...(graph?{graph:{edges:adjacency,reverseCounts:[...counts],complete:!limited}}:{}),limited,authority:'CANDIDATE_EVIDENCE_ONLY'};
}
// Inspector evaluates the exact same signatures / metric against a chosen
// pair, including failed predicates. It never changes the candidate graph.
export function inspectJoinPair(a,b,rule,recipes,source,target){
 const ta=a.types.get(rule.source),tb=b.types.get(rule.target);
 if(!ta?.objects.includes(source)||!tb?.objects.includes(target))throw Error('Unknown report pair');
 return recipes.map((recipe,i)=>{
  const mode=recipe.mode,dim=mode==='srss'?3:1,sa=validateSide(a,ta,recipe.A,mode,dim,true),sb=validateSide(b,tb,recipe.B,mode,dim,true);
  const x=signature(a.objects.get(source),sa,mode),y=signature(b.objects.get(target),sb,mode),base={rule:i+1,mode,sourceRaw:x.raw??null,targetRaw:y.raw??null};
  if(x.error||y.error)return {...base,status:'REVIEW',sourceReason:x.error??null,targetReason:y.error??null};
  if(mode==='string')return {...base,status:x.key===y.key?'MATCH':'MISMATCH',sourceKey:x.key,targetKey:y.key,resultType:'TEXT'};
  const t=decimal(recipe.tolerance),p=Math.min(t.p,...x.values.map(v=>v.p),...y.values.map(v=>v.p));
  const delta=x.values.map((v,i)=>scale(y.values[i],p)-scale(v,p)),d2=delta.reduce((sum,v)=>sum+v*v,0n),bound=scale(t,p);
  const digits=d2.toString(),dist=d2===0n?0:Math.sqrt(Number(digits[0]+'.'+digits.slice(1,16)))*10**((digits.length-1+2*p)/2);
  return {...base,resultType:'NUMERIC',status:d2<=bound*bound?'MATCH':'MISMATCH',unitA:sa.unit,unitB:sb.unit,tolerance:recipe.tolerance,deltaExact:delta.map(v=>v.toString()+'e'+p),squaredExact:d2.toString()+'e'+(2*p),distance:Number.isFinite(dist)?dist:null};
 });
}
// Compare the displayed evidence, not just a source key. Occupancy is checked
// separately against current reviewed pairs (a removed pair can be reviewed again).
function rowEvidence(row){
 const hit=row?.hits?.[0];
 if(row?.status==='USER_EXCLUDED'||row?.baseStatus!=='CANDIDATE_REVIEW'||row.hitCount!==1||row.hits.length!==1||!hit)return null;
 return JSON.stringify([row.source,row.raw,row.key,hit.target,hit.raw,hit.key,hit.distance,hit.squaredExact,hit.highConfidence]);
}
export function approveDynamic(a,b,rule,result,selections,prior=[]){
 if(result?.aSha!==a.sha||result?.bSha!==b.sha||result?.rule!==rule.id||JSON.stringify(result?.ruleScope)!==JSON.stringify([rule.source,rule.target,rule.cardinality]))throw Error('Candidate revision changed; recompute');
 if(result.schema!=='CIIWorkSpace.DynamicConnector/1'||result.authority!=='CANDIDATE_EVIDENCE_ONLY'||result.recipeKey!==dynamicRecipeKey(result.recipe??{}))
  throw Error('Only unique, current candidates may be confirmed; recipe or receipt changed; recompute');
 // Re-evaluate current recipe and occupancy against actual documents.
 const fresh=dynamicCandidates(a,b,rule,result.recipe,prior),bySource=new Map(fresh.rows.map(r=>[r.source,r])),displayed=new Map(),seen=new Set(),out=[...prior];
 for(const row of result.rows??[]){
  if(displayed.has(row.source))throw Error('Duplicate displayed candidate; recompute');
  displayed.set(row.source,row);
 }
 for(const selection of selections){
  // Source-key callers remain supported, but must still present the original displayed evidence.
  const k=typeof selection==='string'?selection:selection?.source;
  const row=bySource.get(k),shown=displayed.get(k);
  if(!row||row.status!=='CANDIDATE_REVIEW'||seen.has(k))throw Error('Only unique, conflict-free candidates may be confirmed');
  const hit=row.hits[0];
  if(!rowEvidence(shown)||rowEvidence(shown)!==rowEvidence(row)||typeof selection!=='string'&&selection?.target!==hit.target)
   throw Error('Displayed candidate changed; review the current source and target before confirming');
  seen.add(k);const p=objectPair(a,b,rule,k,hit.target,out);
  out.push({...p,dynamicEvidence:{recipe:fresh.recipe,recipeKey:fresh.recipeKey,sourceRaw:row.raw,targetRaw:hit.raw,sourceKey:row.key,targetKey:hit.key,distance:hit.distance,squaredExact:hit.squaredExact,highConfidence:hit.highConfidence,aSha:a.sha,bSha:b.sha}});
 }
 return out;
}
