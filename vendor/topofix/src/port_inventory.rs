//! M01 — immutable signed port inventory and effective source properties.
use crate::{admission::{Source,NodeRef},graph::{Graph,V,add,mul,norm},diagnose::Options};
use serde::{Serialize,Deserialize};
use std::collections::{BTreeMap,BTreeSet};
#[derive(Debug,Clone,Serialize,Deserialize,PartialEq)]
pub struct Properties{pub od_mm:Option<f64>,pub wt_mm:Option<f64>,pub material:i32,pub insulation_mm:Option<f64>,pub corrosion_mm:Option<f64>,pub temperatures:[Option<f64>;3],pub pressure1:Option<f64>}
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct Port{pub node:i32,pub other:i32,pub element_index:usize,pub end:String,pub position:Option<V>,pub axis_into_member:Option<V>,pub outward_probe:Option<V>,pub length_mm:f64,pub properties:Properties,pub iel:[usize;15],pub protected:bool,pub node_references:Vec<NodeRef>}
pub fn props(s:&Source)->Vec<Properties>{let mut carry:[Option<f64>;8]=[None;8];let slots=[5,6,7,8,9,10,11,18];
 s.elements.iter().map(|e|{for(i,&j)in slots.iter().enumerate(){let v=e.vals[j];if (v+1.0101).abs()>=1e-6&&(v+2.0202).abs()>=1e-6{carry[i]=Some(v);}}
 Properties{od_mm:carry[0],wt_mm:carry[1],material:e.material,insulation_mm:carry[2],corrosion_mm:carry[3],temperatures:[carry[4],carry[5],carry[6]],pressure1:carry[7]}}).collect()}
pub fn direction(s:&Source,i:usize,node:i32)->Option<V>{let e=&s.elements[i];let v=if e.a==node{e.d()}else{mul(e.d(),-1.)};let l=norm(v);if l>1e-9{Some(mul(v,1./l))}else{None}}

pub struct Inventory{pub properties:Vec<Properties>,pub refs:BTreeMap<i32,Vec<NodeRef>>,pub ports:Vec<Port>,pub endpoints:Vec<Port>,pub total:usize,pub zero_direction:usize,pub truncated:bool}
impl Inventory{pub fn build(s:&Source,g:&Graph,o:&Options)->Self{
 let props=props(s);let mut x=Inventory{properties:props,refs:BTreeMap::new(),ports:Vec::new(),endpoints:Vec::new(),total:0,zero_direction:0,truncated:false};
 for r in &s.node_refs{x.refs.entry(r.node).or_default().push(r.clone());}
 for e in &s.elements{for (node,other,end) in [(e.a,e.b,"FROM"),(e.b,e.a,"TO")]{let axis=direction(s,e.index,node);let position=g.world.get(&node).copied();let probe=axis.zip(position).map(|(a,p)|add(p,mul(a,-o.probe_length_mm)));if axis.is_none(){x.zero_direction+=1;}let p=Port{node,other,element_index:e.index,end:end.into(),position,axis_into_member:axis,outward_probe:probe,length_mm:norm(e.d()),properties:x.properties[e.index].clone(),iel:e.iel,protected:s.protected.contains(&node)||e.iel.iter().any(|&z|z>0),node_references:x.refs.get(&node).cloned().unwrap_or_default()};x.total+=1;
 if g.incident[&node].len()==1&&axis.is_some()&&position.is_some(){x.endpoints.push(p.clone());}if x.ports.len()<24000{x.ports.push(p);}else{x.truncated=true;}}}x
}}
pub fn distinct_incident(s:&Source,n:i32,inc:&[usize])->(Vec<usize>,Vec<usize>){let unique:Vec<usize>=inc.iter().copied().collect::<BTreeSet<_>>().into_iter().collect();let mut distinct=BTreeMap::new();for &i in &unique{let e=&s.elements[i];let other=if e.a==n{e.b}else{e.a};if other!=n&&direction(s,i,n).is_some(){distinct.entry(other).or_insert(i);}}(unique,distinct.into_values().collect())}
