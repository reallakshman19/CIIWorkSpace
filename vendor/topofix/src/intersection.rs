//! M05 — directional intersection classification and raw SIF/tee slot authority.
use crate::{admission::{Source,NodeRef},graph::{Graph,dot},diagnose::{Options,Issue,issue},port_inventory::{Inventory,distinct_incident,direction}};
use serde::{Serialize,Deserialize};
#[derive(Debug,Clone,Serialize,Deserialize)]pub struct JunctionCandidate{pub node:i32,pub members:Vec<usize>,pub opposing_pairs:Vec<[usize;2]>,pub run_pair:Option<[usize;2]>,pub branch_members:Vec<usize>,pub raw_sif_slots:Vec<NodeRef>,pub disposition:String}
pub struct IntersectionResult{pub undefined_nodes:Vec<i32>,pub issues:Vec<Issue>,pub junctions:Vec<JunctionCandidate>}
pub fn detect(s:&Source,g:&Graph,inv:&Inventory,o:&Options)->IntersectionResult{
 let mut report=IntersectionResult{undefined_nodes:vec![],issues:vec![],junctions:vec![]};let mut issues=Vec::new();let refs=&inv.refs;
 for (&n,inc) in &g.incident{let(unique,distinct)=distinct_incident(s,n,inc);
 if distinct.len()>=3{
  let slots:Vec<_>=refs.get(&n).into_iter().flatten().filter(|r|r.family=="SIF&TEES").collect();
 let mut pairs=Vec::new();let cos=o.port_angle_deg.to_radians().cos();for(i,&a)in distinct.iter().enumerate(){for &b in &distinct[i+1..]{if let(Some(u),Some(v))=(direction(s,a,n),direction(s,b,n)){if dot(u,v)<= -cos{pairs.push([a,b]);}}}}
 let run=if distinct.len()==3&&pairs.len()==1{Some(pairs[0])}else{None};let branch=run.map(|p|distinct.iter().copied().filter(|x|!p.contains(x)).collect()).unwrap_or_default();
 report.junctions.push(JunctionCandidate{node:n,members:distinct.clone(),opposing_pairs:pairs,run_pair:run,branch_members:branch,raw_sif_slots:slots.iter().map(|x|(*x).clone()).collect(),disposition:if run.is_some(){"REVIEW_RUN_BRANCH_CANDIDATE_NO_SIF_AUTHORITY"}else{"HOLD_AMBIGUOUS_OR_MULTIPORT_JUNCTION"}.into()});
  if slots.is_empty()||slots.iter().all(|r|r.raw_type.unwrap_or(0.)==0.){report.undefined_nodes.push(n);issues.push(issue("INTERSECTION_TYPE_UNDEFINED","HOLD",vec![n],unique.clone(),format!("{} incident members; SIF/TEES slots {:?}. No nonzero explicit intersection type. Review tee / outlet / multiport definition and code inputs, never assign default factors.",distinct.len(),slots.iter().map(|r|(r.pointer,r.slot,r.raw_type)).collect::<Vec<_>>()),None));}
  else{issues.push(issue("INTERSECTION_TYPE_PRESENT_REVIEW","REVIEW_NOT_AUTHORIZED",vec![n],unique.clone(),format!("{} incident members; raw type codes present. Engineering meaning and directional fitting authority remain unqualified.",distinct.len()),None));}
  if distinct.len()>3{issues.push(issue("MULTIPORT_JUNCTION","HOLD",vec![n],unique.clone(),format!("{} ports frame into one node; no automatic tee or stress factor inference.",distinct.len()),None));}
 }
}report.issues=issues;report
}
