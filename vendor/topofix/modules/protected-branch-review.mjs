// M17 independent protected member interior intersection / branch evaluator.
// Never performs a connector or loop closure. Exact station and source
// component/tangent data are retained, cycle creation explicitly identified.
import {sub,dot,norm,scale,unit} from './topology-resolver.mjs';
import {geometryClass} from './same-class-spatial-order.mjs';
function bendRows(text){
 const ls=text.split(/\r?\n/),a=ls.findIndex(l=>l.trim()==='#$ BEND');if(a<0)return [];
 let b=ls.findIndex((l,k)=>k>a&&l.trim().startsWith('#$'));if(b<0)b=ls.length;const r=ls.slice(a+1,b);const out=[];
 for(let i=0;i<r.length;i+=3){const v=r[i].trim().split(/\s+/).map(x=>Number(x.replace(/[dD]/,'E')));out.push(v[0]??null)}return out;
}
export function protectedBranchReview(inv,report,text,{budget=500000}={}){
 if(!inv.complete||!report.scan_complete||!Number.isFinite(budget)||budget<1)return {complete:false,findings:[],branches:[]};
 const by=new Map(inv.segs.map(e=>[e.index,e])),bends=bendRows(text),branches=[],findings=[];let checks=0;
 for(const issue of report.issues.filter(i=>['BRANCH_ON_PROTECTED_MEMBER','BRANCH_ON_BEND_TANGENT','POSSIBLE_BRANCH_ON_RUN'].includes(i.kind))){
  if(++checks>budget)return {complete:false,findings:[],branches:[]};
  const [node,a,b]=issue.nodes,host=by.get(issue.elements[1]);if(!host||!inv.nodes.has(node)||!((host.from===a&&host.to===b)||(host.from===b&&host.to===a)))return {complete:false,findings:[],branches:[]};
  const p=inv.nodes.get(node).xyz,v=sub(host.b,host.a),u=unit(v),d=sub(p,host.a),t=dot(d,u),offset=norm(sub(d,scale(u,t)));
  const owners=inv.owners.get(host.index)||[],bend=owners.find(o=>o.family==='BEND'),sameComponent=inv.component.get(node)===inv.component.get(host.from);
  const rawRadius=bend?bends[bend.pointer-1]:null;
  const r={id:'M17:'+node+':'+host.index,kind:'PROTECTED_BRANCH_STATION_REVIEW',disposition:'HOLD',nodes:[node,host.from,host.to],elements:issue.elements,distance_mm:offset,
   detail:sameComponent?'Existing endpoint projects onto a member of the same connected component. Joining it creates a cycle; do not close or split without independent fitting authority.':'Endpoint projects onto an interior member. Confirm actual branch port, tangent and component authority before a connection.',
   host_element:host.index,host_class:geometryClass(inv,host.index),station_from_mm:t,station_to_mm:norm(v)-t,exact_offset_mm:offset,host_owners:owners,raw_bend_radius_mm:rawRadius,effective_bend_radius_status:bend&&(!(rawRadius>0))?'UNRESOLVED_NATIVE_DEFAULT':bend?'EXPLICIT_RAW_RADIUS_REVIEW':'NOT_BEND',same_component:sameComponent,creates_cycle_if_joined:sameComponent,node_references:[...(inv.refs.get(node)?.values()||[])],write_authority:'NONE'};
  branches.push(r);findings.push(r);
 }
 return {complete:true,checks,branches,findings,write_authority:'NONE'};
}
