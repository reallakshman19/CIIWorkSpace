import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {run} from './worker-smoke.mjs';
import {DocumentSession,DEFAULT_OPTIONS} from '../core/session.mjs';
import {inspectNativeProfile,parseSections,shaText} from '../core/native-profile.mjs';
const read=f=>fs.readFileSync(new URL('../benchmarks/private/'+f,import.meta.url),'utf8');
const patch=(r,k,v)=>r.slice(0,2+13*k)+String(v).padStart(13,' ')+r.slice(15+13*k);
async function deny(text,post,receipt={}){
 assert.equal(inspectNativeProfile(post).geometryOk,true,'falsifier must remain structurally admitted');
 const d=new DocumentSession('A');await d.load('audit.CII',new TextEncoder().encode(text));const ticket=await d.ticket();
 await assert.rejects(d.commit(ticket,{...receipt,source_sha256:ticket.sha,post_sha256:await shaText(post),output_text:post},{confirmed:true}),/WARNING_REDUCER_AUTHORITY/);
 assert.equal(d.getExport(),text);assert.equal(d.canUndo,false);assert.equal(d.original.sha,ticket.sha);
}
for(const version of [11,14])test('Exact mutation custody: V'+version+' same-count reducer record changes rejected with and without fitting label',async()=>{
 const text=read('Q_V'+version+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'),n=inspectNativeProfile(text),owner=n.owners.find(o=>o.family==='REDUCERS'),p=parseSections(text),i=p.headers.get('REDUCERS')+1+(owner.pointer-1)*(version===14?2:1);
 p.lines[i]=patch(patch(p.lines[i],0,'500.0'),1,'10.0');const post=p.lines.join(p.eol);
 assert.equal(inspectNativeProfile(post).counts[4],n.counts[4]);
 await deny(text,post,{status:'EXPLICIT_FITTING_POINTER_PREVIEW_ONLY',actions:[{kind:'set_reducer',element:owner.element,pointer:owner.pointer,outlet:[500,10],authority:'adversarial'}]});
 await deny(text,post,{status:'EXPLICIT_TOPOLOGY_REVIEW_PREVIEW'});
 if(version===14){const q=parseSections(text);q.lines[i+1]=patch(q.lines[i+1],4,'2.345');await deny(text,q.lines.join(q.eol),{});}
});
test('Exact mutation custody: genuine reducer preview admits only canonical bytes and receipt',async()=>{
 const text=read('M.CII'),sourceSha=await shaText(text),v=(await run('validate',{text,options:DEFAULT_OPTIONS})).receipt,f=v.topo.issues.find(x=>x.id==='M15:TRANSITION:4460'),q=f.selected_review,e=v.native.elements[q.element],action={kind:'set_reducer',candidateId:f.id,element:q.element,expected_old:[e.rawOd,e.rawWt],inlet:[q.inlet.od_mm,q.inlet.wt_mm],outlet:[q.outlet.od_mm,q.outlet.wt_mm],profile:q.proposed_raw_reducer.slice(2),authority:'audit positive'};
 const {receipt:r,error}=await run('fitting_preview',{text,sourceSha,options:DEFAULT_OPTIONS,explicit:true,actions:[action]});assert.ok(r,error);
 const n=inspectNativeProfile(r.output_text),old=n.owners.find(o=>o.family==='REDUCERS'&&o.pointer!==r.actions[0].pointer),p=parseSections(r.output_text),i=p.headers.get('REDUCERS')+old.pointer;
 p.lines[i]=patch(patch(p.lines[i],0,'500.0'),1,'10.0');await deny(text,p.lines.join(p.eol),r);
 const pressure=parseSections(r.output_text),row=pressure.headers.get('ELEMENTS')+1+3;pressure.lines[row]=patch(pressure.lines[row],1,'99.0');await deny(text,pressure.lines.join(pressure.eol),r);
 await deny(text,r.output_text,{...r,actions:[{...r.actions[0],adjacent_evidence:{forged:true}}]});
 const eol=r.output_text.includes('\r\n')?r.output_text.replaceAll('\r\n','\n'):r.output_text.replaceAll('\n','\r\n');await deny(text,eol,r);
 const d=new DocumentSession('B');await d.load('valid.CII',new TextEncoder().encode(text));await d.commit(await d.ticket(),r,{confirmed:true});assert.equal(await shaText(d.getExport()),r.post_sha256);d.undo();assert.equal(d.getExport(),text);d.redo();assert.equal(d.getExport(),r.output_text);
});
