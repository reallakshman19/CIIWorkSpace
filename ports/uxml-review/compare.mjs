import {mountCompare} from './workspace.mjs';
export async function mount(root,host){
 root.innerHTML='<div class="ux-toolbar" role="tablist" aria-label="UXML Compare mode"><button role="tab" aria-selected="true" data-ux-mode="manual">Manual compare</button><button role="tab" aria-selected="false" data-ux-mode="templates">Templates</button></div><section data-ux-pane="manual"></section><section data-ux-pane="templates" hidden></section>';
 const manual=root.querySelector('[data-ux-pane="manual"]'),templates=root.querySelector('[data-ux-pane="templates"]'),m=mountCompare(manual,host);let t=null,mode='manual',visible=true;
 async function setMode(next){mode=next;manual.hidden=mode!=='manual';templates.hidden=mode!=='templates';root.querySelectorAll('[data-ux-mode]').forEach(e=>e.setAttribute('aria-selected',String(e.dataset.uxMode===mode)));m?.setVisible?.(visible&&mode==='manual');if(mode==='templates'&&!t){const {mountWorkflow}=await import('../workflow-templates/workspace.mjs');if(!t)t=mountWorkflow(templates,host);}t?.setVisible?.(visible&&mode==='templates');}
 root.querySelectorAll('[data-ux-mode]').forEach(e=>e.onclick=()=>setMode(e.dataset.uxMode).catch(err=>{templates.textContent=String(err.message??err);}));return {setVisible(v){visible=v;m?.setVisible?.(v&&mode==='manual');t?.setVisible?.(v&&mode==='templates');}};
}
