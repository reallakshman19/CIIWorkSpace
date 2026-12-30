//! Explicitly reviewed isolated deletion transaction. Never writes a supplied file.
use crate::{admission::{self,Source,sha},diagnose::{self,Action,Options},graph};
use serde::{Serialize,Deserialize};
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct Patch{pub start:usize,pub end:usize,pub before_sha256:String,pub after:String,pub purpose:String}
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct Preview{pub status:String,pub reason:Option<String>,pub input_sha256:String,pub options_sha256:String,pub action:Option<Action>,pub patches:Vec<Patch>,pub post_sha256:Option<String>,pub preview_sha256:Option<String>,pub before_elements:usize,pub after_elements:usize,pub before_seeds:usize,pub after_seeds:usize,pub before_owners:usize,pub after_owners:usize,pub unchanged_spans_verified:bool,pub engineering_authority:String}
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct Applied{pub status:String,pub reason:Option<String>,pub source_sha256:String,pub post_sha256:String,pub output_text:String,pub selected_action:Option<Action>,pub preview_sha256:Option<String>,pub engineering_authority:String,pub export_reviewed_copy:bool}
fn patch(text:&str,start:usize,end:usize,after:String,purpose:&str)->Patch{Patch{start,end,before_sha256:sha(&text[start..end]),after,purpose:purpose.into()}}
fn right(s:&str,width:usize)->Result<String,String>{if s.len()>width{return Err("raw field span width insufficient; no reformat permitted".into());}Ok(format!("{:>width$}",s))}
fn material_field(src:&Source,idx:usize)->(usize,usize){
 let t=&src.material_tokens[idx];let rows=src.rows("MISCEL_1");let row=src.material_rows[idx];
 let st=if idx>0&&src.material_rows[idx-1]==row{src.material_tokens[idx-1].end}else{rows[row].start};(st,t.end)
}
fn build(src:&Source,a:&Action)->Result<Vec<Patch>,String>{
 let i=a.element_index;let e=src.elements.get(i).ok_or("missing selected element")?;
 if sha(&src.text[e.span.0..e.span.1])!=a.source_span_sha256{return Err("element preimage mismatch".into());}
 let old_n=src.elements.len();if old_n<=1{return Err("empty model forbidden".into());}
 let count=&src.control_token;let line=src.rows("CONTROL")[0];let new=(old_n-1).to_string();
 let mut patches=vec![patch(src.text,line.start,count.end,right(&new,count.end-line.start)?,"CONTROL NUMELT only"),patch(src.text,e.span.0,e.span.1,String::new(),"delete exact selected 15 raw record rows")];
 for j in i..old_n-1{
  let (st,en)=material_field(src,j);let t=&src.material_tokens[j+1];let lex=&src.text[t.start..t.end];let replacement=right(lex,en-st)?;
  if src.text[st..en]!=replacement{patches.push(patch(src.text,st,en,replacement,"shift exact existing RRMAT lexeme into earlier material slot"));}
 }
 let j=old_n-1;let row=src.material_rows[j];
 if j%6==0{let l=src.rows("MISCEL_1")[row];patches.push(patch(src.text,l.start,l.end,String::new(),"remove empty final RRMAT row"));}
 else {let(st,en)=material_field(src,j);patches.push(patch(src.text,st,en,String::new(),"remove last material token, preserving original suffix/newline"));}
 patches.sort_by_key(|p|p.start);Ok(patches)
}
pub fn patch_bytes(text:&str,p:&[Patch])->Result<String,String>{
 let mut out=String::with_capacity(text.len());let mut pos=0;for x in p{if x.start<pos||x.end<x.start||x.end>text.len()||!text.is_char_boundary(x.start)||!text.is_char_boundary(x.end)||sha(&text[x.start..x.end])!=x.before_sha256{return Err("invalid/overlapping patch or preimage mismatch".into());}
 out.push_str(&text[pos..x.start]);out.push_str(&x.after);pos=x.end;}out.push_str(&text[pos..]);Ok(out)
}
fn ledger(s:&Source)->Vec<(String,usize,i32,i32,String)>{
 let mut v:Vec<_>=s.owners.iter().map(|o|(o.family.clone(),o.pointer,o.from,o.to,o.block_sha256.clone())).collect();v.sort();v
}
fn prove(pre:&Source,post:&Source,a:&Action,opts:&Options)->Result<(),String>{
 if post.elements.len()+1!=pre.elements.len()||post.counts[1..]!=pre.counts[1..]||pre.seeds!=post.seeds||pre.header.coordinate_seeds!=post.header.coordinate_seeds||ledger(pre)!=ledger(post)||pre.node_refs!=post.node_refs||pre.header!=post.header_with_elements(pre.header.elements){return Err("cardinality, source seed or auxiliary owner ledger changed".into());}
 // Every surviving 15-line record and its RRMAT value must match byte-for-byte / exact numeric.
 for (old,new) in pre.elements.iter().filter(|e|e.index!=a.element_index).zip(post.elements.iter()){
  if pre.text[old.span.0..old.span.1]!=post.text[new.span.0..new.span.1]||old.material!=new.material{return Err("surviving element bytes/material changed".into());}}
 for n in admission::SECTIONS{if !matches!(*n,"CONTROL"|"ELEMENTS"|"MISCEL_1")&&pre.section_bytes(n)!=post.section_bytes(n){return Err(format!("unapproved section changed: {n}"));}}
 let p=graph::make(pre,opts.frame_tolerance_mm);let q=graph::make(post,opts.frame_tolerance_mm);
 if !p.bad_components.is_empty()||!q.bad_components.is_empty()||p.facts.component_count!=q.facts.component_count{return Err("geometry/frame or component regression".into());}
 let mut nodes:Vec<i32>=p.incident.keys().copied().filter(|n|Some(*n)!=a.delete_node).collect();nodes.sort_unstable();let after:Vec<i32>=q.incident.keys().copied().collect();if nodes!=after{return Err("unapproved node deletion or addition".into());}
 for n in &nodes{if graph::norm(graph::sub(p.world[n],q.world[n]))>1e-7{return Err(format!("retained node {n} coordinate changed"));}}
 // Component membership must be identical up to the single explicitly selected leaf deletion.
 let mut expected:Vec<Vec<i32>>=p.facts.components.iter().map(|c|c.nodes.iter().copied().filter(|n|Some(*n)!=a.delete_node).collect()).collect();let mut actual:Vec<Vec<i32>>=q.facts.components.iter().map(|c|c.nodes.clone()).collect();expected.sort();actual.sort();if expected!=actual{return Err("component member custody changed".into());}
 Ok(())
}
use crate::admission::SourceHeader;
trait HeaderAdjusted{fn header_with_elements(&self,n:usize)->SourceHeader;}
impl HeaderAdjusted for Source<'_>{fn header_with_elements(&self,n:usize)->SourceHeader{let mut h=self.header.clone();h.elements=n;h}}
pub fn preview(text:&str,opts:&Options,id:&str)->Preview{
 let d=diagnose::inspect(text,opts);let mut out=Preview{status:"HOLD".into(),reason:None,input_sha256:d.input_sha256.clone(),options_sha256:d.options_sha256.clone(),action:None,patches:vec![],post_sha256:None,preview_sha256:None,before_elements:d.header.as_ref().map(|h|h.elements).unwrap_or(0),after_elements:d.header.as_ref().map(|h|h.elements).unwrap_or(0),before_seeds:d.header.as_ref().map(|h|h.coordinate_seeds).unwrap_or(0),after_seeds:d.header.as_ref().map(|h|h.coordinate_seeds).unwrap_or(0),before_owners:d.owners.len(),after_owners:d.owners.len(),unchanged_spans_verified:false,engineering_authority:"HOLD_LICENSED_CAESAR_AND_ENGINEERING_REVIEW".into()};
 let Some(a)=d.eligible_actions.iter().find(|a|a.id==id).cloned()else{out.reason=Some("Selected action is invalid, stale, protected or not eligible in current source/options".into());return out;};
 let proof=(||{let pre=admission::parse(text).map_err(|e|e.message)?;let patches=build(&pre,&a)?;let post_text=patch_bytes(text,&patches)?;let post=admission::parse(&post_text).map_err(|e|e.message)?;if !post.issues.is_empty(){return Err("postimage auxiliary issue".into());}prove(&pre,&post,&a,opts)?;Ok::<_,String>((patches,sha(&post_text),post.elements.len(),post.seeds.len(),post.owners.len()))})();
 match proof{Ok((p,h,ne,ns,no))=>{out.status="REVIEW_PREVIEW_READY".into();out.preview_sha256=Some(sha(&serde_json::to_string(&(&d.input_sha256,&d.options_sha256,&a,&p,&h)).unwrap()));out.action=Some(a);out.patches=p;out.post_sha256=Some(h);out.after_elements=ne;out.after_seeds=ns;out.after_owners=no;out.unchanged_spans_verified=true;},Err(e)=>out.reason=Some(e)}
 out
}
pub fn apply(text:&str,opts:&Options,id:&str,expected:&str,confirmed:bool)->Applied{
 let hash=sha(text);let mut out=Applied{status:"HOLD".into(),reason:None,source_sha256:hash.clone(),post_sha256:hash,output_text:text.to_string(),selected_action:None,preview_sha256:None,engineering_authority:"HOLD_LICENSED_CAESAR_AND_ENGINEERING_REVIEW".into(),export_reviewed_copy:false};
 if !confirmed{out.reason=Some("Explicit confirmation of preview required".into());return out;}
 let p=preview(text,opts,id);if p.status!="REVIEW_PREVIEW_READY"||p.preview_sha256.as_deref()!=Some(expected){out.reason=Some("Stale or rejected preview; no mutation".into());return out;}
 match patch_bytes(text,&p.patches){Ok(v)if Some(sha(&v))==p.post_sha256=>{out.status="REVIEWED_COPY_CREATED".into();out.post_sha256=sha(&v);out.output_text=v;out.selected_action=p.action;out.preview_sha256=p.preview_sha256;out.export_reviewed_copy=true;},_=>out.reason=Some("Postimage digest mismatch; returned original".into())}out
}
pub fn undo(original:&str,current:&str,expected_source:&str,expected_post:&str)->Applied{
 let ok=sha(original)==expected_source&&sha(current)==expected_post;
 Applied{status:if ok{"UNDO_ORIGINAL_RESTORED"}else{"HOLD_STALE_UNDO"}.into(),reason:if ok{None}else{Some("Original/current digest mismatch".into())},source_sha256:sha(current),post_sha256:sha(if ok{original}else{current}),output_text:if ok{original}else{current}.into(),selected_action:None,preview_sha256:None,engineering_authority:"HOLD_LICENSED_CAESAR_AND_ENGINEERING_REVIEW".into(),export_reviewed_copy:false}
}
