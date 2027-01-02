// Exact finite decimal length witnesses for zero-window and shape ordering.
// Keep lexemes in the report graph; BigInt only during comparison.
import {typedDecimal} from '../workflow-templates/typed-report.mjs';
const units={mm:[1n,0],m:[1n,3],in:[254n,-1],ft:[3048n,-1]};
export function exactLength(raw,unit){
 if(!typedDecimal(raw)||!Object.hasOwn(units,unit))return null;
 const t=raw.trim().replace(/^([+-]?)\./,(_,s)=>s+'0.').replace(/\.(?=[eE]|$)/,'.0');
 const m=t.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/),[factor,power]=units[unit];
 return {n:BigInt(m[1]+m[2]+(m[3]??''))*factor,p:Number(m[4]??0)-(m[3]?.length??0)+power};
}
export function compareLength(a,b){
 const p=Math.min(a.p,b.p),x=a.n*10n**BigInt(a.p-p),y=b.n*10n**BigInt(b.p-p);
 return x<y?-1:x>y?1:0;
}
export function exactOverlap(a,b){
 if(!a?.exact||!b?.exact)return false;
 const x=a.exact,y=b.exact;
 for(let i=0;i<3;i++){
  const xmin=exactLength(x.min[i],x.unit),xmax=exactLength(x.max[i],x.unit),ymin=exactLength(y.min[i],y.unit),ymax=exactLength(y.max[i],y.unit);
  if(!xmin||!xmax||!ymin||!ymax||compareLength(xmin,ymax)>0||compareLength(ymin,xmax)>0)return false;
 }
 return true;
}
