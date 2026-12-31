// Exact native lexical identity authority, separate from permissive diagnostic geometry.
export function exactNativeIdentity(token,id){
 if(typeof token!=='string'||token.length!==13)return false;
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
function originalCoordsRows(parsed){
 if(!parsed.headers?.has('COORDS'))return parsed.sections.get('COORDS')??[];
 const at=parsed.headers.get('COORDS'),end=[...parsed.headers.values()].find(v=>v>at)??(parsed.trailing?parsed.lines.length-1:parsed.lines.length);
 // Retain blank/opaque records instead of inheriting the diagnostic filtering.
 return parsed.lines.slice(at+1,end);
}
function exactCoordsCount(row,n){
 if(!fixedAscii(row,1))return false;
 const raw=row.slice(2,15);
 return /^ *\d+ *$/.test(raw)&&Number(raw.trim())===n;
}
export function nativeIdentityIndex(model,parsed){
 const invalid=new Set(),rows=parsed.sections.get('ELEMENTS')??[];
 for(const e of model.elements){
  const row=rows[e.index*15];
  for(const [i,id] of [e.from,e.to].entries()){
   if(!row||row.slice(0,2).trim()||!exactNativeIdentity(row.slice(2+13*i,15+13*i),id))invalid.add(id);
  }
 }
 const coordinateHolds=new Set(),rawCoords=originalCoordsRows(parsed),badSeeds=new Set();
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
 for(const n of coordinateHolds)invalid.add(n);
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
 return 'Exact native decimal endpoint or coordinate identity HOLD'+(bad?': malformed COORDS seed or count in the mapped coordinate frame':'');
}
