import {admittedProfile} from '../vendor/topofix/modules/native-dialect.mjs';
import {allocateComponentPriority} from './component-allocation-preview.mjs';
// Bounded explicit review writer for existing M11/M12 spatial station
// candidates and M15 isolated OD outlier. No general superposition writer.
import {topologyReview} from '../vendor/topofix/modules/topology-resolver.mjs';
import {shaText,inspectNativeProfile,parseSections} from './native-profile.mjs';
const must=(ok,m)=>{if(!ok)throw Error(m)},fmt=v=>Number.isInteger(v)?v.toFixed(3):v.toFixed(4);
function patch(row,k,v){const st=2+k*13;must(row.length>=st+13&&String(v).length<=13,'Native real field width');return row.slice(0,st)+String(v).padStart(13,' ')+row.slice(st+13)}
const refSig=r=>JSON.stringify([r.family,r.pointer,r.slot,r.role,r.node,r.raw_type,r.raw_gap,r.raw_friction,r.raw_stiffness]);
export async function topologyPreview(text,report,candidate,{sourceSha,diagnose,reviewed=true,options={}}={}){
 must(reviewed&&typeof diagnose==='function','Explicit reviewed proposal required');const sha=await shaText(text);must(sha===sourceSha&&sha===report.input_sha256,'Stale source');
 const n=inspectNativeProfile(text);must(n.ok&&n.geometryOk&&admittedProfile(report,n.profile),'Native V11/V14 admitted input required');const p=parseSections(text),start=p.headers.get('ELEMENTS')+1;must(start>0,'ELEMENTS missing');
 const actions=[];
 if(candidate.kind==='SAME_CLASS_SPATIAL_ORDER_REVIEW'||candidate.kind==='MIXED_CLASS_SPATIAL_ORDER_REVIEW'){
  must(Array.isArray(candidate.changed_segments)&&candidate.changed_segments.length>0,'No current spatial proposal');
  for(const c of candidate.changed_segments){
   const i=c.element,e=n.elements[i];must(e&&Number(e.from)===c.old_nodes[0]&&Number(e.to)===c.old_nodes[1],'Candidate preimage mismatch');const owners=n.owners.filter(o=>o.element===i);
   // Raw node-name slots are attached by FROM/TO. A complex semantic rebind
   // is out of scope unless independent postimage proof preserves every slot.
   must(owners.every(o=>['RIGID','BEND'].includes(o.family)),'Non-geometric owner requires separate second-pass rebind');
   let row=p.lines[start+i*15];for(const [k,v]of [[0,fmt(c.new_nodes[0])],[1,fmt(c.new_nodes[1])],...c.new_delta_mm.map((v,j)=>[j+2,fmt(v)])])row=patch(row,k,v);
   p.lines[start+i*15]=row;actions.push({kind:'station_order',element:i,old_nodes:c.old_nodes,new_nodes:c.new_nodes,old_length_mm:c.old_length_mm,new_length_mm:c.new_length_mm});
  }
 }else if(candidate.kind==='COMPONENT_SUPERPOSITION_OVERLAP_REVIEW'){
  for(const c of allocateComponentPriority(n,report,candidate)){const i=c.element;let row=p.lines[start+i*15];for(const [k,v] of [[0,fmt(c.new_nodes[0])],[1,fmt(c.new_nodes[1])],...c.new_delta_mm.map((v,j)=>[j+2,fmt(v)]),[5,fmt(c.new_od_mm)]])row=patch(row,k,v);p.lines[start+i*15]=row;actions.push({kind:'component_priority_allocation',...c});}
 }else if(candidate.kind==='REDUCER_DIAMETER_OUTLIER_REVIEW'){
  const i=candidate.element,e=n.elements[i];must(e&&Math.abs(e.od-candidate.old_od_mm)<.0001,'OD outlier preimage mismatch');
  p.lines[start+i*15]=patch(p.lines[start+i*15],5,fmt(candidate.proposed_od_mm));actions.push({kind:'diameter_vote',element:i,old_od:candidate.old_od_mm,new_od:candidate.proposed_od_mm});
 }else throw Error('This complex proposal remains review-only; no generalized native writer.');
 const output=p.lines.join(p.eol),post=diagnose(output);must(admittedProfile(post,n.profile),'Independent postimage admission failed');const nn=inspectNativeProfile(output);
 const before=topologyReview(report,text,options),after=topologyReview(post,output,options);must(before.complete&&after.complete,'Incomplete overlap proof');const key=f=>JSON.stringify([f.kind,f.elements,f.nodes,f.node]);const old=new Set(before.interval.findings.map(key));must(after.interval.findings.every(f=>old.has(key(f))),'New overlap introduced');const foldKey=f=>JSON.stringify([f.kind,f.nodes,f.elements]);const oldFolds=new Set(report.issues.filter(f=>String(f.kind).includes('FOLD')).map(foldKey));must(post.issues.filter(f=>String(f.kind).includes('FOLD')).every(f=>oldFolds.has(foldKey(f))),'New fold introduced');
 must(nn.ok&&nn.geometryOk&&nn.profile===n.profile&&n.nodes.length===nn.nodes.length&&n.elements.length===nn.elements.length&&n.frames.length===nn.frames.length,'Postimage graph counts changed');
 const by=new Map(nn.nodes.map(z=>[z.id,z]));must(n.nodes.every(z=>by.has(z.id)&&Math.hypot(...z.xyz.map((v,i)=>v-by.get(z.id).xyz[i]))<1e-6),'Source node moved');
 const refs=r=>r.node_references.map(refSig).sort().join('\n');must(refs(report)===refs(post),'Raw semantic node references changed');
 const owners=q=>q.owners.map(o=>[o.family,o.pointer,o.element_index,o.block_sha256].join('|')).sort().join('\n');must(owners(report)===owners(post),'Raw owner payload changed');
 const names=z=>z.nodes.flatMap(n=>[n.nodeName,...n.nameConflicts].filter(Boolean).map(v=>n.id+'|'+v)).sort().join('\n');must(names(n)===names(nn),'Source node names changed');
 must(JSON.stringify(n.seeds)===JSON.stringify(nn.seeds),'Coordinate seed bytes semantics changed');
 return {status:'EXPLICIT_TOPOLOGY_REVIEW_PREVIEW',kind:'topology-review',source_sha256:sha,post_sha256:await shaText(output),output_text:output,actions,write_authority:'REVIEW_ONLY'};
}
