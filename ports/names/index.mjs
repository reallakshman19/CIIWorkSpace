import {adaptReview} from '../../core/review-adapters.mjs';
import {renderReviewPanel} from '../../ui/review-panel.mjs';
/* Native DOM panel; no iframe, no external resources. */
import * as core from './core.mjs';
import {sourceBranchLabels,sourceEvidenceForClaim} from './vendor/ui/source-provenance.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(act,label,attrs='')=>`<button type="button" data-names-act="${act}" ${attrs}>${esc(label)}</button>`;
const table=(label,cols,body)=>`<div class="names-table" tabindex="0" aria-label="${esc(label)}"><table><thead><tr>${cols.map(c=>'<th>'+esc(c)+'</th>').join('')}</tr></thead><tbody data-names-${body}></tbody></table></div>`;
const css=`
.names-port{display:grid;gap:12px}.names-port .names-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.names-port .names-card{border:1px solid var(--border);border-radius:9px;padding:12px;background:var(--panel)}
.names-port .names-card h2,.names-port .names-card h3{margin:0 0 7px}.names-port p{margin:5px 0 9px}.names-port .names-table{max-height:380px;overflow:auto;border:1px solid var(--border);border-radius:5px}
.names-port table{border-collapse:collapse;width:100%;font-size:12px;text-align:left;white-space:nowrap}.names-port th,.names-port td{padding:5px 6px;border:1px solid var(--border)}
.names-port th{background:var(--panel-alt);position:sticky;top:0;z-index:1}.names-port td input:not([type=checkbox]){min-width:90px;width:100%;max-width:260px}.names-port td input[data-names-key=branch]{min-width:190px}
.names-port .names-code{overflow-wrap:anywhere;font-family:monospace;font-size:11px}.names-port textarea{width:100%;min-height:64px}.names-port .names-hold{color:var(--hold)}.names-port .names-good{color:var(--accent)}
.names-port [hidden]{display:none!important}.names-port pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto}
`;
const option=(v,l,actual)=>'<option value="'+esc(v)+'" '+(actual===v?'selected':'')+'>'+esc(l)+'</option>';
const choices={mode:[['LITERAL','Literal'],['REGEX','Regex']],field:[['NODENAME.BOTH','Both'],['NODENAME.FROM','FROM'],['NODENAME.TO','TO']],scope:[['DOCUMENT','Document'],['ELEMENT','Element'],['BLOCK','Block (exact element)'],['BRANCH','Branch']]};
function nativeDownload(name,bytes,type='application/octet-stream'){
 const href=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');
 a.href=href;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
}
function runWorker(op,args,abort,workerFactory){
 return new Promise((resolve,reject)=>{
  const w=workerFactory?workerFactory():new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});
  let done=false;const finish=(e,v)=>{if(done)return;done=true;clearTimeout(timer);abort.signal.removeEventListener('abort',cancel);w.terminate();e?reject(e):resolve(v)};
  const cancel=()=>finish(Error('Operation cancelled; TARGET0 unchanged'));
  const timer=setTimeout(()=>finish(Error('Operation exceeded 30 s; no output authorized')),30000);
  w.onmessage=({data})=>finish(data.error?Error(data.error):null,data.result);w.onerror=e=>finish(Error(e.message||'Worker error'));
  abort.signal.addEventListener('abort',cancel,{once:true});if(abort.signal.aborted)return cancel();w.postMessage({operation:op,args});
 });
}
export function mount(root,{onUseCii,download,status,workerFactory}={}){
 if(!root?.querySelector)throw Error('Root element required');
 root.innerHTML=`<style>${css}</style><section class="names-port">
 <div class="names-card"><h2>CII Find &amp; Replace</h2><p>Fixed-field proposals · explicit review · immutable TARGET0 · new-copy export. Name edits only; no geometry or solver changes.</p><div class="names-row">
 ${btn('tab-normal','NodeName Find & Replace','aria-pressed="true" class="primary"')}${btn('tab-nodal','Node-Based Name Transfer','aria-pressed="false"')}${btn('cancel','Cancel operation','disabled')}</div></div>
 <div class="names-card"><div class="names-row"><label>TARGET0 CII <input data-names-file="target" type="file" accept=".cii,.CII"></label><span data-names-target></span></div>
 <div data-names-source-area class="names-row"><label>SOURCE CII (optional provenance) <input data-names-file="source" type="file" accept=".cii,.CII"></label><span data-names-source></span></div></div>
 <section class="names-card" data-names-normal><h3>NodeName Find &amp; Replace</h3>
 <p>Literal or regex (g/i/u) only, within qualified NODENAME fields. An exact element filter is required for Element/Block; Branch needs an exact branch label from TARGET0. Shared branch nodes require one consistent complete-node decision.</p>
 <div class="names-row"><label>Import Find/Replace CSV <input data-names-file="normal" type="file" accept=".csv,text/csv"></label>${btn('demo','Load synthetic V14 demo + CSV')}${btn('add','+ Row')}${btn('clear','Clear rules')}${btn('copy','Copy Excel TSV')}${btn('cleanup','Resolve imported CSV (preview)')}${btn('generate','Generate proposals','class="primary"')}</div>
 <details><summary>CSV cleanup options (read-only preview)</summary><div class="names-row">
 <label><input type="checkbox" data-names-clean="trim" checked>Trim</label><label><input type="checkbox" data-names-clean="collapseSpace">Collapse spaces</label>
 <label><input type="checkbox" data-names-clean="suffixOne" checked>Optional final .1</label><label><input type="checkbox" data-names-clean="refSuffix" checked>Optional (REF)</label>
 <label>Replace max chars (0=off) <input type="number" min="0" max="26" value="0" data-names-clean="truncateTo"></label>
 <label>Custom regex <input data-names-clean="customPattern" maxlength="96"></label><label>Normalize to <input data-names-clean="customReplace" maxlength="26"></label></div>
 <p>Smart normalization requires exact SOURCE physical identity; no auto-use or guessing.</p></details>
 <div data-names-clean-report hidden><pre data-names-clean-log></pre><div class="names-row">${btn('cleanup-use','Use accepted rules')}${btn('cleanup-csv','Export accepted CSV')}${btn('cleanup-audit','Export cleanup audit')}</div></div>
 ${table('Editable Find/Replace rules',['#','Find','Replace','Mode','Flags','Field','Scope','From','To','Branch','Recommended choice','Remove'],'rules')}
 <p>Paste two Excel columns into Find; Tab across or Enter for next row.</p>
 <h3>Review proposals <span data-names-normal-count></span></h3><div class="names-row">${btn('approve-all','Approve All')}${btn('approve-safe','Approve All Non-Conflict Proposals')}<span data-names-page-normal></span>${btn('prev','◀')}${btn('next','▶')}</div>
 ${table('Individual byte claims',['Rule','Node/field','Byte range','Original','Proposed','SOURCE branch','SOURCE from','SOURCE to','Decision'],'claims')}
 </section>
 <section class="names-card" data-names-nodal hidden><h3>Node-Based Name Transfer</h3>
 <p>Numeric TARGET0 Node is the only matching authority; optional Find is audit-only. All incident FROM/TO occurrences are reviewed together. Zero-pointer elements require new fixed-width NODENAME records/pointers.</p>
 <div class="names-row"><label>Import CSV (Node, Replace; optional Find) <input data-names-file="nodal" type="file" accept=".csv,text/csv"></label>
 ${btn('add','+ Row')}${btn('clear','Clear rows')}${btn('copy','Copy Excel TSV')}${btn('generate','Generate node-number preview','class="primary"')}${btn('approve-all','Approve All Ready Nodes')}
 <span data-names-page-nodal></span>${btn('prev','◀')}${btn('next','▶')}</div>
 <p>Paste Node and Replace columns (or Find, Node, Replace) into a Node cell. Edits revoke previous approvals.</p>
 ${table('Editable node assignment and preview',['#','Find (information)','Node','Replace','Status','Occurrences','TARGET0 names','New records','Reason / audit','Approval','Remove'],'nodes')}
 <span data-names-nodal-count></span></section>
 <div class="names-card"><h3>Diagnostics &amp; structural changes</h3><div data-names-common-review></div><details><summary>Raw diagnostics</summary><pre data-names-diagnostics></pre></details></div>
 <div class="names-card"><h3>Validate → Apply New Copy → Export</h3>
 <p>Unapproved, rejected and stale claims never enter TARGET1. Existing names and file bytes remain immutable.</p>
 <div class="names-row">${btn('validate','1 · Validate TARGET1','disabled')}${btn('apply','2 · Apply to New Copy','disabled')}${btn('export','3 · Export TARGET1.CII','disabled')}${btn('audit','Export audit JSON','disabled')}${onUseCii?btn('uxml','Export approved TARGET1 as UXML','disabled'):''}</div>
 <p class="names-code">TARGET1 SHA-256: <span data-names-hash>—</span></p><p role="status" data-names-status>Load TARGET0 to begin.</p></div></section>`;
 const scope=root.querySelector('.names-port'),$=sel=>scope.querySelector(sel),$$=sel=>[...scope.querySelectorAll(sel)];
 const controller=new AbortController();let op=null,epoch=0,active='normal',target=null,source=null,fileTicket={target:0,source:0,normal:0,nodal:0},disposed=false;
 let serial=0;
 const freshRule=()=>({...core.newRule(),id:'R'+(++serial)}),freshNode=()=>({...core.newNodalRow(),id:'N'+(++serial)});
 const states={normal:{rows:[freshRule(),freshRule(),freshRule()]},nodal:{rows:[freshNode()]}};
 for(const s of Object.values(states))Object.assign(s,{plan:null,approved:new Map(),validated:null,applied:null,diagnostics:[],cleanup:null,page:0});
 const S=()=>states[active];
 const say=(msg,isError=false)=>{$('[data-names-status]').textContent=msg;$('[data-names-status]').classList.toggle('names-hold',isError);if(typeof status==='function')status(msg,isError?'error':'');};
 const disable=(act,flag)=>$$('[data-names-act="'+act+'"]').forEach(b=>b.disabled=!!flag);
 const busy=()=>!!op;
 function invalidate(s=S(),all=false){
  epoch++;if(op){op.abort();op=null;}
  const affected=all?Object.values(states):[s];for(const v of affected)Object.assign(v,{plan:null,approved:new Map(),validated:null,applied:null,diagnostics:[],cleanup:null,page:0});
 }
 function revoke(s=S()){epoch++;if(op){op.abort();op=null;}s.validated=null;s.applied=null;s.diagnostics=[];}
 function editCell(row,key,val,index,mode=active){
  if(mode==='normal'&&choices[key])return '<select data-names-key="'+key+'" data-names-index="'+index+'" aria-label="'+esc(key+' row '+(index+1))+'">'+choices[key].map(([v,l])=>option(v,l,val)).join('')+'</select>';
  let list=key==='branch'?' placeholder="Exact SOURCE or TARGET branch"':'';
  return '<input data-names-key="'+key+'" data-names-index="'+index+'" aria-label="'+esc(key+' row '+(index+1))+'" value="'+esc(val)+'"'+list+'>';
 }
 const pad=(raw)=>'<td>'+raw+'</td>';
 const tds=a=>a.map(x=>pad(esc(x))).join('');
 function renderRules(){
  const s=states.normal;
  $('[data-names-rules]').innerHTML=s.rows.map((r,i)=>{
    const ds=(s.plan?.diagnostics??[]).filter(d=>d.ruleId===r.id&&d.code==='BRANCH_NODE_CROSSES_SCOPE');
    const advice=ds.length?ds.map(d=>'Node '+(d.node??'?')+': '+(d.branches??[]).join(' / ')+'. Rename complete node or exclude from branch scope; no auto-expansion.').join(' · '):'—';
    return '<tr>'+pad(i+1)+['find','replace','mode','flags','field','scope','from','to','branch'].map(k=>pad(editCell(r,k,r[k],i,'normal'))).join('')+pad(esc(advice))+
      pad(btn('remove','×','data-names-index="'+i+'" aria-label="Remove rule '+(i+1)+'"'))+'</tr>';
  }).join('');
  const labels=sourceBranchLabels(source?.parsed);if(labels.length){const root=$('[data-names-rules]');for(const el of root.querySelectorAll('[data-names-key="branch"]')){const select=document.createElement('select');select.setAttribute('aria-label','Select exact SOURCE branch');select.dataset.namesKey='branch';select.dataset.namesIndex=el.dataset.namesIndex;const current=el.value;select.innerHTML=[option('','Select exact SOURCE branch',current),...labels.map(l=>option(l,l,current)),...(current&&!labels.includes(current)?[option(current,current+' (unverified against SOURCE)',current)]:[])].join('');el.replaceWith(select);}}
 }
 const PAGELEN=200;
 function page(s,count){const max=Math.max(0,Math.ceil(count/PAGELEN)-1);s.page=Math.min(max,Math.max(0,s.page));return [s.page*PAGELEN,(s.page+1)*PAGELEN,max];}
 function renderReview(){
  const s=S(),n=states.normal,nd=states.nodal;
  const claims=n.plan?.claims??[],[from,to,max]=page(n,claims.length);
  $('[data-names-normal-count]').textContent=claims.length+' claims · '+[...n.approved.values()].filter(v=>v==='APPROVED').length+' approved';
  $('[data-names-page-normal]').textContent=(n.page+1)+' / '+(max+1);
  $('[data-names-claims]').innerHTML=claims.slice(from,to).map(c=>{
    const src=sourceEvidenceForClaim(target?.parsed,source?.parsed,c), t=target?.parsed?.elements.find(x=>x.witness===c.targetElementWitness);
    const node=t?(c.fieldIdentity.endsWith('FROM')?t.from:t.to):'?',choice=c.status==='PROPOSED'?'<select data-names-decision="'+esc(c.id)+'" aria-label="Decision '+esc(c.id)+'">'+[['','Pending'],['APPROVED','Approve'],['REJECTED','Reject']].map(([v,l])=>option(v,l,n.approved.get(c.id)||'')).join('')+'</select>':esc(c.status);
    return '<tr>'+tds([c.ruleId,node+' · '+c.fieldIdentity,c.byteStart+'–'+c.byteEnd,c.before.trim(),c.after.trim(),src?.branch??(source?'Unresolved':'—'),src?.from??'—',src?.to??'—'])+pad(choice)+'</tr>';
  }).join('');
  const recs=nd.plan?.records??[],byRecordId=new Map(recs.map(r=>[r.id,r])),[rf,rt,rm]=page(nd,nd.rows.length);
  $('[data-names-page-nodal]').textContent=(nd.page+1)+' / '+(rm+1);
  $('[data-names-nodes]').innerHTML=nd.rows.slice(rf,rt).map((r,k)=>{const i=k+rf,p=byRecordId.get(r.id);
   const check=p?.status==='READY'?'<input type="checkbox" data-names-decision="'+esc(p.id)+'" '+(nd.approved.get(p.id)==='APPROVED'?'checked':'')+' aria-label="Approve node '+esc(p.node)+'">':(p?'Held':'—');
   return '<tr>'+pad(i+1)+['findInfo','findNode','replaceName'].map(k=>pad(editCell(r,k,r[k],i,'nodal'))).join('')+
    tds([p?.status??'Not checked',p?.occurrences??'—',p?.originalNames?.join(' | ')??'—',p?.createRecords??'—',(p?.reason??'—')+(p?.infoMismatch?' · Find differs (info only)':'')])+pad(check)+
    pad(btn('remove','×','data-names-index="'+i+'" aria-label="Remove node row '+(i+1)+'"'))+'</tr>';
  }).join('');
  $('[data-names-nodal-count]').textContent=nd.plan?`${nd.plan.counts.ready} ready · ${nd.plan.counts.held} held · ${nd.plan.counts.fields} fields · ${nd.plan.counts.newRecords} new records`:nd.rows.length+' rows';
  const logs=[...(s.plan?.diagnostics??[]),...s.diagnostics];
  if(active==='nodal')for(const r of recs){if(r.infoMismatch)logs.push({code:'FIND_INFO_ONLY',node:r.node,detail:r.originalNames});if(r.status==='READY'&&r.createRecords)logs.push({code:'CREATE_NODENAME_RECORD',node:r.node,detail:r.audit.filter(a=>a.operation==='CREATE_NAME_RECORD_AND_POINTER')});}
  $('[data-names-diagnostics]').textContent=logs.length?JSON.stringify(logs,null,2):'No diagnostics recorded.';
  renderReviewPanel($('[data-names-common-review]'),adaptReview('names',{diagnostics:logs},{sha:target?.hash??null}));
  const busyFlag=busy(),approved=[...s.approved.values()].includes('APPROVED');
  disable('cancel',!busyFlag);disable('demo',busyFlag);disable('generate',!target||busyFlag);disable('cleanup',!target||busyFlag||!n.rows.some(r=>r.find&&r.replace));
  disable('approve-all',!s.plan||busyFlag);disable('approve-safe',!s.plan||busyFlag);
  disable('validate',!s.plan||!approved||busyFlag);disable('apply',!s.validated||busyFlag);disable('export',!s.applied||busyFlag);disable('uxml',!s.applied||busyFlag);
  disable('audit',!s.plan||busyFlag);$('[data-names-hash]').textContent=s.applied?.target1Hash||s.validated?.target1Hash||'—';
  const cleanup=n.cleanup;$('[data-names-clean-report]').hidden=!cleanup;
  $('[data-names-clean-log]').textContent=cleanup?JSON.stringify({summary:cleanup.summary,report:cleanup.report},null,2):'';
  disable('cleanup-use',!cleanup?.acceptedRules?.length||busyFlag);disable('cleanup-csv',!cleanup||busyFlag);disable('cleanup-audit',!cleanup||busyFlag);
 }
 function showTab(){const normal=active==='normal';$('[data-names-normal]').hidden=!normal;$('[data-names-nodal]').hidden=normal;$('[data-names-source-area]').hidden=!normal;
  for(const b of $$('[data-names-act^="tab-"]')){const selected=b.dataset.namesAct==='tab-'+active;b.classList.toggle('primary',selected);b.setAttribute('aria-pressed',String(selected));}
  renderRules();renderReview();}
 function showFile(key){const f=key==='target'?target:source;const el=$('[data-names-'+key+']');el.classList.add('names-code');el.textContent=f?f.name+' · V'+f.parsed.version+' · '+f.parsed.elements.length+' elements · '+f.hash:'No file loaded';}
 async function call(action,args,assign){
  if(busy())throw Error('Cancel the current operation first');
  const marker=++epoch, abort=new AbortController();op=abort;renderReview();
  try{const r=await runWorker(action,args,abort,workerFactory);if(!disposed&&marker===epoch)await assign(r);}
  catch(e){if(!disposed&&marker===epoch){S().diagnostics=[{code:e.message}];say(e.message,true);}}
  finally{if(op===abort){op=null;if(!disposed){renderRules();renderReview();}}}
 }
 const approved=()=>[...S().approved].filter(([,v])=>v==='APPROVED').map(([id])=>id);
 const actionMode=()=>active==='normal'?'Normal':'Nodal';
 const inputRows=()=>active==='normal'?S().rows:S().rows.filter(r=>r.findNode||r.replaceName||r.findInfo);
 function exactOutputName(){return target.name.replace(/\.cii$/i,'')+'-'+(active==='normal'?'names':'nodal')+'-TARGET1.CII';}
 function exportExact(result,mode='cii'){
  if(mode==='uxml'){return onUseCii(result.bytes,exactOutputName(),{exportUxml:true});}
  // Parent Workbench accepts Uint8Array; standalone fallback saves the same binary.
  if(download)return download(exactOutputName(),result.bytes,'application/octet-stream');
  nativeDownload(exactOutputName(),result.bytes);
 }
 function outputJson(name,data){if(download)return download(name,JSON.stringify(data,null,2),'application/json');nativeDownload(name,JSON.stringify(data,null,2),'application/json');}

 function groupDecision(id,value){
  const s=S();if(active==='nodal'){s.approved.set(id,value);return;}
  const claim=s.plan.claims.find(x=>x.id===id),field=target.parsed.fields.find(f=>f.byteStart===claim?.byteStart&&f.byteEnd===claim?.byteEnd);
  const node=(c)=>{const e=target.parsed.elements.find(e=>e.witness===c.targetElementWitness);return e?(c.fieldIdentity.endsWith('FROM')?e.from:e.to):null};
  if(!field||field.owners.length!==1)throw Error('Ambiguous name owner');
  const siblings=s.plan.claims.filter(c=>c.status==='PROPOSED'&&node(c)===node(claim));
  if(siblings.some(c=>c.after.trim()!==claim.after.trim()))throw Error('Logical node proposals conflict');
  for(const c of siblings)s.approved.set(c.id,value);
 }
 scope.addEventListener('input',e=>{
  const el=e.target,k=el.dataset.namesKey;if(k!==undefined){const s=S(),i=Number(el.dataset.namesIndex);if(!s.rows[i])return;s.rows[i][k]=el.value;
   const caret=typeof el.selectionStart==='number'?[el.selectionStart,el.selectionEnd]:null,wasNodal=active==='nodal';
   invalidate(s);if(wasNodal)s.page=Math.floor(i/PAGELEN);
   renderReview();
   if(wasNodal){const next=$('[data-names-nodes] [data-names-index="'+i+'"][data-names-key="'+k+'"]');next?.focus();if(caret&&next?.setSelectionRange)next.setSelectionRange(...caret);}}
  if(el.dataset.namesClean!==undefined){states.normal.cleanup=null;renderReview();}
 },{signal:controller.signal});
 scope.addEventListener('change',async e=>{
  const el=e.target,key=el.dataset.namesFile;
  if(el.dataset.namesDecision!==undefined){try{revoke();groupDecision(el.dataset.namesDecision,el.type==='checkbox'?(el.checked?'APPROVED':''):el.value);renderReview();say('Approval changed; validate again.');}catch(err){say(err.message,true);renderReview();}return;}
  if(!key)return;
  const f=el.files?.[0],ticket=++fileTicket[key];invalidate(S(),true);
  if(key==='target'){target=null;showFile('target');}
  if(key==='source'){source=null;showFile('source');}
  renderReview();if(!f){say('File cleared; previous approvals revoked.');return;}
  try{const limit=['target','source'].includes(key)?128*1024*1024:5*1024*1024;if(f.size>limit)throw Error('File exceeds input limit');
    if(key==='target'||key==='source'){const bytes=new Uint8Array(await f.arrayBuffer());if(ticket!==fileTicket[key]||disposed)return;
      await call('loadNameSource',[bytes,f.name],r=>{if(ticket!==fileTicket[key])return;if(key==='target')target=r;else source=r;showFile(key);say(key.toUpperCase()+' loaded. Generate proposals; no edits made.');});
    }else{const text=await f.text();if(ticket!==fileTicket[key]||disposed)return;invalidate(states[key]);states[key].rows=key==='normal'?core.parseNormalCsv(text):core.parseNodalCsv(text).map(r=>({...r,id:freshNode().id}));
      renderRules();renderReview();say('CSV imported; review/edit rows, then generate proposals.');}
  }catch(err){say(err.message,true);}
 },{signal:controller.signal});
 scope.addEventListener('paste',e=>{
  const el=e.target,k=el.dataset.namesKey,raw=e.clipboardData?.getData('text/plain')??'';
  if(!raw.includes('\t')||!(active==='normal'&&k==='find'||active==='nodal'&&k==='findNode'))return;
  e.preventDefault();try{const rows=core.parseTsv(raw,active),start=Number(el.dataset.namesIndex),s=S();for(let i=0;i<rows.length;i++){while(s.rows.length<=start+i)s.rows.push(active==='normal'?freshRule():freshNode());Object.assign(s.rows[start+i],rows[i]);}
   invalidate(s);renderRules();renderReview();say('Excel-style rows pasted; prior approvals revoked.');}catch(err){say(err.message,true);}
 },{signal:controller.signal});
 scope.addEventListener('keydown',e=>{
  const el=e.target,k=el.dataset.namesKey;if(e.key!=='Enter'||k===undefined)return;e.preventDefault();let i=Number(el.dataset.namesIndex)+1,s=S();
  if(i>=s.rows.length){s.rows.push(active==='normal'?freshRule():freshNode());invalidate(s);}
  if(active==='nodal')s.page=Math.floor(i/PAGELEN);renderRules();renderReview();
  const panel=$('[data-names-'+active+']');panel.querySelector('[data-names-index="'+i+'"][data-names-key="'+k+'"]')?.focus();
 },{signal:controller.signal});
 scope.addEventListener('click',async e=>{
  const b=e.target.closest('[data-names-act]');if(!b||b.disabled)return;const a=b.dataset.namesAct;
  try{
   if(a.startsWith('tab-')){if(op){epoch++;op.abort();op=null;}active=a.slice(4);showTab();return;}
   if(a==='cancel'){epoch++;op?.abort();op=null;renderReview();say('Operation cancelled. TARGET0 unchanged.');return;}
   const s=S();
   if(a==='add'){s.rows.push(active==='normal'?freshRule():freshNode());invalidate(s);renderRules();renderReview();return;}
   if(a==='remove'){s.rows.splice(Number(b.dataset.namesIndex),1);invalidate(s);renderRules();renderReview();return;}
   if(a==='clear'){s.rows=active==='normal'?[freshRule(),freshRule(),freshRule()]:[freshNode()];invalidate(s);renderRules();renderReview();return;}
   if(a==='prev'||a==='next'){s.page+=a==='prev'?-1:1;renderReview();return;}
   if(a==='copy'){const data=s.rows.map(r=>active==='normal'?[r.find,r.replace]:[r.findInfo,r.findNode,r.replaceName]).map(r=>r.join('\t')).join('\n');if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(data);else nativeDownload('name-rules.tsv',data,'text/tab-separated-values');say('Copied Excel TSV.');return;}
   if(a==='demo'){
    invalidate(s,true);const marker=epoch;
    const response=await fetch(new URL('./demo-v14.CII',import.meta.url));
    if(!response.ok)throw Error('Synthetic demo fixture unavailable');
    const bytes=new Uint8Array(await response.arrayBuffer());if(marker!==epoch||disposed)return;
    target=null;source=null;showFile('target');showFile('source');
    for(const k of ['target','source','normal']){fileTicket[k]++;const input=$('[data-names-file="'+k+'"]');if(input)input.value='';}
    await call('loadNameSource',[bytes,'SYNTHETIC-NAMES-V14.CII'],r=>{target=r;states.normal.rows=core.parseNormalCsv('Find,Replace\r\nOLD-A,NEW-A\r\nOLD-B,NEW-B');showFile('target');say('Synthetic V14 CII + two rules loaded. Generate proposals.');});return;
   }
   if(a==='generate'){invalidate(s);await call('generate'+actionMode(),[target,inputRows()],p=>{s.plan=p;s.page=0;say('Preview ready. Review and explicitly approve.');});return;}
   if(a==='approve-all'||a==='approve-safe'){revoke(s);
    if(active==='nodal'){for(const p of s.plan.records.filter(p=>p.status==='READY'))s.approved.set(p.id,'APPROVED');renderReview();say('Ready nodes approved. Validate separately.');return;}
    await call('normalApprovalSet',[target,s.rows,s.plan,a==='approve-all'],ids=>{for(const id of ids)s.approved.set(id,'APPROVED');say(ids.length?'Approval set. Validate separately.':'No complete non-conflict groups to approve.');});return;}
   if(a==='cleanup'){const opts={};for(const el of $$('[data-names-clean]'))opts[el.dataset.namesClean]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value;await call('cleanupCsv',[target,source,s.rows,opts],r=>{s.cleanup=r;say('Cleanup preview ready; existing rules and TARGET0 unchanged.');});return;}
   if(a==='cleanup-use'){const accepted=s.cleanup?.acceptedRules;if(!accepted?.length)return;const report=s.cleanup;invalidate(s);s.rows=accepted.map(r=>({...r}));s.cleanup=report;renderRules();renderReview();say('Accepted rules copied. Regenerate proposals.');return;}
   if(a==='cleanup-audit'){outputJson('name-cleanup-audit.json',s.cleanup);return;}
   if(a==='cleanup-csv'){const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"',r=s.cleanup.acceptedRules;nativeDownload('name-resolved.csv','Find,Replace,Branch,Scope,From,To,Field,Mode,Flags\r\n'+r.map(x=>[x.find,x.replace,x.branch,x.scope,x.from,x.to,x.field,x.mode,x.flags].map(q).join(',')).join('\r\n'),'text/csv');return;}
   if(a==='audit'){outputJson('cii-name-audit.json',{mode:active,targetHash:target?.hash,sourceHash:source?.hash,plan:s.plan,approved:approved(),validated:s.validated?{target1Hash:s.validated.target1Hash,audit:s.validated.audit}:null});return;}
   if(['validate','apply','export','uxml'].includes(a)){
    const expected=a==='apply'?s.validated?.target1Hash:['export','uxml'].includes(a)?s.applied?.target1Hash:null;
    if(a==='validate'){s.validated=null;s.applied=null;}else if(!expected)throw Error('Validate and apply first.');
    await call('validate'+actionMode(),[target,inputRows(),s.plan,approved()],async r=>{
     if(expected&&r.target1Hash!==expected)throw Error('STALE_VALIDATED_OUTPUT');
     s.diagnostics=[];
     if(a==='validate'){s.validated=r;say('TARGET1 validated in memory; Apply is available.');}
     else if(a==='apply'){s.applied=r;say('Immutable TARGET1 copy ready for export.');}
     else {await exportExact(r,a==='uxml'?'uxml':'cii');say('Verified TARGET1 export '+r.target1Hash);}
    });return;
   }
  }catch(err){say(err.message,true);renderReview();}
 },{signal:controller.signal});
 showFile('target');showFile('source');showTab();
 return {dispose(){disposed=true;epoch++;op?.abort();controller.abort();}};
}
