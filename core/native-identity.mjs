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
export function nativeIdentityIndex(model,parsed){
 const invalid=new Set(),rows=parsed.sections.get('ELEMENTS')??[],coords=parsed.sections.get('COORDS')??[];
 for(const e of model.elements){
  const row=rows[e.index*15];
  for(const [i,id] of [e.from,e.to].entries()){
   if(!row||row.slice(0,2).trim()||!exactNativeIdentity(row.slice(2+13*i,15+13*i),id))invalid.add(id);
  }
 }
 for(const [i,s] of model.seeds.entries()){
  const row=coords[i+1];
  if(!row||row.slice(0,2).trim()||!exactNativeIdentity(row.slice(2,15),s.node))invalid.add(s.node);
 }
 return invalid;
}
export function mappedIdentityHold(source,target,src,dst){
 return (src.node!==undefined?[src.node]:src.nodes??[]).some(n=>source.has(n))||
  (dst.node!==undefined?[dst.node]:dst.nodes??[]).some(n=>target.has(n));
}
