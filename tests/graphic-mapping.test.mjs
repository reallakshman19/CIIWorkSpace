import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inspectNativeProfile } from '../core/native-profile.mjs';
import { compileCiiModelScene } from '../core/cii-graphic-bridge.mjs';
import {
  COMPONENT_GRAPHIC_PROTOCOL_SCHEMA,
  RVM_GRAPHIC_ADAPTER_SCHEMA,
  SUPPORT_GRAPHIC_PROTOCOL_SCHEMA,
  SVG_GRAPHIC_ADAPTER_SCHEMA,
  WORLD_UP_PRESETS,
  compileComponentGraphicIR,
  compileGraphicIrToRvmNode,
  compileGraphicIrToRvmPrimitives,
  compileSupportGraphicIR,
  normalizeRecordGapMm,
  renderGraphicIrToSvg
} from '../core/graphic-mapping/index.js';
import { ModelCanvas } from '../ui/model-canvas.mjs';
import {
  humanGateLabel,
  renderPrepareOverview,
  renderSelectedEntity,
  renderFindingDetails,
  renderValidationSettings,
  renderComponentsTable,
  renderMethodCSettingsTable,
  renderPickCandidatesTable,
  renderTransferLockedView,
  renderInfoBasisView
} from '../ui/inspector-tables.mjs';

const approx = (actual, expected, tol = 1e-3, msg = '') =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg}: expected ${expected} ± ${tol}, got ${actual}`);

const approxVec = (actual, expected, tol = 1e-3, msg = '') => {
  assert.equal(actual.length, 3, `${msg}: expected 3-vector`);
  approx(actual[0], expected[0], tol, `${msg}[0]`);
  approx(actual[1], expected[1], tol, `${msg}[1]`);
  approx(actual[2], expected[2], tol, `${msg}[2]`);
};

test('GraphicMappingProtocol.v1: REST, HOLDDOWN, GUIDE, LINE_STOP/LIM, SINGLE_AXIS, SPRING, and gap isolation', () => {
  const restY = compileSupportGraphicIR({ family: 'REST' }, { point: [0, 0, 0], tangent: [1, 0, 0], odMm: 200, worldUp: WORLD_UP_PRESETS.Y_UP });
  assert.equal(restY.schema, SUPPORT_GRAPHIC_PROTOCOL_SCHEMA);
  approxVec(restY.primitives[0].dir, [0, 1, 0], 1e-3, 'REST Y-up dir');
  approxVec(restY.primitives[0].tipMm, [0, -100, 0], 1e-3, 'REST Y-up tip');

  const restZ = compileSupportGraphicIR({ family: 'REST' }, { point: [0, 0, 0], tangent: [1, 0, 0], odMm: 200, worldUp: WORLD_UP_PRESETS.Z_UP });
  approxVec(restZ.primitives[0].dir, [0, 0, 1], 1e-3, 'REST Z-up dir');

  const guideVertZ = compileSupportGraphicIR({ family: 'GUIDE' }, { tangent: [0, 0, 1], worldUp: 'Z_UP' });
  assert.equal(guideVertZ.primitives.length, 4);
  assert.ok(guideVertZ.primitives.every((p) => Math.abs(p.dir[2]) < 1e-3));

  const limGap = compileSupportGraphicIR({ family: 'LINE STOP', gapMm: 10 }, { point: [0, 0, 0], tangent: [1, 0, 0], odMm: 200 });
  assert.equal(limGap.gap.rawTenXGapMm, 100);
  assert.equal(limGap.gap.visualGapSeparationMm, 100);
  approx(limGap.primitives[0].tipMm[0] - limGap.primitives[1].tipMm[0], 100, 1e-3, '10x gap axial separation');
  const laneDist = Math.hypot(limGap.primitives[0].tipMm[1], limGap.primitives[0].tipMm[2]);
  assert.ok(laneDist >= 200 * (2 / 3) - 1e-3);

  const singleAxis = compileSupportGraphicIR({ family: 'SINGLE AXIS X' }, { tangent: [1, 0, 0], odMm: 150 });
  assert.equal(singleAxis.family, 'SINGLE_AXIS_WARNING');
  assert.equal(singleAxis.popupRequired, true);
  assert.equal(singleAxis.resolutionState, 'UNRESOLVED_SIGN');
  assert.equal(singleAxis.primitives.some((p) => p.kind === 'arrow'), false);

  const scVert = compileSupportGraphicIR({ family: 'Spring Can' }, { point: [0, 0, 0], tangent: [0, 0, 1], odMm: 200, worldUp: 'Z_UP' });
  const coilV = scVert.primitives.find((p) => p.kind === 'coil');
  assert.ok(coilV && Math.abs(coilV.centerMm[0]) > 100);

  const recA = normalizeRecordGapMm({ SUPPORT_GAP_MM: 12 });
  const recB = normalizeRecordGapMm({ attrs: { SUPPORT_KIND: 'REST(28kN)', GAP: -1 } });
  assert.equal(recA.gapMm, 12);
  assert.equal(recB.gapMm, 0);
  assert.equal(recB.carryForward, false);
});

test('GraphicMappingProtocol.v1: component span continuity, SVG foreshortening & RVM boundary transform', () => {
  const ballValve = compileComponentGraphicIR({
    id: 'V-BALL-01',
    rawType: 'VALVE',
    ep1: [0, 0, 0],
    ep2: [400, 0, 0],
    odMm: 168.3,
    props: { valveSubtype: 'BALL_VALVE', cpPointMm: [240, 0, 0] }
  }, { detailTier: 'engineering_3d', worldUp: 'Y_UP' });
  assert.equal(ballValve.schema, COMPONENT_GRAPHIC_PROTOCOL_SCHEMA);
  assert.equal(ballValve.spanContinuity.ok, true);

  const vertValve = compileComponentGraphicIR({ id: 'V-VERT', rawType: 'GATE_VALVE', ep1: [900, 0, 0], ep2: [900, 350, 0], odMm: 168.3 }, { worldUp: 'Y_UP' });
  const svgPlan = renderGraphicIrToSvg([vertValve, compileSupportGraphicIR({ family: 'REST' }, { point: [100, 0, 0], tangent: [1, 0, 0], odMm: 200, worldUp: 'Y_UP' })], { view: 'plan_xz' });
  assert.match(svgPlan, new RegExp(SVG_GRAPHIC_ADAPTER_SCHEMA));
  assert.match(svgPlan, /data-foreshortened="true"/);
  assert.match(svgPlan, /data-end-on="true"/);

  const rvmNode = compileGraphicIrToRvmNode(ballValve, { basisTransform: 'canvasEngineeringToNavis' });
  assert.equal(rvmNode.attributes.RVM_ADAPTER_SCHEMA, RVM_GRAPHIC_ADAPTER_SCHEMA);
  approxVec(rvmNode.position, [0, -200, 0], 1e-3, 'RVM boundary transform');
  const compactStopRvm = compileGraphicIrToRvmPrimitives(compileSupportGraphicIR({ family: 'LINE STOP' }, { odMm: 150 }), { arrowHeadStyle: 'compact-bar' });
  assert.ok(compactStopRvm.every((p) => p.kind === 'cylinder'));
});

test('CII graphic bridge maps BM_CII, Q_V11, SOURCE 3, and T.CII restraints, hangers, bends, valves, flanges, reducers, and CNodes', () => {
  const bmSource = inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/compare-source/BM_CII_SOURCE.CII', import.meta.url)), 'utf8'));
  const bmScene = compileCiiModelScene({ side: 'A', native: bmSource });
  assert.ok(bmScene);

  // Check restraint classifications on BM_CII_SOURCE:
  // Node 10: Anchor (1), Node 35: REST (14) + GUIDE/X (2) + LINE_STOP/Z (4), Node 205: HOLDDOWN/Y (3) + LIMIT_STOP (9) + SPRING_HANGER (MISCEL_1), Node 255: REST (14) + GUIDE (8)
  const at10 = bmScene.supportsByNode.get('10');
  assert.ok(at10.some((s) => s.ir.family === 'ANCHOR'));
  const at35 = bmScene.supportsByNode.get('35');
  assert.ok(at35.some((s) => s.ir.family === 'REST'));
  assert.ok(at35.some((s) => s.ir.family === 'LINE_STOP'));
  const at205 = bmScene.supportsByNode.get('205');
  assert.ok(at205.some((s) => s.ir.family === 'HOLDDOWN'));
  assert.ok(at205.some((s) => s.ir.family === 'LIMIT_STOP'));
  assert.ok(at205.some((s) => s.ir.family === 'SPRING_HANGER'));
  const at255 = bmScene.supportsByNode.get('255');
  assert.ok(at255.some((s) => s.ir.family === 'REST'));
  assert.ok(at255.some((s) => s.ir.family === 'GUIDE'));

  // Check BEND elbows & RIGID valve/flange sequence (elements 5=flange, 6=valve, 7=flange)
  assert.ok(bmScene.componentItems.some((c) => c.ir.componentClass === 'ELBOW'));
  assert.equal(bmScene.componentItems.find((c) => c.meta.elementIndex === 5).ir.componentClass, 'FLANGE');
  assert.equal(bmScene.componentItems.find((c) => c.meta.elementIndex === 6).ir.componentClass, 'VALVE');
  assert.equal(bmScene.componentItems.find((c) => c.meta.elementIndex === 7).ir.componentClass, 'FLANGE');

  // Check record-scoped gap on BM_CII_TARGET2 node 10035 (tc=2, gap=25)
  const bmT2 = inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/compare-source/BM_CII_TARGET2.CII', import.meta.url)), 'utf8'));
  const bmT2Scene = compileCiiModelScene({ side: 'B', native: bmT2 });
  const at10035 = bmT2Scene.supportsByNode.get('10035');
  assert.equal(at10035.find((s) => s.meta.typeCode === 2).ir.gap.gapMm, 25);
  assert.equal(at10035.find((s) => s.meta.typeCode === 4).ir.gap.gapMm, 0);

  // Check SOURCE 3 node 20050 (REST + GUIDE + LIMIT_STOP gap 10) -> occupiedDirs keeps axial lane clear of -Y
  const src3 = inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/compare-source/SOURCE 3.CII', import.meta.url)), 'utf8'));
  const src3Scene = compileCiiModelScene({ side: 'A', native: src3 });
  const at20050 = src3Scene.supportsByNode.get('20050');
  const lim20050 = at20050.find((s) => s.ir.family === 'LIMIT_STOP');
  assert.equal(lim20050.ir.gap.gapMm, 10);
  assert.equal(lim20050.ir.gap.visualGapSeparationMm, 100);
  assert.equal(lim20050.ir.primitives[0].visualLaneApplied, true);
  assert.ok(lim20050.ir.primitives[0].laneDistMm >= lim20050.ir.odMm * (2 / 3) - 1e-3);
  const laneOff = lim20050.ir.primitives[0].laneOffsetMm;
  const laneNorm = Math.hypot(...laneOff);
  const laneUnit = laneOff.map((v) => v / laneNorm);
  assert.ok(Math.abs(laneUnit[1] + 1) > 0.15 && Math.abs(Math.abs(laneUnit[2]) - 1) > 0.15, 'Occupied -Y (REST) and ±Z (GUIDE) push LIMIT_STOP onto clean unoccupied lane');

  // Check Q_V11 reducers & tees, and T.CII CNodes
  const q11 = inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/private/Q_V11_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII', import.meta.url)), 'utf8'));
  const qScene = compileCiiModelScene({ side: 'A', native: q11 });
  assert.ok(qScene.componentItems.some((c) => c.ir.componentClass === 'REDUCER'));
  assert.ok(qScene.teeMarkers.length > 0);

  const t14 = inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/method-c/T.CII', import.meta.url)), 'utf8'));
  const tScene = compileCiiModelScene({ side: 'B', native: t14 });
  assert.ok(tScene.cnodeLinks.length > 0);

  // Check transform rotates coordinates & vectors cleanly
  const rot90 = { rotation: [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], translation: [1000, 0, 0] };
  const rotScene = compileCiiModelScene({ side: 'A', native: bmSource, transform: rot90 });
  const origP = bmScene.nodeMap.get('10').xyz;
  const rotP = rotScene.nodeMap.get('10').xyz;
  approxVec(rotP, [origP[2] + 1000, origP[1], -origP[0]], 1e-3, 'Transform rotates node XYZ');

  // Check Z-up (izup = 1) REST support points +Z
  const zUpNative = { ...bmSource, izup: 1 };
  const zScene = compileCiiModelScene({ side: 'A', native: zUpNative });
  const zAt130 = zScene.supportsByNode.get('130').find((s) => s.meta.typeCode === 15);
  assert.equal(zAt130.ir.family, 'REST');
  approxVec(zAt130.ir.primitives[0].dir, [0, 0, 1], 1e-3, 'Z-up REST points +Z');
});

test('ModelCanvas renders IR scene, supports 3D orbit, cursor-anchored zoom, and accurate picking', () => {
  const noop = () => {};
  const ctxMock = {
    scale: noop, fillRect: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, arc: noop, rect: noop, fill: noop, stroke: noop, save: noop, restore: noop,
    setLineDash: noop, fillText: noop, strokeText: noop, measureText: (t) => ({ width: String(t).length * 6.5 }),
    createLinearGradient: () => ({ addColorStop: noop })
  };
  const listeners = {};
  let capturedPointer = null;
  const canvasMock = {
    width: 800,
    height: 600,
    style: {},
    dataset: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    getContext: () => ctxMock,
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    setPointerCapture: id=>{capturedPointer=id;},
    hasPointerCapture: id=>capturedPointer===id
  };

  let picked = null;
  const mc = new ModelCanvas(canvasMock, { onPick: (x) => { picked = x; } });
  const bmSource = inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/compare-source/BM_CII_SOURCE.CII', import.meta.url)), 'utf8'));
  mc.set([{ side: 'A', native: bmSource }], {
    projection: 'ISO',
    labels: true,
    highlighted: { nodes: ['35'], elements: [2] }
  });

  assert.equal(mc.points.length, bmSource.nodes.length);
  assert.ok(mc.lines.length >= bmSource.elements.length);
  assert.ok(mc.supportTargets.length > 0);

  // Pick a node
  const pt35 = mc.points.find((p) => p.node === '35');
  mc.pick(pt35.xy);
  assert.equal(picked.kind, 'node');
  assert.equal(picked.candidates[0].node, '35');

  // Cursor-anchored zoom & focusSelection
  const zBefore = mc.zoom;
  mc.zoomBy(1.5, [200, 150]);
  assert.ok(mc.zoom > zBefore);
  mc.focusSelection();
  mc.fit();
  assert.equal(mc.zoom, 1);

  // Orthographic XZ plan projection renders foreshortened REST cleanly
  mc.set([{ side: 'A', native: bmSource }], { projection: 'XZ' });
  assert.equal(mc.getViewBasis().name, 'plan_xz');

  // Trackball 3D orbit from XZ plan view moves smoothly around both axes without pole/axis lock
  mc.interactionMode = 'orbit';
  listeners.pointerdown({ button: 0, clientX: 200, clientY: 200, pointerId: 1 });
  listeners.pointermove({ clientX: 200, clientY: 460, pointerId: 1, buttons: 1 }); // steep vertical tumble past 90 deg
  const afterVert = mc.getViewBasis();
  assert.equal(afterVert.name, 'orbit');
  assert.ok(afterVert.forward[2] < -0.1 || Math.abs(afterVert.up[1]) > 0.1, 'vertical orbit continues smoothly across pole');
  listeners.pointermove({ clientX: 340, clientY: 460, pointerId: 1, buttons: 1 }); // horizontal drag moves screen forward horizontally
  const afterHoriz = mc.getViewBasis();
  assert.ok(Math.hypot(afterHoriz.forward[0] - afterVert.forward[0], afterHoriz.forward[1] - afterVert.forward[1], afterHoriz.forward[2] - afterVert.forward[2]) > 0.2, 'horizontal orbit responds smoothly');
  listeners.pointerup({ button: 0, clientX: 340, clientY: 460, pointerId: 1 }); capturedPointer=null;

  // Z-up YZ preset keeps Z vertical (+[0,0,1]) and free orbit from YZ stays upright on initial drag
  const q14 = inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/private/Q_V14_CATALOGUE_TEE_WELDOLET_POLICY_REVIEW.CII', import.meta.url)), 'utf8'));
  mc.set([{ side: 'A', native: { ...q14, izup: 1 } }], { projection: 'YZ' });
  assert.deepEqual(mc.getViewBasis().up, [0, 0, 1]);
  listeners.pointerdown({ button: 2, clientX: 300, clientY: 300, pointerId: 2 });
  listeners.pointermove({ clientX: 304, clientY: 300, pointerId: 2, buttons: 2 });
  assert.ok(mc.getViewBasis().up[2] > 0.99, 'tiny horizontal drag from Z-up YZ keeps +Z vertical');
  listeners.pointerup({ button: 2, clientX: 304, clientY: 300, pointerId: 2 }); capturedPointer=null;
});

test('Inspector table renderers format overview, element properties, and CYCLE_RESIDUAL without raw primary JSON walls', () => {
  const gate = humanGateLabel('NOT_EVALUATED_NATIVE_V14_REQUIRES_EXPLICIT_PREPARATION_CONVERSION');
  assert.equal(gate.label, 'V14 · Convert to V11');
  assert.equal(gate.tone, 'hold');

  const n = inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/private/BM_CII.CII', import.meta.url)), 'utf8'));
  const ov = renderPrepareOverview({
    doc: { original: { sha: '5715c23f250d9999' }, options: { frame_tolerance_mm: 0.1 } },
    native: { ...n, profile: 'V14', maxCycleMm: 16.6591124455053, maxSeedMm: 0 },
    report: { topologyGate: 'NOT_EVALUATED_NATIVE_V14_REQUIRES_EXPLICIT_PREPARATION_CONVERSION' }
  });
  assert.match(ov, /kpi-grid/);
  assert.match(ov, /V14/);
  assert.match(ov, /16\.6591/);
  assert.match(ov, /data-copy="5715c23f250d9999"/);

  const elHtml = renderSelectedEntity({ side: 'A', kind: 'element', id: 0 }, n);
  assert.match(elHtml, /Selected Element #0/);
  assert.match(elHtml, /Outer diameter \(OD\)/);
  assert.match(elHtml, /Unset slots/);
  assert.match(elHtml, /<details class="raw-json">/);

  const nodeHtml = renderSelectedEntity({ side: 'A', kind: 'node', id: n.nodes[0].id }, n);
  assert.match(nodeHtml, /Selected Node/);
  assert.match(nodeHtml, /Coordinates \(mm\)/);
  assert.match(nodeHtml, /Incident/);

  const findingHtml = renderFindingDetails({
    kind: 'CYCLE_RESIDUAL',
    id: 'CYCLE:251',
    element: 251,
    nodes: ['2098', '2096'],
    component: 0,
    residualMm: 15.752688758063092,
    expectedXYZ: [1043.075, 870.22, 5948.12],
    existingXYZ: [1028.425, 864.43, 5948.13],
    detail: 'Signed edge closure mismatch',
    severity: 'HOLD'
  });
  assert.match(findingHtml, /Coordinate discrepancy \(mm\)/);
  assert.match(findingHtml, /Δ \(Ext − Exp\)/);
  assert.match(findingHtml, /data-sel-el="251"/);
  assert.match(findingHtml, /data-sel-node="2098"/);

  const vsHtml = renderValidationSettings({ probe_length_mm: 25, carrier_perp_mm: 1, frame_tolerance_mm: 0.1, max_pair_checks: 500000 }, true);
  assert.match(vsHtml, /id="opt_probe_length_mm"/);
  assert.match(vsHtml, /id="saveOptions"/);

  assert.match(renderComponentsTable(n), /Components \(/);
  assert.match(renderMethodCSettingsTable({ tolerance: { x: 100, y: 100, z: 100 }, orientationMode: 'MANUAL_PREVIEW', euler: [0, 0, 0], twist: 0 }), /id="cTol"/);
  assert.match(renderPickCandidatesTable([{ side: 'A', node: '10', xyz: [1, 2, 3] }]), /id="pick0"/);
  assert.match(renderTransferLockedView(), /Qualification gate/);
  assert.match(renderInfoBasisView({ repairBasis: [{ id: 'B01', area: 'Source', status: 'IMPLEMENTED', title: 'Test', rule: 'Rule', evidence: 'Ev' }], workbenchBasis: [] }), /B01/);
});

test('Native graphic projection preserves original custody and distinguishes raw gap from friction', () => {
  const t=fs.readFileSync(fileURLToPath(new URL('../benchmarks/compare-source/BM_CII_TARGET2.CII',import.meta.url)),'utf8');
  const n=inspectNativeProfile(t), before=JSON.stringify(n);
  const s=compileCiiModelScene({side:'B',native:n});
  assert.equal(JSON.stringify(n),before);
  assert.equal(s.authority,'SCHEMATIC_ONLY');
  const support=s.supportsByNode.get('10035').find(x=>x.meta.typeCode===2);
  assert.equal(support.meta.gapMm,25);
  assert.ok(support.meta.pointer>0&&support.meta.slot>0&&support.meta.rawRows.length===4);
  assert.ok(support.meta.ownerElements.length>=1);
  const html=renderSelectedEntity({side:'B',kind:'node',id:'10035'},n);
  assert.match(html,/raw gap 25 mm/);
  assert.match(html,/μ/);
  const bm=inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/compare-source/BM_CII_SOURCE.CII',import.meta.url)),'utf8'));
  const h=renderSelectedEntity({side:'A',kind:'node',id:'205'},bm);
  assert.match(h,/Native hanger records · review only/);
  assert.match(h,/no spring law inferred/);
  const s2=compileCiiModelScene({side:'A',native:bm});
  const v=s2.componentItems.find(x=>x.ir.componentClass==='VALVE');
  assert.equal(v.ir.subtype,'VALVE_GENERIC');
  assert.equal(v.ir.endPrep,'UNSPECIFIED');
  const hanger=s2.supportItems.find(x=>x.meta.mnemonic==='HGR');
  assert.equal(hanger.meta.stiffness,null);
  assert.equal(hanger.meta.friction,null);
  assert.ok(hanger.meta.hangerAuthority);
});

test('Unusable bend radius and flange-check-only pointer do not invent physical fittings',()=>{
  const n={izup:0,nodes:[{id:'1',xyz:[0,0,0],component:0},{id:'2',xyz:[100,0,0],component:0},{id:'3',xyz:[100,100,0],component:0}],elements:[{index:0,from:'1',to:'2',od:60.3,wall:3,pointers:[1,0,0,0,0,0,0,0,0,0,0,0,0,0,0]},{index:1,from:'2',to:'3',od:60.3,wall:3,pointers:[0,0,0,0,0,0,0,0,0,0,0,0,0,1,0]}],owners:[{family:'BEND',pointer:1,element:0,rawRows:['1000']}],miscState:null};
  const scene=compileCiiModelScene({side:'A',native:n});
  assert.equal(scene.componentItems.length,2);
  assert.ok(scene.graphicWarnings.some(x=>x.kind==='BEND_SCHEMATIC_UNRESOLVED'));
  assert.ok(scene.componentItems.every(x=>x.ir.componentClass==='PIPE'));
  assert.deepEqual(scene.componentItems[0].ir.ep2Mm,[100,0,0]);
  assert.deepEqual(scene.componentItems[1].ir.ep1Mm,[100,0,0]);
});

test('Duplicate restraint owner preserves every alias but renders one physical record',()=>{
  const n=inspectNativeProfile(fs.readFileSync(fileURLToPath(new URL('../benchmarks/compare-source/BM_CII_SOURCE.CII',import.meta.url)),'utf8'));
  const r=n.owners.find(x=>x.family==='RESTRANT');
  const before=compileCiiModelScene({side:'A',native:n});
  n.owners.push({...r,element:999});
  const after=compileCiiModelScene({side:'A',native:n});
  assert.equal(after.supportItems.length,before.supportItems.length);
  assert.ok(after.supportItems.some(x=>x.meta.pointer===r.pointer&&x.meta.ownerElements.includes(999)));
});
