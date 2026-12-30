import {
  buildPipelineReview, getReviewedXml, reviewEvidence, reviewArtifacts, buildReviewCanvasModel, sendPipelineToConverter, requestPipelineOcr, proposePipelineOcrTable2,
  parseListPastes, parseTable1, groupPointsIntoSheets,
  PIPELINE_ENGINEERING_FIELD_DEFINITIONS as FIELDS,
  SAMPLE_TABLE_1,SAMPLE_TABLE_2,SAMPLE_TABLE_3,SAMPLE_TABLE_1_MULTISHEET,
  SAMPLE_TABLE_2_PASTE_MULTISHEET,SAMPLE_TABLE_3_PASTE_MULTISHEET
} from './core.mjs';
import {paintKeyPlanCanvas,buildKeyPlanLegendHtml} from './source/tabs/pipeline-3d-model/pipeline-3d-model-keyplan.js';
import {paintLocalSheetCanvas,createTable2XSVG,createTable3XSVG} from './source/tabs/pipeline-3d-model/pipeline-3d-model-preview.js';
import {mountCadControls} from './cad-controls.mjs';
import {ModelCanvas} from '../../ui/model-canvas.mjs';

const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const cap=s=>s.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/^./,x=>x.toUpperCase());
const headers={table2:['Horizontal (m)','Grade Elevation (m)'],table3:['Marker / Node Name','Segment Length (m)','Horizontal Distance (m)']};
const renderRows=(head,rows)=>'<table><thead><tr><th>#</th>'+head.map(x=>'<th>'+h(x)+'</th>').join('')+'<th>Actions</th></tr></thead><tbody>'+rows.map((row,i)=>'<tr><td>'+(i+1)+'</td>'+head.map((_,j)=>'<td><input aria-label="'+h(head[j])+' row '+(i+1)+'" data-cell value="'+h(row[j]??'')+'"></td>').join('')+'<td><button type="button" data-del-row="'+i+'">−</button></td></tr>').join('')+'</tbody></table>';
function renderOutputTable(text,max=300){
  const rows=String(text||'').split(/\r?\n/).filter(Boolean).map(l=>l.split('\t'));
  if(!rows.length)return '<p class="muted">No derived rows.</p>';
  return '<div class="wbp-scroll"><table><thead><tr>'+rows[0].map(c=>'<th>'+h(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.slice(1,max+1).map(row=>'<tr>'+row.map(c=>'<td>'+h(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(rows.length>max+1?'<p>Showing '+max+' of '+(rows.length-1)+'; TSV contains all rows.</p>':'');
}
function fieldHtml(key,def){
  const label=h(cap(key)+(def.unit?' ('+def.unit+')':''));
  if(key==='profileId')return '<label>'+label+'<select data-eng="'+key+'"><option value="">Select explicit profile</option>'+['normal-metallic','asme-b31.4','gre'].map(x=>'<option>'+x+'</option>').join('')+'</select></label>';
  if(def.valueType==='boolean')return '<label>'+label+'<select data-eng="'+key+'"><option value="">Not supplied</option><option value="true">True</option><option value="false">False</option></select></label>';
  return '<label>'+label+'<input data-eng="'+h(key)+'" '+(def.valueType==='number'?'type="number" step="any"':'type="text"')+'></label>';
}
const mainFields=['profileId','jobName','issueNo','caesarVersion','branchName','lineNo','outsideDiameterMm','wallThickness','materialNumber','corrosionAllowance','insulationThickness','insulationDensity','fluidDensity','hydroPressure',...Array.from({length:9},(_,i)=>'pressure'+(i+1)),...Array.from({length:9},(_,i)=>'temperature'+(i+1))];
function makeStyle(){return `<style>
.wbp{display:grid;gap:12px;min-width:0}.wbp .wbp-card{border:1px solid var(--border,#334155);background:var(--panel,#101a2b);border-radius:8px;padding:12px;min-width:0}.wbp .wbp-grid{display:grid;grid-template-columns:minmax(320px,1fr) minmax(420px,1.25fr);gap:10px;min-width:0;align-items:start}.wbp .wbp-flex{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:7px 0}.wbp textarea{width:100%;box-sizing:border-box;min-height:115px;padding:7px;font-family:monospace;white-space:pre;color:var(--text,#e2e8f0);background:var(--bg,#0b1220);border:1px solid var(--border,#334155);border-radius:5px}.wbp table{width:100%;border-collapse:collapse;font-size:12px;min-width:0}.wbp th,.wbp td{border:1px solid var(--border,#334155);padding:5px;text-align:left}.wbp td input{width:100%;min-width:75px;box-sizing:border-box}.wbp .wbp-scroll{max-height:280px;overflow:auto}.wbp .wbp-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:7px}.wbp label{display:flex;flex-direction:column;gap:3px;min-width:0}.wbp .wbp-note{padding:8px;background:#332608;color:#ffe3a3;border-radius:5px;margin:6px 0}.wbp canvas{display:block;width:100%;height:340px;background:#0b1220;border:1px solid #334155;border-radius:5px}.wbp .wbp-tip{position:fixed;display:none;pointer-events:none;white-space:pre-line;background:#0b1220;color:#e2e8f0;padding:7px;z-index:1001}.wbp .wbp-preview{border:1px solid #334155;padding:8px;margin:7px 0}.wbp pre{white-space:pre-wrap;word-break:break-word;max-height:260px;overflow:auto}.wbp [hidden]{display:none!important}.wbp .wbp-out{min-width:0}.wbp img{width:100%;height:auto;background:#0f172a}.wbp .muted{opacity:.8}.wbp details{margin:12px 0}.wbp button:disabled{opacity:.5;cursor:not-allowed}.wbp .wbp-status{padding:6px;color:#9cd5ff}@media(max-width:950px){.wbp .wbp-grid{grid-template-columns:1fr}}
</style>`;}
function markup(){return makeStyle()+`<div class="wbp">
<div class="wbp-card"><h2>Pipeline 3D Model</h2><p>Native port of the source three-table and multi-sheet profile pipeline. Z is generated from Table 2 grade elevation; Table 3 labels/depth text are not an independent Z authority. No network or iframe.</p>
<div class="wbp-flex"><button data-p="sample">Load source sample</button><button data-p="multi">Load multi-sheet LIST sample</button><label>Geometry source<select data-p="mode"><option value="legacy">Three reviewed tables</option><option value="profile">LIST-derived profile (2A, 3A/B/C)</option></select></label><button data-p="run">Run / validate</button></div>
<div class="wbp-status" data-p="status" role="status">Ready for input.</div></div>
<div class="wbp-grid"><section class="wbp-card">
<h3>Table 1 · local coordinates and sheet transforms</h3><p>Point, X, Y, Z, origin global X/Y/Z and angle in degrees. Tables in metres; output model in mm. Supports source AutoCAD point blocks.</p>
<textarea data-p="table1" aria-label="Table 1 source coordinates"></textarea><div class="wbp-flex"><button data-p="sheets">Preview / edit sheets</button></div>
<div class="wbp-preview" data-p="sheet-panel" hidden><div class="wbp-flex"><label>Sheet<select data-p="sheet-select"></select></label><button data-p="sheet-close">Close</button><button data-p="sheet-delete" disabled>Delete selected source row</button><button data-p="sheet-undo" disabled>Undo deletion</button></div><div style="height:340px"><canvas data-p="sheet-canvas"></canvas></div><pre data-p="sheet-info">Select a point to inspect raw source row.</pre></div>
<h3>Table 2 · H vs grade elevation</h3><div data-p="table2-editor"></div><div class="wbp-flex"><button data-p="table2-add">+ Add station</button><button data-p="table2-apply">Apply reviewed table</button></div>
<details><summary>Paste / raw Table 2 TSV</summary><textarea data-p="table2" aria-label="Table 2 raw TSV"></textarea><button data-p="table2-read">Read raw table into editor</button></details>
<details><summary>Import Table 2 image / local OCR</summary><p>Optional local Tesseract via the Workbench launcher. No cloud OCR. If unavailable, manual entry remains available. Raw recognized text and every proposed row require review.</p><div class="wbp-flex"><input data-p="ocr-file" type="file" accept="image/png,image/jpeg"><button data-p="ocr-scan">Scan locally</button></div><label>Raw OCR text (editable)<textarea data-p="ocr-text"></textarea></label><button data-p="ocr-propose">Propose station/elevation pairs</button><pre data-p="ocr-review"></pre><div class="wbp-flex"><button data-p="ocr-use" disabled>Stage proposed rows in reviewed Table 2 editor</button></div></details>
<h3>Table 3 · marker / node name vs distance</h3><div data-p="table3-editor"></div><div class="wbp-flex"><button data-p="table3-add">+ Add marker</button><button data-p="table3-apply">Apply reviewed table</button></div>
<details><summary>Paste / raw Table 3 TSV</summary><textarea data-p="table3" aria-label="Table 3 raw TSV"></textarea><button data-p="table3-read">Read raw table into editor</button></details>
<details open><summary>Table 2 / 3 paste AutoCAD _LIST</summary><p>Source parser converts local/global inputs to editable raw 2A and 3A/B/C tables. Review before running in profile mode.</p><label>Coordinate basis<select data-p="basis"><option value="auto">Auto (source sheet detection)</option><option value="local">Local (no world transform)</option><option value="global">Global (explicit reviewed frames)</option></select></label><div class="wbp-flex"><label>Table 2 frame (0-based)<input data-p="frame2" type="number" min="0" value="0"></label><label>Table 3 frame (0-based)<input data-p="frame3" type="number" min="0" value="0"></label></div><pre data-p="list-witness"></pre>
<label>Table 2 ordinate _LIST<textarea data-p="paste2"></textarea></label><label>Table 3 dimension/marker _LIST<textarea data-p="paste3"></textarea></label><button data-p="parse-list">Parse LIST into raw profile</button>
<label>Table 2A · station / elevation source<textarea data-p="table2a"></textarea></label><label>Table 3A · horizontal lengths<textarea data-p="table3a"></textarea></label><label>Table 3B · depth / A/G markers<textarea data-p="table3b"></textarea></label><label>Table 3C · marker names<textarea data-p="table3c"></textarea></label></details>
<div data-p="cad-controls"></div><h3>Line / branch engineering configuration</h3><p>Every field is initially unset. Enter explicit authorized values and section source reference; source readiness checks govern export. Blank is not zero.</p><label>Source reference for engineering configuration<input data-p="authority" placeholder="Reviewed source specification / revision"></label>
<div class="wbp-fields">${mainFields.map(k=>fieldHtml(k,FIELDS[k])).join('')}</div>
<details><summary>Bend policies, B31.4 and GRE source configuration</summary><div class="wbp-fields">${Object.keys(FIELDS).filter(k=>!mainFields.includes(k)).map(k=>fieldHtml(k,FIELDS[k])).join('')}</div></details>
<details><summary>Advanced source sections / property assignments and policies (JSON)</summary><p>Optional explicit source arrays: sections, normalPolicies, b314Policies, greVendorSeries, sectionPropertyAssignments, propertySections. No synthesized catalogue evidence.</p><textarea data-p="extra" placeholder="{}"></textarea></details>
</section><section class="wbp-card wbp-out">
<div class="wbp-flex"><h3 style="margin:0">Key Plan — Sheet Transform</h3><button data-p="full-keyplan">Fullscreen</button></div><canvas data-p="keyplan" aria-label="Source sheet key plan"></canvas><div data-p="legend"></div><div class="wbp-tip" data-p="tooltip"></div>
<h3>3D review canvas · global coordinates (Z-up)</h3><p>Centreline-only review geometry, not an exported CII graph. Scroll zoom, drag pan, right-drag orbit.</p><div class="wbp-flex"><select data-p="projection"><option>ISO</option><option>XY</option><option>XZ</option><option>YZ</option></select><button data-p="fit">Fit</button><label><input data-p="labels" type="checkbox">Show nodes</label></div><canvas data-p="model" aria-label="3D pipeline review canvas"></canvas><div data-p="picked"></div>
<h3>Table 1 — transformed global coordinates</h3><div data-p="global-out">Run to generate.</div>
<h3>Table 2X — H vs V</h3><div data-p="t2x-out">Run profile to generate.</div><img data-p="graph2" alt="Derived Table 2X graph" hidden>
<h3>Table 3X — HLength / Z / Markers</h3><div data-p="t3x-out">Run profile to generate.</div><img data-p="graph3" alt="Derived Table 3X graph" hidden>
<h3>Coordinate tab · review geometry</h3><div data-p="coordinate-out">Run to generate.</div>
<details open><summary data-p="warn-title">Warning Log (0)</summary><pre data-p="warnings"></pre></details>
<h3>InputXML generation / source readiness</h3><div class="wbp-note" data-p="gate">HOLD — run source generator and validate first.</div><pre data-p="xml">No output.</pre>
<details><summary>Native source engineering evidence artifacts</summary><div data-p="artifact-out">Run to generate source artifact ledger.</div></details><div class="wbp-flex"><button data-p="download-coordinate" disabled>Download coordinate TSV</button><button data-p="download-evidence" disabled>Download source review JSON</button><button data-p="download-xml" disabled>Download InputXML</button><button data-p="use-xml" disabled>Use InputXML in Converters</button><button data-p="download-uxml" disabled>Export UXML</button></div>
</section></div></div>`;}

export function mount(root,{onUseXml,onUseUxml,download,status}={}){
  if(!root||!root.querySelector)throw new Error('Pipeline mount requires a native root');
  root.innerHTML=markup();
  const $=k=>root.querySelector('[data-p="'+k+'"]');
  let review=null,rows={table2:[['','']],table3:[['','','']]},dirty={table2:false,table3:false};
  let selectedSheetPoint=null,sheetPoints=[],sheetScreen=[],undoText=null,graphUrls=[],listWitness=null,ocrWitness=null,ocrProposal=null,catalogueReview=null;
  const tell=(s)=>{$('status').textContent=s; status?.(s);};
  const model=new ModelCanvas($('model'),{onPick:(p)=>{const hits=p?.candidates||[]; $('picked').textContent=hits.length>1?'Multiple projected nodes: '+hits.map(x=>x.nodeId??x.node??x.key??'?').join(', '):JSON.stringify(hits[0]||p?.element||p||{}).slice(0,300);}});
  const btn=(k,fn)=>$(k).addEventListener('click',()=>{try{Promise.resolve(fn()).catch(e=>tell(e.message||String(e)));}catch(e){tell(e.message||String(e));}});
  const invalidate=()=>{review=null;$('artifact-out').textContent='Inputs changed; rerun to regenerate source evidence.';for(const k of ['download-coordinate','download-evidence','download-xml','use-xml','download-uxml'])$(k).disabled=true;$('gate').textContent='HOLD — inputs changed; rerun source generator before export.';};
  const get=k=>$(k).value;
  const set=(k,v)=>{$(k).value=String(v??'');};
  const exportFile=(filename,data,mime='text/plain')=>{
    if(download)return download(filename,data,mime);
    const url=URL.createObjectURL(new Blob([data],{type:mime})),a=root.ownerDocument.createElement('a');a.href=url;a.download=filename;root.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const cadUi=mountCadControls($('cad-controls'),{
    readRaw:()=>Object.fromEntries(['table2a','table3a','table3b','table3c'].map(k=>[k,get(k)])),
    writeRaw:raw=>{for(const k of ['table2a','table3a','table3b','table3c'])set(k,raw[k]);set('mode','profile');invalidate();},
    getReview:()=>review,download:exportFile,tell,onCatalogue:bundle=>{catalogueReview=bundle;invalidate();}
  });
  const editorRead=k=>[...$(k+'-editor').querySelectorAll('tbody tr')].map(tr=>[...tr.querySelectorAll('[data-cell]')].map(input=>input.value));
  function drawEditor(k){const ed=$(k+'-editor');ed.innerHTML=renderRows(headers[k],rows[k]);}
  function rawToEditor(k){
    const raw=get(k).split(/\r?\n/).filter(l=>l.trim());
    if(raw.length&&/^(Horizontal|Marker)/i.test(raw[0]))raw.shift();
    rows[k]=raw.map(l=>l.split('\t').map(x=>x.trim()));if(rows[k].some(r=>r.length!==headers[k].length)){tell('Raw table contains alternate format; retain raw input, editor conversion not applied.');rows[k]=[headers[k].map(()=> '')];}
    if(!rows[k].length)rows[k]=[headers[k].map(()=> '')];dirty[k]=false;drawEditor(k);
  }
  function commitEditor(k){
    rows[k]=editorRead(k);const filled=rows[k].filter(r=>r.some(v=>v.trim()));
    if(k==='table2'&&filled.some(r=>r.some(v=>!v.trim()||!Number.isFinite(Number(v)))))throw new Error('Table 2 has incomplete/nonfinite row');
    if(k==='table3'&&filled.some(r=>!r[0].trim()||r.slice(1).some(v=>!v.trim()||!Number.isFinite(Number(v)))))throw new Error('Table 3 has incomplete marker or distance');
    set(k,[headers[k].join('\t'),...filled.map(r=>r.join('\t'))].join('\n'));dirty[k]=false;invalidate();
  }
  for(const k of ['table2','table3']){
    drawEditor(k);
    const ed=$(k+'-editor');
    ed.addEventListener('input',()=>{dirty[k]=true;invalidate();});
    ed.addEventListener('click',e=>{const target=e.target.closest?.('[data-del-row]');if(!target)return;rows[k]=editorRead(k);rows[k].splice(Number(target.dataset.delRow),1);if(!rows[k].length)rows[k]=[headers[k].map(()=> '')];dirty[k]=true;drawEditor(k);invalidate();});
    btn(k+'-add',()=>{rows[k]=editorRead(k);rows[k].push(headers[k].map(()=>''));dirty[k]=true;drawEditor(k);invalidate();});
    btn(k+'-apply',()=>{commitEditor(k);tell('Applied reviewed '+k+' rows.');});
    btn(k+'-read',()=>{rawToEditor(k);invalidate();});
    $(k).addEventListener('input',()=>{dirty[k]=false;invalidate();});
  }
  root.querySelectorAll('[data-eng],[data-p="authority"],[data-p="table1"],[data-p="mode"],[data-p="basis"],[data-p="frame2"],[data-p="frame3"],[data-p="table2a"],[data-p="table3a"],[data-p="table3b"],[data-p="table3c"],[data-p="paste2"],[data-p="paste3"],[data-p="extra"]').forEach(e=>e.addEventListener('input',invalidate));
  $('ocr-file').addEventListener('change',()=>{ocrProposal=null;ocrWitness=null;$('ocr-use').disabled=true;set('ocr-text','');$('ocr-review').textContent='Choose Scan locally.';invalidate();});
  $('ocr-text').addEventListener('input',()=>{ocrProposal=null;$('ocr-use').disabled=true;invalidate();});
  btn('ocr-scan',async()=>{invalidate();ocrProposal=null;ocrWitness=null;$('ocr-use').disabled=true;const file=$('ocr-file').files[0];if(!file)throw new Error('Choose a PNG or JPEG image for local OCR');tell('Scanning via local Tesseract…');const scanned=await requestPipelineOcr(file);if($('ocr-file').files[0]!==file)throw new Error('OCR selection changed, stale scan discarded');ocrWitness=scanned;set('ocr-text',ocrWitness.text);$('ocr-review').textContent='Recognized raw text; click Propose after review. Source SHA '+ocrWitness.sourceSha;tell('OCR text available for explicit review; no table changed.');});
  btn('ocr-propose',()=>{invalidate();ocrProposal=proposePipelineOcrTable2(get('ocr-text'));$('ocr-review').textContent=JSON.stringify({rows:ocrProposal.rows,warnings:ocrProposal.warnings},null,2);$('ocr-use').disabled=false;tell('OCR proposals only. Stage and explicitly apply after reviewing every row.');});
  btn('ocr-use',()=>{if(!ocrProposal)throw new Error('Propose OCR rows first');rows.table2=ocrProposal.rows.map(r=>[String(r.horizontal),String(r.elevation)]);dirty.table2=true;drawEditor('table2');ocrWitness={...ocrWitness,reviewedText:get('ocr-text'),proposals:ocrProposal.rows,warnings:ocrProposal.warnings,authority:'OCR_REVIEW_ONLY'};invalidate();tell('Staged OCR rows in editor only. Review and click Apply reviewed table.');});
  btn('sample',()=>{set('mode','legacy');set('table1',SAMPLE_TABLE_1);set('table2',SAMPLE_TABLE_2);set('table3',SAMPLE_TABLE_3);rawToEditor('table2');rawToEditor('table3');invalidate();tell('Loaded upstream three-table sample. Engineering fields remain unset.');});
  function parseLists(){const raw=parseListPastes({table1Text:get('table1'),table2Paste:get('paste2'),table3Paste:get('paste3'),coordinateBasis:get('basis'),frameIndex2:get('frame2'),frameIndex3:get('frame3')});
    listWitness={table1Text:get('table1'),paste2:get('paste2'),paste3:get('paste3'),basis:raw.coordinateBasis,frame2:raw.frameIndex2,frame3:raw.frameIndex3,frames:raw.frames,warnings:raw.table2Warnings};
    $('list-witness').textContent=JSON.stringify({frames:raw.frames,warnings:raw.table2Warnings},null,2);
    for(const k of ['table2a','table3a','table3b','table3c'])set(k,raw[k]);set('mode','profile');invalidate();tell('Parsed source LIST. Review raw profile tables, then Run.');}
  btn('parse-list',parseLists);
  btn('multi',()=>{set('table1',SAMPLE_TABLE_1_MULTISHEET);set('paste2',SAMPLE_TABLE_2_PASTE_MULTISHEET);set('paste3',SAMPLE_TABLE_3_PASTE_MULTISHEET);parseLists();tell('Loaded upstream multi-sheet source LIST sample. Raw profile editable; engineering remains unset.');});
  function renderSheet(){
    const all=parseTable1(get('table1')),sheets=groupPointsIntoSheets(all),idx=Number(get('sheet-select'))||0,sh=sheets[idx];sheetPoints=sh?all.slice(sh.startIndex,sh.endIndex+1):[];
    const v=paintLocalSheetCanvas($('sheet-canvas'),sheetPoints,null,selectedSheetPoint);sheetScreen=v?.screenPoints||[];
    $('sheet-info').textContent=selectedSheetPoint?'Source row '+(selectedSheetPoint.lineIndex+1)+': '+selectedSheetPoint.rawLine:'Click a point to inspect its raw source row.';
    $('sheet-delete').disabled=!selectedSheetPoint;
  }
  function openSheet(){const all=parseTable1(get('table1')),sheets=groupPointsIntoSheets(all);$('sheet-panel').hidden=false;$('sheet-select').innerHTML=sheets.map((s,i)=>'<option value="'+i+'">Sheet '+(i+1)+' ('+(s.endIndex-s.startIndex+1)+' pts)</option>').join('');selectedSheetPoint=null;renderSheet();}
  btn('sheets',openSheet);btn('sheet-close',()=>{$('sheet-panel').hidden=true;});
  $('sheet-select').addEventListener('change',()=>{selectedSheetPoint=null;renderSheet();});
  $('sheet-canvas').addEventListener('click',e=>{
    const cv=$('sheet-canvas'),b=cv.getBoundingClientRect(),dpr=globalThis.devicePixelRatio||1,x=(e.clientX-b.left)*cv.width/(b.width*dpr),y=(e.clientY-b.top)*cv.height/(b.height*dpr);
    const best=sheetScreen.map(p=>[p,Math.hypot(p.sx-x,p.sy-y)]).sort((a,b)=>a[1]-b[1])[0];
    selectedSheetPoint=best&&best[1]<20?(best[0].point??best[0].data??sheetPoints.find(p=>p.lineIndex===best[0].lineIndex)??best[0]):null;renderSheet();
  });
  btn('sheet-delete',()=>{if(!selectedSheetPoint||!Number.isInteger(selectedSheetPoint.lineIndex))throw new Error('Select an exact source row');undoText=get('table1');const lines=undoText.split(/\r?\n/);lines.splice(selectedSheetPoint.lineIndex,1);set('table1',lines.join('\n'));$('sheet-undo').disabled=false;invalidate();openSheet();tell('Removed one source row from draft; Undo available.');});
  btn('sheet-undo',()=>{if(undoText===null)return;set('table1',undoText);undoText=null;$('sheet-undo').disabled=true;invalidate();openSheet();});
  function graph(k,svg){const image=$(k);if(!/^\s*<svg\b/.test(svg)){image.hidden=true;return;}const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));graphUrls.push(url);image.src=url;image.hidden=false;}
  btn('run',()=>{
    invalidate();for(const k of ['table2','table3'])if(dirty[k])throw new Error('Apply reviewed '+k+' changes before running.');
    const engineeringValues=Object.fromEntries([...root.querySelectorAll('[data-eng]')].map(e=>[e.dataset.eng,e.value]));
    let engineeringExtra={};if(get('extra').trim()){engineeringExtra=JSON.parse(get('extra'));if(!engineeringExtra||Array.isArray(engineeringExtra)||typeof engineeringExtra!=='object')throw new Error('Engineering JSON must be an object');}
    review=buildPipelineReview({mode:get('mode'),table1Text:get('table1'),table2Text:get('table2'),table3Text:get('table3'),profileRaw:Object.fromEntries(['table2a','table3a','table3b','table3c'].map(k=>[k,get(k)])),engineeringValues,sourceReference:get('authority'),engineeringExtra,listWarnings:listWitness?.warnings||[],listSourceEvidence:listWitness,ocrSourceEvidence:ocrWitness,catalogueBundle:catalogueReview?.bundle,catalogueWitness:catalogueReview?.witness});
    cadUi.refreshReview();
    const out=review.output;
    $('global-out').innerHTML=renderOutputTable(out.table1OutputText);
    $('coordinate-out').innerHTML=renderOutputTable(out.coordinateText);
    $('t2x-out').innerHTML=renderOutputTable(out.table2XText||out.table2Text);
    $('t3x-out').innerHTML=renderOutputTable(out.table3XText||out.table3Text);
    $('legend').innerHTML=buildKeyPlanLegendHtml(out.table1Points,out.sheets);
    const markers=out.combined.filter(p=>p.source==='marker'||(p.sources||[]).includes('marker')).map((p,i)=>({...p,markerIndex:i+1,markerCumulative:p.horizontal,markerLength:null}));
    paintKeyPlanCanvas($('keyplan'),out.table1Points.map(p=>({...p})),out.sheets,$('tooltip'),markers);
    const native=buildReviewCanvasModel(out);
    model.set([{side:'A',native}],{projection:get('projection'),showComponents:false,showSupports:false,labels:$('labels').checked});
    graphUrls.forEach(URL.revokeObjectURL);graphUrls=[];
    graph('graph2',createTable2XSVG(h(out.table2XText||'')));graph('graph3',createTable3XSVG(h(out.table3XText||'')));
    const warnings=[...review.warnings,...review.blockers,...review.localBlockers];
    $('warn-title').textContent='Warning Log ('+warnings.length+')';
    $('warnings').textContent=warnings.map(w=>(w.code||w.blockerCode||'WARNING')+': '+(w.message||w.sources?.join(', ')||'')).join('\n')||'No reported warnings.';
    $('gate').textContent=review.exportAllowed?'Source InputXML gate READY (review approval, not solver acceptance).':'HOLD: source writer / geometry qualification not ready. No CII/UXML fabricated for missing engineering properties.';
    $('xml').textContent=review.exportAllowed?out.xmlText:'No authorized InputXML.';
    const artifacts=reviewArtifacts(review);
    $('artifact-out').innerHTML='<table><thead><tr><th>Source file</th><th>Role</th><th>Export</th></tr></thead><tbody>'+artifacts.map((a,i)=>'<tr><td>'+h(a.name)+'</td><td>'+h(a.role)+'</td><td><button data-artifact="'+i+'">Download</button></td></tr>').join('')+'</tbody></table>';
    $('artifact-out').querySelectorAll('[data-artifact]').forEach(b=>b.addEventListener('click',()=>{if(!review)throw new Error('Run review first');const a=artifacts[Number(b.dataset.artifact)];exportFile(a.name,a.text,a.mime);}));
    $('download-coordinate').disabled=false;$('download-evidence').disabled=false;
    for(const k of ['download-xml','use-xml','download-uxml'])$(k).disabled=!review.exportAllowed||((k!=='download-xml')&&!onUseXml);
    tell('Generated '+out.coordinateRows.length+' review vertices. '+(review.exportAllowed?'Source XML ready.':'Source InputXML and UXML export HOLD.'));
  });
  $('projection').addEventListener('change',()=>{if(review)model.set([{side:'A',native:buildReviewCanvasModel(review.output)}],{projection:get('projection'),showComponents:false,showSupports:false,labels:$('labels').checked});});
  $('labels').addEventListener('change',()=>{model.label=$('labels').checked;model.draw();});btn('fit',()=>model.fit());
  btn('full-keyplan',()=>{const el=$('keyplan');if(el.ownerDocument.fullscreenElement)el.ownerDocument.exitFullscreen?.();else el.requestFullscreen?.();});
  btn('download-coordinate',()=>{if(!review)throw new Error('Run review first');exportFile('pipeline-coordinate-tab.tsv',review.output.coordinateText,'text/tab-separated-values');});
  btn('download-evidence',()=>{if(!review)throw new Error('Run review first');exportFile('pipeline-review.json',JSON.stringify(reviewEvidence(review),null,2),'application/json');});
  btn('download-xml',()=>exportFile('pipeline-3d-model.xml',getReviewedXml(review),'application/xml'));
  btn('use-xml',()=>sendPipelineToConverter(onUseXml,review,{exportUxml:false}));
  btn('download-uxml',()=>sendPipelineToConverter(onUseXml,review,{exportUxml:true}));
  return ()=>{model.observer?.disconnect();graphUrls.forEach(URL.revokeObjectURL);try{$('keyplan').__pipeline3dKeyPlanCleanup?.();}catch{};};
}
