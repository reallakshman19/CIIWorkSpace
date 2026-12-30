// Reusable review presentation. Does not modify source records or enable writers.
const el=(doc,tag,value)=>{const n=doc.createElement(tag);if(value!=null)n.textContent=String(value);return n;};
const memory=new WeakMap();
export function renderReviewPanel(host,envelope,{onSelect=null,floating=false,onFloatingChange=null}={}){
 if(!host?.ownerDocument?.createElement)return;
 const doc=host.ownerDocument,old=memory.get(host),state=old?.envelope===envelope?old:{envelope,query:old?.query??'',page:0};
 memory.set(host,state);
 const root=el(doc,'details');root.open=true;root.className='common-review-panel';root.dataset.reviewScope=envelope.scope;
 root.append(el(doc,'summary','Review · '+envelope.summary.warnings+' warnings / '+envelope.summary.information+' notes'));
 if(onFloatingChange){
  const title=el(doc,'div');title.className='row review-popup-controls';
  const toggle=el(doc,'button',floating?'Dock review':'Pop out review');toggle.type='button';
  const set=value=>{root.classList.toggle('review-floating',value);toggle.textContent=value?'Dock review':'Pop out review';onFloatingChange(value);if(value)root.open=true;};
  toggle.onclick=()=>set(!root.classList.contains('review-floating'));title.append(toggle);root.append(title);set(floating);
 }
 const note=el(doc,'p','Proceed with warning. Available operations remain accessible; each unavailable result is labelled separately. Original source and engineering authority are unchanged.');note.className='muted';root.append(note);
 const toolbar=el(doc,'div');toolbar.className='row';const search=el(doc,'input');search.type='search';search.placeholder='Filter warning, object or code';search.setAttribute('aria-label','Filter common review issues');search.value=state.query;
 const prev=el(doc,'button','Previous'),next=el(doc,'button','Next'),count=el(doc,'span');prev.type=next.type='button';toolbar.append(search,prev,next,count);root.append(toolbar);
 const list=el(doc,'div');list.className='common-review-list';root.append(list);
 const draw=()=>{
  const q=state.query.trim().toLowerCase(),filtered=envelope.issues.filter(i=>!q||[i.code,i.message,i.sourceStatus,...i.refs.map(r=>r.id)].some(x=>String(x).toLowerCase().includes(q)));
  const max=Math.max(0,Math.ceil(filtered.length/100)-1);state.page=Math.max(0,Math.min(state.page,max));const start=100*state.page;
  count.textContent=(filtered.length?start+1:0)+'–'+Math.min(start+100,filtered.length)+' / '+filtered.length;prev.disabled=state.page===0;next.disabled=state.page>=max;
  list.replaceChildren();if(!filtered.length){list.append(el(doc,'p','No matching reported issues. This is not engineering certification.'));return;}
  for(const i of filtered.slice(start,start+100)){
   const item=el(doc,'div');item.className='common-review-issue';item.dataset.issueCode=i.code;
   const heading=el(doc,'strong',i.severity+' · '+i.code);item.append(heading,el(doc,'p',i.message),el(doc,'small','Source status: '+i.sourceStatus+' · '+i.origin));
   const refs=el(doc,'div');refs.className='row';
   for(const ref of i.refs){const label=(ref.side?ref.side+': ':'')+ref.kind+' '+ref.id;
    if(onSelect&&['node','element','source-row'].includes(ref.kind)){const b=el(doc,'button',label);b.type='button';b.dataset.issueRef=ref.id;b.onclick=()=>onSelect(ref,i);refs.append(b);}
    else refs.append(el(doc,'span',label));
   }
   if(onSelect&&i.refs.some(r=>['node','element','source-row'].includes(r.kind))){
    item.classList.add('review-actionable');item.onclick=e=>{if(e.target.closest('button'))return;for(const ref of i.refs.filter(r=>['node','element','source-row'].includes(r.kind)))onSelect(ref,i);};
   }
   item.append(refs);list.append(item);
  }
 };
 search.oninput=()=>{state.query=search.value;state.page=0;draw();};prev.onclick=()=>{state.page--;draw()};next.onclick=()=>{state.page++;draw()};draw();
 if(envelope.artifacts.length){const art=el(doc,'details');art.append(el(doc,'summary','Output availability'));for(const a of envelope.artifacts)art.append(el(doc,'p',a.name+' · '+(a.availability==='AVAILABLE'?'Available':a.availability==='NOT_EVALUATED'?'Not evaluated':'Unavailable for this revision')+' · '+a.authority));root.append(art);}
 host.replaceChildren(root);
}
