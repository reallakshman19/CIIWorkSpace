//! M06 — spatial station ordering and proposed chain reconstruction. Original IDs are immutable.
use crate::{admission::Source,graph::{Graph,V,sub,mul,dot,norm},diagnose::Options,port_inventory::{Properties,direction}};
use std::collections::{BTreeMap,BTreeSet};
use serde::{Serialize,Deserialize};
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct LinkProposal{pub from:i32,pub to:i32,pub delta_mm:V,pub length_mm:f64,pub source_element_candidates:Vec<usize>,pub property_unambiguous:bool}
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct CarrierProposal{pub id:String,pub source_elements:Vec<usize>,pub original_order_edges:Vec<[i32;2]>,pub spatial_node_order:Vec<i32>,pub axis:V,pub max_perpendicular_mm:f64,pub source_anchors:Vec<i32>,pub protected_nodes:Vec<i32>,pub proposed_links:Vec<LinkProposal>,pub coincident_station_nodes:Vec<[i32;2]>,pub node_id_strategy:String,pub conflicts:Vec<String>,pub disposition:String,pub detail:String}
fn axis_dist(p:V,o:V,d:V)->(f64,f64){let v=sub(p,o);let t=dot(v,d);(t,norm(sub(v,mul(d,t))))}

pub struct ReconstructionResult{pub proposals:Vec<CarrierProposal>,pub checks:usize,pub complete:bool}
pub fn propose(s:&Source,g:&Graph,props:&[Properties],groups:BTreeMap<usize,Vec<usize>>,o:&Options)->ReconstructionResult{
 let mut report=ReconstructionResult{proposals:vec![],checks:0,complete:true};let mut budget=0usize;let max=o.max_pair_checks;
 for (root,ids) in groups{let first=&s.elements[ids[0]];let Some(mut axis)=direction(s,first.index,first.a)else{continue;};for v in axis{if v.abs()>1e-8{if v<0.{axis=mul(axis,-1.)}break;}}
 let Some(&origin)=g.world.get(&first.a)else{continue;};if ids.iter().any(|&i|!g.world.contains_key(&s.elements[i].a)||!g.world.contains_key(&s.elements[i].b)){continue;}let nodes:BTreeSet<i32>=ids.iter().flat_map(|&i|[s.elements[i].a,s.elements[i].b]).collect();let mut ordered=Vec::new();let mut max_dev=0f64;
 for n in nodes{if let Some(&p)=g.world.get(&n){let(t,d)=axis_dist(p,origin,axis);max_dev=max_dev.max(d);ordered.push((t,n));}}ordered.sort_by(|a,b|a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
 let mut links=Vec::new();let mut coincident=Vec::new();let mut intervals=Vec::new();for &i in &ids{let e=&s.elements[i];let(a,_)=axis_dist(g.world[&e.a],origin,axis);let(b,_)=axis_dist(g.world[&e.b],origin,axis);intervals.push((a.min(b),a.max(b),i));}intervals.sort_by(|a,b|a.0.total_cmp(&b.0));let mut active=Vec::<usize>::new();let mut cur=0;
 for w in ordered.windows(2){if budget>max||links.len()>=12000{report.complete=false;break;}let(t,a)=(w[0].0,w[0].1);let(u,b)=(w[1].0,w[1].1);if u-t<1e-6{coincident.push([a,b]);continue;}
 while cur<intervals.len()&&intervals[cur].0<=t+1e-6{active.push(cur);cur+=1;}active.retain(|&k|intervals[k].1>=u-1e-6);
 let owners:Vec<usize>=active.iter().map(|&k|intervals[k].2).collect();budget+=owners.len()+1;
 let delta=sub(g.world[&b],g.world[&a]);let unique_prop=owners.first().map(|&i|owners.iter().all(|&j|props[j]==props[i])).unwrap_or(false);
 links.push(LinkProposal{from:a,to:b,delta_mm:delta,length_mm:norm(delta),source_element_candidates:owners,property_unambiguous:unique_prop});}
 let ns:Vec<i32>=ordered.iter().map(|x|x.1).collect();let anchors=ns.iter().copied().filter(|n|s.seeds.contains_key(n)).collect();let protected=ns.iter().copied().filter(|n|s.protected.contains(n)).collect();
 let mut conflicts=Vec::new();if max_dev>o.carrier_perp_mm{conflicts.push(format!("OFF_CARRIER_AXIS {:.6} mm",max_dev));}if !coincident.is_empty(){conflicts.push("COINCIDENT_STATIONS_REVIEW".into());}if links.iter().any(|l|!l.property_unambiguous){conflicts.push("INTERVAL_PROPERTY_OR_SOURCE_COVERAGE_AMBIGUITY".into());}if ns.iter().any(|n|s.protected.contains(n)){conflicts.push("PROTECTED_NODE_OR_POINTER_CUSTODY".into());}
 report.proposals.push(CarrierProposal{id:format!("CARRIER-{root}"),source_elements:ids.clone(),original_order_edges:ids.iter().map(|&i|[s.elements[i].a,s.elements[i].b]).collect(),spatial_node_order:ns,axis,max_perpendicular_mm:max_dev,source_anchors:anchors,protected_nodes:protected,proposed_links:links,coincident_station_nodes:coincident,node_id_strategy:"PRESERVE_SOURCE_NODE_IDS; RENUMBER_NOT_AUTHORIZED".into(),conflicts,disposition:"HOLD_RECONSTRUCTION_PREVIEW_ONLY".into(),detail:"Sorted physical stations, original IDs preserved. Overlapping source coverage and pointer custody must be reviewed; never replace element ordering, material, supports, or fittings without source-authorized transaction.".into()});
 }
report.checks=budget;report
}
