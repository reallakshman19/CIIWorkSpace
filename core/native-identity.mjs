// Exact native lexical identity authority, separate from permissive diagnostic geometry.
export function exactNativeIdentity(token,id){
 if(typeof token!=='string'||token.length!==13||!/^ *[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)? *$/.test(token))return false;
 const n=Number(id);if(!Number.isSafeInteger(n)||n<=0||String(n)!==String(id))return false;
 const m=token.trim().match(/^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[EeDd]([+-]?\d+))?$/);
 if(!m||m[1]==='-')return false;
 const [w,f='']=m[2].split('.'),digits=(w+f).replace(/^0+/,'');
 if(!digits)return false;
 const exponent=Number(m[3]??0)-f.length;
 if(!Number.isSafeInteger(exponent)||Math.abs(exponent)>32)return false;
 const coefficient=BigInt(digits),expected=BigInt(n);
 return exponent>=0?coefficient*10n**BigInt(exponent)===expected:coefficient===expected*10n**BigInt(-exponent);
}
// A COORDS row is a two-space prefix, four 13-column native decimal
// fields and optional trailing ASCII spaces. Never infer fixed-field
// authority from the diagnostic number-substring parser.
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?$/;
function exactDecimalKey(v){
 if(!decimal.test(v))return null;
 const m=v.match(/^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[EeDd]([+-]?\d+))?$/);
 const [w,f='']=m[2].split('.');let digits=(w+f).replace(/^0+/,'');
 if(!digits)return '0';
 let exponent=Number(m[3]??0)-f.length;
 if(!Number.isSafeInteger(exponent)||Math.abs(exponent)>400)return null;
 const trailing=digits.match(/0*$/)[0].length;
 if(trailing){digits=digits.slice(0,-trailing);exponent+=trailing;}
 return (m[1]==='-'?'-':'')+digits+'e'+exponent;
}
const fixedAscii=(row,n)=>typeof row==='string'&&row.length>=2+13*n&&row.slice(0,2)==='  '&&/^ *$/.test(row.slice(2+13*n));
export function exactNativeCoordinate(token,expected){
 if(typeof token!=='string'||token.length!==13||!/^ *[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)? *$/.test(token))return false;
 const lexical=token.trim(),v=Number(lexical.replace(/[Dd]/g,'E')),witness=exactDecimalKey(lexical);
 // Round-trip the decimal representation, not approximate equality.
 // Reject overflow/underflow and decimals whose significant digits collapse.
 return witness!==null&&Number.isFinite(v)&&Number.isFinite(expected)&&v===expected&&witness===exactDecimalKey(String(v));
}
export function exactCoordsRow(row,seed){
 return fixedAscii(row,4)&&seed?.xyz?.length===3&&/^ *[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)? *$/.test(row.slice(2,15))&&exactNativeIdentity(row.slice(2,15),seed.node)&&seed.xyz.every((v,i)=>exactNativeCoordinate(row.slice(15+13*i,28+13*i),v));
}
function originalRows(parsed,section){
 if(!parsed.headers?.has(section))return parsed.sections.get(section)??[];
 const at=parsed.headers.get(section),end=[...parsed.headers.values()].find(v=>v>at)??(parsed.trailing?parsed.lines.length-1:parsed.lines.length);
 // Retain blank/opaque records instead of inheriting the diagnostic filtering.
 return parsed.lines.slice(at+1,end);
}
function exactCoordsCount(row,n){
 if(!fixedAscii(row,1))return false;
 const raw=row.slice(2,15);
 return /^ *\d+ *$/.test(raw)&&Number(raw.trim())===n;
}
// A native element contributes all three original displacement fields. The
// diagnostic fixed() intentionally tolerates some Number() spellings; it must
// never alone establish engineering geometry authority. Validate row framing
// and every signed decimal witness, including redundant/cycle edges.
export function exactElementDeltaRow(row,element){
 return fixedAscii(row,6)&&exactNativeIdentity(row.slice(2,15),element?.from)&&exactNativeIdentity(row.slice(15,28),element?.to)&&element?.delta?.length===3&&element.delta.every((v,i)=>exactNativeCoordinate(row.slice(28+13*i,41+13*i),v));
}
const decimalParts=key=>key==='0'?[0n,0]:(()=>{const [c,e]=key.split('e');return [BigInt(c),Number(e)]})();
const signed=(a,b,sgn)=>a.map((v,i)=>v+BigInt(sgn)*b[i]);
// Accumulate from original decimal tokens in an exact per-frame lattice.
// The native viewer continues to use ordinary floating coordinates. Do not
// grant write authority when translation or accumulation loses a decimal
// coordinate, even if the floating frame appears geometrically consistent.
function exactDerivedFrame(frame,edges,seedByNode,diagnosticByNode){
 const minimum=[0,0,0],witnesses=new Map();
 function record(key,values){const parts=values.map(v=>decimalParts(exactDecimalKey(v)));witnesses.set(key,parts);for(let i=0;i<3;i++)if(parts[i][0]!==0n)minimum[i]=Math.min(minimum[i],parts[i][1]);}
 for(const e of edges)record(e.index,e.delta.map(String));
 for(const n of frame.witnesses??[]){const seed=seedByNode.get(n);if(!seed)return false;record(n,seed.xyz.map(String))}
 const pow=new Map();const scaled=(key)=>witnesses.get(key).map(([c,e],i)=>{const d=e-minimum[i];if(!c)return 0n;if(!pow.has(d))pow.set(d,10n**BigInt(d));return c*pow.get(d)});
 const adj=new Map(frame.nodes.map(n=>[n,[]]));
 for(const e of edges){const delta=scaled(e.index);if(!adj.has(e.from)||!adj.has(e.to))return false;adj.get(e.from).push([e.to,delta,1]);adj.get(e.to).push([e.from,delta,-1]);}
 const root=frame.nodes[0];if(root===undefined)return false;
 const local=new Map([[root,[0n,0n,0n]]]),queue=[root];
 // Preserve the existing 0.1 mm native closure tolerance, but compare the
 // exact original residual (sum of squared decimal differences) to it.
 const common=Math.min(-1,...minimum),factors=minimum.map(e=>10n**BigInt(e-common)),bound=10n**BigInt(-1-common),within=(a,b)=>a.reduce((q,v,i)=>{const d=(v-b[i])*factors[i];return q+d*d},0n)<=bound*bound;
 for(let k=0;k<queue.length;k++)for(const [n,d,sign] of adj.get(queue[k])){const p=signed(local.get(queue[k]),d,sign);if(local.has(n)){if(!within(p,local.get(n)))return false;}else{local.set(n,p);queue.push(n)}}
 if(local.size!==frame.nodes.length)return false;
 const firstSeed=frame.witnesses?.[0],shift=firstSeed===undefined?[0n,0n,0n]:signed(scaled(firstSeed),local.get(firstSeed),-1);
 for(const n of frame.witnesses??[])if(!within(signed(local.get(n),shift,1),scaled(n)))return false;
 // Exact lexical representation is compared against its own decimal
 // round-trip (not floating subtraction). This identifies whole-delta loss
 // at a large origin, overflow, underflow and accumulated significant loss.
 const representable=(v,i)=>{const literal=String(v)+'e'+minimum[i],q=Number(literal);return Number.isFinite(q)&&exactDecimalKey(literal)===exactDecimalKey(String(q))};
 const diagnostic=new Map();
 for(const [n,p] of local){
  const global=signed(p,shift,1);
  if(!p.every(representable)||!global.every(representable))return false;
  const q=diagnosticByNode.get(n)?.xyz;
  if(!q||q.length!==3||q.some((v,i)=>!Number.isFinite(v)||Math.abs(v-Number(String(global[i])+'e'+minimum[i]))>.1))return false;
  diagnostic.set(n,q);
 }
 // Even within the existing closure tolerance, a nonzero exact edge-axis
 // displacement cannot vanish entirely in the displayed endpoints.
 for(const e of edges){const a=local.get(e.from),b=local.get(e.to),d=scaled(e.index),x=diagnostic.get(e.from),y=diagnostic.get(e.to);if(d.some((v,i)=>v!==0n&&a[i]!==b[i]&&x[i]===y[i]))return false}
 return true;
}
export function nativeIdentityIndex(model,parsed){
 const invalid=new Set(),rows=originalRows(parsed,'ELEMENTS'),deltaHolds=new Set(),badDeltaNodes=new Set();
 for(const e of model.elements){
  const row=rows[e.index*15];
  for(const [i,id] of [e.from,e.to].entries()){
   if(!row||row.slice(0,2).trim()||!exactNativeIdentity(row.slice(2+13*i,15+13*i),id))invalid.add(id);
  }
  // Profiles produced by inspectNativeProfile carry the full displacement.
  if(e.delta&&!exactElementDeltaRow(row,e)){badDeltaNodes.add(e.from);badDeltaNodes.add(e.to)}
 }
 const coordinateHolds=new Set(),rawCoords=originalRows(parsed,'COORDS'),badSeeds=new Set();
 const seeds=model.seeds??[],hasCoords=parsed.sections.has('COORDS');
 if(hasCoords&&(!exactCoordsCount(rawCoords[0],seeds.length)||rawCoords.length!==seeds.length+1)){
  // A malformed inventory count/record framing cannot prove which seeds
  // remain authoritative. Hold that document's frames; keep review visible.
  for(const f of model.frames??[])for(const n of f.nodes)coordinateHolds.add(n);
  for(const seed of seeds)coordinateHolds.add(seed.node);
 }else for(const [i,seed] of seeds.entries()){
  if(!exactCoordsRow(rawCoords[i+1],seed))badSeeds.add(seed.node);
 }
 // A seed establishes the frame of every connected node. Merely holding the
 // seed node would allow downstream mapped members to use unqualified geometry.
 for(const f of model.frames??[])if(f.witnesses.some(n=>badSeeds.has(n)))for(const n of f.nodes)coordinateHolds.add(n);
 for(const n of badSeeds)coordinateHolds.add(n);
 // Scope failures to the complete connected frame, not just the malformed
 // row's endpoints: downstream nodes, parallel/redundant rows and cycles all
 // derive authority from the same physical witness chain.
 const frames=model.frames??[],byNode=new Map(),byFrame=new Map(),seedByNode=new Map(seeds.map(s=>[s.node,s])),diagnosticByNode=new Map((model.nodes??[]).map(n=>[n.id,n]));
 for(const f of frames){byFrame.set(f,[]);for(const n of f.nodes)byNode.set(n,f)}
 for(const e of model.elements)if(e.delta){const f=byNode.get(e.from);if(f&&f===byNode.get(e.to))byFrame.get(f).push(e);else{badDeltaNodes.add(e.from);badDeltaNodes.add(e.to)}}
 for(const f of frames){
  const edges=byFrame.get(f);
  // Actual parsed models must have exact record inventory and admitted mm
  // engineering unit profile. An unknown frame is never authoritatively
  // reconstructed from guessed inputs.
  if(f.nodes.some(n=>badDeltaNodes.has(n))||(edges.length&&(!model.engineeringUnits?.length?.verified||rows.length!==15*model.elements.length||!exactDerivedFrame(f,edges,seedByNode,diagnosticByNode))))for(const n of f.nodes)deltaHolds.add(n);
 }
 for(const n of badDeltaNodes)deltaHolds.add(n);
 for(const n of coordinateHolds)invalid.add(n);
 for(const n of deltaHolds)invalid.add(n);
 invalid.deltaHolds=deltaHolds;
 invalid.coordinateHolds=coordinateHolds;
 return invalid;
}
export function mappedIdentityHold(source,target,src,dst){
 return (src.node!==undefined?[src.node]:src.nodes??[]).some(n=>source.has(n))||
  (dst.node!==undefined?[dst.node]:dst.nodes??[]).some(n=>target.has(n));
}

export function mappedIdentityReason(source,target,src,dst){
 if(!mappedIdentityHold(source,target,src,dst))return null;
 const nodes=x=>x.node!==undefined?[x.node]:x.nodes??[];
 const bad=nodes(src).some(n=>source.coordinateHolds?.has(n))||nodes(dst).some(n=>target.coordinateHolds?.has(n));
 const delta=nodes(src).some(n=>source.deltaHolds?.has(n))||nodes(dst).some(n=>target.deltaHolds?.has(n));
 return 'Exact native decimal endpoint or coordinate identity HOLD'+(bad?': malformed COORDS seed or count in the mapped coordinate frame':delta?': malformed ELEMENTS endpoint/displacement or nonrepresentable derived coordinate in the mapped frame':'');
}
