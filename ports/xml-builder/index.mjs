import {adaptReview} from '../../core/review-adapters.mjs';
import {renderReviewPanel} from '../../ui/review-panel.mjs';
import {createScopedProfile,profileKey} from '../../core/scoped-review-profile.mjs';
import {TABLES,SAMPLE,buildXmlBuilder} from './builder.mjs';
import {renderBuilderTopology,disposeBuilderTopology} from './vendor/tabs/model-converters/xml-cii-topology-5b-panel.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const empty=()=>Object.fromEntries(Object.keys(TABLES).map(k=>[k,'']));
const style=`
.xml-builder-port{display:grid;gap:12px;min-width:0}
.xml-builder-port .xb-card,.xml-builder-port .xml-cii-native-card{background:var(--panel,#162437);border:1px solid var(--border,#2d435b);border-radius:9px;padding:12px;min-width:0;overflow:auto}
.xml-builder-port .xb-head,.xml-builder-port .xb-actions,.xml-builder-port .xml-cii-native-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.xml-builder-port .xb-head{justify-content:space-between}
.xml-builder-port h2,.xml-builder-port h3{margin:0 0 5px}
.xml-builder-port .xb-caption,.xml-builder-port .model-converters-workflow-detail-note,.xml-builder-port .model-converters-workflow-detail-text{font-size:12px;color:var(--muted,#adc0d1);margin:4px 0}
.xml-builder-port textarea{box-sizing:border-box;width:100%;min-height:200px;resize:vertical;color:var(--text,#e5eefb);background:var(--bg,#0f1825);border:1px solid var(--border,#2d435b);font:12px ui-monospace,Consolas,monospace;white-space:pre}
.xml-builder-port .xb-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.xml-builder-port .xb-input{min-height:270px}
.xml-builder-port .xb-sticky-note{border-left:3px solid var(--accent,#60dbff);padding:6px 10px;color:var(--muted,#a6b6c9)}
.xml-builder-port button[data-tab].active{background:var(--control-hover,#1e4c70);border-color:var(--accent,#6dceec)}
.xml-builder-port .xb-error{color:var(--danger,#ff9490);white-space:pre-wrap}
.xml-builder-port .xb-warnings{color:var(--hold,#ffd38a);white-space:pre-wrap;overflow-wrap:anywhere}
.xml-builder-port .xb-count{color:var(--accent,#54dbff)}
.xml-builder-port .model-converters-workflow-section-title{font-size:12px;font-weight:650;letter-spacing:.04em;text-transform:uppercase}
.xml-builder-port .xml-cii-native-table-wrap{overflow:auto;max-height:340px}
.xml-builder-port .xml-cii-native-table,.xml-builder-port .xb-table{width:100%;border-collapse:collapse;font-size:12px}
.xml-builder-port .xml-cii-native-table td,.xml-builder-port .xml-cii-native-table th,.xml-builder-port .xb-table td,.xml-builder-port .xb-table th{padding:6px 8px;text-align:left;border-bottom:1px solid var(--border,#2d435b)}
.xml-builder-port .xb-list{max-height:150px;overflow:auto;margin:5px 0}
.xml-builder-port .xb-output{min-height:240px}
@media(max-width:950px){.xml-builder-port .xb-grid{grid-template-columns:1fr}.xml-builder-port section[style*="420px"]{display:block!important}}
`;
function fallbackDownload(name,text,mime){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:mime}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
const memory={tables:empty(),active:'branchRows',drop:false,threshold:'6',radiusDefault:'1.5',result:null};
export function mount(root,{onUseXml,download=fallbackDownload,status=()=>{}}={}){
 const state=memory;
 let disposed=false,building=false,error='',topologyInitialized=false;
 root.innerHTML=`<section class="xml-builder-port"><style>${style}</style>
 <div class="xb-head"><div><h2>XML Builder</h2><div class="xb-caption">Native table builder · generated node XML / PSI XML / Caesar InputXML · independent topology review</div></div><span>Review only</span></div>
 <section class="xb-card"><h3>Custom input</h3><div class="xb-caption">Paste Excel TSV or CSV tables. Source units: XYZ (Z up), OD/WT/gaps mm; pressure kPa, temperature °C, weight kg, stiffness N/cm, fluid density kg/m³. Support axes explicitly use CAESAR frame (+Y up). Enter actual outside diameter separately from nominal bore.</div><div class="xb-actions" data-xb-tabs></div><div data-xb-editor></div></section>
 <section class="xb-card"><h3>Build output</h3><div class="xb-caption">Generated XML, InputXML and geometry derive from the same reviewed table snapshot. No implicit source file or working-copy mutation.</div><div class="xb-actions"><button data-xb-source>Download source tables</button><button data-xb-build>Build XML + InputXML + Geometry</button><button data-xb-dl="xml">Download XML</button><button data-xb-dl="psi">Download PSI XML</button><button data-xb-dl="inputxml">Download InputXML</button><button data-xb-use>Use as XML input</button><button data-xb-uxml>Export UXML</button><button data-xb-dl="receipt">Export review receipt</button></div><div data-xb-results></div></section>
 <section class="xb-card"><h3>Topology canvas</h3><div class="xb-caption">Upstream 5B topology calculation, visual review only. Proposed port connections are not certified physical connections and never write to CSV/XML.</div><div data-xb-topology></div></section>
 </section>`;
 const $=sel=>root.querySelector(sel);const host=$('[data-xb-topology]');
 const tabs=$('[data-xb-tabs]'),editor=$('[data-xb-editor]'),results=$('[data-xb-results]');
 function cleanupTopo(){disposeBuilderTopology(host);host.innerHTML='<p class="xb-caption">Build XML to inspect the route.</p>';topologyInitialized=false}
 function notice(s,kind=''){error=s;showResults(false);status(s,kind)}
 function invalidate(){state.result=null;error='Input changed. Build again; prior exports disabled.';cleanupTopo();showResults(false);}
 function renderTabs(){
   tabs.innerHTML=[...Object.entries(TABLES).map(([k,entry])=>[k,entry.label]),['build','Build XML']].map(([k,label])=>`<button type="button" data-tab="${k}" class="${state.active===k?'active':''}">${label}</button>`).join('');
   tabs.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{state.active=b.dataset.tab;renderTabs();renderEditor()});
 }
 function renderEditor(){
   if(state.active==='build'){
     editor.innerHTML=`<div class="xb-actions"><label><input type="checkbox" data-xb-drop ${state.drop?'checked':''}> Review short-element deletion</label><label>Threshold mm <input type="number" min=".001" max="1000" step="any" value="${esc(state.threshold)}" data-xb-threshold></label><label>Missing piping bend proposal (D)<input data-xb-radius type="number" min=".001" max="1000" step="any" value="${esc(state.radiusDefault)}"></label><button data-xb-gen>Generate XML</button><button data-xb-sampleall>Load complete sample</button><button data-xb-clearall>Clear all tables</button></div><p class="xb-caption">Drop policy is off by default. Explicit preview and confirmation are required; endpoints, named/support/fitting and shared stations remain protected.</p><textarea readonly data-xb-raw class="xb-output">${esc(state.result?.xmlText||'')}</textarea>`;
     editor.querySelector('[data-xb-drop]').onchange=e=>{state.drop=e.target.checked;invalidate()};
     editor.querySelector('[data-xb-threshold]').oninput=e=>{state.threshold=e.target.value;invalidate()};
     editor.querySelector('[data-xb-radius]').oninput=e=>{state.radiusDefault=e.target.value;invalidate()};
     editor.querySelector('[data-xb-gen]').onclick=()=>run(false,false);
     editor.querySelector('[data-xb-sampleall]').onclick=()=>{state.tables={...SAMPLE};invalidate();notice('Complete demonstration sample loaded. Review values before Build.')};
     editor.querySelector('[data-xb-clearall]').onclick=()=>{state.tables=empty();invalidate()};
   }else{
     const spec=TABLES[state.active];
     editor.innerHTML=`<div class="xb-caption">Headerless column order: ${esc(spec.headers.join(' | '))}<br>Optional explicit headings: ${esc(spec.extra.join(' | ')||'none')}</div><div class="xb-actions"><button data-xb-sample>Load sample</button><button data-xb-clear>Clear table</button><button data-xb-sampleall>Load complete sample</button></div><textarea class="xb-input" data-xb-table spellcheck="false" aria-label="${esc(spec.label)} source table">${esc(state.tables[state.active]||'')}</textarea>`;
     editor.querySelector('[data-xb-table]').oninput=e=>{state.tables[state.active]=e.target.value;invalidate()};
     editor.querySelector('[data-xb-sample]').onclick=()=>{state.tables[state.active]=SAMPLE[state.active];invalidate();renderEditor()};
     editor.querySelector('[data-xb-clear]').onclick=()=>{state.tables[state.active]='';invalidate();renderEditor()};
     editor.querySelector('[data-xb-sampleall]').onclick=()=>{state.tables={...SAMPLE};invalidate();renderEditor();notice('Complete demonstration sample loaded. Review values before Build.')};
   }
 }
 const button=(s,can)=>{$(s).disabled=!can||building};
 function showResults(renderTopo=true){
   const r=state.result;
   const previewDrop=!!r?.shortPlan?.length&&!r?.applied?.length&&state.drop&&r.shortPlan.some(x=>x.eligible);
   const pending=previewDrop&&!r?.dropDecision;
   button('[data-xb-dl="xml"]',!!r);button('[data-xb-dl="psi"]',r&&!pending&&!r.uxmlHold.length);button('[data-xb-dl="inputxml"]',r?.inputXmlText&&!pending);
   button('[data-xb-use]',r&&!pending&&!r.uxmlHold.length&&typeof onUseXml==='function');
   button('[data-xb-uxml]',r&&!pending&&!r.uxmlHold.length&&typeof onUseXml==='function');button('[data-xb-dl="receipt"]',!!r);
   results.innerHTML=`<div role="status" class="${error?'xb-error':'xb-caption'}">${esc(error||'Ready')}</div>`+
   (r?`<p class="xb-count">Branches ${r.summary.branches} · Nodes ${r.summary.nodes} · Restraints ${r.summary.restraints} · DTXR ${r.summary.dtxr}</p>
     <div class="xb-warnings">${esc([...r.warnings,...(r.hold.length?['InputXML HOLD:',...r.hold]:[]),...(r.uxmlHold.length?['PSI/UXML export HOLD:',...r.uxmlHold]:[])].join('\n'))}</div>
     ${r.bendProposals?.length?`<details open><summary>Missing bend radius proposals (${r.bendProposals.length})</summary><p>Review only. To accept a proposed radius, enter the exact value in bendRadius in Nodes/components and rebuild. No source row changed automatically.</p><pre class="xb-list">${esc(JSON.stringify(r.bendProposals,null,2))}</pre></details>`:''}
     ${r.shortPlan.length?`<details open><summary>Short-element candidate review (${r.shortPlan.length})</summary><table class="xb-table"><thead><tr><th>Branch</th><th>Node</th><th>Length mm</th><th>Decision</th></tr></thead><tbody>${r.shortPlan.map(x=>`<tr><td>${esc(x.branch)}</td><td>${esc(x.node)}</td><td>${x.elementLengthMm}</td><td>${esc(x.reason)}</td></tr>`).join('')}</tbody></table>${pending?'<div class="xb-actions"><label><input type="checkbox" data-xb-approve> I reviewed all eligible drops in this exact preview</label><button data-xb-apply>Apply eligible drops</button><button data-xb-keep>Keep all original stations</button></div>':''}</details>`:''}
     <details><summary>Geometry detections (review only; source proposals not applied)</summary><pre class="xb-list">${esc(JSON.stringify(r.detections,null,2))}</pre></details>
     <div class="xb-grid"><div><h3>Generated XML</h3><textarea readonly class="xb-output">${esc(r.xmlText)}</textarea></div><div><h3>CAESAR InputXML</h3><div class="xb-caption">${esc(r.inputDiagnostics?JSON.stringify(r.inputDiagnostics):'Not generated / hold. Native export requires a separate complete-build review.')}</div><textarea readonly class="xb-output">${esc(r.inputXmlText)}</textarea></div></div>`: '');
   if(r){const reviewHost=document.createElement('div');results.append(reviewHost);renderReviewPanel(reviewHost,adaptReview('xml-builder',r,{profile:r.scopedProfile}));}
   const approve=results.querySelector('[data-xb-apply]');
   if(approve)approve.onclick=()=>{if(!results.querySelector('[data-xb-approve]').checked){notice('Check the exact drop-preview approval first.','hold');return;}run(true,true)};
   const keep=results.querySelector('[data-xb-keep]');if(keep)keep.onclick=()=>{run(true,false,true)};
   if(renderTopo&&r&&!topologyInitialized){
      try{const anchor=r.xmlText.match(/<NodeNumber>([^<]+)<\/NodeNumber>/)?.[1];renderBuilderTopology(host,r.xmlText,anchor);topologyInitialized=true;}
      catch(e){host.innerHTML=`<p class="xb-error">Topology visualization HOLD: ${esc(e.message)}</p>`;}
   }
 }
 function run(full=true,apply=false,keep=false){
   if(disposed||building)return;
   cleanupTopo();state.result=null;error='';
   try{
     const r=buildXmlBuilder(state.tables,{scopedProfile:createScopedProfile('xml-builder',state.radiusDefault==='1.5'?{}:{bendRadiusD:state.radiusDefault}),dropShort:state.drop,thresholdMm:state.threshold,applyDrop:apply,buildInputXml:full});
     r.dropDecision=apply?'APPLY_EXPLICIT':keep?'KEEP_ALL':null;
     state.result=r;status(full?'Build complete; review diagnostics':'XML generated','');
   }catch(e){error=e.message;status(error,'hold');}
   renderEditor();showResults();
 }
 function resultReady(kind){
   const r=state.result;if(!r)throw Error('Build again before export');
   if(!['receipt','xml'].includes(kind)&&state.drop&&r.shortPlan.some(x=>x.eligible)&&!r.dropDecision)throw Error('Review short-element candidates first');
   return r;
 }
 $('[data-xb-build]').onclick=()=>run();
 $('[data-xb-source]').onclick=()=>download('xml-builder-source-tables.json',JSON.stringify({tables:state.tables,radiusDefault:state.radiusDefault,authority:'DRAFT_ONLY'},null,2),'application/json');
 root.querySelectorAll('[data-xb-dl]').forEach(b=>b.onclick=()=>{
   try{const kind=b.dataset.xbDl,r=resultReady(kind);
    if(kind==='xml')download('xml-builder-generated.xml',r.xmlText,'application/xml');
    if(kind==='psi'&&!r.uxmlHold.length)download('xml-builder-psi.xml',r.psiXmlText,'application/xml');
    if(kind==='inputxml'&&r.inputXmlText)download('xml-builder-inputxml.xml',r.inputXmlText,'application/xml');
    if(kind==='receipt')download('xml-builder-review.json',JSON.stringify(r,null,2),'application/json');
   }catch(e){notice(e.message,'hold')}
 });
 async function handoff(exportUxml){
   try{const r=resultReady('psi');if(r.uxmlHold.length)throw Error('PSI/UXML admission held: '+r.uxmlHold[0]);if(typeof onUseXml!=='function')throw Error('Shared converters unavailable');
     building=true;showResults(false);status(exportUxml?'Converting current XML to UXML…':'Staging XML');
     await onUseXml(r.psiXmlText,'xml-builder-psi.xml',{exportUxml,reviewMetadata:{profileKey:profileKey(r.scopedProfile),sourceModelRevision:r.source}});
   }catch(e){if(!disposed)notice(e.message,'hold')}finally{building=false;if(!disposed)showResults(false)}
 }
 $('[data-xb-use]').onclick=()=>handoff(false);$('[data-xb-uxml]').onclick=()=>handoff(true);
 renderTabs();renderEditor();showResults();
 if(!state.result)cleanupTopo();
 return ()=>{disposed=true;disposeBuilderTopology(host);root.innerHTML=''};
}
