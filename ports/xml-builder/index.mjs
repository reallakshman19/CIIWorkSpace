import {adaptReview} from '../../core/review-adapters.mjs';
import {renderReviewPanel} from '../../ui/review-panel.mjs';
import {createScopedProfile,profileKey} from '../../core/scoped-review-profile.mjs';
import {TABLES,SAMPLE,RICH_SAMPLE,FITTING_REVIEW_SAMPLE,coordinateSourceLine} from './builder.mjs';
import {previewSequentialEdit,stationSourceRows,sequentialEditIsCurrent,sequentialUndoIsCurrent} from './sequential-edit.mjs';
import {createBuilderModel,buildBuilderCanvasModel} from './builder.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const empty=()=>Object.fromEntries(Object.keys(TABLES).map(k=>[k,'']));
const pages=[['input','Input tables'],['canvas','Topology canvas'],['sketch','Sequential Sketcher'],['review','Review & export'],['ports','5B port evidence']];
const rowCount=raw=>String(raw||'').split(/\r?\n/).filter(l=>l.trim()).length;
const style=`
.xml-builder-port{display:grid;gap:8px;min-width:0;color:var(--text,#e5eefb)}
.xml-builder-port .xb-card,.xml-builder-port .xml-cii-native-card{background:var(--panel,#162437);border:1px solid var(--border,#2d435b);border-radius:8px;padding:10px;min-width:0;overflow:hidden}
.xml-builder-port .xb-head,.xml-builder-port .xb-actions,.xml-builder-port .xml-cii-native-toolbar{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.xml-builder-port .xb-head{justify-content:space-between}.xml-builder-port h2,.xml-builder-port h3,.xml-builder-port h4{margin:0 0 6px}
.xml-builder-port .xb-caption,.xml-builder-port .model-converters-workflow-detail-note,.xml-builder-port .model-converters-workflow-detail-text{font-size:12px;color:var(--muted,#adc0d1);margin:4px 0;overflow-wrap:anywhere}
.xml-builder-port textarea{box-sizing:border-box;width:100%;min-height:200px;resize:vertical;color:var(--text,#e5eefb);background:var(--bg,#0f1825);border:1px solid var(--border,#2d435b);font:12px ui-monospace,Consolas,monospace;white-space:pre;overflow:auto}
.xml-builder-port .xb-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.xml-builder-port .xb-grid>*{min-width:0}
.xml-builder-port .xb-input{min-height:clamp(280px,calc(100vh - 370px),660px)}
.xml-builder-port .xb-tabs{display:flex;flex-wrap:wrap;gap:5px;position:sticky;top:64px;z-index:2;background:var(--bg);padding:5px 0}
.xml-builder-port button[aria-selected=true],.xml-builder-port button.active{background:#176c9c;color:white;border-color:#38bdf8}
.xml-builder-port [hidden]{display:none!important}.xml-builder-port .xb-status{font-weight:600;color:var(--text);margin:5px 0}
.xml-builder-port .xb-error{color:var(--danger,#ff9490);white-space:pre-wrap;overflow-wrap:anywhere}
.xml-builder-port .xb-warnings{color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere}
.xml-builder-port .xb-count{color:var(--text);font-weight:650}
.xml-builder-port .model-converters-workflow-section-title{font-size:12px;font-weight:650;letter-spacing:.04em;text-transform:uppercase}
.xml-builder-port .xml-cii-native-table-wrap,.xml-builder-port .xb-scroll{overflow:auto;max-height:calc(100vh - 340px);min-height:80px}
.xml-builder-port .xml-cii-native-table,.xml-builder-port .xb-table{width:100%;border-collapse:collapse;font-size:12px}
.xml-builder-port .xml-cii-native-table td,.xml-builder-port .xml-cii-native-table th,.xml-builder-port .xb-table td,.xml-builder-port .xb-table th{padding:5px;text-align:left;border-bottom:1px solid var(--border,#2d435b);overflow-wrap:anywhere}
.xml-builder-port .xb-list{max-height:220px;overflow:auto;margin:5px 0;white-space:pre-wrap;overflow-wrap:anywhere}
.xml-builder-port .xb-output{min-height:240px}.xml-builder-port .xb-inputlayout{display:grid;grid-template-columns:minmax(170px,220px) minmax(0,1fr);gap:8px}
.xml-builder-port .xb-inputlayout nav{display:flex;flex-direction:column;gap:5px}.xml-builder-port .xb-inputlayout nav button{text-align:left}
.xml-builder-port .xb-workspace{display:grid;grid-template-columns:minmax(0,var(--xb-left,330px)) minmax(200px,1fr) minmax(0,var(--xb-right,310px));gap:8px;align-items:start}
.xml-builder-port .xb-workspace aside{min-width:0;overflow:auto;max-height:calc(100vh - 240px)}.xml-builder-port .xb-workspace aside input,.xml-builder-port .xb-workspace aside select{max-width:100%}
.xml-builder-port .xb-canvas{width:100%;height:clamp(430px,calc(100vh - 245px),850px);display:block;background:var(--bg);touch-action:none;border:1px solid var(--border);border-radius:6px}
.xml-builder-port .xb-toolbar label{display:inline-flex;align-items:center;gap:4px}.xml-builder-port .xb-toolbar input[type=range]{width:94px}
.xml-builder-port[data-focus=true] .xb-workspace{grid-template-columns:minmax(0,1fr)}.xml-builder-port[data-focus=true] .xb-workspace aside{display:none}
.xml-builder-port .xb-node{display:block;width:100%;text-align:left;padding:5px;overflow-wrap:anywhere}.xml-builder-port .xb-node[aria-pressed=true]{outline:2px solid #0284c7}
.xml-builder-port .xb-inspect{display:grid;grid-template-columns:82px minmax(0,1fr);gap:4px 8px;font-size:12px;overflow-wrap:anywhere}.xml-builder-port .xb-inspect dt{color:var(--muted)}
.xml-builder-port [data-xb-sketch-values] label,.xml-builder-port [data-xb-sketch-fields]>label,.xml-builder-port [data-xb-sketch-form]>label{display:grid;gap:3px;margin:5px 0}.xml-builder-port [data-xb-sketch-values] input{width:100%;box-sizing:border-box}.xml-builder-port .xb-inspect dd{margin:0;min-width:0}
.xml-builder-port section[style*="420px"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important}
@media(max-width:1050px){.xml-builder-port .xb-workspace,.xml-builder-port .xb-inputlayout,.xml-builder-port .xb-grid{grid-template-columns:1fr}.xml-builder-port .xb-workspace aside{max-height:none}.xml-builder-port .xb-inputlayout nav{flex-direction:row;flex-wrap:wrap}.xml-builder-port section[style*="420px"]{display:block!important}}
`;
function fallbackDownload(name,text,mime){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:mime}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
const memory={tables:empty(),active:'branchRows',pane:'input',drop:false,threshold:'6',radiusDefault:'1.5',result:null,sample:'none',sketchHistory:[]};
export function mount(root,{onUseXml,download=fallbackDownload,status=()=>{}}={}){
 const state=memory;
 let disposed=false,building=false,exporting=false,visible=true,error='',message='Ready for input',revision=0,activeBuild=null,activeHandoff=null,buildWorker=null,abortBuild=null,canvas=null,sceneResult=null,portModule=null,portResult=null,nodePage=0,dropPage=0,selected=null;
 root.innerHTML=`<section class="xml-builder-port"><style>${style}</style>
 <section class="xb-card"><div class="xb-head"><div><h2>XML Builder</h2><div class="xb-caption">Review-only source tables → geometry → XML / InputXML / UXML</div></div><div class="xb-actions"><button data-xb-rich>Load rich sample</button><button data-xb-fitting>Fitting review sample</button><button data-xb-build>Build XML + InputXML + Geometry</button><button data-xb-cancel disabled>Cancel build</button></div></div>
 <div class="xb-toolbar xb-actions"><button data-xb-source>Save source draft</button><label>Open draft <input type="file" data-xb-load-draft accept=".json,application/json"></label><span data-xb-sample-label></span><span role="status" data-xb-status class="xb-status">Ready</span></div></section>
 <nav class="xb-tabs" role="tablist" aria-label="XML Builder workspace">${pages.map(([k,label])=>'<button role="tab" data-xb-pane="'+k+'" aria-selected="false">'+label+'</button>').join('')}</nav>
 <section class="xb-card" data-xb-page="input"><div class="xb-inputlayout"><nav data-xb-tabs aria-label="Source table sections"></nav><div><div class="xb-caption">Paste Excel TSV/CSV. Coordinate rows define route order; IDs are labels. Source XYZ (+Z up), OD/WT/gaps mm, pressure kPa, temperature °C, weight kg, stiffness N/cm, density kg/m³. Supports use CAESAR axes (+Y up). Explicit OD required.</div><div data-xb-editor></div></div></div></section>
 <section class="xb-card" data-xb-page="canvas" hidden><div class="xb-actions xb-toolbar"><h3 data-xb-canvas-title>Topology canvas</h3><select data-xb-projection aria-label="Projection"><option>ISO</option><option value="XZ">XZ · Plan</option><option value="XY">XY · Elevation</option><option value="YZ">YZ · Elevation</option></select><button data-xb-pan aria-pressed="true">Pan / select</button><button data-xb-orbit aria-pressed="false">Orbit</button><button data-xb-zoom-out>−</button><button data-xb-zoom-in>+</button><button data-xb-fit>Fit</button><button data-xb-focus-node>Focus selection</button><label><input type="checkbox" data-xb-labels checked>Labels</label><label><input type="checkbox" data-xb-supports checked>Supports</label><label><input type="checkbox" data-xb-components checked>Components</label><label><input type="checkbox" data-xb-grid checked>Grid</label><label>Explorer <input data-xb-left type="range" min="260" max="520" value="330"></label><label>Inspector <input data-xb-right type="range" min="240" max="420" value="310"></label><button data-xb-focus aria-pressed="false">Focus canvas</button></div>
 <div class="xb-caption">CAESAR display XYZ = source X,Z,−Y. Review graphics use source dimensions and explicit supports; incomplete fitting groups remain schematic. Click any node to inspect, wheel to zoom, drag to pan, right/Shift-drag to orbit.</div>
 <div class="xb-workspace"><aside class="xb-card"><h4>Source explorer</h4><div data-xb-count></div><label>Find node / branch / name <input data-xb-find placeholder="Node ID or name"></label><div class="xb-actions"><button data-xb-prev>Previous</button><button data-xb-next>Next</button><span data-xb-page-count></span></div><div class="xb-scroll" data-xb-nodes></div></aside><canvas data-xb-canvas tabindex="0" class="xb-canvas" aria-label="XML Builder topology review canvas"></canvas><aside class="xb-card"><h4>Selection inspector</h4><div data-xb-choices></div><div data-xb-inspector>Select a node or member.</div><div class="xb-actions"><button data-xb-edit-row disabled>Open source row</button><button data-xb-sketch-open>Sequential Sketcher</button></div><section data-xb-sketch-tools hidden><h4>Sequential Sketcher · draft only</h4><p class="xb-caption">Select a station on the canvas or in the route explorer. Coordinates are source X/Y/Z in mm. Preview an explicit source-row change, then apply to draft and rebuild. No engineering approval implied.</p><div class="xb-actions"><button data-xb-sketch-prev>Previous station</button><button data-xb-sketch-next>Next station</button><button data-xb-sketch-undo>Undo last edit</button></div><div data-xb-sketch-form></div><div data-xb-sketch-preview></div></section><h4>Review findings</h4><div data-xb-canvas-issues></div><button data-xb-review-open>Review & export</button></aside></div></section>
 <section class="xb-card" data-xb-page="review" hidden><h3>Review & export</h3><div class="xb-actions"><button data-xb-dl="xml">Download XML</button><button data-xb-dl="psi">Download PSI XML</button><button data-xb-dl="inputxml">Download InputXML</button><button data-xb-use>Use as XML input</button><button data-xb-uxml>Export UXML</button><button data-xb-dl="receipt">Export review receipt</button></div><div data-xb-results></div></section>
 <section class="xb-card" data-xb-page="ports" hidden><h3>5B topology port evidence</h3><div class="xb-caption">Independent upstream port evidence, not a geometry editor. Paired PSI records (when admitted); incomplete fitting source shown raw. Main topology canvas always uses the sequential source route.</div><div data-xb-topology></div></section>
 </section>`;
 const $=sel=>root.querySelector(sel),q=k=>$('[data-xb-'+k+']'),shell=$('.xml-builder-port'),host=q('topology'),tabs=q('tabs'),editor=q('editor'),results=q('results');
 let mode='pan',viewSelectionRow=null,largePortApproved=null,sketchPreview=null,restoreSketchSelection=null;
 const frame=()=>new Promise(r=>requestAnimationFrame(r));
 function say(s,kind=''){message=s;error=kind==='hold'?s:'';q('status').textContent=s;q('status').classList.toggle('xb-error',!!error);status(s,kind);}
 function syncSample(){q('sample-label').textContent=state.sample==='rich'?'Synthetic rich export demo':state.sample==='fitting'?'Synthetic incomplete fitting review':state.sample==='basic'?'Basic sample':state.sample==='edited'?'Edited source draft':'Source draft';}
 function cleanupPorts(){portModule?.disposeBuilderTopology(host);host.replaceChildren();portResult=null;}
 function clearScene(){sketchPreview=null;q('sketch-preview').replaceChildren();q('sketch-form').replaceChildren();sceneResult=null;selected=null;viewSelectionRow=null;nodePage=0;q('choices').replaceChildren();q('inspector').textContent='Source changed; build again.';q('edit-row').disabled=true;if(canvas)canvas.set([],{selected:[]});renderNodeList();}
 function stopBuild(){q('status').dataset.xbBuildPhase='idle';const reject=abortBuild;abortBuild=null;if(buildWorker){buildWorker.terminate();buildWorker=null;}if(reject)reject(Error('Build superseded'));}
 function workerBuild(token,tables,options){
   stopBuild();
   return new Promise((resolve,reject)=>{
     abortBuild=reject;
     const worker=new Worker(new URL('./build-worker.mjs',import.meta.url),{type:'module'});buildWorker=worker;
     function finish(error,result){if(buildWorker!==worker)return;abortBuild=null;worker.terminate();buildWorker=null;if(error)reject(Error(error));else resolve(result);}
     worker.onmessage=({data})=>{if(data.token!==token)return;if(data.phase==='started'){q('status').dataset.xbBuildPhase='computing';return;}q('status').dataset.xbBuildPhase='complete';finish(data.error,data.result);};
     worker.onerror=e=>finish(e.message||'XML Builder worker failed');
     worker.postMessage({token,tables,options});
   });
 }
 function invalidate(s='Input changed; build again. Prior exports disabled.',preserveHistory=false){if(!preserveHistory){state.sketchHistory=[];restoreSketchSelection=null;}revision++;dropPage=0;if(activeHandoff){activeHandoff=null;building=false;exporting=false;}if(activeBuild!==null){activeBuild=null;building=false;stopBuild();}state.result=null;state.sample=state.sample==='none'?'none':'edited';cleanupPorts();clearScene();say(s,'hold');syncSample();showResults();}
 function loadSample(sample,kind){state.tables={...sample};state.drop=false;state.threshold='6';invalidate();state.sample=kind;syncSample();renderTabs();renderEditor();say(kind==='fitting'?'Fitting review sample loaded. Some native exports will HOLD until ports and junctions are reviewed.':'Synthetic sample loaded. Click Build, then review the geometry.');}
 function renderTabs(){
   tabs.innerHTML=[...Object.entries(TABLES).map(([k,entry])=>[k,entry.label+' · '+rowCount(state.tables[k])+' lines']),['build','Build settings']].map(([k,label])=>`<button type="button" data-tab="${k}" class="${state.active===k?'active':''}">${esc(label)}</button>`).join('');
   tabs.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{state.active=b.dataset.tab;renderTabs();renderEditor()});
 }
 function renderEditor(){
   if(state.active==='build'){
     editor.innerHTML=`<div class="xb-actions"><label><input type="checkbox" data-xb-drop ${state.drop?'checked':''}> Review short-element deletion</label><label>Threshold mm <input type="number" min=".001" max="1000" step="any" value="${esc(state.threshold)}" data-xb-threshold></label><label>Missing piping bend proposal (D)<input data-xb-radius type="number" min=".001" max="1000" step="any" value="${esc(state.radiusDefault)}"></label><button data-xb-gen>Generate XML only</button><button data-xb-sampleall>Load complete basic sample</button><button data-xb-clearall>Clear all tables</button></div><p class="xb-caption">Drop policy is off by default. Review exact candidates before Apply. Existing endpoints, named/support/fitting and shared stations remain protected.</p><textarea readonly data-xb-raw class="xb-output">${esc(state.result?.xmlText||'')}</textarea>`;
     q('drop').onchange=e=>{state.drop=e.target.checked;invalidate()};q('threshold').oninput=e=>{state.threshold=e.target.value;invalidate()};q('radius').oninput=e=>{state.radiusDefault=e.target.value;invalidate()};
     q('gen').onclick=()=>run(false,false);q('sampleall').onclick=()=>loadSample(SAMPLE,'basic');q('clearall').onclick=()=>{state.tables=empty();invalidate();renderEditor();renderTabs()};
   }else{
     const spec=TABLES[state.active];
     editor.innerHTML=`<h3>${esc(spec.label)}</h3><details><summary>Column order and optional headings</summary><div class="xb-caption">Headerless order: ${esc(spec.headers.join(' | '))}<br>Optional explicit headings: ${esc(spec.extra.join(' | ')||'none')}</div></details><div class="xb-actions"><button data-xb-sample>Load basic table</button><button data-xb-clear>Clear table</button><button data-xb-sampleall>Load complete sample</button></div><textarea class="xb-input" data-xb-table spellcheck="false" aria-label="${esc(spec.label)} source table">${esc(state.tables[state.active]||'')}</textarea>`;
     q('table').oninput=e=>{state.tables[state.active]=e.target.value;invalidate();renderTabs()};
     q('sample').onclick=()=>{state.tables[state.active]=SAMPLE[state.active];invalidate();renderEditor();renderTabs()};
     q('clear').onclick=()=>{state.tables[state.active]='';invalidate();renderEditor();renderTabs()};
     q('sampleall').onclick=()=>loadSample(SAMPLE,'basic');
   }
 }
 const button=(s,can)=>{$(s).disabled=!can||building||!!sketchPreview};
 const currentIssues=r=>r?[...new Set([...r.hold,...r.uxmlHold,...r.warnings])]:[];
 function showResults(){
   const r=state.result;dropPage=Math.max(0,Math.min(dropPage,Math.ceil((r?.shortPlan.length||0)/100)-1));const pending=!!r&&state.drop&&r.shortPlan.some(x=>x.eligible)&&!r.dropDecision;
   button('[data-xb-dl="xml"]',!!r);button('[data-xb-dl="psi"]',r&&!pending&&!r.uxmlHold.length);button('[data-xb-dl="inputxml"]',r?.inputXmlText&&!pending);
   button('[data-xb-use]',r&&!pending&&!r.uxmlHold.length&&typeof onUseXml==='function');button('[data-xb-uxml]',r&&!pending&&!r.uxmlHold.length&&typeof onUseXml==='function');button('[data-xb-dl="receipt"]',!!r);
   q('build').disabled=building;q('cancel').disabled=!building;
   results.innerHTML=r?`<p class="xb-count">${r.summary.branches} branches · ${r.summary.nodes} source stations · ${r.canvasModel.native.elements.length} members · ${r.summary.restraints} restraint slots · ${r.summary.dtxr} DTXR</p>
   <div class="xb-actions"><span>Raw XML: READY</span><span>InputXML: ${r.inputXmlText&&!pending?'REVIEW READY':'HOLD'}</span><span>PSI/UXML: ${!pending&&!r.uxmlHold.length?'REVIEW READY':'HOLD'}</span></div>
   ${r.bendProposals?.length?`<details open><summary>Missing bend radius proposals (${r.bendProposals.length})</summary><p>Review only. Enter an approved radius in Nodes/components and rebuild.</p><pre class="xb-list">${esc(JSON.stringify(r.bendProposals,null,2))}</pre></details>`:''}
   ${r.shortPlan.length?`<details open><summary>Short-element candidate review (${r.shortPlan.length})</summary><div class="xb-scroll"><table class="xb-table"><thead><tr><th>Branch</th><th>Node</th><th>Length mm</th><th>Decision</th></tr></thead><tbody>${r.shortPlan.slice(dropPage*100,dropPage*100+100).map(x=>`<tr><td>${esc(x.branch)}</td><td>${esc(x.node)}</td><td>${x.elementLengthMm}</td><td>${esc(x.reason)}</td></tr>`).join('')}</tbody></table></div><div class="xb-actions"><button data-xb-drop-prev ${dropPage?'':'disabled'}>Previous</button><span>${dropPage*100+1}–${Math.min(dropPage*100+100,r.shortPlan.length)} / ${r.shortPlan.length}</span><button data-xb-drop-next ${(dropPage+1)*100<r.shortPlan.length?'':'disabled'}>Next</button></div>${pending?'<div class="xb-actions"><label><input type="checkbox" data-xb-approve> I reviewed all eligible drops in this exact preview</label><button data-xb-apply>Apply eligible drops</button><button data-xb-keep>Keep all original stations</button></div>':r.applied?.length?'<button data-xb-undo-drop>Undo reviewed removal</button>':''}</details>`:''}
   <details><summary>Geometry detections (review only)</summary><pre class="xb-list">${esc(JSON.stringify(r.detections,null,2))}</pre></details>
   <details><summary>Generated XML / InputXML preview</summary><div class="xb-grid"><div><h3>Generated XML</h3><textarea readonly class="xb-output">${esc(r.xmlText.slice(0,150000))}</textarea></div><div><h3>InputXML</h3><p class="xb-caption">${esc(r.inputDiagnostics?JSON.stringify(r.inputDiagnostics):'Not generated / HOLD')}</p><textarea readonly class="xb-output">${esc(r.inputXmlText.slice(0,150000))}</textarea></div></div><small>Preview limited to 150,000 characters per format; downloads contain complete bytes.</small></details>`:'<p class="xb-caption">Build the source tables first.</p>';
   if(r){const reviewHost=document.createElement('div');results.append(reviewHost);const linked=list=>list.map(message=>{const match=/^(.*?) node (\d+):/.exec(String(message));return match?{message,branch:match[1],node:match[2],code:'XML_BUILDER_SOURCE_REVIEW'}:message;});const presentation={...r,warnings:linked(r.warnings),hold:linked(r.hold),uxmlHold:linked(r.uxmlHold)};renderReviewPanel(reviewHost,adaptReview('xml-builder',presentation,{profile:r.scopedProfile,revision}),{onSelect:ref=>{if(ref?.id&&r.canvasModel.rows.some(x=>x.node===String(ref.id)))selectPane('canvas').then(()=>{inspect(String(ref.id),ref.branch);canvas?.focus('A',String(ref.id));});}});}
   const approve=q('apply');if(approve)approve.onclick=()=>{if(!q('approve').checked){say('Check the exact drop-preview approval first.','hold');return;}run(true,true)};
   const keep=q('keep');if(keep)keep.onclick=()=>run(true,false,true);const undo=q('undo-drop');if(undo)undo.onclick=()=>run(true,false,true);const prev=q('drop-prev'),next=q('drop-next');if(prev)prev.onclick=()=>{dropPage--;showResults()};if(next)next.onclick=()=>{dropPage++;showResults()};
   q('canvas-issues').innerHTML=r?`<b>${currentIssues(r).length} unique review messages</b><p>${r.hold.length} InputXML holds · ${r.uxmlHold.length} PSI/UXML holds</p>`:'No current review.';
 }
 async function run(full=true,apply=false,keep=false){
   if(disposed||building)return;
   if(sketchPreview)discardSketchPreview();
   const previous=state.result,token=++revision;
   if((apply||keep)&&(!previous||!state.drop||!previous.shortPlan.some(x=>x.eligible)))return;
   const input={...state.tables},opts={scopedProfile:null,dropShort:state.drop,thresholdMm:state.threshold,applyDrop:apply,buildInputXml:full};
   building=true;activeBuild=token;state.result=null;cleanupPorts();clearScene();say('Building current source revision…');showResults();
   try{await frame();await frame();if(token!==revision||disposed)return;
     opts.scopedProfile=createScopedProfile('xml-builder',state.radiusDefault==='1.5'?{}:{bendRadiusD:state.radiusDefault});
     const r=await workerBuild(token,input,opts);if(token!==revision||disposed)return;
     r.dropDecision=apply?'APPLY_EXPLICIT':keep?'KEEP_ALL':null;r.sourceTables=input;r.revision=token;if(state.sketchHistory.length)r.sequentialSketchEdits=state.sketchHistory.map(p=>({command:p.command,changes:p.changes,authority:'DRAFT_ONLY'}));state.result=r;q('inspector').textContent='Select a node or member.';
     say(`Build complete: ${r.summary.nodes} source stations, ${r.canvasModel.native.elements.length} members. Review before export.`);
   }catch(e){if(token===revision)say(e.message,'hold');}finally{if(activeBuild===token){activeBuild=null;building=false;renderEditor();showResults();renderNodeList();}}
   if(state.result&&visible){if(state.drop&&state.result.shortPlan.some(x=>x.eligible)&&!state.result.dropDecision)await selectPane('review');else if(state.pane==='input')await selectPane('canvas');else await refreshPane();if(restoreSketchSelection&&state.pane==='sketch'){const a=restoreSketchSelection;restoreSketchSelection=null;inspect(a.node,a.branch);canvas?.focus('A',a.node);}}
 }
 function renderNodeList(){
   const r=state.result,filter=q('find').value.trim().toLowerCase(),rows=r?.canvasModel.rows||[],filtered=rows.filter(x=>[x.node,x.branch,x.nodeName,x.componentType].some(v=>String(v??'').toLowerCase().includes(filter)));
   nodePage=Math.max(0,Math.min(nodePage,Math.ceil(filtered.length/100)-1));const from=nodePage*100;
   q('count').textContent=r?`${r.canvasModel.native.nodes.length} unique nodes · ${r.canvasModel.native.elements.length} members · ${r.summary.restraints} restraint slots`:'No current model';
   q('nodes').innerHTML=filtered.slice(from,from+100).map(x=>`<button class="xb-node" data-xb-node="${esc(x.node)}" data-xb-branch="${esc(x.branch)}" aria-pressed="${selected===x.node}">${esc(x.node)} · ${esc(x.componentType)} ${esc(x.nodeName||'')}<br><small>${esc(x.branch)}</small></button>`).join('');
   q('page-count').textContent=`${filtered.length?from+1:0}–${Math.min(from+100,filtered.length)} / ${filtered.length}`;q('prev').disabled=!nodePage;q('next').disabled=from+100>=filtered.length;
 }
 function inspect(id,branch){
   if(sketchPreview)discardSketchPreview();
   const rows=state.result?.canvasModel.rows.filter(x=>x.node===id)||[];if(!rows.length)return;selected=id;const all=state.result.canvasModel.rows,at=all.findIndex(x=>x.node===id&&(!branch||x.branch===branch));if(q('find').value&&!(q('find').value.toLowerCase().includes(id.toLowerCase())))q('find').value='';nodePage=Math.max(0,Math.floor(Math.max(at,0)/100));const row=rows.find(x=>x.branch===branch)||rows[0];viewSelectionRow=row;
   q('choices').innerHTML=rows.length>1?rows.map(x=>`<button data-xb-node="${esc(x.node)}" data-xb-branch="${esc(x.branch)}">${esc(x.branch)}</button>`).join(''):'';
   const data={Node:row.node,Branch:row.branch,'Source XYZ (mm)':row.sourceXYZ.join(', '),'CAESAR XYZ (mm)':row.caesarXYZ.join(', '),Type:row.componentType,Name:row.nodeName,'OD / WT (mm)':row.od+' / '+row.wall,'Bend radius (mm)':row.bendRadius,Weight:row.weight,Reference:row.componentRef,DTXR:row.dtxr,Restraints:row.restraints.map(x=>x.type+' · '+x.direction+' · gap '+x.gap+' · μ '+x.friction+' · k '+x.stiffness).join('\n')};
   q('inspector').innerHTML='<dl class="xb-inspect">'+Object.entries(data).map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v||'—')+'</dd>').join('')+'</dl>';q('edit-row').disabled=false;
   if(canvas){canvas.selected=[{side:'A',kind:'node',id,node:id}];canvas.draw();}renderNodeList();if(state.pane==='sketch')renderSketchForm();
 }
 function inspectMember(el){if(sketchPreview)discardSketchPreview();const e=state.result?.canvasModel.native.elements.find(x=>x.index===el.index);if(!e)return;if(state.pane==='sketch'){inspect(e.to,e.lineName);return;}selected=null;viewSelectionRow=null;q('choices').replaceChildren();q('edit-row').disabled=true;q('inspector').innerHTML='<dl class="xb-inspect">'+Object.entries({Member:e.from+' → '+e.to,Branch:e.lineName,Type:e.componentType,'Length mm':e.lengthMm,'OD / WT mm':e.od+' / '+e.wall}).map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>';if(canvas){canvas.selected=[{side:'A',kind:'element',id:String(e.index)}];canvas.draw();}if(state.pane==='sketch')renderSketchForm();}
 async function ensureCanvas(){
   if(canvas)return canvas;const {ModelCanvas}=await import('../../ui/model-canvas.mjs');if(canvas)return canvas;
   canvas=new ModelCanvas(q('canvas'),{onPick:p=>{const ids=[...new Set((p.candidates||[]).map(x=>String(x.node)))];if(ids.length===1)inspect(ids[0]);else if(ids.length>1){q('choices').innerHTML=ids.map(id=>`<button data-xb-node="${esc(id)}">${esc(id)}</button>`).join('');q('inspector').textContent='Multiple projected nodes; choose the exact one.';}else if(p.element)inspectMember(p.element);}});
   const cv=q('canvas');let down=null,moved=false;
   cv.addEventListener('pointerdown',e=>{down=e.button===0?{x:e.clientX,y:e.clientY}:null;moved=false;});cv.addEventListener('pointermove',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>4)moved=true;});cv.addEventListener('pointercancel',()=>{down=null;moved=true;});cv.addEventListener('click',e=>{if(down&&!moved&&e.button===0){const b=cv.getBoundingClientRect();canvas.pick([e.clientX-b.left,e.clientY-b.top]);}down=null;});
   return canvas;
 }
 function modelOptions(){return {projection:q('projection').value,labels:q('labels').checked,showSupports:q('supports').checked,showComponents:q('components').checked,showGrid:q('grid').checked,interactionMode:mode,selected:canvas?.selected||[]};}
 async function refreshPane(){
   if(!visible||disposed)return;
   if(state.pane==='canvas'||state.pane==='sketch'){const m=await ensureCanvas();if(!visible||!['canvas','sketch'].includes(state.pane)){m.observer?.disconnect();return;}m.observer?.observe(q('canvas'));const r=state.result;if(sceneResult!==r){m.set(r?[{side:'A',native:r.canvasModel.native}]:[],modelOptions());sceneResult=r;}else m.draw();renderNodeList();if(state.pane==='sketch')renderSketchForm();}
   else if(state.pane==='ports'&&state.result&&portResult!==state.result){const r=state.result;if(r.summary.nodes>2000&&largePortApproved!==r){host.innerHTML='<p>Large 5B table evidence can be slow. The main topology canvas and source receipt remain available.</p><button data-xb-full-ports>Load full legacy 5B evidence</button>';q('full-ports').onclick=()=>{largePortApproved=r;refreshPane()};return;}if(!portModule)portModule=await import('./vendor/tabs/model-converters/xml-cii-topology-5b-panel.js');if(!visible||state.pane!=='ports'||r!==state.result)return;
      const source=r.uxmlHold.length?r.xmlText:r.psiXmlText;const anchor=r.canvasModel.rows[0]?.node;portModule.renderBuilderTopology(host,source,anchor);portResult=r;}
 }
 function pause(){canvas?.observer?.disconnect();if(portResult){cleanupPorts();}}
 async function selectPane(k){if(sketchPreview)discardSketchPreview();pause();state.pane=k;q('canvas-title').textContent=k==='sketch'?'Sequential Sketcher':'Topology canvas';q('sketch-tools').hidden=k!=='sketch';root.querySelectorAll('[data-xb-page]').forEach(e=>e.hidden=e.dataset.xbPage!==(k==='sketch'?'canvas':k));root.querySelectorAll('[data-xb-pane]').forEach(e=>{e.setAttribute('aria-selected',String(e.dataset.xbPane===k));e.tabIndex=e.dataset.xbPane===k?0:-1;});await frame();await refreshPane();}
 const tabButtons=[...root.querySelectorAll('[data-xb-pane]')];tabButtons.forEach((b,i)=>{b.onclick=()=>selectPane(b.dataset.xbPane);b.onkeydown=e=>{const j=e.key==='Home'?0:e.key==='End'?tabButtons.length-1:e.key==='ArrowRight'?(i+1)%tabButtons.length:e.key==='ArrowLeft'?(i+tabButtons.length-1)%tabButtons.length:-1;if(j>=0){e.preventDefault();tabButtons[j].focus();tabButtons[j].click();}};});
 q('rich').onclick=()=>{loadSample(RICH_SAMPLE,'rich');selectPane('input');};q('fitting').onclick=()=>{loadSample(FITTING_REVIEW_SAMPLE,'fitting');selectPane('input');};
 q('build').onclick=()=>run();q('cancel').onclick=()=>{restoreSketchSelection=null;revision++;stopBuild();activeBuild=null;activeHandoff=null;exporting=false;building=false;state.result=null;clearScene();showResults();say('Build cancelled. Source draft retained.');};
 q('source').onclick=()=>download('xml-builder-source-tables.json',JSON.stringify({schema:'CiiWorkbench.XmlBuilderDraft.v1',tables:state.tables,radiusDefault:state.radiusDefault,drop:state.drop,threshold:state.threshold,authority:'DRAFT_ONLY'},null,2),'application/json');
 q('load-draft').onchange=async()=>{try{const f=q('load-draft').files[0];if(!f||f.size>40_000_000)throw Error('Draft missing or too large');const token=revision,d=JSON.parse(await f.text());if(token!==revision||q('load-draft').files[0]!==f)throw Error('Draft load superseded');if(d.schema!=='CiiWorkbench.XmlBuilderDraft.v1'||Object.keys(TABLES).some(k=>typeof d.tables?.[k]!=='string'||d.tables[k].length>5_000_000))throw Error('Invalid XML Builder draft');state.tables={...d.tables};state.radiusDefault=String(d.radiusDefault??1.5);state.drop=d.drop===true;state.threshold=String(d.threshold??6);invalidate();renderTabs();renderEditor();await selectPane('input');say('Draft restored; fresh Build required.');}catch(e){say(e.message,'hold')}finally{q('load-draft').value='';}};
 function discardSketchPreview(){
   if(!sketchPreview)return;sketchPreview=null;q('sketch-preview').replaceChildren();
   if(canvas&&state.result)canvas.set([{side:'A',native:state.result.canvasModel.native}],modelOptions());
   showResults();
 }
 function renderSketchForm(){
   const host=q('sketch-form'),row=viewSelectionRow,r=state.result;
   q('sketch-undo').disabled=building||!sequentialUndoIsCurrent(state.tables,state.sketchHistory.at(-1));
   q('sketch-prev').disabled=q('sketch-next').disabled=!row||building;
   if(!r||!row||building){host.textContent='Build the draft and choose a source station.';return;}
   if(r.applied?.length){host.textContent='Undo reviewed short-element removal before editing original source stations.';return;}
   const groups=stationSourceRows(state.tables,row.branch,row.node);
   const route=r.canvasModel.rows.filter(x=>x.branch===row.branch),at=route.findIndex(x=>x.node===row.node);
   q('sketch-prev').disabled=at===0;q('sketch-next').disabled=at===route.length-1;
   host.innerHTML='<p><b>'+esc(row.branch)+' · '+esc(row.node)+'</b> · station '+(at+1)+' / '+route.length+'</p><label>Source definition <select data-xb-sketch-table>'+groups.map(g=>'<option value="'+g.table+'" '+(g.table==='coordinateRows'?'selected':'')+'>'+esc(g.label)+'</option>').join('')+'</select></label><div data-xb-sketch-fields></div>';
   function fields(){
     if(sketchPreview)discardSketchPreview();const g=groups.find(x=>x.table===q('sketch-table').value),area=q('sketch-fields');
     const options=[...g.rows.map((_,i)=>[String(i),'Edit occurrence '+(i+1)]),...(g.table==='coordinateRows'?[['insert',at===route.length-1?'Append station':'Insert after station']]:g.table==='restraintRows'||!g.rows.length?[['add','Add source row']]:[])];
     area.innerHTML='<label>Operation <select data-xb-sketch-operation>'+options.map(([v,l])=>'<option value="'+v+'">'+esc(l)+'</option>').join('')+'</select></label><div data-xb-sketch-values></div>';
     function values(){
       if(sketchPreview)discardSketchPreview();const op=q('sketch-operation').value,existing=g.rows[Number(op)]||{},area=q('sketch-values');
       area.innerHTML=(op==='insert'?'<label>New station ID <input data-xb-sketch-new></label>':'')+g.fields.map(f=>'<label>'+esc(f)+' <input data-xb-sketch-field="'+esc(f)+'" value="'+esc(existing[f]||'')+'"></label>').join('')+'<div class="xb-actions"><button data-xb-sketch-propose>Preview change</button>'+(!['insert','add'].includes(op)&&['restraintRows','dtxrRows'].includes(g.table)?'<button data-xb-sketch-remove>Preview remove row</button>':'')+'</div>';
       area.querySelectorAll('input').forEach(e=>e.oninput=()=>discardSketchPreview());
       function propose(remove=false){try{
         const command={branch:row.branch,node:row.node,table:g.table,action:remove?'remove':op==='insert'?'insert':op==='add'?'add':'update',occurrence:Number(op)||0,newNode:q('sketch-new')?.value,values:Object.fromEntries([...area.querySelectorAll('[data-xb-sketch-field]')].map(e=>[e.dataset.xbSketchField,e.value]))};
         const p=previewSequentialEdit(state.tables,command);sketchPreview=p;showResults();
         const after=buildBuilderCanvasModel(createBuilderModel(p.after));
         if(canvas)canvas.set([{side:'A',native:r.canvasModel.native},{side:'B',native:after.native}],modelOptions());
         q('sketch-preview').innerHTML='<h4>Preview · before (A) / proposed (B)</h4><p class="xb-caption">Only the selected source table changes; original table text is retained for exact undo in this session (up to 20 edits). All existing export holds are re-evaluated after applying.</p><pre class="xb-list">'+esc(JSON.stringify(p.changes,null,2))+'</pre><div class="xb-actions"><button data-xb-sketch-apply>Apply to draft & rebuild</button><button data-xb-sketch-cancel>Cancel preview</button></div>';
         q('sketch-cancel').onclick=()=>discardSketchPreview();
         q('sketch-apply').onclick=()=>{if(building||p!==sketchPreview||!sequentialEditIsCurrent(state.tables,p))return;state.sketchHistory.push(p);if(state.sketchHistory.length>20)state.sketchHistory.shift();state.tables={...p.after};restoreSketchSelection={branch:row.branch,node:command.action==='insert'?command.newNode.trim():row.node};invalidate('Sketch change applied to draft; rebuilding current source.',true);renderTabs();renderEditor();run();};
       }catch(e){discardSketchPreview();say(e.message,'hold');}}
       q('sketch-propose').onclick=()=>propose();if(q('sketch-remove'))q('sketch-remove').onclick=()=>propose(true);
     }
     q('sketch-operation').onchange=values;values();
   }
   q('sketch-table').onchange=fields;fields();
 }
 function stepSketch(delta){const r=viewSelectionRow;if(!r)return;const route=state.result?.canvasModel.rows.filter(x=>x.branch===r.branch)||[],x=route[route.findIndex(x=>x.node===r.node)+delta];if(x){inspect(x.node,x.branch);canvas?.focus('A',x.node);}}
 q('sketch-prev').onclick=()=>stepSketch(-1);q('sketch-next').onclick=()=>stepSketch(1);
 q('sketch-undo').onclick=()=>{const p=state.sketchHistory.at(-1);if(building||!sequentialUndoIsCurrent(state.tables,p))return;state.sketchHistory.pop();state.tables={...p.before};restoreSketchSelection={branch:p.command.branch,node:p.command.node};invalidate('Sketch edit undone exactly; rebuilding source.',true);renderTabs();renderEditor();run();};
 q('sketch-open').onclick=()=>selectPane('sketch');
 q('review-open').onclick=()=>selectPane('review');q('find').oninput=()=>{nodePage=0;renderNodeList()};q('prev').onclick=()=>{nodePage--;renderNodeList()};q('next').onclick=()=>{nodePage++;renderNodeList()};
 for(const el of [q('nodes'),q('choices')])el.onclick=e=>{const b=e.target.closest('[data-xb-node]');if(b)inspect(b.dataset.xbNode,b.dataset.xbBranch)};
 q('edit-row').onclick=()=>{if(!viewSelectionRow)return;const row=viewSelectionRow;state.active='coordinateRows';renderTabs();renderEditor();selectPane('input').catch(e=>say(e.message,'hold'));const field=q('table'),lines=field.value.split(/\r?\n/);const i=coordinateSourceLine(field.value,row.branch,row.node);if(i!==null){const offset=lines.slice(0,i).reduce((n,line)=>n+line.length+1,0);field.focus();field.setSelectionRange(offset,offset+lines[i].length);}};
 q('canvas').onkeydown=e=>{const rows=state.result?.canvasModel.native.nodes||[];if(!rows.length)return;const i=rows.findIndex(x=>x.id===selected);const j=e.key==='Home'?0:e.key==='End'?rows.length-1:e.key==='PageUp'?Math.max(0,i-1):e.key==='PageDown'?Math.min(rows.length-1,i+1):-1;if(e.key==='Escape'){discardSketchPreview();selected=null;viewSelectionRow=null;canvas.selected=[];canvas.draw();q('inspector').textContent='Select a node or member.';q('edit-row').disabled=true;renderNodeList();if(state.pane==='sketch')renderSketchForm();}else if(j>=0){e.preventDefault();inspect(rows[j].id);}};
 q('fit').onclick=()=>canvas?.fit();q('focus-node').onclick=()=>canvas?.focusSelection();q('zoom-in').onclick=()=>canvas?.zoomBy(1.2);q('zoom-out').onclick=()=>canvas?.zoomBy(1/1.2);
 for(const k of ['pan','orbit'])q(k).onclick=()=>{mode=k;q('pan').setAttribute('aria-pressed',String(k==='pan'));q('orbit').setAttribute('aria-pressed',String(k==='orbit'));if(canvas)canvas.interactionMode=k;};
 q('projection').onchange=()=>{if(canvas&&state.result)canvas.set([{side:'A',native:state.result.canvasModel.native}],modelOptions());};
 for(const [k,field] of [['labels','label'],['supports','showSupports'],['components','showComponents'],['grid','showGrid']])q(k).onchange=()=>{if(canvas){canvas[field]=q(k).checked;canvas.draw();}};
 for(const [k,prop] of [['left','--xb-left'],['right','--xb-right']]){try{const value=Number(localStorage.getItem('xml-builder-'+k));if(value>=Number(q(k).min)&&value<=Number(q(k).max))q(k).value=value;}catch{}shell.style.setProperty(prop,q(k).value+'px');q(k).oninput=()=>{shell.style.setProperty(prop,q(k).value+'px');try{localStorage.setItem('xml-builder-'+k,q(k).value)}catch{}canvas?.draw();};}
 q('focus').onclick=()=>{shell.dataset.focus=String(shell.dataset.focus!=='true');q('focus').setAttribute('aria-pressed',shell.dataset.focus);canvas?.draw()};
 function resultReady(kind){const r=state.result;if(!r||building||sketchPreview)throw Error('Apply or cancel sketch preview, then build again before export');if(!['receipt','xml'].includes(kind)&&state.drop&&r.shortPlan.some(x=>x.eligible)&&!r.dropDecision)throw Error('Review short-element candidates first');return r;}
 root.querySelectorAll('[data-xb-dl]').forEach(b=>b.onclick=()=>{try{const k=b.dataset.xbDl,r=resultReady(k);if(k==='xml')download('xml-builder-generated.xml',r.xmlText,'application/xml');if(k==='psi'&&!r.uxmlHold.length)download('xml-builder-psi.xml',r.psiXmlText,'application/xml');if(k==='inputxml'&&r.inputXmlText)download('xml-builder-inputxml.xml',r.inputXmlText,'application/xml');if(k==='receipt')download('xml-builder-review.json',JSON.stringify(r,null,2),'application/json');}catch(e){say(e.message,'hold')}});
 async function handoff(exportUxml){let ticket;try{const r=resultReady('psi');if(r.uxmlHold.length||typeof onUseXml!=='function')throw Error('PSI/UXML admission held');ticket=Symbol();activeHandoff=ticket;building=true;exporting=true;showResults();say(exportUxml?'Converting exact reviewed source revision…':'Staging reviewed XML…');await onUseXml(r.psiXmlText,'xml-builder-psi.xml',{exportUxml,xmlBuilderReview:true,analysisRelease:'BLOCKED',reviewMetadata:{profileKey:profileKey(r.scopedProfile),sourceModelRevision:r.source,sourceRevision:r.revision,revision:r.revision},isCurrent:()=>!disposed&&r===state.result&&revision===r.revision});if(r===state.result)say(exportUxml?'UXML review copy exported. Engineering release not qualified.':'Reviewed PSI staged in Converters.');}catch(e){if(!disposed&&activeHandoff===ticket)say(e.message,'hold')}finally{if(activeHandoff===ticket){activeHandoff=null;building=false;exporting=false;if(!disposed)showResults()}}}
 q('use').onclick=()=>handoff(false);q('uxml').onclick=()=>handoff(true);
 syncSample();renderTabs();renderEditor();showResults();renderNodeList();selectPane(state.pane);
 return {setVisible(v){visible=v;if(!v)pause();else refreshPane().catch(e=>say(e.message,'hold'));},dispose(){disposed=true;stopBuild();pause();root.innerHTML='';}};
}
