//! Strict bounded native V11/V14 neutral text admission. Byte-spans retain original line endings.
use serde::{Serialize,Deserialize};
use std::collections::{BTreeMap,BTreeSet};
use sha2::{Sha256,Digest};
pub const SECTIONS:&[&str]=&["VERSION","CONTROL","ELEMENTS","AUX_DATA","NODENAME","BEND","RIGID","EXPJT","RESTRANT","DISPLMNT","FORCMNT","UNIFORM","WIND","OFFSETS","ALLOWBLS","SIF&TEES","REDUCERS","FLANGES","EQUIPMNT","HANGERS","MISCEL_1","UNITS","COORDS"];
pub const FAMILIES:[&str;15]=["BEND","RIGID","EXPJT","RESTRANT","DISPLMNT","FORCMNT","UNIFORM","WIND","OFFSETS","ALLOWBLS","SIF&TEES","NODENAME","REDUCERS","FLANGES","EQUIPMNT"];
pub const WIDTH:[usize;15]=[3,1,1,24,20,20,6,1,1,26,10,1,1,12,6];
const COUNT_V11:[usize;15]=[6,7,8,9,10,11,12,13,14,15,16,3,4,5,19];
const COUNT_V14:[usize;15]=[6,7,8,9,10,11,12,13,14,15,16,3,4,5,18];
// Native format envelope: V14 has 28 ALLOWBLS rows, 14 SIF rows (two
// independent 7-row slots), 2 REDUCERS rows, and EQUIPMNT at CONTROL[18].
// Read and hash the complete original block, never project to V11.
pub const WIDTH_V14:[usize;15]=[3,1,1,24,20,20,6,1,1,28,14,1,2,12,6];
pub const MAX_BYTES:usize=128*1024*1024;
pub const MAX_ELEMENTS:usize=60_000;
pub const MAX_NODE:i32=99_999_999;
pub fn sha(s:&str)->String { format!("{:x}",Sha256::digest(s.as_bytes())) }
#[derive(Debug,Clone,Serialize,Deserialize)]
pub struct Problem{pub code:String,pub section:String,pub message:String}
pub fn err(code:&str,sec:&str,msg:impl Into<String>)->Problem{Problem{code:code.into(),section:sec.into(),message:msg.into()}}
pub type R<T>=Result<T,Problem>;
#[derive(Debug,Clone,Copy)]
pub struct Line{pub start:usize,pub content_end:usize,pub end:usize}
impl Line{pub fn content<'a>(&self,s:&'a str)->&'a str{&s[self.start..self.content_end]} pub fn raw<'a>(&self,s:&'a str)->&'a str{&s[self.start..self.end]}}
#[derive(Debug,Clone)]
pub struct Token{pub start:usize,pub end:usize,pub value:f64}
#[derive(Debug,Clone)]
pub struct Element{pub index:usize,pub a:i32,pub b:i32,pub vals:Vec<f64>,pub iel:[usize;15],pub span:(usize,usize),pub meta_neutral:bool,pub material:i32}
impl Element{pub fn d(&self)->[f64;3]{[self.vals[2],self.vals[3],self.vals[4]]}}
#[derive(Debug,Clone,Serialize,Deserialize,PartialEq,Eq,PartialOrd,Ord)]
pub struct Owner{pub family:String,pub pointer:usize,pub from:i32,pub to:i32,pub element_index:usize,pub block_sha256:String}
#[derive(Debug,Clone,Serialize,Deserialize,PartialEq,Eq)]
pub struct SourceHeader{pub version:[i32;3],pub profile:String,pub length_unit:String,pub elements:usize,pub coordinate_seeds:usize,pub referenced_keys:usize,pub owner_occurrences:usize,pub auxiliary_counts:BTreeMap<String,usize>,pub hanger_nodes:Vec<i32>}
#[derive(Debug,Clone,Serialize,Deserialize,PartialEq)]
pub struct NodeRef{pub family:String,pub pointer:usize,pub slot:usize,pub role:String,pub node:i32,pub raw_type:Option<f64>,pub raw_gap:Option<f64>,pub raw_friction:Option<f64>,pub raw_stiffness:Option<f64>}
#[derive(Debug,Clone)]
pub struct Source<'a>{pub text:&'a str,pub lines:Vec<Line>,pub sections:BTreeMap<String,(usize,usize)>,pub elements:Vec<Element>,pub seeds:BTreeMap<i32,[f64;3]>,pub owners:Vec<Owner>,pub protected:BTreeSet<i32>,pub node_refs:Vec<NodeRef>,pub external_cnodes:BTreeSet<i32>,pub issues:Vec<Problem>,pub header:SourceHeader,pub control_token:Token,pub material_tokens:Vec<Token>,pub material_rows:Vec<usize>,pub counts:Vec<usize>}
impl<'a> Source<'a>{pub fn rows(&self,n:&str)->&[Line]{self.sections.get(n).map(|&(a,b)|&self.lines[a..b]).unwrap_or(&[])}
 pub fn section_bytes(&self,n:&str)->&str{let r=self.rows(n);match(r.first(),r.last()){(Some(a),Some(b))=>&self.text[a.start..b.end],_=>""}}}
fn lines(s:&str)->Vec<Line>{let mut v=Vec::new();let mut i=0;for l in s.split_inclusive('\n'){let end=i+l.len();let mut ce=end;if l.ends_with('\n'){ce-=1;}if ce>i&&s.as_bytes()[ce-1]==b'\r'{ce-=1;}v.push(Line{start:i,content_end:ce,end});i=end;}v}
fn parse_header(l:&str)->Option<&str>{let l=l.trim_start_matches('\u{feff}').trim();l.strip_prefix("#$").and_then(|x|{let n=x.trim();if n.is_empty()||n.contains(char::is_whitespace){None}else{Some(n)}})}
// Fully consume numeric fields, including Fortran D and glued signed scientific values.
// Any other token, NaN, infinity, comma or ambiguous unsigned compression is rejected.
pub fn tokens(s:&str,base:usize)->Result<Vec<Token>,String>{
 let b=s.as_bytes();let mut i=0;let mut out=Vec::new();while i<b.len(){
  if b[i].is_ascii_whitespace(){i+=1;continue;}let start=i;
  if b[i]==b'+'||b[i]==b'-'{i+=1;}
  let mut nd=0;while i<b.len()&&b[i].is_ascii_digit(){i+=1;nd+=1;}
  if i<b.len()&&b[i]==b'.'{i+=1;while i<b.len()&&b[i].is_ascii_digit(){i+=1;nd+=1;}}
  if nd==0{return Err(format!("non-numeric token at byte {}",base+start));}
  if i<b.len()&&matches!(b[i],b'E'|b'e'|b'D'|b'd'){i+=1;if i<b.len()&&matches!(b[i],b'+'|b'-'){i+=1;}let st=i;while i<b.len()&&b[i].is_ascii_digit(){i+=1;}if i==st{return Err("missing exponent".into());}}
  if i<b.len()&&!b[i].is_ascii_whitespace()&&!matches!(b[i],b'+'|b'-'){return Err(format!("non-delimited numeric field at {}",base+i));}
  let t=s[start..i].replace(['D','d'],"E");let v=t.parse::<f64>().map_err(|_|"numeric parse failed")?;if !v.is_finite(){return Err("nonfinite numeric field".into());}
  out.push(Token{start:base+start,end:base+i,value:v});
 }Ok(out)
}
fn nums(l:Line,s:&str,sec:&str)->R<Vec<Token>>{tokens(l.content(s),l.start).map_err(|e|err("NUMERIC_LEXICAL",sec,e))}
fn ints(l:Line,s:&str,sec:&str)->R<Vec<Token>>{let v=nums(l,s,sec)?;if v.iter().any(|t|!s[t.start..t.end].bytes().all(|c|c.is_ascii_digit())||t.value>MAX_NODE as f64){return Err(err("INTEGER_LEXICAL",sec,"expected nonnegative lexical integer fields"));}Ok(v)}
fn id(v:f64,sec:&str)->R<i32>{if v>0.&&v.fract()==0.&&v<=MAX_NODE as f64{Ok(v as i32)}else{Err(err("NODE_ID",sec,format!("invalid node id {v}")))}}
fn opt_id(v:f64,sec:&str)->R<Option<i32>>{if v==0.|| (v+1.0101).abs()<1e-6 ||(v+2.0202).abs()<1e-6 {Ok(None)}else if v<0. {Err(err("AUX_NODE_ID",sec,format!("unknown negative node sentinel {v}")))}else{id(v,sec).map(Some)}}
pub fn parse(text:&str)->R<Source<'_>>{
 if text.len()>MAX_BYTES||text.contains('\0'){return Err(err("INPUT_LIMIT","FILE","file exceeds 128 MiB or contains a NUL byte"));}
 let ls=lines(text);let mut section_map=BTreeMap::new();let mut last:Option<(String,usize,usize)>=None;
 for(i,l)in ls.iter().enumerate(){let c=l.content(text);if let Some(n)=parse_header(c){
   let order=SECTIONS.iter().position(|x|*x==n).ok_or_else(||err("UNKNOWN_SECTION",n,"unsupported section"))?;
   if let Some((prev,st,prev_order))=last.take(){if order<=prev_order{return Err(err("SECTION_ORDER",n,"duplicate or out-of-order section"));}section_map.insert(prev,(st,i));}
   last=Some((n.to_string(),i+1,order));
 }else if last.is_none()&&!c.trim().is_empty(){return Err(err("FILE_HEADER","FILE","unexpected preamble before VERSION"));}
 else if c.trim_start().starts_with("#$"){return Err(err("SECTION_HEADER","FILE","unrecognized section header"));}}
 if let Some((n,st,_))=last{section_map.insert(n,(st,ls.len()));}
 for n in ["VERSION","CONTROL","ELEMENTS","MISCEL_1","UNITS"]{if !section_map.contains_key(n){return Err(err("MISSING_SECTION",n,"required native text section absent"));}}
 let rows=|n:&str|->&[Line]{section_map.get(n).map(|&(a,b)|&ls[a..b]).unwrap_or(&[])};
 let v=rows("VERSION").first().ok_or_else(||err("VERSION","VERSION","empty version"))?;
 let vv=nums(*v,text,"VERSION")?;if vv.len()!=3||vv[0].value!=5.||!matches!(vv[1].value,11.|14.)||vv[2].value<=0.||vv[2].value.fract()!=0.||vv[2].value>100000.{return Err(err("UNSUPPORTED_PROFILE","VERSION","only observed native 5/11 and 5/14 neutral text supported; XML/unknown HOLD"));}
 let dialect=vv[1].value as i32;let version=[5,dialect,vv[2].value as i32];let widths=if dialect==14{WIDTH_V14}else{WIDTH};let count_slots=if dialect==14{COUNT_V14}else{COUNT_V11};let sif_slot=widths[10]/2;
 let cr=rows("CONTROL");if cr.len()!=4{return Err(err("CONTROL_ROWS","CONTROL","Native V11/V14 requires four count rows"));}
 let mut ct=Vec::new();for(i,l)in cr.iter().enumerate(){let t=ints(*l,text,"CONTROL")?;if t.len()!=if i<3{6}else{1}{return Err(err("CONTROL_CARDINALITY","CONTROL","expected 6/6/6/1 lexical counts"));}ct.extend(t);}
 let counts:Vec<usize>=ct.iter().map(|x|x.value as usize).collect();
 let n=counts[0];if n==0||n>MAX_ELEMENTS{return Err(err("ELEMENT_LIMIT","CONTROL","zero or >60k elements outside admitted scope"));}
 if dialect==11&&(counts[17]!=0||counts[18]!=0){return Err(err("PROFILE_COUNT_VARIANT","CONTROL","unqualified V11 alternate counts at slots 17/18"));}
 if dialect==14&&counts[17]>1{return Err(err("PROFILE_COUNT_VARIANT","CONTROL","V14 IZUP must be zero (Y up) or one (Z up)"));}
 if counts[1]!=0{return Err(err("NOZZLE_LAYOUT","MISCEL_1","nozzle-bearing miscellaneous layout requires source qualification"));}
 if !rows("HANGERS").is_empty()||!rows("AUX_DATA").is_empty(){return Err(err("UNKNOWN_AUX_LAYOUT","AUX_DATA/HANGERS","nonempty opaque section requires qualification"));}
 let u=rows("UNITS");if u.len()!=28{return Err(err("UNITS_ROWS","UNITS","expected 28 rows"));}
 for(i,l)in u.iter().take(4).enumerate(){let q=nums(*l,text,"UNITS")?;if (i==0&&(q.first().map(|x|(x.value-25.4).abs()>1e-5).unwrap_or(true)))||q.len()!=if i<3{6}else{4}{return Err(err("UNITS_FIELDS","UNITS","invalid unit conversion rows"));}}
 if !matches!(u[4].content(text).trim().to_ascii_uppercase().as_str(),"METRIC"|"SI (MM)")||!u[6].content(text).trim().eq_ignore_ascii_case("mm."){return Err(err("UNSUPPORTED_UNITS","UNITS","only explicitly labelled metric mm geometry; other unit provenance HOLD"));}
 let nc=|j:usize|->usize{counts.get(count_slots[j]).copied().unwrap_or(0)};
 for j in 0..15{let expected=nc(j).checked_mul(widths[j]).ok_or_else(||err("COUNT_OVERFLOW",FAMILIES[j],"count overflow"))?;if rows(FAMILIES[j]).len()!=expected{return Err(err("AUX_CARDINALITY",FAMILIES[j],format!("{} rows vs expected {}",rows(FAMILIES[j]).len(),expected)));}}
 let er=rows("ELEMENTS");if er.len()!=n*15{return Err(err("ELEMENT_CARDINALITY","ELEMENTS",format!("{} rows vs {}",er.len(),n*15)));}
 let mr=rows("MISCEL_1");let mrn=n.div_ceil(6);if mr.len()<mrn+4{return Err(err("RRMAT_ROWS","MISCEL_1","insufficient material or execution rows"));}
 let mut materials=Vec::new();let mut material_rows=Vec::new();
 for(i,l)in mr.iter().take(mrn).enumerate(){let t=nums(*l,text,"MISCEL_1")?;let exp=(n-i*6).min(6);if t.len()!=exp||t.iter().any(|x|x.value.fract()!=0.||x.value<0.||x.value>MAX_NODE as f64){return Err(err("RRMAT_CARDINALITY","MISCEL_1",format!("row {} material count/integer invalid; expected {exp}",i+1)));}material_rows.extend(std::iter::repeat_n(i,t.len()));materials.extend(t);}
 let mut elements=Vec::with_capacity(n);let mut physical=BTreeSet::new();let mut owners=Vec::new();let mut owned=BTreeSet::new();
 let aux_hashes:Vec<Vec<String>>=(0..15).map(|j|rows(FAMILIES[j]).chunks(widths[j]).map(|block|sha(&text[block[0].start..block.last().unwrap().end])).collect()).collect();
 for(i,ch)in er.chunks_exact(15).enumerate(){
  let mut vals=Vec::with_capacity(53);for(j,l)in ch[..9].iter().enumerate(){let t=nums(*l,text,"ELEMENTS")?;if t.len()!=if j<8{6}else{5}{return Err(err("ELEMENT_FIELDS","ELEMENTS",format!("element {} row {} must contain exact 6/5 numeric fields",i+1,j+1)));}vals.extend(t.into_iter().map(|v|v.value));}
  let a=id(vals[0],"ELEMENTS")?;let b=id(vals[1],"ELEMENTS")?;if vals[2..5].iter().any(|x|x.abs()>1e10){return Err(err("GEOMETRY_RANGE","ELEMENTS","delta exceeds supported bounds"));}
  let read_iel=|st:usize|->Option<[usize;15]>{let mut out=Vec::new();for(k,l)in ch[st..st+3].iter().enumerate(){let t=ints(*l,text,"ELEMENTS").ok()?;if t.len()!=if k<2{6}else{3}{return None;}out.extend(t.into_iter().map(|x|x.value as usize));}out.try_into().ok()};
  let (iel,meta)=match(read_iel(12),read_iel(9)){(Some(x),None)=>(x,&ch[9..12]),(None,Some(x))=>(x,&ch[12..15]),_=>return Err(err("IEL_LEXICAL","ELEMENTS",format!("element {} does not have exactly one complete 6/6/3 nonnegative lexical IEL",i+1)))};
  let meta_neutral=meta[0].content(text).trim()=="0"&&meta[1].content(text).trim()=="0"&&meta[2].content(text).split_whitespace().eq(["-1","-1"]);
  physical.insert(a);physical.insert(b);
  for j in 0..15{let ptr=iel[j];if ptr>nc(j){return Err(err("IEL_DANGLING",FAMILIES[j],format!("element {} pointer {} exceeds declared {}",i+1,ptr,nc(j))));}if ptr>0{owned.insert((j,ptr));owners.push(Owner{family:FAMILIES[j].into(),pointer:ptr,from:a,to:b,element_index:i,block_sha256:aux_hashes[j][ptr-1].clone()});}}
  elements.push(Element{index:i,a,b,vals,iel,span:(ch[0].start,ch[14].end),meta_neutral,material:materials[i].value as i32});
 }
 for j in 0..15{for ptr in 1..=nc(j){if !owned.contains(&(j,ptr)){return Err(err("UNOWNED_AUX",FAMILIES[j],format!("raw block {ptr} has no IEL owner")));}}}
 let mut seeds=BTreeMap::new();let sr=rows("COORDS");
 if !sr.is_empty(){let c=ints(sr[0],text,"COORDS")?;if c.len()!=1||c[0].value as usize!=sr.len()-1{return Err(err("SEED_COUNT","COORDS","declared seed count does not match actual records"));}for l in &sr[1..]{let t=nums(*l,text,"COORDS")?;if t.len()!=4{return Err(err("SEED_FIELDS","COORDS","expected node and XYZ"));}let nn=id(t[0].value,"COORDS")?;if !physical.contains(&nn)||t[1..].iter().any(|x|x.value.abs()>1e12){return Err(err("SEED_REFERENCE","COORDS","seed node missing or coordinate out of bounds"));}if seeds.insert(nn,[t[1].value,t[2].value,t[3].value]).is_some(){return Err(err("DUPLICATE_SEED","COORDS",format!("duplicate seed {nn}")));}}}
 let mut protected=BTreeSet::new();let mut node_refs=Vec::new();let mut aux_nodes=BTreeSet::new();let mut external=BTreeSet::new();let mut issues=Vec::new();
 // Even opaque/future auxiliary references keep every associated physical endpoint protected.
 for o in &owners{protected.insert(o.from);protected.insert(o.to);}
 for (bp,blk) in rows("BEND").chunks(3).enumerate(){let mut t=Vec::new();for l in blk{t.extend(nums(*l,text,"BEND")?.into_iter().map(|v|v.value));}if t.len()<8{return Err(err("BEND_FIELDS","BEND","insufficient numeric bend fields"));}for (slot,p) in [3,5,7].into_iter().enumerate(){if let Some(id)=opt_id(t[p],"BEND")?{aux_nodes.insert(id);protected.insert(id);node_refs.push(NodeRef{family:"BEND".into(),pointer:bp+1,slot:slot+1,role:"BEND_NODE".into(),node:id,raw_type:None,raw_gap:None,raw_friction:None,raw_stiffness:None});}}}
 let known=|id:i32|physical.contains(&id)||aux_nodes.contains(&id);
 let mut refs=Vec::new();
 for (bp,blk) in rows("RESTRANT").chunks(24).enumerate(){for (slot,l) in blk.iter().step_by(4).enumerate(){let t=nums(*l,text,"RESTRANT")?;if t.len()<6{return Err(err("RESTRAINT_FIELDS","RESTRANT","restraint slot lacks NODE/CNODE"));}if let Some(n)=opt_id(t[0].value,"RESTRANT")?{refs.push(("RESTRANT",n));protected.insert(n);node_refs.push(NodeRef{family:"RESTRANT".into(),pointer:bp+1,slot:slot+1,role:"PRIMARY".into(),node:n,raw_type:Some(t[1].value),raw_stiffness:Some(t[2].value),raw_gap:Some(t[3].value),raw_friction:Some(t[4].value)});}if let Some(n)=opt_id(t[5].value,"RESTRANT")?{protected.insert(n);node_refs.push(NodeRef{family:"RESTRANT".into(),pointer:bp+1,slot:slot+1,role:"CNODE".into(),node:n,raw_type:Some(t[1].value),raw_stiffness:Some(t[2].value),raw_gap:Some(t[3].value),raw_friction:Some(t[4].value)});if !known(n){external.insert(n);}}}}
 for (sec,width,slots) in [("SIF&TEES",widths[10],vec![0,sif_slot]),("DISPLMNT",20,vec![0,10]),("FORCMNT",20,vec![0,10]),("FLANGES",12,vec![0]),("EQUIPMNT",6,vec![0])]{for (bp,blk) in rows(sec).chunks(width).enumerate(){if dialect==14&&sec=="FLANGES"{issues.push(err("V14_FLANGE_NODE_LAYOUT_UNQUALIFIED",sec,format!("raw flange block {} preserved with exact IEL owner/endpoints; no node-field authority",bp+1)));continue;}for (slot,&idx) in slots.iter().enumerate(){let t=nums(blk[idx],text,sec)?;if t.is_empty(){return Err(err("AUX_NODE_FIELDS",sec,"empty node field"));}if let Some(n)=opt_id(t[0].value,sec)?{refs.push((sec,n));protected.insert(n);node_refs.push(NodeRef{family:sec.into(),pointer:bp+1,slot:slot+1,role:"PRIMARY".into(),node:n,raw_type:if sec=="SIF&TEES"{t.get(1).map(|x|x.value)}else{None},raw_stiffness:None,raw_gap:None,raw_friction:None});}}}}
 for (sec,n)in refs{if !known(n){issues.push(err("UNRESOLVED_AUX_NODE",sec,format!("node {n} has no physical/bend owner")));}}
 let mut hangers=Vec::new();let tail=&mr[mrn..];if counts[2]>0{
  if counts[2]>6||tail.len()<7{return Err(err("HANGER_LAYOUT","MISCEL_1","only observed single packed IHGRNODE row layout admitted"));}
  let t=ints(tail[2],text,"MISCEL_1")?;if t.len()!=counts[2]{return Err(err("HANGER_INVENTORY_UNRESOLVED","MISCEL_1","declared hangers not bound to exact IHGRNODE row"));}
  for x in t{let n=id(x.value,"MISCEL_1")?;if !known(n)||hangers.contains(&n){return Err(err("HANGER_INVENTORY_UNRESOLVED","MISCEL_1",format!("invalid/duplicate hanger node {n}")));}hangers.push(n);protected.insert(n);node_refs.push(NodeRef{family:"MISCEL_1".into(),pointer:hangers.len(),slot:1,role:"IHGRNODE".into(),node:n,raw_type:None,raw_stiffness:None,raw_gap:None,raw_friction:None});}
 }else if tail.len()!=4{return Err(err("MISCEL_LAYOUT","MISCEL_1","unknown miscellaneous payload without declared hangers"));}
 // Preserve unparsed fields as opaque. No destructive write of any other auxiliary family.
 for n in seeds.keys(){protected.insert(*n);}
 let aux_counts=BTreeMap::from_iter((0..15).map(|j|(FAMILIES[j].into(),nc(j))));
 let header=SourceHeader{version,profile:format!("V{}_NATIVE_BOUNDED",dialect),length_unit:"mm".into(),elements:n,coordinate_seeds:seeds.len(),referenced_keys:owned.len(),owner_occurrences:owners.len(),auxiliary_counts:aux_counts,hanger_nodes:hangers};
 Ok(Source{text,lines:ls,sections:section_map,elements,seeds,owners,protected,node_refs,external_cnodes:external,issues,header,control_token:ct[0].clone(),material_tokens:materials,material_rows,counts})
}
