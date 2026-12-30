//! M03 — same-signed port detection and contiguous collinear group extraction.
use crate::{admission::Source,graph::{Graph,dot,norm},diagnose::{Options,Issue,issue},port_inventory::direction};
use std::collections::{BTreeMap,BTreeSet};
fn find(parent:&mut[usize],mut a:usize)->usize{while parent[a]!=a{let b=parent[a];parent[a]=parent[b];a=parent[a]}a}
fn union(parent:&mut[usize],a:usize,b:usize){let a=find(parent,a);let b=find(parent,b);if a!=b{let lo=a.min(b);let hi=a.max(b);parent[hi]=lo;}}

pub struct FoldbackResult{pub nodes:Vec<i32>,pub carrier_groups:BTreeMap<usize,Vec<usize>>,pub issues:Vec<Issue>,pub checks:usize,pub complete:bool}
pub fn detect(s:&Source,g:&Graph,o:&Options)->FoldbackResult{
 let mut report=FoldbackResult{nodes:vec![],carrier_groups:BTreeMap::new(),issues:vec![],checks:0,complete:true};let mut issues=Vec::new();let mut parent:Vec<usize>=(0..s.elements.len()).collect();let mut folds=Vec::<(usize,usize)>::new();let mut budget=0usize;let max=o.max_pair_checks;let cosine=o.port_angle_deg.to_radians().cos();
 'nodes:for (&n,inc) in &g.incident{
 let unique:Vec<usize>=inc.iter().copied().collect::<BTreeSet<_>>().into_iter().collect();
 let mut folded=false;
 for(i,&a)in unique.iter().enumerate(){for &b in &unique[i+1..]{budget+=1;if budget>max||issues.len()>=10000{report.complete=false;break 'nodes;}
  if (s.elements[a].a.min(s.elements[a].b),s.elements[a].a.max(s.elements[a].b))==(s.elements[b].a.min(s.elements[b].b),s.elements[b].a.max(s.elements[b].b)){continue;}
  if let(Some(u),Some(v))=(direction(s,a,n),direction(s,b,n)){let d=dot(u,v);if d.abs()>=cosine{union(&mut parent,a,b);}
   if d>=cosine{folded=true;folds.push((a,b));issues.push(issue("NODE_DOUBLING_SAME_AXIS","REVIEW_NOT_AUTHORIZED",vec![n,s.elements[a].a,s.elements[a].b,s.elements[b].a,s.elements[b].b],vec![a,b],format!("Two incident ports lead in the same signed direction (dot {:.8}). Reconstruct spatial order only after reviewing original fittings, supports and source properties.",d),Some(norm(s.elements[a].d()).min(norm(s.elements[b].d())))));}
  }
 }}
 if folded{report.nodes.push(n);}
}
 let groups_with_folds:BTreeSet<usize>=folds.iter().map(|&(a,_)|find(&mut parent,a)).collect();let mut groups:BTreeMap<usize,Vec<usize>>=BTreeMap::new();
 for i in 0..s.elements.len(){let root=find(&mut parent,i);if groups_with_folds.contains(&root){groups.entry(root).or_default().push(i);}}
report.carrier_groups=groups;report.issues=issues;report.checks=budget;report
}
