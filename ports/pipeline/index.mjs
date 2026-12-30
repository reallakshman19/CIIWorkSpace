import {adaptReview} from '../../core/review-adapters.mjs';
import {renderReviewPanel} from '../../ui/review-panel.mjs';
import {createScopedProfile} from '../../core/scoped-review-profile.mjs';
import {parseTable1,groupPointsIntoSheets} from './source/tabs/pipeline-3d-model/pipeline-3d-model-geometry.js';
import {PIPELINE_ENGINEERING_FIELD_DEFINITIONS as FIELDS} from './source/tabs/pipeline-3d-model/pipeline-3d-model-engineering-configuration-fields.js';
import {SAMPLE_TABLE_1,SAMPLE_TABLE_2,SAMPLE_TABLE_3,SAMPLE_TABLE_1_MULTISHEET} from './source/tabs/pipeline-3d-model/pipeline-3d-model-samples.js';
import {SAMPLE_TABLE_2_PASTE_MULTISHEET,SAMPLE_TABLE_3_PASTE_MULTISHEET} from './source/tabs/pipeline-3d-model/pipeline-3d-model-table-paste-samples.js';
const core=()=>import('./core.mjs');
const previews=()=>import('./source/tabs/pipeline-3d-model/pipeline-3d-model-preview.js');
const keyplan=()=>import('./source/tabs/pipeline-3d-model/pipeline-3d-model-keyplan.js');
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const cap=s=>s.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/^./,x=>x.toUpperCase());
const headers={table2:['Horizontal (m)','Grade Elevation (m)'],table3:['Marker / Node Name','Segment Length (m)','Horizontal Distance (m)']};
const renderRows=(head,rows)=>'<table><thead><tr><th>#</th>'+head.map(x=>'<th>'+h(x)+'</th>').join('')+'<th>Actions</th></tr></thead><tbody>'+rows.map((row,i)=>'<tr><td>'+(i+1)+'</td>'+head.map((_,j)=>'<td><input aria-label="'+h(head[j])+' row '+(i+1)+'" data-cell value="'+h(row[j]??'')+'"></td>').join('')+'<td><button type="button" data-del-row="'+i+'">−</button></td></tr>').join('')+'</tbody></table>';
function renderOutputTable(text,max=100,page=0){
  const rows=String(text||'').split(/\r?\n/).filter(Boolean).map(l=>l.split('\t'));
  if(!rows.length)return '<p class="muted">No derived rows.</p>';
  return '<div class="wbp-scroll"><table><thead><tr>'+rows[0].map(c=>'<th>'+h(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.slice(1+page*max,1+(page+1)*max).map(row=>'<tr>'+row.map(c=>'<td>'+h(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(rows.length>max+1?'<div class="wbp-flex"><button data-out-page="'+(page-1)+'" '+(page?'':'disabled')+'>Previous</button><span>Showing '+(page*max+1)+'–'+Math.min((page+1)*max,rows.length-1)+' of '+(rows.length-1)+'</span><button data-out-page="'+(page+1)+'" '+((page+1)*max<rows.length-1?'':'disabled')+'>Next</button></div>':'');
}
function fieldHtml(key,def){
  const label=h(cap(key)+(def.unit?' ('+def.unit+')':''));
  if(key==='profileId')return '<label>'+label+'<select data-eng="'+key+'"><option value="">Select explicit profile</option>'+['normal-metallic','asme-b31.4','gre'].map(x=>'<option>'+x+'</option>').join('')+'</select></label>';
  if(def.valueType==='boolean')return '<label>'+label+'<select data-eng="'+key+'"><option value="">Not supplied</option><option value="true">True</option><option value="false">False</option></select></label>';
  return '<label>'+label+'<input data-eng="'+h(key)+'" '+(def.valueType==='number'?'type="number" step="any"':'type="text"')+'></label>';
}
const mainFields=['profileId','jobName','issueNo','caesarVersion','branchName','lineNo','outsideDiameterMm','wallThickness','materialNumber','corrosionAllowance','insulationThickness','insulationDensity','fluidDensity','hydroPressure',...Array.from({length:9},(_,i)=>'pressure'+(i+1)),...Array.from({length:9},(_,i)=>'temperature'+(i+1))];
function makeStyle(){return `<style>
.wbp{display:grid;gap:12px;min-width:0}.wbp .wbp-card{border:1px solid var(--border,#334155);background:var(--panel,#101a2b);border-radius:8px;padding:12px;min-width:0}.wbp .wbp-grid{display:grid;grid-template-columns:minmax(320px,1fr) minmax(420px,1.25fr);gap:10px;min-width:0;align-items:start}.wbp .wbp-flex{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:7px 0}.wbp textarea{width:100%;box-sizing:border-box;min-height:115px;padding:7px;font-family:monospace;white-space:pre;color:var(--text,#e2e8f0);background:var(--bg,#0b1220);border:1px solid var(--border,#334155);border-radius:5px}.wbp table{width:100%;border-collapse:collapse;font-size:12px;min-width:0}.wbp th,.wbp td{border:1px solid var(--border,#334155);padding:5px;text-align:left}.wbp td input{width:100%;min-width:75px;box-sizing:border-box}.wbp .wbp-scroll{max-height:280px;overflow:auto}.wbp .wbp-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:7px}.wbp label{display:flex;flex-direction:column;gap:3px;min-width:0}.wbp .wbp-note{padding:8px;background:#332608;color:#ffe3a3;border-radius:5px;margin:6px 0}.wbp canvas{display:block;touch-action:none;width:100%;height:340px;background:#0b1220;border:1px solid #334155;border-radius:5px}.wbp .wbp-tip{position:fixed;display:none;pointer-events:none;white-space:pre-line;background:#0b1220;color:#e2e8f0;padding:7px;z-index:1001}.wbp .wbp-preview{border:1px solid #334155;padding:8px;margin:7px 0}.wbp pre{white-space:pre-wrap;word-break:break-word;max-height:260px;overflow:auto}.wbp [hidden]{display:none!important}.wbp .wbp-out{min-width:0}.wbp img{width:100%;height:auto;background:#0f172a}.wbp .muted{opacity:.8}.wbp details{margin:12px 0}.wbp button:disabled{opacity:.5;cursor:not-allowed}.wbp .wbp-status{padding:6px;color:var(--text,#e2e8f0);font-weight:600}@media(max-width:950px){.wbp .wbp-grid{grid-template-columns:1fr}}

.wbp .wbp-tabs{display:flex;gap:5px;flex-wrap:wrap;position:sticky;top:0;z-index:3;background:var(--bg,#0b1220);padding:7px 0}
.wbp .wbp-tabs button[aria-selected="true"]{background:#176c9c;color:#fff;border-color:#38bdf8}
.wbp .wbp-workspace{display:grid;grid-template-columns:minmax(0,var(--wbp-left,350px)) minmax(220px,1fr) minmax(0,var(--wbp-right,310px));gap:8px;align-items:start}
.wbp .wbp-sheet-holder{height:clamp(420px,calc(100vh - 270px),800px)}.wbp .wbp-sheet-holder canvas{height:100%}.wbp [data-p="keyplan"]{height:clamp(420px,calc(100vh - 270px),800px)}
.wbp .wbp-workspace canvas,.wbp [data-p="model"]{height:clamp(420px,calc(100vh - 270px),800px)}
.wbp .wbp-workspace aside{min-width:0;overflow:auto;max-height:calc(100vh - 230px);padding:9px;overflow-wrap:anywhere}
.wbp .wbp-input-layout{display:grid;grid-template-columns:minmax(170px,220px) minmax(0,1fr);gap:12px}
.wbp .wbp-input-layout nav{display:grid;gap:6px;align-content:start}
.wbp .wbp-input-layout nav button{text-align:left}
.wbp .wbp-card h2,.wbp .wbp-card h3{margin:0 0 8px}.wbp h4{margin:10px 0}
.wbp .wbp-cad-view{min-width:0}.wbp .wbp-cad-view canvas{min-height:420px}
.wbp .wbp-workspace aside table{table-layout:fixed;font-size:11px}.wbp .wbp-workspace aside th,.wbp .wbp-workspace aside td{padding:3px;overflow-wrap:anywhere}.wbp .wbp-workspace aside td input[type=checkbox]{min-width:0;width:auto}.wbp .wbp-workspace aside th:first-child{width:35px}.wbp .wbp-workspace aside input,.wbp .wbp-workspace aside select{max-width:100%;box-sizing:border-box}.wbp .wbp-workspace aside .wbp-scroll{max-height:calc(100vh - 430px);min-height:120px}.wbp .wbp-workspace aside button[aria-pressed=true]{outline:2px solid #0284c7}.wbp .wbp-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:4px 0}.wbp .wbp-toolbar label{display:flex;flex-direction:row;align-items:center}.wbp .wbp-toolbar input{width:90px}.wbp[data-focus=true] .wbp-workspace{grid-template-columns:minmax(0,1fr)}.wbp[data-focus=true] .wbp-workspace aside{display:none}.wbp[data-focus=true] .wbp-split{grid-column:1}.wbp .wbp-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;grid-column:2}.wbp .wbp-split canvas{height:clamp(360px,calc(100vh - 350px),680px);min-height:0}.wbp .wbp-split [data-p="legend"]{max-height:100px;overflow:auto}.wbp [data-p="cad-keyplan"]{min-width:0}.wbp [data-p="legend"]{color:var(--text,#e2e8f0)}.wbp .wbp-card>p{margin:4px 0 8px}.wbp .wbp-inspector td{word-break:break-word}
@media(max-width:1050px){.wbp .wbp-workspace,.wbp .wbp-input-layout{grid-template-columns:1fr}.wbp .wbp-workspace aside{max-height:none}.wbp .wbp-input-layout nav{display:flex;flex-wrap:wrap}.wbp .wbp-split{grid-column:1;grid-template-columns:1fr}}
</style>`;}
function markup(){return makeStyle()+`<div class="wbp">
<div class="wbp-card"><div class="wbp-flex"><h2>Pipeline 3D Model</h2><details><summary>Source basis</summary><p>Z is generated from Table 2 grade elevation. Table 3 labels/depth are not independent Z authority. Native, offline review.</p></details></div>
<div class="wbp-flex"><button data-p="sample">Load source sample</button><button data-p="multi">Load multi-sheet LIST sample</button><label>Geometry source<select data-p="mode"><option value="legacy">Three reviewed tables</option><option value="profile">LIST-derived profile (2A, 3A/B/C)</option></select></label><button data-p="run">Run / validate</button><button data-p="cancel-run" disabled>Cancel run</button></div>
<div class="wbp-status" data-p="status" role="status">Ready for input.</div></div>
<div class="wbp-toolbar" aria-label="Workspace layout"><label>Explorer width <input type="range" data-p="left-width" min="260" max="520" value="350"></label><label>Inspector width <input type="range" data-p="right-width" min="240" max="420" value="310"></label><button data-p="focus-canvas" aria-pressed="false">Focus canvas</button><button data-p="issues">Review issues</button><button data-p="save-draft-top">Save draft</button><label>Open draft <input type="file" data-p="open-draft" accept=".json,application/json"></label></div>
<nav class="wbp-tabs" role="tablist" aria-label="Pipeline workspace">${[['input','Input Tables'],['cad','CAD Canvas'],['model','3D Model'],['engineering','Engineering'],['export','Validate & Export']].map(([k,label])=>'<button role="tab" data-p-tab="'+k+'" aria-selected="'+(k==='input')+'" aria-controls="pipeline-pane-'+k+'">'+label+'</button>').join('')}</nav>
<section class="wbp-card" data-p-pane="input" id="pipeline-pane-input" role="tabpanel"><div class="wbp-input-layout"><nav aria-label="Input table sections"><button data-input-section="t1">Table 1 · route</button><button data-input-section="t2">Table 2 · grade</button><button data-input-section="t3">Table 3 · markers</button><button data-input-section="list">AutoCAD LIST</button></nav><div>
<div data-input-page="t1">
<h3>Table 1 · local coordinates and sheet transforms</h3><p>Point, X, Y, Z, origin global X/Y/Z and angle in degrees. Tables in metres; output model in mm. Supports source AutoCAD point blocks.</p>
<textarea data-p="table1" aria-label="Table 1 source coordinates"></textarea><div class="wbp-flex"><button data-p="sheets">Preview / edit sheets</button></div>
</div><div data-input-page="t2" hidden><h3>Table 2 · H vs grade elevation</h3><div data-p="table2-editor"></div><div class="wbp-flex"><button data-p="table2-add">+ Add station</button><button data-p="table2-apply">Apply reviewed table</button></div>
<details><summary>Paste / raw Table 2 TSV</summary><textarea data-p="table2" aria-label="Table 2 raw TSV"></textarea><button data-p="table2-read">Read raw table into editor</button></details>
<details><summary>Import Table 2 image / local OCR</summary><p>Optional local Tesseract via the Workbench launcher. No cloud OCR. If unavailable, manual entry remains available. Raw recognized text and every proposed row require review.</p><div class="wbp-flex"><input data-p="ocr-file" type="file" accept="image/png,image/jpeg"><button data-p="ocr-scan">Scan locally</button></div><label>Raw OCR text (editable)<textarea data-p="ocr-text"></textarea></label><button data-p="ocr-propose">Propose station/elevation pairs</button><pre data-p="ocr-review"></pre><div class="wbp-flex"><button data-p="ocr-use" disabled>Stage proposed rows in reviewed Table 2 editor</button></div></details>
</div><div data-input-page="t3" hidden><h3>Table 3 · marker / node name vs distance</h3><div data-p="table3-editor"></div><div class="wbp-flex"><button data-p="table3-add">+ Add marker</button><button data-p="table3-apply">Apply reviewed table</button></div>
<details><summary>Paste / raw Table 3 TSV</summary><textarea data-p="table3" aria-label="Table 3 raw TSV"></textarea><button data-p="table3-read">Read raw table into editor</button></details>
</div><div data-input-page="list" hidden><details open><summary>Table 2 / 3 paste AutoCAD _LIST</summary><p>Source parser converts local/global inputs to editable raw 2A and 3A/B/C tables. Review before running in profile mode.</p><label>Coordinate basis<select data-p="basis"><option value="auto">Auto (source sheet detection)</option><option value="local">Local (no world transform)</option><option value="global">Global (explicit reviewed frames)</option></select></label><div class="wbp-flex"><label>Table 2 frame (0-based)<input data-p="frame2" type="number" min="0" value="0"></label><label>Table 3 frame (0-based)<input data-p="frame3" type="number" min="0" value="0"></label></div><pre data-p="list-witness"></pre>
<label>Table 2 ordinate _LIST<textarea data-p="paste2"></textarea></label><label>Table 3 dimension/marker _LIST<textarea data-p="paste3"></textarea></label><button data-p="parse-list">Parse LIST into raw profile</button>
<label>Table 2A · station / elevation source<textarea data-p="table2a"></textarea></label><label>Table 3A · horizontal lengths<textarea data-p="table3a"></textarea></label><label>Table 3B · depth / A/G markers<textarea data-p="table3b"></textarea></label><label>Table 3C · marker names<textarea data-p="table3c"></textarea></label></details>
</div></div></div></section>
<section class="wbp-card" data-p-pane="engineering" id="pipeline-pane-engineering" role="tabpanel" hidden><h3>Line / branch engineering configuration</h3><p>Every field is initially unset. Enter explicit authorized values and section source reference; source readiness checks govern export. Blank is not zero.</p><label>Source reference for engineering configuration<input data-p="authority" placeholder="Reviewed source specification / revision"></label>
<label>Default normal bend radius (D, when otherwise missing)<input data-p="radius-default" type="number" min=".001" max="1000" step="any" value="5"></label><p class="muted">Applies only to an applicable normal-metallic policy with explicit OD, never to a supplied radius, B31.4 or GRE.</p>
<div class="wbp-fields">${mainFields.map(k=>fieldHtml(k,FIELDS[k])).join('')}</div>
<details><summary>Bend policies, B31.4 and GRE source configuration</summary><div class="wbp-fields">${Object.keys(FIELDS).filter(k=>!mainFields.includes(k)).map(k=>fieldHtml(k,FIELDS[k])).join('')}</div></details>
<details><summary>Advanced source sections / property assignments and policies (JSON)</summary><p>Optional explicit source arrays: sections, normalPolicies, b314Policies, greVendorSeries, sectionPropertyAssignments, propertySections. No synthesized catalogue evidence.</p><textarea data-p="extra" placeholder="{}"></textarea></details>
<div data-p="catalogue-controls"></div></section>
<section class="wbp-card" data-p-pane="cad" id="pipeline-pane-cad" role="tabpanel" hidden>
<div class="wbp-flex"><h3>CAD workspace</h3><label>View<select data-p="cad-view"><option value="grade">Grade / marker profile</option><option value="keyplan">Global key plan</option><option value="sheet">Local sheet coordinates</option><option value="split">Key plan + grade profile</option></select></label><button data-p="cad-fit">Fit active view</button></div>
<div data-p="cad-controls"></div>
<div data-p="cad-keyplan" hidden>
<div class="wbp-flex"><h3 style="margin:0">Key Plan — Sheet Transform</h3><button data-p="full-keyplan">Fullscreen</button></div><canvas data-p="keyplan" aria-label="Source sheet key plan"></canvas><div data-p="legend"></div><div class="wbp-tip" data-p="tooltip"></div>
</div><div data-p="cad-sheet" hidden><div class="wbp-preview" data-p="sheet-panel" hidden><div class="wbp-flex"><label>Sheet<select data-p="sheet-select"></select></label><button data-p="sheet-close">Close</button><label>Gesture<select data-p="sheet-gesture"><option value="select">Select</option><option value="pan">Pan</option></select></label><button data-p="sheet-fit">Fit sheet</button><button data-p="sheet-delete" disabled>Preview delete row</button><button data-p="sheet-apply" disabled>Apply deletion</button><button data-p="sheet-undo" disabled>Undo deletion</button></div><div class="wbp-sheet-holder"><canvas data-p="sheet-canvas" tabindex="0" aria-label="Local sheet CAD canvas"></canvas></div><pre data-p="sheet-info">Select a point to inspect raw source row.</pre></div>
</div></section>
<section class="wbp-card" data-p-pane="model" id="pipeline-pane-model" role="tabpanel" hidden>
<h3>3D review canvas · global coordinates (Z-up)</h3><p>Centreline-only review geometry, not an exported CII graph. Scroll zoom, drag pan, right-drag orbit.</p><div class="wbp-flex"><select data-p="projection"><option>ISO</option><option value="XY">XY · Plan</option><option value="XZ">XZ · Elevation</option><option value="YZ">YZ · Elevation</option></select><button data-p="fit">Fit</button><button data-p="focus-node">Focus selected</button><label>Gesture<select data-p="model-gesture"><option value="pan">Pan / select</option><option value="orbit">Orbit</option></select></label><label><input data-p="labels" type="checkbox">Show nodes</label></div><div class="wbp-workspace"><aside class="wbp-card"><h4>Model explorer</h4><p data-p="model-summary">Run / validate first.</p><label>Find exact node<input data-p="find-node" placeholder="Node number"></label><button data-p="node-find">Inspect</button><div class="wbp-flex"><button data-p="node-prev">Previous</button><button data-p="node-next">Next</button></div><div class="wbp-scroll" data-p="model-nodes"></div></aside><canvas data-p="model" tabindex="0" aria-label="3D pipeline review canvas"></canvas><aside class="wbp-card"><h4>Node / member inspector</h4><div data-p="pick-options"></div><pre data-p="picked">Select a node.</pre><h4>Engineering review</h4><div data-p="model-qualification">Run first.</div></aside></div>
</section><section class="wbp-card wbp-out" data-p-pane="export" id="pipeline-pane-export" role="tabpanel" hidden><h3>Table 1 — transformed global coordinates</h3><div data-p="global-out">Run to generate.</div>
<h3>Table 2X — H vs V</h3><div data-p="t2x-out">Run profile to generate.</div><img data-p="graph2" alt="Derived Table 2X graph" hidden>
<h3>Table 3X — HLength / Z / Markers</h3><div data-p="t3x-out">Run profile to generate.</div><img data-p="graph3" alt="Derived Table 3X graph" hidden>
<h3>Coordinate tab · review geometry</h3><div data-p="coordinate-out">Run to generate.</div>
<details open><summary data-p="warn-title">Warning Log (0)</summary><pre data-p="warnings"></pre></details><div data-p="common-review"></div>
<h3>InputXML generation / source readiness</h3><div class="wbp-note" data-p="gate">HOLD — run source generator and validate first.</div><pre data-p="xml">No output.</pre>
<details><summary>Native source engineering evidence artifacts</summary><div data-p="artifact-out">Run to generate source artifact ledger.</div></details><div class="wbp-flex"><button data-p="download-draft">Download source draft JSON</button><button data-p="download-coordinate" disabled>Download coordinate TSV</button><button data-p="download-evidence" disabled>Download source review JSON</button><button data-p="download-xml" disabled>Download InputXML</button><button data-p="use-xml" disabled>Use InputXML in Converters</button><button data-p="download-uxml" disabled>Export UXML</button></div>
</section><dialog data-p="issues-dialog" style="width:min(760px,90vw);resize:both;overflow:auto;max-height:85vh;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:8px"><div class="wbp-flex"><h3>Review issues</h3><button data-p="issues-close">Close</button></div><div data-p="issues-content"></div></dialog></div>`; }

export function mount(root,{onUseXml,onUseUxml,download,status}={}){
  if(!root||!root.querySelector)throw new Error('Pipeline mount requires a native root');
  root.innerHTML=markup();
  const $=k=>root.querySelector('[data-p="'+k+'"]');
  let review=null,revision=0,job=null,jobResolve=null,activePane='input',visible=true,model=null,cadUi=null,modelNative=null,nodePage=0,renderedModel=null,renderedExport=null,rows={table2:[['','']],table3:[['','','']]},dirty={table2:false,table3:false};
  const editorPage={table2:0,table3:0},pageSize=100;
  let keyPlanStamp='',pendingList=null,listEpoch=0,refreshFrame=0,sheetSource=null,sheetProposal=null,sheetView={zoom:1,panX:0,panY:0},sheetDrag=null,sheetDragged=false,selectedNode=null,selectedSheetPoint=null,sheetPoints=[],sheetScreen=[],undoText=null,undoAfter=null,graphUrls=[],listWitness=null,ocrWitness=null,ocrProposal=null,catalogueReview=null;
  const shell=root.querySelector('.wbp');
  for(const [k,prop] of [['left-width','--wbp-left'],['right-width','--wbp-right']]){
    const v=Number(globalThis.localStorage?.getItem('pipeline-'+k));if(v>=Number($(k).min)&&v<=Number($(k).max))$(k).value=v;
    const size=()=>{shell.style.setProperty(prop,$(k).value+'px');globalThis.localStorage?.setItem('pipeline-'+k,$(k).value);scheduleRefresh();};
    $(k).addEventListener('input',size);shell.style.setProperty(prop,$(k).value+'px');
  }
  function scheduleRefresh(){if(!visible||refreshFrame)return;refreshFrame=requestAnimationFrame(()=>{refreshFrame=0;refreshPane().catch(e=>tell(e.message));});}
  const resize=new ResizeObserver(()=>scheduleRefresh());
  const tell=(s)=>{$('status').textContent=s; status?.(s);};
  function stopJob(){if(job){job.terminate();job=null;jobResolve?.(null);jobResolve=null;} $('run').disabled=false;$('cancel-run').disabled=true;}
  const paintFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  async function ensureModel(){
    if(model)return model;
    const {ModelCanvas}=await import('../../ui/model-canvas.mjs');
    if(model)return model;
    model=new ModelCanvas($('model'),{onPick:p=>{
      const hits=p?.candidates||[];const ids=[...new Set(hits.map(x=>String(x.node??x.id??x.nodeId??'')))].filter(id=>review?.output.coordinateRows.some(r=>String(r.nodeNumber)===id));
      $('pick-options').replaceChildren();
      if(ids.length===1)inspectNode(ids[0]);
      else if(ids.length>1){$('picked').textContent='Multiple projected nodes. Select exact node:';$('pick-options').innerHTML=ids.map(id=>'<button data-node-review="'+h(id)+'">'+h(id)+'</button>').join('');}
      else if(p?.element)$('picked').textContent=JSON.stringify({kind:'member',from:p.element.from??p.element.element?.from,to:p.element.to??p.element.element?.to,index:p.element.index},null,2);
    }});
    // Native pointer capture can lose its transient drag state during resize/scroll.
    // A stationary primary click remains a selection in the Pipeline viewport.
    const cv=$('model');let down=null,moved=false;
    cv.addEventListener('pointerdown',e=>{down=e.button===0?{x:e.clientX,y:e.clientY}:null;moved=false;});
    cv.addEventListener('pointermove',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>4)moved=true;});
    cv.addEventListener('pointercancel',()=>{down=null;moved=true;});
    cv.addEventListener('click',e=>{if(!down||moved||e.button!==0)return;const rect=cv.getBoundingClientRect();model.pick([e.clientX-rect.left,e.clientY-rect.top]);down=null;});
    return model;
  }
  async function ensureCad(){
    if(cadUi)return cadUi;
    const {mountCadControls}=await import('./cad-controls.mjs');
    if(cadUi)return cadUi;
    cadUi=mountCadControls($('cad-controls'),cadOptions);
    $('catalogue-controls').append(cadUi.catalogue);
    return cadUi;
  }
  function pause(){model?.observer?.disconnect();}
  async function refreshPane(){
    if(!visible)return;
    if(activePane==='cad'){
      const c=await ensureCad();if(!visible||activePane!=='cad')return;
      const v=get('cad-view');const wrap=$('cad-controls').querySelector('.wbp-cad-view'),kp=$('cad-keyplan');let split=$('cad-controls').querySelector('.wbp-split');
      if(v==='split'&&wrap&&!split){split=document.createElement('div');split.className='wbp-split';wrap.before(split);split.append(wrap,kp);}
      else if(v!=='split'&&split){split.before(wrap);$('cad-controls').after(kp);split.remove();}
      $('cad-controls').hidden=!['grade','split'].includes(v);$('cad-keyplan').hidden=!['keyplan','split'].includes(v);$('cad-sheet').hidden=v!=='sheet';
      if(v==='grade'||v==='split'){c.show();c.refreshReview();}
      if(['keyplan','split'].includes(v)){
        const token=revision,r=review,raw=get('table1'),mod=await keyplan();if(token!==revision||review!==r||!visible||activePane!=='cad'||!['keyplan','split'].includes(get('cad-view')))return;
        let pts=[],sheets=[];try{pts=r?r.output.table1Points:parseTable1(raw);sheets=r?r.output.sheets:groupPointsIntoSheets(pts);}catch(e){$('legend').textContent=e.message;}
        const rect=$('keyplan').getBoundingClientRect(),stamp=JSON.stringify([token,!!r,Math.round(rect.width),Math.round(rect.height)]);if(stamp===keyPlanStamp){/* current scene retained */}else{keyPlanStamp=stamp;const markers=r?r.output.combined.filter(p=>p.source==='marker'||(p.sources||[]).includes('marker')).map((p,i)=>({...p,markerIndex:i+1,markerCumulative:p.horizontal,markerLength:null})):[];
        $('legend').innerHTML=(r?'':'<b>Draft geometry · run validation before export</b>')+mod.buildKeyPlanLegendHtml(pts,sheets);
        mod.paintKeyPlanCanvas($('keyplan'),pts.map(p=>({...p})),sheets,$('tooltip'),markers);}
      }
      if(v==='sheet'&&!get('table1').trim()){$('sheet-panel').hidden=true;}else if(v==='sheet'){if(sheetSource===get('table1')&&!$('sheet-panel').hidden&&$('sheet-select').options.length)await renderSheet();else await openSheet();}
    }else if(activePane==='engineering'){await ensureCad();}
    else if(activePane==='model'){
      const m=await ensureModel();if(!visible||activePane!=='model'){m.observer?.disconnect();return;}m.observer?.observe($('model'));
      if(review&&renderedModel!==review){m.set([{side:'A',native:modelNative}],{projection:get('projection'),showComponents:false,showSupports:false,labels:$('labels').checked,interactionMode:get('model-gesture')});renderedModel=review;nodePage=0;renderNodeList();}else m.draw();
    }else if(activePane==='export'&&review&&renderedExport!==review){await renderExport(review);}
  }
  function renderNodeList(){
    const r=review?.output.coordinateRows||[],start=Math.min(Math.max(0,nodePage*100),Math.max(0,Math.floor((r.length-1)/100)*100));nodePage=start/100;
    $('model-summary').textContent=r.length+' review vertices · '+(modelNative?.elements.length??0)+' straight review edges';
    $('model-qualification').textContent=review?.exportAllowed?'Reviewed InputXML ready; engineering release HOLD.':'Source engineering / geometry HOLD.';
    $('node-prev').disabled=!start;$('node-next').disabled=start+100>=r.length;
    $('model-nodes').innerHTML=r.slice(start,start+100).map(x=>'<button style="display:block;width:100%;text-align:left" data-node-review="'+h(x.nodeNumber)+'">'+h(x.nodeNumber)+' · '+h(x.nodeName)+'</button>').join('');
  }
  function inspectNode(id){const row=review?.output.coordinateRows.find(r=>String(r.nodeNumber)===String(id));if(!row)throw Error('Node not found in current review');selectedNode=String(id);$('find-node').value=selectedNode;nodePage=Math.floor(review.output.coordinateRows.indexOf(row)/100);renderNodeList();$('model-nodes').querySelectorAll('[data-node-review]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.nodeReview===selectedNode)));$('picked').textContent=JSON.stringify(row,null,2);$('pick-options').replaceChildren();if(model){model.selected=[{side:'A',kind:'node',id:String(id),node:String(id)}];model.draw();}}
  async function selectPane(key){
    pause();activePane=key;root.querySelectorAll('[data-p-pane]').forEach(p=>p.hidden=p.dataset.pPane!==key);
    root.querySelectorAll('[data-p-tab]').forEach(b=>{b.setAttribute('aria-selected',String(b.dataset.pTab===key));b.tabIndex=b.dataset.pTab===key?0:-1;});
    await paintFrame();await refreshPane();
  }
  const subtabs=[...root.querySelectorAll('[data-p-tab]')];
  subtabs.forEach((b,i)=>{b.tabIndex=i===0?0:-1;b.addEventListener('click',()=>selectPane(b.dataset.pTab).catch(e=>tell(e.message)));b.addEventListener('keydown',e=>{let j;if(e.key==='ArrowRight')j=(i+1)%subtabs.length;else if(e.key==='ArrowLeft')j=(i+subtabs.length-1)%subtabs.length;else if(e.key==='Home')j=0;else if(e.key==='End')j=subtabs.length-1;else return;e.preventDefault();subtabs[j].focus();subtabs[j].click();});});
  root.querySelectorAll('[data-input-section]').forEach(b=>b.onclick=()=>root.querySelectorAll('[data-input-page]').forEach(p=>p.hidden=p.dataset.inputPage!==b.dataset.inputSection));

  const btn=(k,fn)=>$(k).addEventListener('click',()=>{try{Promise.resolve(fn()).catch(e=>tell(e.message||String(e)));}catch(e){tell(e.message||String(e));}});
  const invalidate=({keepList=false}={})=>{revision++;keyPlanStamp='';if(!keepList){listEpoch++;pendingList=null;}selectedNode=null;selectedSheetPoint=null;sheetProposal=null;sheetScreen=[];delete $('sheet-canvas').dataset.renderedRevision;sheetSource=null;$('sheet-delete').disabled=true;$('sheet-apply').disabled=true;$('sheet-info').textContent='Source changed; select current point.';if(undoAfter!==get('table1')){undoText=null;undoAfter=null;$('sheet-undo').disabled=true;}stopJob();review=null;modelNative=null;$('common-review').replaceChildren();renderedModel=null;renderedExport=null;cadUi?.invalidate();cadUi?.markSourceChanged();if(model)model.set([],{selected:[]});$('picked').textContent='Source changed; run again.';$('model-nodes').textContent='';$('model-summary').textContent='Source changed; run again.';$('model-qualification').textContent='HOLD';$('legend').textContent='Source changed; run again.';const key=$('keyplan');key.__pipeline3dKeyPlanCleanup?.();key.getContext('2d')?.clearRect(0,0,key.width,key.height);for(const k of ['global-out','coordinate-out','t2x-out','t3x-out','xml','warnings'])$(k).textContent='Inputs changed; rerun.';for(const k of ['graph2','graph3']){$(k).hidden=true;$(k).removeAttribute('src');}graphUrls.forEach(URL.revokeObjectURL);graphUrls=[];$('artifact-out').textContent='Inputs changed; rerun to regenerate source evidence.';for(const k of ['download-coordinate','download-evidence','download-xml','use-xml','download-uxml'])$(k).disabled=true;$('gate').textContent='HOLD — inputs changed; rerun source generator before export.';scheduleRefresh();};
  const get=k=>$(k).value;
  const set=(k,v)=>{$(k).value=String(v??'');};
  const exportFile=(filename,data,mime='text/plain')=>{
    if(download)return download(filename,data,mime);
    const url=URL.createObjectURL(new Blob([data],{type:mime})),a=root.ownerDocument.createElement('a');a.href=url;a.download=filename;root.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const cadOptions={
    getMode:()=>get('mode'),readLegacy:()=>get('table2'),
    readRaw:()=>Object.fromEntries(['table2a','table3a','table3b','table3c'].map(k=>[k,get(k)])),
    writeRaw:raw=>{for(const k of ['table2a','table3a','table3b','table3c'])set(k,raw[k]);set('mode','profile');invalidate();},
    getReview:()=>review,download:exportFile,tell,onCatalogue:bundle=>{catalogueReview=bundle;invalidate();}
  };
  const editorRead=k=>{const start=editorPage[k]*pageSize;const page=[...$(k+'-editor').querySelectorAll('tbody tr')].map(tr=>[...tr.querySelectorAll('[data-cell]')].map(input=>input.value));rows[k].splice(start,page.length,...page);return rows[k];};
  
  function drawEditor(k){const ed=$(k+'-editor');const count=rows[k].length;editorPage[k]=Math.max(0,Math.min(editorPage[k],Math.ceil(count/pageSize)-1));const start=editorPage[k]*pageSize;
    ed.innerHTML='<div class="wbp-flex"><button data-page="-1" '+(start?'':'disabled')+'>Previous</button><span>Rows '+(start+1)+'–'+Math.min(start+pageSize,count)+' of '+count+'</span><button data-page="1" '+(start+pageSize<count?'':'disabled')+'>Next</button></div><div class="wbp-scroll">'+renderRows(headers[k],rows[k].slice(start,start+pageSize))+'</div>';}
  function rawToEditor(k){
    const raw=get(k).split(/\r?\n/).filter(l=>l.trim());
    if(raw.length&&/^(Horizontal|Marker)/i.test(raw[0]))raw.shift();
    rows[k]=raw.map(l=>l.split('\t').map(x=>x.trim()));if(rows[k].some(r=>r.length!==headers[k].length)){tell('Raw table contains alternate format; retain raw input, editor conversion not applied.');rows[k]=[headers[k].map(()=> '')];}
    if(!rows[k].length)rows[k]=[headers[k].map(()=> '')];dirty[k]=false;editorPage[k]=0;drawEditor(k);
  }
  function commitEditor(k){
    rows[k]=editorRead(k);const filled=rows[k].filter(r=>r.some(v=>v.trim()));
    if(k==='table2'&&filled.some(r=>r.some(v=>!v.trim()||!Number.isFinite(Number(v)))))throw new Error('Table 2 has incomplete/nonfinite row');
    if(k==='table3'&&filled.some(r=>!r[0].trim()||r.slice(1).some(v=>!v.trim()||!Number.isFinite(Number(v)))))throw new Error('Table 3 has incomplete marker or distance');
    set(k,[headers[k].join('\t'),...filled.map(r=>r.join('\t'))].join('\n'));if(k==='table2'&&ocrWitness?.proposals&&JSON.stringify(filled)===JSON.stringify(ocrWitness.proposals.map(r=>[String(r.horizontal),String(r.elevation)])))ocrWitness.table2Text=get(k);dirty[k]=false;invalidate();
  }
  for(const k of ['table2','table3']){
    drawEditor(k);
    const ed=$(k+'-editor');
    ed.addEventListener('input',()=>{dirty[k]=true;invalidate();});
    ed.addEventListener('click',e=>{const pg=e.target.closest?.('[data-page]');if(pg){editorRead(k);editorPage[k]+=Number(pg.dataset.page);drawEditor(k);return;}const target=e.target.closest?.('[data-del-row]');if(!target)return;rows[k]=editorRead(k);rows[k].splice(editorPage[k]*pageSize+Number(target.dataset.delRow),1);if(!rows[k].length)rows[k]=[headers[k].map(()=> '')];dirty[k]=true;drawEditor(k);invalidate();});
    btn(k+'-add',()=>{rows[k]=editorRead(k);rows[k].push(headers[k].map(()=>''));editorPage[k]=Math.floor((rows[k].length-1)/pageSize);dirty[k]=true;drawEditor(k);invalidate();});
    btn(k+'-apply',()=>{commitEditor(k);tell('Applied reviewed '+k+' rows.');});
    btn(k+'-read',()=>{rawToEditor(k);invalidate();});
    $(k).addEventListener('input',()=>{rawToEditor(k);invalidate();});
  }
  root.querySelectorAll('[data-eng],[data-p="radius-default"],[data-p="authority"],[data-p="table1"],[data-p="mode"],[data-p="basis"],[data-p="frame2"],[data-p="frame3"],[data-p="table2a"],[data-p="table3a"],[data-p="table3b"],[data-p="table3c"],[data-p="paste2"],[data-p="paste3"],[data-p="extra"]').forEach(e=>e.addEventListener('input',invalidate));
  $('ocr-file').addEventListener('change',()=>{ocrProposal=null;ocrWitness=null;$('ocr-use').disabled=true;set('ocr-text','');$('ocr-review').textContent='Choose Scan locally.';invalidate();});
  $('ocr-text').addEventListener('input',()=>{ocrProposal=null;$('ocr-use').disabled=true;invalidate();});
  btn('ocr-scan',async()=>{invalidate();ocrProposal=null;ocrWitness=null;$('ocr-use').disabled=true;const file=$('ocr-file').files[0];if(!file)throw new Error('Choose a PNG or JPEG image for local OCR');tell('Scanning via local Tesseract…');const token=revision;const scanned=await (await core()).requestPipelineOcr(file);if(token!==revision||$('ocr-file').files[0]!==file)throw new Error('OCR selection changed, stale scan discarded');ocrWitness=scanned;set('ocr-text',ocrWitness.text);$('ocr-review').textContent='Recognized raw text; click Propose after review. Source SHA '+ocrWitness.sourceSha;tell('OCR text available for explicit review; no table changed.');});
  btn('ocr-propose',async()=>{invalidate();const token=revision,raw=get('ocr-text');const mod=await core();if(token!==revision||raw!==get('ocr-text'))return;ocrProposal=mod.proposePipelineOcrTable2(raw);$('ocr-review').textContent=JSON.stringify({rows:ocrProposal.rows,warnings:ocrProposal.warnings},null,2);$('ocr-use').disabled=false;tell('OCR proposals only. Stage and explicitly apply after reviewing every row.');});
  btn('ocr-use',()=>{if(!ocrProposal)throw new Error('Propose OCR rows first');rows.table2=ocrProposal.rows.map(r=>[String(r.horizontal),String(r.elevation)]);dirty.table2=true;editorPage.table2=0;drawEditor('table2');ocrWitness={...ocrWitness,reviewedText:get('ocr-text'),proposals:ocrProposal.rows,warnings:ocrProposal.warnings,authority:'OCR_REVIEW_ONLY'};invalidate();tell('Staged OCR rows in editor only. Review and click Apply reviewed table.');});
  btn('sample',()=>{listWitness=null;ocrWitness=null;$('list-witness').textContent='No LIST evidence for this source.';set('mode','legacy');set('table1',SAMPLE_TABLE_1);set('table2',SAMPLE_TABLE_2);set('table3',SAMPLE_TABLE_3);rawToEditor('table2');rawToEditor('table3');invalidate();tell('Loaded upstream three-table sample. Engineering fields remain unset.');});
  function parseLists(){
    const epoch=++listEpoch,source={table1Text:get('table1'),table2Paste:get('paste2'),table3Paste:get('paste3'),coordinateBasis:get('basis'),frameIndex2:get('frame2'),frameIndex3:get('frame3')};
    const promise=(async()=>{const mod=await core();const raw=mod.parseListPastes(source);if(epoch!==listEpoch)return false;
      const profileRaw=Object.fromEntries(['table2a','table3a','table3b','table3c'].map(k=>[k,raw[k]]));
      listWitness={...source,profileRaw,frames:raw.frames,warnings:raw.table2Warnings};ocrWitness=null;
      $('list-witness').textContent=JSON.stringify({frames:raw.frames,warnings:raw.table2Warnings},null,2);
      for(const k of Object.keys(profileRaw))set(k,profileRaw[k]);set('mode','profile');invalidate({keepList:true});tell('Parsed source LIST. Review raw profile tables, then Run.');return true;
    })();pendingList=promise;promise.finally(()=>{if(pendingList===promise)pendingList=null;}).catch(()=>{});return promise;
  }
  btn('parse-list',parseLists);
  btn('multi',async()=>{invalidate();set('table1',SAMPLE_TABLE_1_MULTISHEET);set('paste2',SAMPLE_TABLE_2_PASTE_MULTISHEET);set('paste3',SAMPLE_TABLE_3_PASTE_MULTISHEET);if(await parseLists())tell('Loaded upstream multi-sheet source LIST sample. Raw profile editable; engineering remains unset.');});
  async function renderSheet(){
    const token=revision,source=get('table1'),all=parseTable1(source),sheets=groupPointsIntoSheets(all),idx=Number(get('sheet-select'))||0,sh=sheets[idx];sheetPoints=sh?all.slice(sh.startIndex,sh.endIndex+1):[];
    const {paintLocalSheetCanvas}=await previews();if(token!==revision||source!==get('table1')||!visible||activePane!=='cad'||get('cad-view')!=='sheet'||idx!==(Number(get('sheet-select'))||0))return;const v=paintLocalSheetCanvas($('sheet-canvas'),sheetPoints,null,selectedSheetPoint,sheetView);sheetScreen=v?.screenPoints||[];$('sheet-canvas').dataset.renderedRevision=String(token);
    $('sheet-info').textContent=selectedSheetPoint?'Source row '+(selectedSheetPoint.lineIndex+1)+': '+selectedSheetPoint.rawLine:'Click a point to inspect its raw source row.';
    $('sheet-delete').disabled=!selectedSheetPoint;
  }
  async function openSheet(){sheetView={zoom:1,panX:0,panY:0};sheetSource=get('table1');const all=parseTable1(sheetSource),sheets=groupPointsIntoSheets(all);$('sheet-panel').hidden=false;$('sheet-select').innerHTML=sheets.map((s,i)=>'<option value="'+i+'">Sheet '+(i+1)+' ('+(s.endIndex-s.startIndex+1)+' pts)</option>').join('');selectedSheetPoint=null;await renderSheet();}
  btn('sheets',async()=>{set('cad-view','sheet');await selectPane('cad');});btn('sheet-close',()=>selectPane('input'));
  $('sheet-select').addEventListener('change',()=>{sheetView={zoom:1,panX:0,panY:0};selectedSheetPoint=null;sheetProposal=null;$('sheet-apply').disabled=true;renderSheet().catch(e=>tell(e.message));});
  btn('sheet-fit',()=>{sheetView={zoom:1,panX:0,panY:0};return renderSheet();});
  const sheetCanvas=$('sheet-canvas');
  sheetCanvas.addEventListener('pointerdown',e=>{if(e.button!==1&&!(e.button===0&&(get('sheet-gesture')==='pan'||e.altKey)))return;sheetDrag={x:e.clientX,y:e.clientY,panX:sheetView.panX,panY:sheetView.panY};sheetDragged=true;sheetCanvas.setPointerCapture(e.pointerId);e.preventDefault();});
  sheetCanvas.addEventListener('pointermove',e=>{if(!sheetDrag)return;sheetView.panX=sheetDrag.panX+e.clientX-sheetDrag.x;sheetView.panY=sheetDrag.panY+e.clientY-sheetDrag.y;scheduleRefresh();});
  for(const event of ['pointerup','pointercancel'])sheetCanvas.addEventListener(event,()=>{sheetDrag=null;setTimeout(()=>sheetDragged=false,0);});
  sheetCanvas.addEventListener('wheel',e=>{e.preventDefault();const r=sheetCanvas.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,next=Math.max(.2,Math.min(50,sheetView.zoom*Math.exp(Math.max(-200,Math.min(200,-e.deltaY))*.002))),factor=next/sheetView.zoom;sheetView.panX=x-(x-sheetView.panX)*factor;sheetView.panY=y-(y-sheetView.panY)*factor;sheetView.zoom=next;scheduleRefresh();},{passive:false});
  sheetCanvas.addEventListener('dblclick',()=>$('sheet-fit').click());sheetCanvas.addEventListener('keydown',e=>{if(e.key==='Escape'){selectedSheetPoint=null;sheetProposal=null;$('sheet-apply').disabled=true;scheduleRefresh();}});
  $('sheet-canvas').addEventListener('click',e=>{
    if(sheetDragged||get('sheet-gesture')==='pan')return;const cv=$('sheet-canvas'),b=cv.getBoundingClientRect(),dpr=globalThis.devicePixelRatio||1,x=(e.clientX-b.left)*cv.width/(b.width*dpr),y=(e.clientY-b.top)*cv.height/(b.height*dpr);
    const best=sheetScreen.map(p=>[p,Math.hypot(p.sx-x,p.sy-y)]).sort((a,b)=>a[1]-b[1])[0];
    sheetProposal=null;$('sheet-apply').disabled=true;selectedSheetPoint=best&&best[1]<20?(best[0].point??best[0].data??sheetPoints.find(p=>p.lineIndex===best[0].lineIndex)??best[0]):null;renderSheet();
  });
  btn('sheet-delete',()=>{if(!selectedSheetPoint||sheetSource!==get('table1')||!Number.isInteger(selectedSheetPoint.lineIndex))throw Error('Select an exact current source row');
    const source=get('table1'),lines=source.split(/\r?\n/),i=selectedSheetPoint.lineIndex;
    if(lines[i]!==selectedSheetPoint.rawLine)throw Error('Source row changed; select again');
    const ending=source.includes('\r\n')?'\r\n':'\n';lines.splice(i,1);sheetProposal={source,after:lines.join(ending)};$('sheet-info').textContent='Preview: remove row '+(i+1)+' · '+selectedSheetPoint.rawLine;$('sheet-apply').disabled=false;});
  btn('sheet-apply',()=>{if(!sheetProposal||sheetProposal.source!==get('table1'))throw Error('Stale deletion preview');undoText=get('table1');set('table1',sheetProposal.after);undoAfter=get('table1');$('sheet-undo').disabled=false;invalidate();openSheet();tell('Removed one source row from draft; Undo available.');});
  btn('sheet-undo',()=>{if(undoText===null)return;if(get('table1')!==undoAfter)throw Error('Sheet changed since deletion; undo held');set('table1',undoText);undoText=null;undoAfter=null;$('sheet-undo').disabled=true;invalidate();openSheet();});
  const outputTextFor=(k,out)=>({'global-out':out.table1OutputText,'coordinate-out':out.coordinateText,'t2x-out':out.table2XText||out.table2Text,'t3x-out':out.table3XText||out.table3Text})[k];
  for(const k of ['global-out','coordinate-out','t2x-out','t3x-out'])$(k).addEventListener('click',e=>{const b=e.target.closest('[data-out-page]');if(b&&review)$(k).innerHTML=renderOutputTable(outputTextFor(k,review.output),100,Number(b.dataset.outPage));});
  function graph(k,svg){const image=$(k);if(!/^\s*<svg\b/.test(svg)){image.hidden=true;return;}const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));graphUrls.push(url);image.src=url;image.hidden=false;}
  function generate(input,token){
    if(typeof Worker==='undefined')return core().then(c=>{const r=c.buildPipelineReview(input);return {review:r,native:c.buildReviewCanvasModel(r.output)};});
    return new Promise((resolve,reject)=>{
      const w=new Worker(new URL('./review-worker.mjs',import.meta.url),{type:'module'});job=w;jobResolve=resolve;
      w.onmessage=({data:r})=>{if(job!==w||token!==revision)return;jobResolve=null;stopJob();r.error?reject(Error(r.error)):resolve(r);};
      w.onerror=e=>{if(job!==w||token!==revision)return;jobResolve=null;stopJob();reject(Error(e.message||'Pipeline worker failed'));};
      w.postMessage({input,token});
    });
  }
  btn('cancel-run',()=>{invalidate();tell('Cancelled review. Inputs retained.');});
  btn('run',async()=>{
    if(pendingList&&!(await pendingList))throw Error('LIST input changed; parse again');invalidate();for(const k of ['table2','table3'])if(get('mode')==='legacy'&&dirty[k])throw new Error('Apply reviewed '+k+' changes before running.');
    const engineeringValues=Object.fromEntries([...root.querySelectorAll('[data-eng]')].map(e=>[e.dataset.eng,e.value]));
    let engineeringExtra={};if(get('extra').trim()){engineeringExtra=JSON.parse(get('extra'));if(!engineeringExtra||Array.isArray(engineeringExtra)||typeof engineeringExtra!=='object')throw new Error('Engineering JSON must be an object');}
    const token=revision;const input={scopedProfile:createScopedProfile('pipeline',get('radius-default')==='5'?{}:{bendRadiusD:get('radius-default')}),mode:get('mode'),table1Text:get('table1'),table2Text:get('table2'),table3Text:get('table3'),profileRaw:Object.fromEntries(['table2a','table3a','table3b','table3c'].map(k=>[k,get(k)])),engineeringValues,sourceReference:get('authority'),engineeringExtra,listSourceEvidence:listWitness&&listWitness.table2Paste===get('paste2')&&listWitness.table3Paste===get('paste3')&&listWitness.coordinateBasis===get('basis')&&String(listWitness.frameIndex2)===get('frame2')&&String(listWitness.frameIndex3)===get('frame3')?listWitness:null,ocrSourceEvidence:ocrWitness,catalogueBundle:catalogueReview?.bundle,catalogueWitness:catalogueReview?.witness};
    $('run').disabled=true;tell('Generating and validating in background…');$('cancel-run').disabled=false;
    try{const r=await generate(input,token);if(token!==revision||!r)return;review=r.review;modelNative=r.native;}finally{if(token===revision){$('run').disabled=false;$('cancel-run').disabled=true;}}
    if(token!==revision)return;
    const out=review.output;if(activePane==='cad')cadUi?.refreshReview();
    $('download-coordinate').disabled=false;$('download-evidence').disabled=false;
    for(const k of ['download-xml','use-xml','download-uxml'])$(k).disabled=!review.exportAllowed||((k!=='download-xml')&&!onUseXml);
    tell('Generated '+out.coordinateRows.length+' review vertices. '+(review.exportAllowed?'Source XML ready.':'Source InputXML and UXML export HOLD.'));
    if(visible){if(activePane==='input')await selectPane('model');else await refreshPane();}
  });
  async function renderExport(current){
    const out=current.output;const mod=await core(),p=await previews();if(review!==current||activePane!=='export'||!visible)return;

    $('global-out').innerHTML=renderOutputTable(out.table1OutputText);
    $('coordinate-out').innerHTML=renderOutputTable(out.coordinateText);
    $('t2x-out').innerHTML=renderOutputTable(out.table2XText||out.table2Text);
    $('t3x-out').innerHTML=renderOutputTable(out.table3XText||out.table3Text);
    graphUrls.forEach(URL.revokeObjectURL);graphUrls=[];
    graph('graph2',p.createTable2XSVG(h(out.table2XText||'')));graph('graph3',p.createTable3XSVG(h(out.table3XText||'')));
    const warnings=[...review.warnings,...review.blockers,...review.localBlockers];
    $('warn-title').textContent='Warning Log ('+warnings.length+')';
    $('warnings').textContent=warnings.map(w=>(w.code||w.blockerCode||'WARNING')+': '+(w.message||w.sources?.join(', ')||'')).join('\n')||'No reported warnings.';
    renderReviewPanel($('common-review'),adaptReview('pipeline',current,{profile:current.scopedProfile,revision}),{onSelect:ref=>{if(ref.kind==='node'&&current.output.coordinateRows.some(r=>String(r.nodeNumber)===ref.id))selectPane('model').then(()=>inspectNode(ref.id)).catch(e=>tell(e.message));}});
    $('gate').textContent=review.exportAllowed?'Source InputXML gate READY (review approval, not solver acceptance).':'HOLD: source writer / geometry qualification not ready. No CII/UXML fabricated for missing engineering properties.';
    $('xml').textContent=review.exportAllowed?out.xmlText:'No authorized InputXML.';
    const artifacts=mod.reviewArtifacts(current);
    $('artifact-out').innerHTML='<table><thead><tr><th>Source file</th><th>Role</th><th>Export</th></tr></thead><tbody>'+artifacts.map((a,i)=>'<tr><td>'+h(a.name)+'</td><td>'+h(a.role)+'</td><td><button data-artifact="'+i+'">Download</button></td></tr>').join('')+'</tbody></table>';
    $('artifact-out').querySelectorAll('[data-artifact]').forEach(b=>b.addEventListener('click',()=>{if(!review)throw new Error('Run review first');const a=artifacts[Number(b.dataset.artifact)];exportFile(a.name,a.text,a.mime);}));
    renderedExport=current;
  }
  $('cad-view').addEventListener('change',()=>refreshPane().catch(e=>tell(e.message)));
  btn('cad-fit',()=>{keyPlanStamp='';if(['grade','split'].includes(get('cad-view')))cadUi?.fit();if(get('cad-view')==='sheet')sheetView={zoom:1,panX:0,panY:0};return refreshPane();});
  $('projection').addEventListener('change',()=>{if(model&&review){model.set([{side:'A',native:modelNative}],{projection:get('projection'),showComponents:false,showSupports:false,labels:$('labels').checked,selected:model.selected,interactionMode:get('model-gesture')});}});
  $('labels').addEventListener('change',()=>{if(model){model.label=$('labels').checked;model.draw();}});btn('fit',()=>model?.fit());
  btn('node-find',()=>inspectNode(get('find-node').trim()));btn('node-prev',()=>{nodePage--;renderNodeList();});btn('node-next',()=>{nodePage++;renderNodeList();});$('model-nodes').addEventListener('click',e=>{const b=e.target.closest('[data-node-review]');if(b)inspectNode(b.dataset.nodeReview);});
  btn('full-keyplan',()=>{const el=$('keyplan');if(el.ownerDocument.fullscreenElement)el.ownerDocument.exitFullscreen?.();else el.requestFullscreen?.();});
  btn('download-draft',()=>exportFile('pipeline-source-draft.json',JSON.stringify({schema:'CiiWorkbench.PipelineDraft.v1',mode:get('mode'),sourceTables:Object.fromEntries(['table1','table2','table3','table2a','table3a','table3b','table3c','paste2','paste3'].map(k=>[k,get(k)])),unappliedEditableRows:Object.fromEntries(['table2','table3'].map(k=>[k,editorRead(k)])),dirty:{...dirty},coordinateBasis:get('basis'),frame2:get('frame2'),frame3:get('frame3'),engineeringValues:Object.fromEntries([...root.querySelectorAll('[data-eng]')].map(e=>[e.dataset.eng,e.value])),sourceReference:get('authority'),radiusDefault:get('radius-default'),extra:get('extra'),sourceAuthority:'DRAFT_ONLY'},null,2),'application/json'));
  btn('save-draft-top',()=>$('download-draft').click());
  $('open-draft').addEventListener('change',async()=>{try{const f=$('open-draft').files[0];if(!f||f.size>40_000_000)throw Error('Draft missing or exceeds 40MB');const token=revision,d=JSON.parse(await f.text());if(token!==revision||$('open-draft').files[0]!==f)throw Error('Draft load superseded');
    const keys=['table1','table2','table3','table2a','table3a','table3b','table3c','paste2','paste3'];if(d.schema!=='CiiWorkbench.PipelineDraft.v1'||!['legacy','profile'].includes(d.mode)||keys.some(k=>typeof d.sourceTables?.[k]!=='string'||d.sourceTables[k].length>5_000_000))throw Error('Invalid draft schema/source tables');
    for(const k of ['table2','table3'])if(!Array.isArray(d.unappliedEditableRows?.[k])||d.unappliedEditableRows[k].some(r=>!Array.isArray(r)||r.length!==headers[k].length||r.some(v=>typeof v!=='string')))throw Error('Invalid draft editor rows');
    listWitness=null;ocrWitness=null;catalogueReview=null;for(const k of keys)set(k,d.sourceTables[k]);set('mode',d.mode);set('basis',d.coordinateBasis||'auto');set('frame2',d.frame2??0);set('frame3',d.frame3??0);set('authority',d.sourceReference??'');set('radius-default',d.radiusDefault??5);set('extra',d.extra??'');root.querySelectorAll('[data-eng]').forEach(e=>e.value=d.engineeringValues?.[e.dataset.eng]??'');
    for(const k of ['table2','table3']){rows[k]=d.unappliedEditableRows[k];dirty[k]=d.dirty?.[k]===true;editorPage[k]=0;drawEditor(k);}invalidate();tell('Draft restored; source authority and geometry require fresh review.');}catch(e){tell(e.message);}finally{$('open-draft').value='';}});
  btn('focus-canvas',()=>{const focus=shell.dataset.focus!=='true';shell.dataset.focus=String(focus);$('focus-canvas').setAttribute('aria-pressed',String(focus));scheduleRefresh();});
  btn('issues',()=>{const issues=review?[...review.warnings,...review.blockers,...review.localBlockers]:[];const map=new Map();for(const w of issues){const key=(w.code||w.blockerCode||'WARNING')+': '+(w.message||w.sources?.join(', ')||'');const entry=map.get(key)||{count:0,w};entry.count++;map.set(key,entry);} $('issues-content').innerHTML=map.size?[...map].map(([k,{count,w}])=>'<p>'+h(k)+(count>1?' ×'+count:'')+' <button data-issue-code="'+h(w.code||w.blockerCode||'')+'">Review source</button></p>').join(''):'<p>No current reviewed findings. Run validation.</p>';$('issues-dialog').showModal();});btn('issues-close',()=>$('issues-dialog').close());$('issues-content').addEventListener('click',e=>{const b=e.target.closest('[data-issue-code]');if(!b)return;$('issues-dialog').close();const code=b.dataset.issueCode;if(/GRADE|grade|TABLE_2|table2/i.test(code))selectPane('input').then(()=>root.querySelector('[data-input-section=t2]').click());else if(/MARKER|table3/i.test(code))selectPane('input').then(()=>root.querySelector('[data-input-section=t3]').click());else if(/TRANSFORM|STATION|ROUTE/i.test(code))selectPane('input').then(()=>root.querySelector('[data-input-section=t1]').click());else selectPane('engineering');});
  $('pick-options').addEventListener('click',e=>{const b=e.target.closest('[data-node-review]');if(b)inspectNode(b.dataset.nodeReview);});
  $('model').addEventListener('keydown',e=>{const r=review?.output.coordinateRows||[];if(!r.length)return;const i=r.findIndex(x=>String(x.nodeNumber)===selectedNode);let j;if(e.key==='Home')j=0;else if(e.key==='End')j=r.length-1;else if(e.key==='PageUp')j=Math.max(0,i-1);else if(e.key==='PageDown')j=Math.min(r.length-1,i+1);else if(e.key==='Escape'){selectedNode=null;model.selected=[];model.draw();$('picked').textContent='Select a node.';return;}else return;e.preventDefault();inspectNode(r[j].nodeNumber);});
  btn('focus-node',()=>{if(!selectedNode||!model)throw Error('Select a node first');model.focus('A',selectedNode);});$('model-gesture').addEventListener('change',()=>{if(model)model.interactionMode=get('model-gesture');});
  resize.observe($('cad-controls'));resize.observe($('keyplan'));resize.observe($('sheet-canvas'));
  btn('download-coordinate',()=>{if(!review)throw new Error('Run review first');exportFile('pipeline-coordinate-tab.tsv',review.output.coordinateText,'text/tab-separated-values');});
  btn('download-evidence',async()=>{const current=review,mod=await core();if(!current||current!==review)throw Error('Stale review');exportFile('pipeline-review.json',JSON.stringify(mod.reviewEvidence(current),null,2),'application/json');});
  btn('download-xml',async()=>{const current=review,mod=await core();if(current!==review)throw Error('Stale review');exportFile('pipeline-3d-model.xml',mod.getReviewedXml(current),'application/xml');});
  const sendReviewed=async exportUxml=>{const current=review,mod=await core();if(current!==review)throw Error('Stale review');return mod.sendPipelineToConverter(onUseXml,current,{exportUxml});};
  btn('use-xml',()=>sendReviewed(false));btn('download-uxml',()=>sendReviewed(true));
  return {setVisible(value){visible=value;if(!visible)pause();else refreshPane().catch(e=>tell(e.message));},dispose(){resize.disconnect();cancelAnimationFrame(refreshFrame);stopJob();pause();graphUrls.forEach(URL.revokeObjectURL);$('keyplan').__pipeline3dKeyPlanCleanup?.();}};

}
