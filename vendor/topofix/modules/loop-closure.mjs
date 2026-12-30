// Separate opt-in add-on. It cannot run until a freshly evaluated TopoFix report passes.
import {inventory,topologyReview,sub,scale,dot,norm,unit} from './topology-resolver.mjs';
export function previewLoopClosure(base,text,topoOptions={},closureOptions={},explicit=false){
 const before=topologyReview(base,text,topoOptions);
 if(!explicit||before.gate!=='TOPOFIX_CHECKS_PASS')return {status:'HOLD_TOPOFIX_FIRST',source_sha256:base.input_sha256,scan_ran:false,candidates:[],reason:!explicit?'Explicit add-on invocation required.':'Unresolved topology or pointer custody; no closure scan performed.'};
 const tolerance=closureOptions.tolerance_mm??150,lateral=closureOptions.lateral_mm??1,angle=closureOptions.angle_deg??2,budget=topoOptions.max_pair_checks??500000;
 if(!Number.isFinite(tolerance)||tolerance<=0||tolerance>500||!Number.isFinite(lateral)||lateral<=0||lateral>5||!Number.isFinite(angle)||angle<=0||angle>5)return {status:'HOLD_OPTIONS',scan_ran:false,candidates:[]};
 const inv=inventory(base,text),ends=[...inv.nodes.values()].filter(n=>n.incident.length===1).sort((a,b)=>a.node-b.node),cos=Math.cos(angle*Math.PI/180),grid=new Map(),result=[],near=new Map();
 const k=p=>p.map(x=>Math.floor(x/tolerance));
 let checks=0;for(const a of ends){const [x,y,z]=k(a.xyz);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let l=-1;l<=1;l++)for(const b of grid.get([x+i,y+j,z+l].join(','))||[]){
  if(++checks>budget)return {status:'HOLD_SCAN_BUDGET',scan_ran:true,checks,candidates:[]};
  if(a.incident[0]===b.incident[0])continue;const d=sub(a.xyz,b.xyz),length=norm(d);if(length>tolerance||length<=1e-9)continue;
  for(const n of [a.node,b.node])near.set(n,(near.get(n)||0)+1);
  const bp=inv.ports.get(b.incident[0]).find(p=>p.node===b.node),ap=inv.ports.get(a.incident[0]).find(p=>p.node===a.node);
  if(!bp?.axis_into_member||!ap?.axis_into_member)continue;const u=scale(bp.axis_into_member,-1),v=scale(ap.axis_into_member,-1),dir=unit(d),a1=dot(u,dir),a2=dot(v,scale(dir,-1));
  const off1=norm(sub(d,scale(u,dot(d,u)))),off2=norm(sub(d,scale(v,dot(d,v))));
  if(a1<cos||a2<cos||dot(u,v)>-cos||Math.max(off1,off2)>lateral)continue;
  const same=JSON.stringify(bp.properties)===JSON.stringify(ap.properties);
  const endData=[b,a].map(n=>({node:n.node,xyz:n.xyz,seed:inv.seeds.has(n.node),node_references:[...(inv.refs.get(n.node)?.values()||[])],incident_owners:inv.owners.get(n.incident[0])||[]}));
  const reverse=ap.end==='TO'&&bp.end==='FROM';
  result.push({from:reverse?a.node:b.node,to:reverse?b.node:a.node,delta_mm:reverse?scale(d,-1):d,length_mm:length,same_component:inv.component.get(a.node)===inv.component.get(b.node),outward_alignment:reverse?[a2,a1]:[a1,a2],max_cross_track_mm:Math.max(off1,off2),adjacent_properties:reverse?[ap.properties,bp.properties]:[bp.properties,ap.properties],same_properties:same,endpoints:reverse?endData.reverse():endData,disposition:'REVIEW_CONNECTOR_PROPERTIES_AND_BOUNDARY',write_authority:'NONE'});
 }const key=k(a.xyz).join(',');if(!grid.has(key))grid.set(key,[]);grid.get(key).push(a);}
 for(const c of result){c.ambiguous=(near.get(c.from)||0)>1||(near.get(c.to)||0)>1;if(c.ambiguous)c.disposition='HOLD_AMBIGUOUS_ENDPOINT';}
 return {status:'CLOSURE_PREVIEW_ONLY',source_sha256:before.source_sha256,scan_ran:true,checks,tolerance_mm:tolerance,lateral_mm:lateral,candidates:result,write_authority:'NONE'};
}
