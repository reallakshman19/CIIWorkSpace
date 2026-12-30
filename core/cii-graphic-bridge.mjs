import {
  WORLD_UP_PRESETS,
  add,
  clamp,
  dot,
  normalize,
  scale,
  sub,
  vecLength
} from './graphic-mapping/math.js';
import { compileSupportGraphicIR } from './graphic-mapping/supports.js';
import { compileComponentGraphicIR } from './graphic-mapping/components.js';
import { hangerInventory } from './hanger-inventory.mjs';

const nums = (s) => (String(s ?? '').match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?/g) || []).map((x) => Number(x.replace(/[dD]/g, 'E')));

const RESTRAINT_MNEMONIC = Object.freeze({
  1: 'ANC',
  2: 'X',
  3: 'Y',
  4: 'Z',
  5: 'RX',
  6: 'RY',
  7: 'RZ',
  8: 'GUI',
  9: 'LIM',
  10: 'XSNB',
  11: 'YSNB',
  12: 'ZSNB',
  13: '+X',
  14: '+Y',
  15: '+Z',
  16: '-X',
  17: '-Y',
  18: '-Z',
  19: '+RX',
  20: '+RY',
  21: '+RZ',
  22: '-RX',
  23: '-RY',
  24: '-RZ'
});

function applyTransformPoint(transform, xyz) {
  if (!transform?.rotation) return [xyz[0], xyz[1], xyz[2]];
  const r = transform.rotation;
  const t = transform.translation || [0, 0, 0];
  return [
    r[0][0] * xyz[0] + r[0][1] * xyz[1] + r[0][2] * xyz[2] + t[0],
    r[1][0] * xyz[0] + r[1][1] * xyz[1] + r[1][2] * xyz[2] + t[1],
    r[2][0] * xyz[0] + r[2][1] * xyz[1] + r[2][2] * xyz[2] + t[2]
  ];
}

function applyTransformDir(transform, dir) {
  if (!transform?.rotation) return normalize(dir);
  const r = transform.rotation;
  return normalize([
    r[0][0] * dir[0] + r[0][1] * dir[1] + r[0][2] * dir[2],
    r[1][0] * dir[0] + r[1][1] * dir[1] + r[1][2] * dir[2],
    r[2][0] * dir[0] + r[2][1] * dir[1] + r[2][2] * dir[2]
  ]);
}

function parseLengthPrefixedText(line) {
  if (!line || typeof line !== 'string') return '';
  const trimmed = line.slice(13).trim();
  if (trimmed) return trimmed;
  const fallback = line.trim();
  return /^\d+$/.test(fallback) ? '' : fallback;
}

function defaultVectorForCode(tc) {
  const mod = ((tc - 2) % 3 + 3) % 3;
  if (tc >= 5 && tc <= 7) {
    return tc === 5 ? [1, 0, 0] : tc === 6 ? [0, 1, 0] : [0, 0, 1];
  }
  if (tc >= 19 && tc <= 24) {
    const idx = (tc - 19) % 3;
    const s = tc >= 22 ? -1 : 1;
    return idx === 0 ? [s, 0, 0] : idx === 1 ? [0, s, 0] : [0, 0, s];
  }
  if (tc >= 13 && tc <= 18) {
    const idx = (tc - 13) % 3;
    const s = tc >= 16 ? -1 : 1;
    return idx === 0 ? [s, 0, 0] : idx === 1 ? [0, s, 0] : [0, 0, s];
  }
  return mod === 0 ? [1, 0, 0] : mod === 1 ? [0, 1, 0] : [0, 0, 1];
}

function resolveRestraintReactionDir(tc, rawCos, transform) {
  const def = defaultVectorForCode(tc);
  const cosLen = vecLength(rawCos);
  let vec = cosLen > 0.1 ? normalize(rawCos) : def;
  if (tc >= 16 && tc <= 18 && cosLen > 0.1 && dot(vec, def) < 0 && Math.abs(dot(vec, def)) > 0.85) {
    // CAESAR II sometimes writes positive axis cosine with negative type code (16=-X, 17=-Y, 18=-Z).
    vec = scale(vec, -1);
  }
  return applyTransformDir(transform, vec);
}

export function extractRestraintRecords(native) {
  const out = [];
  const seen = new Map();
  for (const o of native.owners || []) {
    if (o.family !== 'RESTRANT') continue;
    const rows = o.rawRows || [];
    for (let i = 0; i < rows.length; i += 4) {
      const slot = i / 4 + 1;
      const key = `${o.pointer}|${slot}`;
      if (seen.has(key)) { seen.get(key).ownerElements.push(o.element); continue; }
      const vals = rows.slice(i, i + 2).flatMap(nums);
      if (!vals.length) continue;
      const nodeNum = Math.round(vals[0] || 0);
      if (nodeNum <= 0) continue;
      const tc = Math.round(vals[1] || 0);
      const stiffness = Number.isFinite(vals[2]) ? vals[2] : 0;
      const gapMm = Number.isFinite(vals[3]) && vals[3] > 0 ? vals[3] : 0;
      const friction = Number.isFinite(vals[4]) ? vals[4] : 0;
      const cnodeNum = Number.isFinite(vals[5]) && vals[5] > 0 ? Math.round(vals[5]) : 0;
      const cos = [
        Number.isFinite(vals[6]) ? vals[6] : 0,
        Number.isFinite(vals[7]) ? vals[7] : 0,
        Number.isFinite(vals[8]) ? vals[8] : 0
      ];
      const t1 = parseLengthPrefixedText(rows[i + 2]);
      const t2 = parseLengthPrefixedText(rows[i + 3]);
      const tag = [t1, t2].filter(Boolean).join(' · ');
      const record = {
        kind: 'RESTRANT',
        id: `R_${o.pointer}_${slot}_${nodeNum}`,
        pointer: o.pointer,
        slot,
        elementIndex: o.element,
        ownerElements: [o.element],
        rawRows: rows.slice(i, i + 4),
        nodeId: String(nodeNum),
        typeCode: tc,
        mnemonic: RESTRAINT_MNEMONIC[tc] || `TYPE_${tc}`,
        stiffness,
        gapMm,
        rawGapMm: vals[3] ?? null,
        friction,
        cnode: cnodeNum > 0 ? String(cnodeNum) : null,
        rawCos: cos,
        tag
      };
      out.push(record); seen.set(key, record);
    }
  }
  return out;
}

function classifyCaeserRestraint(rec, hostTangent, worldUp, transform) {
  const tc = rec.typeCode;
  if (tc === 1) {
    return { family: 'ANCHOR', priority: 2, label: 'ANC' };
  }
  if (tc === 8) {
    return { family: 'GUIDE', priority: 0, label: 'GUI' };
  }
  if (tc === 9) {
    return { family: 'LIMIT_STOP', priority: 2, label: 'LIM' };
  }
  if ((tc >= 5 && tc <= 7) || (tc >= 19 && tc <= 24)) {
    const dir = resolveRestraintReactionDir(tc, rec.rawCos, transform);
    return { family: 'ROTATIONAL_RESTRAINT', explicitAxisDir: dir, priority: 1, label: rec.mnemonic };
  }
  if ((tc >= 2 && tc <= 4) || (tc >= 10 && tc <= 12)) {
    const dir = resolveRestraintReactionDir(tc, rec.rawCos, transform);
    if (Math.abs(dot(dir, worldUp)) > 0.85) {
      return { family: 'HOLDDOWN', priority: 0, label: rec.mnemonic };
    }
    if (Math.abs(dot(dir, hostTangent)) > 0.85) {
      return { family: 'LINE_STOP', priority: 2, label: rec.mnemonic };
    }
    return { family: 'AXIS_RESTRAINT_BILATERAL', explicitAxisDir: dir, priority: 0, label: rec.mnemonic };
  }
  if (tc >= 13 && tc <= 18) {
    const reactDir = resolveRestraintReactionDir(tc, rec.rawCos, transform);
    if (dot(reactDir, worldUp) > 0.85) {
      return { family: 'REST', priority: 0, label: rec.mnemonic };
    }
    const isAxial = Math.abs(dot(reactDir, hostTangent)) > 0.85;
    // Protocol convention: explicitSignedDir is blockedMotionDir = -reactionDir.
    return {
      family: 'AXIS_RESTRAINT_SIGNED',
      explicitAxisDir: scale(reactDir, -1),
      priority: isAxial ? 2 : 0,
      label: rec.mnemonic
    };
  }
  return { family: 'UNKNOWN_RESTRAINT', priority: 1, label: rec.mnemonic };
}

function chooseHostTangentAndOd(nodeId, adjMap, preferredDir = null) {
  const inc = adjMap.get(nodeId) || [];
  if (!inc.length) return { tangent: [1, 0, 0], odMm: 100 };
  const odMm = inc.reduce((m, item) => Math.max(m, Number(item.element.od) || 0), 0) || 100;
  const nonZero = inc.filter((item) => item.length > 1e-3);
  if (!nonZero.length) return { tangent: [1, 0, 0], odMm };

  if (preferredDir && vecLength(preferredDir) > 0.1) {
    const pref = normalize(preferredDir);
    const aligned = nonZero.find((item) => Math.abs(dot(item.dirOut, pref)) > 0.85);
    if (aligned) return { tangent: aligned.signedAlongElement, odMm };
  }

  if (nonZero.length === 2) {
    const a = nonZero[0].signedAlongElement;
    const b = nonZero[1].signedAlongElement;
    if (dot(a, b) > 0.85) return { tangent: normalize(add(a, b)), odMm };
  }
  return { tangent: nonZero[0].signedAlongElement, odMm };
}

function computeOccupiedDirsForIr(supportIr) {
  const dirs = [];
  for (const p of supportIr.primitives || []) {
    if (p.kind === 'arrow' && !p.isAxialParallel) {
      // Arrow points from tip toward pipe; occupied radial side around pipe is -dir.
      dirs.push(scale(p.dir, -1));
    } else if (p.kind === 'coil') {
      const radial = normalize(sub(p.centerMm, supportIr.centerMm));
      if (vecLength(radial) > 0.1) dirs.push(radial);
    }
  }
  return dirs;
}

/**
 * Compiles one ModelCanvas model descriptor ({ side, native, transform, component, nodeIds, elementIds, color, dashed })
 * into cached GraphicMappingProtocol.v1 IR items + physical nodes/edges for CAD rendering and picking.
 */
export function compileCiiModelScene(modelSpec, options = {}) {
  const m = modelSpec;
  const native = m?.native;
  if (!native) return null;

  const baseWorldUp = native.izup === 1 ? WORLD_UP_PRESETS.Z_UP : WORLD_UP_PRESETS.Y_UP;
  const worldUp = applyTransformDir(m.transform, baseWorldUp);
  const nodeIdsFilter = m.nodeIds ? new Set(m.nodeIds.map(String)) : null;
  const elementIdsFilter = m.elementIds ? new Set(m.elementIds.map(Number)) : null;
  const detailTier = options.detailTier || 'schematic_2d';

  const nodeMap = new Map();
  for (const n of native.nodes || []) {
    if ((m.component != null && n.component !== m.component) || (nodeIdsFilter && !nodeIdsFilter.has(n.id))) continue;
    const xyz = applyTransformPoint(m.transform, n.xyz);
    nodeMap.set(n.id, { n, xyz });
  }
  if (!nodeMap.size) return null;

  const ownersByEl = new Map();
  for (const o of native.owners || []) {
    if (!ownersByEl.has(o.element)) ownersByEl.set(o.element, []);
    ownersByEl.get(o.element).push(o);
  }

  const elements = [];
  const adj = new Map();
  for (const e of native.elements || []) {
    if (elementIdsFilter && !elementIdsFilter.has(e.index)) continue;
    const a = nodeMap.get(e.from);
    const b = nodeMap.get(e.to);
    if (!a || !b) continue;
    const delta = sub(b.xyz, a.xyz);
    const length = vecLength(delta);
    const unitDir = length > 1e-6 ? scale(delta, 1 / length) : [1, 0, 0];
    const entry = { e, a: a.xyz, b: b.xyz, length, unitDir, owners: ownersByEl.get(e.index) || [] };
    elements.push(entry);
    if (!adj.has(e.from)) adj.set(e.from, []);
    if (!adj.has(e.to)) adj.set(e.to, []);
    adj.get(e.from).push({ element: e, otherId: e.to, dirOut: unitDir, signedAlongElement: unitDir, length });
    adj.get(e.to).push({ element: e, otherId: e.from, dirOut: scale(unitDir, -1), signedAlongElement: unitDir, length });
  }

  // Resolve BEND tangent cutbacks & curved elbow arcs
  const trimStart = new Map();
  const trimEnd = new Map();
  const elbowSpecs = [];
  const bendElements = new Set();
  const graphicWarnings = [];
  for (const item of elements) {
    const { e, a, b, length, unitDir, owners } = item;
    if (!(e.pointers?.[0] > 0) || length <= 1e-3) continue;
    const bendOwner = owners.find((o) => o.family === 'BEND');
    const bendVals = (bendOwner?.rawRows || []).flatMap(nums);
    const explicitRadius = Number.isFinite(bendVals[0]) && bendVals[0] > 0 ? bendVals[0] : 0;
    const incTo = (adj.get(e.to) || []).filter((x) => x.length > 1e-3);
    if (incTo.length !== 2) { graphicWarnings.push({kind:'BEND_SCHEMATIC_UNRESOLVED',elementIndex:e.index,reason:'No unique adjacent bend tangent; raw centreline retained'}); continue; }
    const next = incTo.find((x) => x.element.index !== e.index);
    if (!next) continue;
    const u1 = unitDir;
    const u2 = next.dirOut;
    const theta = Math.acos(clamp(dot(u1, u2), -1, 1));
    if (!(theta > 0.02 && theta < Math.PI - 0.02)) { graphicWarnings.push({kind:'BEND_SCHEMATIC_UNRESOLVED',elementIndex:e.index,reason:'No usable turn angle; raw centreline retained'}); continue; }
    // Never invent a bend radius or shorten a real source span just to draw a symbol.
    const R = explicitRadius;
    const T = R * Math.tan(theta / 2);
    if (!(R > 0 && T > 0.5 && T < length && T < next.length)) {
      graphicWarnings.push({kind:'BEND_SCHEMATIC_UNRESOLVED',elementIndex:e.index,reason:'Source radius or tangent span not usable; raw centreline retained'});
      continue;
    }

    bendElements.add(e.index);
    trimEnd.set(e.index, Math.max(trimEnd.get(e.index) || 0, T));
    if (next.element.from === e.to) {
      trimStart.set(next.element.index, Math.max(trimStart.get(next.element.index) || 0, T));
    } else {
      trimEnd.set(next.element.index, Math.max(trimEnd.get(next.element.index) || 0, T));
    }
    elbowSpecs.push({
      elementIndex: e.index,
      from: e.from,
      to: e.to,
      cornerNode: e.to,
      ep1: sub(b, scale(u1, T)),
      cp: b,
      ep2: add(b, scale(u2, T)),
      odMm: e.od || 60.3,
      wall: e.wall,
      lineName: e.lineName,
      radiusMm: R,
      nextIndex: next.element.index,
      nextFromCorner: next.element.from === e.to,
      tangentMm: T
    });
  }

  // Adjacent bends must not silently consume overlapping physical spans.
  const conflicting = new Set(elements.filter(({e,length}) =>
    (trimStart.get(e.index)||0)+(trimEnd.get(e.index)||0) >= length && length > 0
  ).map(({e})=>e.index));
  if (conflicting.size) {
    const keep = elbowSpecs.filter(spec => {
      if (!conflicting.has(spec.elementIndex) && !conflicting.has(spec.nextIndex)) return true;
      graphicWarnings.push({kind:'BEND_SCHEMATIC_UNRESOLVED',elementIndex:spec.elementIndex,reason:'Overlapping tangent cutbacks; raw centreline retained'});
      return false;
    });
    elbowSpecs.splice(0,elbowSpecs.length,...keep);
    trimStart.clear(); trimEnd.clear(); bendElements.clear();
    for (const spec of keep) {
      bendElements.add(spec.elementIndex);
      trimEnd.set(spec.elementIndex,spec.tangentMm);
      const m = spec.nextFromCorner ? trimStart : trimEnd;
      m.set(spec.nextIndex,Math.max(m.get(spec.nextIndex)||0,spec.tangentMm));
    }
  }

  // Detect RIGID classifications per element so flanking flanges orient toward valves
  const rigidInfoByEl = new Map();
  for (const item of elements) {
    const rOwner = item.owners.find((o) => o.family === 'RIGID');
    if (rOwner) {
      const vals = nums(rOwner.rawRows?.[0]);
      rigidInfoByEl.set(item.e.index, {
        weight: Number.isFinite(vals[0]) ? vals[0] : 0,
        rigidType: Number.isFinite(vals[1]) ? Math.round(vals[1]) : 0
      });
    }
  }
  const isValveEl = (elIdx) => {
    const info = rigidInfoByEl.get(elIdx);
    return Boolean(info && (info.rigidType === 1 || info.rigidType === 4));
  };

  // Compile Piping Component IRs
  const componentItems = [];
  for (const item of elements) {
    const { e, a, b, length, unitDir } = item;
    let ts = trimStart.get(e.index) || 0;
    let te = trimEnd.get(e.index) || 0;

    const p1 = add(a, scale(unitDir, ts));
    const p2 = sub(b, scale(unitDir, te));
    const trimmedLen = vecLength(sub(p2, p1));
    if (!(e.od > 0)) graphicWarnings.push({kind:'OD_SYMBOL_UNSCALED',elementIndex:e.index,reason:'No positive admitted OD; schematic width only'});

    const rigidInfo = rigidInfoByEl.get(e.index);
    const hasExpJtPtr = Boolean(e.pointers?.[2] > 0);
    const hasReducer = Boolean(e.pointers?.[12] > 0 && e.reducerOutlet?.od > 0);

    let compType = 'PIPE';
    let compProps = {};
    if (hasReducer) {
      compType = 'REDUCER';
      compProps = {
        smallOdMm: e.reducerOutlet.od,
        startBore: e.od,
        endBore: e.reducerOutlet.od
      };
    } else if (rigidInfo?.rigidType === 2) {
      compType = 'FLANGE';
      const fromNeighbors = (adj.get(e.from) || []).some((x) => x.element.index !== e.index && isValveEl(x.element.index));
      const toNeighbors = (adj.get(e.to) || []).some((x) => x.element.index !== e.index && isValveEl(x.element.index));
      compProps = { flangeMatingFace: fromNeighbors && !toNeighbors ? 'EP1' : 'EP2' };
    } else if (isValveEl(e.index)) {
      compType = 'VALVE';
      compProps = {
        valveSubtype: 'VALVE_GENERIC',
        endPrep: 'UNSPECIFIED'
      };
    } else if (hasExpJtPtr || rigidInfo) {
      compType = 'RIGID';
      compProps = { expJt: hasExpJtPtr, rigidType: rigidInfo?.rigidType ?? 0, rigidWeight: rigidInfo?.weight ?? 0 };
    }

    if (trimmedLen > 0.5 || !bendElements.has(e.index)) {
      const ir = compileComponentGraphicIR({
        id: `${m.side}_EL_${e.index}`,
        rawType: compType,
        ep1: trimmedLen > 0.5 ? p1 : a,
        ep2: trimmedLen > 0.5 ? p2 : b,
        odMm: e.od || 60.3,
        props: compProps
      }, { worldUp, detailTier });

      componentItems.push({
        ir,
        meta: {
          side: m.side,
          elementIndex: e.index,
          from: e.from,
          to: e.to,
          od: e.od,
          wall: e.wall,
          lineName: e.lineName,
          componentClass: ir.componentClass,
          expJt: hasExpJtPtr,
          rigidWeight: rigidInfo?.weight ?? null,
          color: m.color || null,
          dashed: Boolean(m.dashed),
          rawEp1: a,
          rawEp2: b
        }
      });
    }
  }

  for (const spec of elbowSpecs) {
    const ir = compileComponentGraphicIR({
      id: `${m.side}_BEND_${spec.elementIndex}`,
      rawType: 'ELBOW',
      ep1: spec.ep1,
      ep2: spec.ep2,
      odMm: spec.odMm,
      props: { cpPointMm: spec.cp, bendRadiusMm: spec.radiusMm }
    }, { worldUp, detailTier });
    componentItems.push({
      ir,
      meta: {
        side: m.side,
        elementIndex: spec.elementIndex,
        from: spec.from,
        to: spec.to,
        od: spec.odMm,
        wall: spec.wall,
        lineName: spec.lineName,
        componentClass: 'ELBOW',
        bendRadiusMm: spec.radiusMm,
        color: m.color || null,
        dashed: Boolean(m.dashed),
        rawEp1: spec.ep1,
        rawEp2: spec.ep2
      }
    });
  }

  // Extract SIF&TEES junction markers
  const teeMarkers = [];
  const seenTees = new Set();
  for (const o of native.owners || []) {
    if (o.family !== 'SIF&TEES') continue;
    if (elementIdsFilter && !elementIdsFilter.has(o.element)) continue;
    const rows = o.rawRows || [];
    const half = Math.floor(rows.length / 2);
    for (const startIdx of [0, half]) {
      const line = rows[startIdx];
      if (!line) continue;
      const v = nums(line);
      const nid = String(Math.round(v[0] || 0));
      const code = Math.round(v[1] || 0);
      if (Number(nid) <= 0 || code <= 0 || !nodeMap.has(nid)) continue;
      const key = `${nid}|${code}`;
      if (seenTees.has(key)) continue;
      seenTees.add(key);
      const host = nodeMap.get(nid);
      teeMarkers.push({
        side: m.side,
        nodeId: nid,
        xyz: host.xyz,
        rawCode: code,
        odMm: host.n.od || 60.3,
        label: code === 3 ? 'TEE' : code === 5 ? 'WOL' : `SIF:${code}`
      });
    }
  }

  // Compile Restraints + MISCEL_1 Spring Hangers into SupportGraphicIR via GraphicMappingProtocol.v1
  const rawRestraints = extractRestraintRecords(native).filter((r) => nodeMap.has(r.nodeId));
  const hangers = hangerInventory(native);
  const rawHangers = (hangers.records || [])
    .filter((h) => nodeMap.has(h.node))
    .map((h) => ({
      kind: 'HANGER',
      id: `HGR_${h.slot}_${h.node}`,
      nodeId: h.node,
      mnemonic: 'HGR',
      family: 'SPRING_HANGER',
      springResolved: false,
      slot: h.slot,
      hangerAuthority: hangers.authority,
      rawHanger: h,
      gapMm: 0,
      friction: null,
      stiffness: null,
      cnode: h.cnode || null,
      tag: (h.tagGuid || []).map((t) => String(t || '').trim()).filter((t) => t && !/^0(?:\.0+)?$/.test(t)).join(' · ') || `HGR#${h.slot}`,
      priority: 0,
      rawCos: [0, 0, 0]
    }));

  const combined = [];
  for (const r of rawRestraints) {
    const cosDir = vecLength(r.rawCos) > 0.1 ? applyTransformDir(m.transform, r.rawCos) : null;
    const { tangent, odMm } = chooseHostTangentAndOd(r.nodeId, adj, cosDir);
    const classified = classifyCaeserRestraint(r, tangent, worldUp, m.transform);
    combined.push({ ...r, ...classified, tangent, odMm });
  }
  for (const h of rawHangers) {
    const { tangent, odMm } = chooseHostTangentAndOd(h.nodeId, adj, null);
    combined.push({ ...h, tangent, odMm });
  }

  // Sort radial supports before axial stops at each shared node so occupiedDirs keep lanes clean.
  combined.sort((a, b) => a.nodeId.localeCompare(b.nodeId) || a.priority - b.priority);

  const slotByNode = new Map();
  const occupiedByNode = new Map();
  const supportItems = [];
  const cnodeLinks = [];
  const supportsByNode = new Map();

  for (const s of combined) {
    const nodeEntry = nodeMap.get(s.nodeId);
    const slotIndex = slotByNode.get(s.nodeId) || 0;
    const occupiedDirs = occupiedByNode.get(s.nodeId) || [];
    slotByNode.set(s.nodeId, slotIndex + 1);

    const ir = compileSupportGraphicIR({
      id: `${m.side}_${s.id}`,
      node: s.nodeId,
      supportTag: s.tag,
      family: s.family,
      explicitAxisDir: s.explicitAxisDir,
      gapMm: s.gapMm,
      springResolved: s.springResolved
    }, {
      point: nodeEntry.xyz,
      tangent: s.tangent,
      odMm: s.odMm,
      worldUp,
      slotIndex,
      occupiedDirs
    });

    const newOcc = computeOccupiedDirsForIr(ir);
    if (newOcc.length) {
      occupiedByNode.set(s.nodeId, [...occupiedDirs, ...newOcc]);
    }

    const meta = {
      side: m.side,
      nodeId: s.nodeId,
      mnemonic: s.mnemonic,
      family: ir.family,
      typeCode: s.typeCode ?? null,
      pointer: s.pointer ?? null, slot: s.slot ?? null,
      ownerElements: s.ownerElements ?? [], rawRows: s.rawRows ?? null,
      rawCos: s.rawCos ?? null, hangerAuthority: s.hangerAuthority ?? null, rawHanger: s.rawHanger ?? null,
      authority: 'SCHEMATIC_ONLY',
      gapMm: s.kind==='HANGER'?null:ir.gap.gapMm,
      rawGapMm: s.rawGapMm ?? null,
      friction: s.friction ?? null,
      stiffness: s.stiffness ?? null,
      cnode: s.cnode ?? null,
      tag: s.tag || '',
      dashed: Boolean(m.dashed)
    };
    supportItems.push({ ir, meta });
    if (!supportsByNode.has(s.nodeId)) supportsByNode.set(s.nodeId, []);
    supportsByNode.get(s.nodeId).push({ ir, meta });

    if (s.cnode && nodeMap.has(s.cnode)) {
      cnodeLinks.push({
        side: m.side,
        fromNode: s.nodeId,
        toNode: s.cnode,
        fromXyz: nodeEntry.xyz,
        toXyz: nodeMap.get(s.cnode).xyz,
        mnemonic: s.mnemonic
      });
    }
  }

  return {
    side: m.side,
    color: m.color || null,
    dashed: Boolean(m.dashed),
    worldUp,
    nodeMap,
    componentItems,
    supportItems,
    supportsByNode,
    teeMarkers,
    cnodeLinks, graphicWarnings, authority: 'SCHEMATIC_ONLY'
  };
}
