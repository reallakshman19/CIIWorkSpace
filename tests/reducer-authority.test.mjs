import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {run} from './worker-smoke.mjs';
import {DEFAULT_OPTIONS,DocumentSession} from '../core/session.mjs';
import {shaText,parseSections,inspectNativeProfile} from '../core/native-profile.mjs';
const root=fileURLToPath(new URL('../benchmarks/private/',import.meta.url)),read=f=>fs.readFileSync(root+f,'utf8');
const patch=(r,k,v)=>r.slice(0,2+k*13)+String(v).padStart(13,' ')+r.slice(15+k*13),row=v=>'  '+v.map(x=>String(x).padStart(13,' ')).join('');
// Independent adversarial construction of the reviewer's admitted wrong reducer.
function badPost(text,version){
 const p=parseSections(text),el=p.headers.get('ELEMENTS')+1,ctl=p.headers.get('CONTROL')+1,red=p.headers.get('REDUCERS'),old=inspectNativeProfile(text).counts[4],pointer=old+1,st=el+2*15;
 p.lines[st]=patch(p.lines[st],5,'500.00000');p.lines[st+1]=patch(p.lines[st+1],0,'10.00000');
 const ints=l=>l.trim().split(/\s+/).every(x=>/^\d+$/.test(x));const iel=ints(p.lines[st+12])&&ints(p.lines[st+13])&&ints(p.lines[st+14])?st+12:st+9;
 p.lines[iel+2]=patch(p.lines[iel+2],0,pointer);p.lines[ctl]=patch(p.lines[ctl],4,pointer);
 const insert=red+1+old*(version===14?2:1),records=[row(['400.0','9.0','10.0','0.0','0.0'])];if(version===14)records.push(row(['0.0','0.0','0.0','0.0','0.0']));p.lines.splice(insert,0,...records);
 return p.lines.join(p.eol);
}
for(const version of [11,14])test('Audit P0-01 native V'+version+' unsupported reducer rejects worker and confirmed commit',async()=>{
 const text=read('Q_V'+version+'_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'),sourceSha=await shaText(text),action={kind:'set_reducer',element:2,expected_old:[219.1,7.0358],inlet:[500,10],outlet:[400,9],profile:[10,0,0],authority:'Audit negative'};
 for(const a of [action,{...action,candidateId:'M15:TRANSITION:30'},{...action,candidateId:'M15:TRANSITION:2400'}]){const r=await run('fitting_preview',{text,sourceSha,options:DEFAULT_OPTIONS,explicit:true,actions:[a]});assert.match(r.error,/WARNING_REDUCER_AUTHORITY/);assert.equal(r.receipt,undefined);}
 const post=badPost(text,version);assert.equal(inspectNativeProfile(post).geometryOk,true);const session=new DocumentSession('A');await session.load('negative.CII',new TextEncoder().encode(text));const t=await session.ticket();
 const preview={source_sha256:sourceSha,post_sha256:await shaText(post),output_text:post,status:'EXPLICIT_FITTING_POINTER_PREVIEW_ONLY',actions:[{...action,element:2,pointer:18,candidate_id:'M15:TRANSITION:30',adjacent_evidence:{forged:true}}]};
 await assert.rejects(session.commit(t,preview,{confirmed:true}),/WARNING_REDUCER_AUTHORITY/);assert.equal(session.getExport(),text);assert.equal(await shaText(text),sourceSha);assert.equal(session.canUndo,false);
});
test('Fresh diagnosed legitimate transition rejects arbitrary inlet/outlet/profile, stale source and reversed port ordering',async()=>{
 const text=read('M.CII'),sourceSha=await shaText(text),v=(await run('validate',{text,options:DEFAULT_OPTIONS})).receipt,f=v.topo.issues.find(x=>x.id==='M15:TRANSITION:4460'),p=f.selected_review,e=v.native.elements[p.element],good={kind:'set_reducer',candidateId:f.id,element:p.element,expected_old:[e.rawOd,e.rawWt],inlet:[p.inlet.od_mm,p.inlet.wt_mm],outlet:[p.outlet.od_mm,p.outlet.wt_mm],profile:p.proposed_raw_reducer.slice(2),authority:'Audit valid controlled transaction'};
 assert.equal(good.outlet[1],6.0198);for(const a of [{...good,inlet:[500,10]},{...good,outlet:[114.3,5.5372]},{...good,inlet:good.outlet,outlet:good.inlet},{...good,profile:[1,0,0]},{...good,candidateId:'M15:TRANSITION:2400'}]){const r=await run('fitting_preview',{text,sourceSha,options:DEFAULT_OPTIONS,explicit:true,actions:[a]});assert.match(r.error,/WARNING_REDUCER_AUTHORITY/);}
 const r=await run('fitting_preview',{text,sourceSha,options:DEFAULT_OPTIONS,explicit:true,actions:[good]});assert.equal(r.error,undefined,r.error);assert.equal(r.receipt.actions[0].outlet[1],6.0198);assert.equal(r.receipt.actions[0].candidate_id,f.id);assert.equal(await shaText(text),sourceSha);
});
