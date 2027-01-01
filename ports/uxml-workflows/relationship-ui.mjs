import {RELATIONSHIP_SCHEMA} from './relationships.mjs';
import {dimension} from '../workflow-templates/typed-report.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const trim=s=>String(s).length>30?String(s).slice(0,29)+'…':String(s);
const BASE={length:'mm',force:'N',moment:'Nm',unitless:'unitless'};
const choice=(v,title,selected)=>'<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(title)+'</option>';
const color={a:'#38bdf8',b:'#f59e0b',tree:'#94a3b8'};
export function mountRelationships(root,graph,host,onObject){
 const byId=new Map(graph.objects.map(o=>[o.id,o])),children=new Map();
 for(const e of graph.edges){if(!children.has(e.from))children.set(e.from,[]);children.get(e.from).push(e.to)}
 const roles=graph.header.profile.roles;
 let worker=null,waiting=null,serial=0,epoch=0,run=null,selected={a:null,b:null},focus=graph.objects[0]?.id,offsets={offsetA:0,offsetB:0},recipeDraft=[],view='hierarchy',zoom=1,pan=[0,0],drag=null,currentNodes=[],pointOffset=0,reportedPath=[];
 root.innerHTML=`<style>.relationship-ui{display:grid;gap:8px}.relationship-ui svg{width:100%;height:480px;border:1px solid var(--border);background:var(--panel-alt);touch-action:none;display:block}.relationship-ui svg g[data-object]{cursor:pointer}.relationship-ui svg line[data-edge]{cursor:pointer;pointer-events:stroke}.relationship-ui label{display:inline-block;margin:4px}.relationship-ui .rel-predicate{border:1px solid var(--border);margin:5px 0;padding:6px}.relationship-ui .rel-tools{display:flex;gap:5px;flex-wrap:wrap;align-items:center}.relationship-ui pre{white-space:pre-wrap;overflow:auto;max-height:300px}.relationship-ui [hidden]{display:none!important}</style><div class="relationship-ui">
 <h3>Interactive relationships</h3><p>One graph, selectable object roles. Containment is source hierarchy (solid); configured candidates are dotted report links; explicit review is separate. No connector implies physical attachment or native write authority.</p>
 <div class="rel-tools"><button data-rg="hierarchy">Hierarchy</button><label>Hierarchy role <select data-rg="treeRole"></select></label><button data-rg="roleview" disabled>Role lanes</button><label>Projection <select data-rg="projection"><option value="">Graph</option><option value="XY">XY</option><option value="XZ">XZ</option><option value="YZ">YZ</option></select></label><label>Frame <select data-rg="frame"></select></label><label>Role geometry display <select data-rg="layout"><option value="auto">Shared frame overlay</option><option value="split">Independent split</option></select></label><button data-rg="pointPrev">◀ Points</button><button data-rg="pointNext">Points ▶</button><button data-rg="fit">Fit</button><label>Find object <input data-rg="find" placeholder="Type or label"></label><button data-rg="locate">Locate</button></div>
 <p data-rg="canvasStatus"></p><svg data-rg="canvas" viewBox="0 0 1000 480" role="img" aria-label="Interactive evidence graph canvas"></svg>
 <details data-rg="designer" ${roles.length>1?'open':''}><summary>Configure relationship connector</summary><p data-rg="hint"></p><div class="rel-tools"><label>Source role <select data-rg="source"></select></label><label>Target role <select data-rg="target"></select></label><label>Relation kind <input data-rg="kind" value="ASSOCIATES"></label><label>Cardinality <select data-rg="cardinality"><option>1:1</option><option>1:N</option><option>N:1</option><option>N:N</option></select></label></div><div data-rg="rules"></div><button data-rg="addRule">Add AND predicate</button> <button data-rg="run">Generate candidates</button> <button data-rg="cancel" disabled>Cancel</button></details>
 <p data-rg="status" role="status"></p>
 <section data-rg="review" hidden><div class="rel-tools"><label>Filter role objects <input data-rg="query"></label><button data-rg="pageAprev">◀ Source</button><button data-rg="pageAnext">Source ▶</button><button data-rg="pageBprev">◀ Target</button><button data-rg="pageBnext">Target ▶</button><span data-rg="range"></span></div>
 <p data-rg="pair"></p><pre data-rg="evidence">Select or drag between one source and one target object.</pre>
 <label>Review reason <input data-rg="reason" maxlength="1000"></label><button data-rg="accept" disabled>Accept eligible candidate</button><button data-rg="manual" disabled>Manual report-only association</button><button data-rg="reject" disabled>Reject</button><button data-rg="revoke" disabled>Revoke</button><button data-rg="receipt">Download review receipt</button></section></div>`;
 const $=k=>root.querySelector('[data-rg="'+k+'"]'),svg=$('canvas'),say=t=>$('status').textContent=t,canvasStatus=t=>$('canvasStatus').textContent=t;
 const lookup=id=>roles.find(r=>r.id===id),roleA=()=>lookup($('source').value),roleB=()=>lookup($('target').value);
 const options=roles.map(r=>choice(r.id,r.id+' · '+r.type+' · '+r.source,null)).join('');$('source').innerHTML=$('target').innerHTML=$('treeRole').innerHTML=options;
 if(roles.length>1)$('target').selectedIndex=1;
 const frames=[...new Set(graph.objects.filter(o=>o.geometry).map(o=>o.geometry.frame))];$('frame').innerHTML=frames.map(f=>choice(f,f,null)).join('');
 function stop(){epoch++;worker?.terminate();worker=null;waiting?.reject(Error('Relationship operation cancelled'));waiting=null;$('cancel').disabled=true}
 function invalidate(){stop();run=null;selected={a:null,b:null};$('review').hidden=true;$('roleview').disabled=true;view='hierarchy';draw();say('Relationship definition changed. Generate candidates.')}
 function call(kind,args={}){
  if(waiting)return Promise.reject(Error('Wait for the current operation or cancel'));
  if(!worker){worker=new Worker(new URL('./relationship-worker.mjs',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(waiting?.id!==data.id)return;const p=waiting;waiting=null;$('cancel').disabled=true;$('receipt').disabled=false;data.error?p.reject(Error(data.error)):p.resolve(data.result)};worker.onerror=e=>{const p=waiting;waiting=null;worker?.terminate();worker=null;$('cancel').disabled=true;$('receipt').disabled=false;p?.reject(Error(e.message||'Relationship worker failed'))}}
  const id=++serial;$('cancel').disabled=false;$('receipt').disabled=true;return new Promise((resolve,reject)=>{waiting={id,resolve,reject};worker.postMessage({kind,id,...args})});
 }
 const guard=async fn=>{const previous=epoch;try{await fn()}catch(e){if(previous===epoch)say(e.message)}};
 function initialRule(mode='string'){const a=roleA(),b=roleB(),path=r=>r?.fields.find(f=>mode==='numeric'?f.kind==='numeric':true)?.id??'';return {mode,A:{paths:[path(a)],separator:'|',pattern:'',group:0,trim:true,ignoreCase:false},B:{paths:[path(b)],separator:'|',pattern:'',group:0,trim:true,ignoreCase:false},tolerance:'25'}}
 function renderRules(){
  $('hint').textContent=roles.length<2?'Add another logical role to the same source or add a second source. No second file is required.':'TEXT joins produce TEXT; Numeric tolerance uses declared field dimensions; XYZ uses the three declared coordinates in one frame.';
  $('run').disabled=roles.length<2;$('rules').innerHTML=recipeDraft.map((r,i)=>{
   const side=(s,role)=>{const f=(role?.fields??[]).filter(x=>r.mode!=='numeric'||x.kind==='numeric'),v=r[s],max=r.mode==='string'?4:1;return `<div data-side="${s}"><strong>${s==='A'?'Source':'Target'} fields</strong> ${Array.from({length:max},(_,i)=>`<select data-path="${i}" aria-label="${s} field ${i+1}"><option value="">None</option>${f.map(x=>choice(x.id,x.id+' · '+x.kind+(x.unit?' '+x.unit:''),v.paths[i])).join('')}</select>`).join('')}${r.mode==='string'?`<label>Separator <input data-param="separator" value="${esc(v.separator)}" size="3"></label><label>Regex <input data-param="pattern" value="${esc(v.pattern)}" placeholder="optional"></label><label>Capture <input data-param="group" type="number" min="0" max="20" value="${v.group}" style="width:60px"></label><label><input data-param="trim" type="checkbox" ${v.trim?'checked':''}> Trim</label><label><input data-param="ignoreCase" type="checkbox" ${v.ignoreCase?'checked':''}> Ignore case</label>`:''}</div>`};
   const a=roleA()?.fields.find(f=>f.id===r.A.paths[0]),unit=r.mode==='srss'?'mm':BASE[dimension(a?.unit)]??'base unit';
   return `<div class="rel-predicate" data-index="${i}"><label>AND ${i+1} <select data-mode>${choice('string','TEXT / regex',r.mode)}${choice('numeric','Numeric ± tolerance',r.mode)}${choice('srss','XYZ SRSS radius',r.mode)}</select></label><button data-remove>Remove</button>${r.mode==='srss'?'<p>Uses the three declared XYZ fields; same frame required.</p>':side('A',roleA())+side('B',roleB())}${r.mode!=='string'?`<label>Tolerance (${esc(unit)}) <input data-tol value="${esc(r.tolerance)}"></label>`:''}</div>`}).join('');
  for(const el of $('rules').querySelectorAll('[data-index]')){
   const i=Number(el.dataset.index),r=recipeDraft[i];el.querySelector('[data-mode]').onchange=e=>{invalidate();recipeDraft[i]=initialRule(e.target.value);renderRules()};
   el.querySelector('[data-remove]').onclick=()=>{invalidate();recipeDraft.splice(i,1);if(!recipeDraft.length)recipeDraft=[initialRule()];renderRules()};
   const tol=el.querySelector('[data-tol]');if(tol)tol.oninput=e=>{invalidate();r.tolerance=e.target.value};
   for(const side of el.querySelectorAll('[data-side]')){const s=side.dataset.side;
    for(const control of side.querySelectorAll('[data-path]'))control.onchange=()=>{invalidate();r[s].paths=Array.from(side.querySelectorAll('[data-path]')).map(x=>x.value).filter(Boolean);renderRules()};
    for(const control of side.querySelectorAll('[data-param]'))control.oninput=()=>{invalidate();const p=control.dataset.param;r[s][p]=control.type==='checkbox'?control.checked:p==='group'?Number(control.value):control.value};
   }
  }
 }
 function makeRecipe(){return {schema:RELATIONSHIP_SCHEMA,sourceRole:$('source').value,targetRole:$('target').value,kind:$('kind').value,cardinality:$('cardinality').value,joins:recipeDraft.map(r=>r.mode==='srss'?{mode:r.mode,tolerance:r.tolerance}:r.mode==='numeric'?{mode:r.mode,A:{paths:r.A.paths},B:{paths:r.B.paths},tolerance:r.tolerance}:{mode:r.mode,A:r.A,B:r.B})}}
 function choose(side,id){if(!run||!['a','b'].includes(side))return;selected[side]=id;const object=byId.get(id);if(object)onObject(object);draw();inspect()}
 function pairControls(enabled,classification=''){$('accept').disabled=!enabled||classification!=='ELIGIBLE_CANDIDATE_REVIEW';for(const k of ['manual','reject','revoke'])$(k).disabled=!enabled}
 async function inspect(){pairControls(false);$('pair').textContent=(selected.a?'Source selected':'Select source')+' · '+(selected.b?'Target selected':'Select target');if(!selected.a||!selected.b)return;
  const chosen={...selected};await guard(async()=>{const data=await call('inspect',{args:chosen});if(chosen.a!==selected.a||chosen.b!==selected.b)return;$('evidence').textContent=JSON.stringify(data,null,2);$('pair').textContent=data.classification+' · '+data.sourceDegree+' source candidates / '+data.targetDegree+' target candidates';pairControls(true,data.classification);$('revoke').disabled=!data.decision});
 }
 async function refresh(){const v=await call('page',{args:{...offsets,query:$('query').value,limit:12}});run=v;draw();$('range').textContent=`Source ${v.a.start+1}–${v.a.start+v.a.items.length}/${v.a.total} · Target ${v.b.start+1}–${v.b.start+v.b.items.length}/${v.b.total}`;say(`${v.inventory.candidates} candidates · ${v.inventory.invalidKeys} invalid keys · ${v.inventory.decisions} reviewed · ${v.complete?'complete candidate search':'density review only'}`)}
 function nodeMarkup(n,x,y,side,selectedFlag,small=false){const label=trim(Object.values(n.fields??{}).find(f=>f.kind==='text'&&f.state==='PRESENT')?.raw??n.label??n.type),w=small?12:180,h=small?12:25;return `<g data-object="${esc(n.id)}" data-side="${side}" tabindex="0" role="button" aria-label="${esc(side+' '+label)}"><title>${esc(n.role+' · '+(n.label??n.type)+' · '+n.id)}</title>${small?`<circle cx="${x}" cy="${y}" r="${selectedFlag?8:5}" fill="${color[side]}" stroke="${selectedFlag?'white':'none'}" stroke-width="2"/>`:`<rect x="${x-w/2}" y="${y-h/2}" width="${w}" height="${h}" rx="5" fill="var(--panel)" stroke="${selectedFlag?'#22c55e':color[side]}" stroke-width="${selectedFlag?3:1.5}"/><text x="${x-w/2+6}" y="${y+4}" fill="var(--text)" font-size="12">${esc(label)}</text>`}</g>`}
 function line(x,y,style='solid',edge=null,decision=null){const stroke=decision==='REJECTED'?'#ef4444':decision?'#22c55e':'#94a3b8';return `<line ${edge?`data-edge="${esc(JSON.stringify(edge))}" tabindex="0" role="button"`:''} x1="${x[0]}" y1="${x[1]}" x2="${y[0]}" y2="${y[1]}" stroke="${stroke}" stroke-width="${edge?2:1.4}" ${style==='dotted'?'stroke-dasharray="5 4"':''}><title>${edge?'Report relationship candidate':'Source containment'}</title></line>`}
 function draw(){
  const W=1000,H=480;svg.setAttribute('viewBox',`${pan[0]} ${pan[1]} ${W/zoom} ${H/zoom}`);currentNodes=[];
  let links='',nodes='',labels='';
  if(view==='path'){
   const positions=reportedPath.map((e,i)=>[120+(i%4)*250,70+Math.floor(i/4)*150]);reportedPath.forEach((e,i)=>{const o=byId.get(e.id);nodes+=nodeMarkup(o,...positions[i],'tree',o.id===focus);if(i){links+=line(positions[i-1],positions[i],e.authority==='SOURCE_HIERARCHY'?'solid':'dotted');const [x,y]=positions[i];labels+='<text x="'+(x-80)+'" y="'+(y+30)+'" font-size="11" fill="var(--text)">'+esc(e.kind)+'</text>'}});canvasStatus('One witnessed report path · '+reportedPath.length+' objects · not physical connection or engineering approval.');
  }else if(view==='points'){
   const proj=$('projection').value||'XY',coords=proj==='XY'?[0,1]:proj==='XZ'?[0,2]:[1,2],frame=$('frame').value,points=graph.objects.filter(o=>o.geometry?.frame===frame),shown=points.slice(pointOffset,pointOffset+500);
   if(shown.length){const xs=shown.map(o=>o.geometry.xyz[coords[0]]),ys=shown.map(o=>o.geometry.xyz[coords[1]]),xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys),factor=Math.min(860/Math.max(1,xmax-xmin),350/Math.max(1,ymax-ymin));for(const o of shown){const xyz=o.geometry.xyz;nodes+=nodeMarkup(o,70+(xyz[coords[0]]-xmin)*factor,420-(xyz[coords[1]]-ymin)*factor,'tree',o.id===focus,true)}}
   labels='<text x="15" y="20" fill="var(--text)">'+esc(frame+' · '+proj+' · report-only points')+'</text>';canvasStatus('Single graph coordinate projection · '+shown.length+' of '+points.length+' declared points in this frame (page '+(Math.floor(pointOffset/500)+1)+'). No invented geometry.');
  }else if(view==='hierarchy'||!run){
   const o=byId.get(focus);if(!o){svg.innerHTML='';return}
   const ancestors=[];let p=o;while(p){ancestors.unshift(p);p=byId.get(p.parentId)}
   const path=ancestors.slice(-5),kids=(children.get(o.id)??[]).slice(0,12).map(id=>byId.get(id)),positions=new Map();
   path.forEach((n,i)=>{const x=100+i*200,y=70;positions.set(n.id,[x,y]);nodes+=nodeMarkup(n,x,y,'tree',n.id===focus)});
   if(path.length>1)for(let i=1;i<path.length;i++)links+=line(positions.get(path[i-1].id),positions.get(path[i].id));
   kids.forEach((n,i)=>{const x=110+(i%4)*260,y=170+Math.floor(i/4)*100;links+=line(positions.get(o.id),[x,y]);nodes+=nodeMarkup(n,x,y,'tree',false)});
   canvasStatus(`Hierarchy · ${o.type} · ${children.get(o.id)?.length??0} direct children · ${ancestors.length} levels. First 12 children displayed; use Locate or evidence table for others.`);
  }else{
   const proj=$('projection').value,coords=proj==='XY'?[0,1]:proj==='XZ'?[0,2]:[1,2],positions=new Map(),sameFrame=run.roles.frameA&&run.roles.frameA===run.roles.frameB,overlay=sameFrame&&$('layout').value!=='split';
   const all=[...run.a.items.map(o=>({...o,side:'a'})),...run.b.items.map(o=>({...o,side:'b'}))];
   if(proj){
    if(!overlay)canvasStatus('Independent role projections: split display only, no geometric overlay or cross-frame distance claim.');
    else canvasStatus('Shared declared frame '+run.roles.frameA+' · '+proj+' · coordinate point display only; no physical connectors.');
    for(const part of (overlay?[all]:[all.filter(o=>o.side==='a'),all.filter(o=>o.side==='b')])){
     const valid=part.filter(o=>o.geometry),idx=part[0]?.side==='b'?1:0,left=overlay?70:70+idx*500,w=overlay?860:360;if(!valid.length)continue;
     const xs=valid.map(o=>o.geometry.xyz[coords[0]]),ys=valid.map(o=>o.geometry.xyz[coords[1]]),xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys),s=Math.min(w/Math.max(1,xmax-xmin),350/Math.max(1,ymax-ymin));
     valid.forEach(o=>{const x=left+(o.geometry.xyz[coords[0]]-xmin)*s,y=420-(o.geometry.xyz[coords[1]]-ymin)*s;positions.set(o.id,[x,y]);nodes+=nodeMarkup(o,x,y,o.side,selected[o.side]===o.id,true)});
    }
    labels+=`<text x="15" y="20" fill="var(--text)">${esc(proj)} · declared points only · ${all.filter(o=>!o.geometry).length} table-only objects</text>`;
   }else{
    for(const s of ['a','b'])run[s].items.forEach((o,i)=>{const x=s==='a'?190:810,y=42+i*35;positions.set(o.id,[x,y]);nodes+=nodeMarkup(o,x,y,s,selected[s]===o.id)});
    labels+='<text x="100" y="18" fill="'+color.a+'">Source role '+esc(run.roles.source)+'</text><text x="720" y="18" fill="'+color.b+'">Target role '+esc(run.roles.target)+'</text>';
    canvasStatus(graph.sources.length===1?'Single input · two logical role lanes in one graph.':'Multiple inputs · role lanes, not mandatory file A/B.');
   }
   for(const e of run.edges){const x=positions.get(e.a),y=positions.get(e.b);if(x&&y)links+=line(x,y,'dotted',[e.a,e.b],e.decision)}
  }
  svg.innerHTML=labels+links+nodes;
 }
 function focusObject(o){if(!o)return;focus=o.id;$('treeRole').value=o.role;view='hierarchy';$('projection').value='';zoom=1;pan=[0,0];draw()}
 function activate(e){const edge=e.target.closest('[data-edge]'),n=e.target.closest('[data-object]');if(edge&&run){const [a,b]=JSON.parse(edge.dataset.edge);selected={a,b};draw();inspect()}else if(n){const id=n.dataset.object,side=n.dataset.side;if(side==='tree'){const o=byId.get(id);if(view==='points'||view==='path'){focus=id;draw()}else focusObject(o);onObject(o)}else choose(side,id)}}
 svg.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate(e)}});
 svg.addEventListener('wheel',e=>{e.preventDefault();const old=zoom;zoom=Math.min(5,Math.max(.5,zoom*(e.deltaY<0?1.15:1/1.15)));const r=svg.getBoundingClientRect(),fx=(e.clientX-r.left)/r.width,fy=(e.clientY-r.top)/r.height;pan[0]+=fx*(1000/old-1000/zoom);pan[1]+=fy*(480/old-480/zoom);draw()},{passive:false});
 svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;const n=e.target.closest('[data-object]');drag={pointer:e.pointerId,startX:e.clientX,startY:e.clientY,old:[...pan],node:n?.dataset.object,side:n?.dataset.side,edge:e.target.closest('[data-edge]')?.dataset.edge,moved:false};svg.setPointerCapture(e.pointerId)});
 svg.addEventListener('pointermove',e=>{if(!drag||drag.pointer!==e.pointerId)return;if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>5)drag.moved=true;if(drag.moved&&!drag.node&&!drag.edge){const r=svg.getBoundingClientRect();pan=[drag.old[0]-(e.clientX-drag.startX)*1000/(r.width*zoom),drag.old[1]-(e.clientY-drag.startY)*480/(r.height*zoom)];draw()}});
 svg.addEventListener('pointerup',e=>{if(!drag||drag.pointer!==e.pointerId)return;const d=drag;drag=null;try{svg.releasePointerCapture(e.pointerId)}catch{}if(d.moved&&d.node&&d.side!=='tree'&&run){const n=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-object]');if(n&&n.dataset.side!==d.side&&n.dataset.side!=='tree'){selected[d.side]=d.node;selected[n.dataset.side]=n.dataset.object;draw();inspect()}}else if(!d.moved&&d.edge&&run){const [a,b]=JSON.parse(d.edge);selected={a,b};draw();inspect()}else if(!d.moved&&d.node){const o=byId.get(d.node);if(d.side==='tree'){if(view==='points'||view==='path'){focus=o.id;draw()}else focusObject(o);onObject(o)}else choose(d.side,d.node)}});
 svg.addEventListener('pointercancel',()=>{drag=null});
 $('hierarchy').onclick=()=>{view='hierarchy';$('projection').value='';draw()};$('treeRole').onchange=()=>{const o=graph.objects.find(o=>o.role===$('treeRole').value&&o.parentId===null);focusObject(o);onObject(o)};$('layout').onchange=draw;$('roleview').onclick=()=>{view='roles';draw()};$('projection').onchange=()=>{if($('projection').value){if(view!=='roles'||!run)view='points'}else view=run?'roles':'hierarchy';draw()};$('frame').onchange=()=>{view='points';pointOffset=0;if(!$('projection').value)$('projection').value='XY';draw()};$('pointPrev').onclick=()=>{if(view==='points'){pointOffset=Math.max(0,pointOffset-500);draw()}};$('pointNext').onclick=()=>{if(view==='points'){const n=graph.objects.filter(o=>o.geometry?.frame===$('frame').value).length;if(pointOffset+500<n)pointOffset+=500;draw()}};$('fit').onclick=()=>{zoom=1;pan=[0,0];draw()};
 $('locate').onclick=()=>{const q=$('find').value.toLowerCase().trim();if(!q)return;const found=graph.objects.filter(o=>[o.label,o.type,...Object.values(o.fields).map(f=>f.raw??'')].join(' ').toLowerCase().includes(q));if(found.length!==1){canvasStatus(found.length+' matching objects; use a narrower query or paginated evidence table.');return}focusObject(found[0]);onObject(found[0])};
 function roleChange(){invalidate();recipeDraft=[initialRule()];renderRules()}
 $('source').onchange=$('target').onchange=roleChange;$('kind').oninput=$('cardinality').onchange=invalidate;$('addRule').onclick=()=>{if(recipeDraft.length>=6)return;invalidate();recipeDraft.push(initialRule());renderRules()};
 $('run').onclick=async()=>{invalidate();const active=epoch;try{say('Generating typed relationship candidates…');const r=await call('open',{text:graph.text,recipe:makeRecipe(),page:{limit:12}});if(active!==epoch)return;run=r;offsets={offsetA:0,offsetB:0};$('query').value='';$('review').hidden=false;$('roleview').disabled=false;view='roles';$('evidence').textContent='Select or drag between one source and one target object.';pairControls(false);await refresh()}catch(e){if(active===epoch)say(e.message)}};
 $('cancel').onclick=()=>{invalidate();say('Cancelled; source evidence remains unchanged.')};
 $('query').onchange=()=>guard(async()=>{offsets={offsetA:0,offsetB:0};await refresh()});
 for(const [key,axis,delta] of [['pageAprev','offsetA',-12],['pageAnext','offsetA',12],['pageBprev','offsetB',-12],['pageBnext','offsetB',12]])$(key).onclick=()=>guard(async()=>{offsets[axis]=Math.max(0,Math.min(offsets[axis]+delta,(axis==='offsetA'?run.a.total:run.b.total)-1));await refresh()});
 for(const [key,disposition] of [['accept','REVIEWED_CANDIDATE'],['manual','MANUAL_REPORT_ONLY'],['reject','REJECTED'],['revoke','REVOKE']])$(key).onclick=()=>guard(async()=>{if(!run||!selected.a||!selected.b)return;await call('decide',{args:{...selected,disposition,reason:$('reason').value,expectedRunSha:run.runSha,expectedReceiptSha:run.receiptSha}});await refresh();await inspect()});
 $('receipt').onclick=()=>guard(async()=>host.download('relationship-review.json',JSON.stringify(await call('receipt'),null,2),'application/json'));
 recipeDraft=[initialRule()];renderRules();draw();
 function showPath(path){if(!Array.isArray(path)||!path.length||path.length>9||path.some(x=>!byId.has(x.id)))return;reportedPath=path;focus=path[0].id;view='path';$('projection').value='';zoom=1;pan=[0,0];draw();onObject(byId.get(focus));svg.scrollIntoView({block:'nearest'})}
 return {focusObject,showPath,destroy(){stop();root.replaceChildren()}};
}
