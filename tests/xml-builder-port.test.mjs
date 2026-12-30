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
 assert.equal(r.inputDiagnostics.elementCount,2);assert.equal(r.inputDiagnostics.rigidCount,1);assert.equal(r.inputDiagnostics.supportSlots,1);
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
