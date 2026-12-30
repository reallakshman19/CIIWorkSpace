//! Module orchestrator: each detector receives immutable inventory; only transaction.rs can emit a reviewed copy.
use crate::{admission::Source,graph::Graph,diagnose::{Options,Issue},port_inventory::Inventory};
use serde::{Serialize,Deserialize};
use std::collections::{BTreeMap,BTreeSet};
pub use crate::port_inventory::{Properties,Port};
pub use crate::directional_connectivity::ProbeHit;
pub use crate::reconstruction::{LinkProposal,CarrierProposal};
#[derive(Debug,Clone,Serialize,Deserialize)]pub struct ModuleReceipt{pub status:String,pub finding_count:usize,pub checked_pairs:usize}
#[derive(Debug,Clone,Serialize,Deserialize,Default)]
pub struct PortReport{pub port_count:usize,pub zero_direction_count:usize,pub node_count:usize,pub probe_length_mm:f64,pub probe_lateral_mm:f64,pub directional_angle_deg:f64,pub ports:Vec<Port>,pub ports_truncated:bool,pub foldback_nodes:Vec<i32>,pub reducer_missing_nodes:Vec<i32>,pub undefined_intersection_nodes:Vec<i32>,pub probe_hits:Vec<ProbeHit>,pub diameter_transitions:Vec<crate::reducer::DiameterTransition>,pub junction_candidates:Vec<crate::intersection::JunctionCandidate>,pub carrier_proposals:Vec<CarrierProposal>,pub pair_checks:usize,pub scan_complete:bool,pub module_receipts:BTreeMap<String,ModuleReceipt>,pub proposal_conflicts:Vec<String>}

pub fn analyze(s:&Source,g:&Graph,o:&Options)->(PortReport,Vec<Issue>){
 let inv=Inventory::build(s,g,o);
 let mut d=crate::directional_connectivity::match_probes(s,&inv.endpoints,o);
 let mut f=crate::pipe_doubling::detect(s,g,o);
 let mut rr=crate::reducer::detect(s,g,&inv);
 let mut inter=crate::intersection::detect(s,g,&inv,o);
 let recon=crate::reconstruction::propose(s,g,&inv.properties,f.carrier_groups,o);
 let complete=d.complete&&f.complete&&recon.complete;
 let state=|complete:bool|if complete{"REVIEW_ONLY".into()}else{"HOLD_BUDGET".into()};
 let mr=BTreeMap::from([
 ("M01_PORT_INVENTORY".into(),ModuleReceipt{status:"READ_ONLY".into(),finding_count:inv.zero_direction,checked_pairs:0}),
 ("M02_DIRECTIONAL_CONNECTIVITY".into(),ModuleReceipt{status:state(d.complete),finding_count:d.issues.len(),checked_pairs:d.checks}),
 ("M03_PIPE_DOUBLING".into(),ModuleReceipt{status:state(f.complete),finding_count:f.issues.len(),checked_pairs:f.checks}),
 ("M04_REDUCER".into(),ModuleReceipt{status:state(true),finding_count:rr.issues.len(),checked_pairs:0}),
 ("M05_INTERSECTION_SIF".into(),ModuleReceipt{status:state(true),finding_count:inter.issues.len(),checked_pairs:0}),
 ("M06_RECONSTRUCTION_PREVIEW".into(),ModuleReceipt{status:state(recon.complete),finding_count:recon.proposals.len(),checked_pairs:recon.checks})
 ]);
 let mut by_node:BTreeMap<i32,BTreeSet<String>>=BTreeMap::new();for c in &recon.proposals{for &n in &c.spatial_node_order{by_node.entry(n).or_default().insert(c.id.clone());}}for h in &d.hits{for n in [h.node_a,h.node_b]{by_node.entry(n).or_default().insert(format!("PORT-{}-{}",h.node_a,h.node_b));}}let conflicts=by_node.into_iter().filter(|(_,p)|p.len()>1).map(|(n,p)|format!("Node {n} shared by proposals {}; do not apply together without explicit ownership resolution.",p.into_iter().collect::<Vec<_>>().join(", "))).collect();
 let mut issues=Vec::new();issues.append(&mut f.issues);issues.append(&mut rr.issues);issues.append(&mut inter.issues);issues.append(&mut d.issues);
 (PortReport{node_count:g.incident.len(),probe_length_mm:o.probe_length_mm,probe_lateral_mm:o.probe_lateral_mm,directional_angle_deg:o.port_angle_deg,port_count:inv.total,zero_direction_count:inv.zero_direction,ports:inv.ports,ports_truncated:inv.truncated,foldback_nodes:f.nodes,reducer_missing_nodes:rr.missing_nodes,undefined_intersection_nodes:inter.undefined_nodes,probe_hits:d.hits,diameter_transitions:rr.transitions,junction_candidates:inter.junctions,carrier_proposals:recon.proposals,pair_checks:d.checks+f.checks+recon.checks,scan_complete:complete,module_receipts:mr,proposal_conflicts:conflicts},issues)
}
