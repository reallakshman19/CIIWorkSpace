import {
  VIEW_PROJECTION_PRESETS,
  cross,
  dot,
  normalize,
  projectDirTo2D,
  projectPointTo2D,
  scale,
  sub
} from '../core/graphic-mapping/math.js';
import { SVG_COLOR_PALETTE } from '../core/graphic-mapping/svg-adapter.js';
import { compileCiiModelScene } from '../core/cii-graphic-bridge.mjs';

const COLORS_DARK = Object.freeze({
  bgTop: '#0b1623',
  bgBottom: '#08111c',
  gridMinor: 'rgba(148, 194, 232, 0.055)',
  gridMajor: 'rgba(148, 194, 232, 0.125)',
  gridFloor: 'rgba(98, 200, 238, 0.10)',
  casing: '#060d16',
  pipeA: '#4bc4f0',
  pipeB: '#f0a35e',
  bend: '#22d3ee',
  fitting: '#74a8ff',
  flange: '#cbd5e1',
  flangeFace: '#94a3b8',
  gasket: '#475569',
  valve: '#fb7185',
  rigid: '#818cf8',
  nodeA: '#a7e5ff',
  nodeB: '#ffc698',
  select: '#ffd166',
  highlight: '#f59e0b',
  hudBg: 'rgba(11, 22, 35, 0.84)',
  hudBorder: 'rgba(148, 194, 232, 0.24)',
  hudText: '#d9e8f5',
  hudMuted: '#8ba8c2',
  tooltipBg: 'rgba(10, 20, 32, 0.94)'
});

const COLORS_LIGHT = Object.freeze({
  bgTop: '#f5f9fd',
  bgBottom: '#e8f0f7',
  gridMinor: 'rgba(22, 70, 110, 0.06)',
  gridMajor: 'rgba(22, 70, 110, 0.13)',
  gridFloor: 'rgba(23, 109, 148, 0.11)',
  casing: '#f8fbfe',
  pipeA: '#1775a0',
  pipeB: '#b45c22',
  bend: '#0891b2',
  fitting: '#2563eb',
  flange: '#475569',
  flangeFace: '#334155',
  gasket: '#1e293b',
  valve: '#be123c',
  rigid: '#4338ca',
  nodeA: '#0f5c80',
  nodeB: '#9d4c1c',
  select: '#d97706',
  highlight: '#ea580c',
  hudBg: 'rgba(255, 255, 255, 0.88)',
  hudBorder: 'rgba(23, 70, 110, 0.22)',
  hudText: '#14283b',
  hudMuted: '#4b667a',
  tooltipBg: 'rgba(255, 255, 255, 0.96)'
});

const SUPPORT_PALETTE_DARK = Object.freeze({
  ...SVG_COLOR_PALETTE,
  rest: '#f8c34a',
  holddown: '#f472b6',
  guide: '#2dd4bf',
  axial: '#fb923c',
  spring: '#c084fc',
  warning: '#f87171'
});

const SUPPORT_PALETTE_LIGHT = Object.freeze({
  ...SVG_COLOR_PALETTE,
  rest: '#b45309',
  holddown: '#be185d',
  guide: '#0f766e',
  axial: '#c2410c',
  spring: '#7e22ce',
  warning: '#dc2626'
});

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function niceMetricStep(rawMm) {
  if (!Number.isFinite(rawMm) || rawMm <= 0) return 1000;
  const pow = 10 ** Math.floor(Math.log10(rawMm));
  const norm = rawMm / pow;
  if (norm <= 1.5) return pow;
  if (norm <= 3.5) return 2 * pow;
  if (norm <= 7.5) return 5 * pow;
  return 10 * pow;
}

function formatLengthLabel(mm) {
  if (mm >= 1000) {
    const m = mm / 1000;
    return (Number.isInteger(m) ? m : m.toFixed(1)) + ' m';
  }
  return (Number.isInteger(mm) ? mm : mm.toFixed(0)) + ' mm';
}

function roundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function rotateVecAxisAngle(v, axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = normalize(axis, [0, 0, 1]);
  const kv = dot(k, v);
  const kxv = cross(k, v);
  return [
    v[0] * c + kxv[0] * s + k[0] * kv * (1 - c),
    v[1] * c + kxv[1] * s + k[1] * kv * (1 - c),
    v[2] * c + kxv[2] * s + k[2] * kv * (1 - c)
  ];
}

function orbitBasisIncremental(basis, dx, dy, sensitivity = 0.0075) {
  let right = normalize(basis.right, [1, 0, 0]);
  let up = normalize(basis.up, [0, 1, 0]);
  let forward = normalize(basis.forward, [0, 0, 1]);

  if (Math.abs(dx) > 1e-6) {
    const theta = -dx * sensitivity;
    const yawAxis = up;
    right = rotateVecAxisAngle(right, yawAxis, theta);
    forward = rotateVecAxisAngle(forward, yawAxis, theta);
  }
  if (Math.abs(dy) > 1e-6) {
    const phi = -dy * sensitivity;
    const pitchAxis = right;
    up = rotateVecAxisAngle(up, pitchAxis, phi);
    forward = rotateVecAxisAngle(forward, pitchAxis, phi);
  }

  right = normalize(right, [1, 0, 0]);
  up = normalize(sub(up, scale(right, dot(up, right))), [0, 1, 0]);
  forward = normalize(cross(right, up), [0, 0, 1]);
  up = normalize(cross(forward, right), [0, 1, 0]);
  return { name: 'orbit', right, up, forward };
}

function presetBasis(projection, worldUp) {
  const zUp = Math.abs(worldUp[2]) > 0.9;
  if (projection === 'XY') return VIEW_PROJECTION_PRESETS.elev_xy;
  if (projection === 'XZ') {
    return {
      name: 'plan_xz',
      right: [1, 0, 0],
      up: zUp ? [0, 0, 1] : [0, 0, -1],
      forward: zUp ? [0, -1, 0] : [0, 1, 0]
    };
  }
  if (projection === 'YZ') {
    return zUp
      ? { name: 'elev_yz_z_up', right: [0, 1, 0], up: [0, 0, 1], forward: [1, 0, 0] }
      : VIEW_PROJECTION_PRESETS.elev_yz;
  }
  return zUp ? VIEW_PROJECTION_PRESETS.iso_z_up : VIEW_PROJECTION_PRESETS.iso_ne;
}

export class ModelCanvas {
  constructor(canvas, { onPick = () => {}, onStateChange = () => {} } = {}) {
    this.canvas = canvas;
    canvas._workbenchCanvas = this;
    this.onPick = onPick;
    this.onStateChange = onStateChange;

    this.models = [];
    this.scenes = [];
    this.projection = 'ISO';
    this.camera = null;
    this.zoom = 1;
    this.pan = [0, 0];
    this.selected = [];
    this.highlighted = { nodes: [], elements: [] };

    this.label = false;
    this.showNodes = true;
    this.showSupports = true;
    this.showComponents = true;
    this.showGrid = true;
    this.showLegend = true;
    this.interactionMode = 'pan';

    this.points = [];
    this.lines = [];
    this.supportTargets = [];
    this.drag = null;
    this.hover = null;
    this._lastFrame = null;
    this._orbitBaseScale = null;
    this._lastViewMetrics = null;

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const anchor = [e.clientX - rect.left, e.clientY - rect.top];
      const factor = Math.exp(-e.deltaY * 0.0012);
      this.zoomBy(factor, anchor);
    }, { passive: false });

    canvas.addEventListener('pointerdown', (e) => {
      if (this.drag && !canvas.hasPointerCapture(this.drag.pointer)) this.drag = null;
      if (this.drag || e.isPrimary === false) return;
      const orbitGesture = e.button === 2 || e.shiftKey || (this.interactionMode === 'orbit' && e.button === 0);
      const view = this.getViewBasis();
      if (orbitGesture && !this.camera && this._lastViewMetrics) {
        const { baseScale, midX, midY, worldCenter } = this._lastViewMetrics;
        const cProj = projectPointTo2D(worldCenter, view);
        const scalePx = baseScale * this.zoom;
        this._orbitBaseScale = baseScale;
        this.pan = [
          this.pan[0] + (cProj.x - midX) * scalePx,
          this.pan[1] + (cProj.y - midY) * scalePx
        ];
      }
      this.drag = {
        pointer: e.pointerId,
        mode: orbitGesture ? 'orbit' : 'pan',
        x: e.clientX,
        y: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        pan: this.pan.slice(),
        moved: false
      };
      canvas.setPointerCapture?.(e.pointerId);
      canvas.style.cursor = orbitGesture ? 'move' : 'grabbing';
    });

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const pos = [e.clientX - rect.left, e.clientY - rect.top];
      if (!this.drag) {
        this.updateHover(pos);
        return;
      }
      if (this.drag.pointer !== e.pointerId) return;
      if (!canvas.hasPointerCapture(e.pointerId) || e.buttons === 0) {
        this.drag = null;
        canvas.style.cursor = this.interactionMode === 'orbit' ? 'crosshair' : 'grab';
        return;
      }
      const dxTotal = e.clientX - this.drag.x;
      const dyTotal = e.clientY - this.drag.y;
      const stepDx = e.clientX - this.drag.lastX;
      const stepDy = e.clientY - this.drag.lastY;
      this.drag.lastX = e.clientX;
      this.drag.lastY = e.clientY;
      if (stepDx === 0 && stepDy === 0) return;
      if (Math.hypot(dxTotal, dyTotal) > 3) this.drag.moved = true;
      if (this.drag.mode === 'orbit') {
        const current = this.getViewBasis();
        this.camera = orbitBasisIncremental(current, stepDx, stepDy);
        this.hover = null;
        this.draw();
        this.onStateChange(this.getState());
      } else {
        this.pan = [this.drag.pan[0] + dxTotal, this.drag.pan[1] + dyTotal];
        this.draw();
      }
    });

    canvas.addEventListener('pointerup', (e) => {
      const d = this.drag;
      if (!d || d.pointer !== e.pointerId) return;
      const captured = canvas.hasPointerCapture(e.pointerId);
      this.drag = null;
      canvas.style.cursor = this.hover ? 'pointer' : (this.interactionMode === 'orbit' ? 'crosshair' : 'grab');
      if (captured && !d.moved && e.button === 0) {
        const rect = canvas.getBoundingClientRect();
        const p = [e.clientX - rect.left, e.clientY - rect.top];
        if (p[0] >= 0 && p[0] <= rect.width && p[1] >= 0 && p[1] <= rect.height) this.pick(p);
      }
    });

    for (const event of ['pointercancel','lostpointercapture']) canvas.addEventListener(event, (e) => {
      if (this.drag?.pointer === e.pointerId) this.drag = null;
    });

    canvas.addEventListener('pointerleave', () => {
      if (!this.drag && this.hover) {
        this.hover = null;
        this.draw();
      }
    });

    canvas.addEventListener('dblclick', () => {
      this.fit();
    });

    if (globalThis.ResizeObserver) {
      this.observer = new ResizeObserver(() => this.draw());
      this.observer.observe(canvas);
    }
  }

  getWorldUp() {
    return this.scenes[0]?.worldUp || [0, 1, 0];
  }

  getViewBasis() {
    if (this.camera) return this.camera;
    return presetBasis(this.projection, this.getWorldUp());
  }

  getState() {
    return {
      zoom: this.zoom,
      pan: this.pan.slice(),
      projection: this.projection,
      camera: this.camera ? { ...this.camera } : null,
      orbitBaseScale: this._orbitBaseScale,
      showSupports: this.showSupports,
      showComponents: this.showComponents,
      showNodes: this.showNodes,
      showGrid: this.showGrid,
      showLegend: this.showLegend,
      interactionMode: this.interactionMode
    };
  }

  restoreState(saved) {
    if (!saved) return;
    if (Number.isFinite(saved.zoom)) this.zoom = saved.zoom;
    if (Array.isArray(saved.pan) && saved.pan.length === 2) this.pan = saved.pan.slice();
    if (saved.camera?.right && saved.camera?.up && saved.camera?.forward) {
      this.camera = { ...saved.camera };
      this._orbitBaseScale = Number.isFinite(saved.orbitBaseScale) ? saved.orbitBaseScale : null;
    }
    this.draw();
  }

  set(models, opts = {}) {
    this.models = Array.isArray(models) ? models : [];
    this.scenes = this.models.map((m) => compileCiiModelScene(m)).filter(Boolean);
    if ('selected' in opts) this.selected = opts.selected ?? [];
    if ('highlighted' in opts) this.highlighted = opts.highlighted ?? { nodes: [], elements: [] };
    if ('projection' in opts && opts.projection !== undefined) {
      if (opts.projection !== this.projection) {
        this.camera = null;
        this._orbitBaseScale = null;
      }
      this.projection = opts.projection;
    }
    if ('labels' in opts) this.label = Boolean(opts.labels);
    if ('showSupports' in opts) this.showSupports = Boolean(opts.showSupports);
    if ('showComponents' in opts) this.showComponents = Boolean(opts.showComponents);
    if ('showNodes' in opts) this.showNodes = Boolean(opts.showNodes);
    if ('showGrid' in opts) this.showGrid = Boolean(opts.showGrid);
    if ('showLegend' in opts) this.showLegend = Boolean(opts.showLegend);
    if ('interactionMode' in opts) this.interactionMode = opts.interactionMode;

    if (opts.fit !== false) {
      this.zoom = 1;
      this.pan = [0, 0];
      this.camera = null;
      this._orbitBaseScale = null;
    }
    this.hover = null;
    this.draw();
  }

  fit() {
    this.zoom = 1;
    this.pan = [0, 0];
    this.camera = null;
    this._orbitBaseScale = null;
    this.draw();
    this.onStateChange(this.getState());
  }

  zoomBy(factor, anchorPt = null) {
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    const ax = anchorPt ? anchorPt[0] : w / 2;
    const ay = anchorPt ? anchorPt[1] : h / 2;
    const nextZoom = clamp(this.zoom * factor, 0.04, 240);
    const actualFactor = nextZoom / this.zoom;
    this.pan = [
      ax - (ax - (w / 2 + this.pan[0])) * actualFactor - w / 2,
      ay - (ay - (h / 2 + this.pan[1])) * actualFactor - h / 2
    ];
    this.zoom = nextZoom;
    this.draw();
  }

  focus(side, node) {
    const pt = this.points.find((p) => p.side === side && p.node === String(node));
    if (!pt) return;
    const r = this.canvas.getBoundingClientRect();
    this.pan = [this.pan[0] + r.width / 2 - pt.xy[0], this.pan[1] + r.height / 2 - pt.xy[1]];
    this.draw();
  }

  focusSelection() {
    const pts = [];
    for (const s of this.selected) {
      if (s.kind === 'node') {
        const found = this.points.find((p) => p.side === s.side && p.node === String(s.id));
        if (found) pts.push(found.xy);
      } else if (s.kind === 'element') {
        const line = this.lines.find((l) => l.side === s.side && String(l.index) === String(s.id));
        if (line) {
          pts.push(line.a, line.b);
        }
      }
    }
    for (const nid of this.highlighted?.nodes || []) {
      const found = this.points.find((p) => p.node === String(nid));
      if (found) pts.push(found.xy);
    }
    if (!pts.length) {
      this.fit();
      return;
    }
    const r = this.canvas.getBoundingClientRect();
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    this.pan = [this.pan[0] + r.width / 2 - cx, this.pan[1] + r.height / 2 - cy];
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (span < 25 && this.zoom < 3.5) {
      this.zoomBy(3.5 / this.zoom, [r.width / 2, r.height / 2]);
      return;
    }
    this.draw();
  }

  updateHover(pos) {
    let next = null;
    let bestNode = null;
    let bestNodeDist = 11;
    for (const pt of this.points) {
      const d = dist2(pos, pt.xy);
      if (d < bestNodeDist) {
        bestNodeDist = d;
        bestNode = pt;
      }
    }
    if (bestNode) {
      next = { kind: 'node', x: pos[0], y: pos[1], target: bestNode };
    } else {
      let bestSup = null;
      let bestSupDist = 12;
      for (const sup of this.supportTargets) {
        const d = dist2(pos, sup.xy);
        if (d < bestSupDist) {
          bestSupDist = d;
          bestSup = sup;
        }
      }
      if (bestSup) {
        next = { kind: 'support', x: pos[0], y: pos[1], target: bestSup };
      } else {
        let bestLine = null;
        let bestLineDist = 8;
        for (const l of this.lines) {
          const vx = l.b[0] - l.a[0];
          const vy = l.b[1] - l.a[1];
          const wx = pos[0] - l.a[0];
          const wy = pos[1] - l.a[1];
          const len2 = vx * vx + vy * vy || 1;
          const t = clamp((vx * wx + vy * wy) / len2, 0, 1);
          const d = Math.hypot(wx - vx * t, wy - vy * t);
          if (d < bestLineDist) {
            bestLineDist = d;
            bestLine = l;
          }
        }
        if (bestLine) {
          next = { kind: 'element', x: pos[0], y: pos[1], target: bestLine };
        }
      }
    }

    const prevKey = this.hover ? `${this.hover.kind}:${this.hover.target?.side}:${this.hover.target?.node ?? this.hover.target?.index ?? this.hover.target?.nodeId}` : null;
    const nextKey = next ? `${next.kind}:${next.target?.side}:${next.target?.node ?? next.target?.index ?? next.target?.nodeId}` : null;
    this.canvas.style.cursor = next ? 'pointer' : (this.interactionMode === 'orbit' ? 'crosshair' : 'grab');
    if (prevKey !== nextKey || (next && (!this.hover || Math.hypot(next.x - this.hover.x, next.y - this.hover.y) > 8))) {
      this.hover = next;
      this.draw();
    }
  }

  pick(p) {
    const rect=this.canvas.getBoundingClientRect();
    const onscreen=xy=>xy[0]>=0&&xy[0]<=rect.width&&xy[1]>=0&&xy[1]<=rect.height;
    const cand = this.points
      .filter((q) => onscreen(q.xy) && dist2(p, q.xy) < 11)
      .sort((a, b) => dist2(p, a.xy) - dist2(p, b.xy));
    if (cand.length) {
      this.onPick({ kind: 'node', candidates: cand.slice(0, 50) });
      return;
    }

    const supCand = this.supportTargets
      .filter((s) => onscreen(s.xy) && dist2(p, s.xy) < 12)
      .sort((a, b) => dist2(p, a.xy) - dist2(p, b.xy));
    if (supCand.length) {
      const host = this.points.find((pt) => pt.side === supCand[0].side && pt.node === supCand[0].nodeId && onscreen(pt.xy));
      if (host) {
        this.onPick({ kind: 'node', candidates: [host] });
        return;
      }
    }

    let best = null;
    for (const l of this.lines) {
      const vx = l.b[0] - l.a[0];
      const vy = l.b[1] - l.a[1];
      const wx = p[0] - l.a[0];
      const wy = p[1] - l.a[1];
      const t = clamp((vx * wx + vy * wy) / (vx * vx + vy * vy || 1), 0, 1);
      const d = Math.hypot(wx - vx * t, wy - vy * t);
      if (d < 8 && (!best || d < best.d)) best = { ...l, d };
    }
    if (best) this.onPick({ kind: 'element', element: best });
  }

  draw() {
    const c = this.canvas;
    const b = c.getBoundingClientRect();
    const w = b.width;
    const h = b.height;
    if (w <= 1 || h <= 1) return;

    const dpr = globalThis.devicePixelRatio || 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);

    const light = globalThis.document?.body?.classList?.contains('light') ?? false;
    const theme = light ? COLORS_LIGHT : COLORS_DARK;
    const supPalette = light ? SUPPORT_PALETTE_LIGHT : SUPPORT_PALETTE_DARK;

    // Background radial/vertical gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, theme.bgTop);
    bgGrad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    this.points = [];
    this.lines = [];
    this.supportTargets = [];

    if (!this.scenes.length) {
      this.drawEmptyState(ctx, w, h, theme);
      return;
    }

    const view = this.getViewBasis();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let worldMin = [Infinity, Infinity, Infinity];
    let worldMax = [-Infinity, -Infinity, -Infinity];
    let totalNodes = 0;

    for (const sc of this.scenes) {
      for (const [, entry] of sc.nodeMap) {
        totalNodes++;
        const q = projectPointTo2D(entry.xyz, view);
        if (q.x < minX) minX = q.x;
        if (q.x > maxX) maxX = q.x;
        if (q.y < minY) minY = q.y;
        if (q.y > maxY) maxY = q.y;
        for (let i = 0; i < 3; i++) {
          if (entry.xyz[i] < worldMin[i]) worldMin[i] = entry.xyz[i];
          if (entry.xyz[i] > worldMax[i]) worldMax[i] = entry.xyz[i];
        }
      }
    }

    if (!Number.isFinite(minX)) {
      this.drawEmptyState(ctx, w, h, theme);
      return;
    }

    const pad = Math.min(w, h) * 0.08 + 30;
    const fitBaseScale = Math.min(
      (w - pad * 2) / Math.max(1, maxX - minX),
      (h - pad * 2) / Math.max(1, maxY - minY)
    );
    const worldCenter = [
      (worldMin[0] + worldMax[0]) * 0.5,
      (worldMin[1] + worldMax[1]) * 0.5,
      (worldMin[2] + worldMax[2]) * 0.5
    ];
    let baseScale = fitBaseScale;
    let midX = (minX + maxX) / 2;
    let midY = (minY + maxY) / 2;
    if (this.camera) {
      if (!this._orbitBaseScale) this._orbitBaseScale = fitBaseScale;
      baseScale = this._orbitBaseScale;
      const cProj = projectPointTo2D(worldCenter, view);
      midX = cProj.x;
      midY = cProj.y;
    } else {
      this._orbitBaseScale = null;
    }
    this._lastViewMetrics = { baseScale, midX, midY, worldCenter };
    const scalePx = baseScale * this.zoom;

    const toScreen = (pt3d) => {
      const q = projectPointTo2D(pt3d, view);
      return [
        (q.x - midX) * scalePx + w / 2 + this.pan[0],
        (q.y - midY) * scalePx + h / 2 + this.pan[1],
        q.depth
      ];
    };

    const multiModel = this.scenes.length > 1;
    const isSelected = (side, id, kind) =>
      this.selected.some((z) => z.side === side && String(z.id) === String(id) && z.kind === kind);
    const hlNodes = new Set((this.highlighted?.nodes || []).map(String));
    const hlElements = new Set((this.highlighted?.elements || []).map(Number));

    // Layer 1: Adaptive Metric Grid
    if (this.showGrid) {
      this.drawGrid(ctx, w, h, scalePx, midX, midY, view, worldMin, worldMax, toScreen, theme);
    }

    // Layer 2: Piping Components & Curves (sorted back-to-front by view depth)
    const compQueue = [];
    for (const sc of this.scenes) {
      for (const item of sc.componentItems) {
        const ir = item.ir;
        const mid = [
          (ir.ep1Mm[0] + ir.ep2Mm[0]) * 0.5,
          (ir.ep1Mm[1] + ir.ep2Mm[1]) * 0.5,
          (ir.ep1Mm[2] + ir.ep2Mm[2]) * 0.5
        ];
        compQueue.push({ sc, item, depth: dot(mid, view.forward) });
      }
    }
    compQueue.sort((a, b) => a.depth - b.depth);

    for (const { sc, item } of compQueue) {
      const ir = item.ir;
      const meta = item.meta;
      const p1 = toScreen(ir.ep1Mm);
      const p2 = toScreen(ir.ep2Mm);
      const margin = 80;
      if (
        Math.max(p1[0], p2[0]) < -margin ||
        Math.min(p1[0], p2[0]) > w + margin ||
        Math.max(p1[1], p2[1]) < -margin ||
        Math.min(p1[1], p2[1]) > h + margin
      ) {
        // Still record hit-testing lines only when potentially visible; culled offscreen items don't affect picking
        continue;
      }

      const sel = isSelected(meta.side, meta.elementIndex, 'element');
      const hl = hlElements.has(meta.elementIndex);
      const hoverEl = this.hover?.kind === 'element' && this.hover.target?.side === meta.side && this.hover.target?.index === meta.elementIndex;
      const baseColor = this.resolveComponentColor(meta, ir, multiModel, theme);

      if (ir.componentClass === 'ELBOW') {
        const arcPrim = (ir.primitives || []).find((p) => p.kind === 'arc_elbow');
        const cp = toScreen(arcPrim?.cpMm || ir.schematicHints?.cpMm || ir.ep1Mm);
        this.recordElbowHitSegments(meta, p1, cp, p2);
        this.drawElbow(ctx, p1, cp, p2, ir, baseColor, scalePx, sel, hl, hoverEl, meta.dashed, theme);
      } else {
        this.lines.push({
          side: meta.side,
          index: meta.elementIndex,
          from: meta.from,
          to: meta.to,
          a: [p1[0], p1[1]],
          b: [p2[0], p2[1]],
          componentClass: meta.componentClass,
          od: meta.od,
          wall: meta.wall,
          lineName: meta.lineName
        });
        this.drawInlineComponent(ctx, p1, p2, ir, meta, view, baseColor, scalePx, sel, hl, hoverEl, theme);
      }
    }

    // Missing/invalid bend radius: retain native centreline, add a small review marker
    // at its native corner. No synthetic bend path is used for picking.
    if (this.showComponents) for (const sc of this.scenes) {
      const warned = new Set(sc.graphicWarnings.filter(x=>x.kind==='BEND_SCHEMATIC_UNRESOLVED').map(x=>x.elementIndex));
      for(const item of sc.componentItems) {
        if(!warned.has(item.meta.elementIndex)) continue;
        const q=toScreen(item.meta.rawEp2); if(q[0]<0||q[0]>w||q[1]<0||q[1]>h)continue;
        ctx.save();ctx.strokeStyle=theme.highlight;ctx.lineWidth=1.5;
        ctx.beginPath();ctx.moveTo(q[0],q[1]-5);ctx.lineTo(q[0]+5,q[1]);ctx.lineTo(q[0],q[1]+5);ctx.lineTo(q[0]-5,q[1]);ctx.closePath();ctx.stroke();ctx.restore();
      }
    }

    // Tee / Weldolet junction saddles
    if (this.showComponents) {
      for (const sc of this.scenes) {
        for (const tee of sc.teeMarkers) {
          const pt = toScreen(tee.xyz);
          if (pt[0] < -40 || pt[0] > w + 40 || pt[1] < -40 || pt[1] > h + 40) continue;
          const r = clamp(Math.max(4, tee.odMm * 0.55 * scalePx), 4, 16);
          ctx.save();
          ctx.strokeStyle = multiModel ? (sc.color || (sc.side === 'A' ? theme.pipeA : theme.pipeB)) : theme.fitting;
          ctx.fillStyle = theme.casing;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Layer 3: Supports & Restraints via GraphicMappingProtocol.v1
    let supportCount = 0;
    let anchorCount = 0;
    if (this.showSupports) {
      // Draw CNode links first
      for (const sc of this.scenes) {
        for (const link of sc.cnodeLinks) {
          const a = toScreen(link.fromXyz);
          const bPt = toScreen(link.toXyz);
          ctx.save();
          ctx.strokeStyle = supPalette.axial;
          ctx.globalAlpha = 0.65;
          ctx.lineWidth = 1.25;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(bPt[0], bPt[1]);
          ctx.stroke();
          ctx.restore();
        }
      }

      const supQueue = [];
      for (const sc of this.scenes) {
        for (const item of sc.supportItems) {
          if (item.ir.family === 'ANCHOR') anchorCount++;
          else supportCount++;
          supQueue.push({ sc, item, depth: dot(item.ir.centerMm, view.forward) });
        }
      }
      supQueue.sort((a, b) => a.depth - b.depth);

      for (const { sc, item } of supQueue) {
        const ir = item.ir;
        const meta = item.meta;
        const anchorPt = toScreen(ir.centerMm);
        if (anchorPt[0] < -90 || anchorPt[0] > w + 90 || anchorPt[1] < -90 || anchorPt[1] > h + 90) continue;
        this.supportTargets.push({ side: meta.side, nodeId: meta.nodeId, xy: [anchorPt[0], anchorPt[1]], meta });
        this.drawSupportIr(ctx, ir, meta, anchorPt, view, scalePx, supPalette, theme, multiModel);
      }
    }

    // Layer 4: Physical Nodes, Selection Halos & Smart Labels
    const labelBoxes = [];
    const canDrawLabel = (x, y, text, priority) => {
      if (priority) return true;
      const estW = text.length * 6.4 + 10;
      const estH = 14;
      for (const box of labelBoxes) {
        if (x < box.x + box.w && x + estW > box.x && y - estH < box.y && y > box.y - box.h) {
          return false;
        }
      }
      labelBoxes.push({ x, y, w: estW, h: estH });
      return true;
    };

    const drawLabelsQueue = [];
    for (const sc of this.scenes) {
      const nodeCount = sc.nodeMap.size;
      for (const [id, entry] of sc.nodeMap) {
        const pt = toScreen(entry.xyz);
        const sel = isSelected(sc.side, id, 'node');
        const hl = hlNodes.has(id);
        const hovered = this.hover?.kind === 'node' && this.hover.target?.side === sc.side && this.hover.target?.node === id;
        const pointRecord = {
          side: sc.side,
          node: id,
          component: entry.n.component,
          xyz: entry.xyz,
          xy: [pt[0], pt[1]],
          nodeData: entry.n,
          supports: sc.supportsByNode.get(id) || []
        };
        this.points.push(pointRecord);

        if (pt[0] < -30 || pt[0] > w + 30 || pt[1] < -30 || pt[1] > h + 30) continue;
        if (!this.showNodes && !sel && !hl && !hovered) continue;
        if (nodeCount > 8000 && !sel && !hl && !hovered && this.zoom < 1.2) continue;

        if (hl || sel || hovered) {
          ctx.save();
          ctx.strokeStyle = sel ? theme.select : hl ? theme.highlight : '#ffffff';
          ctx.lineWidth = sel ? 2.4 : 1.8;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], sel ? 9 : hovered ? 8 : 11, 0, Math.PI * 2);
          ctx.stroke();
          if (sel) {
            ctx.fillStyle = 'rgba(255, 209, 102, 0.16)';
            ctx.fill();
          }
          ctx.restore();
        }

        const r = sel ? 4.6 : hovered ? 4.0 : (this.zoom > 1.8 ? 3.0 : 2.3);
        ctx.fillStyle = sel ? theme.select : hl ? theme.highlight : sc.side === 'A' ? theme.nodeA : theme.nodeB;
        ctx.strokeStyle = theme.casing;
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (sc.side === 'A') {
          ctx.arc(pt[0], pt[1], r, 0, Math.PI * 2);
        } else {
          ctx.rect(pt[0] - r, pt[1] - r, r * 2, r * 2);
        }
        ctx.fill();
        if (r >= 2.8 || sel || hovered) ctx.stroke();

        if (sel || hovered || hl || (this.label && nodeCount < 3000)) {
          const supHint = pointRecord.supports.length
            ? ` [${pointRecord.supports.map((s) => s.meta.mnemonic + (s.meta.gapMm > 0 ? ` g${s.meta.gapMm}` : '')).join('+')}]`
            : '';
          const text = (multiModel ? `${sc.side}:` : '') + id + (sel || hovered ? supHint : '');
          drawLabelsQueue.push({ x: pt[0] + 8, y: pt[1] - 6, text, sel, hl, hovered, side: sc.side });
        }
      }
    }

    // Draw prioritized labels first (selected/hovered/highlighted), then normal labels with collision culling
    drawLabelsQueue.sort((a, b) => Number(b.sel || b.hovered || b.hl) - Number(a.sel || a.hovered || a.hl));
    ctx.font = '600 11px ui-monospace, Consolas, system-ui, sans-serif';
    for (const lbl of drawLabelsQueue) {
      const priority = lbl.sel || lbl.hovered || lbl.hl;
      if (!canDrawLabel(lbl.x, lbl.y, lbl.text, priority)) continue;
      const metrics = ctx.measureText(lbl.text);
      const pw = metrics.width + 8;
      if (priority) {
        ctx.fillStyle = theme.tooltipBg;
        ctx.strokeStyle = lbl.sel ? theme.select : lbl.hl ? theme.highlight : theme.hudBorder;
        ctx.lineWidth = 1;
        roundedRect(ctx, lbl.x - 4, lbl.y - 11, pw, 15, 4);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.lineWidth = 3;
        ctx.strokeStyle = theme.casing;
        ctx.strokeText(lbl.text, lbl.x, lbl.y);
      }
      ctx.fillStyle = lbl.sel ? theme.select : lbl.hl ? theme.highlight : (lbl.side === 'A' ? theme.nodeA : theme.nodeB);
      ctx.fillText(lbl.text, lbl.x, lbl.y);
    }

    // Layer 5: Professional HUD (Scale Bar, Stats, 3D XYZ Triad, Legend, Hover Readout)
    this.drawHud(ctx, w, h, scalePx, view, totalNodes, supportCount, anchorCount, multiModel, theme, supPalette);
    if (this.hover && !this.drag) {
      this.drawHoverTooltip(ctx, w, h, this.hover, theme, supPalette);
    }
    this.onDraw?.();
  }

  resolveComponentColor(meta, ir, multiModel, theme) {
    if (meta.color) return meta.color;
    if (multiModel) return meta.side === 'A' ? theme.pipeA : theme.pipeB;
    switch (ir.componentClass) {
      case 'ELBOW': return theme.bend;
      case 'VALVE': return theme.valve;
      case 'FLANGE': return theme.flange;
      case 'REDUCER': return theme.fitting;
      case 'RIGID': return theme.rigid;
      default: return meta.side === 'A' ? theme.pipeA : theme.pipeB;
    }
  }

  recordElbowHitSegments(meta, p1, cp, p2) {
    const steps = 6;
    let prev = [p1[0], p1[1]];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const cur = [
        mt * mt * p1[0] + 2 * mt * t * cp[0] + t * t * p2[0],
        mt * mt * p1[1] + 2 * mt * t * cp[1] + t * t * p2[1]
      ];
      this.lines.push({
        side: meta.side,
        index: meta.elementIndex,
        from: meta.from,
        to: meta.to,
        a: prev,
        b: cur,
        componentClass: 'ELBOW',
        od: meta.od,
        wall: meta.wall,
        lineName: meta.lineName
      });
      prev = cur;
    }
  }

  drawElbow(ctx, p1, cp, p2, ir, color, scalePx, sel, hl, hoverEl, dashed, theme) {
    const pipeW = this.showComponents ? clamp((ir.odMm || 60.3) * scalePx, 2.0, 28) : 1.5;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dashed) ctx.setLineDash([6, 4]);

    if (sel || hl || hoverEl) {
      ctx.strokeStyle = sel ? theme.select : hl ? theme.highlight : '#ffffff';
      ctx.lineWidth = pipeW + 5;
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.quadraticCurveTo(cp[0], cp[1], p2[0], p2[1]);
      ctx.stroke();
    }

    if (this.showComponents && pipeW >= 4.5 && !dashed) {
      ctx.strokeStyle = theme.casing;
      ctx.lineWidth = pipeW + 2;
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.quadraticCurveTo(cp[0], cp[1], p2[0], p2[1]);
      ctx.stroke();
    }

    ctx.strokeStyle = sel ? theme.select : color;
    ctx.lineWidth = pipeW;
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.quadraticCurveTo(cp[0], cp[1], p2[0], p2[1]);
    ctx.stroke();

    if (this.showComponents && pipeW >= 5.5 && !dashed) {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = Math.max(1, pipeW * 0.24);
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.quadraticCurveTo(cp[0], cp[1], p2[0], p2[1]);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawInlineComponent(ctx, p1, p2, ir, meta, view, color, scalePx, sel, hl, hoverEl, theme) {
    const cls = ir.componentClass;
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const len2d = Math.hypot(dx, dy);
    const ux = len2d > 1e-6 ? dx / len2d : 1;
    const uy = len2d > 1e-6 ? dy / len2d : 0;
    const nx = -uy;
    const ny = ux;
    const od = ir.odMm || 60.3;
    const pipeW = this.showComponents ? clamp(od * scalePx, 1.8, 28) : 1.4;
    const dir2d = projectDirTo2D(ir.dir, view);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (meta.dashed) ctx.setLineDash([6, 4]);

    if (sel || hl || hoverEl) {
      ctx.strokeStyle = sel ? theme.select : hl ? theme.highlight : '#ffffff';
      ctx.lineWidth = pipeW + 5;
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.stroke();
    }

    if (!this.showComponents || cls === 'PIPE') {
      if (this.showComponents && pipeW >= 4.5 && !meta.dashed) {
        ctx.strokeStyle = theme.casing;
        ctx.lineWidth = pipeW + 2;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();
      }
      ctx.strokeStyle = sel ? theme.select : color;
      ctx.lineWidth = pipeW;
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.stroke();
      if (this.showComponents && pipeW >= 5.5 && !meta.dashed) {
        ctx.strokeStyle = 'rgba(255,255,255,0.26)';
        ctx.lineWidth = Math.max(1, pipeW * 0.24);
        ctx.beginPath();
        ctx.moveTo(p1[0] + nx * pipeW * 0.16, p1[1] + ny * pipeW * 0.16);
        ctx.lineTo(p2[0] + nx * pipeW * 0.16, p2[1] + ny * pipeW * 0.16);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (cls === 'REDUCER') {
      const hints = ir.schematicHints || {};
      const r1 = clamp((hints.radiusStartMm || od * 0.5) * scalePx, 2.5, 16);
      const r2 = clamp((hints.radiusEndMm || od * 0.35) * scalePx, 2.0, 16);
      ctx.fillStyle = color;
      ctx.strokeStyle = sel ? theme.select : theme.casing;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p1[0] + nx * r1, p1[1] + ny * r1);
      ctx.lineTo(p2[0] + nx * r2, p2[1] + ny * r2);
      ctx.lineTo(p2[0] - nx * r2, p2[1] - ny * r2);
      ctx.lineTo(p1[0] - nx * r1, p1[1] - ny * r1);
      ctx.closePath();
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (dir2d.isForeshortened && (cls === 'VALVE' || cls === 'FLANGE')) {
      const r = clamp((ir.schematicHints?.flangeRadiusMm || od * 0.78) * scalePx, 5, 16);
      ctx.strokeStyle = sel ? theme.select : color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p1[0], p1[1], r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p1[0], p1[1], r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (cls === 'FLANGE') {
      const halfBar = clamp((ir.schematicHints?.flangeRadiusMm || od * 0.8) * scalePx, 4.5, 16);
      ctx.strokeStyle = sel ? theme.select : color;
      ctx.lineWidth = Math.max(2, pipeW * 0.7);
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.stroke();
      const pt = ir.schematicHints?.matingFace === 'EP1' ? p1 : p2;
      ctx.lineWidth = Math.max(2.4, pipeW * 0.42);
      ctx.beginPath();
      ctx.moveTo(pt[0] - nx * halfBar, pt[1] - ny * halfBar);
      ctx.lineTo(pt[0] + nx * halfBar, pt[1] + ny * halfBar);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (cls === 'VALVE') {
      const midX = (p1[0] + p2[0]) * 0.5;
      const midY = (p1[1] + p2[1]) * 0.5;
      const halfBody = clamp(od * 0.72 * scalePx, 5, 15);
      const span = Math.max(len2d * 0.68, halfBody * 1.4);
      const b1x = midX - ux * (span * 0.5);
      const b1y = midY - uy * (span * 0.5);
      const b2x = midX + ux * (span * 0.5);
      const b2y = midY + uy * (span * 0.5);

      ctx.strokeStyle = sel ? theme.select : color;
      ctx.lineWidth = Math.max(1.8, pipeW * 0.55);
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.stroke();

      // Canonical bowtie valve body
      ctx.fillStyle = color;
      ctx.strokeStyle = sel ? theme.select : theme.casing;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(b1x + nx * halfBody, b1y + ny * halfBody);
      ctx.lineTo(b1x - nx * halfBody, b1y - ny * halfBody);
      ctx.lineTo(b2x + nx * halfBody, b2y + ny * halfBody);
      ctx.lineTo(b2x - nx * halfBody, b2y - ny * halfBody);
      ctx.closePath();
      ctx.globalAlpha = 0.86;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();

      // Stem & handwheel along projected operatorDir
      const op2d = projectDirTo2D(ir.operatorDir || [0, 1, 0], view);
      const sx = op2d.isForeshortened ? nx : op2d.dx;
      const sy = op2d.isForeshortened ? ny : op2d.dy;
      const stemLen = halfBody * 1.35;
      const tipX = midX + sx * stemLen;
      const tipY = midY + sy * stemLen;
      ctx.strokeStyle = sel ? theme.select : color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      const hw = halfBody * 0.8;
      ctx.beginPath();
      ctx.moveTo(tipX - (-sy) * hw, tipY - sx * hw);
      ctx.lineTo(tipX + (-sy) * hw, tipY + sx * hw);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // RIGID or EXPJT
    ctx.strokeStyle = theme.casing;
    ctx.lineWidth = pipeW * 1.35 + 2;
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.stroke();
    ctx.strokeStyle = sel ? theme.select : color;
    ctx.lineWidth = pipeW * 1.25;
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.stroke();
    if (meta.expJt && len2d > 8) {
      const steps = 6;
      const amp = Math.max(4, pipeW * 0.9);
      ctx.strokeStyle = theme.select;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const off = i === 0 || i === steps ? 0 : (i % 2 === 1 ? amp : -amp);
        const px = p1[0] + dx * t + nx * off;
        const py = p1[1] + dy * t + ny * off;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  drawSupportIr(ctx, ir, meta, anchorPt, view, scalePx, supPalette, theme, multiModel) {
    const od = Math.max(Number(ir.odMm) || 100, 30);
    const odPx = od * scalePx;
    // Exact 1:1 IR scale at medium/close zoom; adaptive minimum readable size at far overview zoom
    const effScale = Math.min(scalePx * 18, Math.max(scalePx, 9.5 / Math.max(od, 40)));
    const localScreen = (p3d) => {
      const d = sub(p3d, ir.centerMm);
      const q = projectPointTo2D(d, view);
      return [anchorPt[0] + q.x * effScale, anchorPt[1] + q.y * effScale];
    };

    const baseColor = supPalette[ir.colorRole] || supPalette.warning;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (meta.dashed) ctx.setLineDash([4, 3]);

    // Distinct anchor ground plate emblem so ANC stands out immediately
    if (ir.family === 'ANCHOR') {
      const s = clamp(od * 0.42 * effScale, 5.5, 13);
      ctx.fillStyle = theme.casing;
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(anchorPt[0], anchorPt[1] - s);
      ctx.lineTo(anchorPt[0] + s, anchorPt[1]);
      ctx.lineTo(anchorPt[0], anchorPt[1] + s);
      ctx.lineTo(anchorPt[0] - s, anchorPt[1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    for (const p of ir.primitives || []) {
      const pColor = supPalette[p.colorRole] || baseColor;
      if (p.kind === 'arrow') {
        const dir2d = projectDirTo2D(p.dir, view);
        let tip = localScreen(p.tipMm);
        let base = localScreen(p.baseMm);

        // Post-contact 2D screen-space lane fallback (per GraphicMappingProtocol.v1 svg-adapter)
        if (p.isAxialParallel && !dir2d.isForeshortened) {
          const perpX = -dir2d.dy;
          const perpY = dir2d.dx;
          const lateralProj = Math.abs((tip[0] - anchorPt[0]) * perpX + (tip[1] - anchorPt[1]) * perpY);
          const minSep = Math.max(od * effScale * 0.35, 5);
          if (lateralProj < minSep) {
            const lane = Math.max(od * effScale * (2 / 3), 8);
            tip = [tip[0] + perpX * lane, tip[1] + perpY * lane];
            base = [base[0] + perpX * lane, base[1] + perpY * lane];
          }
        }

        if (dir2d.isForeshortened) {
          const r = clamp(Math.max((p.headRadiusMm || od * 0.16) * effScale, 4.5), 4.5, 11);
          ctx.fillStyle = theme.casing;
          ctx.strokeStyle = pColor;
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          ctx.arc(tip[0], tip[1], r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (dir2d.depth >= 0) {
            ctx.fillStyle = pColor;
            ctx.beginPath();
            ctx.arc(tip[0], tip[1], r * 0.36, 0, Math.PI * 2);
            ctx.fill();
          } else {
            const d = r * 0.52;
            ctx.beginPath();
            ctx.moveTo(tip[0] - d, tip[1] - d);
            ctx.lineTo(tip[0] + d, tip[1] + d);
            ctx.moveTo(tip[0] - d, tip[1] + d);
            ctx.lineTo(tip[0] + d, tip[1] - d);
            ctx.stroke();
          }
          continue;
        }

        const headLen = clamp((p.headLengthMm || od * 0.32) * effScale, 5.5, 14);
        const headRad = clamp((p.headRadiusMm || od * 0.14) * effScale, 3.2, 7.5);
        const stemW = clamp((p.stemRadiusMm || 4) * 2 * effScale, 1.8, 3.6);
        this.drawArrow2D(ctx, base, tip, pColor, theme.casing, stemW, headLen, headRad);
      } else if (p.kind === 'coil') {
        const c = localScreen(p.centerMm);
        const axisProj = projectDirTo2D(p.axisDir, view);
        const crossProj = projectDirTo2D(p.crossDir || [1, 0, 0], view);
        const axX = axisProj.isForeshortened ? 0 : axisProj.dx;
        const axY = axisProj.isForeshortened ? -1 : axisProj.dy;
        let crX = crossProj.isForeshortened ? 1 : crossProj.dx;
        let crY = crossProj.isForeshortened ? 0 : crossProj.dy;
        if (Math.abs(axX * crX + axY * crY) > 0.9) {
          crX = -axY;
          crY = axX;
        }
        const len = Math.max((p.lengthMm || 80) * effScale, 14);
        const rad = Math.max((p.coilRadiusMm || 24) * effScale, 4.5);
        const turns = Math.max(3, p.coilCount || 5);

        if (p.bracketStartMm && p.bracketEndMm) {
          const bs = localScreen(p.bracketStartMm);
          const be = localScreen(p.bracketEndMm);
          ctx.strokeStyle = theme.casing;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(bs[0], bs[1]);
          ctx.lineTo(be[0], be[1]);
          ctx.stroke();
          ctx.strokeStyle = pColor;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        // Support trapeze bar at outer end of spring hanger/can
        const endX = c[0] + axX * (len * 0.54);
        const endY = c[1] + axY * (len * 0.54);
        ctx.strokeStyle = pColor;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(endX - crX * rad * 1.15, endY - crY * rad * 1.15);
        ctx.lineTo(endX + crX * rad * 1.15, endY + crY * rad * 1.15);
        ctx.stroke();

        ctx.strokeStyle = pColor;
        ctx.lineWidth = clamp((p.wireRadiusMm || 4) * effScale, 1.8, 3.2);
        ctx.beginPath();
        for (let i = 0; i <= turns * 2; i++) {
          const t = i / (turns * 2) - 0.5;
          const amp = i === 0 || i === turns * 2 ? 0 : (i % 2 === 1 ? 1 : -1) * rad;
          const x = c[0] + axX * len * t + crX * amp;
          const y = c[1] + axY * len * t + crY * amp;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (p.kind === 'rotational_cue') {
        const r = clamp((p.radiusMm || od * 0.72) * effScale, 7, 16);
        ctx.strokeStyle = pColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(anchorPt[0], anchorPt[1], r, 0.25 * Math.PI, 1.75 * Math.PI);
        ctx.stroke();
      } else if (p.kind === 'axis_cue') {
        const a = localScreen(p.startMm);
        const bPt = localScreen(p.endMm);
        ctx.save();
        ctx.strokeStyle = pColor;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(bPt[0], bPt[1]);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'warning_badge') {
        const c = localScreen(p.centerMm);
        const r = clamp((p.sizeMm || 40) * 0.35 * effScale, 6, 13);
        ctx.fillStyle = pColor;
        ctx.strokeStyle = theme.casing;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(c[0], c[1] - r);
        ctx.lineTo(c[0] - r * 0.88, c[1] + r * 0.72);
        ctx.lineTo(c[0] + r * 0.88, c[1] + r * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(r * 0.95)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', c[0], c[1] + r * 0.12);
      }
    }

    // Subtle inline support mnemonic / gap tag when zoomed in
    if (odPx >= 12 || (multiModel && odPx >= 7)) {
      const lbl = (multiModel ? `${meta.side}:` : '') + meta.mnemonic + (meta.gapMm > 0 ? ` g${meta.gapMm}` : '');
      ctx.font = '600 10px ui-monospace, Consolas, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 3;
      ctx.strokeStyle = theme.casing;
      ctx.strokeText(lbl, anchorPt[0] + 10, anchorPt[1] + 13);
      ctx.fillStyle = baseColor;
      ctx.fillText(lbl, anchorPt[0] + 10, anchorPt[1] + 13);
    }

    ctx.restore();
  }

  drawArrow2D(ctx, base, tip, color, casing, stemW, headLen, headRad) {
    const dx = tip[0] - base[0];
    const dy = tip[1] - base[1];
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const ux = dx / len;
    const uy = dy / len;
    const hl = Math.min(headLen, len * 0.52);
    const sx = tip[0] - ux * hl;
    const sy = tip[1] - uy * hl;
    const px = -uy * headRad;
    const py = ux * headRad;

    // Casing outline for readability over pipe fills
    ctx.strokeStyle = casing;
    ctx.lineWidth = stemW + 2;
    ctx.beginPath();
    ctx.moveTo(base[0], base[1]);
    ctx.lineTo(sx, sy);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = stemW;
    ctx.beginPath();
    ctx.moveTo(base[0], base[1]);
    ctx.lineTo(sx, sy);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.strokeStyle = casing;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(tip[0], tip[1]);
    ctx.lineTo(sx + px, sy + py);
    ctx.lineTo(sx - px, sy - py);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  drawGrid(ctx, w, h, scalePx, midX, midY, view, worldMin, worldMax, toScreen, theme) {
    const stepMm = niceMetricStep(95 / Math.max(scalePx, 1e-9));
    ctx.save();
    if (!this.camera && this.projection !== 'ISO') {
      // Exact orthographic coordinate grid
      const worldLeft = midX - (w / 2 + this.pan[0]) / scalePx;
      const worldRight = midX + (w / 2 - this.pan[0]) / scalePx;
      const worldTop = midY - (h / 2 + this.pan[1]) / scalePx;
      const worldBottom = midY + (h / 2 - this.pan[1]) / scalePx;
      const startX = Math.floor(worldLeft / stepMm) * stepMm;
      const startY = Math.floor(worldTop / stepMm) * stepMm;

      let count = 0;
      for (let gx = startX; gx <= worldRight && count < 120; gx += stepMm, count++) {
        const sx = (gx - midX) * scalePx + w / 2 + this.pan[0];
        ctx.strokeStyle = Math.abs(Math.round(gx / stepMm)) % 5 === 0 ? theme.gridMajor : theme.gridMinor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
        ctx.stroke();
      }
      count = 0;
      for (let gy = startY; gy <= worldBottom && count < 120; gy += stepMm, count++) {
        const sy = (gy - midY) * scalePx + h / 2 + this.pan[1];
        ctx.strokeStyle = Math.abs(Math.round(gy / stepMm)) % 5 === 0 ? theme.gridMajor : theme.gridMinor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
        ctx.stroke();
      }
    } else {
      // Subtle bounded 3D ground reference grid under the piping envelope
      const zUp = Math.abs(this.getWorldUp()[2]) > 0.9;
      const uIdx = 0;
      const vIdx = zUp ? 1 : 2;
      const upIdx = zUp ? 2 : 1;
      const floorLevel = worldMin[upIdx] - Math.max(250, (worldMax[upIdx] - worldMin[upIdx]) * 0.04);
      const uSpan = Math.max(stepMm * 2, worldMax[uIdx] - worldMin[uIdx]);
      const vSpan = Math.max(stepMm * 2, worldMax[vIdx] - worldMin[vIdx]);
      const gridStep = niceMetricStep(Math.max(uSpan, vSpan) / 8);
      const uLo = Math.floor((worldMin[uIdx] - gridStep) / gridStep) * gridStep;
      const uHi = Math.ceil((worldMax[uIdx] + gridStep) / gridStep) * gridStep;
      const vLo = Math.floor((worldMin[vIdx] - gridStep) / gridStep) * gridStep;
      const vHi = Math.ceil((worldMax[vIdx] + gridStep) / gridStep) * gridStep;
      const makePt = (u, v) => zUp ? [u, v, floorLevel] : [u, floorLevel, v];

      ctx.strokeStyle = theme.gridFloor;
      ctx.lineWidth = 1;
      let lines = 0;
      for (let u = uLo; u <= uHi + 1e-3 && lines < 30; u += gridStep, lines++) {
        const a = toScreen(makePt(u, vLo));
        const bPt = toScreen(makePt(u, vHi));
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(bPt[0], bPt[1]);
        ctx.stroke();
      }
      lines = 0;
      for (let v = vLo; v <= vHi + 1e-3 && lines < 30; v += gridStep, lines++) {
        const a = toScreen(makePt(uLo, v));
        const bPt = toScreen(makePt(uHi, v));
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(bPt[0], bPt[1]);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawHud(ctx, w, h, scalePx, view, totalNodes, supportCount, anchorCount, multiModel, theme, supPalette) {
    ctx.save();
    // Bottom-left metric scale bar + view info badge
    const targetPx = 88;
    const stepMm = niceMetricStep(targetPx / Math.max(scalePx, 1e-9));
    const barPx = clamp(stepMm * scalePx, 36, 150);
    const viewName = this.camera ? '3D Orbit' : (this.projection === 'ISO' ? 'ISO 3D' : this.projection + ((Math.abs(this.getWorldUp()[2]) > 0.9 ? this.projection === 'XY' : this.projection === 'XZ') ? ' Plan' : ' Elev'));
    const statsText = `${viewName} · Metric  |  ${totalNodes} nodes · ${supportCount} supports · ${anchorCount} anchors`;

    ctx.font = '600 11px system-ui, Segoe UI, sans-serif';
    const textW = ctx.measureText(statsText).width;
    const barLabel = formatLengthLabel(stepMm);
    const labelW = ctx.measureText(barLabel).width;
    const boxW = Math.max(textW + 20, barPx + labelW + 32);
    const boxH = 42;
    const bx = 12;
    const by = h - boxH - 10;

    ctx.fillStyle = theme.hudBg;
    ctx.strokeStyle = theme.hudBorder;
    ctx.lineWidth = 1;
    roundedRect(ctx, bx, by, boxW, boxH, 7);
    ctx.fill();
    ctx.stroke();

    // Scale bracket
    const sy = by + 13;
    const sx = bx + 10;
    ctx.strokeStyle = theme.hudText;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 4);
    ctx.lineTo(sx, sy + 1);
    ctx.lineTo(sx + barPx, sy + 1);
    ctx.lineTo(sx + barPx, sy - 4);
    ctx.stroke();
    ctx.fillStyle = theme.hudText;
    ctx.fillText(barLabel, sx + barPx + 7, sy + 3);

    ctx.fillStyle = theme.hudMuted;
    ctx.font = '500 10.5px system-ui, Segoe UI, sans-serif';
    ctx.fillText(statsText, sx, by + 33);

    // Bottom-right 3D XYZ Orientation Triad
    const triCx = w - 42;
    const triCy = h - 42;
    const triR = 28;
    ctx.fillStyle = theme.hudBg;
    ctx.strokeStyle = theme.hudBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(triCx, triCy, triR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const axes = [
      { label: 'X', vec: [1, 0, 0], color: '#f87171' },
      { label: 'Y', vec: [0, 1, 0], color: '#4ade80' },
      { label: 'Z', vec: [0, 0, 1], color: '#60a5fa' }
    ].map((a) => ({
      ...a,
      px: dot(a.vec, view.right),
      py: -dot(a.vec, view.up),
      pz: dot(a.vec, view.forward)
    })).sort((a, b) => a.pz - b.pz);

    const arm = 19;
    ctx.font = '700 9.5px ui-monospace, Consolas, sans-serif';
    for (const a of axes) {
      const tx = triCx + a.px * arm;
      const ty = triCy + a.py * arm;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(triCx, triCy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = a.color;
      ctx.fillText(a.label, triCx + a.px * (arm + 7) - 3, triCy + a.py * (arm + 7) + 3);
    }

    // Top-right Compact Legend
    if (this.showLegend && w >= 420) {
      const entries = multiModel
        ? [
            { label: this.scenes[0]?.dashed ? 'Before (A)' : 'Model A', color: this.scenes[0]?.color || theme.pipeA },
            { label: this.scenes[1]?.dashed ? 'After (B)' : 'Model B', color: this.scenes[1]?.color || theme.pipeB },
            { label: 'REST', color: supPalette.rest },
            { label: 'GUIDE', color: supPalette.guide },
            { label: 'STOP', color: supPalette.axial },
            { label: 'SPRING', color: supPalette.spring }
          ]
        : [
            { label: 'Pipe', color: this.scenes[0]?.color || (this.scenes[0]?.side === 'B' ? theme.pipeB : theme.pipeA) },
            { label: 'Bend', color: theme.bend },
            { label: 'Valve', color: theme.valve },
            { label: 'Flange', color: theme.flange },
            { label: 'REST', color: supPalette.rest },
            { label: 'HOLD', color: supPalette.holddown },
            { label: 'GUIDE', color: supPalette.guide },
            { label: 'LIM/ANC', color: supPalette.axial },
            { label: 'Spring', color: supPalette.spring }
          ];
      ctx.font = '600 10px system-ui, Segoe UI, sans-serif';
      const itemGap = 8;
      let totalW = 14;
      const widths = entries.map((e) => {
        const iw = 10 + ctx.measureText(e.label).width;
        totalW += iw + itemGap;
        return iw;
      });
      totalW -= itemGap;
      if (totalW < w - 24) {
        const lx = w - totalW - 10;
        const ly = 10;
        ctx.fillStyle = theme.hudBg;
        ctx.strokeStyle = theme.hudBorder;
        ctx.lineWidth = 1;
        roundedRect(ctx, lx, ly, totalW, 24, 6);
        ctx.fill();
        ctx.stroke();

        let cx = lx + 9;
        for (let i = 0; i < entries.length; i++) {
          ctx.fillStyle = entries[i].color;
          ctx.beginPath();
          ctx.arc(cx + 3, ly + 12, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = theme.hudText;
          ctx.fillText(entries[i].label, cx + 9, ly + 15.5);
          cx += widths[i] + itemGap;
        }
      }
    }
    ctx.restore();
  }

  drawHoverTooltip(ctx, w, h, hover, theme, supPalette) {
    const lines = [];
    let accent = theme.pipeA;

    if (hover.kind === 'node') {
      const p = hover.target;
      lines.push(`Node ${p.side}:${p.node}${p.nodeData?.nodeName ? ` (${p.nodeData.nodeName})` : ''}`);
      lines.push(`XYZ: ${p.xyz.map((v) => v.toFixed(1)).join(', ')} mm`);
      if (p.nodeData?.od) lines.push(`OD ${p.nodeData.od} × WT ${p.nodeData.wall ?? '—'} mm`);
      for (const s of p.supports.slice(0, 3)) {
        const m = s.meta;
        accent = supPalette[s.ir.colorRole] || accent;
        lines.push(`${m.mnemonic} (${s.ir.family})${m.gapMm > 0 ? ` · Gap ${m.gapMm}mm` : ''}${m.friction ? ` · μ=${m.friction}` : ''}${m.tag ? ` · ${m.tag}` : ''}`);
      }
    } else if (hover.kind === 'support') {
      const s = hover.target;
      const m = s.meta;
      accent = theme.select;
      lines.push(`Support ${m.side}:${m.nodeId} · ${m.mnemonic}`);
      lines.push(`Family: ${m.family}${m.gapMm > 0 ? ` · Gap ${m.gapMm} mm` : m.gapMm===0?' · Gap 0':' · Gap not assessed'}`);
      if (m.friction) lines.push(`Friction μ = ${m.friction}`);
      if (m.tag) lines.push(`Tag: ${m.tag}`);
    } else if (hover.kind === 'element') {
      const l = hover.target;
      lines.push(`Element ${l.side}#${l.index} · ${l.from} → ${l.to} (${l.componentClass})`);
      lines.push(`OD ${l.od ?? '—'} mm · WT ${l.wall ?? '—'} mm`);
      if (l.lineName) lines.push(`Line: ${l.lineName}`);
    }
    if (!lines.length) return;

    ctx.save();
    let maxW = 0;
    for (let i = 0; i < lines.length; i++) {
      ctx.font = i === 0 ? '700 11px system-ui, Segoe UI, sans-serif' : '500 10.5px ui-monospace, Consolas, sans-serif';
      maxW = Math.max(maxW, ctx.measureText(lines[i]).width);
    }
    const padX = 12;
    const padY = 8;
    const lineH = 15;
    const boxW = Math.min(w - 20, Math.ceil(maxW) + padX * 2);
    const boxH = lines.length * lineH + padY * 2 - 2;
    const tx = clamp(hover.x + 16, 10, w - boxW - 10);
    const ty = clamp(hover.y - boxH - 12, 10, h - boxH - 10);

    ctx.fillStyle = theme.tooltipBg;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.25;
    roundedRect(ctx, tx, ty, boxW, boxH, 7);
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < lines.length; i++) {
      ctx.fillStyle = i === 0 ? theme.hudText : theme.hudMuted;
      ctx.font = i === 0 ? '700 11px system-ui, Segoe UI, sans-serif' : '500 10.5px ui-monospace, Consolas, sans-serif';
      ctx.fillText(lines[i], tx + padX, ty + padY + 10 + i * lineH);
    }
    ctx.restore();
  }

  drawEmptyState(ctx, w, h, theme) {
    ctx.save();
    ctx.fillStyle = theme.hudMuted;
    ctx.font = '600 13px system-ui, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Import and validate a CII model to render piping geometry & supports', w / 2, h / 2 - 6);
    ctx.font = '400 11.5px system-ui, Segoe UI, sans-serif';
    ctx.fillText('Supports ISO 3D, XY/XZ/YZ orthographic views, 3D orbit, and GraphicMappingProtocol.v1 symbols', w / 2, h / 2 + 16);
    ctx.restore();
  }
}
