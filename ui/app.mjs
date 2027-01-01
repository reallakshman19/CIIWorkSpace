import {TransferPreviewView} from './transfer-preview-view.mjs';
import {batchEligible} from '../core/batch-topology-preview.mjs';
import {diagnosticCompare} from '../core/diagnostic-compare.mjs';
import {adaptReview} from '../core/review-adapters.mjs';
import {renderReviewPanel} from './review-panel.mjs';
import {nativeBendProposals} from '../core/scoped-review-profile.mjs';
import {loopbackRuntime,requireLoopbackRuntime} from '../core/runtime-mode.mjs';
import {PORTS,convertedArtifact,toDownloadBlob,artifactPayload,artifactName,handoffReceipt} from '../core/port-host.mjs';
import {workbenchBasis} from '../core/workbench-basis.mjs';
import {mappingCsv,intervalCsv,differenceCsv} from '../core/csv-export.mjs';
import {WorkbenchSession,DEFAULT_OPTIONS} from '../core/session.mjs';
import {inspectNativeProfile} from '../core/native-profile.mjs';
import {ModelCanvas} from './model-canvas.mjs';
import {MappingConnector} from './mapping-connector.mjs';
import {candidateLinks,reviewedCandidates,selectUniqueReviewed,pairKey,mappingSvg} from './mapping-review.mjs';
import {conflictingReview,rejectMapping,editMapping,restoreExclusions,mappingLedger} from './mapping-decisions.mjs';
import {repairBasis} from '../vendor/topofix/modules/repair-basis.mjs';
import {
 esc as escHtml,
 badge,
 fmtNum,
 humanGateLabel,
 rawJsonDisclosure,
 renderPrepareOverview,
 renderValidationSettings,
 renderSelectedEntity,
 renderFindingDetails,
 renderObjectTable,
 renderMappingEvidenceSummary,
 renderRegistrationTable,
 renderRelocatedTable,
 renderTargetCoverageTable,
 renderUnresolvedTable,
 renderSemanticChangesTable,
 renderUnassessedTable,
 renderMethodCReceipt,
 renderMethodCCandidatesTable,
 renderRevisionHistoryTable,
 renderTable,
 renderComponentsTable,
 renderMethodCSettingsTable,
 renderPickCandidatesTable,
 renderTransferLockedView,
 renderInfoBasisView,
} from './inspector-tables.mjs';

const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json=v=>esc(JSON.stringify(v,null,2));
const session=new WorkbenchSession();
const transferView=new TransferPreviewView();

let tab='prepare',step=0,side='A',method='A',issueId=null,selection=null;
let projection='ISO',labels=false,showSupports=true,showComponents=true,showNodes=true,showGrid=true,showLegend=true,interactionMode='pan';
let modelCanvas=null,canvasA=null,canvasB=null,worker=null,busy=false,request=0,job=null;
let mappingConnector=null,mapMode=false,selectedLink=null,excludedLinks=new Set(),floatingReview=false;
let pending={A:null,B:null},pairs=[],anchors=[],decisions={},preview=null,closure=null,filter='';
let basisSearch='',basisArea='ALL',basisStatusFilter='ALL';
let compareOptions={tolerance:1,offset:[0,0,0]};
let cOptions={orientationMode:'MANUAL_PREVIEW',tolerance:{x:100,y:100,z:100},registrationTolerance:1,euler:[0,0,0],twist:0};

const viewCache=new Map();
function mountCanvas(id,models,opts={}){
 const el=$(id);
 if(!el)return null;
 const key=id+'|'+models.map(m=>m.side+':'+(session.side(m.side).current?.sha??'x')+':'+(m.component??'all')+':'+(m.nodeIds?.join(',')??'all')+':'+(m.elementIds?.join(',')??'all')+':'+JSON.stringify(m.transform??null)).join('|');
 const c=new ModelCanvas(el,{onPick:opts.onPick});
 el.dataset.viewKey=key;
 c.set(models,{
  projection,
  labels,
  showSupports,
  showComponents,
  showNodes,
  showGrid,
  showLegend,
  interactionMode,
  selected:opts.selected??[],
  highlighted:opts.highlighted??{nodes:[],elements:[]}
 });
 const saved=viewCache.get(key);
 if(saved&&saved.projection===projection)c.restoreState(saved);
 return c;
}

const status=(s,cls='',title='')=>{$('status').textContent=s;$('status').className=cls;$('status').title=title};
const btn=(id,text,disabled=false,cls='')=>'<button id="'+id+'" '+(disabled?'disabled':'')+' class="'+cls+'">'+esc(text)+'</button>';
const connect=(id,fn)=>{if($(id))$(id).onclick=()=>guard(fn)};
const guard=async fn=>{try{if(busy)throw Error('Wait for the active operation or cancel it');await fn()}catch(e){status(e.message??String(e),'error')}};
const doc=()=>session.side(side),report=()=>doc().validation?.report,native=d=>d.validation?.report?.native??(d.current?inspectNativeProfile(d.current.text):null),short=s=>s?.slice(0,12)??'—';

function modal(html){$('dialogBody').querySelectorAll('canvas').forEach(c=>c._workbenchCanvas?.observer?.disconnect());$('dialogBody').innerHTML=html;if(!$('dialog').open)$('dialog').showModal()}
function closeModal(){if($('dialog').open)$('dialog').close()}
$('dialog').addEventListener('close',()=>$('dialogBody').querySelectorAll('canvas').forEach(c=>c._workbenchCanvas?.observer?.disconnect()));

function download(name,data,type='application/json'){
 const blob=toDownloadBlob(data,type);
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}

function invoke(kind,args){
 if(busy)throw Error('Another operation is running');
 if(!worker)worker=new Worker(new URL('../workers/workbench-worker.js',import.meta.url),{type:'module'});
 busy=true;$('cancel').disabled=false;status(kind+' running…');
 const id=++request;
 return new Promise((resolve,reject)=>{
  job={reject};
  worker.onmessage=({data})=>{if(data.request!==id)return;busy=false;job=null;$('cancel').disabled=true;if(data.error)reject(Error(data.error));else resolve(data.receipt)};
  worker.onerror=e=>{busy=false;job=null;$('cancel').disabled=true;worker.terminate();worker=null;reject(Error(e.message||'Worker error'))};
  worker.postMessage({request:id,kind,...args});
 });
}
$('cancel').onclick=()=>{if(worker)worker.terminate();worker=null;busy=false;job?.reject(Error('Operation cancelled; original and working revision unchanged'));job=null;$('cancel').disabled=true;status('Cancelled')};
function invalidateMappingWorker(method='ALL'){if(worker)worker.postMessage({kind:'invalidate_mapping',method,request:0})}
function invalidate(){invalidateMappingWorker();session.invalidateMethods();pending={A:null,B:null};pairs=[];anchors=[];selectedLink=null;excludedLinks.clear();decisions={};preview=null;closure=null;mapMode=false}

async function validate(d=doc()){
 const ticket=await d.ticket(),r=await invoke('validate',{text:d.current.text,options:d.options});
 r.bendProposals=nativeBendProposals(r.native,d.reviewProfile);
 await d.acceptValidation(ticket,r);
 const gate=humanGateLabel(r.topologyGate).label;
 status('Validation complete · '+gate+(d.validation.report.revisionReviewHold?' · provisional mass HOLD':''),d.validation.report.engineeringHold?'hold':'good',r.topologyGate);
 render();
}

function registry(){
 $('registry').innerHTML=['A','B'].map(s=>{
  const d=session.side(s),r=d.validation?.report;
  return '<div class="file '+s.toLowerCase()+'"><span class="letter">'+s+'</span><div class="meta"><strong>'+esc(d.name||'No file loaded')+'</strong><small>'+esc(d.current?'Rev '+d.cursor+' · '+short(d.current.sha)+' · '+(r?.native?.profile??'unvalidated'):'Original remains immutable')+'</small><br><small class="'+(d.promoted?'good':'hold')+'">'+esc(d.promoted?.authority??(r?'Not promoted':'Awaiting import'))+'</small></div><input type="file" id="file'+s+'" accept=".cii,.CII,.txt" aria-label="Import '+s+'"></div>';
 }).join('');
 for(const s of ['A','B'])$('file'+s).onchange=e=>guard(async()=>{
  if(busy)throw Error('Cancel the running operation first');
  const f=e.target.files[0];if(!f)return;
  await session.side(s).load(f.name,new Uint8Array(await f.arrayBuffer()));
  invalidate();side=s;step=0;selection=null;issueId=null;filter='';tab='prepare';render();await validate(session.side(s));
 });
}

// Keep each native utility mounted once and isolated from Prepare A/B transaction state.
const portInstances=new Map();
async function showPort(key){
 const root=$('portWorkspace');
 for(const x of root.children){x.hidden=x.dataset.port!==key;portInstances.get(x.dataset.port)?.lifecycle?.setVisible?.(!x.hidden);}
 let slot=portInstances.get(key);
 if(slot){await slot.ready;return slot;}
 const port=PORTS[key];if(!port)throw Error('Unknown native utility');
 root.querySelector('[data-port="'+key+'"]')?.remove();
 const panel=document.createElement('section');panel.className='native-port';panel.dataset.port=key;
 panel.setAttribute('aria-label',port.label);panel.innerHTML='<p class="muted">Loading native '+esc(port.label)+'…</p>';
 root.append(panel);
 slot={panel,ready:null,module:null};portInstances.set(key,slot);
 slot.ready=(async()=>{
  try{
   const module=await port.load();if(typeof module.mount!=='function')throw Error('Native module entry point missing');
   slot.module=module;panel.innerHTML='';
   slot.lifecycle=await module.mount(panel,{download,status,onUseXml:(data,name,options)=>usePortArtifact('xml',data,name,options,key),onUseCii:(data,name,options)=>usePortArtifact('cii',data,name,options,key),onUseUxml:(data,name,options)=>usePortArtifact('uxml',data,name,options,key)});
   slot.lifecycle?.setVisible?.(tab===key);
   return slot;
  }catch(e){panel.innerHTML='<h2>'+esc(port.label)+'</h2><p class="callout">Could not mount this native module: '+esc(e.message??String(e))+'</p>';portInstances.delete(key);throw e;}
 })();
 return slot.ready;
}
async function usePortArtifact(kind,data,filename,options={},sourceScope='converters'){
 if(busy)throw Error('Finish or cancel the active Prepare/Compare operation first');
 const payload=artifactPayload(data),name=artifactName({filename},'review.'+kind);
 const {reviewMetadata,isCurrent,...conversionOptions}=options;const assertCurrent=()=>{if(typeof isCurrent==='function'&&!isCurrent())throw Error('Source handoff was superseded; no artifact delivered.');};assertCurrent();const receipt=await handoffReceipt(sourceScope,kind,name,payload,reviewMetadata??{});assertCurrent();
 // Explicit direct UXML export; other requests stage the input only, never overwrite A/B.
 if(options?.exportUxml===true){
  if(kind==='uxml'){download(name,payload,'application/octet-stream');return {filename:name};}
  const converter=await PORTS.converters.load();
  const helper=kind==='xml'?converter.convertXmlToUxml:converter.convertCiiToUxml;
  if(typeof helper!=='function')throw Error('Native UXML export route unavailable');
  const output=await helper(payload,name,conversionOptions);assertCurrent();
  const a=convertedArtifact(output,name.replace(/\.[^.]+$/,'')+'.uxml');
  download(a.name,a.data,a.mime);
  status(a.reviewOnly?'UXML review artifact downloaded; engineering authority HOLD':'UXML downloaded',a.reviewOnly?'hold':'good');
  return {...output,handoffReceipt:receipt};
 }
 tab='converters';render();
 const slot=await showPort('converters');assertCurrent();
 if(typeof slot.module.setInput!=='function')throw Error('Converter staging entry point unavailable');
 await slot.module.setInput(payload,name,{...conversionOptions,kind,handoffReceipt:receipt,isCurrent});
 status('Staged '+name+' in Converters; Prepare A/B unchanged');
 return {filename:name,staged:true,handoffReceipt:receipt};
}
function render(){
 mappingConnector?.destroy();mappingConnector=null;
 document.querySelectorAll('#main canvas').forEach(x=>{
  const c=x._workbenchCanvas;
  if(c){
   if(x.dataset.viewKey)viewCache.set(x.dataset.viewKey,c.getState());
   c.observer?.disconnect();
  }
 });
 const isPort=Object.hasOwn(PORTS,tab);
 $('main').hidden=isPort; $('portWorkspace').hidden=!isPort; $('registry').hidden=isPort;
 if(!isPort){for(const slot of portInstances.values())slot.lifecycle?.setVisible?.(false);registry();}
 document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 if(isPort){showPort(tab).catch(e=>status(e.message??String(e),'error'));return;}
 if(tab==='prepare')prepare();
 else if(tab==='compare')compare();
 else if(tab==='info')info();
 else transferView.render($('main'),{session,native,invoke,status,download,rerender:render,guard,mountCanvas,wireCanvas,setConnector:c=>mappingConnector=c});
}

document.querySelectorAll('#nav button').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render()});

function canvasTools({canFocus=true}={}){
 const projs=[['ISO','True metric 3D isometric'],['XY','Front elevation (X-Y)'],['XZ','Plan view (X-Z)'],['YZ','Side elevation (Y-Z)']];
 return '<div class="cad-toolbar">'+
  '<select id="projection" hidden>'+projs.map(([p])=>'<option value="'+p+'" '+(p===projection?'selected':'')+'>'+p+'</option>').join('')+'</select>'+
  '<div class="seg-group" role="group" aria-label="View projection">'+projs.map(([p,tip])=>'<button type="button" class="seg-btn'+(p===projection?' active':'')+'" data-proj="'+p+'" title="'+tip+'">'+p+'</button>').join('')+'</div>'+
  '<div class="seg-group" role="group" aria-label="Interaction mode">'+
   '<button type="button" id="modePan" class="seg-btn'+(interactionMode==='pan'?' active':'')+'" title="Left-drag pan (Right/Shift-drag orbit)">Pan</button>'+
   '<button type="button" id="modeOrbit" class="seg-btn'+(interactionMode==='orbit'?' active':'')+'" title="Left-drag 3D orbit (Right-drag pan)">Orbit</button>'+
  '</div>'+
  '<span class="sep"></span>'+
  '<label class="tog-chip" title="Toggle GraphicMappingProtocol.v1 support & hanger symbols"><input type="checkbox" id="togSupports" '+(showSupports?'checked':'')+'> Supports</label>'+
  '<label class="tog-chip" title="Toggle schematic pipe silhouettes and source-classified fittings"><input type="checkbox" id="togComponents" '+(showComponents?'checked':'')+'> Components</label>'+
  '<label class="tog-chip" title="Toggle node markers"><input type="checkbox" id="togNodes" '+(showNodes?'checked':'')+'> Nodes</label>'+
  '<label class="tog-chip" title="Toggle metric grid"><input type="checkbox" id="togGrid" '+(showGrid?'checked':'')+'> Grid</label>'+
  '<label class="tog-chip" title="Toggle color legend"><input type="checkbox" id="togLegend" '+(showLegend?'checked':'')+'> Legend</label>'+
  '<label class="tog-chip" title="Toggle node/support labels"><input type="checkbox" id="labels" '+(labels?'checked':'')+'> Labels</label>'+
  '<span class="sep"></span>'+
  '<div class="seg-group" role="group" aria-label="Zoom and fit">'+
   '<button type="button" id="zoomOut" class="seg-btn" title="Zoom out">−</button>'+
   '<button type="button" id="zoomIn" class="seg-btn" title="Zoom in">+</button>'+
   '<button type="button" id="fit" class="seg-btn" title="Reset view & fit model (double-click canvas)">Fit</button>'+
   (canFocus?'<button type="button" id="focusSel" class="seg-btn" title="Zoom/center on selected node or issue">Focus</button>':'')+
  '</div>'+
  '<span class="cad-hint" title="Scroll wheel to zoom · Left-drag to pan · Right-drag or Shift-drag to 3D orbit · Double-click to fit">Scroll zoom · Right/Shift 3D orbit</span><span class="cad-hint" title="Graphic symbols and 10× gap spacing are visualization only; native geometry and properties are unchanged.">Schematic · gap graphics ×10</span>'+
 '</div>';
}

function wireCanvas(canvases,onViewChange=()=>{}){
 const list=canvases.filter(Boolean);
 const setProj=p=>{
  projection=p;
  if($('projection'))$('projection').value=p;
  document.querySelectorAll('.seg-btn[data-proj]').forEach(b=>b.classList.toggle('active',b.dataset.proj===p));
  list.forEach(x=>{x.camera=null;x.projection=p;x.fit()});
  onViewChange();
 };
 if($('projection'))$('projection').onchange=e=>setProj(e.target.value);
 document.querySelectorAll('.seg-btn[data-proj]').forEach(b=>{b.onclick=()=>setProj(b.dataset.proj)});

 const setMode=m=>{
  interactionMode=m;
  if($('modePan'))$('modePan').classList.toggle('active',m==='pan');
  if($('modeOrbit'))$('modeOrbit').classList.toggle('active',m==='orbit');
  list.forEach(x=>{x.interactionMode=m;x.canvas.style.cursor=m==='orbit'?'crosshair':'grab'});
 };
 if($('modePan'))$('modePan').onclick=()=>setMode('pan');
 if($('modeOrbit'))$('modeOrbit').onclick=()=>setMode('orbit');

 if($('labels'))$('labels').onchange=e=>{labels=e.target.checked;list.forEach(x=>{x.label=labels;x.draw()});onViewChange()};
 if($('togSupports'))$('togSupports').onchange=e=>{showSupports=e.target.checked;list.forEach(x=>{x.showSupports=showSupports;x.draw()})};
 if($('togComponents'))$('togComponents').onchange=e=>{showComponents=e.target.checked;list.forEach(x=>{x.showComponents=showComponents;x.draw()})};
 if($('togNodes'))$('togNodes').onchange=e=>{showNodes=e.target.checked;list.forEach(x=>{x.showNodes=showNodes;x.draw()})};
 if($('togGrid'))$('togGrid').onchange=e=>{showGrid=e.target.checked;list.forEach(x=>{x.showGrid=showGrid;x.draw()})};
 if($('togLegend'))$('togLegend').onchange=e=>{showLegend=e.target.checked;list.forEach(x=>{x.showLegend=showLegend;x.draw()})};

 connect('zoomIn',()=>list.forEach(x=>x.zoomBy(1.35)));
 connect('zoomOut',()=>list.forEach(x=>x.zoomBy(0.74)));
 connect('fit',()=>list.forEach(x=>x.fit()));
 connect('focusSel',()=>list.forEach(x=>x.focusSelection()));
}

function pick(x,cb){
 if(x.kind==='element'){cb({kind:'element',side:x.element.side,id:x.element.index});return}
 if(x.candidates.length===1){const q=x.candidates[0];cb({kind:'node',side:q.side,id:q.node});return}
 modal('<h2>Choose exact physical node</h2><p class="muted">Multiple projected nodes are within the hit radius. Select by exact ID and 3D coordinates.</p>'+renderPickCandidatesTable(x.candidates));
 x.candidates.forEach((q,i)=>connect('pick'+i,()=>{closeModal();cb({kind:'node',side:q.side,id:q.node})}));
}

const row=(k,v)=>'<tr><th>'+esc(k)+'</th><td>'+esc(v??'—')+'</td></tr>';

function wireInspectorInteractions(targetEl,onSelect){
 if(!targetEl)return;
 targetEl.querySelectorAll('[data-copy]').forEach(b=>{
  b.onclick=()=>{
   const v=b.dataset.copy??'';
   navigator.clipboard?.writeText(v).catch(()=>{});
   const prev=b.textContent;b.textContent='Copied';
   setTimeout(()=>{if(b.isConnected)b.textContent=prev},1200);
  };
 });
 if(onSelect){
  targetEl.querySelectorAll('[data-sel-node]').forEach(b=>{b.onclick=()=>onSelect({kind:'node',side,id:b.dataset.selNode})});
  targetEl.querySelectorAll('[data-sel-el]').forEach(b=>{b.onclick=()=>onSelect({kind:'element',side,id:Number(b.dataset.selEl)})});
 }
}

function issueRowHtml(q,i,active){
 const kind=q.kind??q.code??q.severity??'Finding';
 const sev=q.severity??'HOLD';
 const subParts=[];
 if(q.element!=null)subParts.push('El #'+q.element);
 if(q.nodes?.length)subParts.push('Nodes '+q.nodes.join('→'));
 else if(q.node!=null)subParts.push('Node '+q.node);
 if(typeof q.residualMm==='number')subParts.push('Δ '+fmtNum(q.residualMm,2)+' mm');
 const sub=subParts.length?subParts.join(' · '):(q.message??q.detail??q.id??'');
 return '<button class="issue '+(active?'active':'')+'" id="issue'+i+'" title="'+esc(kind+(sub?' · '+sub:''))+'"><div class="issue-top"><span class="issue-kind">'+esc(kind)+'</span>'+badge(sev,/HOLD/i.test(sev)?'hold':/WARN/i.test(sev)?'warn':'accent')+'</div>'+(sub?'<div class="issue-sub">'+esc(sub)+'</div>':'')+'</button>';
}

function prepare(){
 const d=doc(),v=report(),n=native(d),enabled=!!d.current,issues=[...(n?.problems??[]),...(v?.topo?.issues??[])];
 const list=issues.filter(q=>{const k=String(q.kind??q.code??'');return(step!==1||!(/TEE|SIF|FITTING/.test(k)))&&(step!==2||/REDUCER|TEE|SIF|FITTING/.test(k))&&(!filter||JSON.stringify(q).toLowerCase().includes(filter.toLowerCase()))});
 const selected=issues.find((q,i)=>String(q.id??(q.code+':'+i))===issueId);
 const hl=selected?{
  nodes:selected.nodes??(selected.node!=null?[selected.node]:[]),
  elements:selected.elements??(selected.element!=null?[selected.element]:[])
 }:{nodes:[],elements:[]};

 $('main').innerHTML='<div class="titleline"><h1>Prepare CII <span class="muted">/ '+side+'</span></h1><div class="row">'+btn('sideA','Source A',false,side==='A'?'active':'')+btn('sideB','Target B',false,side==='B'?'active':'')+'</div></div>'+
  '<div class="steps">'+['1 Import & Validate','2 Topology','3 Fittings / SIF','4 Closure add-on','5 Final Check'].map((k,i)=>btn('step'+i,k,false,i===step?'active':'')).join('')+'</div>'+
  '<div class="toolbar">'+btn('validate','Validate',!enabled,'primary')+btn('undo','Undo',!d.canUndo)+btn('redo','Redo',!d.canRedo)+btn('restore','Restore original',!d.canUndo)+btn('export','Export working CII',!enabled)+btn('exportOriginal','Export original',!enabled)+btn('receipt','Export evidence',!v)+btn('promote','Promote to Compare',!n?.geometryOk||!v,'primary')+(n?.profile==='V14'?btn('convert',loopbackRuntime()?'Optional V11 conversion':'Optional V11 conversion · local launcher',!v||!loopbackRuntime()):'')+'</div>'+
  '<div class="layout">'+
   '<section class="panel"><h2>'+(step===2?'Fitting findings':'Issue explorer')+'</h2><input id="filter" value="'+esc(filter)+'" placeholder="Search node / issue" style="width:100%"><p class="muted">'+list.length+' findings · showing up to 250</p><div class="scroll">'+list.slice(0,250).map((q,i)=>issueRowHtml(q,i,q===selected)).join('')+'</div></section>'+
   '<section class="panel canvasbox">'+canvasTools()+'<div class="canvas-stage"><canvas id="model"></canvas></div></section>'+
   '<section class="panel inspector"><h2>Review &amp; actions</h2>'+renderPrepareOverview({doc:d,native:n,report:v})+(v?.engineeringHold?'<p class="callout">Engineering HOLD. Review only; no claim of native acceptance.</p>':'')+inspector(step,selected,d,n,v)+'<div id="commonPrepareReview"></div></section>'+
  '</div>';

 for(let i=0;i<5;i++)connect('step'+i,()=>{step=i;issueId=null;filter='';render()});
 for(const s of ['A','B'])connect('side'+s,()=>{side=s;issueId=null;selection=null;filter='';render()});
 $('filter').onchange=e=>{filter=e.target.value;render()};
 list.slice(0,250).forEach((q,i)=>connect('issue'+i,()=>{
  issueId=String(q.id??(q.code+':'+issues.indexOf(q)));
  selection=q.node!=null||q.nodes?.length?{side,kind:'node',id:String(q.node??q.nodes[0])}:Number.isInteger(q.element??q.elements?.[0])?{side,kind:'element',id:q.element??q.elements[0]}:null;
  render();
  modelCanvas?.focusSelection();
 }));

 modelCanvas=mountCanvas('model',[{side,native:n}],{
  onPick:x=>pick(x,q=>{selection=q;render()}),
  selected:selection?[selection]:[],
  highlighted:hl
 });
 wireCanvas([modelCanvas]);
 if(v)renderReviewPanel($('commonPrepareReview'),adaptReview('prepare:'+side,v,{sha:d.current.sha,revision:d.cursor,profile:d.reviewProfile}),{onSelect:(ref,issue)=>{
   const raw=issue.raw;issueId=raw.id??null;selection={side,kind:ref.kind,id:ref.kind==='element'?Number(ref.id):ref.id};render();modelCanvas?.focusSelection();
 }});
 const gw=modelCanvas?.scenes.flatMap(s=>s.graphicWarnings??[])??[];
 if(gw.length) document.querySelector('.canvasbox .cad-toolbar')?.insertAdjacentHTML('afterend','<div class="graphic-review-note" title="'+esc(gw.map(w=>'El '+w.elementIndex+': '+w.reason).join(' | '))+'">'+gw.length+' schematic geometry warnings · raw source retained</div>');
 wireInspectorInteractions(document.querySelector('.inspector'),q=>{
  selection=q;
  render();
  if(q.kind==='node')modelCanvas?.focus(q.side,q.id);
  else modelCanvas?.focusSelection();
 });

 connect('validate',()=>validate());
 connect('undo',async()=>{d.undo();invalidate();render();await validate(d)});
 connect('redo',async()=>{d.redo();invalidate();render();await validate(d)});
 connect('restore',async()=>{d.restoreOriginal();invalidate();render();await validate(d)});
 connect('export',()=>download(d.name.replace(/\.cii$/i,'')+'_review_r'+d.cursor+'.CII',d.getExport(),'text/plain'));
 connect('exportOriginal',()=>download(d.name,d.original.text,'text/plain'));
 connect('receipt',()=>download('prepare-'+side+'.json',{session:d.summary(),validation:v}));
 connect('promote',()=>{modal('<h2>Promote this exact revision</h2><div class="table-wrap"><table class="eng-table eng-kv"><tbody>'+row('Side / File',side+' · '+(d.name||'—'))+row('Revision','Rev '+d.cursor)+row('Working SHA',d.current.sha)+row('Profile',n?.profile)+'</tbody></table></div><p class="callout">Unresolved checks remain diagnostic-only. Promotion is not native engineering approval.</p><label><input type="checkbox" id="ack"> I acknowledge the current review limitations</label><div class="row">'+btn('confirmPromote','Promote reviewed copy',false,'primary')+'</div>');connect('confirmPromote',async()=>{await d.promote({acknowledgeHold:$('ack').checked});closeModal();status('Revision promoted for read-only comparison');render()})});
 connect('convert',async()=>{requireLoopbackRuntime();const ticket=await d.ticket();const r=await fetch('/api/convert',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:d.current.text,sourceSha:ticket.sha,target:11})}).then(r=>r.json());if(r.error)throw Error(r.error);showPreview(d,ticket,r,'Explicit native V14 → V11 conversion')});

 connect('batchPreviewOpen',()=>openBatch(d,v));
 if(step===1&&selected)connect('protectedPreview',async()=>{if(!$('massPolicy').checked)throw Error('Explicit provisional weight allocation acknowledgement required');const t=await d.ticket(),r=await invoke('protected_rigid_preview',{text:d.current.text,sourceSha:t.sha,candidateId:selected.id,options:d.options,explicit:true,massPolicy:'PROVISIONAL_UNIFORM_LENGTH_ALLOCATION_REVIEW_ONLY'});showPreview(d,t,r,'Protected rigid split / pointer rebind — review only')});
 if(step===1&&selected)connect('topoPreview',async()=>{const t=await d.ticket(),r=await invoke('topology_preview',{text:d.current.text,sourceSha:t.sha,candidateId:selected.id,options:d.options,explicit:true});showPreview(d,t,r,'Reviewed topology proposal')});
 connect('deletePreview',async()=>{const actionId=$('deleteAction').value,t=await d.ticket(),p=await invoke('delete_preview',{text:d.current.text,options:d.options,actionId});if(!p.preview_sha256||!p.post_sha256)throw Error(p.reason??'Deletion gated');modal('<h2>Native deletion preview</h2>'+renderObjectTable(p,{title:'Proposed deletion evidence',open:true,rawLabel:'Raw deletion preview JSON'})+'<label><input id="deleteAck" type="checkbox"> Review and confirm this exact deletion</label><div class="row">'+btn('deleteApply','Apply reviewed deletion',false,'primary')+'</div>');connect('deleteApply',async()=>{if(!$('deleteAck').checked)throw Error('Explicit confirmation required');if(!await d.currentTicket(t))throw Error('Stale deletion preview');const r=await invoke('delete_apply',{text:d.current.text,options:d.options,actionId,previewSha:p.preview_sha256,explicit:true});if(!r.export_reviewed_copy)throw Error(r.reason??'Deletion refused');await d.commit(t,r,{confirmed:true,reason:'Reviewed native deletion'});invalidate();closeModal();render();await validate(d)})});
 connect('teePreview',()=>fitting(d,'tee',selected));
 connect('reducerPreview',()=>fitting(d,'reducer',selected));
 connect('closurePreview',async()=>{const t=await d.ticket();if(v?.topologyGate!=='TOPOFIX_CHECKS_PASS'){closure={status:'WARNING_TOPOFIX_FIRST',scan_ran:false,reason:'Closure scan remains separate and requires a complete TopoFix pass. Continue reviewing the existing findings; no geometry modified.',topologyGate:v?.topologyGate??'NOT_EVALUATED'};render();status(closure.status,'hold');return;}closure=await invoke('closure',{text:d.current.text,options:d.options,closureOptions:{tolerance_mm:Number($('closureTolerance').value)},explicit:true});if(!await d.currentTicket(t))throw Error('Stale closure');render();status(closure.status,'hold')});
 connect('saveReviewProfile',async()=>{const value=$('prepareRadiusDefault').value;d.setReviewProfile(value==='1.5'?{}:{bendRadiusD:value});invalidate();render();await validate(d);});
 connect('saveOptions',async()=>{const opts={...d.options};for(const k of ['probe_length_mm','carrier_perp_mm','frame_tolerance_mm','max_pair_checks']){const val=Number($('opt_'+k).value);if(!Number.isFinite(val)||val<=0)throw Error('Invalid option '+k);opts[k]=val}d.setOptions(opts);invalidate();render();await validate(d)});
}

function inspector(s,q,d,n,v){
 let out='';
 out+=renderSelectedEntity(selection,n);
 out+=renderFindingDetails(q);
 if(s===0){
  out+=renderValidationSettings(d.options,!!d.current);
  out+='<details open class="inspector-card"><summary>Prepare '+esc(d.side)+' · optional bend proposal profile</summary><label>Missing native bend review radius (D)<input type="number" id="prepareRadiusDefault" min=".001" max="1000" step="any" value="'+esc(d.reviewProfile.bendRadiusD)+'"></label>'+btn('saveReviewProfile','Apply profile',!d.current)+'<p class="muted">Source BEND record always wins. Proposal only; no native bend writer or drawing substitution.</p>'+(v?.bendProposals?.length?renderObjectTable(v.bendProposals,{title:'Missing bend radius review proposals',open:true,rawLabel:'Raw review proposals'}):'')+'</details>';
  out+=renderComponentsTable(n,{open:!selection&&!q});
  if(v?.legacyValidation)out+=renderObjectTable({validation:v.legacyValidation,adapter:v.internalAdapter},{title:'Frozen diff diagnostic',open:false,rawLabel:'Raw diff diagnostic JSON'});
 }
 if(s===1){out+=btn('batchPreviewOpen','Review batch repairs',!v?.topo?.issues?.some(batchEligible))+' '+btn('topoPreview','Preview selected repair',!q||!['SAME_CLASS_SPATIAL_ORDER_REVIEW','MIXED_CLASS_SPATIAL_ORDER_REVIEW','COMPONENT_SUPERPOSITION_OVERLAP_REVIEW','REDUCER_DIAMETER_OUTLIER_REVIEW'].includes(q.kind));out+='<p class="muted">Bounded component allocation is previewable. Exact physical coordinates and raw owner custody are checked.</p>';if(q?.kind==='COMPONENT_SUPERPOSITION_OVERLAP_REVIEW')out+='<details open class="inspector-card"><summary>Protected rigid split / provisional weight</summary><p class="callout">Only one retained interior station and exact original mass custody. Uniform length allocation and retained shortened weight are assumptions; actual mass/COG and native engineering approval remain HOLD.</p><label><input type="checkbox" id="massPolicy"> Review uniform-length weight allocation and retained shortened weight</label><div class="row">'+btn('protectedPreview','Preview protected rigid transaction')+'</div></details>'}
 if(s===1&&v?.topo?.eligible_actions?.length){out+='<details open class="inspector-card"><summary>Eligible native deletion transactions</summary><div class="table-wrap"><table class="eng-table eng-settings"><tbody><tr><th>Candidate action</th><td><select id="deleteAction">'+v.topo.eligible_actions.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.id)+'</option>').join('')+'</select></td></tr></tbody></table></div><div class="row">'+btn('deletePreview','Preview selected deletion')+'</div></details>'}
 if(s===2){out+=btn('teePreview','Review tee / SIF owner',!v?.topo)+ ' '+btn('reducerPreview','Review reducer',!v?.topo)+'<p class="muted">Choose native owner index, exact node, reviewed fitting type and authority. No default SIF or guessed geometry.</p>'}
 if(s===3){out+='<p class="muted">Independent add-on. Scan only after strict topology pass; no automatic closure writer.</p><div class="table-wrap"><table class="eng-table eng-settings"><thead><tr><th>Parameter</th><th>Value</th><th>Unit</th></tr></thead><tbody><tr><th><label for="closureTolerance">Gap tolerance</label></th><td><input id="closureTolerance" type="number" value="150" min="0.01" max="500"></td><td class="unit">mm</td></tr></tbody></table></div><div class="row">'+btn('closurePreview',v?.topologyGate==='TOPOFIX_CHECKS_PASS'?'Preview closure':'Review closure eligibility',!v)+'</div>'+(closure?renderObjectTable(closure,{title:'Closure preview',open:true,rawLabel:'Raw closure JSON'}):'')}
 if(s===4)out+='<p class="muted">Revalidate, inspect every HOLD, export reviewed CII and evidence; promote explicitly.</p>'+renderRevisionHistoryTable(d.summary());
 return out;
}

function openBatch(d,v){
 const candidates=(v?.topo?.issues??[]).filter(batchEligible);
 modal('<h2>Review compatible topology proposals</h2><p>Choose up to 10 exact current proposals. Each is independently rechecked after preceding candidates. Changed or unsupported findings are warnings and remain unchanged.</p><div class="scroll">'+candidates.slice(0,250).map(q=>'<label style="display:block"><input type="checkbox" data-batch-id="'+esc(q.id)+'"> '+esc(q.id+' · '+q.kind+' · '+(q.detail??q.reason??''))+'</label>').join('')+'</div><p>'+candidates.length+' bounded proposals · first 250 shown</p>'+btn('batchGenerate','Generate batch preview',false,'primary'));
 connect('batchGenerate',async()=>{const ids=[...document.querySelectorAll('[data-batch-id]:checked')].map(b=>b.dataset.batchId);if(!ids.length||ids.length>10)throw Error('Select 1–10 current proposals');const t=await d.ticket();const r=await invoke('batch_topology_preview',{text:d.current.text,sourceSha:t.sha,candidateIds:ids,options:d.options,explicit:true});if(!await d.currentTicket(t))throw Error('Stale batch receipt');if(!r.output_text){modal('<h2>No compatible batch changes</h2><p>Continue reviewing individual warnings or choose other candidates.</p>'+renderObjectTable(r,{title:'Batch diagnostic receipt',open:true})+btn('batchReceipt','Download receipt'));connect('batchReceipt',()=>download('topology-batch-warning.json',r));return;}showPreview(d,t,r,'Batch topology preview · '+r.applied.length+' compatible / '+r.skipped.length+' warnings');});
}
function showPreview(d,t,r,reason){
 if(!r.output_text)throw Error('No bounded postimage: '+r.status);
 preview={d,t,r,reason};
 const before=native(d),after=inspectNativeProfile(r.output_text);
 const ids=[...new Set((r.actions??[]).map(a=>a.element).filter(Number.isInteger))];
 const nids=[...new Set(ids.flatMap(i=>[before?.elements[i]?.from,before?.elements[i]?.to,after.elements[i]?.from,after.elements[i]?.to]).filter(Boolean))];
 modal('<h2>'+esc(reason)+'</h2><p class="callout">Preview only. Original CII remains unchanged. Check exact source and postimage evidence before applying to a new revision.</p><div class="table-wrap"><table class="eng-table eng-kv"><tbody>'+row('Source SHA',r.source_sha256)+row('Postimage SHA',r.post_sha256)+'</tbody></table></div>'+
  (ids.length?'<p class="muted">Changed members · amber dashed = before; blue solid = proposed. No physical coordinates moved.</p><div class="preview-box"><div class="cad-toolbar">'+
   '<div class="seg-group"><button type="button" class="seg-btn active" data-pproj="ISO">ISO</button><button type="button" class="seg-btn" data-pproj="XY">XY</button><button type="button" class="seg-btn" data-pproj="XZ">XZ</button><button type="button" class="seg-btn" data-pproj="YZ">YZ</button></div>'+
   '<label class="tog-chip"><input type="checkbox" id="pSup" checked> Supports</label>'+
   '<label class="tog-chip"><input type="checkbox" id="pLbl" checked> Labels</label>'+
   '<button type="button" id="pOrb" class="cad-btn">Orbit</button>'+
   '<button type="button" id="pFit" class="cad-btn">Fit</button>'+
  '</div><canvas id="previewCanvas"></canvas></div>':'')+
  (r.engineeringHold?'<p class="callout">Engineering warning in preview. This review persists in revision history and cannot become engineering approval.</p>':'')+
  renderObjectTable({...r,output_text:undefined},{title:'Review receipt',open:true,rawLabel:'Raw preview receipt JSON'})+
  '<label><input id="reviewed" type="checkbox"> I reviewed the proposed changes</label><div class="row">'+btn('apply','Apply to working revision',false,'primary')+'</div>');

 if($('previewCanvas')){
  const pc=new ModelCanvas($('previewCanvas'));$('previewCanvas')._workbenchCanvas=pc;
  pc.set([{side:'A',native:before,elementIds:ids,nodeIds:nids,color:'#ecad55',dashed:true},{side:'B',native:after,elementIds:ids,nodeIds:nids,color:'#3daed6'}],{projection,labels:true,showSupports:true,showComponents:true,showGrid:true,showLegend:true});
  document.querySelectorAll('.seg-btn[data-pproj]').forEach(b=>{b.onclick=()=>{document.querySelectorAll('.seg-btn[data-pproj]').forEach(x=>x.classList.toggle('active',x===b));pc.camera=null;pc.projection=b.dataset.pproj;pc.fit()}});
  if($('pSup'))$('pSup').onchange=e=>{pc.showSupports=e.target.checked;pc.draw()};
  if($('pLbl'))$('pLbl').onchange=e=>{pc.label=e.target.checked;pc.draw()};
  if($('pOrb'))$('pOrb').onclick=()=>{pc.interactionMode=pc.interactionMode==='orbit'?'pan':'orbit';$('pOrb').classList.toggle('active',pc.interactionMode==='orbit')};
  if($('pFit'))$('pFit').onclick=()=>pc.fit();
 }
 connect('apply',async()=>{await d.commit(t,r,{confirmed:$('reviewed').checked,reason});invalidate();closeModal();render();await validate(d)});
}

function fitting(d,kind,finding){
 const nn=native(d),isTee=kind==='tee',proposal=finding?.selected_review;
 const teeNode=String(finding?.node??finding?.nodes?.[0]??(selection?.kind==='node'?selection.id:''));
 const slot=report()?.topo?.node_references?.find(r=>r.family==='SIF&TEES'&&String(r.node)===teeNode);
 const owner=slot?report()?.topo?.owners?.find(o=>o.family==='SIF&TEES'&&o.pointer===slot.pointer):null;
 const e=isTee?(owner?.element_index??finding?.elements?.[0]??(selection?.kind==='element'?selection.id:'')):(proposal?.element??(selection?.kind==='element'?selection.id:finding?.elements?.[0]??''));
 const target=nn?.elements?.find(a=>a.index===e),policyType=isTee&&finding?.kind==='TEE_WELDOLET_CATALOGUE_REVIEW'?finding.type_code:null;
 const prefIn=!isTee&&proposal?[proposal.inlet.od_mm,proposal.inlet.wt_mm]:target?[target.od,target.wall]:[],prefOut=proposal?[proposal.outlet.od_mm,proposal.outlet.wt_mm]:[],profile=proposal?.proposed_raw_reducer?.slice(2)??[];
 const fRow=(label,ctrl,unit='')=>'<tr><th>'+esc(label)+'</th><td>'+ctrl+'</td><td class="unit">'+esc(unit)+'</td></tr>';
 const formRows=fRow('Native element index (0-based)','<input id="fitElement" type="number" min="0" '+(!isTee?'readonly ':'')+'value="'+esc(e)+'">','idx')+
  (isTee
   ?fRow('Exact joint node','<input id="fitNode" type="number" value="'+esc(teeNode)+'">','node')+
    fRow('Native type','<select id="fitType"><option value="">Select reviewed type</option><option value="3" '+(policyType===3?'selected':'')+'>3 · Welding tee</option><option value="5" '+(policyType===5?'selected':'')+'>5 · Weldolet</option></select>','code')+
    fRow('Expected existing type (0 if absent)','<input id="fitOldType" type="number" value="'+esc(slot?.raw_type??0)+'">','code')
   :fRow('Reviewed inlet OD, wall','<input id="inlet" readonly placeholder="OD, wall" value="'+esc(prefIn.join(', '))+'">','mm')+
    fRow('Reviewed outlet OD, wall','<input id="outlet" readonly placeholder="OD, wall" value="'+esc(prefOut.join(', '))+'">','mm')+
    fRow('Three native profile values','<input id="profile" readonly placeholder="a, b, c" value="'+esc(profile.join(', '))+'">','source')
  )+
  fRow('Source authority / rationale','<textarea id="authority" required rows="2" style="width:100%"></textarea>','required');
 modal('<h2>Explicit '+(isTee?'tee / SIF':'reducer')+' pointer preview</h2>'+renderFindingDetails(finding)+'<p class="callout">Any prefilled catalogue or template values are review suggestions, not proven physical fitting identity. Confirm against source authority.</p><div class="table-wrap"><table class="eng-table eng-settings"><thead><tr><th>Parameter</th><th>Value</th><th>Unit</th></tr></thead><tbody>'+formRows+'</tbody></table></div><div class="row">'+btn('fitPreview','Generate reviewed pointer preview',!isTee&&!proposal,'primary')+'</div>');
 connect('fitPreview',async()=>{if(!$('fitElement').value.trim()||isTee&&(!$('fitNode').value.trim()||!$('fitType').value))throw Error('Select exact physical owner and fitting type');const element=Number($('fitElement').value),old=native(d).elements.find(x=>x.index===element),nums=id=>$(id).value.split(',').map(v=>v.trim()===''?NaN:Number(v)),authority=$('authority').value;let action={kind:isTee?'set_tee':'set_reducer',element,authority};if(isTee)Object.assign(action,{node:Number($('fitNode').value),type_code:Number($('fitType').value),expected_old_type:Number($('fitOldType').value)});else Object.assign(action,{candidateId:finding?.id,inlet:nums('inlet'),outlet:nums('outlet'),profile:nums('profile'),expected_old:[old?.rawOd,old?.rawWt]});const t=await d.ticket();const r=await invoke('fitting_preview',{text:d.current.text,sourceSha:t.sha,actions:[action],options:d.options,explicit:true});closeModal();showPreview(d,t,r,'Native fitting pointer transaction')});
}

function compare(){
 let pair=null;try{pair=session.pair()}catch{}
 const a=session.currentMethod('A'),c=session.currentMethod('C'),rec=session.currentMethod('RECONCILE');
 $('main').innerHTML='<div class="titleline"><h1>Compare prepared revisions</h1><span class="pill">Read-only mapping evidence</span></div><div class="steps">'+btn('methodA','Method A · Spatial / topology',false,method==='A'?'active':'')+btn('methodB','Method B · TBA',true)+btn('methodC','Method C · Geometry Overlay',false,method==='C'?'active':'')+btn('methodR','Reconcile',false,method==='R'?'active':'')+'</div>'+(pair?'':'<p class="callout">Prepare and explicitly promote both files before running any comparison.</p>')+(method==='A'?renderA(pair,a):method==='C'?renderC(pair,c):renderR(pair,a,c,rec))+'<div class="row">'+btn('rawDiagnosticCompare','Compare current source diagnostics (no physical mapping)',!session.A.current||!session.B.current)+'</div><div id="commonCompareReview"></div>';
 connect('rawDiagnosticCompare',async()=>{const A=session.A.current,B=session.B.current;if(!A||!B)throw Error('Load both original/working files');const r=await diagnosticCompare(A.text,B.text);if(session.A.current?.sha!==A.sha||session.B.current?.sha!==B.sha)throw Error('Current source changed');modal('<h2>Source diagnostic comparison</h2><p class="callout">'+esc(r.warning)+'</p>'+renderObjectTable(r,{title:'Exact source receipts',open:true})+btn('exportRawCompare','Download diagnostic comparison'));connect('exportRawCompare',()=>download('compare-source-diagnostics.json',r));});
 for(const m of ['A','C','R'])connect('method'+m,()=>{method=m;render()});
 if(method==='A')wireA(pair,a);
 if(method==='C')wireC(pair,c);
 if(method==='R')wireR(pair,a,c,rec);
 const current=method==='A'?a:method==='C'?c:rec;if(current)renderReviewPanel($('commonCompareReview'),adaptReview('compare',current),{floating: floatingReview,onFloatingChange:v=>floatingReview=v,onSelect:ref=>{const canvas=$(method==='C'?'can'+ref.side:'overlay')?._workbenchCanvas;if(canvas&&['A','B'].includes(ref.side)&&['node','element'].includes(ref.kind)){const exists=ref.kind==='node'?canvas.points.some(p=>p.side===ref.side&&String(p.node)===ref.id):canvas.lines.some(l=>l.side===ref.side&&String(l.index)===ref.id);if(!exists){status('Referenced physical object is not visible in the current comparison scope','hold');return;}canvas.selected=[{side:ref.side,kind:ref.kind,id:ref.kind==='element'?Number(ref.id):ref.id}];canvas.focusSelection();canvas.canvas.scrollIntoView({block:'nearest'});}else status('Warning has no qualified physical canvas reference','hold');}});
}

function table(headers,rows,opts={}){return renderTable(headers,rows,opts)}

function renderA(p,r){
 return '<div class="toolbar"><label>XYZ tol. mm <input id="aTol" type="number" min=".001" step="any" value="'+compareOptions.tolerance+'"></label><label>B − A offset mm <input id="aOffset" value="'+esc(compareOptions.offset.join(', '))+'"></label><label title="Reviewed A:B pairs; comma separates anchors, semicolon separates independent component groups">Anchors <input id="aAnchors" placeholder="A:B, A:B, A:B; C:D, C:D, C:D" value="'+esc((compareOptions.componentGroups??[{anchors:compareOptions.anchors??[]}]).map(g=>g.anchors.map(x=>x.source+':'+x.target).join(', ')).join('; '))+'"></label><label class="tog-chip"><input type="checkbox" id="aTranslationOnly" '+(compareOptions.translationOnly?'checked':'')+'> 1 anchor per group (XYZ aligned)</label>'+btn('runA','Run Method A',!p,'primary')+btn('exportA','Export receipt',!r)+btn('mapCsvA','Node CSV',!r)+btn('intCsvA','Interval CSV',!r)+btn('diffCsvA','Difference CSV',!r)+'</div>'+
  '<div class="layout">'+
   '<section class="panel inspector"><h2>Mapping evidence</h2>'+renderMappingEvidenceSummary(r)+'</section>'+
   '<section class="panel canvasbox">'+canvasTools()+'<div class="canvas-stage"><canvas id="overlay"></canvas></div></section>'+
   '<section class="panel inspector"><h2>Review output</h2>'+(r?(renderRegistrationTable(r.registration)+'<details open class="inspector-card"><summary>Node pairs ('+r.geometry.pairs.length+')</summary>'+table(['A','B','Δ mm','Status'],r.geometry.pairs.slice(0,250).map((q,i)=>[btn('pairA'+i,q.nodeA,false,'link-chip'),'<span class="num">'+esc(q.nodeB)+'</span>','<span class="num">'+esc(fmtNum(q.distanceMm??q.distance,3))+'</span>',badge(q.status??'MATCHED',q.status==='MATCHED'?'good':'accent')]),{emptyText:'No reciprocal spatial node pairs.'})+'</details>'+renderRelocatedTable(r.geometry.relocatedStationCandidates)+renderTargetCoverageTable(r.geometry.targetCoverage)+renderUnresolvedTable(r.geometry.unresolved)+renderSemanticChangesTable(r.semantic.changes)+renderUnassessedTable(r.semantic.unassessed)+renderObjectTable(r.legacy,{title:'Frozen diff receipt',open:false,rawLabel:'Raw frozen diff JSON'})):'<p class="muted">Promote Source A and Target B, then click Run Method A.</p>')+'</section>'+
  '</div>';
}

function wireA(p,r){
 const registr=r?.registration;
 const models=registr?.registrations?(registr.registrations.filter(q=>q.accepted).flatMap(q=>[{side:'A',native:native(session.A),transform:q,component:q.sourceComponent},{side:'B',native:native(session.B),component:q.targetComponent}])):registr?.accepted?[{side:'A',native:native(session.A),transform:registr,component:registr.sourceComponent},{side:'B',native:native(session.B),component:registr.targetComponent}]:[{side:'A',native:native(session.A),transform:r&&!registr?{rotation:[[1,0,0],[0,1,0],[0,0,1]],translation:r.options.offset}:null},{side:'B',native:native(session.B)}];
 // A held registration displays original geometry rather than implying alignment.
 const can=mountCanvas('overlay',models.length?models:[{side:'A',native:native(session.A)},{side:'B',native:native(session.B)}],{onPick:x=>pick(x,q=>{can.selected=[q];can.draw();status('Selected '+q.side+':'+q.id)})});
 wireCanvas([can]);
 connect('runA',async()=>{const ticket=session.pair();const tolerance=Number($('aTol').value),offset=$('aOffset').value.split(',').map(Number);if(!(tolerance>0)||offset.length!==3||!offset.every(Number.isFinite))throw Error('Invalid Method A settings');const raw=$('aAnchors').value.trim(),translationOnly=$('aTranslationOnly').checked,parse=text=>text.split(',').map(x=>{const [source,target,...rest]=x.trim().split(':');if(!source?.trim()||!target?.trim()||rest.length)throw Error('Anchor format A:B');return {source:source.trim(),target:target.trim(),sourceSha:ticket.a.sha,targetSha:ticket.b.sha}});const groups=raw?raw.split(';').map(text=>({anchors:parse(text),translationOnly})):[];if(groups.some(g=>translationOnly?g.anchors.length!==1:g.anchors.length<3)||translationOnly&&!groups.length)throw Error('Each group needs one reviewed translation anchor or at least three noncollinear rigid anchors');compareOptions=groups.length>1?{tolerance,offset,componentGroups:groups,translationOnly}:{tolerance,offset,anchors:groups[0]?.anchors??[],translationOnly};const r=await invoke('compareA',{a:ticket.a.text,b:ticket.b.text,options:compareOptions});session.commitMethod('A',ticket,r);session.methods.delete('RECONCILE');render();status('Method A complete · '+r.status)});
 for(const id of ['aTol','aOffset','aAnchors','aTranslationOnly'])$(id).onchange=()=>{session.invalidateMethod('A');invalidateMappingWorker('A');for(const k of ['exportA','mapCsvA','intCsvA','diffCsvA'])$(k).disabled=true;status('Settings changed: run Method A again','hold')};
 connect('exportA',()=>{if(!session.currentMethod('A'))throw Error('Stale comparison');download('compare-method-A.json',r)});
 for(const [id,fn,name]of [['mapCsvA',mappingCsv,'A-mapping.csv'],['intCsvA',intervalCsv,'A-intervals.csv'],['diffCsvA',differenceCsv,'A-differences.csv']])connect(id,()=>{if(!session.currentMethod('A'))throw Error('Stale comparison');download(name,fn(r),'text/csv')});
 r?.geometry.pairs.slice(0,250).forEach((q,i)=>connect('pairA'+i,()=>{can.selected=[{side:'A',kind:'node',id:q.nodeA},{side:'B',kind:'node',id:q.nodeB}];can.focus('A',q.nodeA)}));
}

function componentChoicesC(){
 const a=native(session.A),b=native(session.B),aa=new Map(a?.nodes.map(n=>[n.id,n.component])??[]),bb=new Map(b?.nodes.map(n=>[n.id,n.component])??[]),out=new Map();
 for(const h of anchors){const x=aa.get(h.source),y=bb.get(h.target);if(x===undefined||y===undefined)continue;const k=x+':'+y;out.set(k,(out.get(k)??0)+1)}
 return [...out].map(([key,count])=>({key,count,label:'A #'+key.split(':')[0]+' → B #'+key.split(':')[1]+' ('+count+' anchors)'}));
}
function componentSelectorC(){
 const choices=componentChoicesC(),selected=choices.some(x=>x.key===cOptions.componentSelection)?cOptions.componentSelection:choices.length===1?choices[0].key:'';
 return '<label>Overlay component pair <select id="cComponent"><option value="">Select reviewed scope</option>'+choices.map(q=>'<option value="'+esc(q.key)+'" '+(q.key===selected?'selected':'')+'>'+esc(q.label)+'</option>').join('')+'</select></label>';
}
function renderC(p,r){
 const links=candidateLinks(r,pairs,anchors,excludedLinks),review=reviewedCandidates(r,pairs,anchors,excludedLinks);
 const ledger=mappingLedger(r,pairs,anchors,excludedLinks,review.accepted);
 const ledgerSummary=r?.candidates?'<p id="mappingLedgerSummary" class="muted compact-note">'+ledger.uniqueSourceCount+' unique source stations · '+ledger.anchorReferenceCount+' anchor references ('+ledger.anchorsWithinSourceCount+' already included) · '+Object.entries(ledger.counts).map(([k,v])=>esc(k.replaceAll('_',' ').toLowerCase())+' '+v).join(' · ')+' · Proceed with warnings; unresolved rows remain available for review.</p>':'';
 const counts=Object.entries(r?.candidates?.counts??{}).map(([k,v])=>esc(k.replaceAll('_',' ').toLowerCase())+' '+v).join(' · ');
 const selected=selectedLink?'<div class="map-toolbar"><strong>Selected '+esc(selectedLink.kind)+' '+esc(selectedLink.nodeA)+' → '+esc(selectedLink.nodeB)+'</strong> · Change either node ID above, then '+btn('replaceLink','Confirm changed pair',!pending.A||!pending.B)+btn('excludeLink','Reject selected pair')+btn('cancelLink','Cancel selection')+'</div>':'';
 return '<div class="toolbar">'+btn('pairConfirm','Confirm selected pair',!p||!pending.A||!pending.B,'primary')+btn('anchorAdd','Use selected pair as registration anchor',!p||!pending.A||!pending.B)+btn('allAnchors','Add confirmed pairs as anchors',!p||!pairs.length)+btn('runC','Register / review',!p,'primary')+btn('exportC','Export receipt',!r)+btn('exportMappingLedger','Download review ledger',!r?.candidates)+btn('saveMapping','Save mapping session',!p)+'<label>Reload mapping <input type="file" id="loadMapping" accept=".json" '+(!p?'disabled':'')+'></label>'+btn('csvC','CSV',!r?.exports)+btn('svgC','SVG',!r?.exports)+'</div>'+
  '<section class="panel canvasbox">'+canvasTools()+
   '<div class="map-toolbar">'+btn('mapMode','Connect nodes',!p,mapMode?'active':'')+'<span>Enable, then drag a node to the opposite canvas. Amber dashed = pending; teal solid = confirmed; purple = registration anchor; grey dotted = nearest evidence (not confirmed). Select a line to edit or remove.</span></div>'+
   '<div class="split mapping-split" id="mappingSplit">'+
    '<div class="split-pane"><div class="split-head"><h3>Source A · '+esc(pending.A??'select physical node')+'</h3><div class="row"><label>Node ID <input id="nodeA" aria-label="Source physical node ID" value="'+esc(pending.A??'')+'"></label>'+btn('selectA','Select')+'</div></div><canvas id="canA"></canvas></div>'+
    '<div class="split-pane"><div class="split-head"><h3>Target B · '+esc(pending.B??'select physical node')+'</h3><div class="row"><label>Node ID <input id="nodeB" aria-label="Target physical node ID" value="'+esc(pending.B??'')+'"></label>'+btn('selectB','Select')+'</div></div><canvas id="canB"></canvas></div>'+
   mappingSvg('mappingLinks')+'</div>'+selected+'<div class="map-toolbar">'+esc(pairs.length)+' unique confirmed · '+esc(anchors.length)+' anchors · '+esc(links.filter(x=>x.kind==='candidate').length)+' nearest evidence links · Off-screen endpoints remain as dashed edge continuations. · '+btn('confirmCandidates','Confirm eligible anchors & candidates ('+review.accepted.length+')',!p||!review.accepted.length)+btn('restoreCandidates','Restore excluded candidates',!excludedLinks.size)+' <label>Locate mapping <select id="locateMapping"><option value="">Choose a pair</option>'+[...links,...pairs.map(q=>({...q,kind:'confirmed'}))].map((q,i)=>'<option value="'+i+'">'+esc(q.nodeA+' → '+q.nodeB+' · '+q.kind+' · '+(q.status??'reviewed'))+'</option>').join('')+'</select></label></div>'+(counts?'<p class="muted compact-note">'+counts+' · Candidate rows are not confirmed physical identity. '+(/UNDETERMINED/.test(r?.transform?.status??'')?'Registration orientation is underdetermined: inspect the dotted links before confirming; a third non-collinear anchor can resolve twist.':'')+'</p>':'')+ledgerSummary+
  '</section>'+
  '<div class="cards group"><section class="panel"><h2>Manual correspondences</h2><p class="muted compact-note">Selection is not a match until explicitly confirmed.</p>'+table(['Source A','Target B','Action'],pairs.map((p,i)=>['<span class="num">'+esc(p.nodeA)+'</span>','<span class="num">'+esc(p.nodeB)+'</span>',btn('removeP'+i,'Reject pair',false,'mini-btn')]),{emptyText:'No confirmed pairs yet — select a node on Source A and Target B.'})+'</section><section class="panel"><h2>Registration anchors</h2><p class="muted compact-note">1 point: orientation unknown · 2: twist unknown · 3+ non-collinear: rigid fit review.</p>'+table(['A','B','Action'],anchors.map((p,i)=>['<span class="num">'+esc(p.sourceNode??p.source)+'</span>','<span class="num">'+esc(p.targetNode??p.target)+'</span>',btn('removeH'+i,'Remove anchor role',false,'mini-btn')]),{emptyText:'No registration anchors added.'}) +componentSelectorC()+renderMethodCSettingsTable(cOptions)+'</section><section class="panel"><h2>Registration receipt</h2>'+renderMethodCReceipt(r)+'</section></div>'+
  (r?.scene?'<section class="panel group registered-wrap"><div class="titleline"><h2>Registered overlay</h2><div class="row">'+(r.routeReview?'<small class="muted">Route candidates '+r.routeReview.nearSourceCount+'/'+r.routeReview.sourceNodeCount+' · Δ developed '+esc(r.routeReview.developedDifferenceMm?.toFixed(3)??'—')+' mm · review only</small>':'')+btn('fitReg','Fit overlay',false,'cad-btn')+'</div></div><canvas id="registered"></canvas>'+renderMethodCCandidatesTable(r.candidates,ledger)+'</section>':'');
}

function wireC(p,r){
 const pickNode=q=>{if(q.kind!=='node'){status('Select a node, not a member','hold');return}
  if(!selectedLink&&(pairs.some(x=>x.nodeA===pending.A&&x.nodeB===pending.B)||anchors.some(x=>x.source===pending.A&&x.target===pending.B)))pending={A:null,B:null};
  pending[q.side]=q.id;render()};
 const selected=[...Object.entries(pending).filter(([s,n])=>n!==null).map(([s,n])=>({side:s,id:n,kind:'node'}))];
 canvasA=mountCanvas('canA',[{side:'A',native:native(session.A)}],{onPick:x=>pick(x,pickNode),selected});
 canvasB=mountCanvas('canB',[{side:'B',native:native(session.B)}],{onPick:x=>pick(x,pickNode),selected});
 const canvases=[canvasA,canvasB];
 const selectLink=q=>{selectedLink={...q,key:pairKey(q.nodeA,q.nodeB)};pending={A:q.nodeA,B:q.nodeB};render();canvasA?.focus('A',q.nodeA);canvasB?.focus('B',q.nodeB);};
 const loc=$('locateMapping');if(loc)loc.onchange=()=>{if(loc.value==='')return;const q=[...candidateLinks(r,pairs,anchors,excludedLinks),...pairs.map(q=>({...q,kind:'confirmed'}))][Number(loc.value)];if(q)selectLink(q);};
 if(p&&canvasA&&canvasB){
  mappingConnector=new MappingConnector({split:$('mappingSplit'),svg:$('mappingLinks'),canvases:{A:canvasA,B:canvasB},pending,pairs,reviewLinks:candidateLinks(r,pairs,anchors,excludedLinks),onSelect:selectLink,enabled:mapMode,canStart:()=>{if(busy||tab!=='compare'||method!=='C')return false;try{const t=session.pair();return t.a.sha===p.a.sha&&t.b.sha===p.b.sha&&t.generations.every((g,i)=>g===p.generations[i])}catch{return false}},onMessage:m=>status(m,'hold'),onDrop:q=>{
   if(!native(session.A)?.nodes.some(n=>n.id===q.A)||!native(session.B)?.nodes.some(n=>n.id===q.B))return status('Exact physical nodes no longer available','hold');
   selectedLink=null;pending=q;render();const conflict=pairs.some(x=>x.nodeA===q.A||x.nodeB===q.B);status('Pending mapping '+q.A+' → '+q.B+(conflict?' · Node already paired; remove existing pair first':' · Confirm selected pair to save'),'hold');
  }});
  mappingConnector.setEnabled(mapMode);
  $('mapMode').setAttribute('aria-pressed',String(mapMode));
  connect('mapMode',()=>{mapMode=!mapMode;mappingConnector.setEnabled(mapMode);$('mapMode').classList.toggle('active',mapMode);$('mapMode').setAttribute('aria-pressed',String(mapMode));status(mapMode?'Connect nodes enabled · left-drag node to opposite canvas':'Connect nodes disabled · normal navigation')});
 }
 let rc=null;
 if($('registered')&&r?.transform?.rotation){
  rc=mountCanvas('registered',[
   {side:'A',native:native(session.A),transform:r.transform,component:r.transform.sourceComponent,nodeIds:r.routeReview?.source?.ids},
   {side:'B',native:native(session.B),component:r.transform.targetComponent,nodeIds:r.routeReview?.target?.ids}
  ],{onPick:x=>pick(x,pickNode),selected});
  if(rc)canvases.push(rc);
  connect('fitReg',()=>rc?.fit());
 }
 wireCanvas(canvases,()=>{for(const k of ['csvC','svgC','exportC'])if($(k))$(k).disabled=true;status('View changed: rerun registration to export current view','hold')});
 for(const side of ['A','B'])connect('select'+side,()=>{const id=$('node'+side).value.trim();if(!native(session.side(side))?.nodes.some(n=>n.id===id))throw Error('Exact physical node not found');pickNode({kind:'node',side,id})});
 const clearC=()=>{session.invalidateMethod('C');invalidateMappingWorker('C')};
 const applyDecision=q=>{pairs=q.pairs;anchors=q.anchors;excludedLinks=q.excluded};
 const conflictMessage=q=>status('Mapping conflict with '+q[0]+' → '+q[1]+' · Review or replace that exact pair; other mappings remain available.','hold');
 const boundPair=(a,b,origin)=>({nodeA:a,nodeB:b,sourceSha:p.a.sha,targetSha:p.b.sha,origin});
 const runReview=async()=>{const ticket=session.pair();const rr=await invoke('compareC',{a:ticket.a.text,b:ticket.b.text,options:{...cOptions,pairs,anchors,projection,labels}});session.commitMethod('C',ticket,rr);session.methods.delete('RECONCILE');render();status('Method C review complete · '+rr.pairs.length+' unique confirmed'+(rr.error?' · '+rr.error:''),rr.error?'hold':'');};
 connect('allAnchors',()=>{const rows=anchors.map(h=>({nodeA:h.source,nodeB:h.target}));const added=selectUniqueReviewed(pairs,rows);if(anchors.length+added.accepted.length>64)throw Error('Registration supports at most 64 anchor pairs; select a representative subset.');for(const q of added.accepted)anchors.push({source:q.nodeA,target:q.nodeB,sourceSha:p.a.sha,targetSha:p.b.sha});clearC();render();status(added.accepted.length+' anchors added · '+added.held.length+' conflicts left for review','hold')});
 connect('confirmCandidates',async()=>{if(!r||session.currentMethod('C')!==r)throw Error('Rerun current Method C registration first');const review=reviewedCandidates(r,pairs,anchors,excludedLinks);for(const q of review.accepted){pairs.push(boundPair(q.nodeA,q.nodeB,q.kind==='anchor'?'REVIEWED_ANCHOR':'REVIEWED_NEAREST'));excludedLinks.delete(q.key??pairKey(q.nodeA,q.nodeB))}selectedLink=null;pending={A:null,B:null};clearC();await runReview();});
 connect('restoreCandidates',()=>{excludedLinks.clear();render()});
 connect('cancelLink',()=>{selectedLink=null;pending={A:null,B:null};render()});
 connect('excludeLink',async()=>{const q=selectedLink;if(!q)return;const hadRole=pairs.some(x=>pairKey(x.nodeA,x.nodeB)===q.key)||anchors.some(x=>pairKey(x.source,x.target)===q.key);applyDecision(rejectMapping(pairs,anchors,excludedLinks,q.nodeA,q.nodeB));selectedLink=null;pending={A:null,B:null};if(!hadRole){render();return;}clearC();await runReview();});
 connect('replaceLink',async()=>{const q=selectedLink;if(!q||!pending.A||!pending.B)throw Error('Exact physical pair required');const a=pending.A,b=pending.B;
  if(!native(session.A).nodes.some(n=>n.id===a)||!native(session.B).nodes.some(n=>n.id===b))throw Error('Exact physical nodes required');
  const edit=editMapping({pairs,anchors,excluded:excludedLinks,selected:q,a,b,sourceSha:p.a.sha,targetSha:p.b.sha});if(edit.conflict)return conflictMessage(edit.conflict);
  applyDecision(edit);selectedLink=null;pending={A:null,B:null};clearC();await runReview();});
 connect('saveMapping',()=>download('method-C-mapping-session.json',{schema:'cii-method-C-session-v1',sourceSha:p.a.sha,targetSha:p.b.sha,pairs,anchors,excludedCandidates:[...excludedLinks],options:cOptions}));
 $('loadMapping').onchange=e=>guard(async()=>{if(!p)throw Error('Promote source and target first');const f=e.target.files[0];if(!f)return;if(f.size>5*1024*1024)throw Error('Mapping session too large');const q=JSON.parse(await f.text());if(q.schema!=='cii-method-C-session-v1'||q.sourceSha!==p.a.sha||q.targetSha!==p.b.sha||!Array.isArray(q.pairs)||!Array.isArray(q.anchors)||q.pairs.length>60000||q.anchors.length>64)throw Error('Session schema or exact source/target hashes mismatch');const av=new Set(native(session.A).nodes.map(n=>n.id)),bv=new Set(native(session.B).nodes.map(n=>n.id)),validate=(rows,source,target)=>{const sa=new Set(),sb=new Set();return rows.map(z=>{const a=String(z[source]),b=String(z[target]);if(!av.has(a)||!bv.has(b)||sa.has(a)||sb.has(b)||z.sourceSha!==p.a.sha||z.targetSha!==p.b.sha)throw Error('Stale, duplicated or nonphysical mapping session');sa.add(a);sb.add(b);return {[source]:a,[target]:b,sourceSha:p.a.sha,targetSha:p.b.sha,...(source==='nodeA'&&['USER_CONFIRMED','REVIEWED_ANCHOR','REVIEWED_NEAREST','REVIEWED_EDIT'].includes(z.origin)?{origin:z.origin}:{})}})};const newPairs=validate(q.pairs,'nodeA','nodeB'),newAnchors=validate(q.anchors,'source','target');pairs=newPairs;anchors=newAnchors;selectedLink=null;excludedLinks=restoreExclusions(q.excludedCandidates,av,bv,newPairs);pending={A:null,B:null};clearC();status('Manual mapping rows restored; rerun current comparison. Options must be reviewed.');render()});
 connect('pairConfirm',()=>{const conflict=conflictingReview(pending.A,pending.B,pairs,anchors);if(conflict)return conflictMessage(conflict);if(!pairs.some(x=>x.nodeA===pending.A&&x.nodeB===pending.B))pairs.push(boundPair(pending.A,pending.B,'USER_CONFIRMED'));excludedLinks.delete(pairKey(pending.A,pending.B));selectedLink=null;clearC();render()});
 connect('anchorAdd',()=>{const conflict=conflictingReview(pending.A,pending.B,pairs,anchors);if(conflict)return conflictMessage(conflict);if(anchors.some(x=>x.source===pending.A&&x.target===pending.B))return status('Registration anchor already selected','hold');if(anchors.length>=64)throw Error('Maximum 64 registration anchors');anchors.push({source:pending.A,target:pending.B,sourceSha:p.a.sha,targetSha:p.b.sha});selectedLink=null;clearC();render()});
 pairs.forEach((q,i)=>connect('removeP'+i,()=>{applyDecision(rejectMapping(pairs,anchors,excludedLinks,q.nodeA,q.nodeB));pending={A:null,B:null};selectedLink=null;clearC();render()}));
 anchors.forEach((q,i)=>connect('removeH'+i,()=>{anchors.splice(i,1);clearC();render()}));
 connect('runC',async()=>{const ticket=session.pair();const t=$('cTol').value.split(',').map(Number),euler=$('euler').value.split(',').map(Number),twist=Number($('twist').value);if(t.length!==3||t.some(x=>!(x>0))||euler.length!==3||!euler.every(Number.isFinite)||!Number.isFinite(twist))throw Error('Invalid registration options');const route=s=>{const x=$('route'+s).value.trim();if(!x)return null;const v=x.split(',').map(a=>a.trim());if(v.length!==2||v.some(id=>!native(session.side(s)).nodes.some(n=>n.id===id)))throw Error('Route requires two physical node IDs');return v};cOptions={...cOptions,componentSelection:$('cComponent').value||null,orientationMode:$('orientationMode').value,tolerance:{x:t[0],y:t[1],z:t[2]},euler,twist,routeA:route('A'),routeB:route('B')};const rr=await invoke('compareC',{a:ticket.a.text,b:ticket.b.text,options:{...cOptions,pairs,anchors,projection,labels}});session.commitMethod('C',ticket,rr);session.methods.delete('RECONCILE');render();status('Method C review complete'+(rr.error?' · '+rr.error:''),rr.error?'hold':'')});
 for(const id of ['cTol','orientationMode','euler','twist','routeA','routeB','cComponent'])$(id).onchange=()=>{selectedLink=null;clearC();for(const k of ['exportC','csvC','svgC','exportMappingLedger'])$(k).disabled=true;status('Method C options changed: rerun registration','hold')};
 connect('exportC',()=>{if(!session.currentMethod('C'))throw Error('Stale Method C');download('method-C-review.json',r)});
 connect('exportMappingLedger',()=>{if(!session.currentMethod('C'))throw Error('Stale Method C');download('method-C-decision-ledger.json',mappingLedger(r,pairs,anchors,excludedLinks,reviewedCandidates(r,pairs,anchors,excludedLinks).accepted))});
 const requireCurrentView=()=>{if(!session.currentMethod('C')||r.parameters.projection!==projection||!!r.parameters.labels!==labels)throw Error('Stale Method C export; rerun current view')};
 connect('csvC',()=>{requireCurrentView();download('method-C-candidates.csv',r.exports.csv,'text/csv')});
 connect('svgC',()=>{requireCurrentView();download('method-C-overlay.svg',r.exports.svg,'image/svg+xml')});
}

function renderR(p,a,c,r){
 return '<section class="panel"><h2>Independent result reconciliation</h2><p>Method A and C evidence is retained. Conflicting mappings require explicit selection; target reuse remains HOLD.</p>'+btn('reconcile','Evaluate reconciliation',!p||!a||!c,'primary')+' '+btn('exportR','Export reconciliation',!r)+' '+btn('mapCsvR','Mapping CSV',!r)+' '+btn('diffCsvR','Difference CSV',!r)+(r?'<div class="kpi-grid" style="max-width:420px;margin:10px 0"><div class="kpi-card"><div class="kpi-k">Selected review pairs</div><div class="kpi-v">'+r.selected.length+'</div></div><div class="kpi-card"><div class="kpi-k">Unresolved conflicts</div><div class="kpi-v">'+r.conflicts.length+'</div></div></div>'+table(['Source','Alternatives','Disposition'],r.rows.slice(0,1000).map((q,i)=>['<span class="num">'+esc(q.nodeA)+'</span>',q.alternatives.length>1?'<select id="conf'+i+'"><option value="">HOLD</option>'+q.alternatives.map(z=>'<option value="'+esc(z.nodeB)+'" '+(String(decisions[q.nodeA])===String(z.nodeB)?'selected':'')+'>'+esc(z.nodeB+' ('+z.origins.join('+')+')')+'</option>').join('')+'</select>':'<span class="num">'+esc(q.alternatives[0].nodeB)+'</span>',badge(q.status,/CONFLICT|HOLD/.test(q.status)?'hold':'good')]),{emptyText:'No rows.'})+renderSemanticChangesTable(r.semantic?.changes,{title:'Selected node semantic evidence'})+renderUnassessedTable(r.semantic?.unassessed)+rawJsonDisclosure('Raw semantic evidence JSON',r.semantic):'<p class="muted">Run both methods first.</p>')+'</section>';
}

function wireR(p,a,c,r){
 connect('reconcile',async()=>{for(const [i,q] of (r?.rows??[]).slice(0,1000).entries()){if($('conf'+i))decisions[q.nodeA]=$('conf'+i).value||undefined}const res=await invoke('reconcile',{a:p.a.text,b:p.b.text,methodA:a,methodC:c,decisions});session.commitMethod('RECONCILE',p,res);render();status('Reconciled review · '+res.conflicts.length+' conflicts','hold')});
 connect('exportR',()=>download('reconciliation-review.json',r));
 connect('mapCsvR',()=>download('reconciliation-mapping.csv',mappingCsv(r),'text/csv'));
 connect('diffCsvR',()=>download('reconciliation-differences.csv',differenceCsv(r),'text/csv'));
}

function info(){
 $('main').innerHTML=renderInfoBasisView({repairBasis,workbenchBasis,search:basisSearch,area:basisArea,statusFilter:basisStatusFilter});
 if($('basisSearch'))$('basisSearch').oninput=e=>{basisSearch=e.target.value;info();const el=$('basisSearch');if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length)}};
 if($('basisArea'))$('basisArea').onchange=e=>{basisArea=e.target.value;info()};
 if($('basisStatus'))$('basisStatus').onchange=e=>{basisStatusFilter=e.target.value;info()};
}

render();
$('theme').onclick=()=>{document.body.classList.toggle('light');for(const el of document.querySelectorAll('canvas'))el._workbenchCanvas?.draw()};
