import {adaptReview} from '../../core/review-adapters.mjs';
import {renderReviewPanel} from '../../ui/review-panel.mjs';
import {loopbackRuntime} from '../../core/runtime-mode.mjs';
import {bytesOf,outputBytes,outputText,ROUTES,SOURCE_COMMIT} from './shared.mjs';
import {hash} from '../../vendor/converters/tabs/model-converters/history/archive.js';
let sequence=0,controller=null,staged=null;
const fileRoute=(name,kind)=>kind==='xml'?'xml-to-uxml':kind==='cii'?'cii-to-uxml':kind==='uxml'?'uxml-to-cii':
  /\.cii$/i.test(name)?'cii-to-uxml':/\.uxml$|\.project\.zip$/i.test(name)?'uxml-to-cii':'xml-to-uxml';
/** Use browser-native Worker to keep upstream converter engines and legacy
 * source dialogs isolated from DOM; Node qualification uses the same core. */
function dispatch(route,data,name,options={}){
  if(typeof Worker==='undefined'||typeof document==='undefined')return import('./core.mjs').then(m=>m.convertRoute(route,data,name,options));
  const worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'}),id=++sequence;
  return new Promise((resolve,reject)=>{
    const done=()=>worker.terminate();
    worker.onmessage=({data:msg})=>{
      if(msg.id!==id)return;
      done(); if(msg.error)reject(Error(msg.error));else resolve(msg.result);
    };
    worker.onerror=e=>{done();reject(Error(e.message||'Native conversion worker failed.'));};
    worker.postMessage({id,route,bytes:data,name,options});
  });
}
async function helper(route,data,name,options){
  const bytes=await bytesOf(data),result=await dispatch(route,bytes,name,options);
  const output=result.outputs?.find(o=>/\.uxml$/i.test(o.name));
  if(!result.ok||!output)throw Error(result.reason||result.blockedMessage||result.logs?.stderr?.[0]||'UXML unavailable; open the Converters tab and review the input audit.');
  return {...output,filename:output.name,bytes:outputBytes(output),sourceSha256:result.sourceSha256||await hash(bytes),reviewOnly:!!result.reviewOnly||/geometry-review/i.test(output.name)||(await import('../../vendor/converters/vendor/from-uxml-xml.js')).fromUxmlXml(output.text).header?.analysisRelease==='BLOCKED',outputs:result.outputs,audit:result.outputs.filter(o=>/\.audit\.json$/i.test(o.name)),analysisRelease:'HOLD'};
}
export const convertXmlToUxml=(data,filename,options={})=>helper('xml-to-uxml',data,filename,options);
export const convertCiiToUxml=(data,filename,options={})=>helper('cii-to-uxml',data,filename,options);
/** Staging never replaces Workbench Prepare A/B. */
export async function setInput(data,filename,options={}){
  const bytes=await bytesOf(data);
  const {handoffReceipt,isCurrent,...converterOptions}=options;if(handoffReceipt&&await hash(bytes)!==handoffReceipt.inputSha256)throw Error('Staged artifact hash mismatch');
  if(typeof isCurrent==='function'&&!isCurrent())throw Error('Source handoff was superseded; not staged.');
  staged={bytes,name:String(filename||'model.xml'),route:options.route||fileRoute(filename||'model.xml',options.kind),options:converterOptions,handoffReceipt:handoffReceipt??null};
  controller?.stage(staged);
  return {filename:staged.name,staged:true};
}
function localDownload(name,data,mime){
  const blob=new Blob([data],{type:mime}),a=document.createElement('a');
  a.download=name;a.href=URL.createObjectURL(blob);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function make(tag,text,attrs={}){
  const e=document.createElement(tag);
  if(text!=null)e.textContent=text;
  for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);
  return e;
}
const CSS=`
.cwb-conv{display:grid;gap:12px;color:var(--text,inherit)}
.cwb-conv [hidden]{display:none!important}
.cwb-conv .cv-card{border:1px solid var(--border,#35475d);border-radius:9px;padding:13px;background:var(--panel,#111c2b)}
.cwb-conv .cv-grid{display:grid;grid-template-columns:minmax(250px,1fr) minmax(320px,1.35fr);gap:12px}
.cwb-conv .cv-form{display:grid;gap:11px;align-content:start}
.cwb-conv label{display:grid;grid-template-columns:1fr;gap:4px;font-size:.9rem}
.cwb-conv .cv-check{display:flex;align-items:center;gap:7px}
.cwb-conv input[type=file],.cwb-conv select{width:100%;min-width:0;max-width:100%}
.cwb-conv .cv-actions,.cwb-conv .cv-artifacts{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.cwb-conv h2,.cwb-conv h3,.cwb-conv p{margin:0 0 7px}
.cwb-conv .cv-note{border-left:3px solid #d19a3a;padding-left:10px;line-height:1.5}
.cwb-conv .cv-small{opacity:.85;font-size:.82rem;line-height:1.4}
.cwb-conv pre{font-size:12px;line-height:1.4;white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;padding:8px;border:1px solid var(--border,#35475d);border-radius:5px}
.cwb-conv table{border-collapse:collapse;width:100%;font-size:12px}
.cwb-conv td,.cwb-conv th{padding:5px;border-bottom:1px solid var(--border,#35475d);vertical-align:top;text-align:left}
@media(max-width:800px){.cwb-conv .cv-grid{grid-template-columns:1fr}}
`;
/** Native converter tab, independent input/review state and explicit export buttons. */
export function mount(root,{download=localDownload,status=()=>{}}={}){
  const scope=make('div',null,{class:'cwb-conv'}),style=make('style',CSS);
  scope.append(style);
  const header=make('section',null,{class:'cv-card'});
  header.append(make('h2','Converters'),make('p','Local-only native converter modules · CII v11/v14 · PSI116 XML · UXML'),
    make('p','Originals are immutable. CII-origin UXML embeds native source and revision history by default; an external history ZIP is optional. Geometry review does not imply engineering acceptance.',{class:'cv-note'}),
    make('p','Pinned 3D_Converters PR #588 '+SOURCE_COMMIT.slice(0,12)+' · FR01–FR09 · no iframe, CDN or remote upload',{class:'cv-small'}));
  if(!loopbackRuntime())header.append(make('p','Hosted mode: native CII/UXML source recovery and XML/UXML work in the browser. CII v11↔v14 and authored UXML→CII projection require Launch_Local_Preview.cmd. No input is sent to a server.',{class:'cv-note'}));
  scope.append(header);
  const grid=make('div',null,{class:'cv-grid'}),form=make('section',null,{class:'cv-form cv-card'}),output=make('section',null,{class:'cv-card'});
  grid.append(form,output);scope.append(grid);root.replaceChildren(scope);
  const fields={};
  function select(key,label,choices){
    const s=make('select',null,{'aria-label':label});
    for(const [v,t]of choices)s.append(make('option',t,{value:v}));
    const l=make('label',label);l.append(s);form.append(l);fields[key]=s;return s;
  }
  function file(key,label,accept){
    const f=make('input',null,{type:'file',accept,'aria-label':label});
    const l=make('label',label);l.append(f);form.append(l);fields[key]=f;return f;
  }
  function check(key,label){
    const f=make('input',null,{type:'checkbox','aria-label':label}),l=make('label',null,{class:'cv-check'});
    l.append(f,make('span',label));form.append(l);fields[key]=f;return f;
  }
  select('route','Conversion route',Object.entries(ROUTES));
  file('primary','Primary local file','.cii,.CII,.xml,.uxml,.UXML,.zip');
  const inputMeta=make('p','No file selected.',{class:'cv-small','aria-live':'polite'});
  form.append(inputMeta);
  select('target','Native dialect',[['','Auto (source/other dialect)'],['11','CAESAR II v11'],['14','CAESAR II v14']]);
  select('missingUnit','Missing XML units',[['','No assumption (hold)'],['mm','mm · geometry review only'],['cm','cm · geometry review only'],['m','m · geometry review only'],['in','in · geometry review only'],['ft','ft · geometry review only']]);
  select('inputXmlLengthUnit','CAESAR InputXML units',[['','Read source / no assumption'],['mm','Explicitly reviewed millimetres']]);
  select('verticalAxis','CAESAR InputXML vertical axis',[['','Read source / no assumption'],['+Y','Explicit +Y up'],['+Z','Explicit +Z up']]);
  select('xmlMode','UXML → XML authority',[['exact','Exact unchanged source recovery'],['original','Original XML only (exclude edits)'],['projection','Reviewed PSI geometry projection (not lossless)']]);
  select('historyAction','UXML → CII authority',[['unchanged','Exact unchanged native restore'],['audit','Audit native edits before review'],['original','Recover original native CII only (exclude edits)'],['projection','Authored UXML only · reviewed geometry projection']]);
  file('history','Optional matching external native history','.zip');
  file('trace','Optional source CII stage-1 trace CSV','.csv');
  check('external','Also emit private external history / project ZIP');
  const actions=make('div',null,{class:'cv-actions'}),run=make('button','Run selected converter',{type:'button'}),clear=make('button','Clear input/output',{type:'button'});
  actions.append(run,clear);form.append(actions);
  const outputTitle=make('h3','Output and audit'),summary=make('p','Awaiting input.',{'aria-live':'polite'}),artifacts=make('div',null,{class:'cv-artifacts'}),details=make('div');
  const commonReview=make('div'),originalButton=make('button','Download selected original',{type:'button'}),receiptButton=make('button','Download handoff receipt',{type:'button'});originalButton.disabled=true;receiptButton.disabled=true;output.append(originalButton,receiptButton);output.append(outputTitle,summary,artifacts,commonReview,details);
  let current=null,ticket=0,running=false,preview=null;
  originalButton.onclick=()=>{if(current)download(current.name,current.bytes,'application/octet-stream')};
  receiptButton.onclick=()=>{if(current?.handoffReceipt)download('artifact-handoff.json',JSON.stringify(current.handoffReceipt,null,2),'application/json')};
  function dropOutputs(message='Input changed; run a fresh conversion.'){
    ticket++;preview=null;artifacts.replaceChildren();commonReview.replaceChildren();details.replaceChildren();summary.textContent=message;
  }
  function visibility(){
    const r=fields.route.value;
    fields.target.parentElement.hidden=!['cii-dialect','uxml-to-cii'].includes(r);
    fields.missingUnit.parentElement.hidden=!['xml-to-uxml','uxml-to-xml'].includes(r);
    fields.xmlMode.parentElement.hidden=r!=='uxml-to-xml';
    fields.inputXmlLengthUnit.parentElement.hidden=r!=='xml-to-uxml';
    fields.verticalAxis.parentElement.hidden=r!=='xml-to-uxml';
    fields.historyAction.parentElement.hidden=r!=='uxml-to-cii';
    fields.history.parentElement.hidden=r!=='uxml-to-cii';
    fields.trace.parentElement.hidden=r!=='cii-to-uxml';
    fields.external.parentElement.hidden=!['cii-to-uxml','uxml-to-cii'].includes(r);
  }
  function stage(v){
    current=v;originalButton.disabled=false;receiptButton.disabled=!v.handoffReceipt;fields.route.value=v.route;fields.primary.value='';fields.history.value='';fields.trace.value='';
    fields.missingUnit.value=v.options?.missingLengthUnit||'';
    fields.target.value=String(v.options?.targetVersion||'');
    fields.inputXmlLengthUnit.value=v.options?.inputXmlLengthUnit||((v.options?.coordinateRows?.length)?'mm':'');fields.verticalAxis.value=v.options?.verticalAxis||'';
    fields.historyAction.value='unchanged';fields.xmlMode.value='exact';fields.external.checked=false;
    inputMeta.textContent=v.name+' · '+v.bytes.byteLength.toLocaleString()+' bytes · immutable input'+(v.handoffReceipt?' · From '+v.handoffReceipt.sourceScope+' · '+v.handoffReceipt.inputSha256.slice(0,12):'');
    dropOutputs();visibility();
  }
  controller={stage};
  if(staged)stage(staged);else visibility();
  fields.primary.onchange=async()=>{
    const f=fields.primary.files?.[0];if(!f)return;
    try{const bytes=await bytesOf(f);current={name:f.name,bytes,route:fields.route.value,options:{}};originalButton.disabled=false;receiptButton.disabled=true;inputMeta.textContent=f.name+' · '+bytes.byteLength.toLocaleString()+' bytes · immutable input';dropOutputs();}
    catch(e){current=null;originalButton.disabled=true;receiptButton.disabled=true;dropOutputs(e.message);status(e.message,'error');}
  };
  for(const key of Object.keys(fields).filter(k=>k!=='primary')){
    fields[key].onchange=()=>{dropOutputs();visibility();};
  }
  clear.onclick=()=>{current=null;staged=null;originalButton.disabled=true;receiptButton.disabled=true;fields.primary.value='';fields.history.value='';fields.trace.value='';inputMeta.textContent='No file selected.';dropOutputs('Awaiting input.');};
  async function opts(){
    const extra={...(current?.options||{}),targetVersion:fields.target.value||undefined,missingLengthUnit:fields.missingUnit.value,
      inputXmlLengthUnit:fields.inputXmlLengthUnit.value||undefined,verticalAxis:fields.verticalAxis.value||undefined,
      xmlMode:fields.xmlMode.value,historyAction:fields.historyAction.value,generateHistory:fields.external.checked};
    if(fields.history.files?.[0]){extra.historyName=fields.history.files[0].name;extra.historyBytes=await bytesOf(fields.history.files[0]);}
    if(fields.trace.files?.[0]){extra.traceName=fields.trace.files[0].name;extra.traceBytes=await bytesOf(fields.trace.files[0]);}
    return extra;
  }
  function addArtifact(o){
    const b=make('button','Download '+o.name,{type:'button'});
    b.onclick=()=>download(o.name,outputBytes(o),o.mime||'application/octet-stream');
    artifacts.append(b);
    if(/\.(uxml|cii|xml)$/i.test(o.name)){
      const stageButton=make('button','Use '+o.name+' as next input',{type:'button'});
      stageButton.onclick=()=>setInput(outputBytes(o),o.name);
      artifacts.append(stageButton);
    }
  }
  function showResult(result,options,token){
    artifacts.replaceChildren();details.replaceChildren();
    summary.textContent=(result.blocked?'HOLD — ':result.reviewOnly?'REVIEW — ':result.ok?'Completed — ':'HOLD — ')+
      (result.reason||result.blockedMessage||result.reviewMessage||result.logs?.stdout?.[0]||'Download outputs and inspect audit. Engineering release not asserted.');
    renderReviewPanel(commonReview,adaptReview('converters',result));
    for(const o of result.outputs||[])addArtifact(o);
    for(const o of (result.outputs||[]).filter(o=>/\.audit\.json$/i.test(o.name))){
      const panel=make('details'),raw=outputText(o);
      panel.append(make('summary',o.name),make('pre',raw.length>120000?raw.slice(0,120000)+'\n[Preview truncated; download the complete audit]':raw));details.append(panel);
    }
    // Every advance beyond direct exact restore requires a fresh immutable
    // audit and explicit operator selection. Choices match pinned native review.
    if(options.historyAction==='audit'&&fields.route.value==='uxml-to-cii'){
      const auditOut=(result.outputs||[]).find(o=>/\.history\.audit\.json$/i.test(o.name));
      if(auditOut){
        const report=JSON.parse(outputText(auditOut));
        if(Array.isArray(report.changes)&&Array.isArray(report.unsupported)){
          preview={token,report,options};
          const section=make('div',null,{class:'cv-card'});
          section.append(make('h3','Native change review'),make('p',report.changes.length+' proposed changes · '+report.unsupported.length+' unsupported. Original revision is retained.'));
          const table=make('table'),head=make('tr');
          for(const col of ['Record','Change','Evidence','Decision'])head.append(make('th',col));
          const thead=make('thead');thead.append(head);table.append(thead);
          const body=make('tbody'),choices=[];
          let splitNodeInput=null;
          for(const c of report.changes){
            const row=make('tr'),type=String(c.kind||''),fieldSummary=Array.isArray(c.fields)?
              c.fields.map(f=>typeof f==='object'?f.key+': '+(f.before??'—')+' → '+f.value:String(f)).join('; '):
              [c.from,c.to].filter(Boolean).join(' → ');
            row.append(make('td',String(c.record||c.id||'—')),make('td',type),make('td',fieldSummary||JSON.stringify(c).slice(0,600)));
            const cell=make('td'),choice=make('select',null,{'aria-label':'Decision for '+String(c.id||c.record||type)});
            const supported=['wall','process','support-property','move','split','merge','support'].includes(type);
            choice.append(make('option','Review separately',{value:'pending'}));
            if(supported)choice.append(make('option','Approve supported change',{value:'apply'}));
            if(type==='support')choice.append(make('option','Retain native restraint',{value:'retain'}));
            if(!supported){choice.append(make('option','Recover original',{value:'recover'}));if(c.removable)choice.append(make('option','Keep deleted / check connectivity',{value:'remove'}));}
            cell.append(choice);choices.push([c.decision||c.id,choice,type]);row.append(cell);body.append(row);
            if(type==='split'){
              splitNodeInput=make('input',null,{type:'number',min:'1','aria-label':'New CII node'});
              splitNodeInput.value=String(c.newNode||'');cell.append(splitNodeInput);
            }
          }
          table.append(body);section.append(table);
          if(report.unsupported.length)section.append(make('p','Unsupported changes HOLD. No apply operation is available; use original recovery for an unmodified copy.',{class:'cv-note'}));
          else if(report.changes.length){
            const approved=make('input',null,{type:'checkbox'}),label=make('label',null,{class:'cv-check'});
            label.append(approved,make('span','I reviewed the exact native revision and approved the selected changes; engineering acceptance remains on hold.'));
            const apply=make('button','Apply reviewed changes to new output',{type:'button'});
            apply.disabled=true;function enable(){apply.disabled=!approved.checked||choices.some(([,c])=>c.value==='pending');}
            approved.onchange=enable;for(const[,c]of choices)c.onchange=enable;
            apply.onclick=()=>{
              if(!preview||preview.token!==ticket||!approved.checked||choices.some(([,c])=>c.value==='pending'))return;
              const historyDecisions=Object.fromEntries(choices.filter(([id])=>id).map(([id,c])=>[id,c.value]));
              if(splitNodeInput)historyDecisions.newNode=Number(splitNodeInput.value);
              execute({...options,historyAction:'apply',historyDecisions},preview.token);
            };
            section.append(label,apply);
          }
          details.prepend(section);
        }
      }
    }
  }
  async function execute(override,requiredToken){
    if(running||!current)return;
    if(requiredToken!==undefined&&requiredToken!==ticket)return;
    running=true;run.disabled=true;
    const token=++ticket,snapshot=current,route=fields.route.value;
    preview=null;artifacts.replaceChildren();details.replaceChildren();summary.textContent='Converting immutable input…';
    try{
      const options=override||await opts();
      const result=await dispatch(route,snapshot.bytes,snapshot.name,options);
      if(token!==ticket)return;showResult(result,options,token);
      status(result.blocked? 'Conversion HOLD — inspect audit.':'Converter output ready for review.',result.blocked?'hold':'good');
    }catch(e){if(token===ticket){summary.textContent='HOLD — '+e.message;status(summary.textContent,'error');}}
    finally{running=false;run.disabled=false;}
  }
  run.onclick=()=>{if(!current){summary.textContent='Choose a local file or stage an artifact.';return;}execute();};
  return {setInput,run:execute};
}
