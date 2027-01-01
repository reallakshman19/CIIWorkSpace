import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {shaText,inspectNativeProfile,parseSections} from '../core/native-profile.mjs';
import {TRANSFER_PROPERTIES,transferMemberCandidates,reviewedNativeCandidates} from '../core/transfer-preview.mjs';
import {propertyAudit,propertyAuditCsv,namesAuditCsv,namesImportDisposition,operatingCaseState} from '../core/transfer-property-audit.mjs';
import {engineeringScheduleCsv,nativeChangeCsv} from '../core/transfer-evidence-export.mjs';
import {reviewedNameRows} from '../ui/transfer-preview-view.mjs';
import {reviewedCandidates} from '../ui/mapping-review.mjs';
import {readCsv} from './transfer-evidence-csv.mjs';
import {run} from './worker-smoke.mjs';
const read=f=>fs.readFileSync(new URL('../benchmarks/'+f,import.meta.url),'utf8'),a=read('method-c/S1.CII'),b=read('method-c/T.CII'),hash=x=>createHash('sha256').update(x).digest('hex');
const call=async(kind,args)=>{const r=await run(kind,args);assert.ok(r.receipt,r.error);return r.receipt};
const fields={diameter:5,wall_thickness:6,insulation_thickness:7,corrosion_allowance:8,...Object.fromEntries(Array.from({length:9},(_,i)=>['temperature'+(i+1),9+i])),...Object.fromEntries(Array.from({length:9},(_,i)=>['pressure'+(i+1),18+i])),insulationDensity:30,fluidDensity:31};
const cases=Object.keys(fields).filter(k=>/^(temperature|pressure)/.test(k));
const catalog=['nodeName','nodeAttachments','nodeRestraints',...Object.keys(fields),'materialId','lineName','memberAttachments'];
const literal=(text)=>{const lines=text.split(/\r?\n/),start=lines.findIndex(x=>x.trim()==='#$ ELEMENTS')+1,unit=lines.findIndex(x=>x.trim()==='#$ UNITS')+1,misc=lines.findIndex(x=>x.trim()==='#$ MISCEL_1')+1;assert.ok(start&&unit&&misc);return {lines,start,unit,misc,token:(i,k)=>lines[start+15*i+Math.floor(k/6)].slice(2+13*(k%6),15+13*(k%6))};};
function rawOracle(t,i,id){
 const k=fields[id],token=t.token(i,k),raw=Number(token.replace(/[dD]/g,'E')),isSentinel=v=>Math.abs(v+1.0101)<1e-4;let origin=i,value=raw,state='VALUE';
 if(isSentinel(raw)){if(k<=11||k===18){while(origin>=0&&isSentinel(Number(t.token(origin,k).replace(/[dD]/g,'E'))))origin--;if(origin>=0){value=Number(t.token(origin,k).replace(/[dD]/g,'E'));state='CARRY_FORWARD';}else{value=null;state='UNSET_UNRESOLVED';}}else{value=null;origin=-1;state='UNSET_UNRESOLVED';}}
 if(cases.includes(id)&&value===0){value=null;state='NATIVE_ZERO_UNSET';}
 if(value!==null){if(id.startsWith('pressure')){assert.match(t.lines[t.unit+6+8].trim(),/^KPa$/i);}
 if(id.endsWith('Density')){assert.match(t.lines[t.unit+6+(id==='fluidDensity'?12:11)].trim(),/^kg\.cu\.cm\.$/i);value*=1e6;}
 if(id.startsWith('temperature')){const u=t.lines[t.unit+6+6].trim();if(u==='F'){value=(value-32)*5/9;if(Math.abs(value)<1e-9)state='VALUE_ZERO_C_EXPLICIT';}else assert.equal(u,'C');}}
 return {token,raw,value,state,origin};
}
async function mapped(){
 const h={sourceSha:hash(a),targetSha:hash(b)},anchors=[['3870','870'],['4960','1060']].map(([source,target])=>({source,target,...h})),initial=anchors.map(x=>({nodeA:x.source,nodeB:x.target,...h,confirmed:true})),tolerance={x:100,y:100,z:100};
 const first=await call('compareC',{a,b,options:{pairs:initial,anchors,tolerance}}),pairs=[...initial,...reviewedCandidates(first,initial,anchors,new Set()).accepted.map(p=>({...p,...h,confirmed:true}))],mappingReceipt=await call('compareC',{a,b,options:{pairs,anchors,tolerance}}),members=transferMemberCandidates(inspectNativeProfile(a),inspectNativeProfile(b),pairs).filter(q=>q.status==='UNIQUE_ENDPOINT_MEMBER_REVIEW').map(q=>({elementA:q.elementA,elementB:q.elementB,confirmed:true}));
 assert.equal(pairs.length,41);assert.equal(members.length,38);return {...h,mappingReceipt,confirmedPairs:pairs,confirmedMembers:members,properties:catalog,acknowledged:true};
}
const sameValue=(x,y)=>y===null?assert.equal(x,null):assert.ok(Math.abs(x-y)<=Math.max(1e-10,Math.abs(y)*1e-12),String(x)+' != '+y);
test('E11–13 actual S1/T all 30 properties, 36 case-direction dispositions, literal tokens, line/name witnesses and exact reviewed name edits',async()=>{
 assert.deepEqual(TRANSFER_PROPERTIES.map(p=>p.id),catalog);const base=await mapped(),A=literal(a),B=literal(b),result=[];
 for(const direction of ['A_TO_B','B_TO_A']){
  const options={...base,direction},p=await call('transfer_preview',{a,b,options}),src=direction==='A_TO_B'?A:B,tgt=direction==='A_TO_B'?B:A,coverage=propertyAudit(p,TRANSFER_PROPERTIES),flat=readCsv(engineeringScheduleCsv(p)),ns=readCsv(namesAuditCsv(p));
  assert.equal(p.rows.length,41*3+38*27);assert.equal(flat.length,1149);assert.equal(ns.length,79);
  assert.equal(coverage.length,30);assert.ok(coverage.every(g=>g.disposition==='REVIEWED_ROWS_ACCOUNTED'&&g.expected===g.rows&&g.writeAuthority==='NONE'));assert.equal(coverage.reduce((s,g)=>s+g.rows,0),p.rows.length);assert.equal(readCsv(propertyAuditCsv(p,TRANSFER_PROPERTIES)).length,30);
  const tally={};let scalar=0;
  for(const [i,r] of p.rows.entries()){
   if(fields[r.property]!=null){for(const [v,t,e] of [[r.proposed,src,r.source.element],[r.before,tgt,r.target.element]]){
    const q=rawOracle(t,e,r.property);assert.equal(v.raw,q.raw);assert.equal(v.status,q.state);sameValue(v.value,q.value);assert.equal(v.fieldWitness.raw,q.token);assert.equal(v.fieldWitness.recordSha256,hash(v.fieldWitness.record));
    if(q.origin>=0&&q.origin!==e){assert.equal(v.fieldWitness.carryForward.origin.element,q.origin);assert.equal(v.fieldWitness.carryForward.origin.raw,t.token(q.origin,fields[r.property]));assert.equal(v.fieldWitness.carryForward.origin.recordSha256,hash(v.fieldWitness.carryForward.origin.record));}
   }scalar++;if(cases.includes(r.property)){tally[r.property]=(tally[r.property]??0)+1;assert.equal(flat[i].source_operating_case_state,operatingCaseState(r.property,r.proposed));assert.equal(flat[i].target_operating_case_state,operatingCaseState(r.property,r.before));if(!['temperature1','temperature2','temperature3','pressure1'].includes(r.property))assert.equal(r.nativeTransfer.eligible,false);}}
   if(r.property==='materialId'){for(const [v,t,e]of [[r.proposed,src,r.source.element],[r.before,tgt,r.target.element]]){const raw=t.lines[t.misc+Math.floor(e/6)].slice(2+13*(e%6),15+13*(e%6));assert.equal(v.fieldWitness.raw,raw);assert.equal(Number(raw),v.raw);}}
   if(r.property==='lineName'){for(const [v,t]of [[r.proposed,src],[r.before,tgt]]){const w=v.fieldWitness;assert.equal(t.lines[w.row-1],w.record);if(w.status==='EXACT_LABEL_RECORD_REVIEW')assert.equal(w.raw.trim()||null,v.value);assert.equal(r.nativeTransfer.eligible,false);}}
  }
  assert.equal(scalar,38*24);assert.equal(Object.keys(tally).length,18);assert.ok(Object.values(tally).every(n=>n===38));
  const names=reviewedNativeCandidates(p).filter(x=>x.kind==='name');assert.equal(names.length,direction==='A_TO_B'?29:30);
  const copy=await call('reviewed_transfer_copy',{a,b,options,reviewCopy:{previewSha:p.receiptSha256,selectedRows:names.map(n=>n.row),acknowledged:true}});
  const original=direction==='A_TO_B'?b:a,old=inspectNativeProfile(original),after=inspectNativeProfile(copy.output_text),selected=new Map(names.map(n=>[n.target.node,n.proposed]));assert.equal(copy.undoSha256,hash(original));assert.equal(copy.nameChanges.length,names.length);assert.deepEqual(after.frames,old.frames);const inv=parseSections(copy.output_text),undo=copy.nameUndo;if(undo.insertedLines.length)assert.deepEqual(inv.lines.splice(undo.insertionLine-1,undo.insertedLines.length),undo.insertedLines);for(const e of undo.changedLines){assert.equal(inv.lines[e.line-1],e.newLine);inv.lines[e.line-1]=e.oldLine;}assert.equal(inv.lines.join(inv.eol),original);
  for(const n of after.nodes){const previous=old.nodes.find(x=>x.id===n.id);assert.equal(n.nodeName,selected.get(n.id)??previous.nodeName);}
  const audit=readCsv(nativeChangeCsv(copy));assert.equal(audit.length,names.length);assert.ok(audit.every(x=>x.kind==='NAME'&&x.undo_sha===hash(original)));
  result.push({direction,properties:coverage.length,rows:p.rows.length,caseDirections:Object.keys(tally).length,caseRows:Object.values(tally).reduce((x,y)=>x+y,0),scalarRows:scalar,names:names.length,lineLabels:ns.filter(x=>x.property==='lineName').length,nameImportRows:reviewedNameRows(p).length,post:copy.postSha256,undo:copy.undoSha256,coverage});
  if(process.env.E11_EVIDENCE){fs.mkdirSync(process.env.E11_EVIDENCE,{recursive:true});for(const [label,csv]of [['property-coverage',propertyAuditCsv(p,TRANSFER_PROPERTIES)],['engineering',engineeringScheduleCsv(p)],['names',namesAuditCsv(p)],['names-native-audit',nativeChangeCsv(copy)]])fs.writeFileSync(process.env.E11_EVIDENCE+'/'+direction+'-'+label+'.csv',csv);}
 }
 console.log(JSON.stringify({releasePropertyAudit:result,sourceUnchanged:hash(a)===base.sourceSha,targetUnchanged:hash(b)===base.targetSha}));
});
test('Property dispositions include unselected and empty member scope; naming collision/no-op/unsafe and line-label remain explicit',()=>{
 const base={property:'nodeName',status:'PROPOSED_REVIEW_ONLY',before:{value:'OLD'},proposed:{value:'NEW'},target:{node:'2'}};
 const rows=[base,{...base,status:'UNCHANGED'},{...base,status:'WARNING_REVIEW_ONLY'},{...base,proposed:{value:'=1+2'}},{...base,property:'lineName'}];
 assert.deepEqual(rows.map(namesImportDisposition),['NAMES_TAB_REVIEW_CANDIDATE','UNCHANGED_NO_EDIT','REVIEW_ONLY','SPREADSHEET_UNSAFE_REVIEW_ONLY','LINE_LABEL_REVIEW_ONLY']);
 const p={properties:['wall_thickness'],counts:{pairs:1,members:0},rows:[]},m=propertyAudit(p,TRANSFER_PROPERTIES);assert.equal(m.length,30);assert.equal(m.find(q=>q.property==='wall_thickness').disposition,'NO_SELECTED_MAPPING_WARNING');assert.equal(m.find(q=>q.property==='nodeName').disposition,'NOT_SELECTED');assert.deepEqual(reviewedNameRows({rows}),[['OLD','2','NEW']]);
});

function replaceField(text,i,k,value){
 const q=parseSections(text),row=q.headers.get('ELEMENTS')+1+15*i+Math.floor(k/6),start=2+13*(k%6),raw=String(value).padStart(13,' ');assert.equal(raw.length,13);q.lines[row]=q.lines[row].slice(0,start)+raw+q.lines[row].slice(start+13);return q.lines.join(q.eol);
}
async function explicitPair(a,b,props,indices=[11]){
 const A=inspectNativeProfile(a),B=inspectNativeProfile(b),h={sourceSha:hash(a),targetSha:hash(b)},pairs=[...new Set(indices.flatMap(i=>[A.elements[i].from,A.elements[i].to]))].map(n=>({nodeA:n,nodeB:n,confirmed:true,...h}));assert.ok(pairs.every(p=>B.nodes.some(n=>n.id===p.nodeB)));
 const mappingReceipt=await call('compareC',{a,b,options:{pairs}});
 const confirmedMembers=transferMemberCandidates(A,B,pairs).filter(m=>m.status==='UNIQUE_ENDPOINT_MEMBER_REVIEW'&&indices.includes(m.elementA)).map(q=>({elementA:q.elementA,elementB:q.elementB,confirmed:true}));assert.equal(confirmedMembers.length,indices.length);
 return {...h,mappingReceipt,confirmedPairs:pairs,confirmedMembers,properties:props,acknowledged:true};
}
test('E12 derived fixed-token populated T1–9/P1–9, different C/F and kPa/bar units, no broader copy authority; unset and overflow kept explicit',async()=>{
 const i=11,q=parseSections(b),u=q.headers.get('UNITS')+1,f=(r,k,t)=>r.slice(0,2+13*k)+String(t).padStart(13,' ')+r.slice(15+13*k);
 q.lines[u+1]=f(f(f(q.lines[u+1],0,'1'),1,'0'),2,'0.0689476');q.lines[u+12]='  F';q.lines[u+13]='  F';q.lines[u+14]='  bar';
 let fModel=q.lines.join(q.eol),cModel=b;
 for(let j=0;j<9;j++){fModel=replaceField(fModel,i,9+j,32+18*(j+1));cModel=replaceField(cModel,i,9+j,10*(j+1));fModel=replaceField(fModel,i,18+j,j+1);cModel=replaceField(cModel,i,18+j,100*(j+1));}
 // Modify genuine fixed-width source inputs in memory; original fixture is unchanged.
 // T9 below absolute zero; P9 unset marker not a number; density unrepresentable after kg/cm3 conversion.
 fModel=replaceField(replaceField(replaceField(fModel,i,17,'-460'),i,26,'-1.0101'),i,31,'1E+308');
 fModel=replaceField(replaceField(replaceField(replaceField(fModel,i-1,9,'50'),i,9,'-1.0101'),i-1,18,'1'),i,18,'-1.0101');
 const base=await explicitPair(fModel,cModel,[...cases,'fluidDensity']),out=[];
 for(const direction of ['A_TO_B','B_TO_A']){
  const p=await call('transfer_preview',{a:fModel,b:cModel,options:{...base,direction}});
  assert.equal(p.rows.length,19);const forward=direction==='A_TO_B';
  for(let j=0;j<8;j++){for(const [id,expected] of [['temperature'+(j+1),10*(j+1)],['pressure'+(j+1),100*(j+1)]]){const r=p.rows.find(x=>x.property===id);sameValue(r.proposed.value,expected);sameValue(r.before.value,expected);assert.equal(r.status,'UNCHANGED');assert.equal(r.nativeTransfer.eligible,false);}}
  for(const id of ['temperature1','pressure1']){const r=p.rows.find(x=>x.property===id),v=forward?r.proposed:r.before;assert.equal(v.status,'CARRY_FORWARD');assert.equal(v.fieldWitness.carryForward.origin.element,i-1);assert.equal(v.fieldWitness.carryForward.origin.rawNumeric,id==='temperature1'?50:1);assert.equal(v.fieldWitness.carryForward.origin.recordSha256,hash(v.fieldWitness.carryForward.origin.record));}const temp=p.rows.find(x=>x.property==='temperature9'),pressure=p.rows.find(x=>x.property==='pressure9'),density=p.rows.find(x=>x.property==='fluidDensity'),v=forward?'proposed':'before';
  assert.equal(operatingCaseState(temp.property,temp[v]),'BELOW_ABSOLUTE_ZERO_WARNING');assert.match(temp.warnings.join(' '),/below absolute zero/);assert.equal(temp.status,'WARNING_REVIEW_ONLY');assert.equal(pressure[v].status,'UNSET_UNRESOLVED');assert.equal(pressure[v].value,null);assert.equal(density[v].status,'NUMERIC_UNREPRESENTABLE');assert.equal(density[v].value,null);assert.ok(p.rows.every(r=>!r.nativeTransfer?.eligible));out.push({direction,caseFields:18,equalConverted:16,belowAbsoluteZero:1,unresolvedSentinel:1,unrepresentableDensity:1,carryOrigins:2});
 }
 console.log(JSON.stringify({derivedOperatingCaseControls:out}));
});
test('E14 original V11/V14 controls: BM cross-dialect both directions, four real geometry-diagnostic models retain their existing warnings',async()=>{
 const paths=['v11/BM_CII.CII','v14/BM_CII.CII','v11/BUD-16-SYS-009.CII','v14/BUD-16-SYS-009.CII','v11/SYS-001A-14-10-26.CII','v14/SYS-001A-14-10-26.CII'];
 const parsed=paths.map(f=>{const text=read('converter-owner/'+f),p=inspectNativeProfile(text);assert.ok(p.ok);assert.equal(p.profile,f.startsWith('v11')?'V11':'V14');return {f,text,p};});
 const evidence=parsed.map(({f,text,p})=>({file:f,sha:hash(text),profile:p.profile,elements:p.elements.length,geometryOk:p.geometryOk,cycleMm:p.maxCycleMm,seedMm:p.maxSeedMm,issues:p.problems.map(x=>x.code??x.kind)}));
 assert.ok(parsed.slice(0,2).every(x=>x.p.geometryOk));assert.ok(parsed.slice(2).every(x=>!x.p.geometryOk&&x.p.problems.some(q=>q.kind==='CYCLE_RESIDUAL')));
 const a=parsed[0].text,b=parsed[1].text,base=await explicitPair(a,b,catalog,[0]);
 for(const direction of ['A_TO_B','B_TO_A']){
  const p=await call('transfer_preview',{a,b,options:{...base,direction}});assert.equal(p.rows.length,33);assert.equal(p.sourceProfile,direction==='A_TO_B'?'V11':'V14');assert.equal(p.targetProfile,direction==='A_TO_B'?'V14':'V11');assert.ok(p.warnings.some(w=>w.includes('Different CII dialects')));assert.ok(p.rows.filter(r=>r.kind==='MEMBER_PROPERTY').every(r=>r.nativeTransfer.eligible===false));assert.equal(p.write_authority,'NONE');
 }
 for(const x of parsed.slice(2)){const h={sourceSha:hash(x.text),targetSha:hash(x.text)},n=x.p.nodes[0].id,r=await run('compareC',{a:x.text,b:x.text,options:{pairs:[{nodeA:n,nodeB:n,...h,confirmed:true}]}});assert.ok(!r.receipt||r.receipt.write_authority==='NONE');}
 console.log(JSON.stringify({realNativeProfileControls:evidence,additionalOriginals:['S1.CII','T.CII'],crossDialectDirections:2}));
});
