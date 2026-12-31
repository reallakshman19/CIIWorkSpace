// Native UI within the existing geometry workspace; no replacement canvas.
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaults=()=>({mode:'string',tolerance:'100',A:{paths:[],separator:'-',pattern:'',group:1,trim:true,ignoreCase:false,unit:'mm'},B:{paths:[],separator:'-',pattern:'',group:1,trim:true,ignoreCase:false,unit:'mm'}});
export function dynamicState(state,rule){
 if(!state.dynamicRules)state.dynamicRules=new Map();
 if(!state.dynamicRules.has(rule.id))state.dynamicRules.set(rule.id,{recipe:defaults(),result:null,selection:new Set(),excluded:new Set(),page:0,open:false,epoch:0,busy:false});
 return state.dynamicRules.get(rule.id);
}
export function dynamicReset(state){for(const d of state.dynamicRules?.values()??[]){d.epoch++;d.cancel?.()}state.dynamicRules=new Map();}
function occupied(row,usedA,usedB){
 const base=row.baseStatus??row.status;if(row.hitCount!==1)return base;
 const target=row.hits[0].target;
 return usedA.get(row.source)===target&&usedB.get(target)===row.source?'ALREADY_CONFIRMED':usedA.has(row.source)||usedB.has(target)?'EXISTING_MAPPING_CONFLICT':base;
}
export function dynamicVisible(state,rule){
 const d=dynamicState(state,rule);if(!d.result)return [];
 const usedA=new Map(state.pairs.map(p=>[p.source,p.target])),usedB=new Map(state.pairs.map(p=>[p.target,p.source]));
 return d.result.rows.map(r=>({...r,status:d.excluded.has(r.source)?'USER_EXCLUDED':occupied(r,usedA,usedB)}));
}
function selectOptions(type,value){
 return '<option value="">Choose field…</option>'+[...type.fields.values()].filter(f=>!f.arrayPath&&[...f.types].some(t=>t==='string'||t==='number')).map(f=>'<option value="'+h(f.path)+'" '+(f.path===value?'selected':'')+'>'+h(f.path+' ['+f.layer+']')+'</option>').join('');
}
function sidePanel(s,type,recipe){
 const cfg=recipe[s],n=recipe.mode==='srss'?3:recipe.mode==='numeric'?1:4;
 const fields=Array.from({length:n},(_,i)=>'<label>'+h(recipe.mode==='srss'?['E / X','N / Y','EL / Z'][i]:'Key '+(i+1))+' <select data-dyn="'+s+'-path-'+i+'">'+selectOptions(type,cfg.paths[i]??'')+'</select></label>').join('');
 return '<section class="card"><b>'+h(s==='A'?'Source A keys':'Target B keys')+'</b><p>'+h(type.path)+' · '+type.count+' records</p><div class="ux-toolbar">'+fields+'</div>'+
 (recipe.mode==='string'?'<div class="ux-toolbar"><label>Join separator <input data-dyn="'+s+'-separator" maxlength="40" value="'+h(cfg.separator)+'"></label><label>Regex capture (optional) <input data-dyn="'+s+'-pattern" maxlength="200" value="'+h(cfg.pattern)+'" placeholder="^(SL-\\d+)(?:\\.\\d+)?$"></label><label>Group <input type="number" min="0" max="20" data-dyn="'+s+'-group" value="'+h(cfg.group)+'"></label><label><input type="checkbox" data-dyn="'+s+'-trim" '+(cfg.trim?'checked':'')+'> Trim</label><label><input type="checkbox" data-dyn="'+s+'-ignoreCase" '+(cfg.ignoreCase?'checked':'')+'> Ignore case</label></div>':
 '<label>Input units <select data-dyn="'+s+'-unit">'+['mm','m','in','ft',...(recipe.mode==='numeric'?['unitless']:[])].map(u=>'<option '+(cfg.unit===u?'selected':'')+'>'+u+'</option>').join('')+'</select></label>')+'</section>';
}
function rowsHtml(d,rows,a,b){
 const page=Math.min(d.page,Math.max(0,Math.ceil(rows.length/100)-1));d.page=page;
 const chunk=rows.slice(page*100,page*100+100),id=(doc,k)=>doc.objects.get(k)?.id??k;
 return '<div class="ux-scroll"><table><thead><tr><th>Select</th><th>A object / key</th><th>B candidate / key</th><th>Evidence</th><th>Action</th></tr></thead><tbody>'+
 chunk.map(row=>'<tr data-dyn-source="'+h(row.source)+'"><td><input type="checkbox" class="ux-dyn-select" data-key="'+h(row.source)+'" '+(d.selection.has(row.source)&&row.status==='CANDIDATE_REVIEW'?'checked':'')+' '+(row.status!=='CANDIDATE_REVIEW'||d.busy?'disabled':'')+'></td><td>'+h(id(a,row.source))+'<br><small>'+h(JSON.stringify(row.raw??[]))+(row.key!==undefined?' → '+h(row.key):'')+'</small></td><td>'+row.hits.slice(0,20).map(hit=>h(id(b,hit.target))+' · '+h(JSON.stringify(hit.raw))+(hit.key!==undefined?' → '+h(hit.key):' · '+h(hit.distance===null?'exact distance in receipt':hit.distance.toPrecision(6))+(d.recipe.A.unit==='unitless'?'':' mm'))+(['AMBIGUOUS','AMBIGUOUS_TARGET_REUSE','EXISTING_MAPPING_CONFLICT'].includes(row.status)?' <button class="ux-dyn-manual" data-source="'+h(row.source)+'" data-target="'+h(hit.target)+'">Review pair</button>':'')).join('<br>')+(row.hitCount>row.hits.length?'<br>+'+(row.hitCount-row.hits.length)+' more (refine keys)':'')+'</td><td>'+h(row.status)+'</td><td>'+(row.status==='USER_EXCLUDED'?'<button class="ux-dyn-restore" data-key="'+h(row.source)+'">Restore</button>':row.status==='ALREADY_CONFIRMED'?'See confirmed pair':'<button class="ux-dyn-exclude" data-key="'+h(row.source)+'">Exclude</button>')+'</td></tr>').join('')+'</tbody></table></div><p>'+rows.length+' source records · '+rows.filter(r=>r.status==='CANDIDATE_REVIEW').length+' unique available · '+rows.filter(r=>r.status==='CANDIDATE_REVIEW'&&d.selection.has(r.source)).length+' selected · '+d.result.invalidTarget.length+' target records with invalid/missing key</p><button data-id="dynPrev" '+(!page?'disabled':'')+'>Previous</button><button data-id="dynNext" '+((page+1)*100>=rows.length?'disabled':'')+'>Next</button>';
}
export function dynamicPanel(state,rule,a,b){
 const d=dynamicState(state,rule),r=d.recipe,rows=dynamicVisible(state,rule);
 return '<details data-id="dynPanel" '+(d.open?'open':'')+'><summary>Dynamic connectors · field-value matching</summary><p>Choose independent fields in the selected source/target object types. Matching is candidate evidence only; it does not approve physical identity or fields.</p><div class="ux-toolbar"><label>Connection type <select data-dyn="mode"><option value="string" '+(r.mode==='string'?'selected':'')+'>String / composite / regex</option><option value="numeric" '+(r.mode==='numeric'?'selected':'')+'>Numeric scalar</option><option value="srss" '+(r.mode==='srss'?'selected':'')+'>Numeric 3D (SRSS)</option></select></label>'+ (r.mode==='string'?'':'<label>Inclusive tolerance '+(r.A.unit==='unitless'?'(unitless)':'(mm)')+' <input data-dyn="tolerance" type="text" value="'+h(r.tolerance)+'"></label>')+'</div><div class="ux-two">'+sidePanel('A',a.types.get(rule.source),r)+sidePanel('B',b.types.get(rule.target),r)+'</div><div class="ux-toolbar"><button data-id="dynRun" '+(d.busy?'disabled':'')+'>Find field candidates</button><button data-id="dynCancel" '+(!d.busy?'disabled':'')+'>Cancel</button><button data-id="dynAll" '+(!d.result||d.busy?'disabled':'')+'>Select all unique</button><button data-id="dynHigh" '+(!d.result||d.busy?'disabled':'')+'>Select high confidence</button><button data-id="dynClear">Clear selection</button><button data-id="dynApprove" '+(!d.selection.size||d.busy?'disabled':'')+'>Confirm selected pairs</button><button data-id="dynReceipt" '+(!d.result?'disabled':'')+'>Download candidate receipt</button></div><small>High confidence = unique string match or unique numeric match within half tolerance. Confirmed spatial pairs can be selected as registration anchors in the existing table; registration validates physical anchor identity separately. Resolve ambiguous rows using the manual pair controls above.</small>'+(d.busy?'<p>Computing candidates…</p>':'')+(d.error?'<p class="hold">'+h(d.error)+'</p>':'')+(d.result?rowsHtml(d,rows,a,b):'')+'</details>';
}
function run(d,kind,args){
 if(d.worker)d.worker.terminate();
 const worker=new Worker(new URL('./dynamic-worker.mjs',import.meta.url),{type:'module'});d.worker=worker;
 return new Promise((resolve,reject)=>{
  const finish=(error,value)=>{clearTimeout(timer);worker.terminate();if(d.worker===worker){d.worker=null;d.cancel=null;}error?reject(Error(error)):resolve(value);};
  const timer=setTimeout(()=>finish('Matching timed out; simplify regex or refine key scope'),15000);
  d.cancel=()=>finish('Matching cancelled');
  worker.onmessage=({data})=>finish(data.error,data.result);
  worker.onerror=e=>finish(e.message||'Dynamic matching worker failed');
  worker.postMessage({kind,args});
 });
}
export function bindDynamic(root,{state,rule,a,b,emit,changed,host}){
 const d=dynamicState(state,rule),$=id=>root.querySelector('[data-id="'+id+'"]');
 const toggle=$('dynPanel');toggle.ontoggle=()=>{d.open=toggle.open;};
 const reset=()=>{d.epoch++;d.cancel?.();d.busy=false;d.result=null;d.selection.clear();d.excluded.clear();d.page=0;d.error='';d.open=true;};
 const read=()=>{const mode=root.querySelector('[data-dyn="mode"]').value,r=structuredClone(d.recipe);r.mode=mode;const get=k=>root.querySelector('[data-dyn="'+k+'"]');
  for(const s of ['A','B']){
   r[s].paths=[...root.querySelectorAll('[data-dyn^="'+s+'-path-"]')].map(x=>x.value).filter(Boolean);for(const k of ['separator','pattern','group','unit','trim','ignoreCase']){const el=get(s+'-'+k);if(el)r[s][k]=k==='group'?Number(el.value):el.type==='checkbox'?el.checked:el.value;}
  }
  if(get('tolerance'))r.tolerance=get('tolerance').value;return r;
 };
 root.querySelectorAll('[data-dyn]').forEach(el=>el.onchange=()=>{const old=d.recipe.mode,next=read();if(old!==next.mode){next.A.paths=[];next.B.paths=[];if(next.mode==='srss')for(const s of ['A','B'])if(next[s].unit==='unitless')next[s].unit='mm';}reset();d.recipe=next;emit()});
 const action=(id,fn)=>{$(id).onclick=fn;};
 action('dynRun',async()=>{d.recipe=read();reset();d.busy=true;const epoch=d.epoch,rev=state.rev;emit();try{const result=await run(d,'candidates',[a,b,rule,d.recipe,state.pairs]);if(epoch===d.epoch&&rev===state.rev&&state.rule===rule.id)d.result=result;}catch(e){if(epoch===d.epoch)d.error=e.message;}finally{if(epoch===d.epoch){d.busy=false;emit();}}});
 action('dynCancel',()=>{reset();emit()});
 const eligible=()=>dynamicVisible(state,rule).filter(x=>x.status==='CANDIDATE_REVIEW');
 action('dynAll',()=>{d.selection=new Set(eligible().map(x=>x.source));emit()});
 action('dynHigh',()=>{d.selection=new Set(eligible().filter(x=>x.hits[0].highConfidence).map(x=>x.source));emit()});
 action('dynClear',()=>{d.selection.clear();emit()});
 const approve=async(keys)=>{if(!d.result||d.busy)return;const allowed=new Set(eligible().map(x=>x.source));keys=keys.filter(k=>allowed.has(k));if(!keys.length)return;d.busy=true;const epoch=d.epoch,rev=state.rev;emit();
  try{const pairs=await run(d,'approve',[a,b,rule,d.result,keys,state.pairs]);if(epoch!==d.epoch||rev!==state.rev||state.rule!==rule.id)throw Error('Mapping changed; recompute candidates');state.pairs=pairs;d.selection.clear();changed();}
  catch(e){if(epoch===d.epoch)d.error=e.message;}finally{if(epoch===d.epoch){d.busy=false;emit();}}
 };
 d.confirm=key=>approve([key]);
 d.focus=(key,target)=>{d.open=true;const rows=dynamicVisible(state,rule),idx=rows.findIndex(r=>r.source===key);if(idx<0)return;d.page=Math.floor(idx/100);
  const row=rows[idx];if(row.status==='CANDIDATE_REVIEW')d.selection.add(key);else {d.error='Ambiguous or occupied candidate: review values, then use manual object correspondence if appropriate.';
   if(![...$('objA').options].some(o=>o.value===key))state.filter.A=a.objects.get(key)?.id??key;
   if(![...$('objB').options].some(o=>o.value===target))state.filter.B=b.objects.get(target)?.id??target;
  }
  emit();if(row.status!=='CANDIDATE_REVIEW'){$('objA').value=key;$('objB').value=target;}
  requestAnimationFrame(()=>{const next=root.querySelector('[data-id="dynPanel"]');next?.querySelectorAll('[data-dyn-source]').forEach(e=>{if(e.dataset.dynSource===key)e.scrollIntoView({block:'nearest'})})});
 };
 d.exclude=key=>{d.excluded.add(key);d.selection.delete(key);emit();};
 action('dynApprove',()=>approve([...d.selection]));
 action('dynReceipt',()=>host.download('uxml-dynamic-candidates.json',{...d.result,rows:dynamicVisible(state,rule)}));
 if($('dynPrev'))action('dynPrev',()=>{d.page=Math.max(0,d.page-1);emit()});if($('dynNext'))action('dynNext',()=>{d.page++;emit()});
 root.querySelectorAll('.ux-dyn-manual').forEach(e=>e.onclick=()=>d.focus(e.dataset.source,e.dataset.target));
 root.querySelectorAll('.ux-dyn-select').forEach(e=>e.onchange=()=>{if(e.checked)d.selection.add(e.dataset.key);else d.selection.delete(e.dataset.key);emit()});
 root.querySelectorAll('.ux-dyn-exclude').forEach(e=>e.onclick=()=>{d.selection.delete(e.dataset.key);d.excluded.add(e.dataset.key);emit()});root.querySelectorAll('.ux-dyn-restore').forEach(e=>e.onclick=()=>{d.excluded.delete(e.dataset.key);emit()});
}
