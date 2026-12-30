// M10: bounded review proposal for a reversed rigid at an authoritative source seed.
// Rigid lengths/owner slots are immutable; only unreferenced degree-2 fitting joints
// may move, and an existing ownerless straight absorbs the signed displacement.
// This is NOT an automatic writer and does not close loops.
import {sub,dot,norm,unit,scale,intervalOverlaps} from './topology-resolver.mjs';
const add=(a,b)=>a.map((x,i)=>x+b[i]);
export function rigidSignCandidates(inv,{maxMotion=25,lateral=1,budget=500000}={}){
 if(!inv.complete)return {complete:false,candidates:[]};
 const by=new Map(inv.segs.map(e=>[e.index,e])),owner=e=>inv.owners.get(e.index)||[];
 const rigid=e=>owner(e).length===1&&owner(e)[0].family==='RIGID';
 const other=(e,n)=>e.from===n?e.to:e.from;
 const orient=(e,n)=>e.from===n?sub(e.b,e.a):sub(e.a,e.b);
 const same=(a,b)=>JSON.stringify(inv.ports.get(a.index)?.[0]?.properties)===JSON.stringify(inv.ports.get(b.index)?.[0]?.properties);
 const freeJoint=n=>!inv.seeds.has(n)&&!(inv.refs.get(n)?.size)&&inv.nodes.get(n)?.incident.length===2;
 const before=intervalOverlaps(inv,{lateral,angle:2,budget});if(!before.complete)return {complete:false,candidates:[]};const oldPairs=new Set(before.findings.map(f=>f.id)),candidates=[];
 for(const anchor of [...inv.seeds].sort((a,b)=>a-b)){
  const inc=inv.nodes.get(anchor)?.incident;if(inc?.length!==2)continue;
  for(const reversedIndex of inc){
   const rev=by.get(reversedIndex),prev=by.get(inc.find(i=>i!==reversedIndex));
   if(!rev||!prev||!rigid(rev)||!rigid(prev))continue;
   // Need consistent original record orientation through anchor. Do not flip both alternatives.
   if(rev.from!==anchor||prev.to!==anchor)continue;
   const inward=orient(prev,anchor),out=orient(rev,anchor),len=norm(out);if(len<=0||norm(inward)<=0)continue;
   const axis=unit(scale(inward,-1));if(dot(unit(out),axis)>-0.999999)continue;
   const shift=scale(out,-2),motion=norm(shift);if(motion>maxMotion)continue;
   let n=other(rev,anchor),last=rev,moving=[],chain=[rev.index],absorber=null,valid=true,guard=0;
   while(guard++<32){
    if(!freeJoint(n)){valid=false;break}moving.push(n);
    const next=by.get(inv.nodes.get(n).incident.find(i=>i!==last.index));if(!next||next.from!==n||!same(rev,next)){valid=false;break}
    const d=orient(next,n);if(norm(d)<=0||dot(unit(d),axis)<Math.cos(2*Math.PI/180)){valid=false;break}
    if(rigid(next)){chain.push(next.index);last=next;n=other(next,n);continue}
    if(owner(next).length){valid=false;break}
    const candidate=sub(d,shift);if(dot(candidate,axis)<=0||norm(candidate)<=1e-6||dot(unit(candidate),axis)<Math.cos(2*Math.PI/180)){valid=false;break}
    absorber=next;break;
   }
   if(!valid||!absorber||chain.length<2||moving.includes(absorber.to))continue;
   const changed=new Set(moving);
   const newSegs=inv.segs.map(e=>({...e,a:changed.has(e.from)?add(e.a,shift):e.a,b:changed.has(e.to)?add(e.b,shift):e.b}));
   const after=intervalOverlaps({...inv,segs:newSegs},{lateral,angle:2,budget});if(!after.complete)continue;
   if(after.findings.some(f=>!oldPairs.has(f.id)))continue;
   const removed=before.findings.filter(f=>!after.findings.some(x=>x.id===f.id));if(!removed.length)continue;
   candidates.push({id:'M10:'+rev.index+':'+absorber.index,kind:'RIGID_SIGN_RECONSTRUCTION_REVIEW',disposition:'REVIEW_NOT_AUTHORIZED',nodes:[anchor,...moving,absorber.to],elements:[...chain,absorber.index],distance_mm:motion,detail:`Reverse ${len.toFixed(3)}mm rigid sign, translate ${moving.length} unreferenced joints by ${motion.toFixed(3)}mm through fixed rigid chain, absorb displacement in existing ownerless pipe; no new overlap finding. Source authority and native review required.`,anchor,chain_elements:chain,absorber_element:absorber.index,moved_joints:moving.map(node=>({node,delta_mm:shift})),changed_vectors:[{element:rev.index,before:out,after:scale(out,-1)},{element:absorber.index,before:sub(absorber.b,absorber.a),after:sub(sub(absorber.b,absorber.a),shift)}],removed_overlap_ids:removed.map(x=>x.id),write_authority:'NONE'});
  }
 }
 return {complete:true,candidates};
}
