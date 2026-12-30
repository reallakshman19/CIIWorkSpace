//! M04 — independent diameter and wall transitions; no implicit fitting record.
use crate::{admission::Source,graph::Graph,diagnose::{Issue,issue},port_inventory::{Inventory,distinct_incident}};
use serde::{Serialize,Deserialize};
#[derive(Debug,Clone,Serialize,Deserialize)]pub struct DiameterTransition{pub node:i32,pub incident_members:[usize;2],pub od_mm:[f64;2],pub wt_mm:[Option<f64>;2],pub reducer_pointers:[usize;2],pub fitting_authority:String}
pub struct ReducerResult{pub missing_nodes:Vec<i32>,pub issues:Vec<Issue>,pub transitions:Vec<DiameterTransition>}
pub fn detect(s:&Source,g:&Graph,inv:&Inventory)->ReducerResult{
 let mut report=ReducerResult{missing_nodes:vec![],issues:vec![],transitions:vec![]};let mut issues=Vec::new();let props=&inv.properties;
 for (&n,inc) in &g.incident{let(unique,distinct)=distinct_incident(s,n,inc);
 if distinct.len()==2{
  let(a,b)=(distinct[0],distinct[1]);let pa=&props[a];let pb=&props[b];
  if let(Some(x),Some(y))=(pa.od_mm,pb.od_mm){if x>0.&&y>0.&&(x-y).abs()>0.01{let count=(s.elements[a].iel[12]>0)as usize+(s.elements[b].iel[12]>0)as usize;
   report.transitions.push(DiameterTransition{node:n,incident_members:[a,b],od_mm:[x,y],wt_mm:[pa.wt_mm,pb.wt_mm],reducer_pointers:[s.elements[a].iel[12],s.elements[b].iel[12]],fitting_authority:if count==0{"HOLD_MISSING_REDUCER_DEFINITION"}else{"REVIEW_POINTER_STATION_AND_PORT"}.into()});
   if count==0{report.missing_nodes.push(n);issues.push(issue("SIZE_CHANGE_NO_REDUCER_POINTER","HOLD",vec![n],unique.clone(),format!("OD {:.5} → {:.5} mm, WT {:?} → {:?}; no incident REDUCERS IEL pointer. Confirm actual reducer type, length and port orientation; never invent.",x,y,pa.wt_mm,pb.wt_mm),None));}
   else{issues.push(issue("SIZE_CHANGE_REDUCER_POINTER_REVIEW","REVIEW_NOT_AUTHORIZED",vec![n],unique.clone(),format!("OD {:.5} → {:.5} mm; incident reducer pointer present but exact station/port geometry requires review.",x,y),None));}
  }else if let(Some(ta),Some(tb))=(pa.wt_mm,pb.wt_mm){if (ta-tb).abs()>0.01{issues.push(issue("WALL_TRANSITION_REVIEW","REVIEW_NOT_AUTHORIZED",vec![n],unique.clone(),format!("Wall {:.5} → {:.5} mm with same OD; identify intended pipe schedule transition.",ta,tb),None));}}}
 }
}report.issues=issues;report
}
