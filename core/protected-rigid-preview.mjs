import {admittedProfile} from '../vendor/topofix/modules/native-dialect.mjs';
// Bounded native V11 protected-rigid transaction. No coordinate moves,
// new physical nodes, branch creation, or implicit mass/COG assumption.
// Only explicit provisional uniform-length allocation; new revision remains HOLD.
import {inspectNativeProfile,parseSections,shaText} from './native-profile.mjs';
import {topologyReview} from '../vendor/topofix/modules/topology-resolver.mjs';
const must=(v,m)=>{if(!v)throw Error(m)},eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const protSet=new Set([0,1,2,8,12,13,14]),protectedEl=e=>e.pointers.some((v,i)=>v>0&&protSet.has(i)),onlyRigid=e=>e.pointers[1]>0&&!e.pointers.some((v,i)=>i!==1&&protSet.has(i)&&v>0);
const field=(s,k,v)=>{const i=2+13*k; must(s.length>=i+13&&String(v).length<=13,'Native fixed column width');return s.slice(0,i)+String(v).padStart(13,' ')+s.slice(i+13)};
const real=v=>Number.isInteger(v)?v.toFixed(3):v.toFixed(4);
const integers=s=>s.trim().split(/\s+/).every(x=>/^\d+$/.test(x));
const values=s=>s.trim().split(/\s+/).map(x=>Number(x.replace(/[dD]/g,'E')));
const keyRef=r=>JSON.stringify([r.family,r.pointer,r.slot,r.role,r.node,r.raw_type,r.raw_gap,r.raw_friction,r.raw_stiffness]);
const pair=(a,b)=>a===b;
function namedSlots(e){return [[e.from,e.fromName,'FROM'],[e.to,e.toName,'TO']].filter(x=>x[1])}
function nameSet(model){return [...new Set(model.elements.flatMap(e=>namedSlots(e).map(([n,text])=>n+'|'+text)))].sort()}
function ownerByElement(n){const result=new Map();for(const o of n.owners){if(!result.has(o.element))result.set(o.element,[]);result.get(o.element).push(o)}return result}
function makePlan(n,report,g){
 must(g.kind==='COMPONENT_SUPERPOSITION_OVERLAP_REVIEW'&&g.elements.length<=16&&g.intervals.length===g.elements.length,'Bounded equal-row-count superposition required');
 const eMap=new Map(g.elements.map(i=>[i,n.elements[i]])),owners=ownerByElement(n),xyz=new Map(n.nodes.map(z=>[z.id,z.xyz]));
 const rawParts=g.intervals.map(p=>({...p,x:String(p.from),y:String(p.to)}));must(rawParts.every((p,i)=>xyz.has(p.x)&&xyz.has(p.y)&&p.x!==p.y&&(!i||rawParts[i-1].y===p.x)),'Noncontiguous station path');
 let station=[rawParts[0].x,...rawParts.map(p=>p.y)];must(new Set(station).size===station.length,'Repeated station in candidate');
 const protectedRows=[...eMap.values()].filter(protectedEl),plain=[...eMap.values()].filter(e=>!protectedEl(e));must(plain.length>0&&plain.length<=8,'Bounded plain row reuse required');
 const directions=protectedRows.map(e=>Math.sign(station.indexOf(e.to)-station.indexOf(e.from)));must(directions.length&&directions.every(d=>d===directions[0]&&d!==0),'Protected orientation conflict');
 const parts=directions[0]===1?rawParts:rawParts.slice().reverse().map(p=>({...p,x:p.y,y:p.x}));station=[parts[0].x,...parts.map(p=>p.y)];
 const covered=new Map(),occlusion=[];
 for(const p of parts){const ids=p.component_candidates??[];must(ids.every(i=>eMap.has(i)&&protectedEl(eMap.get(i))),'Invalid protected candidate');
  if(ids.length===0){p.winner=null;continue}
  if(ids.length===1)p.winner=ids[0];else{const exact=ids.filter(i=>{const e=eMap.get(i);return e.from===p.x&&e.to===p.y});
   must(ids.length===2&&exact.length===1&&ids.every(i=>onlyRigid(eMap.get(i))),'Protected overlap not uniquely resolved by complete rigid footprint');p.winner=exact[0];
   const losing=ids.find(i=>i!==p.winner);occlusion.push({retained:p.winner,trimmed:losing,from:p.x,to:p.y});
  }
  if(!covered.has(p.winner))covered.set(p.winner,[]);covered.get(p.winner).push(p)
 }
 const allocations=[],split=[],shortened=[];
 const props=(e)=>({od:e.od,wall:e.wall});
 const delta=(x,y)=>xyz.get(y).map((v,i)=>v-xyz.get(x)[i]);
 const len=(x,y)=>dist(xyz.get(x),xyz.get(y));
 function protectRow(e,p){return {element:e.index,from:p.x,to:p.y,source:e.index,od:e.od,wall:e.wall,kind:'PROTECTED',delta:delta(p.x,p.y)}}
 for(const e of protectedRows){let ps=covered.get(e.index)??[];must(ps.length,'A protected component would disappear');
  if(ps.length===1&&ps[0].x===e.from&&ps[0].y===e.to){allocations.push(protectRow(e,ps[0]));continue}
  must(onlyRigid(e)&&(owners.get(e.index)??[]).every(o=>o.family==='RIGID'),'Only owner-exclusive RIGID may change span');
  const occluded=occlusion.some(o=>o.trimmed===e.index);
  if(occluded){const first=ps[0];must(first.x===e.from&&ps.length===2&&ps[0].y!==ps[1].x&&ps[1].y===e.to,'Overlapping rigid needs explicit more complex allocation');
   must(station.indexOf(first.y)+1===station.indexOf(ps[1].x),'Occluded rigid contains more than one exact competing component');
   allocations.push(protectRow(e,first));ps[1].winner=null;ps[1].releasedBy=e.index;
   shortened.push({element:e.index,pointer:e.pointers[1],oldSpan:[e.from,e.to],newSpan:[first.x,first.y],weightPolicy:'KEEP_ORIGINAL_RIGID_WEIGHT_REVIEW_ONLY',oldLengthMm:len(e.from,e.to),newLengthMm:len(first.x,first.y)});
  }else{
   must(ps.length===2&&ps[0].x===e.from&&ps[1].y===e.to&&ps[0].y===ps[1].x,'Rigid split must partition original span once');
   const interior=ps[0].y,refs=report.node_references.filter(r=>String(r.node)===interior&&r.role!=='CNODE');must(refs.length,'Split station requires exact retained node reference');
   const l1=len(ps[0].x,ps[0].y),l2=len(ps[1].x,ps[1].y),l0=len(e.from,e.to);
   must(l1>0&&l2>0&&Math.abs(l1+l2-l0)<.01,'Rigid split not collinear within qualified length bound');
   const owner=(owners.get(e.index)??[]).find(o=>o.family==='RIGID');must(owner?.rawRows.length===1,'Rigid payload not one native row');
   const r=values(owner.rawRows[0]),w=Math.round(r[0]*1e5);must(r.length===2&&Number.isSafeInteger(w)&&w>=0&&Math.abs(w/1e5-r[0])<1e-8,'Rigid weight precision/record unsupported');
   const w1=Math.round(w*l1/(l1+l2)),w2=w-w1;must(w1>=0&&w2>=0,'Weight split out of range');
   allocations.push({...protectRow(e,ps[0]),kind:'RIGID_SPLIT_FIRST'});ps[1].splitSource=e.index;
   split.push({element:e.index,pointer:owner.pointer,station:interior,first:[ps[0].x,ps[0].y],second:[ps[1].x,ps[1].y],oldWeight:r[0],firstWeight:w1/1e5,secondWeight:w2/1e5,rawWeightUnits:w,rawType:r[1],weightPolicy:'PROVISIONAL_UNIFORM_LENGTH_ALLOCATION_REVIEW_ONLY',lengthsMm:[l1,l2],sourceRaw:owner.rawRows[0]});
  }
 }
 must(split.length===1,'Exactly one interior rigid split per bounded transaction');
 const used=new Set(allocations.map(a=>a.from+'|'+a.to)),free=parts.filter(p=>!used.has(p.x+'|'+p.y));must(free.length===plain.length,'Protected split must reuse existing carrier row, never create/delete an element');
 const fixedByPart=new Map(allocations.map(a=>[a.from+'|'+a.to,a])),aliasCandidates=[];
 const rawSame=(a,b,skip=5)=>eq(a.rawFields.slice(skip),b.rawFields.slice(skip))&&eq(a.metadata,b.metadata)&&a.resolvedProperties.materialId===b.resolvedProperties.materialId;
 function portAt(a,node){const source=eMap.get(a.source);if(source.pointers[12]>0&&node===a.to){const o=(owners.get(source.index)??[]).find(o=>o.family==='REDUCERS'),r=values(o.rawRows[0]);return {od:r[0],wall:r[1]}}return props(source)}
 const lookup=plain.map(e=>{
  const os=owners.get(e.index)??[];must(os.every(o=>['RESTRANT','NODENAME'].includes(o.family)),'Reused carrier has unsupported semantic payload');
  const refs=os.flatMap(o=>report.node_references.filter(r=>r.family===o.family&&r.pointer===o.pointer&&r.role!=='CNODE').map(r=>String(r.node)));
  return free.map((p,j)=>{if(!refs.every(r=>[p.x,p.y].includes(r)))return null;
   let aliases=[];for(const [node,text,role]of namedSlots(e)){if((role==='FROM'?p.x:p.y)===node)continue;const duplicate=[...eMap.values()].filter(z=>z.index!==e.index&&namedSlots(z).some(x=>x[0]===node&&x[1]===text)&&allocations.some(a=>a.element===z.index&&a.from===z.from&&a.to===z.to));if(duplicate.length!==1||namedSlots(e).length!==1)return null;const o=os.find(x=>x.family==='NODENAME');if(!o||n.owners.filter(x=>x.family==='NODENAME'&&x.pointer===o.pointer).length!==1)return null;aliases.push({element:e.index,pointer:o.pointer,retainedPointer:duplicate[0].pointers[11],retainedElement:duplicate[0].index,node,text,raw:o.rawRows[0]})}
   let source,kind;
   if(p.splitSource!=null){source=eMap.get(p.splitSource);kind='RIGID_SPLIT_SECOND';if(!rawSame(e,source,7))return null}
   else if(p.releasedBy!=null){const idx=parts.indexOf(p),left=parts[idx-1],right=parts[idx+1],a=left&&fixedByPart.get(left.x+'|'+left.y),b=right&&fixedByPart.get(right.x+'|'+right.y);if(!a||!b)return null;const pa=portAt(a,p.x),pb=portAt(b,p.y);if(!eq(pa,pb)||!eq(props(e),pa))return null;source=e;kind='RELEASED_PLAIN_INTERVAL'}
   else {source=eMap.get(p.selected_element);kind='PLAIN_ALLOCATION';if(!source||protectedEl(source)||!rawSame(e,source))return null}
   const d=delta(p.x,p.y);if(Math.hypot(...d)<=0)return null;
   const score=Number(e.index===source.index)*2+Number(e.from===p.x)*3+Number(e.to===p.y)*3;
   return {j,score,element:e.index,source:source.index,from:p.x,to:p.y,od:source.od,wall:source.wall,delta:d,kind,aliases,retainedRefs:refs};
  }).filter(Boolean)
 });
 let best=null,score=-Infinity,ties=0;function visit(i,used,arr,s){if(i===plain.length){if(s>score){best=arr.slice();score=s;ties=1}else if(s===score)ties++;return}for(const c of lookup[i])if(!used.has(c.j)){used.add(c.j);arr.push(c);visit(i+1,used,arr,s+c.score);arr.pop();used.delete(c.j)}}visit(0,new Set(),[],0);must(best&&ties===1,'No unique pointer-preserving protected split allocation');
 for(const a of best){allocations.push(a);aliasCandidates.push(...a.aliases)}
 must(aliasCandidates.length<=1,'Multiple name alias removals need separate review');
 const second=best.find(a=>a.kind==='RIGID_SPLIT_SECOND');must(second&&second.source===split[0].element,'Second rigid child missing');split[0].secondElement=second.element;
 return {allocations,split:split[0],shortened,aliases:aliasCandidates,occlusion}
}
export async function protectedRigidPreview(text,report,candidate,{sourceSha,diagnose,options={},massPolicy,reviewed}={}){
 must(reviewed===true&&massPolicy==='PROVISIONAL_UNIFORM_LENGTH_ALLOCATION_REVIEW_ONLY','Select explicit provisional uniform-length mass policy before preview');
 const sha=await shaText(text);must(sha===sourceSha&&sha===report.input_sha256,'Stale source');const n=inspectNativeProfile(text);must(n.ok&&n.geometryOk&&admittedProfile(report,n.profile),'Native V11/V14 admitted input required');
 const plan=makePlan(n,report,candidate),p=parseSections(text),start=p.headers.get('ELEMENTS')+1,ctl=p.headers.get('CONTROL')+1,rid=p.headers.get('RIGID')+1,ni=p.headers.get('NODENAME')+1;
 must(start>0&&ctl>0&&rid>0&&ni>0&&rid>ni,'Native section order unsupported');
 const iel=(e,j)=>{const b=start+e.index*15;const offset=integers(p.lines[b+12])&&integers(p.lines[b+13])&&integers(p.lines[b+14])?12:9;return b+offset+Math.floor(j/6)};
 const alias=plan.aliases[0],newRigid=n.counts[7]+1,s=plan.split,actions=[];
 for(const a of plan.allocations){const e=n.elements[a.element];if(a.from===e.from&&a.to===e.to&&a.od===e.od&&a.wall===e.wall&&a.kind!=='RIGID_SPLIT_SECOND')continue;
  let row=p.lines[start+e.index*15];for(const [k,v] of [[0,Number(a.from).toFixed(3)],[1,Number(a.to).toFixed(3)],...a.delta.map((v,i)=>[i+2,(Math.abs(v)<.00005?0:v).toFixed(4)]),...(a.od!==e.od?[[5,a.od.toFixed(4)]]:[])])row=field(row,k,v);p.lines[start+e.index*15]=row;
  if(a.wall!==e.wall)p.lines[start+e.index*15+1]=field(p.lines[start+e.index*15+1],0,a.wall.toFixed(5));
  if(a.kind==='RIGID_SPLIT_SECOND'){const ii=iel(e,1);p.lines[ii]=field(p.lines[ii],1,String(newRigid))}
  actions.push({...a,oldNodes:[e.from,e.to],newNodes:[a.from,a.to],oldOD:e.od,oldWT:e.wall,type:a.kind});
 }
 if(alias){must(alias.pointer!==alias.retainedPointer,'Alias self-reference');alias.retainedPointerAfter=alias.retainedPointer-(alias.retainedPointer>alias.pointer?1:0);alias.reindexedPointers=n.owners.filter(o=>o.family==='NODENAME'&&o.pointer>alias.pointer).map(o=>({element:o.element,oldPointer:o.pointer,newPointer:o.pointer-1,raw:o.rawRows[0]}));for(const e of n.elements){const q=e.pointers[11];if(q>=alias.pointer){const ii=iel(e,11);p.lines[ii]=field(p.lines[ii],5,String(q===alias.pointer?0:q-1))}}p.lines[ctl]=field(p.lines[ctl],3,String(n.counts[3]-1))}
 p.lines[ctl+1]=field(p.lines[ctl+1],1,String(newRigid));
 p.lines[rid+s.pointer-1]=field(s.sourceRaw,0,s.firstWeight.toFixed(5));p.lines.splice(rid+n.counts[7],0,field(s.sourceRaw,0,s.secondWeight.toFixed(5)));if(alias)p.lines.splice(ni+alias.pointer-1,1);
 const output=p.lines.join(p.eol),nn=inspectNativeProfile(output),post=diagnose(output);must(nn.ok&&nn.geometryOk&&nn.profile===n.profile&&admittedProfile(post,n.profile),'Independent postimage admission failed');
 must(nn.nodes.length===n.nodes.length&&nn.elements.length===n.elements.length&&nn.frames.length===n.frames.length,'Physical graph cardinality changed');const nodes=new Map(nn.nodes.map(z=>[z.id,z.xyz]));must(n.nodes.every(z=>nodes.has(z.id)&&dist(z.xyz,nodes.get(z.id))<1e-6),'Source physical node moved');
 must(eq(n.seeds,nn.seeds),'Seed custody changed');must(eq(nameSet(n),nameSet(nn)),'Physical node-name meaning changed');must(eq(report.node_references.map(keyRef).sort(),post.node_references.map(keyRef).sort()),'Pointer semantic references changed');
 const beforeSec=parseSections(text).sections,afterSec=parseSections(output).sections;for(const [k,rows]of beforeSec)if(!['ELEMENTS','CONTROL','RIGID','NODENAME'].includes(k))must(eq(rows,afterSec.get(k)),'Non-target section changed: '+k);
 const afterOwners=new Map(nn.owners.map(o=>[o.family+'|'+o.pointer+'|'+o.element,o]));for(const old of n.owners){if(alias&&old.family==='NODENAME'&&old.pointer===alias.pointer)continue;const q=alias&&old.family==='NODENAME'&&old.pointer>alias.pointer?old.pointer-1:old.pointer,neo=afterOwners.get(old.family+'|'+q+'|'+old.element);must(neo,'Lost or moved owner '+old.family+' '+old.pointer);if(!(old.family==='RIGID'&&old.pointer===s.pointer))must(eq(old.rawRows,neo.rawRows),'Raw owner payload changed '+old.family+' '+old.pointer)}
 must(nn.owners.length===n.owners.length+1-(alias?1:0),'Unexpected owner count');const first=afterOwners.get('RIGID|'+s.pointer+'|'+s.element),second=afterOwners.get('RIGID|'+newRigid+'|'+s.secondElement);must(first&&second,'Split rigid ownership absent');
 const w1=values(first.rawRows[0]),w2=values(second.rawRows[0]);must(Math.round(w1[0]*1e5)+Math.round(w2[0]*1e5)===s.rawWeightUnits&&w1[1]===s.rawType&&w2[1]===s.rawType,'Rigid weight or type custody failed');
 const oldT=topologyReview(report,text,options),newT=topologyReview(post,output,options);must(oldT.complete&&newT.complete,'Topology proof incomplete');const fKey=f=>JSON.stringify([f.kind,f.elements,f.nodes,f.node]),oldOver=new Set(oldT.interval.findings.map(fKey)),oldFold=new Set(report.issues.filter(f=>String(f.kind).includes('FOLD')).map(fKey));must(newT.interval.findings.every(f=>oldOver.has(fKey(f)))&&post.issues.filter(f=>String(f.kind).includes('FOLD')).every(f=>oldFold.has(fKey(f))),'New overlap/fold introduced');
 must(newT.interval.findings.length<oldT.interval.findings.length,'No overlap reduction');
 return {status:'PROTECTED_RIGID_REVIEW_PREVIEW',kind:'protected-rigid-review',source_sha256:sha,post_sha256:await shaText(output),output_text:output,actions,split:{...s,newPointer:newRigid},shortened:plan.shortened,aliases:plan.aliases,occlusion:plan.occlusion,engineeringHold:true,write_authority:'REVIEW_ONLY',basis:'Original rigid total weight conserved; provisional uniform length split; shortened rigid retains entire original weight. Actual mass/COG and native engineering validation required.'}
}
