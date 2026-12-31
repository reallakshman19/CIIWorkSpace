// Pipeline source authority: lexical decimal admission before Number, plus
// native fixed-six-decimal checks. Geometry may retain its existing separate
// drawing/chainage quantization; this is not an engineering tolerance.
const grammar=/^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;
const pow=e=>10n**BigInt(e);
function exact(raw){
 const s=String(raw??'').trim(),m=s.match(grammar);
 if(!m||!(m[2]+(m[3]||'')).length)return null;
 const digits=(m[2]+(m[3]||'')).replace(/^0+/,'');
 if(!digits)return {n:0n,e:0};
 const significant=digits.replace(/0+$/,'');
 const e=Number(m[4]||0)-(m[3]||'').length+digits.length-significant.length;
 if(significant.length>1024||!Number.isSafeInteger(e)||Math.abs(e)>2048)return null;
 return {n:BigInt((m[1]==='-'?'-':'')+significant),e};
}
export function finiteDecimal(raw){const x=exact(raw),v=Number(raw);return !!x&&Number.isFinite(v)&&(x.n===0n||v!==0);}
export function integerDecimal(raw,min=0,max=Number.MAX_SAFE_INTEGER){
 const x=exact(raw);if(!x)return false;let n=x.n;
 if(x.e>=0)n*=pow(x.e);else{const d=pow(-x.e);if(n%d!==0n)return false;n/=d;}
 return n>=BigInt(min)&&n<=BigInt(max);
}
export function nativeDecimal(raw){
 const x=exact(raw),v=Number(raw);if(!x||!Number.isFinite(v)||Math.abs(v)>=1e21)return false;
 const lexical=v.toFixed(6);if(lexical==='-1.010100'||(x.n!==0n&&Number(lexical)===0))return false;
 const y=exact(lexical),e=Math.min(x.e,y.e,-7),delta=x.n*pow(x.e-e)-y.n*pow(y.e-e);
 return (delta<0n?-delta:delta)<=5n*pow(-7-e);
}

// Before JSON.parse or any JS Number conversion, require each source numeric
// token to survive the canonical decimal round trip exactly. This preserves
// 0e-1000, normal decimals and exact exponents; a fractional code rounded to
// an integer, nonzero underflow or unrepresentable huge integer cannot pass.
export function losslessDecimalNumber(raw){
 const a=exact(raw),v=Number(raw);if(!a||!Number.isFinite(v))return false;
 const b=exact(String(v));if(!b)return false;const e=Math.min(a.e,b.e);
 return a.n*pow(a.e-e)===b.n*pow(b.e-e);
}
