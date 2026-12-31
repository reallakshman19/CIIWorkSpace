import {finiteDecimal,losslessDecimalNumber} from '../../../numeric-admission.mjs';
// Pure JS geometry helpers for the "Pipeline 3D Model" utility.
// No DOM dependency — parses the 3 pasted tables and produces a combined
// Coordinate-tab-shaped point list (horizontal chainage + X/Y/Z + node name).

const NUMBER_RE = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/g;
export function isFiniteDecimal(token) {
  return finiteDecimal(token)&&losslessDecimalNumber(token);
}
// Explicit tables are positional, never a bag of numbers. A numeric ID is a label.
function explicitRows(text, table) {
  const lines=String(text??'').split(/\r?\n/);const rows=[];let mode=null,first=true;
  const headers={1:/^point[ |,\t]+x[ |,\t]+y[ |,\t]+z(?:[ |,\t]+originglobalx[ |,\t]+originglobaly[ |,\t]+originglobalz(?:[ |,\t]+angledeg)?)?$/i,2:/^horizontal(?: \(m\))?[ |,\t]+(?:grade )?elevation(?: \(m\))?$/i,3:/^marker(?: \/ node name)?[ |,\t]+segment length(?: \(m\))?[ |,\t]+horizontal distance(?: \(m\))?$/i};
  for(const [i,rawLine] of lines.entries()){
    const line=rawLine.trim();if(!line||/^[-|:\s]+$/.test(line))continue;
    if(first&&headers[table].test(line)){first=false;continue;}first=false;
    const kind=rawLine.includes('\t')?'tsv':line.includes('|')?'pipe':line.includes(',')?'comma':'space';
    if(mode&&mode!==kind)throw Error(`Table ${table} malformed explicit mixed source formats at row ${i+1}`);mode=kind;
    let c=kind==='space'?line.split(/ +/):rawLine.split(kind==='tsv'?'\t':kind==='pipe'?'|':',').map(v=>v.trim());
    // Only unlabelled XYZ triples have unambiguous implicit labels. For other
    // point/marker rows the first column is a literal ID, even if numeric.
    if(table===1&&kind==='space'&&c.length===3&&c.every(isFiniteDecimal))c=[`Point ${rows.length+1}`,...c];
    const valid=table===1?[4,7,8].includes(c.length)&&!!c[0]&&c.slice(1).every(isFiniteDecimal):table===2?c.length===2&&c.every(isFiniteDecimal):c.length===3&&!!c[0]&&c.slice(1).every(isFiniteDecimal);
    if(!valid)throw Error(`Table ${table} malformed explicit ${kind.toUpperCase()} row ${i+1}: ${rawLine.slice(0,100)}`);
    rows.push({c,lineIndex:i,rawLine});
  }
  return rows;
}

function splitLines(text) {
  return String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function extractNumbers(line) {
  const matches = String(line || '').match(NUMBER_RE);
  return matches ? matches.map(Number) : [];
}

function round(value, places = 3) {
  const factor = 10 ** places;
  return Math.round((Number(value) || 0) * factor) / factor;
}

function isSeparatorLine(line) {
  return /^[-|:\s]+$/.test(line);
}

// Splits a row into cells (tab > pipe > comma/whitespace, whichever the line
// actually uses), so a label like "IP3-IP Start" is classified as ONE
// non-numeric token instead of having its embedded digit ("3") matched by a
// bare numeric regex scan across the whole line.
function tokenizeRow(line) {
  let parts;
  if (line.includes('\t')) parts = line.split('\t');
  else if (line.includes('|')) parts = line.split('|');
  else parts = line.split(/,|\s+/);
  return parts.map((part) => part.trim()).filter((part) => part.length);
}

function isNumericToken(token) {
  return isFiniteDecimal(token);
}

// Rotates (x, y) by angleDeg (in the XY plane) then translates by the anchor.
// Z is not rotated — only translated by anchorZ.
function rotateAndTranslate(x, y, z, anchorX, anchorY, anchorZ, angleDeg) {
  const rad = ((Number(angleDeg) || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    globalX: anchorX + (x * cos - y * sin),
    globalY: anchorY + (x * sin + y * cos),
    globalZ: anchorZ + z,
  };
}

// The Origin Global Coordinate is ONE anchor for the whole geometry (the
// real-world position of the very first point's local (0,0,0)) — not a
// separate value per sheet. When the route crosses into a re-oriented sheet
// (its Angle differs from the row before), that sheet's local frame is
// anchored not at a fresh user-supplied origin but at wherever the PREVIOUS
// row's chain physically landed — that's what "continuity at the match
// line" means. So we walk the rows in order, carrying a running anchor
// forward, and only re-anchor (to the previous row's computed Global
// position) when Angle changes.
function chainGlobalPositions(points) {
  if (!points.length) return points;
  let anchorX = points[0].originX;
  let anchorY = points[0].originY;
  let anchorZ = points[0].originZ;
  let angle = points[0].angleDeg;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (i > 0 && p.originalAngleDeg !== points[i - 1].originalAngleDeg) {
      const prev = points[i - 1];
      const oldAngle = p.originalAngleDeg;
      let newAngle = p.angleDeg;

      // Force collinearity across sheets: compute the required global angle for the new sheet
      // so that its first segment aligns with the previous sheet's last segment.
      if (i >= 2 && i < points.length - 1) {
        const prevA = points[i - 2];
        const prevB = points[i - 1];
        const prevBearing = bearingDeg({ x: prevA.globalX, y: prevA.globalY }, { x: prevB.globalX, y: prevB.globalY });

        const nextA = p;
        const nextB = points[i + 1];
        const nextBearingLocal = bearingDeg(nextA, nextB);

        newAngle = normalizeAngleDeg(prevBearing - nextBearingLocal);
      }

      angle = newAngle;
      const rad = (angle * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      // Match point anchoring: The local point (p.x, p.y) must land exactly on prev.global.
      anchorX = prev.globalX - (p.x * cos - p.y * sin);
      anchorY = prev.globalY - (p.x * sin + p.y * cos);
      anchorZ = prev.globalZ - p.z;

      // Apply the corrected angle to all remaining points in this sheet
      // to avoid triggering this boundary block again.
      for (let k = i; k < points.length; k++) {
        if (points[k].angleDeg === oldAngle) {
          points[k].angleDeg = newAngle;
        } else {
          break;
        }
      }
    }
    const { globalX, globalY, globalZ } = rotateAndTranslate(p.x, p.y, p.z, anchorX, anchorY, anchorZ, angle);
    p.globalX = globalX;
    p.globalY = globalY;
    p.globalZ = globalZ;
  }
  return points;
}

const AT_POINT_RE = /^\s*at\s*point\s*X\s*=\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*Y\s*=\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*Z\s*=\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*$/i;
const cadDecimal='([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?)';
function cadScalar(line,descriptor){
 const m=String(line).trim().match(new RegExp('^'+descriptor+'\\s+'+cadDecimal+'$','i'));
 if(!m||!isFiniteDecimal(m[1]))throw Error('Malformed AutoCAD metadata: '+line);
 return Number(m[1]);
}
const benignCadLine=line=>/^(?:press enter to continue:|open|closed|lwpolyline(?:\s+layer:\s*"[^"]+")?|space:\s*model space|handle\s*=\s*[0-9a-f]+)$/i.test(line.trim());

// Alternative Table 1 input: CAD/GIS-style dump with metadata lines
// ("Constant width", "area", "length") followed by "at point X= Y= Z=" rows,
// e.g.:
//   Constant width     0.300
//             length   511.100
//           at point  X=  661.549  Y= -160.249  Z=    0.000
// No label, Origin, or Angle columns are available in this format, so points
// get auto-generated labels and default to Origin (0,0,0) / Angle 0 — same
// as a legacy 3-number frozen-format row.
function isAltPointFormatText(text) {
  return /at\s*point\s*X\s*=/i.test(text);
}

// Parse one complete route source transaction. Blank padding before the first
// vertex does not detach headers. A new sheet requires a new preamble across
// a blank separator (or a separate anonymous point block). Multiple sheets
// remain a geometry review, not authority to fabricate joined native pipe.
function parseCadRouteSheets(text) {
  const blocks=[];
  let block={rawPoints:[],fields:{}},gap=false;
  const deny=(i,reason)=>{throw Error('Malformed AutoCAD Table 1 row '+(i+1)+': '+reason);};
  const begin=()=>({rawPoints:[],fields:{}});
  const finish=()=>{
    if(!block.rawPoints.length)throw Error('Malformed AutoCAD Table 1: metadata without route vertices');
    if(block.rawPoints.length<2)throw Error('Malformed AutoCAD Table 1: every sheet/entity requires at least two vertices');
    let measured=0;
    const points=block.rawPoints;
    for(let i=1;i<points.length;i++){
      const d=Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y);
      if(!Number.isFinite(d)||d<=0)throw Error('Malformed AutoCAD Table 1: zero or nonfinite horizontal route segment');
      measured+=d;
    }
    if(!Number.isFinite(measured)||!Number.isFinite(round(measured)))throw Error('Malformed AutoCAD Table 1: nonrepresentable route length');
    const f=block.fields,declared=f.length?.value??null;
    // A reporting-resolution check, not a geometric or engineering fit
    // tolerance. Half the declared decimal unit plus tiny arithmetic guard,
    // capped at the existing 1 mm station resolution. Mismatches remain
    // visible in the original reviewed geometry but cannot authorize export.
    const tolerance=f.length?Math.min(0.001,0.5*f.length.resolution+1e-9):null;
    const discrepancy=declared===null?null:declared-measured;
    const issues=[];
    if(declared!==null&&Math.abs(discrepancy)>tolerance)issues.push({code:'PORT_ROUTE_LENGTH_REVIEW_HOLD',message:'Declared Table 1 sheet length '+declared+' m disagrees with measured horizontal length '+measured+' m (source reporting guard '+tolerance+' m).'});
    if(points.some(p=>p.z!==points[0].z))issues.push({code:'PORT_ROUTE_PLANE_REVIEW_HOLD',message:'Table 1 CAD route has varying source Z; planar horizontal route remains review only.'});
    blocks.push({rawPoints:points,meta:{constantWidth:f.constantWidth?.value??null,area:f.area?.value??null,length:declared,measuredHorizontalLength:measured,lengthDiscrepancy:discrepancy,lengthReportingGuard:tolerance,sourceFields:f,sourceStartRow:block.start,sourceEndRow:points.at(-1).lineIndex,issues}});
    block=begin();
  };
  const resolution=token=>{
    const [mantissa,exponent='0']=token.toLowerCase().split('e');
    return 10**(Number(exponent)-(mantissa.split('.')[1]?.length??0));
  };
  for(const [i,rawLine] of String(text||'').split(/\r?\n/).entries()){
    const clean=rawLine.trim();
    if(!clean){gap=true;continue;}
    if(/^press enter to continue:$/i.test(clean))continue;
    if(/^closed$/i.test(clean))deny(i,'closed route unsupported; no open-path substitution');
    const point=rawLine.match(AT_POINT_RE);
    const scalar=[['constantWidth','constant\\s*width'],['area','area'],['length','length']].find(([,pattern])=>new RegExp('^'+pattern+'\\b','i').test(clean));
    const header=/^lwpolyline(?:\s+layer:\s*"[^"]+")?$/i.test(clean)?'entity':/^open$/i.test(clean)?'status':/^space:\s*model space$/i.test(clean)?'space':/^handle\s*=\s*[0-9a-f]+$/i.test(clean)?'handle':null;
    const preamble=scalar||header;
    // Explicit entity/status/metadata after vertices is not padding. With a
    // blank separator it starts a genuinely separate reviewed sheet.
    if(preamble&&block.rawPoints.length){
      if(!gap)deny(i,'misplaced route metadata or ambiguous entity boundary');
      finish();
    }else if(point&&gap&&block.rawPoints.length&&!Object.keys(block.fields).length){
      // Preserve the historical anonymous multi-sheet convention but never
      // infer a native connection across such an ambiguous boundary.
      finish();
    }
    gap=false;
    if(block.start===undefined)block.start=i;
    if(point){
      if(!point.slice(1).every(isFiniteDecimal))deny(i,'nonfinite or inexact coordinate token');
      const [,x,y,z]=point;
      block.rawPoints.push({x:Number(x),y:Number(y),z:Number(z),lineIndex:i,rawLine});
      continue;
    }
    const remember=(key,value,extra={})=>{
      if(Object.hasOwn(block.fields,key))deny(i,'duplicate '+key+' declaration');
      block.fields[key]={value,lineIndex:i,rawLine,...extra};
    };
    if(scalar){
      const [key,pattern]=scalar,value=cadScalar(clean,pattern);
      if(key==='length'&&value<=0)deny(i,'nonpositive route length');
      const token=clean.split(/\s+/).at(-1);
      remember(key,value,{token,resolution:resolution(token)});continue;
    }
    if(header){
      if(header==='entity'&&Object.keys(block.fields).length)deny(i,'entity header after other route metadata');
      remember(header,header==='status'?'OPEN':clean);continue;
    }
    deny(i,'malformed coordinate or unsupported/mixed source: '+rawLine);
  }
  if(block.rawPoints.length||Object.keys(block.fields).length)finish();
  if(blocks.length>1)for(const b of blocks)b.meta.issues.push({code:'PORT_ROUTE_SHEET_REVIEW_HOLD',message:'Multiple CAD sheets/entities require explicit reviewed match-line authority; auto-aligned geometry is preview only.'});
  return blocks;
}

function bearingDeg(a, b) {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

function normalizeAngleDeg(angle) {
  return ((angle % 360) + 360) % 360;
}

// Picks the reference segment for bearing-matching across a sheet boundary.
// Removes the previous assumption of skipping the first segment.
// The user explicitly verified that the element crossing the match line 
// should be colinear with the next element, so we use the boundary segment itself.
function pickReferenceSegment(pts, fromStart) {
  const segments = [];
  const count = Math.min(3, pts.length - 1);
  for (let i = 0; i < count; i += 1) {
    const [a, b] = fromStart ? [pts[i], pts[i + 1]] : [pts[pts.length - 2 - i], pts[pts.length - 1 - i]];
    segments.push({ length: Math.hypot(b.x - a.x, b.y - a.y), bearing: bearingDeg(a, b) });
  }
  return segments[0] || { length: 0, bearing: 0 };
}

// Compute the rotation angle (degrees) that makes the first segment of
// `raw` (in its local frame) collinear with the last segment of `prevPts`
// (already in the global frame). Returns 0 when either side has fewer than
// 2 points (degenerate — no segment to match against).
function deriveCollinearAngle(prevPts, raw) {
  if (prevPts.length < 2 || raw.length < 2) return 0;
  const pA = prevPts[prevPts.length - 2];
  const pB = prevPts[prevPts.length - 1];
  const globalBearing = bearingDeg({ x: pA.globalX, y: pA.globalY }, { x: pB.globalX, y: pB.globalY });
  const localBearing = bearingDeg(raw[0], raw[1]);
  return normalizeAngleDeg(globalBearing - localBearing);
}

// Chains multiple alt-format blocks (sheets) together: sheet 1 is placed as-is
// (Origin (0,0,0), Angle 0). Every later sheet's Angle is derived by matching
// the bearing of its first segment (local frame) to the bearing of the
// previous sheet's last segment (global frame) so the pipeline is collinear
// across the sheet boundary. The anchor is then solved so the sheet's first
// point lands exactly on the previous sheet's last global point.
function buildMultiSheetTable1(blocks) {
  const points = [];
  blocks.forEach((block, sheetIndex) => {
    const raw = block.rawPoints;
    let angle = 0;
    let anchorX = 0;
    let anchorY = 0;
    let anchorZ = 0;
    if (sheetIndex > 0 && raw.length) {
      const prevSheetPoints = points.filter((p) => p.sheetIndex === sheetIndex - 1);
      const prevLast = prevSheetPoints[prevSheetPoints.length - 1];
      angle = deriveCollinearAngle(prevSheetPoints, raw);
      if (prevLast && raw[0]) {
        const rotatedFirst = rotateAndTranslate(raw[0].x, raw[0].y, raw[0].z, 0, 0, 0, angle);
        anchorX = prevLast.globalX - rotatedFirst.globalX;
        anchorY = prevLast.globalY - rotatedFirst.globalY;
        anchorZ = prevLast.globalZ - rotatedFirst.globalZ;
      }
    }
    raw.forEach((p, j) => {
      const { globalX, globalY, globalZ } = rotateAndTranslate(p.x, p.y, p.z, anchorX, anchorY, anchorZ, angle);
      points.push({
        label: `Sheet ${sheetIndex + 1} Pt ${j + 1}`,
        x: p.x,
        y: p.y,
        z: p.z,
        originX: round(anchorX),
        originY: round(anchorY),
        originZ: round(anchorZ),
        angleDeg: round(angle, 4), originalAngleDeg: round(angle, 4),
        globalX,
        globalY,
        globalZ,
        sheetIndex,
        sheetMeta: block.meta,
        lineIndex: p.lineIndex,
        rawLine: p.rawLine,
      });
    });
  });
  return points;
}

// Groups a chained point list into "sheets" — consecutive runs sharing the
// same Angle. Works uniformly whether the points came from the frozen
// Point/X/Y/Z table (which carries its own explicit Angle per row) or from
// multi-block alt-format input (whose Angle was auto-derived per block) —
// either way, a sheet is just a maximal run of constant Angle.
export function groupPointsIntoSheets(points) {
  const sheets = [];
  points.forEach((p, i) => {
    const isNewSheet = i === 0 || (p.sheetIndex !== undefined && p.sheetIndex !== points[i - 1].sheetIndex) || (p.sheetIndex === undefined && p.originalAngleDeg !== points[i - 1].originalAngleDeg);
    if (isNewSheet) {
      sheets.push({ sheetIndex: sheets.length, angleDeg: p.originalAngleDeg, startIndex: i, endIndex: i, meta: p.sheetMeta || null });
    } else {
      sheets[sheets.length - 1].endIndex = i;
    }
  });
  return sheets;
}

// --- Table 1: Point / X / Y / Z key vertices, with the geometry's single
// Origin Global Coordinate (X, Y, Z) carried on every row for convenience,
// plus a per-row in-plane rotation Angle — used when the pipeline route
// crosses sheets whose local axes are reoriented at a shared match-line
// point. Rows may be:
//   Point  X  Y  Z                                            (3 numbers)
//   Point  X  Y  Z  OriginX  OriginY  OriginZ                  (6 numbers)
//   Point  X  Y  Z  OriginX  OriginY  OriginZ  AngleDeg         (7 numbers)
// Legacy 3-number rows default to Origin (0,0,0) and Angle 0, so GlobalX/Y/Z
// equal the local X/Y/Z unchanged. Only the FIRST row's Origin is actually
// used as the seed anchor; every later sheet is anchored by continuity (see
// chainGlobalPositions) rather than by re-reading the Origin column again.
export function parseTable1(text) {
  if (isAltPointFormatText(text)) {
    const blocks=parseCadRouteSheets(text);
    if(blocks.length>1)return buildMultiSheetTable1(blocks);
    const block=blocks[0];
    return chainGlobalPositions((block?.rawPoints||[]).map((p,i)=>({
      ...p,label:`Point ${i+1}`,originX:0,originY:0,originZ:0,
      angleDeg:0,originalAngleDeg:0,sheetIndex:0,sheetMeta:block.meta
    })));
  }
  return chainGlobalPositions(explicitRows(text,1).map(({c,lineIndex,rawLine})=>{
    const [x,y,z,originX=0,originY=0,originZ=0,angleDeg=0]=c.slice(1).map(Number);
    return {label:c[0],x,y,z,originX,originY,originZ,angleDeg,originalAngleDeg:angleDeg,lineIndex,rawLine};
  }));
}

export function table1ToTabText(points) {
  const header = ['Point', 'X', 'Y', 'Z', 'OriginGlobalX', 'OriginGlobalY', 'OriginGlobalZ', 'AngleDeg', 'GlobalX', 'GlobalY', 'GlobalZ'].join('\t');
  const lines = points.map((p) =>
    [p.label, p.x, p.y, p.z, p.originX, p.originY, p.originZ, p.angleDeg, round(p.globalX), round(p.globalY), round(p.globalZ)].join('\t'),
  );
  return [header, ...lines].join('\n');
}



// Table 2 CAD grade chainage is measured in its XY plane. For curved
// segments require explicit, mutually consistent bulge, radius and sweep.
// The guard below is numerical consistency only, not an engineering tolerance.
// Center is optional, but when present it must agree with both endpoints,
// absolute polar angles and the signed sweep. Never discard any arc field.
function cadSegmentLength(a,b,arc) {
  const deny=reason=>{throw Error('Malformed AutoCAD arc: '+reason);};
  const chord=Math.hypot(b.x-a.x,b.y-a.y);
  if(!Number.isFinite(chord)||chord<=0||a.z!==b.z)deny('unsupported zero or nonplanar segment');
  const keys=Object.keys(arc);
  if(!keys.length||(keys.length===1&&arc.bulge?.value===0))return chord;
  const {bulge,radius,start,end,center}=Object.fromEntries(keys.map(k=>[k,arc[k].value]));
  if(!Number.isFinite(bulge)||bulge===0||!Number.isFinite(radius)||radius<=0||
      !Number.isFinite(start)||!Number.isFinite(end))deny('incomplete or contradictory bulge, radius and angles');
  const near=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=1e-8*Math.max(1,Math.abs(x),Math.abs(y));
  const mod=x=>((x%360)+360)%360;
  const sweep=4*Math.atan(Math.abs(bulge));
  if(!(sweep>0&&sweep<2*Math.PI)||Math.abs(start)>360||Math.abs(end)>360)deny('unsupported sweep or polar angle');
  const degrees=sweep*180/Math.PI;
  const declared=mod(Math.sign(bulge)*(end-start));
  if(!near(degrees,declared)||!near(chord,2*radius*Math.sin(sweep/2)))deny('bulge, radius, sweep and endpoint chord disagree');
  if(center){
    const {x,y,z}=center;
    const bearing=p=>mod(Math.atan2(p.y-y,p.x-x)*180/Math.PI);
    const angleNear=(x,y)=>near(mod(x-y+180)-180,0);
    if(z!==a.z||!near(Math.hypot(a.x-x,a.y-y),radius)||!near(Math.hypot(b.x-x,b.y-y),radius)||
      !angleNear(bearing(a),start)||!angleNear(bearing(b),end))deny('center contradicts endpoints or angles');
  }
  const length=radius*sweep;
  if(!Number.isFinite(length)||length<chord&&!near(length,chord))deny('arc length not representable');
  return length;
}

// Per-segment metadata belongs strictly between the two point declarations.
function parseTable2AltFormat(text) {
  const rows=[];
  let prev=null,cumulative=0,pendingArc={},entitySeen=false;
  const metadata=new Map();
  const lines=String(text||'').split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
    const rawLine=lines[i],clean=rawLine.trim();
    if(!clean)continue;
    const remember=(key,value)=>{
      if(!prev||Object.hasOwn(pendingArc,key))throw Error('Malformed AutoCAD arc: duplicate or misplaced '+key+' at row '+(i+1));
      pendingArc[key]={value,lineIndex:i,rawLine};
    };
    const field=[['bulge','bulge'],['radius','radius'],['start','start\\s*angle'],['end','end\\s*angle']]
      .find(([,pattern])=>new RegExp('^'+pattern+'\\b','i').test(clean));
    if(field){remember(field[0],cadScalar(clean,field[1]));continue;}
    if(/^center(?:\s+point)?[, ]/i.test(clean)){
      const m=clean.replace(/^center(?:\s+point)?[, ]*/i,'at point ').match(AT_POINT_RE);
      if(!m||!m.slice(1).every(isFiniteDecimal))throw Error('Malformed AutoCAD center: '+rawLine);
      remember('center',{x:Number(m[1]),y:Number(m[2]),z:Number(m[3])});continue;
    }
    if(/^closed$/i.test(clean))throw Error('Malformed AutoCAD Table 2: closed polyline is unsupported');
    if(/^lwpolyline\b/i.test(clean)){
      if(entitySeen||prev)throw Error('Malformed AutoCAD Table 2: multiple or misplaced polyline entities');
      entitySeen=true;
    }
    if(/^(?:constant\s*width|area|length)\b/i.test(clean)){
      if(prev)throw Error('Malformed AutoCAD Table 2: misplaced polyline metadata');
      const key=/^constant/i.test(clean)?'constant\\s*width':clean.split(/\s/)[0].toLowerCase();
      if(metadata.has(key))throw Error('Malformed AutoCAD Table 2: duplicate polyline metadata');
      metadata.set(key,cadScalar(clean,key));continue;
    }
    if(benignCadLine(clean))continue;
    const m=rawLine.match(AT_POINT_RE);
    if(!m||!m.slice(1).every(isFiniteDecimal))throw Error('Malformed or mixed AutoCAD Table 2 row: '+rawLine);
    const p={x:Number(m[1]),y:Number(m[2]),z:Number(m[3])};
    if(prev){
      const length=cadSegmentLength(prev,p,pendingArc);
      cumulative+=length;
      if(!Number.isFinite(cumulative)||!Number.isFinite(round(cumulative))||round(cumulative)<=rows.at(-1).horizontal)
        throw Error('Malformed AutoCAD Table 2: cumulative chainage is not representable');
    }
    rows.push({horizontal:round(cumulative),elevation:p.y,lineIndex:i,rawLine,
      ...(prev?{segmentSource:{from:prev,to:p,arc:pendingArc}}:{})});
    prev=p;pendingArc={};
  }
  if(Object.keys(pendingArc).length)throw Error('Malformed AutoCAD arc: trailing metadata without endpoint');
  // Polyline length is a redundant source witness. Allow only the existing
  // millimetre station reporting resolution, never a route-fit tolerance.
  if(metadata.has('length')&&(metadata.get('length')<=0||Math.abs(metadata.get('length')-cumulative)>0.001))
    throw Error('Malformed AutoCAD Table 2: declared length contradicts measured chainage');
  return rows;
}

// --- Table 2: Horizontal (m) vs Grade Elevation (m) station list ---
export function parseTable2(text) {
  if (isAltPointFormatText(text)) return parseTable2AltFormat(text);
  return explicitRows(text,2).map(({c,lineIndex,rawLine})=>({horizontal:Number(c[0]),elevation:Number(c[1]),lineIndex,rawLine})).sort((a,b)=>a.horizontal-b.horizontal);
}

// --- Table 3: Marker segment lengths / cumulative horizontal distances ---
export function parseTable3(text) {
  return explicitRows(text,3).map(({c,lineIndex,rawLine},i)=>({index:i+1,marker:c[0],length:Number(c[1]),cumulative:Number(c[2]),lineIndex,rawLine}));
}

// Distance between two Table-1 vertices in the GLOBAL frame — this is what
// makes crossing a match line with a reoriented sheet work: a "Match line"
// row ending one sheet and a "Match line" row starting the next should
// resolve to (near-)identical global coordinates, giving a ~0-length pivot
// segment, while all real segments use true global bearing.
function dist2D(a, b) {
  return Math.hypot(b.globalX - a.globalX, b.globalY - a.globalY);
}

// Builds cumulative-distance segments along the polyline defined by Table 1
// vertices' GLOBAL coordinates.
export function buildSegments(vertices) {
  const segments = [];
  let cumulative = 0;
  for (let i = 1; i < vertices.length; i += 1) {
    const a = vertices[i - 1];
    const b = vertices[i];
    const length = dist2D(a, b);
    const start = cumulative;
    cumulative += length;
    segments.push({
      start,
      end: cumulative,
      length,
      dx: length ? (b.globalX - a.globalX) / length : 0,
      dy: length ? (b.globalY - a.globalY) / length : 0,
      ax: a.globalX,
      ay: a.globalY,
    });
  }
  return segments;
}

export function interpolateXY(segments, horizontal) {
  if (!segments.length) return { x: horizontal, y: 0 };
  if (horizontal <= segments[0].start) {
    const s = segments[0];
    return { x: s.ax, y: s.ay };
  }
  const last = segments[segments.length - 1];
  if (horizontal >= last.end) {
    const local = horizontal - last.start;
    return { x: last.ax + local * last.dx, y: last.ay + local * last.dy };
  }
  const seg = segments.find((s) => horizontal >= s.start && horizontal <= s.end) || last;
  const local = horizontal - seg.start;
  return { x: seg.ax + local * seg.dx, y: seg.ay + local * seg.dy };
}

export function interpolateElevation(table2Rows, horizontal) {
  if (!table2Rows.length) return 0;
  if (horizontal <= table2Rows[0].horizontal) return table2Rows[0].elevation;
  const last = table2Rows[table2Rows.length - 1];
  if (horizontal >= last.horizontal) return last.elevation;
  for (let i = 1; i < table2Rows.length; i += 1) {
    const a = table2Rows[i - 1];
    const b = table2Rows[i];
    if (horizontal >= a.horizontal && horizontal <= b.horizontal) {
      const span = b.horizontal - a.horizontal;
      const t = span ? (horizontal - a.horizontal) / span : 0;
      return a.elevation + t * (b.elevation - a.elevation);
    }
  }
  return last.elevation;
}

function addPoint(map, horizontal, x, y, z, label, source) {
  const key = round(horizontal, 2).toFixed(2);
  const existing = map.get(key);
  if (existing) {
    if (label && !existing.label) existing.label = label;
    else if (label && existing.label && !existing.label.includes(label)) existing.label = `${existing.label} / ${label}`;
    if (z != null && existing.z == null) existing.z = z;
    if (existing.source !== 'vertex' && source === 'vertex') existing.source = source;
    return;
  }
  map.set(key, { horizontal: round(horizontal, 2), x: round(x), y: round(y), z: z == null ? null : round(z), label: label || '', source });
}

// Merges the 3 tables into one sorted, de-duplicated coordinate list.
export function buildCombinedCoordinateTable({ table1Text, table2Text, table3Text }) {
  const vertices = parseTable1(table1Text);
  const stations = parseTable2(table2Text);
  const markers = parseTable3(table3Text);
  const segments = buildSegments(vertices);

  const points = new Map();
  let cumulative = 0;
  vertices.forEach((v, i) => {
    if (i > 0) cumulative += dist2D(vertices[i - 1], v);
    addPoint(points, cumulative, v.globalX, v.globalY, null, v.label, 'vertex');
  });
  stations.forEach((row) => {
    const xy = interpolateXY(segments, row.horizontal);
    addPoint(points, row.horizontal, xy.x, xy.y, row.elevation, '', 'table2');
  });
  markers.forEach((row) => {
    const xy = interpolateXY(segments, row.cumulative);
    const markerLabel = row.marker ? row.marker : `Marker ${row.index}`;
    addPoint(points, row.cumulative, xy.x, xy.y, null, markerLabel, 'marker');
  });

  const sorted = [...points.values()].sort((a, b) => a.horizontal - b.horizontal);
  sorted.forEach((p) => {
    if (p.z == null) p.z = round(interpolateElevation(stations, p.horizontal));
    if (!p.label) p.label = `STA ${p.horizontal.toFixed(1)}`;
  });
  return sorted;
}

export const _internal = { splitLines, extractNumbers, dist2D };
