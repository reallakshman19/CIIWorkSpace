//! M02 — finite opposing directional probe matcher; returns proposals, never writes.
use crate::{admission::Source,graph::{V,add,sub,mul,dot,norm},diagnose::{Options,Issue,issue},port_inventory::Port,reconstruction::LinkProposal};
use serde::{Serialize,Deserialize};
use std::collections::BTreeMap;
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct ProbeHit{pub node_a:i32,pub node_b:i32,pub a_element:usize,pub b_element:usize,pub axis_dot:f64,pub original_gap_mm:f64,pub probe_separation_mm:f64,pub forward_a_mm:f64,pub forward_b_mm:f64,pub a_probe_end:V,pub b_probe_end:V,pub same_properties:bool,pub ambiguous:bool,pub disposition:String,pub link:LinkProposal}
/// Closest points of finite probe line segments. Handles parallel/degenerate cases.
fn segment_distance(p:V,a:V,q:V,b:V)->f64{
 let r=sub(p,q);let aa=dot(a,a);let ee=dot(b,b);let f=dot(b,r);let(mut s,mut t);
 if aa<=1e-18&&ee<=1e-18{return norm(r);}
 if aa<=1e-18{s=0.;t=(f/ee).clamp(0.,1.);}else{let c=dot(a,r);if ee<=1e-18{t=0.;s=(-c/aa).clamp(0.,1.);}else{let bb=dot(a,b);let den=aa*ee-bb*bb;s=if den.abs()>1e-12*(aa*ee).max(1.){((bb*f-c*ee)/den).clamp(0.,1.)}else{0.};
 t=(bb*s+f)/ee;if t<0.{t=0.;s=(-c/aa).clamp(0.,1.);}else if t>1.{t=1.;s=((bb-c)/aa).clamp(0.,1.);}}}
 norm(sub(add(p,mul(a,s)),add(q,mul(b,t))))
}

pub struct ProbeResult{pub hits:Vec<ProbeHit>,pub issues:Vec<Issue>,pub checks:usize,pub complete:bool}
pub fn match_probes(s:&Source,endpoint:&[Port],o:&Options)->ProbeResult{
 let mut report=ProbeResult{hits:vec![],issues:vec![],checks:0,complete:true};let mut issues=Vec::new();let mut budget=0usize;let max=o.max_pair_checks;let cosine=o.port_angle_deg.to_radians().cos();
 let cell=(2.*o.probe_length_mm+o.probe_lateral_mm).max(1e-5);
 let key=|p:V|((p[0]/cell).floor()as i64,(p[1]/cell).floor()as i64,(p[2]/cell).floor()as i64);
 let mut grid:BTreeMap<(i64,i64,i64),Vec<usize>>=BTreeMap::new();for (i,p) in endpoint.iter().enumerate(){grid.entry(key(p.position.unwrap())).or_default().push(i);}
 'probes:for(i,p)in endpoint.iter().enumerate(){let a=p.position.unwrap();let u=mul(p.axis_into_member.unwrap(),-1.);let(x,y,z)=key(a);
 for dx in -1..=1{for dy in -1..=1{for dz in -1..=1{if let Some(other)=grid.get(&(x+dx,y+dy,z+dz)){for &j in other{if j<=i{continue;}budget+=1;if budget>max||report.hits.len()>=10000{report.complete=false;break 'probes;}
 let q=&endpoint[j];if p.element_index==q.element_index{continue;}let b=q.position.unwrap();let v=mul(q.axis_into_member.unwrap(),-1.);let cos=dot(u,v);
 if cos > -cosine{continue;}let delta=sub(b,a);let fa=dot(delta,u);let fb=dot(mul(delta,-1.),v);// Lateral tolerance may not extend the probe axial length. Both signed probe intervals must meet.
 if fa< -1e-6||fb< -1e-6||fa>o.probe_length_mm*(1.-cos)+1e-6||fb>o.probe_length_mm*(1.-cos)+1e-6||norm(delta)>cell{continue;}
 let d=segment_distance(a,mul(u,o.probe_length_mm),b,mul(v,o.probe_length_mm));if d>o.probe_lateral_mm{continue;}
 let same=p.properties==q.properties;
 report.hits.push(ProbeHit{node_a:p.node,node_b:q.node,a_element:p.element_index,b_element:q.element_index,axis_dot:cos,original_gap_mm:norm(delta),probe_separation_mm:d,forward_a_mm:fa,forward_b_mm:fb,a_probe_end:p.outward_probe.unwrap(),b_probe_end:q.outward_probe.unwrap(),same_properties:same,ambiguous:false,disposition:"REVIEW_CONNECTION_PROPOSAL".into(),link:LinkProposal{from:p.node,to:q.node,delta_mm:delta,length_mm:norm(delta),source_element_candidates:vec![p.element_index,q.element_index],property_unambiguous:same}});
 }}}}}}
 let mut hits:BTreeMap<i32,usize>=BTreeMap::new();for h in &report.hits{*hits.entry(h.node_a).or_default()+=1;*hits.entry(h.node_b).or_default()+=1;}
 for h in &mut report.hits{h.ambiguous=hits[&h.node_a]>1||hits[&h.node_b]>1;if h.ambiguous||!h.same_properties||s.protected.contains(&h.node_a)||s.protected.contains(&h.node_b){h.disposition="HOLD_CONNECTION_AUTHORITY".into();}
 issues.push(issue("DIRECTIONAL_PORT_PROBE_HIT",if h.disposition.starts_with("HOLD"){"HOLD"}else{"REVIEW_NOT_AUTHORIZED"},vec![h.node_a,h.node_b],vec![h.a_element,h.b_element],format!("Opposing outgoing axes {:.8}; finite {:.3} mm probes separation {:.6} mm, original gap {:.6} mm; same properties={}, ambiguous={}. Proposed edge only.",h.axis_dot,o.probe_length_mm,h.probe_separation_mm,h.original_gap_mm,h.same_properties,h.ambiguous),Some(h.original_gap_mm)));
 }
report.checks=budget;report.issues=issues;report
}
