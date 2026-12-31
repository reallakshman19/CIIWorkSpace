import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SAMPLE,buildXmlBuilder,createBuilderModel} from '../ports/xml-builder/builder.mjs';
import {mount} from '../ports/xml-builder/index.mjs';
import {installSimpleXmlDom} from '../ports/xml-builder/evidence/simple-xml-dom.test-adapter.mjs';
import {buildBuilderTopologyModel} from '../ports/xml-builder/vendor/tabs/model-converters/xml-cii-topology-5b-panel.js';
import {inspectNativeProfile} from '../core/native-profile.mjs';
installSimpleXmlDom();
const count=(xml,re)=>(xml.match(re)||[]).length;
const table=(coords,{supports='',components='',branches='BranchName\tNodeNumber\tBoreMm\tWallThickness\tOutsideDiameter\n/B1\t10\t100\t6\t114.3'}={})=>({branchRows:branches,coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n'+coords.map((p,i)=>'/B1\t'+(10+10*i)+'\t'+p.join('\t')).join('\n'),restraintRows:supports,weightRows:components,dtxrRows:''});
test('native XML Builder entry exported; source sample emits 3 physical stations, 2 InputXML members, support owner at first node',()=>{
 assert.equal(typeof mount,'function');
 const r=buildXmlBuilder(SAMPLE);
 assert.deepEqual(r.summary,{branches:1,nodes:3,restraints:1,dtxr:1,missingPos:0});
 assert.equal(r.hold.length,0);assert.equal(r.uxmlHold.length,0);
 assert.equal(r.inputDiagnostics.elementCount,2);assert.equal(r.inputDiagnostics.rigidCount,1);assert.match(r.inputXmlText,/RIGID WEIGHT="117\.679800"/);assert.equal(r.inputDiagnostics.supportSlots,1);
 assert.match(r.inputXmlText,/<RESTRAINT NUM="1" NODE="100\.000000" TYPE="17\.000000"[^>]+FRIC_COEF="0\.300000"/);
 assert.match(r.psiXmlText,/<Type>\+Y<\/Type>/);assert.match(r.psiXmlText,/<DistanceUnits>mm<\/DistanceUnits>/);
 assert.equal(count(r.xmlText,/<Node>/g),3);
 assert.equal(count(r.psiXmlText,/<Node>/g),4); // paired source member ports, not additional physical nodes
 assert.equal(count(r.psiXmlText,/<Restraint>/g),1);
 assert.match(r.inputXmlText,/DIAMETER="114\.300000"/);
 assert.match(r.inputXmlText,/MODULUS="-1\.010100"/);
 assert.equal(r.authority,'REVIEW_ONLY');
 const m=buildBuilderTopologyModel(r.xmlText,'100');
 assert.equal(m.branches[0].nodes.length,3);
 assert.deepEqual(m.branches[0].routePoints,[{x:0,y:0,z:0},{x:500,y:0,z:0},{x:750,y:0,z:0}]);
});
test('source original two-node demo preserved as raw view, missing explicit OD not guessed from bore',()=>{
 const original={...SAMPLE,branchRows:SAMPLE.branchRows.replace(/\tOutsideDiameter\tMaterialCode/,'').replace(/\t114\.3\t177/,''),coordinateRows:SAMPLE.coordinateRows.split('\n').slice(0,3).join('\n'),weightRows:SAMPLE.weightRows.split('\n').slice(0,3).join('\n'),dtxrRows:''};
 const r=buildXmlBuilder(original);
 assert.equal(r.summary.nodes,2);assert.equal(r.inputXmlText,'');assert.ok(r.hold.some(x=>x.includes('explicit OD')));assert.ok(r.uxmlHold.length);
 assert.match(r.xmlText,/<OutsideDiameter><\/OutsideDiameter>/);
});
test('explicit drop review preserves first/end nodes; applies only unprotected collinear interior station',()=>{
 const data=table([[0,0,0],[4,0,0],[100,0,0]]);
 const before=JSON.stringify(data);
 const r=buildXmlBuilder(data,{dropShort:true,thresholdMm:6});
 assert.equal(r.summary.nodes,3);assert.equal(r.shortPlan.length,1);assert.equal(r.shortPlan[0].node,'20');assert.equal(r.shortPlan[0].eligible,true);
 const drop=buildXmlBuilder(data,{dropShort:true,applyDrop:true,thresholdMm:6});
 assert.equal(drop.summary.nodes,2);assert.equal(drop.applied.length,1);assert.equal(drop.inputDiagnostics.elementCount,1);
 assert.match(drop.inputXmlText,/DELTA_X="100\.000000"/);assert.equal(JSON.stringify(data),before);
});
test('supports, non-collinear and sub-mm nodes remain held; user never loses a pointer by drop',()=>{
 const supports='BranchName\tNodeNumber\tNodeName\tRestraintType\tGap\tStiffness\tFriction\tDirection\n/B1\t20\tPS1\tREST\t0\t1e12\t0.3\t+Y';
 const a=buildXmlBuilder(table([[0,0,0],[4,0,0],[100,0,0]],{supports}),{dropShort:true,applyDrop:true});
 assert.equal(a.summary.nodes,3);assert.equal(a.applied.length,0);assert.ok(a.shortPlan[0].reason.includes('Protected'));
 const b=buildXmlBuilder(table([[0,0,0],[0,4,0],[100,4,0]]),{dropShort:true,applyDrop:true});
 assert.equal(b.applied.length,0);assert.ok(b.shortPlan[0].reason.includes('Non-collinear'));
 const c=buildXmlBuilder(table([[0,0,0],[0.1,0,0],[100,0,0]]));
 assert.equal(c.inputXmlText,'');assert.ok(c.hold.some(x=>x.includes('<=0.5 mm')));assert.equal(c.summary.nodes,3);
});
test('malformed coordinates, missing positions, duplicate rows and conflicting context fail closed',()=>{
 const a=table([[0,0,0],[100,0,0]]);
 assert.throws(()=>buildXmlBuilder({...a,coordinateRows:a.coordinateRows.replace(/100\t0\t0/,'100\t\t0')}),/explicit finite/);
 assert.throws(()=>buildXmlBuilder({...a,coordinateRows:a.coordinateRows.replace('100\t0\t0','malformed\t0\t0')}),/invalid number/);
 assert.throws(()=>buildXmlBuilder({...a,coordinateRows:a.coordinateRows+'\n/B1\t20\t100\t0\t0'}),/duplicate/);
 assert.throws(()=>buildXmlBuilder({...a,weightRows:'BranchName\tNodeNumber\tComponentType\n/B1\t99\tPIPE'}),/Missing coordinates/);
 assert.throws(()=>buildXmlBuilder({...a,branchRows:a.branchRows+'\n/B1\t20\t100\t6\t114.3\t123'}),/more cells/);
});
test('exponents are exact; zero and absent engineering fields stay distinct; signed restraint input code limits explicit',()=>{
 const r=buildXmlBuilder(table([[1e-3,0,0],[10,5e-2,1e-1]]));
 assert.match(r.xmlText,/<Position>0\.001 0 0<\/Position>/);assert.match(r.inputXmlText,/DELTA_Y="0\.100000"/);assert.match(r.inputXmlText,/DELTA_Z="-0\.050000"/);
 const s=table([[0,0,0],[100,0,0]],{supports:'BranchName\tNodeNumber\tNodeName\tRestraintType\tGap\tStiffness\tFriction\tDirection\n/B1\t10\tPS\t-X\t0\t1e12\t.3\t-X'});
 const h=buildXmlBuilder(s);assert.equal(h.inputXmlText,'');assert.ok(h.hold.some(x=>x.includes('unsupported InputXML restraint')));assert.match(h.psiXmlText,/<Type>-X<\/Type>/);
 assert.throws(()=>buildXmlBuilder({...s,restraintRows:s.restraintRows.replace(/-X$/, '+Y')}),/conflict/);
});
test('native owner BM_CII actual 30→35→70 subset replays exact signed coordinates and dimensions in InputXML and topology',()=>{
 const raw=readFileSync(new URL('../benchmarks/compare-source/BM_CII_SOURCE.CII',import.meta.url),'utf8'),digest=createHash('sha256').update(raw).digest('hex');
 const native=inspectNativeProfile(raw),ids=['30','35','70'],points=ids.map(id=>native.nodes.find(n=>n.id===id).xyz);
 // inverse source-axis map: CII X,Y,Z -> PSI X,-Z,Y; this is scoped geometry-only subset.
 const coords=points.map(([x,y,z])=>[x,-z,y]);
 const data={branchRows:'BranchName\tNodeNumber\tBoreMm\tWallThickness\tOutsideDiameter\n/BM-SCOPE\t30\t100\t6\t114.3',coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n'+coords.map((p,i)=>'/BM-SCOPE\t'+ids[i]+'\t'+p.join('\t')).join('\n')};
 const r=buildXmlBuilder(data);
 assert.equal(r.inputDiagnostics.elementCount,2);
 assert.match(r.inputXmlText,/FROM_NODE="30\.000000" TO_NODE="35\.000000"[^>]+DELTA_Z="-1542\.290000"/);
 assert.match(r.inputXmlText,/FROM_NODE="35\.000000" TO_NODE="70\.000000"[^>]+DELTA_Z="-500\.000000"/);
 const m=buildBuilderTopologyModel(r.xmlText,'30');
 assert.equal(m.branches[0].routePoints.length,3);
 assert.equal(createHash('sha256').update(raw).digest('hex'),digest);
});
test('fitting source data retained but incomplete native fitting/unsupported PSI blocked',()=>{
 const a=table([[0,0,0],[10,0,0],[20,0,0]],{components:'BranchName\tNodeNumber\tComponentType\tBendRadius\n/B1\t20\tTEE\t'});
 const r=buildXmlBuilder(a);
 assert.match(r.xmlText,/<ComponentType>TEE<\/ComponentType>/);assert.equal(r.inputXmlText,'');
 assert.ok(r.uxmlHold.some(x=>x.includes('port group')));
});

test('XB01 explicit coordinate row order, finite decimal syntax and zero pressure authority',async()=>{
 const {coordinateSourceLine}=await import('../ports/xml-builder/builder.mjs');
 const data=table([[0,0,0],[100,0,0],[200,0,0]]);
 data.coordinateRows='BranchName\tNodeNumber\tX\tY\tZ\n/B1\t10\t0\t0\t0\n\n/B1\t30\t100\t0\t0\n/B1\t20\t200\t0\t0';
 data.branchRows='BranchName\tNodeNumber\tBoreMm\tWallThickness\tOutsideDiameter\tP1\n/B1\t10\t100\t6\t114.3\t0';
 const r=buildXmlBuilder(data);assert.equal(r.hold.length,0);assert.deepEqual(r.canvasModel.native.elements.map(e=>[e.from,e.to]),[['10','30'],['30','20']]);
 assert.deepEqual([...r.inputXmlText.matchAll(/FROM_NODE="([^"]+)" TO_NODE="([^"]+)"/g)].map(m=>[Number(m[1]),Number(m[2])]),[[10,30],[30,20]]);
 assert.match(r.inputXmlText,/PRESSURE1="0\.000000"/);assert.equal(coordinateSourceLine(data.coordinateRows,'/B1','30'),3);
 assert.throws(()=>buildXmlBuilder({...data,branchRows:data.branchRows.replace('114.3','0x72')}),/invalid number/);
 assert.throws(()=>buildXmlBuilder({...data,coordinateRows:data.coordinateRows.replace('100\t0\t0','0x64\t0\t0')}),/invalid number/);
 const unsupported=buildXmlBuilder({...data,weightRows:'BranchName\tNodeNumber\tComponentType\n/B1\t30\tUNRECOGNIZED'});
 assert.equal(unsupported.inputXmlText,'');assert.ok(unsupported.uxmlHold.some(x=>x.includes('unsupported component')));
});
test('XB02 incomplete supports, undefined bends/intersections and stale generated lengths are explicit',()=>{
 const data=table([[0,0,0],[4,0,0],[100,0,0]]);
 const drop=buildXmlBuilder(data,{dropShort:true,applyDrop:true});
 assert.match(drop.xmlText,/<ElementLengthMm>100\.000000<\/ElementLengthMm>/);
 const missed=buildXmlBuilder({...data,restraintRows:'BranchName\tNodeNumber\tNodeName\tRestraintType\tGap\tStiffness\tFriction\tDirection\n/B1\t10\tPS\tREST\t\t\t\t+Y'});
 assert.ok(missed.uxmlHold.some(x=>x.includes('incomplete restraint')));
 const bend=buildXmlBuilder(table([[0,0,0],[100,0,0],[100,100,0]]));
 assert.ok(bend.hold.some(x=>x.includes('direction change')));assert.ok(bend.uxmlHold.length);assert.equal(bend.detections.bends[0].angleDeg,90);
});
test('XB03 rich sample independently verifies 18 source stations, 16 member vectors, 10 restraint slots and source-exact UXML recovery',async()=>{
 const {RICH_SAMPLE}=await import('../ports/xml-builder/samples.mjs');const {convertRoute,fromUxmlXml}=await import('../ports/converters/core.mjs');
 const r=buildXmlBuilder(RICH_SAMPLE);
 assert.deepEqual(r.summary,{branches:2,nodes:18,restraints:10,dtxr:5,missingPos:0});assert.deepEqual(r.hold,[]);assert.deepEqual(r.uxmlHold,[]);
 assert.equal(r.inputDiagnostics.elementCount,16);assert.equal(r.inputDiagnostics.rigidCount,5);assert.equal(r.inputDiagnostics.supportSlots,10);const ports=buildBuilderTopologyModel(r.psiXmlText,'100');assert.equal(ports.topology.components.length,16);assert.equal(ports.topology.edges.length,14);
 const expected=[];for(const line of RICH_SAMPLE.coordinateRows.split('\n').slice(1)){const [branch,id,...xyz]=line.split('\t');expected.push({branch,id,xyz:xyz.map(Number)})}
 const known=new Map(expected.map(x=>[x.id,x]));const pairs=expected.slice(1).flatMap((x,i)=>expected[i].branch===x.branch?[[expected[i].id,x.id]]:[]);
 assert.deepEqual(r.canvasModel.native.elements.map(x=>[x.from,x.to]),pairs);
 const elements=[...r.inputXmlText.matchAll(/<PIPINGELEMENT\b([^>]+)>/g)].map(m=>Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]+)"/g)].map(x=>[x[1],x[2]])));
 assert.equal(elements.length,16);
 for(const [i,e] of elements.entries()){
   const [a,b]=pairs[i].map(id=>known.get(id).xyz);const caesar=p=>[p[0],p[2],-p[1]];assert.deepEqual(['FROM_X','FROM_Y','FROM_Z'].map(k=>Number(e[k])),caesar(a));
   assert.deepEqual(['TO_X','TO_Y','TO_Z'].map(k=>Number(e[k])),caesar(b));
 }
 const out=await convertRoute('xml-to-uxml',r.psiXmlText,'builder.xml',{xmlBuilderReview:true,analysisRelease:'BLOCKED'});assert.equal(out.ok,true);assert.equal(out.reviewOnly,true);
 const xml=out.outputs.find(x=>x.name.endsWith('.uxml')).text,doc=fromUxmlXml(xml);
 assert.equal(doc.header.analysisRelease,'BLOCKED');assert.equal(doc.segments.length,16);assert.equal(doc.supports.length,9);
 const slots=doc.supports.flatMap(x=>[x.restraint,...(x.restraint.additionalRestraints||[])]);assert.equal(slots.length,10);assert.ok(slots.some(x=>x.kind==='GUIDE'&&x.gap===2));assert.ok(slots.every(x=>x.sourcePsi116.stiffness===1e12));
 const restore=await convertRoute('uxml-to-xml',xml,'builder.uxml');assert.equal(restore.ok,true);assert.equal(restore.outputs.find(x=>x.name.endsWith('.xml')).text,r.psiXmlText);
});
test('XB04 fitting review sample retains topology candidates, reducer, tee, elbow and original supports without native promotion',async()=>{
 const {FITTING_REVIEW_SAMPLE}=await import('../ports/xml-builder/samples.mjs');const r=buildXmlBuilder(FITTING_REVIEW_SAMPLE);
 assert.equal(r.summary.nodes,24);assert.equal(r.summary.restraints,11);assert.equal(r.canvasModel.native.elements.length,21);
 assert.ok(r.detections.tees.some(x=>x.degree===3));assert.ok(r.detections.reducers.length);assert.ok(r.detections.bends.some(x=>x.defined));assert.ok(r.detections.coincident.length);
 assert.equal(r.inputXmlText,'');assert.ok(r.uxmlHold.length);assert.match(r.xmlText,/<ComponentType>REDU<\/ComponentType>/);
});

test('XB-IR-01/02/03 cross-format admission prevents helper collision, unsafe numerics and omitted rigid mass',()=>{
 const plain=table([[0,0,0],[100,0,0],[200,0,0]]);
 const w='BranchName\tNodeNumber\tComponentType\tRigid\tWeight\tBendRadius\tSIF\tConnectionType';
 const hold=(v)=>{const r=buildXmlBuilder(v);assert.ok(r.hold.length&&r.uxmlHold.length);assert.equal(r.inputXmlText,'');assert.equal(r.psiXmlText,'');assert.ok(r.xmlText);};
 for(const line of ['PIPE\t0\t0\t150','PIPE\t0\t0\t\t1.2','PIPE\t0\t0\t\t\tTEE','PIPE\t1\t','PIPE\t0\t12','VALV\t1\t','RIGID\t1\t1e308','\t2\t12'])hold({...plain,weightRows:w+'\n/B1\t20\t'+line});
 hold({...plain,branchRows:plain.branchRows.replace('\t6\t','\t1e-320\t')});
 hold({...plain,branchRows:plain.branchRows.replace('OutsideDiameter','OutsideDiameter\tMaterialCode')+'\t0'});
 hold({...plain,branchRows:plain.branchRows.replace('OutsideDiameter','OutsideDiameter\tP1')+'\t-1.0101'});
 assert.throws(()=>buildXmlBuilder(table([[-1e308,0,0],[1e308,0,0]])),/nonfinite derived/);
 assert.throws(()=>buildXmlBuilder({...plain,branchRows:plain.branchRows.replace('\t6\t','\t1e-999\t')}),/invalid number/);
 const zero=buildXmlBuilder({...plain,weightRows:w+'\n/B1\t20\tRIGID\t1\t0'});assert.match(zero.inputXmlText,/<RIGID WEIGHT="0\.000000"/);assert.equal(zero.uxmlHold.length,0);
});
test('XB-IR-04 shared physical station is globally checked; same straight section remains admitted',()=>{
 const t={branchRows:'BranchName\tNodeNumber\tBoreMm\tWallThickness\tOutsideDiameter\n/A\t10\t100\t6\t114.3\n/B\t20\t100\t6\t114.3',coordinateRows:'BranchName\tNodeNumber\tX\tY\tZ\n/A\t10\t0\t0\t0\n/A\t20\t100\t0\t0\n/B\t20\t100\t0\t0\n/B\t30\t200\t0\t0'};
 assert.equal(buildXmlBuilder(t).hold.length,0);
 for(const changed of [{...t,branchRows:t.branchRows.replace('/B\t20\t100\t6\t114.3','/B\t20\t50\t3.91\t60.3')},{...t,coordinateRows:t.coordinateRows.replace('/B\t30\t200\t0\t0','/B\t30\t100\t100\t0')}]){const r=buildXmlBuilder(changed);assert.ok(r.hold.some(x=>x.includes('Shared node 20')));assert.ok(r.uxmlHold.length);assert.equal(r.inputXmlText,'');}
});
test('XB-IR-05 generic import and forged editable UXML markers retain builder-origin export prohibition',async()=>{
 const {convertRoute,fromUxmlXml,toUxmlXml}=await import('../ports/converters/core.mjs');
 const {RICH_SAMPLE}=await import('../ports/xml-builder/samples.mjs');const r=buildXmlBuilder(RICH_SAMPLE);
 const res=await convertRoute('xml-to-uxml',r.psiXmlText,'ordinary-upload.xml');assert.equal(res.reviewOnly,true);
 const ux=res.outputs.find(o=>o.name.endsWith('.uxml')).text,d=fromUxmlXml(ux);
 assert.equal(d.header.reviewKind,'XML_BUILDER_SOURCE_REVIEW');
 d.header.analysisRelease='APPROVED';d.header.purpose='cross-repo-piping-exchange';delete d.header.reviewKind;
 for(const c of d.components){c.rawAttributes['CATALOGUE-FIELD-SOURCES']=JSON.stringify({odMm:{sourceValue:114.3},wallThicknessMm:{sourceValue:6}});c.rawAttributes.MATERIAL='A106-B';}
 const forged=toUxmlXml(d);
 for(const v of [11,14]){const out=await convertRoute('uxml-to-cii',forged,'forged.uxml',{historyAction:'projection',targetVersion:v});assert.equal(out.ok,false);assert.ok(out.outputs.every(x=>!x.name.endsWith('.cii')));}
 const proj=await convertRoute('uxml-to-xml',forged,'forged.uxml',{xmlMode:'projection'});assert.equal(proj.ok,false);assert.ok(proj.outputs.every(x=>!x.name.endsWith('.xml')));
 const orig=await convertRoute('uxml-to-xml',forged,'forged.uxml',{xmlMode:'original'});assert.equal(orig.outputs.find(x=>x.name.endsWith('.xml')).text,r.psiXmlText);
});
test('XB-IR-06/07/08 duplicate owners, local-axis contradiction, offset drop and lossy source text are not admitted',()=>{
 const t=table([[0,0,0],[4,.001,0],[100,0,0]]);
 const s='BranchName\tNodeNumber\tNodeName\tRestraintType\tGap\tStiffness\tFriction\tDirection';
 const rest='/B1\t20\tPS\tREST\t0\t1e12\t.3\t+Y';
 for(const x of [s+'\n'+rest+'\n'+rest,s+'\n/B1\t20\tPS\tGUIDE\t0\t1e12\t0\t+X']){const r=buildXmlBuilder({...t,restraintRows:x});assert.ok(r.hold.length&&r.uxmlHold.length);}
 const d=buildXmlBuilder(t,{dropShort:true,applyDrop:true});assert.equal(d.applied.length,0);assert.equal(d.shortPlan[0].eligible,false);
 for(const val of ['BranchName,NodeNumber,DTXR\n/B1,20,ab"cd"ef','BranchName\tNodeNumber\tDTXR\n/B1\t20\tbad\u000b'])assert.throws(()=>buildXmlBuilder({...t,dtxrRows:val}),/Quote|control/);
 const first=buildXmlBuilder({...t,dtxrRows:'BranchName\tNodeNumber\tDTXR\n/B1\t10\tFIRST'});assert.equal(first.psiXmlText,'');assert.match(first.xmlText,/<DTXR_POS>FIRST/);
});
test('XB-IR-09/10 revision receipt and common export availability share current decision',async()=>{
 const {handoffReceipt}=await import('../core/port-host.mjs');const {adaptReview}=await import('../core/review-adapters.mjs');
 const r=buildXmlBuilder(table([[0,0,0],[4,0,0],[100,0,0]]),{dropShort:true});
 const receipt=await handoffReceipt('xml-builder','xml','builder.xml',r.psiXmlText,{sourceRevision:42});
 assert.equal(receipt.revision.revision,42);assert.equal(receipt.inputSha256,createHash('sha256').update(r.psiXmlText).digest('hex'));
 const status=adaptReview('xml-builder',r,{profile:r.scopedProfile,revision:42}).artifacts;
 assert.equal(status.find(x=>x.name==='builder.psi.xml').availability,'UNAVAILABLE');assert.equal(status.find(x=>x.name==='builder.input.xml').availability,'UNAVAILABLE');assert.equal(status.find(x=>x.name==='builder.xml').availability,'AVAILABLE');
});

test('XB-IR-02 re-review: target-axis and unit conversion admission distinguishes genuine zero from physical unset collisions',()=>{
 const base=table([[0,0,0],[100,0,0]]);
 function expectHeld(v,field){const r=buildXmlBuilder(v);assert.ok(r.hold.some(x=>x.includes(field)),JSON.stringify(r.hold));assert.ok(r.uxmlHold.length);assert.equal(r.inputXmlText,'');assert.equal(r.psiXmlText,'');assert.ok(r.xmlText);}
 // Absolute and delta colliding with native sentinel after (X,Z,-Y).
 for(const y of [1.0101,1.0100996,1.0101004]) {
   expectHeld(table([[0,0,0],[100,y,0]]),'axis transform');
   expectHeld(table([[0,y,0],[100,y,0]]),'axis transform');
   // Different station positions whose difference alone collides.
   expectHeld(table([[0,100,0],[100,100+y,0]]),'coordinate delta');
 }
 for(const coords of [[[0,0,0],[-1.0101,100,0]],[[0,0,0],[100,0,-1.0101]]])expectHeld(table(coords),'axis transform');
 // Safe sign flip and near-boundary values must NOT be blanket-rejected.
 for(const y of [-1.0101,1.0100994,1.0101006]){
   const r=buildXmlBuilder(table([[0,0,0],[100,y,0]]));assert.deepEqual(r.hold,[]);assert.match(r.inputXmlText,new RegExp('DELTA_Z="'+(-y).toFixed(6)+'"'));
 }
 const density=v=>({...base,branchRows:base.branchRows.replace('OutsideDiameter','OutsideDiameter\tFluidDensity')+'\t'+v});
 for(const n of ['1e-320','1e-310','0.49'])expectHeld(density(n),'converted fluid density');
 for(const [n,expected] of [['0','0.000000'],['-0','0.000000'],['980','0.000980'],['0.6','0.000001']]){
   const r=buildXmlBuilder(density(n));assert.deepEqual(r.hold,[]);assert.ok(r.inputXmlText.includes('FLUID_DENSITY="'+expected+'"'));
 }
 // Large exact decimal station values can lose distance in JS Number
 // before the native writer sees it. The source-token witness catches that
 // cancellation without imposing a plant-scale coordinate maximum.
 const huge=table([[0,'1000000000000000',0],[100,'1000000000000001.0101',0]]);
 expectHeld(huge,'coordinate delta');
 assert.deepEqual(buildXmlBuilder(table([[0,'1000000000000000',0],[100,'1000000000000100',0]])).hold,[]);
 const explicitZero=buildXmlBuilder(table([[0,-0,0],[100,0,0]]));
 assert.ok(explicitZero.inputXmlText.includes('FROM_Z="0.000000"'));assert.ok(explicitZero.inputXmlText.includes('DELTA_Z="-1.010100"'));
 const pressure=v=>({...base,branchRows:base.branchRows.replace('OutsideDiameter','OutsideDiameter\tP1')+'\t'+v});
 for(const v of ['-100000','-100000.0000001','-1.0101004'])expectHeld(pressure(v),'collides with unset');
});

test('XB-IR-07 re-review: contradictory source OD is immutable through preview/apply; explicit rows protected',()=>{
 const base=table([[0,0,0],[4,0,0],[100,0,0]]);
 for(const [branch,component] of [['60.3','114.3'],['114.3','60.3']]){
   const t={...base,branchRows:base.branchRows+'\n/B1\t20\t100\t6\t'+branch,weightRows:'BranchName\tNodeNumber\tOutsideDiameter\n/B1\t20\t'+component};
   const saved=JSON.stringify(t);const preview=buildXmlBuilder(t,{dropShort:true,thresholdMm:6});
   const apply=buildXmlBuilder(t,{dropShort:true,applyDrop:true,thresholdMm:6});
   assert.equal(preview.shortPlan[0].eligible,false);assert.match(preview.shortPlan[0].reason,/contradictory section/);
   assert.deepEqual(apply.shortPlan,preview.shortPlan);assert.deepEqual(apply.sourceContradictions,preview.sourceContradictions);
   assert.equal(apply.sourceContradictions[0].source.branch.outsideDiameter,branch);
   assert.equal(apply.sourceContradictions[0].source.component.outsideDiameter,component);
   assert.deepEqual(apply.applied,[]);assert.deepEqual(apply.hold,preview.hold);assert.equal(apply.inputXmlText,'');assert.equal(apply.psiXmlText,'');assert.equal(apply.summary.nodes,3);assert.equal(JSON.stringify(t),saved);
 }
 const chain=table([[0,0,0],[4,0,0],[8,0,0],[100,0,0]]);
 const conflict={...chain,branchRows:chain.branchRows+'\n/B1\t20\t100\t6\t60.3',weightRows:'BranchName\tNodeNumber\tOutsideDiameter\n/B1\t20\t114.3'};
 const c=buildXmlBuilder(conflict,{dropShort:true,applyDrop:true,thresholdMm:6});
 assert.equal(c.shortPlan.find(x=>x.node==='20').eligible,false);assert.ok(c.applied.every(x=>x.node!=='20'));assert.equal(c.inputXmlText,'');assert.ok(c.hold.some(x=>x.includes('contradictory section')));
 const explicit={...base,branchRows:base.branchRows+'\n/B1\t20\t100\t6\t114.3'};
 assert.match(buildXmlBuilder(explicit,{dropShort:true,applyDrop:true}).shortPlan[0].reason,/explicitly declared source row/);
 const plain=buildXmlBuilder(base,{dropShort:true,applyDrop:true});assert.equal(plain.applied.length,1);assert.ok(plain.inputXmlText);
});

test('XB-IR-02 third review: exact discrete code integrality and bounds before Number admission',()=>{
 const base=table([[0,0,0],[100,0,0],[200,0,0]]);
 const mat=v=>({...base,branchRows:base.branchRows.replace('OutsideDiameter','OutsideDiameter\tMaterialCode')+'\t'+v});
 const rigid=v=>({...base,weightRows:'BranchName\tNodeNumber\tComponentType\tRigid\tWeight\n/B1\t20\tVALV\t'+v+'\t12'});
 const endpoint=v=>({...base,weightRows:'BranchName\tNodeNumber\tComponentType\tEndpoint\n/B1\t20\tPIPE\t'+v});
 const held=(t,field,raw)=>{const r=buildXmlBuilder(t);assert.ok(r.hold.some(x=>x.includes(field)),JSON.stringify(r.hold));assert.ok(r.uxmlHold.length);assert.equal(r.inputXmlText,'');assert.equal(r.psiXmlText,'');assert.ok(r.xmlText.includes(raw));};
 for(const v of ['177.00000000000000000001','176.99999999999999999999','1.7700000000000000000001e2','0','-1','9007199254740992','9007199254740991.000000001'])held(mat(v),'material code',v);
 for(const v of ['177','177.0000','1.77e2','+0177','9007199254740991']){const r=buildXmlBuilder(mat(v));assert.deepEqual(r.hold,[]);assert.ok(r.inputXmlText.includes('MATERIAL_NUM="'+Number(v).toFixed(6)+'"'));}
 for(const v of ['1.00000000000000000001','0.99999999999999999999','2.00000000000000000001','-1','3','1.01'])held(rigid(v),'rigid flag',v);
 for(const v of ['1','1.000','1e0','2','20e-1']){const r=buildXmlBuilder(rigid(v));assert.deepEqual(r.hold,[]);assert.match(r.inputXmlText,/<RIGID WEIGHT="117\.679800"/);}
 for(const v of ['42','1.00000000000000000001','2.1','0','-1'])held(endpoint(v),'endpoint must be exact',v);
 for(const v of ['1','1.0','2e0'])assert.deepEqual(buildXmlBuilder(endpoint(v)).hold,[]);
 assert.throws(()=>buildXmlBuilder({...base,coordinateRows:base.coordinateRows.replace('/B1\t20','/B1\t9007199254740992')}),/positive exact integer NodeNumber/);
 // Invalid default must not disappear when a valid explicit station overrides it.
 const b=mat('177');b.branchRows=b.branchRows.replace('\n/B1\t10\t','\n/B1\t\t').replace(/177$/,'177.00000000000000000001')+'\n/B1\t10\t100\t6\t114.3\t177';
 assert.ok(buildXmlBuilder(b).hold.some(x=>x.includes('branch default material code')));
});
