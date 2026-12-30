use crate::{admission::{self,Source,Problem,Owner,NodeRef,SourceHeader,sha},graph::{self,Graph,GraphFacts,V,sub,mul,norm,dot}};
use serde::{Serialize,Deserialize};
use std::collections::BTreeMap;
#[derive(Debug,Clone,Serialize,Deserialize)]
#[serde(default,deny_unknown_fields)]
pub struct Options {
 pub probe_length_mm:f64,pub probe_lateral_mm:f64,pub port_angle_deg:f64,pub gap_mm:f64,pub carrier_perp_mm:f64,pub overlap_mm:f64,pub angle_deg:f64,pub frame_tolerance_mm:f64,pub max_pair_checks:usize,pub dry_run:bool
}
impl Default for Options{fn default()->Self{Self{probe_length_mm:25.,probe_lateral_mm:1.,port_angle_deg:2.,gap_mm:7.,carrier_perp_mm:1.,overlap_mm:1.,angle_deg:0.5,frame_tolerance_mm:0.1,max_pair_checks:500_000,dry_run:true}}}
impl Options{pub fn check(&self)->Result<(),Problem>{
 for (n,v,lo,hi)in [("probe_length_mm",self.probe_length_mm,0.001,100.),("probe_lateral_mm",self.probe_lateral_mm,0.00001,10.),("port_angle_deg",self.port_angle_deg,0.01,5.),("gap_mm",self.gap_mm,0.,50.),("carrier_perp_mm",self.carrier_perp_mm,0.00001,5.),("overlap_mm",self.overlap_mm,0.00001,10.),("angle_deg",self.angle_deg,0.01,2.),("frame_tolerance_mm",self.frame_tolerance_mm,0.00001,0.5)]{
 if !v.is_finite()||v<lo||v>hi{return Err(admission::err("OPTION_RANGE","OPTIONS",format!("{n} outside [{lo},{hi}]")));}}
 if self.max_pair_checks==0||self.max_pair_checks>2_000_000{return Err(admission::err("OPTION_RANGE","OPTIONS","pair budget outside 1..2,000,000"));}Ok(())
}}
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct Issue{pub id:String,pub kind:String,pub disposition:String,pub nodes:Vec<i32>,pub elements:Vec<usize>,pub detail:String,pub distance_mm:Option<f64>}
#[derive(Debug,Clone,Serialize,Deserialize,PartialEq,Eq)]
pub struct Action{pub id:String,pub kind:String,pub element_index:usize,pub from:i32,pub to:i32,pub delete_node:Option<i32>,pub source_span_sha256:String,pub material:i32,pub explanation:String}
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct SegmentView{pub index:usize,pub from:i32,pub to:i32,pub a:V,pub b:V,pub protected:bool}
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct Inspection{pub version:String,pub input_sha256:String,pub options_sha256:String,pub admission:String,pub status:String,pub admission_issues:Vec<Problem>,pub header:Option<SourceHeader>,pub original_graph:Option<GraphFacts>,pub owners:Vec<Owner>,pub node_references:Vec<NodeRef>,pub issues:Vec<Issue>,pub eligible_actions:Vec<Action>,pub external_cnodes:Vec<i32>,pub port_graph:Option<crate::ports::PortReport>,pub inspected_pairs:usize,pub scan_complete:bool,pub segments:Vec<SegmentView>,pub display_truncated:bool,pub write_authority:String}
pub(crate) fn issue(kind:&str,disposition:&str,nodes:Vec<i32>,elements:Vec<usize>,detail:String,dist:Option<f64>)->Issue{
 let id=sha(&serde_json::to_string(&(kind,&nodes,&elements)).unwrap());Issue{id,kind:kind.into(),disposition:disposition.into(),nodes,elements,detail,distance_mm:dist}
}
fn action(src:&Source,k:&str,i:usize,leaf:Option<i32>,source_hash:&str)->Action{
 let e=&src.elements[i];let span=sha(&src.text[e.span.0..e.span.1]);let id=sha(&format!("{}|{}|{}|{}",source_hash,k,i,span));
 Action{id,kind:k.into(),element_index:i,from:e.a,to:e.b,delete_node:leaf,source_span_sha256:span,material:e.material,explanation:if k=="REMOVE_ZERO_LEAF"{format!("Delete source element {} ({a}→{b}), exact zero length with an unseeded and unreferenced leaf {}. No node remap or support changes.",i+1,leaf.unwrap_or(0),a=e.a,b=e.b)}else{format!("Delete only the selected byte-identical ownerless duplicate occurrence {} on {}→{}; retain the other occurrence.",i+1,e.a,e.b)}}}
/// No source field is synthesized: only a narrowly qualified deletion of ownerless neutral metadata.
/// A sentinel in any following raw source field is a conservative hold on carry-forward.
fn editable(src:&Source,g:&Graph,i:usize)->bool{
 let e=&src.elements[i];let unknown_families=[2,4,5,6,7,8,13,14];
 e.iel.iter().all(|&x|x==0)&&e.meta_neutral&&src.elements.len()>1&&
 src.issues.is_empty()&&g.bad_components.is_empty()&&
 src.external_cnodes.is_empty()&&unknown_families.iter().all(|&j|src.header.auxiliary_counts[admission::FAMILIES[j]]==0)&&
 src.elements.get(i+1).map(|next|!next.vals[5..].iter().any(|v|(*v+1.0101).abs()<1e-6||(*v+2.0202).abs()<1e-6)).unwrap_or(true)
}
#[derive(Clone)]
struct Seg{i:usize,a:i32,b:i32,p:V,q:V,min:V,max:V}
fn aabb(a:V,b:V)->(V,V){([a[0].min(b[0]),a[1].min(b[1]),a[2].min(b[2])],[a[0].max(b[0]),a[1].max(b[1]),a[2].max(b[2])])}
fn overlaps(a:&Seg,b:&Seg,t:f64)->bool{(0..3).all(|j|a.min[j]<=b.max[j]+t&&b.min[j]<=a.max[j]+t)}
fn projection(p:V,a:V,b:V)->Option<(f64,f64,f64)>{let d=sub(b,a);let l=norm(d);if l<=1e-9{return None;}let u=mul(d,1./l);let t=dot(sub(p,a),u);Some((t,norm(sub(sub(p,a),mul(u,t))),l))}
fn opts_hash(o:&Options)->String{sha(&serde_json::to_string(o).unwrap())}
pub fn inspect(text:&str,opts:&Options)->Inspection{
 let source_hash=sha(text);let options_sha256=opts_hash(opts);
 let mut r=Inspection{version:"0.1.2".into(),input_sha256:source_hash,options_sha256,admission:"HOLD".into(),status:"HOLD".into(),admission_issues:vec![],header:None,original_graph:None,owners:vec![],node_references:vec![],issues:vec![],eligible_actions:vec![],external_cnodes:vec![],port_graph:None,inspected_pairs:0,scan_complete:false,segments:vec![],display_truncated:false,write_authority:"NO_AUTO_REPAIR".into()};
 if let Err(e)=opts.check(){r.admission_issues.push(e);return r;}
 let s=match admission::parse(text){Ok(s)=>s,Err(e)=>{r.admission_issues.push(e);return r;}};
 let g=graph::make(&s,opts.frame_tolerance_mm);
 r.admission=if s.issues.is_empty(){format!("PASS_BOUNDED_V{}",s.header.version[1])}else{"HOLD_AUX_AUTHORITY".into()};r.admission_issues=s.issues.clone();r.header=Some(s.header.clone());r.original_graph=Some(g.facts.clone());r.owners=s.owners.clone();r.node_references=s.node_refs.clone();r.external_cnodes=s.external_cnodes.iter().copied().collect();
 for c in &g.facts.components{if c.frame=="UNSEEDED_RELATIVE"{r.issues.push(issue("UNSEEDED_COMPONENT","HOLD",c.nodes.iter().take(20).copied().collect(),vec![],format!("Component {} has {} nodes; relative only, no fabricated world XYZ",c.id,c.node_count),None));}}
 for q in &g.facts.cycle_residuals{r.issues.push(issue("LOOP_CLOSURE","HOLD",vec![q.node],q.element_index.into_iter().collect(),format!("Original local cycle residual {:.6} mm",q.error_mm),Some(q.error_mm)));}
 for q in &g.facts.seed_residuals{r.issues.push(issue("SEED_CONFLICT","HOLD",vec![q.node],vec![],format!("Source seed residual {:.6} mm",q.error_mm),Some(q.error_mm)));}
 let mut groups:BTreeMap<(i32,i32),Vec<usize>>=BTreeMap::new();
 for e in &s.elements{let k=(e.a.min(e.b),e.a.max(e.b));groups.entry(k).or_default().push(e.index);
  if norm(e.d())==0.{let leaf=graph::leaf_for_zero(e,&g,&s);let eligible=leaf.is_some()&&editable(&s,&g,e.index);
   if eligible {r.eligible_actions.push(action(&s,"REMOVE_ZERO_LEAF",e.index,leaf,&r.input_sha256));}
   r.issues.push(issue("ZERO_LENGTH",if eligible{"REVIEW_SELECTABLE"}else{"HOLD"},vec![e.a,e.b],vec![e.index],if eligible{"Ownerless exact zero-length leaf; selection and preview required.".into()}else{"Protected, non-leaf, carry-forward, frame or unknown ownership prevents bounded deletion.".into()},Some(0.)));
  }
 }
 for ((a,b),idx)in groups{if idx.len()<2{continue;}let first=&s.elements[idx[0]];let mut identical=true;
  for &i in &idx[1..]{let e=&s.elements[i];if e.material!=first.material||s.text[e.span.0..e.span.1]!=s.text[first.span.0..first.span.1]{identical=false;}}
  // Only two exact occurrences; conflict with other same-pair operations is intentionally held.
  let selectable=idx.len()==2&&identical&&norm(first.d())>0.&&editable(&s,&g,idx[1])&&!s.protected.contains(&a)&&!s.protected.contains(&b);
  if selectable{r.eligible_actions.push(action(&s,"REMOVE_EXACT_DUPLICATE",idx[1],None,&r.input_sha256));}
  r.issues.push(issue("PARALLEL_ELEMENTS",if selectable{"REVIEW_SELECTABLE"}else{"HOLD"},vec![a,b],idx,if selectable{"Two byte-identical oriented ownerless occurrences with equal material. Review real engineering intent before removing one.".into()}else{"Same node pair is not sufficient to delete; geometry/material/raw custody or multiplicity not identical.".into()},None));
 }
 let mut segs=Vec::new();for e in &s.elements{if let(Some(&p),Some(&q))=(g.world.get(&e.a),g.world.get(&e.b)){if norm(sub(q,p))>1e-9{let(min,max)=aabb(p,q);segs.push(Seg{i:e.index,a:e.a,b:e.b,p,q,min,max});}if r.segments.len()<12000{r.segments.push(SegmentView{index:e.index,from:e.a,to:e.b,a:p,b:q,protected:e.iel.iter().any(|&v|v>0)||s.protected.contains(&e.a)||s.protected.contains(&e.b)});}else{r.display_truncated=true;}}}
 // Axis sweep based on largest global extent. Budget explicitly bounds worst-case rack density.
 let mut lo=[f64::INFINITY;3];let mut hi=[f64::NEG_INFINITY;3];for s in &segs{for j in 0..3{lo[j]=lo[j].min(s.min[j]);hi[j]=hi[j].max(s.max[j]);}}
 let ax=(0..3).max_by(|&a,&b|(hi[a]-lo[a]).total_cmp(&(hi[b]-lo[b]))).unwrap_or(0);
 segs.sort_by(|a,b|a.min[ax].total_cmp(&b.min[ax]).then(a.i.cmp(&b.i)));let mut active:Vec<usize>=Vec::new();let mut count=0usize;let mut complete=true;let cos=opts.angle_deg.to_radians().cos();
 'overlap:for (k,s1)in segs.iter().enumerate(){active.retain(|&q|segs[q].max[ax]+opts.carrier_perp_mm>=s1.min[ax]);for &q in &active{count+=1;if count>opts.max_pair_checks||r.issues.len()>10000{complete=false;break 'overlap;}let s2=&segs[q];if !overlaps(s1,s2,opts.carrier_perp_mm)||(s1.a.min(s1.b),s1.a.max(s1.b))==(s2.a.min(s2.b),s2.a.max(s2.b)){continue;}
  let d=sub(s1.q,s1.p);let e=sub(s2.q,s2.p);let l=norm(d);let m=norm(e);if (dot(d,e)/(l*m)).abs()<cos{continue;}
  let(a,p,_)=projection(s2.p,s1.p,s1.q).unwrap();let(b,q,_)=projection(s2.q,s1.p,s1.q).unwrap();
  if p.max(q)>opts.carrier_perp_mm{continue;}let ov=l.min(a.max(b))-0f64.max(a.min(b));if ov>opts.overlap_mm{let shared=[s1.a,s1.b].iter().any(|n|*n==s2.a||*n==s2.b);
   r.issues.push(issue(if shared{"POSSIBLE_FOLDBACK"}else{"POSSIBLE_CARRIER_OVERLAP"},"REVIEW_NOT_AUTHORIZED",vec![s1.a,s1.b,s2.a,s2.b],vec![s1.i,s2.i],format!("Projected overlap {:.4} mm. Source connectivity, fittings, materials, supports and jacket intent require review; never remove automatically.",ov),Some(ov)));
  }
 }active.push(k);}
 // Spatial endpoint grid; exact distance filter, no automatic matching, reserve budget.
 let endpoints:Vec<(i32,V)>=g.world.iter().filter(|(n,_)|g.incident[n].len()==1).map(|(&n,&p)|(n,p)).collect();
 let cell=opts.gap_mm.max(1e-5);let key=|p:V|->(i64,i64,i64){((p[0]/cell).floor()as i64,(p[1]/cell).floor()as i64,(p[2]/cell).floor()as i64)};
 let mut grid:BTreeMap<(i64,i64,i64),Vec<(i32,V)>>=BTreeMap::new();for &(n,p)in &endpoints{grid.entry(key(p)).or_default().push((n,p));}
 if complete{'gaps:for &(n,p)in &endpoints{let(x,y,z)=key(p);for dx in -1..=1{for dy in -1..=1{for dz in -1..=1{if let Some(v)=grid.get(&(x+dx,y+dy,z+dz)){for &(m,q)in v{if m<=n{continue;}count+=1;if count>opts.max_pair_checks||r.issues.len()>10000{complete=false;break 'gaps;}let d=norm(sub(p,q));if d<=opts.gap_mm&&g.incident[&n][0]!=g.incident[&m][0]{
  r.issues.push(issue("POSSIBLE_ENDPOINT_GAP","REVIEW_NOT_AUTHORIZED",vec![n,m],vec![g.incident[&n][0],g.incident[&m][0]],format!("Distance {:.4} mm; candidate only, no interpretation of weld, spool, elbow or mechanical boundary.",d),Some(d)));
 }}}}}}}}
 // Report endpoint ambiguity symmetrically, without choosing a winner.
 let mut alternatives:BTreeMap<i32,Vec<i32>>=BTreeMap::new();
 for i in &r.issues{if i.kind=="POSSIBLE_ENDPOINT_GAP"&&i.nodes.len()==2{alternatives.entry(i.nodes[0]).or_default().push(i.nodes[1]);alternatives.entry(i.nodes[1]).or_default().push(i.nodes[0]);}}
 for (n,alts)in alternatives{if alts.len()>1{let mut ids=vec![n];ids.extend(alts);r.issues.push(issue("AMBIGUOUS_ENDPOINT","HOLD",ids,vec![],"Multiple close candidates; no reciprocal winner or connector inferred.".into(),None));}}
 // Bend tangent exclusion calculated only from explicit positive native radius and unique adjacent member.
 let mut tangent:BTreeMap<usize,[f64;2]>=BTreeMap::new();
 for e in &s.elements{let p=e.iel[0];if p==0{continue;}let block=s.rows("BEND")[(p-1)*3];
 let radius=admission::tokens(block.content(s.text),block.start).ok().and_then(|v|v.first().map(|x|x.value)).unwrap_or(0.);
 if radius<=0.||g.incident[&e.b].len()!=2||norm(e.d())<=1e-9{continue;}
 let j=*g.incident[&e.b].iter().find(|&&j|j!=e.index).unwrap_or(&e.index);if j==e.index{continue;}let ne=&s.elements[j];let nd=if ne.a==e.b{ne.d()}else{mul(ne.d(),-1.)};
 if norm(nd)<=1e-9{continue;}let theta=(dot(e.d(),nd)/(norm(e.d())*norm(nd))).clamp(-1.,1.).acos();
 if theta>0.001&&theta<std::f64::consts::PI-0.001{let t=radius*(theta/2.).tan();let v=tangent.entry(e.index).or_insert([0.;2]);v[1]=v[1].max(t);let v=tangent.entry(j).or_insert([0.;2]);let k=if ne.a==e.b{0}else{1};v[k]=v[k].max(t);}
 }
 // Endpoint-to-segment sweep: sorted endpoint events + active segments; exact carrier projection.
 if complete{let mut ep=endpoints;ep.sort_by(|a,b|a.1[ax].total_cmp(&b.1[ax]).then(a.0.cmp(&b.0)));let mut cur=0;active.clear();
 'tee:for(n,p)in ep{while cur<segs.len()&&segs[cur].min[ax]<=p[ax]+opts.gap_mm{active.push(cur);cur+=1;}active.retain(|&i|segs[i].max[ax]+opts.gap_mm>=p[ax]);
 for &i in &active{count+=1;if count>opts.max_pair_checks||r.issues.len()>10000{complete=false;break 'tee;}let ss=&segs[i];if ss.a==n||ss.b==n||(0..3).any(|j|p[j]<ss.min[j]-opts.gap_mm||p[j]>ss.max[j]+opts.gap_mm){continue;}
 if let Some((t,d,l))=projection(p,ss.p,ss.q){if t>1.&&t<l-1.&&d<=opts.gap_mm{let [ts,te]=tangent.get(&ss.i).copied().unwrap_or([0.;2]);let protected=s.elements[ss.i].iel.iter().any(|&p|p>0)||s.protected.contains(&n);let in_tangent=(ts>0.&&t<=ts)||(te>0.&&l-t<=te);
 let (kind,disposition)=if in_tangent{("BRANCH_ON_BEND_TANGENT","HOLD")}else if protected{("BRANCH_ON_PROTECTED_MEMBER","HOLD")}else{("POSSIBLE_BRANCH_ON_RUN","REVIEW_NOT_AUTHORIZED")};
 r.issues.push(issue(kind,disposition,vec![n,ss.a,ss.b],vec![g.incident[&n][0],ss.i],format!("Interior projection {:.4} mm / {:.4} mm; offset {:.4} mm; known tangent exclusions {:.4}/{:.4} mm. Tee/fitting/support and exact port authority required.",t,l,d,ts,te),Some(d)));}}
 }}}
 if !complete{r.issues.push(issue("SCAN_BUDGET","HOLD",vec![],vec![],"Pair budget reached; incomplete diagnosis, no write eligibility.".into(),None));}
 // Any global uncertainty or mixed proposed action conflicts holds all mutations.
 if !complete||!s.issues.is_empty()||!g.bad_components.is_empty()||r.issues.iter().any(|i|i.disposition=="HOLD"){r.eligible_actions.clear();for i in &mut r.issues{if i.disposition=="REVIEW_SELECTABLE"{i.disposition="HOLD".into();}}}
 // Reviewed exact deletions must be isolated from any other geometric proposal touching its nodes.
 let eligible_before=r.eligible_actions.clone();
 r.eligible_actions.retain(|a|!r.issues.iter().any(|i|i.disposition=="REVIEW_NOT_AUTHORIZED"&&(i.nodes.contains(&a.from)||i.nodes.contains(&a.to))));
 for a in eligible_before{if !r.eligible_actions.iter().any(|v|v.id==a.id){for i in &mut r.issues{if i.elements.contains(&a.element_index)&&i.disposition=="REVIEW_SELECTABLE"{i.disposition="HOLD".into();}}}}
 let (pg,mut port_issues)=crate::ports::analyze(&s,&g,opts);
 if !pg.scan_complete{complete=false;port_issues.push(issue("PORT_SCAN_BUDGET","HOLD",vec![],vec![],"Directional port scan reached budget; no write eligibility.".into(),None));}
 r.inspected_pairs=count+pg.pair_checks;r.scan_complete=complete;r.port_graph=Some(pg);
 r.issues.extend(port_issues);
 // Any new protected or ambiguous port issue invalidates an otherwise selectable deletion.
 if !complete||!s.issues.is_empty()||!g.bad_components.is_empty(){r.eligible_actions.clear();for i in &mut r.issues{if i.disposition=="REVIEW_SELECTABLE"{i.disposition="HOLD".into();}}}
 r.eligible_actions.retain(|a|!r.issues.iter().any(|i|(i.disposition=="REVIEW_NOT_AUTHORIZED"||i.disposition=="HOLD")&&(i.nodes.contains(&a.from)||i.nodes.contains(&a.to)||i.elements.contains(&a.element_index))));
 
 for i in &mut r.issues{if i.disposition=="REVIEW_SELECTABLE"&&!r.eligible_actions.iter().any(|a|i.elements.contains(&a.element_index)){i.disposition="HOLD".into();}}
 r.status=if !s.issues.is_empty()||!complete||r.issues.iter().any(|i|i.disposition=="HOLD"){"HOLD"}else if !r.issues.is_empty(){"REVIEW"}else{"DIAGNOSTIC_COMPLETE_NOT_ENGINEERING_QUALIFIED"}.into();r
}
