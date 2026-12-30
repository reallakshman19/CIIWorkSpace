import {inventory} from './topology-resolver.mjs';
import {reducerResolution} from './reducer-resolution.mjs';
import {admittedProfile,dialectFromText,layoutFor} from './native-dialect.mjs';
// M18 explicit source-bound CII V11/V14 fitting transaction preview.
// Separate from geometry classification and closure: no inferred type or SIF.
// Inputs are reviewed user/authority selections, not heuristic outputs.
function invariant(ok,message){if(!ok)throw Error(message)}
const number=v=>Number(String(v).trim().replace(/[dD]/,'E'));
const fnum=v=>{invariant(Number.isFinite(v),'Nonfinite fitting field');const x=Number.isInteger(v)?v.toFixed(1):String(v);invariant(x.length<=13,'Native real field width exceeded');return x};
const fInt=v=>{invariant(Number.isSafeInteger(v)&&v>=0,'Invalid IEL integer');return String(v)};
function patchField(row,k,value){
 const start=2+k*13,end=start+13;
 invariant(row.length>=end&&row.slice(0,2)==='  '&&String(value).length<=13,'Unexpected native field shape');
 return row.slice(0,start)+String(value).padStart(13,' ')+row.slice(end);
}
function ints(row,n){if(row.length!==2+n*13||row.slice(0,2)!=='  ')return null;const v=Array.from({length:n},(_,k)=>row.slice(2+13*k,15+13*k).trim());return v.every(x=>/^\d+$/.test(x))?v.map(Number):null}
function reals(row,n){invariant(row.length===2+n*13&&row.slice(0,2)==='  ','Unexpected fixed real row');const v=Array.from({length:n},(_,k)=>number(row.slice(2+13*k,15+13*k)));invariant(v.every(Number.isFinite),'Invalid native numeric field');return v}
function realrow(v){return '  '+v.map(x=>fnum(x).padStart(13,' ')).join('')}
async function digest(s){
 const a=new TextEncoder().encode(s),d=await globalThis.crypto.subtle.digest('SHA-256',a);return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function previewNativeFittings(text,report,actions,{sourceSha256,diagnose}={}){
 invariant(typeof diagnose==='function','Independent postimage parser required');
 const dialect=dialectFromText(text);invariant(admittedProfile(report,dialect),'Only admitted complete native V11/V14 geometry');const layout=layoutFor(dialect);
 const sha=await digest(text);invariant(sha===sourceSha256&&sha===report.input_sha256,'Stale/mismatched source hash');
 invariant(Array.isArray(actions)&&actions.length>0&&actions.length<=100,'Bounded explicit action list required');
 const eol=text.includes('\r\n')?'\r\n':'\n';invariant(eol==='\n'||!text.replace(/\r\n/g,'').includes('\n'),'Mixed newline profile');
 const trailing=text.endsWith(eol),lines=text.split(eol);if(trailing)lines.pop();
 const headers=lines.map((l,i)=>l.trim().startsWith('#$ ')?{name:l.trim().slice(3),i}:null).filter(Boolean);
 const sections=new Map(headers.map((h,k)=>[h.name,lines.slice(h.i+1,headers[k+1]?.i??lines.length)]));
 const ctl=sections.get('CONTROL'),el=sections.get('ELEMENTS'),sif=sections.get('SIF&TEES'),red=sections.get('REDUCERS');
 invariant(ctl&&el&&sif&&red&&el.length===report.header.elements*15,'Invalid source section inventory');
 const segs=new Map(report.segments.map(e=>[e.index,e])),out=[],seen=new Set();
 const fresh=actions.some(a=>a.kind==='set_reducer')?reducerResolution(inventory(report,text),report,text):null;
 const near=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>Number.isFinite(v)&&Math.abs(v-b[i])<=1e-8);
 function iel(i){const st=i*15;const a=[ints(el[st+12],6),ints(el[st+13],6),ints(el[st+14],3)],b=[ints(el[st+9],6),ints(el[st+10],6),ints(el[st+11],3)];const aa=a.every(Boolean),bb=b.every(Boolean);invariant(aa!==bb,'Ambiguous IEL row');return {start:st+(aa?12:9),values:(aa?a:b).flat()}}
 function setIel(i,k,v){const x=iel(i),row=x.start+Math.floor(k/6);el[row]=patchField(el[row],k%6,fInt(v));invariant(iel(i).values[k]===v,'IEL field round-trip failed')}
 function setCount(row,k,v){ctl[row]=patchField(ctl[row],k,fInt(v));}
 for(const a of actions){
  invariant(typeof a.authority==='string'&&a.authority.trim().length>0,'Explicit fitting authority/review rationale required');
  invariant(Number.isInteger(a.element)&&segs.has(a.element),'Selected physical element required');
  const e=segs.get(a.element),x=iel(a.element);
  if(a.kind==='set_tee'){
   invariant(Number.isSafeInteger(a.node)&&[e.from,e.to].includes(a.node),'Tee node must be an exact owner endpoint');
   const j=report.port_graph.junction_candidates.find(q=>q.node===a.node);
   invariant(j&&j.members.length===3&&j.members.includes(a.element)&&j.run_pair,'Only an unambiguous reviewed three-port junction can be assigned');
   invariant(Number.isSafeInteger(a.type_code)&&a.type_code>0&&a.type_code<=100,'Explicit positive native tee type code required');
   invariant(!seen.has('tee:'+a.node),'Duplicate tee operation');seen.add('tee:'+a.node);
   const existing=report.node_references.filter(r=>r.family==='SIF&TEES'&&r.node===a.node);
   let ptr=x.values[10],slot=-1,newRecord=false;
   if(ptr)invariant(report.owners.filter(o=>o.family==='SIF&TEES'&&o.pointer===ptr).length===1,'Shared SIF owner needs separate reviewed reconciliation');
   if(existing.length){
    invariant(existing.length===1&&ptr===existing[0].pointer,'Existing tee must be updated through its exact owner pointer');
    slot=existing[0].slot-1;invariant(existing[0].raw_type===a.expected_old_type,'Tee old type mismatch');
   }else if(ptr){
    const base=(ptr-1)*layout.sifRows;for(let k=0;k<2;k++){const rr=sif.slice(base+k*layout.sifSlotRows,base+(k+1)*layout.sifSlotRows);if(rr.length===layout.sifSlotRows&&rr.every(l=>reals(l,6).every(v=>v===0))){slot=k;break}}
    invariant(slot>=0,'No free slot; select another incident element with no SIF pointer');
   }else{
    invariant(sif.length%layout.sifRows===0,'SIF raw record count');ptr=sif.length/layout.sifRows+1;slot=0;newRecord=true;
    for(let k=0;k<layout.sifRows;k++)sif.push(realrow([0,0,0,0,0,0]));
    setIel(a.element,10,ptr);setCount(2,4,ptr);
   }
   const row=(ptr-1)*layout.sifRows+slot*layout.sifSlotRows,old=reals(sif[row],6);
   invariant(old[0]===0||old[0]===a.node,'SIF slot node conflict');
   sif[row]=patchField(patchField(sif[row],0,fnum(a.node)),1,fnum(a.type_code));
   out.push({kind:a.kind,node:a.node,element:a.element,pointer:ptr,slot:slot+1,type_code:a.type_code,old_type:old[1],new_record:newRecord,authority:a.authority});
  }else if(a.kind==='set_reducer'){
   const candidate=fresh?.transition_reviews?.find(q=>q.id===a.candidateId),p=candidate?.selected_review;
   invariant(fresh?.complete&&p&&p.element===a.element&&p.from===e.from&&p.to===e.to,'WARNING_REDUCER_AUTHORITY: require exact fresh uniquely diagnosed transition candidate');
   invariant(near(a.inlet,[p.inlet.od_mm,p.inlet.wt_mm])&&near(a.outlet,[p.outlet.od_mm,p.outlet.wt_mm])&&near(a.profile,p.proposed_raw_reducer.slice(2)),'WARNING_REDUCER_AUTHORITY: inlet/outlet/profile must match current adjacent port/template evidence');
   invariant(!seen.has('reducer:'+a.element),'Duplicate reducer operation');seen.add('reducer:'+a.element);
   invariant(x.values[0]===0&&x.values[1]===0&&x.values[2]===0&&x.values[8]===0&&x.values[12]===0,'Cannot overlay reducer on protected or already defined element');
   invariant(Array.isArray(a.inlet)&&a.inlet.length===2&&Array.isArray(a.outlet)&&a.outlet.length===2&&Array.isArray(a.profile)&&a.profile.length===3,'Explicit inlet/outlet and three native profile fields required');
   invariant([...a.inlet,...a.outlet,...a.profile].every(Number.isFinite)&&[...a.inlet,...a.outlet].every(v=>v>0)&&a.inlet[0]!==a.outlet[0],'Invalid reducer ports');
   invariant(a.inlet[1]*2<a.inlet[0]&&a.outlet[1]*2<a.outlet[0],'Invalid reducer wall/OD combination');
   const st=a.element*15,orig=[reals(el[st],6)[5],reals(el[st+1],6)[0]];
   invariant(orig.every((v,k)=>Math.abs(v-a.expected_old[k])<1e-8),'Reducer old properties mismatch');
   // New record stores outlet; physical owner element stores reviewed inlet.
   el[st]=patchField(el[st],5,fnum(a.inlet[0]));el[st+1]=patchField(el[st+1],0,fnum(a.inlet[1]));
   invariant(red.length%layout.reducerRows===0,'Reducer raw record count');red.push(realrow([...a.outlet,...a.profile]));if(layout.reducerRows===2)red.push(realrow([0,0,0,0,0]));const ptr=red.length/layout.reducerRows;
   setIel(a.element,12,ptr);setCount(0,4,ptr);
   out.push({kind:a.kind,element:a.element,from:e.from,to:e.to,pointer:ptr,inlet:a.inlet,outlet:a.outlet,profile:a.profile,candidate_id:candidate.id,adjacent_evidence:p,authority:a.authority});
  }else throw Error('Unknown fitting action');
 }
 const rebuilt=[];for(const h of headers){rebuilt.push(lines[h.i],...sections.get(h.name))}
 const postText=rebuilt.join(eol)+(trailing?eol:'');const post=diagnose(postText);
 invariant(admittedProfile(post,dialect),'Postimage dialect not independently admitted');
 invariant(post.header.elements===report.header.elements&&post.header.coordinate_seeds===report.header.coordinate_seeds,'Model cardinality changed');
 const prevSegs=new Map(report.segments.map(e=>[e.index,e]));
 invariant(post.segments.every(e=>{const p=prevSegs.get(e.index);return p&&e.from===p.from&&e.to===p.to&&JSON.stringify(e.a)===JSON.stringify(p.a)&&JSON.stringify(e.b)===JSON.stringify(p.b)}),'Fitting transaction changed geometry');
 for(const a of out){
  const family=a.kind==='set_tee'?'SIF&TEES':'REDUCERS';
  invariant(post.owners.some(o=>o.family===family&&o.pointer===a.pointer&&o.element_index===a.element),'Postimage pointer/owner missing');
  if(a.kind==='set_tee')invariant(post.node_references.some(r=>r.family===family&&r.pointer===a.pointer&&r.slot===a.slot&&r.node===a.node&&r.raw_type===a.type_code),'Postimage tee semantic slot missing');
 }
 // All pre-existing unselected pointer records/owners keep their exact bytes.
 const touched=new Set(out.map(a=>(a.kind==='set_tee'?'SIF&TEES':'REDUCERS')+'|'+a.pointer));
 const afterOwners=new Map(post.owners.map(o=>[o.family+'|'+o.pointer+'|'+o.element_index,o]));
 for(const o of report.owners){const k=o.family+'|'+o.pointer,after=afterOwners.get(k+'|'+o.element_index);invariant(after&&after.from===o.from&&after.to===o.to,'Existing native owner moved or lost');if(!touched.has(k))invariant(after.block_sha256===o.block_sha256,'Untouched native owner bytes changed');}
 return {dialect,extensionAuthority:dialect==='V14'?'Existing V14 extension fields retained; new fitting slots contain qualified zero placeholders, not B31J engineering qualification.':null,status:'EXPLICIT_FITTING_POINTER_PREVIEW_ONLY',source_sha256:sha,post_sha256:await digest(postText),actions:out,output_text:postText,write_authority:'REVIEW_ONLY',native_caesar_verified:false};
}
