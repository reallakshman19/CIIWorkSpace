import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectNativeProfile,shaText,parseSections} from '../core/native-profile.mjs';
import {DEFAULT_OPTIONS,DocumentSession} from '../core/session.mjs';
import {run} from './worker-smoke.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const read=f=>fs.readFileSync(root+'/'+f,'utf8');
const convert=f=>execFileSync('python3',['-c','import sys;sys.path.insert(0,"vendor/dialect");from cii_v11_v14 import convert_bytes;sys.stdout.buffer.write(convert_bytes(open(sys.argv[1],"rb").read(),14,allow_lossy=False).data)',root+'/benchmarks/private/'+f+'.CII'],{cwd:root,maxBuffer:5e6}).toString('utf8');
const call=async(kind,text,args={})=>{const r=await run(kind,{text,options:DEFAULT_OPTIONS,sourceSha:await shaText(text),explicit:true,...args});assert.equal(r.error,undefined,r.error);return r.receipt};
async function custody(text,r){assert.equal(r.source_sha256,await shaText(text));assert.equal(r.post_sha256,await shaText(r.output_text));const n=inspectNativeProfile(r.output_text);assert.equal(n.profile,'V14');assert.equal(n.geometryOk,true);const d=new DocumentSession('A');await d.load('test.CII',new TextEncoder().encode(text));const ticket=await d.ticket();await assert.rejects(d.commit(ticket,r),/confirmation/i);await d.commit(ticket,r,{confirmed:true});d.undo();assert.equal(d.getExport(),text);d.redo();assert.equal(d.getExport(),r.output_text);}
test('Actual V14 native admission: exact Q V11/V14 topology parity and raw authority warnings',async()=>{
 const q11=read('benchmarks/private/Q_V11_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII'),q14=read('benchmarks/private/Q_V14_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII');
 const a=await call('validate',q11),b=await call('validate',q14);
 assert.equal(b.topo.admission,'PASS_BOUNDED_V14');assert.equal(b.topo.input_sha256,await shaText(q14));assert.equal(b.topo.owners.length,707);
 assert.deepEqual(b.topo.issues.map(x=>x.id).sort(),a.topo.issues.map(x=>x.id).sort());
 for(const [name,geometry,admission] of [['BM_CII',true,'PASS_BOUNDED_V14'],['BUD-16-SYS-009',false,null],['SYS-001A-14-10-26',false,null]]){
  const t=read('benchmarks/converter-owner/v14/'+name+'.CII'),r=await call('validate',t);assert.equal(r.native.geometryOk,geometry);assert.equal(r.topo.input_sha256,await shaText(t));assert.equal(r.engineeringHold,true);if(admission)assert.equal(r.topo.admission,admission);
 }
 const t=read('benchmarks/method-c/T.CII'),r=await call('validate',t);
 assert.equal(r.topo.admission,'HOLD_AUX_AUTHORITY');assert.ok(r.topo.admission_issues.some(x=>x.code==='V14_FLANGE_NODE_LAYOUT_UNQUALIFIED'));assert.equal(r.engineeringHold,true);assert.equal(r.topo.input_sha256,await shaText(t));
});
test('Native V14 batch topology and protected rigid replay, including exact undo and reviewed split mass',async()=>{
 const f=convert('F'),r=await call('batch_topology_preview',f,{candidateIds:['M11:460:465:466','M12:499:520:521','M14:460:465:466']});
 assert.equal(r.applied.length,2);assert.equal(r.skipped.length,1);await custody(f,r);
 for(const [source,target,candidateId,weight,pointer] of [['J','K','M14:527:528:529:530',1019.7,216],['K','L','M14:432:433:484:485:486:487:488:522:523',749.99,217]]){
  const text=convert(source),expected=inspectNativeProfile(convert(target)),r=await call('protected_rigid_preview',text,{candidateId,massPolicy:'PROVISIONAL_UNIFORM_LENGTH_ALLOCATION_REVIEW_ONLY'});assert.equal(r.split.oldWeight,weight);assert.equal(r.split.newPointer,pointer);assert.ok(Math.abs(r.split.firstWeight+r.split.secondWeight-weight)<1e-8);assert.equal(r.engineeringHold,true);
  const actual=inspectNativeProfile(r.output_text);assert.deepEqual(actual.elements.map(e=>[e.from,e.to,e.delta,e.pointers]),expected.elements.map(e=>[e.from,e.to,e.delta,e.pointers]));await custody(text,r);
 }
});
test('Native V14 fitting pointers preserve extended layouts, original owner bytes and exact undo',async()=>{
 const baseline=convert('M'),raw=parseSections(baseline),sif=raw.headers.get('SIF&TEES')+1,red=raw.headers.get('REDUCERS')+1,patch=(row,k,x)=>row.slice(0,2+13*k)+String(x).padStart(13,' ')+row.slice(15+13*k);
 // Synthetic extension markers exercise byte preservation only, not engineering semantics.
 const sifMarker=sif+6*14+6,redMarker=red+1;
 raw.lines[sifMarker]=patch(raw.lines[sifMarker],5,'1.234');raw.lines[redMarker]=patch(raw.lines[redMarker],4,'2.345');
 const text=raw.lines.join(raw.eol),v=await call('validate',text),actions=[];
 for(const node of [2400,4460]){
  const p=v.topo.issues.find(q=>q.id==='M15:TRANSITION:'+node).selected_review,n=v.native.elements.find(e=>e.index===p.element);
  actions.push({kind:'set_reducer',candidateId:'M15:TRANSITION:'+node,element:p.element,expected_old:[n.rawOd,n.rawWt],inlet:[p.inlet.od_mm,p.inlet.wt_mm],outlet:[p.outlet.od_mm,p.outlet.wt_mm],profile:p.proposed_raw_reducer.slice(2),authority:'Benchmark only'});
 }
 const tee=v.topo.issues.find(q=>q.id==='M19:370'),slot=tee.raw_sif_slots[0],owner=v.topo.owners.find(o=>o.family==='SIF&TEES'&&o.pointer===slot.pointer);
 actions.push({kind:'set_tee',element:owner.element_index,node:370,type_code:tee.type_code,expected_old_type:slot.raw_type,authority:'Benchmark only'});
 const fresh=v.topo.issues.find(q=>q.id==='M19:4940');
 actions.push({kind:'set_tee',element:472,node:4940,type_code:fresh.type_code,expected_old_type:0,authority:'Benchmark only'});
 const r=await call('fitting_preview',text,{actions});assert.deepEqual(r.actions.map(x=>x.pointer),[16,17,7,43]);assert.equal(r.dialect,'V14');assert.equal(inspectNativeProfile(r.output_text).counts[4],17);await custody(text,r);
 const post=await call('validate',r.output_text);assert.equal(post.topo.admission,'PASS_BOUNDED_V14');for(const p of [16,17])assert.ok(post.topo.owners.some(o=>o.family==='REDUCERS'&&o.pointer===p));for(const [node,pointer] of [[370,7],[4940,43]])assert.ok(post.topo.node_references.some(x=>x.family==='SIF&TEES'&&x.node===node&&x.pointer===pointer));
 const after=parseSections(r.output_text);assert.equal(after.lines[after.headers.get('SIF&TEES')+1+6*14+6],raw.lines[sifMarker]);assert.equal(after.lines[after.headers.get('REDUCERS')+2],raw.lines[redMarker]);
});
const synthetic14=t=>t.replace(/(\#\$ VERSION\r?\n[^\r\n]*?)11\.0000/,(m,p)=>p+'14.0000');
test('V14 native deletion controls and independent closure: exact bytes, no implicit writer',async()=>{
 for(const f of ['P01_zero_leaf','P02_exact_duplicate','P03_mid_zero_material','P04_RRMAT_boundary']){
  const text=synthetic14(read('benchmarks/synthetic/'+f+'.CII')),expected=synthetic14(read('benchmarks/synthetic/'+f+'.expected')),v=await call('validate',text);
  assert.equal(v.topo.admission,'PASS_BOUNDED_V14');assert.equal(v.topo.eligible_actions.length,1);const actionId=v.topo.eligible_actions[0].id,p=await call('delete_preview',text,{actionId}),r=await call('delete_apply',text,{actionId,previewSha:p.preview_sha256});assert.equal(r.output_text,expected);assert.equal(r.export_reviewed_copy,true);
 }
 const text=synthetic14(read('benchmarks/synthetic/D01_facing_40mm.CII'));const r=await call('closure',text,{closureOptions:{tolerance_mm:150}});assert.equal(r.status,'CLOSURE_PREVIEW_ONLY');assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].write_authority,'NONE');assert.equal(r.output_text,undefined);
});
