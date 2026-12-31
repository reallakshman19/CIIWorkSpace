import {typeRule,objectPair,fieldRule,register,candidates,schemaTemplate,importSchemaTemplate} from './core.mjs';
const $=(root,id)=>root.querySelector('[data-id="'+id+'"]');
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=x=>x?.slice(0,12)??'—';
const show=v=>{if(v===undefined)return 'MISSING';const s=JSON.stringify(v);return s.length>1000?s.slice(0,1000)+'… (full value in receipt)':s};
const state={docs:{A:null,B:null},rules:[],pairs:[],fields:[],rule:null,stage:'types',cardinality:'1:1',tolerance:1,candidates:[],anchors:[],fit:null,rev:0,selected:new Set(),direction:'A→B',ledger:null,output:null,message:'',views:{A:{x:0,y:0,z:1},B:{x:0,y:0,z:1}},selectedLink:null,filter:{A:'',B:''},candidatePage:0,ledgerPage:0};
let worker=null,workerSeq=0;const requests=new Map();
function work(kind,args){if(!worker){worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});worker.onmessage=({data})=>{const p=requests.get(data.id);if(!p)return;requests.delete(data.id);data.error?p.reject(Error(data.error)):p.resolve(data.result)};worker.onerror=e=>{for(const p of requests.values())p.reject(Error(e.message||'UXML review worker failed'));requests.clear();worker.terminate();worker=null}}
 const id=++workerSeq;return new Promise((resolve,reject)=>{requests.set(id,{resolve,reject});worker.postMessage({id,kind,args})})}
const listeners=new Set(),emit=()=>{for(const fn of listeners)fn()};
function changed(){state.rev++;state.ledger=null;state.output=null;state.selected.clear();emit();}
function rule(){return state.rules.find(r=>r.id===state.rule)}
function docs(){return [state.docs.A,state.docs.B]}
function requireDocs(){if(!state.docs.A||!state.docs.B)throw Error('Load source A and target B first')}
function clearSpatial(){state.fit=null;state.candidates=[];state.anchors=[];}
function replace(side,doc){state.docs[side]=doc;state.template=null;state.rules=[];state.pairs=[];state.fields=[];state.rule=null;state.views={A:{x:0,y:0,z:1},B:{x:0,y:0,z:1}};clearSpatial();changed();}
function guard(fn){return async (...args)=>{try{await fn(...args);state.message='';}catch(e){state.message=e.message??String(e);}emit()}}
function act(root,id,fn){const e=$(root,id);if(e)e.onclick=guard(fn)}
function select(root,id,fn){const e=$(root,id);if(e)e.onchange=guard(()=>fn(e.value))}
function opts(entries,current){return '<option value="">Choose…</option>'+entries.map(([id,label])=>'<option value="'+h(id)+'" '+(id===current?'selected':'')+'>'+h(label)+'</option>').join('')}
function buttons(root,cls,action){root.querySelectorAll(cls).forEach(b=>b.onclick=guard(()=>action(b.dataset.key,b)))}
const message=()=>'<div role="status" class="ux-status '+(state.message?'hold':'muted')+'">'+h(state.message||'Explicit mappings are review evidence; no inferred engineering approval.')+'</div>';
function typeOptions(d){return d?[...d.types.values()].map(t=>[t.key,t.path+' · '+t.semantic+' ('+t.count+')']):[]}
const count=()=>state.pairs.length+' object pairs · '+state.fields.length+' fields · '+state.rules.length+' type rules';
const fileCards=()=>'<div class="ux-two">'+['A','B'].map(s=>{const d=state.docs[s];return '<section class="card"><b>'+ (s==='A'?'Source A':'Target B')+'</b><input data-id="file'+s+'" type="file" accept=".uxml,.xml"><div>'+h(d?.name??'No UXML loaded')+' · '+short(d?.sha)+'</div><small>'+h(d?d.objects.size+' objects / '+d.types.size+' types · '+(d.unit??'units unspecified'):'Independent immutable input')+'</small>'+ (d?'<details><summary>'+d.warnings.length+' warnings</summary>'+d.warnings.map(x=>'<p class="hold">'+h(x)+'</p>').join('')+'</details>':'')+'</section>'}).join('')+'</div>';
function removeRule(key){state.rules=state.rules.filter(r=>r.id!==key);state.pairs=state.pairs.filter(p=>p.rule!==key);state.fields=state.fields.filter(p=>p.rule!==key);state.rule=state.rules[0]?.id??null;clearSpatial();changed();}
function addType(a,b){requireDocs();const r=typeRule(...docs(),a,b,state.cardinality);if(state.rules.some(x=>x.id===r.id||(x.source===a&&!(x.cardinality==='1:N REVIEW'&&r.cardinality==='1:N REVIEW'))||(x.target===b&&!(x.cardinality==='N:1 REVIEW'&&r.cardinality==='N:1 REVIEW'))))throw Error('Collection conflict; remove existing rule or use explicit review group');state.rules.push(r);state.rule=r.id;changed();}
function addPair(a,b){const r=rule();if(!r)throw Error('Select a type rule');state.pairs.push(objectPair(...docs(),r,a,b,state.pairs));changed();}
function removePair(a,b){state.pairs=state.pairs.filter(x=>x.source!==a||x.target!==b);if(state.anchors.some(x=>x.source===a&&x.target===b))clearSpatial();changed();}
function addField(a,b){const r=rule();if(!r)throw Error('Select a type rule');const f=fieldRule(...docs(),r,a,b);if(state.fields.some(x=>x.rule===r.id&&(x.source===a||x.target===b)))throw Error('Field already mapped for this collection');state.fields.push(f);changed();}
function label(d,key){return d?.objects.get(key)?.id??key}
function objectOptions(d,t,side){const needle=state.filter[side].toLowerCase();return t.objects.filter(k=>label(d,k).toLowerCase().includes(needle)||k===needle).slice(0,500).map(k=>[k,label(d,k)])}
function fieldLabel(f){return f.path+' ['+f.layer+' · '+[...f.types].join('/')+' · '+f.count+(f.semanticKey?' · semantic key':f.arrayPath?' · ordinal review':'')+']'}
function ruleLabel(r){const [a,b]=docs();return (a.types.get(r.source)?.semantic)+' → '+(b.types.get(r.target)?.semantic)}
function connectorLists(root,left,right,links,onConnect,onRemove,kind){
 const stage=document.createElement('div');stage.className='ux-map';root.append(stage);
 const col=(side,rows)=>'<div class="ux-col" data-side="'+side+'">'+rows.map(([key,title])=>'<button class="ux-endpoint" draggable="true" data-side="'+side+'" data-key="'+h(key)+'" title="'+h(title)+'">'+h(title)+'</button>').join('')+'</div>';
 stage.innerHTML=col('A',left)+'<svg class="ux-links" aria-label="'+h(kind)+' mapping connectors"></svg>'+col('B',right);
 const svg=stage.querySelector('svg');let pending=null,drag=null;
 const locate=(side,key)=>[...stage.querySelectorAll('.ux-endpoint')].find(x=>x.dataset.side===side&&x.dataset.key===key);
 const paint=()=>{if(!stage.isConnected||!stage.clientWidth)return;const r=stage.getBoundingClientRect();svg.setAttribute('viewBox','0 0 '+r.width+' '+r.height);
  svg.replaceChildren();for(const [i,l] of links.entries()){
   const a=locate('A',l[0]),b=locate('B',l[1]);if(!a||!b)continue;
   const ar=a.getBoundingClientRect(),br=b.getBoundingClientRect();const y1=Math.max(8,Math.min(r.height-8,ar.top+ar.height/2-r.top)),y2=Math.max(8,Math.min(r.height-8,br.top+br.height/2-r.top));
   const x1=ar.right-r.left,x2=br.left-r.left,el=document.createElementNS('http://www.w3.org/2000/svg','path');el.setAttribute('d','M '+x1+' '+y1+' C '+((x1+x2)/2)+' '+y1+' '+((x1+x2)/2)+' '+y2+' '+x2+' '+y2);el.setAttribute('class','ux-line');el.style.stroke=['#14b8a6','#38bdf8','#f59e0b','#a78bfa'][i%4];el.setAttribute('tabindex','0');el.setAttribute('role','button');el.setAttribute('aria-label','Remove mapping '+l[0]+' to '+l[1]);el.onclick=guard(()=>onRemove(l));el.onkeydown=e=>{if(e.key==='Delete'||e.key==='Enter')el.onclick()};svg.append(el);
  }};
 const choose=(side,key)=>{if(!pending||pending.side===side){pending={side,key};stage.querySelectorAll('.ux-endpoint').forEach(e=>e.classList.toggle('active',e.dataset.side===side&&e.dataset.key===key));return;}const a=side==='A'?key:pending.key,b=side==='B'?key:pending.key;pending=null;guard(()=>onConnect(a,b))()};
 stage.querySelectorAll('.ux-endpoint').forEach(e=>{e.onclick=()=>choose(e.dataset.side,e.dataset.key);e.onkeydown=ev=>{if(ev.key==='Escape'){pending=null;stage.querySelectorAll('.active').forEach(x=>x.classList.remove('active'))}if(ev.code==='Space'){ev.preventDefault();choose(e.dataset.side,e.dataset.key)}};e.ondragstart=ev=>{drag={side:e.dataset.side,key:e.dataset.key};ev.dataTransfer.setData('text/plain','uxml-map')};e.ondragover=ev=>{if(drag&&drag.side!==e.dataset.side)ev.preventDefault()};e.ondrop=ev=>{ev.preventDefault();if(drag&&drag.side!==e.dataset.side){pending=drag;choose(e.dataset.side,e.dataset.key)}drag=null};e.ondragend=()=>{drag=null}});
 stage.querySelectorAll('.ux-col').forEach(x=>x.onscroll=paint);const obs=new ResizeObserver(paint);obs.observe(stage);root._uxCleanup=()=>obs.disconnect();paint();
}
function geometry(root){
 const r=rule();if(!r)return;const [a,b]=docs(),rows=[a.types.get(r.source).objects,b.types.get(r.target).objects];
 const canvas=root.querySelector('.ux-geometry');const svg=canvas.querySelector('svg');let pending=null,drag=null;
 const projection=p=>[p[0]-.65*p[2],-.75*p[1]+.45*p[0]+.45*p[2]];
 const coords={},nodes={};
 function redraw(){
  const w=Math.max(canvas.clientWidth,700),H=430,W=w/2;svg.setAttribute('viewBox','0 0 '+w+' '+H);svg.replaceChildren();
  const node=(tag,attrs)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);svg.append(e);return e};
  for(const [i,s] of ['A','B'].entries()){
   const d=state.docs[s],v=state.views[s],selected=new Set(rows[i]),all=[...d.objects.values()].filter(o=>o.xyz),pts=all.map(o=>projection(o.xyz));
   const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];for(const p of pts)for(let j=0;j<2;j++){lo[j]=Math.min(lo[j],p[j]);hi[j]=Math.max(hi[j],p[j])}
   const scale=pts.length?Math.min((W-60)/Math.max(hi[0]-lo[0],1),(H-60)/Math.max(hi[1]-lo[1],1))*v.z:1;
   const xy=p=>{const q=projection(p);return [i*W+W/2+(q[0]-(lo[0]+hi[0])/2)*scale+v.x,H/2+(q[1]-(lo[1]+hi[1])/2)*scale+v.y]};
   coords[s]=new Map();nodes[s]=new Map();const anchors=new Map(),dupes=new Set();for(const o of all.filter(o=>o.collection==='Anchors')){if(anchors.has(o.id))dupes.add(o.id);else anchors.set(o.id,o)}for(const id of dupes)anchors.delete(id);
   node('rect',{x:i*W,y:0,width:W,height:H,fill:'none',stroke:'var(--border)'});
   const clip=(p)=>[Math.max(i*W+5,Math.min((i+1)*W-5,p[0])),Math.max(5,Math.min(H-5,p[1]))];
   for(const o of all)coords[s].set(o.key,clip(xy(o.xyz)));
   let renderedSegments=0;for(const o of d.objects.values()){const p=anchors.get(o.value.startAnchorId),q=anchors.get(o.value.endAnchorId);if(p&&q&&renderedSegments++<5000){const P=clip(xy(p.xyz)),Q=clip(xy(q.xyz));node('line',{x1:P[0],y1:P[1],x2:Q[0],y2:Q[1],stroke:s==='A'?'#258bc0':'#c87a37','stroke-width':2,opacity:.55})}}
   for(const o of all.filter(o=>selected.has(o.key)&&(label(d,o.key).toLowerCase().includes(state.filter[s].toLowerCase())||state.pairs.some(p=>(s==='A'?p.source:p.target)===o.key))).slice(0,2000)){const p=coords[s].get(o.key),raw=xy(o.xyz);if(raw[0]<i*W||raw[0]>(i+1)*W||raw[1]<0||raw[1]>H)continue;
    const e=node('circle',{cx:p[0],cy:p[1],r:5,fill:pending?.side===s&&pending.key===o.key?'#f59e0b':s==='A'?'#38bdf8':'#f59e0b',stroke:'var(--panel)','stroke-width':1,tabindex:0,role:'button','aria-label':s+' '+o.id,'data-side':s,'data-key':o.key});nodes[s].set(o.key,e);const t=document.createElementNS('http://www.w3.org/2000/svg','title');t.textContent=o.id;e.append(t);
    e.addEventListener('click',()=>choose(s,o.key));e.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.code==='Space'){ev.preventDefault();choose(s,o.key)}});
    e.addEventListener('pointerdown',ev=>{ev.stopPropagation();drag={side:s,key:o.key,x:ev.clientX,y:ev.clientY,pointer:ev.pointerId};svg.setPointerCapture(ev.pointerId)});
   }
  }
  const drawlink=(p,dotted)=>{const x=coords.A.get(p.source),y=coords.B.get(p.target);if(!x||!y)return;
   const e=node('line',{x1:x[0],y1:x[1],x2:y[0],y2:y[1],stroke:dotted?'#94a3b8':'#14b8a6','stroke-width':2,'stroke-dasharray':dotted?'5 5':'none','pointer-events':'stroke',tabindex:0,role:'button','aria-label':dotted?'Confirm candidate':'Remove confirmed pair'});
   e.onclick=guard(()=>dotted?addPair(p.source,p.target):removePair(p.source,p.target));e.onkeydown=ev=>{if(ev.key==='Enter'||ev.key==='Delete')e.onclick()};
  };
  for(const p of state.candidates.filter(x=>x.status==='CANDIDATE_REVIEW'))if(!state.pairs.some(x=>x.source===p.source||x.target===p.hits[0].target))drawlink({source:p.source,target:p.hits[0].target},true);
  for(const p of state.pairs.filter(p=>p.rule===r.id))drawlink(p,false);
 }
 function choose(side,key){if(!pending||pending.side===side){pending={side,key};redraw();return}const a=side==='A'?key:pending.key,b=side==='B'?key:pending.key;pending=null;guard(()=>addPair(a,b))();}
 svg.addEventListener('pointerup',ev=>{if(!drag)return;const d=drag;drag=null;if(svg.hasPointerCapture(ev.pointerId))svg.releasePointerCapture(ev.pointerId);if(Math.hypot(ev.clientX-d.x,ev.clientY-d.y)<5){choose(d.side,d.key);return}
  const el=document.elementFromPoint(ev.clientX,ev.clientY);if(el?.dataset.side&&el.dataset.side!==d.side&&el.dataset.key){pending={side:d.side,key:d.key};choose(el.dataset.side,el.dataset.key)}});
 svg.addEventListener('pointercancel',()=>drag=null);svg.addEventListener('keydown',e=>{if(e.key==='Escape'){pending=null;drag=null;redraw()}});
 svg.addEventListener('wheel',e=>{e.preventDefault();const rect=svg.getBoundingClientRect(),s=e.clientX-rect.left<rect.width/2?'A':'B';state.views[s].z=Math.max(.1,Math.min(100,state.views[s].z*Math.exp(-e.deltaY*.0015)));redraw()},{passive:false});
 let pan=null;svg.addEventListener('pointerdown',e=>{if(e.target.tagName==='circle'||e.target.getAttribute('role')==='button')return;const r=svg.getBoundingClientRect();pan={side:e.clientX-r.left<r.width/2?'A':'B',x:e.clientX,y:e.clientY};svg.setPointerCapture(e.pointerId)});
 svg.addEventListener('pointermove',e=>{if(!pan)return;const v=state.views[pan.side];v.x+=e.clientX-pan.x;v.y+=e.clientY-pan.y;pan.x=e.clientX;pan.y=e.clientY;redraw()});svg.addEventListener('pointerup',()=>pan=null);
 const obs=new ResizeObserver(redraw);obs.observe(canvas);root._uxCleanup=()=>obs.disconnect();redraw();
}
export function mountCompare(root,host){
 let visible=true,loadSeq={A:0,B:0};const render=()=>{
 if(!visible)return;root._uxCleanup?.();root._uxCleanup=null;
 const [a,b]=docs(),r=rule(),tA=r&&a?.types.get(r.source),tB=r&&b?.types.get(r.target);
 root.innerHTML='<div class="ux-review"><h2>UXML Compare</h2><button data-id="sample">Load rich synthetic pair</button>'+fileCards()+'<div class="toolbar ux-toolbar">'+['types','geometry','fields','review'].map((s,i)=>'<button class="'+(s===state.stage?'active':'')+'" data-stage="'+s+'">'+(i+1)+'. '+({types:'Object types',geometry:'Objects / geometry',fields:'Fields',review:'Difference review'}[s])+'</button>').join('')+'<span>'+count()+'</span></div>'+message()+
 (!a||!b?'<p>Load two independent UXML revisions to discover schema and properties.</p>':state.stage==='types'?'<div class="ux-toolbar"><label>Type cardinality <select data-id="cardinality">'+['1:1','1:N REVIEW','N:1 REVIEW'].map(x=>'<option '+(x===state.cardinality?'selected':'')+'>'+h(x)+'</option>').join('')+'</select></label><small>Multi-endpoint groups are review-only, never authorize split/merge transfer.</small></div><div data-id="mapping"></div><h3>Reviewed object type correspondence</h3><div class="ux-toolbar"><button data-id="saveTemplate">Save type / field template</button><label>Load template suggestions <input data-id="loadTemplate" type="file" accept=".json"></label><button data-id="acceptTemplate" '+(!state.template?'disabled':'')+'>Apply template rules (no object pairs)</button></div><div>'+state.rules.map(x=>'<p>'+h(ruleLabel(x))+' · '+h(x.cardinality)+' <button class="ux-remove-type" data-key="'+h(x.id)+'">Remove</button></p>').join('')+'</div>':
 '<div class="ux-toolbar"><label>Active type rule <select data-id="typeRule">'+opts(state.rules.map(x=>[x.id,ruleLabel(x)]),r?.id)+'</select></label></div>'+(!r?'<p>Create an object type mapping first.</p>':state.stage==='geometry'?
 '<div class="ux-toolbar"><label>Filter A <input data-id="filterA" value="'+h(state.filter.A)+'" placeholder="Exact ID / filter"></label><label>A object <select data-id="objA">'+opts(objectOptions(a,tA,'A'))+'</select></label><label>Filter B <input data-id="filterB" value="'+h(state.filter.B)+'" placeholder="Exact ID / filter"></label><label>B object <select data-id="objB">'+opts(objectOptions(b,tB,'B'))+'</select></label><button data-id="pair">Confirm selected pair</button><button data-id="fit">Fit both</button></div><div class="ux-geometry"><svg aria-label="Side by side geometry mapping"></svg></div><p>Click or drag between plotted points. Wheel zoom, empty-space drag to pan. Nonspatial objects use exact IDs above. Lists show first 500 filtered matches; use exact ID to reach any object. Canvas renders up to 2,000 points and 5,000 segments for responsiveness; full object and candidate ledger remains available.</p><div class="ux-toolbar"><label>Tolerance mm <input data-id="tol" type="number" min=".001" value="'+h(state.tolerance)+'"></label><button data-id="register">Register reviewed anchors</button><button data-id="nearest">Find nearest candidates</button><button data-id="bulk">Confirm unique candidates</button></div><p>'+h(state.fit?state.fit.accepted?'Registration residuals: '+state.fit.residuals.map(x=>x.toFixed(3)).join(', ')+' mm':state.fit.reason??'Registration residual HOLD':'3+ noncollinear spatial pairs required')+'</p><p>'+state.candidates.length+' candidate source points · '+state.candidates.filter(x=>x.status==='CANDIDATE_REVIEW').length+' unique</p><details><summary>Nearest candidate evidence</summary><div data-id="candidateLedger"></div><button data-id="candidatePrev">Previous</button><button data-id="candidateNext">Next</button></details><div class="ux-scroll"><table><thead><tr><th>A</th><th>B</th><th>Registration anchor</th><th>Action</th></tr></thead><tbody>'+state.pairs.filter(p=>p.rule===r.id).map(p=>'<tr><td>'+h(label(a,p.source))+'</td><td>'+h(label(b,p.target))+'</td><td><input type="checkbox" class="ux-anchor" data-key="'+h(p.source)+'" '+(state.anchors.some(x=>x.source===p.source)?'checked':'')+'></td><td><button class="ux-remove-pair" data-key="'+h(p.source)+'">Remove</button></td></tr>').join('')+'</tbody></table></div>':
 state.stage==='fields'?'<div data-id="mapping"></div><p>Raw, normalized and derived are distinct; array positions are evidence, not semantic identity.</p><div>'+state.fields.filter(f=>f.rule===r.id).map(f=>'<p>'+h(f.source)+' → '+h(f.target)+' <button class="ux-remove-field" data-key="'+h(f.id)+'">Remove</button></p>').join('')+'</div>':
 '<p>'+count()+'</p><button data-id="review">Generate difference ledger</button><button data-id="receipt">Download reviewed mapping receipt</button><div data-id="ledger"></div>'))+'</div>';
 act(root,'sample',async()=>{const seqA=++loadSeq.A,seqB=++loadSeq.B;const {sampleUxml}=await import('./sample.mjs');const aa=await work('discover',[sampleUxml('A'),'Sample-A.uxml']),bb=await work('discover',[sampleUxml('B'),'Sample-B.uxml']);if(seqA!==loadSeq.A||seqB!==loadSeq.B)return;replace('A',aa);replace('B',bb);});
 for(const s of ['A','B']){const el=$(root,'file'+s);if(el)el.onchange=guard(async()=>{const f=el.files[0];if(!f)return;const seq=++loadSeq[s];replace(s,null);state.message='Reading '+f.name+'…';emit();const model=await work('discover',[new Uint8Array(await f.arrayBuffer()),f.name]);if(seq!==loadSeq[s])return;replace(s,model)})}
 root.querySelectorAll('[data-stage]').forEach(e=>e.onclick=()=>{state.stage=e.dataset.stage;emit()});
 select(root,'typeRule',v=>{state.rule=v||null;state.candidates=[];emit()});
 if(a&&b&&state.stage==='types'){
  select(root,'cardinality',v=>{state.cardinality=v});
  connectorLists($(root,'mapping'),typeOptions(a),typeOptions(b),state.rules.map(x=>[x.source,x.target,x.id]),addType,l=>removeRule(l[2]),'Type');buttons(root,'.ux-remove-type',removeRule);
  root._uxCleanup=$(root,'mapping')._uxCleanup;
  act(root,'saveTemplate',()=>host.download('uxml-schema-template.json',schemaTemplate(a,b,state.rules,state.fields)));
  const inp=$(root,'loadTemplate');if(inp)inp.onchange=guard(async()=>{const file=inp.files[0];if(!file)return;const rev=state.rev,template=importSchemaTemplate(a,b,JSON.parse(await file.text()));if(rev!==state.rev)throw Error('Template superseded');state.template=template;state.message=template.rules.length+' type / '+template.fields.length+' field suggestions, '+template.warnings.length+' warnings. Apply explicitly to replace rules.';emit()});
  act(root,'acceptTemplate',()=>{if(!state.template)return;state.rules=state.template.rules;state.fields=state.template.fields;state.pairs=[];state.rule=state.rules[0]?.id??null;state.template=null;clearSpatial();changed()});
 }
 if(r&&a&&b&&state.stage==='fields'){
  connectorLists($(root,'mapping'),[...tA.fields.values()].map(f=>[f.path,fieldLabel(f)]),[...tB.fields.values()].map(f=>[f.path,fieldLabel(f)]),state.fields.filter(f=>f.rule===r.id).map(f=>[f.source,f.target,f.id]),addField,l=>{state.fields=state.fields.filter(f=>f.id!==l[2]);changed()},'Field');root._uxCleanup=$(root,'mapping')._uxCleanup;
  buttons(root,'.ux-remove-field',id=>{state.fields=state.fields.filter(f=>f.id!==id);changed()});
 }
 if(r&&a&&b&&state.stage==='geometry'){
  geometry(root);for(const s of ['A','B'])$(root,'filter'+s).onchange=e=>{state.filter[s]=e.target.value;emit()};
  const croot=$(root,'candidateLedger'),page=state.candidatePage;const rows=state.candidates.slice(page*100,page*100+100);if(croot)croot.innerHTML='<div class="ux-scroll"><table><thead><tr><th>Source</th><th>Candidate(s)</th><th>Status</th><th>Action</th></tr></thead><tbody>'+rows.map(c=>'<tr><td>'+h(label(a,c.source))+'</td><td>'+c.hits.slice(0,10).map(z=>h(label(b,z.target))+' · '+z.distance.toFixed(3)+' mm').join('<br>')+'</td><td>'+h(c.status)+'</td><td>'+(c.status==='CANDIDATE_REVIEW'?'<button class="ux-confirm-candidate" data-key="'+h(c.source)+'">Confirm</button>':'')+' <button class="ux-exclude-candidate" data-key="'+h(c.source)+'">Exclude</button></td></tr>').join('')+'</tbody></table></div><small>'+Math.min(state.candidates.length,page*100+1)+'–'+Math.min(state.candidates.length,(page+1)*100)+' / '+state.candidates.length+'</small>';
  act(root,'candidatePrev',()=>{state.candidatePage=Math.max(0,state.candidatePage-1);emit()});act(root,'candidateNext',()=>{state.candidatePage=Math.min(Math.max(0,Math.ceil(state.candidates.length/100)-1),state.candidatePage+1);emit()});buttons(root,'.ux-confirm-candidate',key=>{const c=state.candidates.find(x=>x.source===key);addPair(c.source,c.hits[0].target)});buttons(root,'.ux-exclude-candidate',key=>{const c=state.candidates.find(x=>x.source===key);c.status='USER_EXCLUDED';changed()});
  act(root,'pair',()=>addPair($(root,'objA').value,$(root,'objB').value));act(root,'fit',()=>{state.views={A:{x:0,y:0,z:1},B:{x:0,y:0,z:1}};emit()});
  root.querySelectorAll('.ux-anchor').forEach(e=>e.onchange=guard(()=>{const p=state.pairs.find(x=>x.source===e.dataset.key);state.anchors=state.anchors.filter(x=>x.source!==p.source);if(e.checked)state.anchors.push(p);state.fit=null;state.candidates=[];changed()}));
  buttons(root,'.ux-remove-pair',key=>{const p=state.pairs.find(x=>x.source===key);removePair(p.source,p.target)});
  $(root,'tol').onchange=e=>{state.tolerance=Number(e.target.value);state.fit=null;state.candidates=[];emit()};
  act(root,'register',()=>{state.tolerance=Number($(root,'tol').value);state.fit=register(a,b,state.anchors,state.tolerance);state.candidates=[];emit()});
  act(root,'nearest',()=>{state.candidates=candidates(a,b,r,state.fit,state.tolerance);state.candidatePage=0;emit()});
  act(root,'bulk',()=>{for(const c of state.candidates)if(c.status==='CANDIDATE_REVIEW'&&!state.pairs.some(p=>p.source===c.source||p.target===c.hits[0].target))state.pairs.push(objectPair(a,b,r,c.source,c.hits[0].target,state.pairs));changed()});
 }
 if(state.stage==='review'&&a&&b){
  act(root,'review',async()=>{const rev=state.rev;const ledger=await work('preview',[a,b,state.rules,state.pairs,state.fields]);if(rev!==state.rev)throw Error('Mapping changed during preview');state.ledger=ledger;emit()});act(root,'receipt',()=>host.download('uxml-mapping-review.json',{schema:'CIIWorkSpace.UxmlMapping/1',aSha:a.sha,bSha:b.sha,rules:state.rules,pairs:state.pairs,fields:state.fields,anchors:state.anchors,registration:state.fit,excludedCandidates:state.candidates.filter(x=>x.status==='USER_EXCLUDED').map(x=>x.source),authority:'REVIEW_ONLY'}));
  if(state.ledger)$(root,'ledger').innerHTML=table(state.ledger.rows,false);
 }
 };
 listeners.add(render);render();return {setVisible(v){visible=v;if(v)render();else root._uxCleanup?.()}};
}
function table(rows,selectable){return '<div class="ux-scroll"><table><thead><tr>'+(selectable?'<th>Select</th>':'')+'<th>Source → target</th><th>Fields / layers</th><th>Target before</th><th>Source proposed</th><th>Status</th></tr></thead><tbody>'+rows.slice(0,1000).map(r=>'<tr>'+(selectable?'<td><input type="checkbox" class="ux-row" data-key="'+h(r.id)+'" '+(state.selected.has(r.id)?'checked':'')+' '+(['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW'].includes(r.status)?'':'disabled')+'></td>':'')+'<td>'+h(r.sourceId)+' → '+h(r.targetId)+'</td><td>'+h(r.sourcePath)+' → '+h(r.targetPath)+'<br><small>'+h(r.sourceLayer)+' / '+h(r.targetLayer)+'</small></td><td>'+h(show(r.before))+'</td><td>'+h(show(r.proposed))+'</td><td>'+h(r.status)+(r.reason?'<br><small>'+h(r.reason)+'</small>':'')+'</td></tr>').join('')+'</tbody></table></div><small>'+rows.length+' total rows; first '+Math.min(1000,rows.length)+' displayed. Full ledger in JSON receipt.</small>'}
export function mountTransfer(root,host){
 let visible=true;const render=()=>{if(!visible)return;const [a,b]=docs();
 root.innerHTML='<div class="ux-review"><h2>UXML Transfer</h2><p>Reviewed object and field mappings from UXML Compare. Sources remain immutable.</p>'+message()+'<div class="ux-toolbar"><span>A: '+h(a?.name??'Not loaded')+' · '+short(a?.sha)+'</span><span>B: '+h(b?.name??'Not loaded')+' · '+short(b?.sha)+'</span><span>'+count()+'</span></div><div class="ux-toolbar"><label>Direction <select data-id="direction"><option '+(state.direction==='A→B'?'selected':'')+'>A→B</option><option '+(state.direction==='B→A'?'selected':'')+'>B→A</option></select></label><button data-id="generate" '+(!a||!b||!state.pairs.length||!state.fields.length?'disabled':'')+'>Generate reviewed preview</button></div>'+ (state.ledger?.direction===state.direction?'<div class="ux-toolbar"><button data-id="all">Select all eligible review fields</button><button data-id="clear">Clear selection</button><button data-id="audit">Download receipt</button><span>'+state.selected.size+' selected</span></div>'+table(state.ledger.rows,true)+'<p class="hold">Existing descriptive component names, and bounded authored single-REST law fields with explicit host and units, are enabled for review copies. Source history stays unchanged; edited source-backed copies permit original-only recovery. Other geometry, engineering fields and arrays remain proposal-only. No native CII write authority.</p><button data-id="copy" '+(!state.selected.size?'disabled':'')+'>Generate new UXML review copy</button>':'')+(state.output?'<div class="ux-toolbar"><button data-id="download">Download new UXML</button><button data-id="undo">Download exact original (undo)</button><button data-id="postAudit">Download postimage receipt</button><small>Post SHA '+short(state.output.receipt.postSha)+'</small></div>':'')+'</div>';
 select(root,'direction',v=>{state.direction=v;changed()});act(root,'generate',async()=>{requireDocs();const rev=state.rev,dir=state.direction;const ledger=await work('preview',[a,b,state.rules,state.pairs,state.fields,dir]);if(rev!==state.rev||dir!==state.direction)throw Error('Mapping changed during preview');state.ledger=ledger;state.selected.clear();state.output=null;emit()});
 act(root,'all',()=>{state.selected=new Set(state.ledger.rows.filter(r=>['METADATA_COPY_REVIEW','SUPPORT_LAW_COPY_REVIEW'].includes(r.status)).map(r=>r.id));state.output=null;emit()});act(root,'clear',()=>{state.selected.clear();state.output=null;emit()});
 root.querySelectorAll('.ux-row').forEach(e=>e.onchange=()=>{if(e.checked)state.selected.add(e.dataset.key);else state.selected.delete(e.dataset.key);state.output=null;emit()});
 act(root,'audit',()=>host.download('uxml-transfer-preview.json',state.ledger));
 act(root,'copy',async()=>{const rev=state.rev,selection=[...state.selected],direction=state.direction;const out=await work('exportCopy',[a,b,state.rules,state.pairs,state.fields,direction,selection]);if(rev!==state.rev||direction!==state.direction||JSON.stringify(selection)!==JSON.stringify([...state.selected]))throw Error('Preview superseded');state.output=out;emit()});
 act(root,'download',()=>host.download('target-reviewed.uxml',state.output.text,'application/xml'));act(root,'undo',()=>host.download('target-original.uxml',state.output.original,'application/xml'));act(root,'postAudit',()=>host.download('uxml-postimage.json',state.output.receipt));
 };listeners.add(render);render();return{setVisible(v){visible=v;if(v)render()}};
}
