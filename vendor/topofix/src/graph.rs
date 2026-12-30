use crate::admission::{Source,Element};
use serde::{Serialize,Deserialize};
use std::collections::{BTreeMap,BTreeSet,VecDeque};
pub type V=[f64;3];
pub fn add(a:V,b:V)->V{[a[0]+b[0],a[1]+b[1],a[2]+b[2]]}
pub fn sub(a:V,b:V)->V{[a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
pub fn mul(a:V,b:f64)->V{[a[0]*b,a[1]*b,a[2]*b]}
pub fn dot(a:V,b:V)->f64{a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
pub fn norm(a:V)->f64{dot(a,a).sqrt()}
#[derive(Debug,Clone,Serialize,Deserialize,PartialEq)]
pub struct Component{pub id:usize,pub node_count:usize,pub nodes:Vec<i32>,pub seed_nodes:Vec<i32>,pub frame:String}
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct Residual{pub element_index:Option<usize>,pub node:i32,pub error_mm:f64,pub vector_mm:V}
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct GraphFacts{pub element_count:usize,pub node_count:usize,pub component_count:usize,pub seed_count:usize,pub components:Vec<Component>,pub max_loop_residual_mm:f64,pub max_seed_residual_mm:f64,pub cycle_residuals:Vec<Residual>,pub seed_residuals:Vec<Residual>,pub unseeded_count:usize,pub world_node_count:usize,pub raw_centerline_length_mm:f64}
#[derive(Debug,Clone)]
pub struct Graph{pub facts:GraphFacts,pub world:BTreeMap<i32,V>,pub relative:BTreeMap<i32,V>,pub incident:BTreeMap<i32,Vec<usize>>,pub component:BTreeMap<i32,usize>,pub bad_components:BTreeSet<usize>}
pub fn make(src:&Source,tol:f64)->Graph{
 let mut inc:BTreeMap<i32,Vec<usize>>=BTreeMap::new();for e in &src.elements{inc.entry(e.a).or_default().push(e.index);inc.entry(e.b).or_default().push(e.index);}
 let mut remaining:BTreeSet<i32>=inc.keys().copied().collect();let mut rel=BTreeMap::new();let mut world=BTreeMap::new();let mut comps=Vec::new();let mut comp_of=BTreeMap::new();let mut cycles=Vec::new();let mut seed_res=Vec::new();let mut bad=BTreeSet::new();let mut checked=BTreeSet::new();let mut max_cycle=0f64;let mut max_seed=0f64;let mut unseeded=0;
 while let Some(&root)=remaining.first(){
  let ci=comps.len();let mut q=VecDeque::from([root]);remaining.remove(&root);rel.insert(root,[0.;3]);let mut nodes=Vec::new();
  while let Some(u)=q.pop_front(){nodes.push(u);comp_of.insert(u,ci);let p=rel[&u];for &idx in &inc[&u]{
   let e=&src.elements[idx];let(v,d)=if e.a==u{(e.b,e.d())}else{(e.a,mul(e.d(),-1.))};let pred=add(p,d);
   if let Some(&existing)=rel.get(&v){if checked.insert(idx){let dv=sub(pred,existing);let r=norm(dv);max_cycle=max_cycle.max(r);if r>tol{cycles.push(Residual{element_index:Some(idx),node:v,error_mm:r,vector_mm:dv});bad.insert(ci);}}}
   else {rel.insert(v,pred);remaining.remove(&v);q.push_back(v);checked.insert(idx);}
  }}
  nodes.sort_unstable();let seeds:Vec<i32>=nodes.iter().copied().filter(|n|src.seeds.contains_key(n)).collect();
  let mut frame="UNSEEDED_RELATIVE".to_string();
  if let Some(&s)=seeds.first(){let shift=sub(src.seeds[&s],rel[&s]);for &seed in &seeds{let r=sub(add(rel[&seed],shift),src.seeds[&seed]);let len=norm(r);max_seed=max_seed.max(len);if len>tol{seed_res.push(Residual{element_index:None,node:seed,error_mm:len,vector_mm:r});bad.insert(ci);}}
   if !bad.contains(&ci){for &n in &nodes{world.insert(n,add(rel[&n],shift));}frame="WORLD_SEEDED".into();}else{frame="CONFLICTED_SEEDED_FRAME".into();}
  }else{unseeded+=1;bad.insert(ci);}
  comps.push(Component{id:ci,node_count:nodes.len(),nodes,seed_nodes:seeds,frame});
 }
 let facts=GraphFacts{element_count:src.elements.len(),node_count:inc.len(),component_count:comps.len(),seed_count:src.seeds.len(),components:comps,max_loop_residual_mm:max_cycle,max_seed_residual_mm:max_seed,cycle_residuals:cycles,seed_residuals:seed_res,unseeded_count:unseeded,world_node_count:world.len(),raw_centerline_length_mm:src.elements.iter().map(|x|norm(x.d())).sum()};
 Graph{facts,world,relative:rel,incident:inc,component:comp_of,bad_components:bad}
}
pub fn leaf_for_zero(e:&Element,g:&Graph,src:&Source)->Option<i32>{
 if norm(e.d())!=0.||e.a==e.b{return None;}
 for (leaf,keep) in [(e.a,e.b),(e.b,e.a)]{
  if g.incident[&leaf].len()==1&&g.incident[&keep].len()>1&&!src.protected.contains(&leaf){return Some(leaf);}
 }None
}
